"""DeepSeek calls that must return strict JSON, with per-call cost logging.

The AI never touches the database: callers pass in plain facts and get back a
validated pydantic object. Invalid JSON gets one retry, then the call fails.
"""
import json
import re
import time
from dataclasses import dataclass, field

import httpx
from pydantic import BaseModel, ValidationError

from . import config, costs


class AIError(RuntimeError):
    pass


@dataclass
class CallContext:
    """Carries cost-log ids and the per-message call budget."""
    conn: object = None
    session_id: object = None
    employer_id: object = None
    calls_made: int = 0
    max_calls: int = field(default_factory=lambda: config.limit("max_ai_calls_per_message"))

    def spend(self):
        if self.calls_made >= self.max_calls:
            raise AIError(f"AI call budget of {self.max_calls} per message reached")
        self.calls_made += 1


def chat_json(call_site: str, system: str, user: str, schema: type[BaseModel], ctx: CallContext) -> BaseModel:
    """One strict-JSON call. The system prompt is static per call site so
    DeepSeek's prefix cache gets hit; only `user` varies."""
    s = config.site(call_site)
    provider = FakeLLM() if config.ai_mode() == "fake" else DeepSeek()
    last_err = None
    for attempt in range(2):
        ctx.spend()
        peak = costs.is_peak()
        t0 = time.monotonic()
        raw, usage = provider.complete(call_site, s, system, user if attempt == 0 else
                                       user + f"\n\nYour previous reply was invalid: {last_err}. Reply with valid JSON only.")
        cost = costs.chat_cost(s["model"], usage["hit"], usage["miss"], usage["out"], peak)
        costs.log_call(ctx.conn, session_id=ctx.session_id, employer_id=ctx.employer_id,
                       call_site=call_site, provider=s["provider"], model=s["model"],
                       cache_hit=usage["hit"], cache_miss=usage["miss"], output=usage["out"],
                       peak=peak, cost=cost, latency_ms=int((time.monotonic() - t0) * 1000))
        try:
            return schema.model_validate_json(raw)
        except ValidationError as e:
            last_err = str(e.errors()[:2])
    raise AIError(f"{call_site}: invalid JSON after retry: {last_err}")


class DeepSeek:
    def complete(self, call_site, s, system, user):
        key = config.env("DEEPSEEK_API_KEY")
        if not key:
            raise AIError("DEEPSEEK_API_KEY not set (fill it in .env or set AI_MODE=fake)")
        r = httpx.post(
            config.env("DEEPSEEK_BASE_URL", "https://api.deepseek.com") + "/chat/completions",
            headers={"Authorization": f"Bearer {key}"},
            json={
                "model": s["model"],
                "messages": [{"role": "system", "content": system},
                             {"role": "user", "content": user}],
                "response_format": {"type": "json_object"},
                "max_tokens": s["max_tokens"],
                "temperature": s["temperature"],
                "stream": False,
            },
            timeout=60,
        )
        r.raise_for_status()
        body = r.json()
        u = body.get("usage", {})
        hit = u.get("prompt_cache_hit_tokens", 0)
        miss = u.get("prompt_cache_miss_tokens", u.get("prompt_tokens", 0) - hit)
        # reasoning tokens (if thinking mode is on) are inside completion_tokens
        return body["choices"][0]["message"]["content"], {"hit": hit, "miss": miss,
                                                          "out": u.get("completion_tokens", 0)}


# ---------------------------------------------------------------------------
# Deterministic stand-in used by tests and the offline demo (AI_MODE=fake).
# Token counts are estimated at 4 chars/token so the cost log still fills in.
# ---------------------------------------------------------------------------
SKILL_WORDS = ["python", "django", "fastapi", "react", "next.js", "typescript", "node", "aws",
               "gcp", "azure", "kubernetes", "docker", "terraform", "postgres", "sql", "go",
               "java", "kotlin", "swift", "figma", "product management", "sales", "salesforce",
               "hubspot", "machine learning", "pytorch", "data engineering", "dbt", "airflow",
               "excel", "xero", "accounting", "recruitment", "marketing", "seo"]


class FakeLLM:
    def complete(self, call_site, s, system, user):
        out = getattr(self, call_site)(user)
        text = json.dumps(out)
        miss = len(user) // 4
        return text, {"hit": len(system) // 4, "miss": miss, "out": len(text) // 4}

    def brief_extract(self, user):
        msg = json.loads(user)["employer_message"].lower()
        u = {}
        m = re.search(r"(senior|lead|junior|mid)[- ]?(?:level)?\s+([a-z .]+?)(?: engineer| developer| manager| designer| analyst)?\b(?=[,.]| in | with | who |$)", msg)
        for title in ["backend engineer", "frontend engineer", "full stack engineer", "data engineer",
                      "product manager", "designer", "devops engineer", "accountant", "sales manager"]:
            if title in msg or title.replace(" engineer", " developer") in msg:
                u["role_title"] = title.title()
        for lvl in ["junior", "mid", "senior", "lead"]:
            if re.search(rf"\b{lvl}\b", msg):
                u["seniority"] = lvl
        skills = [w for w in SKILL_WORDS if re.search(rf"(?<![a-z]){re.escape(w)}(?![a-z])", msg)]
        if skills:
            u["must_have_skills"] = skills
        for city in ["london", "manchester", "leeds", "bristol", "birmingham", "edinburgh", "glasgow", "cardiff"]:
            if city in msg:
                u["location"] = city.title()
        for mode in ["remote", "hybrid", "onsite"]:
            if mode in msg or (mode == "onsite" and "on-site" in msg):
                u["work_mode"] = mode
        if m := re.search(r"(\d+)\+?\s*years", msg):
            u["min_years_experience"] = int(m.group(1))
        if m := re.search(r"£\s?(\d+)\s?k", msg):
            u["salary_max_gbp"] = int(m.group(1)) * 1000
        if "right to work" in msg or "visa" in msg:
            u["right_to_work_uk_required"] = "no sponsorship" in msg or "must have" in msg or "right to work" in msg
        if msg.strip() in {"yes", "yes required", "required"}:
            u["right_to_work_uk_required"] = True
        if msg.strip() in {"no", "not required", "we sponsor"}:
            u["right_to_work_uk_required"] = False
        return {"updates": u}

    def followup_wording(self, user):
        f = json.loads(user)["field"]
        q = {
            "role_title": "What's the job title for this role?",
            "seniority": "What level is this hire: junior, mid, senior or lead?",
            "must_have_skills": "Which skills are non-negotiable for this role?",
            "location": "Where is the role based?",
            "work_mode": "Is it onsite, hybrid or fully remote?",
            "min_years_experience": "Roughly how many years' experience do you need as a minimum?",
            "salary_max_gbp": "What's the top of the salary budget, in pounds?",
            "right_to_work_uk_required": "Do candidates need existing UK right to work, or can you sponsor?",
        }[f]
        return {"question": q}

    def ranking(self, user):
        p = json.loads(user)
        brief, pool = p["brief"], p["candidates"]
        must = {s.lower() for s in (brief.get("must_have_skills") or [])}
        nice = {s.lower() for s in (brief.get("nice_to_have_skills") or [])}
        scored = []
        for c in pool:
            sk = {s.lower() for s in c["skills"]}
            have, miss = must & sk, must - sk
            score = 45 + int(40 * len(have) / max(1, len(must))) + 5 * len(nice & sk)
            score += min(10, max(0, c["years"] - (brief.get("min_years_experience") or 0)) * 2)
            title = (brief.get("role_title") or "").lower().replace(" developer", " engineer")
            if title and title in c["headline"].lower():
                score += 10
            score = max(0, min(100, score - 12 * len(miss)))
            why = (f"{c['years']} yrs, {c['seniority']}; matches {', '.join(sorted(have)) or 'no must-haves'}"
                   f" — {c['headline']}")[:400]
            gaps = [f"No {g}" for g in sorted(miss)][:4]
            scored.append({"candidate_id": c["id"], "fit_score": score, "why": why, "gaps": gaps})
        scored.sort(key=lambda r: -r["fit_score"])
        return {"top": scored[: p["k"]]}

    def reminder_copy(self, user):
        f = json.loads(user)
        kind = f["kind"]
        subj = {
            "interview_24h": f"Interview tomorrow with {f['candidate_name']}",
            "interview_2h": f"Interview in 2 hours with {f['candidate_name']}",
            "stale_save": f"{f['candidate_name']} is still on your saved list",
            "feedback_overdue": f"Feedback due for {f['candidate_name']}",
        }[kind]
        return {"subject": subj, "body": f"Hi {f['employer_name']}, {subj.lower()} ({f['role']})."}
