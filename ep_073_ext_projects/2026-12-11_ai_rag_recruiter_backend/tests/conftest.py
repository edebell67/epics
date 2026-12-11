import os
import subprocess

os.environ["AI_MODE"] = "fake"          # tests never call paid APIs
os.environ["AUTH_DEV_BYPASS"] = "1"
os.environ.setdefault("STRIPE_WEBHOOK_SECRET", "whsec_test_secret")
ADMIN = os.environ.get("TEST_ADMIN_URL", "postgresql://postgres@/postgres?host=/tmp/pg&port=5433")
TEST_DB = "talent_test"
os.environ["DATABASE_URL"] = ADMIN.replace("/postgres?", f"/{TEST_DB}?")

import psycopg  # noqa: E402
import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from psycopg.types.json import Jsonb  # noqa: E402

from pathlib import Path  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent


@pytest.fixture(scope="session", autouse=True)
def database():
    with psycopg.connect(ADMIN, autocommit=True) as c:
        c.execute(f"drop database if exists {TEST_DB}")
        c.execute(f"create database {TEST_DB}")
    with psycopg.connect(os.environ["DATABASE_URL"], autocommit=True) as c:
        c.execute((ROOT / "db" / "schema.sql").read_text())
    from scripts.seed_candidates import seed
    seed(400)
    yield


@pytest.fixture
def client():
    from app.main import app
    return TestClient(app)


_n = [0]


@pytest.fixture
def user(client):
    """A fresh account with an employer and an active subscription."""
    _n[0] += 1
    h = {"X-Dev-User": f"user-{_n[0]}-{os.getpid()}|u{_n[0]}@example.com"}
    client.post("/employer", json={"company_name": f"Co {_n[0]}"}, headers=h).raise_for_status()
    acct = client.get("/me", headers=h).json()
    set_subscription(acct["account_id"], "active")
    return {"h": h, **acct}


def set_subscription(account_id, status, created=None):
    import time
    with psycopg.connect(os.environ["DATABASE_URL"]) as c:
        c.execute("insert into events (account_id, event_type, payload) values (%s,'subscription.status',%s)",
                  (account_id, Jsonb({"status": status, "stripe_created": created or int(time.time())})))


def db():
    from psycopg.rows import dict_row
    return psycopg.connect(os.environ["DATABASE_URL"], row_factory=dict_row)
