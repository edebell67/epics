"""Google text-embedding-005 (768-d) via Vertex AI, batched. Billed per character."""
import hashlib
import math
import re
import time

import httpx

from . import config, costs

DIM = 768


def active_model() -> str:
    """Tag stored with each candidate vector, so fake and live vectors never mix in one search."""
    return "fake-hash" if config.ai_mode() == "fake" else config.site("embed_document")["model"]


def embed(texts: list[str], call_site: str, ctx) -> list[list[float]]:
    s = config.site(call_site)
    batch = config.limit("embed_batch_size")
    out: list[list[float]] = []
    for i in range(0, len(texts), batch):
        chunk = texts[i : i + batch]
        t0 = time.monotonic()
        vecs = _fake(chunk) if config.ai_mode() == "fake" else _vertex(chunk, s)
        chars = sum(len(t) for t in chunk)
        costs.log_call(ctx.conn if ctx else None, session_id=getattr(ctx, "session_id", None),
                       employer_id=getattr(ctx, "employer_id", None), call_site=call_site,
                       provider="vertex", model=s["model"], chars=chars,
                       cost=costs.embed_cost(s["model"], chars),
                       latency_ms=int((time.monotonic() - t0) * 1000))
        out.extend(vecs)
    return out


def _vertex(texts, s):
    project, region = config.env("GCP_PROJECT"), config.env("GCP_REGION", "europe-west2")
    if not project:
        raise RuntimeError("GCP_PROJECT not set (fill it in .env or set AI_MODE=fake)")
    token = config.env("GCP_ACCESS_TOKEN") or _google_token()
    url = (f"https://{region}-aiplatform.googleapis.com/v1/projects/{project}/locations/{region}"
           f"/publishers/google/models/{s['model']}:predict")
    r = httpx.post(url, headers={"Authorization": f"Bearer {token}"}, timeout=60, json={
        "instances": [{"content": t, "task_type": s["task_type"]} for t in texts],
    })
    r.raise_for_status()
    return [p["embeddings"]["values"] for p in r.json()["predictions"]]


_creds = None


def _google_token():
    """Service-account JSON pasted into GCP_SERVICE_ACCOUNT_JSON (best for Render /
    Railway), or a key file path in GOOGLE_APPLICATION_CREDENTIALS, or gcloud ADC."""
    global _creds
    import json
    import google.auth
    import google.auth.transport.requests
    from google.oauth2 import service_account
    scopes = ["https://www.googleapis.com/auth/cloud-platform"]
    if _creds is None:
        raw = config.env("GCP_SERVICE_ACCOUNT_JSON")
        if raw:
            _creds = service_account.Credentials.from_service_account_info(json.loads(raw), scopes=scopes)
        else:
            _creds, _ = google.auth.default(scopes=scopes)
    if not _creds.valid:
        _creds.refresh(google.auth.transport.requests.Request())
    return _creds.token


def _fake(texts):
    """Hashed bag-of-words + bigrams, L2-normalised. Deterministic, offline."""
    vecs = []
    for t in texts:
        v = [0.0] * DIM
        words = re.findall(r"[a-z0-9.+#]+", t.lower())
        for tok in words + [a + " " + b for a, b in zip(words, words[1:])]:
            h = int(hashlib.md5(tok.encode()).hexdigest(), 16)
            v[h % DIM] += 1.0 if (h >> 12) & 1 else -1.0
        n = math.sqrt(sum(x * x for x in v)) or 1.0
        vecs.append([x / n for x in v])
    return vecs
