"""Run the test briefs end to end through the API and print the per-brief cost log.

    python -m scripts.run_test_briefs     # uses live models once .env has DeepSeek + Google keys
"""
import json
import sys
from pathlib import Path

from fastapi.testclient import TestClient

from app.main import app

BRIEFS = json.loads((Path(__file__).parent / "test_briefs.json").read_text())


def run(client: TestClient, user="test-runner|runner@example.com") -> list[dict]:
    h = {"X-Dev-User": user}
    client.post("/employer", json={"company_name": "Test Co"}, headers=h)
    me = client.get("/me", headers=h).json()
    if not me["can_create_briefs"]:          # test account only: grant a subscription event
        import time
        from psycopg.types.json import Jsonb
        from app.db import connect
        with connect() as c:
            c.execute("insert into events (account_id, event_type, payload) values (%s,'subscription.status',%s)",
                      (me["account_id"], Jsonb({"status": "active", "stripe_created": int(time.time()),
                                                "source": "test_runner"})))
    out = []
    for b in BRIEFS:
        sid = None
        for msg in b["messages"]:
            r = client.post("/briefs/chat", json={"session_id": sid, "message": msg}, headers=h)
            r.raise_for_status()
            sid = r.json()["session_id"]
        r = client.post("/briefs", json={"session_id": sid}, headers=h)
        r.raise_for_status()
        j = r.json()
        out.append({"name": b["name"], "retrieved": j["retrieved"], "returned": len(j["results"]),
                    "top": j["results"][0]["headline"] if j["results"] else None,
                    "top_fit": j["results"][0]["fit_score"] if j["results"] else None,
                    "ai_calls": j["ai_calls"], "cost_usd": j["brief_cost_usd"]})
    return out


if __name__ == "__main__":
    rows = run(TestClient(app))
    for r in rows:
        print(f"{r['name'][:38]:38} retrieved={r['retrieved']:>2} top10={r['returned']:>2} "
              f"calls={r['ai_calls']} cost=${r['cost_usd']:.5f}  top: {r['top']} ({r['top_fit']})")
    avg = sum(r["cost_usd"] for r in rows) / len(rows)
    print(f"\n{len(rows)} briefs, average ${avg:.5f} per brief, ${avg*100:.2f} per 100 briefs")
    sys.exit(0)
