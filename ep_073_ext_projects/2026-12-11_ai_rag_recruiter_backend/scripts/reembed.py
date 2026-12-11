"""Re-embed every current candidate with the active embedding model.

Run once after switching from fake to live (or changing the embedding model).
Tables are append-only, so each candidate gets a new row that supersedes the
old one; ids of saved / connected candidates are carried in supersedes_id.

    python -m scripts.reembed
"""
from app import embeddings
from app.ai import CallContext
from app.db import connect, vec


def main():
    model = embeddings.active_model()
    with connect() as conn:
        rows = conn.execute(
            "select * from candidates_current where embedding_model is distinct from %s", (model,)).fetchall()
        if not rows:
            print(f"all candidates already embedded with {model}")
            return
        texts = [f"{r['headline']}. {r['summary']} Skills: {', '.join(r['skills'])}" for r in rows]
        vecs = embeddings.embed(texts, "embed_document", CallContext(conn=conn))
        with conn.cursor() as cur:
            cur.executemany(
                """insert into candidates (supersedes_id, full_name, email, headline, location, remote_ok,
                     right_to_work_uk, years_experience, seniority, salary_min_gbp, skills, summary,
                     embedding, embedding_model)
                   values (%(id)s,%(full_name)s,%(email)s,%(headline)s,%(location)s,%(remote_ok)s,
                     %(right_to_work_uk)s,%(years_experience)s,%(seniority)s,%(salary_min_gbp)s,%(skills)s,
                     %(summary)s,%(embedding)s::vector,%(model)s)""",
                [{**r, "embedding": vec(v), "model": model} for r, v in zip(rows, vecs)])
        cost = conn.execute("select sum(cost_usd) c from ai_calls where call_site='embed_document' "
                            "and created_at > now() - interval '5 minutes'").fetchone()["c"]
        print(f"re-embedded {len(rows)} candidates with {model}, cost ${float(cost or 0):.4f}")


if __name__ == "__main__":
    main()
