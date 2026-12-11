"""Check every account in .env with one small real call each.

    python -m scripts.check_connections

DeepSeek: one tiny JSON call (well under $0.0001). Vertex: one embedding.
Stripe: reads the price. Nothing is written or charged.
"""
import json
import sys

from app import config

OK, BAD, SKIP = "OK  ", "FAIL", "--  "
results = []


def check(name, fn, needed):
    if not needed:
        results.append((SKIP, name, "not configured"))
        return
    try:
        results.append((OK, name, fn()))
    except Exception as e:  # noqa: BLE001
        results.append((BAD, name, f"{type(e).__name__}: {str(e)[:160]}"))


def db():
    import psycopg
    with psycopg.connect(config.env("DATABASE_URL")) as c:
        ver = c.execute("select extversion from pg_extension where extname='vector'").fetchone()
        n = c.execute("select count(*) from information_schema.tables where table_name='candidates'").fetchone()[0]
        cands = c.execute("select count(*) from candidates").fetchone()[0] if n else 0
    if not ver:
        return "connected, but pgvector NOT installed (run: python -m scripts.init_db)"
    return f"pgvector {ver[0]}, schema {'present' if n else 'MISSING - run scripts.init_db'}, {cands} candidates"


def deepseek():
    import httpx
    m = config.site("brief_extract")["model"]
    r = httpx.post(config.env("DEEPSEEK_BASE_URL", "https://api.deepseek.com") + "/chat/completions",
                   headers={"Authorization": f"Bearer {config.env('DEEPSEEK_API_KEY')}"}, timeout=30,
                   json={"model": m, "max_tokens": 20, "response_format": {"type": "json_object"},
                         "messages": [{"role": "user", "content": 'Reply with JSON {"ok": true}'}]})
    r.raise_for_status()
    u = r.json()["usage"]
    models = {config.site(s)["model"] for s in ("brief_extract", "ranking")}
    return f"{m} answered ({u['prompt_tokens']} in / {u['completion_tokens']} out); config uses {sorted(models)}"


def vertex():
    from app.embeddings import _vertex
    v = _vertex(["backend engineer, python, postgres"], config.site("embed_query"))[0]
    return f"text-embedding-005 returned {len(v)} dims"


def stripe_check():
    import stripe
    stripe.api_key = config.env("STRIPE_SECRET_KEY")
    p = stripe.Price.retrieve(config.env("STRIPE_ANNUAL_PRICE_ID"))
    mode = "TEST" if config.env("STRIPE_SECRET_KEY", "").startswith("sk_test") else "LIVE"
    interval = p.recurring.interval if p.recurring else "one-off"
    warn = "" if interval == "year" else "  <- expected a yearly price"
    hook = "webhook secret set" if config.env("STRIPE_WEBHOOK_SECRET") else "STRIPE_WEBHOOK_SECRET missing"
    return f"{mode} mode, price {p.unit_amount/100:.2f} {p.currency.upper()}/{interval}{warn}; {hook}"


def supabase():
    import jwt
    tok = jwt.encode({"sub": "check", "aud": "authenticated"}, config.env("SUPABASE_JWT_SECRET"), algorithm="HS256")
    jwt.decode(tok, config.env("SUPABASE_JWT_SECRET"), algorithms=["HS256"], audience="authenticated")
    bypass = "  <- AUTH_DEV_BYPASS=1, turn off in production" if config.env("AUTH_DEV_BYPASS") == "1" else ""
    return "JWT secret loaded" + bypass


def email():
    return f"Resend key set, sending from {config.env('EMAIL_FROM')}"


check("Database", db, config.env("DATABASE_URL"))
check("DeepSeek", deepseek, config.deepseek_ready())
check("Google Vertex AI", vertex, config.google_ready())
check("Stripe", stripe_check, config.env("STRIPE_SECRET_KEY") and config.env("STRIPE_ANNUAL_PRICE_ID"))
check("Supabase Auth", supabase, config.env("SUPABASE_JWT_SECRET"))
check("Email (Resend)", email, config.env("RESEND_API_KEY"))

for status, name, detail in results:
    print(f"[{status}] {name:17} {detail}")
print(f"\nAI mode: {config.ai_mode().upper()}"
      + ("" if config.ai_mode() == "live" else "  (fill DEEPSEEK_API_KEY + GCP_* in .env to go live)"))
sys.exit(1 if any(r[0] == BAD for r in results) else 0)
