"""Generate synthetic UK candidate profiles and insert them with batched embeddings.

    python -m scripts.seed_candidates 500
"""
import random
import sys

from app import embeddings
from app.ai import CallContext
from app.db import connect, vec

ROLES = {
    "Backend Engineer": ["python", "django", "fastapi", "postgres", "aws", "docker", "go", "kubernetes", "sql"],
    "Frontend Engineer": ["react", "next.js", "typescript", "figma", "node"],
    "Full Stack Engineer": ["react", "typescript", "node", "postgres", "aws", "python", "next.js"],
    "Data Engineer": ["python", "sql", "dbt", "airflow", "gcp", "data engineering", "postgres"],
    "DevOps Engineer": ["aws", "terraform", "kubernetes", "docker", "gcp", "azure"],
    "Machine Learning Engineer": ["python", "pytorch", "machine learning", "gcp", "sql", "docker"],
    "Product Manager": ["product management", "sql", "figma", "hubspot"],
    "Sales Manager": ["sales", "salesforce", "hubspot"],
    "Accountant": ["accounting", "xero", "excel"],
    "Marketing Manager": ["marketing", "seo", "hubspot", "excel"],
}
CITIES = ["London", "London", "London", "Manchester", "Leeds", "Bristol", "Birmingham", "Edinburgh", "Glasgow", "Cardiff"]
FIRST = ["Amelia", "Oliver", "Priya", "James", "Sofia", "Kwame", "Hannah", "Tom", "Aisha", "Daniel",
         "Chloe", "Ravi", "Emily", "Luca", "Grace", "Ben", "Zara", "Sam", "Ella", "Josh", "Nadia", "Ollie"]
LAST = ["Smith", "Patel", "Jones", "Okafor", "Williams", "Khan", "Brown", "Taylor", "Nowak", "Evans",
        "Murphy", "Chen", "Hughes", "Ali", "Walker", "Reid", "Silva", "Wright", "Begum", "Clarke"]
SECTORS = ["fintech", "e-commerce", "health tech", "a SaaS scale-up", "a logistics firm", "an agency",
           "the public sector", "a marketplace start-up", "insurance", "energy"]


def profile(rng: random.Random) -> dict:
    role, pool = rng.choice(list(ROLES.items()))
    years = rng.randint(1, 16)
    seniority = "junior" if years < 3 else "mid" if years < 6 else "senior" if years < 11 else "lead"
    skills = sorted(set(rng.sample(pool, k=min(len(pool), rng.randint(2, 5)))))
    base = {"junior": 32, "mid": 50, "senior": 72, "lead": 95}[seniority]
    sector = rng.choice(SECTORS)
    name = f"{rng.choice(FIRST)} {rng.choice(LAST)}"
    city = rng.choice(CITIES)
    return {
        "full_name": name,
        "headline": f"{seniority.title()} {role}, {sector}",
        "location": city,
        "remote_ok": rng.random() < 0.45,
        "right_to_work_uk": rng.random() < 0.88,
        "years_experience": years,
        "seniority": seniority,
        "salary_min_gbp": int((base + rng.randint(-6, 12)) * 1000),
        "skills": skills,
        "summary": (f"{role} with {years} years' experience in {sector}. Works mainly with "
                    f"{', '.join(skills)}. Based in {city}"
                    f"{', open to remote' if rng.random() < 0.5 else ''}. "
                    f"{rng.choice(['Led a team of 4.', 'Shipped a payments platform.', 'Cut infra cost 30%.', 'Built a data warehouse from scratch.', 'Mentors juniors.', 'Grew pipeline 2x in a year.', 'Owned a product line end to end.'])}"),
    }


def seed(n: int, seed_value: int = 7) -> int:
    rng = random.Random(seed_value)
    rows = [profile(rng) for _ in range(n)]
    texts = [f"{r['headline']}. {r['summary']} Skills: {', '.join(r['skills'])}" for r in rows]
    with connect() as conn:
        vecs = embeddings.embed(texts, "embed_document", CallContext(conn=conn))   # batched (250/request)
        with conn.cursor() as cur:
            cur.executemany(
                """insert into candidates (full_name, headline, location, remote_ok, right_to_work_uk,
                     years_experience, seniority, salary_min_gbp, skills, summary, embedding, embedding_model)
                   values (%(full_name)s,%(headline)s,%(location)s,%(remote_ok)s,%(right_to_work_uk)s,
                     %(years_experience)s,%(seniority)s,%(salary_min_gbp)s,%(skills)s,%(summary)s,%(embedding)s::vector,%(model)s)""",
                [{**r, "embedding": vec(v), "model": embeddings.active_model()} for r, v in zip(rows, vecs)])
    return n


if __name__ == "__main__":
    print("inserted", seed(int(sys.argv[1]) if len(sys.argv) > 1 else 500))
