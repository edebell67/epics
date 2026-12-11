import hashlib
import hmac
import json
import time
from datetime import datetime, timedelta, timezone

import psycopg
import pytest

from app import ai, reminders
from tests.conftest import db, set_subscription


def chat_to_brief(client, h, messages):
    sid = None
    for m in messages:
        r = client.post("/briefs/chat", json={"session_id": sid, "message": m}, headers=h)
        assert r.status_code == 200, r.text
        sid = r.json()["session_id"]
    return sid, r.json()


# ------------------------------------------------------------------ database rules
@pytest.mark.parametrize("sql", [
    "update events set event_type='x'",
    "delete from events",
    "update candidates set full_name='x'",
    "delete from ai_calls",
    "truncate events",
])
def test_tables_are_append_only(user, sql):
    with db() as c:
        c.execute("insert into events (event_type) values ('probe')")
        with pytest.raises(psycopg.errors.RaiseException, match="append-only"):
            c.execute(sql)


# ------------------------------------------------------------------ chat -> brief -> shortlist
def test_full_pipeline_returns_top10_from_real_pool(client, user):
    sid, last = chat_to_brief(client, user["h"], [
        "We need a senior backend engineer in London, python and postgres, hybrid.",
        "At least 6 years", "Up to £95k", "Yes, must have right to work"])
    assert last["complete"] is True
    b = last["brief"]
    assert b["seniority"] == "senior" and b["location"] == "London" and "python" in b["must_have_skills"]

    r = client.post("/briefs", json={"session_id": sid}, headers=user["h"])
    assert r.status_code == 200, r.text
    j = r.json()
    assert 30 <= j["retrieved"] <= 50
    assert len(j["results"]) == 10
    scores = [x["fit_score"] for x in j["results"]]
    assert scores == sorted(scores, reverse=True)
    with db() as c:
        for x in j["results"]:
            cand = c.execute("select * from candidates where id=%s", (x["candidate_id"],)).fetchone()
            assert cand["right_to_work_uk"] is True
            if "any_location" not in j["relaxed"]:
                assert cand["location"] == "London" or cand["remote_ok"]
            tol = 3 if "years_tolerance_3" in j["relaxed"] else 1
            assert cand["years_experience"] >= 6 - tol
        log = c.execute("select call_site, model from ai_calls where session_id=%s", (sid,)).fetchall()
    sites = {l["call_site"] for l in log}
    assert {"brief_extract", "followup_wording", "embed_query", "ranking"} <= sites
    assert {l["model"] for l in log if l["call_site"] == "ranking"} == {"deepseek-v4-pro"}
    assert j["brief_cost_usd"] > 0

    again = client.post("/briefs", json={"session_id": sid}, headers=user["h"])
    assert again.status_code == 409
    got = client.get(f"/briefs/{j['brief_id']}/shortlist", headers=user["h"]).json()
    assert len(got["results"]) == 10


def test_code_picks_followup_field_and_caps_at_six(client, user):
    sid = None
    asked = []
    for _ in range(10):
        r = client.post("/briefs/chat", json={"session_id": sid, "message": "not sure yet"},
                        headers=user["h"]).json()
        sid = r["session_id"]
        if r["complete"]:
            break
        asked.append(r["next_question"])
    assert r["followups_asked"] == 6 and r["complete"]
    assert "job title" in asked[0].lower()          # FIELD_ORDER[0] = role_title


def test_ai_call_budget_per_message():
    ctx = ai.CallContext(max_calls=6)
    for _ in range(6):
        ctx.spend()
    with pytest.raises(ai.AIError):
        ctx.spend()


def test_ranking_drops_invented_ids(client, user, monkeypatch):
    real = ai.FakeLLM.ranking

    def bad(self, u):
        out = real(self, u)
        out["top"].insert(0, {"candidate_id": "00000000-0000-0000-0000-000000000000",
                              "fit_score": 99, "why": "hallucinated", "gaps": []})
        return out
    monkeypatch.setattr(ai.FakeLLM, "ranking", bad)
    sid, _ = chat_to_brief(client, user["h"], [
        "Mid frontend engineer, react and typescript, fully remote, 3 years, £65k, not required"])
    j = client.post("/briefs", json={"session_id": sid}, headers=user["h"]).json()
    assert all(x["candidate_id"] != "00000000-0000-0000-0000-000000000000" for x in j["results"])


def test_ignored_candidates_are_excluded(client, user):
    msgs = ["Data engineer with dbt and airflow, Manchester, hybrid, 4 years, £75k, yes required"]
    sid, _ = chat_to_brief(client, user["h"], msgs)
    first = client.post("/briefs", json={"session_id": sid}, headers=user["h"]).json()["results"]
    top = first[0]["candidate_id"]
    assert client.post(f"/candidates/{top}/ignore", headers=user["h"]).status_code == 200
    sid2, _ = chat_to_brief(client, user["h"], msgs)
    second = client.post("/briefs", json={"session_id": sid2}, headers=user["h"]).json()["results"]
    assert top not in {x["candidate_id"] for x in second}


# ------------------------------------------------------------------ subscription
def test_lapsed_account_is_read_only(client, user):
    sid, _ = chat_to_brief(client, user["h"], ["Accountant, xero and excel, Cardiff, hybrid, mid, 3 years, £45k"])
    set_subscription(user["account_id"], "past_due")
    assert client.post("/briefs/chat", json={"message": "hi"}, headers=user["h"]).status_code == 402
    assert client.post("/briefs", json={"session_id": sid}, headers=user["h"]).status_code == 402
    assert client.get("/briefs", headers=user["h"]).status_code == 200      # data still visible
    assert client.get("/saved", headers=user["h"]).status_code == 200
    assert client.get("/me", headers=user["h"]).json()["can_create_briefs"] is False


def signed(payload: dict, secret="whsec_test_secret", ts=None):
    body = json.dumps(payload)
    ts = ts or int(time.time())
    sig = hmac.new(secret.encode(), f"{ts}.{body}".encode(), hashlib.sha256).hexdigest()
    return body, {"stripe-signature": f"t={ts},v1={sig}", "content-type": "application/json"}


def sub_event(eid, account_id, status, created):
    return {"id": eid, "object": "event", "type": "customer.subscription.updated", "created": created,
            "data": {"object": {"id": "sub_123", "object": "subscription", "status": status,
                                "metadata": {"account_id": account_id},
                                "items": {"data": [{"current_period_end": int(time.time()) + 365 * 86400}]}}}}


def test_webhook_signature_idempotency_and_ordering(client, user):
    acct = user["account_id"]
    now = int(time.time())
    body, h = signed(sub_event("evt_a", acct, "active", now))
    h["stripe-signature"] = h["stripe-signature"][:-4] + "0000"
    assert client.post("/billing/webhook", content=body, headers=h).status_code == 400   # bad signature

    body, h = signed(sub_event("evt_b", acct, "canceled", now + 10))
    assert client.post("/billing/webhook", content=body, headers=h).json()["status"] == "processed"
    assert client.post("/billing/webhook", content=body, headers=h).json()["status"] == "duplicate"
    assert client.get("/me", headers=user["h"]).json()["subscription"] == "canceled"

    body, h = signed(sub_event("evt_c", acct, "active", now + 5))   # older event arrives late
    assert client.post("/billing/webhook", content=body, headers=h).json()["status"] == "processed"
    assert client.get("/me", headers=user["h"]).json()["subscription"] == "canceled"


# ------------------------------------------------------------------ connections
def any_candidate():
    with db() as c:
        return str(c.execute("select id from candidates order by random() limit 1").fetchone()["id"])


def test_connection_sequence_is_enforced(client, user):
    cid = any_candidate()
    h = user["h"]
    bad = client.post(f"/connections/{cid}/status", json={"to": "hired"}, headers=h)
    assert bad.status_code == 409
    assert client.post(f"/candidates/{cid}/connect", headers=h).status_code == 200
    assert client.post(f"/candidates/{cid}/connect", headers=h).status_code == 409       # already requested
    assert client.post(f"/connections/{cid}/status", json={"to": "accepted"}, headers=h).status_code == 200
    assert client.post(f"/connections/{cid}/status", json={"to": "interview_scheduled"},
                       headers=h).status_code == 409                                     # needs interview_at
    at = (datetime.now(timezone.utc) + timedelta(days=2)).isoformat()
    assert client.post(f"/connections/{cid}/status", json={"to": "interview_scheduled", "interview_at": at},
                       headers=h).status_code == 200
    assert client.post(f"/connections/{cid}/status", json={"to": "offer_made"}, headers=h).status_code == 409
    conns = client.get("/connections", headers=h).json()
    assert conns[0]["status"] == "interview_scheduled"


# ------------------------------------------------------------------ reminders
def test_reminder_rules_and_dedupe(client, user):
    h = user["h"]
    now = datetime.now(timezone.utc)
    c1, c2, c3 = any_candidate(), any_candidate(), any_candidate()
    for cid, at in ((c1, now + timedelta(hours=20)),):
        client.post(f"/candidates/{cid}/connect", headers=h)
        client.post(f"/connections/{cid}/status", json={"to": "accepted"}, headers=h)
        client.post(f"/connections/{cid}/status", json={"to": "interview_scheduled",
                                                        "interview_at": at.isoformat()}, headers=h)
    client.post(f"/candidates/{c2}/save", headers=h)
    for to, extra in (("requested", None), ("accepted", None),
                      ("interview_scheduled", (now - timedelta(hours=1)).isoformat()), ("interviewed", None)):
        body = {"to": to, **({"interview_at": extra} if extra else {})}
        assert client.post(f"/connections/{c3}/status", json=body, headers=h).status_code == 200

    sent = []
    send = lambda to, s, b: sent.append((to, s))   # noqa: E731
    first = reminders.run(now=now, send=send)
    kinds = {r["kind"] for r in first if r["to"] == user["email"]}
    assert "interview_24h" in kinds and "stale_save" not in kinds

    assert not [r for r in reminders.run(now=now, send=send) if r["to"] == user["email"]]   # deduped

    later = reminders.run(now=now + timedelta(hours=19), send=send)
    assert "interview_2h" in {r["kind"] for r in later if r["to"] == user["email"]}

    much_later = reminders.run(now=now + timedelta(days=4), send=send)
    late_kinds = {r["kind"] for r in much_later if r["to"] == user["email"]}
    assert {"stale_save", "feedback_overdue"} <= late_kinds
