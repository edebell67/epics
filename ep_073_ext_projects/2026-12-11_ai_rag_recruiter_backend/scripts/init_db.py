"""Create the schema (safe to run on every deploy: skips if it already exists).

    python -m scripts.init_db            # schema only
    python -m scripts.init_db --seed 500 # schema + 500 sample candidates if the table is empty
"""
import sys

import psycopg

from app import config


def main():
    with psycopg.connect(config.env("DATABASE_URL"), autocommit=True) as c:
        exists = c.execute("select to_regclass('public.accounts') is not null").fetchone()[0]
        if exists:
            print("schema already present")
        else:
            c.execute((config.ROOT / "db" / "schema.sql").read_text())
            print("schema created")
        if "--seed" in sys.argv:
            n = int(sys.argv[sys.argv.index("--seed") + 1])
            have = c.execute("select count(*) from candidates").fetchone()[0]
            if have:
                print(f"{have} candidates already present, not seeding")
                return
    if "--seed" in sys.argv:
        from scripts.seed_candidates import seed
        print("seeded", seed(n), f"candidates (embeddings: {config.ai_mode()})")


if __name__ == "__main__":
    main()
