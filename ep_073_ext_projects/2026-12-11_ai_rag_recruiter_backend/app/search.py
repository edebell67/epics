"""Shortlist pipeline: SQL hard filters -> pgvector (HNSW) similarity -> DeepSeek ranking.

The AI never reads the database. Code queries Postgres, then hands the ranking
model a compact JSON list of 30-50 candidates and validates that every id it
returns was in that list.
"""
import json

from psycopg.types.json import Jsonb

from . import ai, config, embeddings
from .db import vec
from .schemas import Ranking

RANK_SYSTEM = """You are a recruiter ranking candidates against a hiring brief.
You get the brief and a list of candidates. Return JSON:
{"top": [{"candidate_id": "...", "fit_score": 0-100, "why": "max 2 short sentences",
          "gaps": ["short gap", ...]}]}
Return exactly k candidates, best first, using only candidate_ids from the list.
Judge only on the data given. Never mention age, gender, ethnicity or other
protected characteristics. JSON only."""


def brief_text(b: dict) -> str:
    parts = [b.get("role_title"), b.get("seniority"),
             "skills: " + ", ".join((b.get("must_have_skills") or []) + (b.get("nice_to_have_skills") or [])),
             b.get("summary")]
    return ". ".join(p for p in parts if p)


# Soft filters loosened in this order when fewer than retrieve_min candidates
# pass. Right to work is never relaxed. Each relaxation is reported back.
RELAX_ORDER = ["years_tolerance_3", "salary_plus_15pct", "any_must_have_or_title", "any_location"]


def _filters(brief: dict, relax: set[str], excluded: list[str]):
    where, args = ["embedding is not null", "embedding_model = %s"], [embeddings.active_model()]
    if brief.get("must_have_skills") and "any_must_have_or_title" not in relax:
        where.append("skills && %s")                      # at least one must-have
        args.append([s.lower() for s in brief["must_have_skills"]])
    if "any_location" not in relax:
        if brief.get("work_mode") == "remote":
            where.append("remote_ok")
        elif brief.get("location"):
            where.append("(lower(location) = lower(%s) or remote_ok)")
            args.append(brief["location"])
    if brief.get("min_years_experience") is not None:
        tol = 3 if "years_tolerance_3" in relax else 1
        where.append("years_experience >= %s")
        args.append(max(0, brief["min_years_experience"] - tol))
    if brief.get("salary_max_gbp"):
        cap = brief["salary_max_gbp"] * (1.15 if "salary_plus_15pct" in relax else 1.0)
        where.append("(salary_min_gbp is null or salary_min_gbp <= %s)")
        args.append(int(cap))
    if brief.get("right_to_work_uk_required"):
        where.append("right_to_work_uk")
    if excluded:
        where.append("not (id = any(%s::uuid[]))")
        args.append(excluded)
    return where, args


def retrieve(conn, brief: dict, query_vec: list[float], excluded: list[str]) -> tuple[list[dict], list[str]]:
    conn.execute("set local hnsw.ef_search = 200")   # keep recall up when filters are tight
    q = vec(query_vec)
    lo, hi = config.limit("retrieve_min"), config.limit("retrieve_max")
    relax: list[str] = []
    while True:
        where, args = _filters(brief, set(relax), excluded)
        rows = conn.execute(
            f"""select id::text, full_name, headline, location, remote_ok, years_experience,
                       seniority, salary_min_gbp, skills, summary,
                       1 - (embedding <=> %s::vector) as similarity
                from candidates_current
                where {' and '.join(where)}
                order by embedding <=> %s::vector
                limit %s""",
            [q, *args, q, hi],
        ).fetchall()
        if len(rows) >= lo or len(relax) == len(RELAX_ORDER):
            return rows, relax
        relax.append(RELAX_ORDER[len(relax)])


def shortlist(conn, *, brief_id, session_id, employer_id, brief: dict) -> dict:
    ctx = ai.CallContext(conn=conn, session_id=session_id, employer_id=employer_id)
    qvec = embeddings.embed([brief_text(brief)], "embed_query", ctx)[0]
    excluded = [r["candidate_id"] for r in conn.execute(
        """select candidate_id::text from candidate_decisions
           where employer_id = %s and event_type = 'candidate.ignored'""", (employer_id,)).fetchall()]
    pool, relaxed = retrieve(conn, brief, qvec, excluded)

    k = min(config.limit("shortlist_size"), len(pool))
    ranked = []
    if pool:
        compact = [{"id": c["id"], "headline": c["headline"], "years": c["years_experience"],
                    "seniority": c["seniority"], "location": c["location"], "remote_ok": c["remote_ok"],
                    "skills": c["skills"], "summary": c["summary"][:300]} for c in pool]
        result = ai.chat_json("ranking", RANK_SYSTEM,
                              json.dumps({"k": k, "brief": brief, "candidates": compact}, separators=(",", ":")),
                              Ranking, ctx)
        by_id = {c["id"]: c for c in pool}
        seen = set()
        for r in result.top:
            if r.candidate_id in by_id and r.candidate_id not in seen:   # drop invented / duplicate ids
                seen.add(r.candidate_id)
                c = by_id[r.candidate_id]
                ranked.append({**r.model_dump(), "full_name": c["full_name"], "headline": c["headline"],
                               "location": c["location"], "similarity": round(float(c["similarity"]), 4)})
        ranked = ranked[:k]

    row = conn.execute(
        "insert into shortlists (brief_id, retrieved, results) values (%s,%s,%s) returning id, created_at",
        (brief_id, len(pool), Jsonb(ranked)),
    ).fetchone()
    cost = conn.execute("select cost_usd, ai_calls from brief_costs where brief_id = %s", (brief_id,)).fetchone()
    return {"shortlist_id": str(row["id"]), "retrieved": len(pool), "relaxed": relaxed, "results": ranked,
            "brief_cost_usd": float(cost["cost_usd"] or 0), "ai_calls": cost["ai_calls"]}
