"""Scheduled reminder emails. Run every 15 minutes from cron:

    */15 * * * *  python -m app.reminders

Code rules decide WHO gets a reminder and WHEN. The AI only writes the
wording, from a small fact object. Each reminder is sent once (dedupe key
stored as a 'reminder.sent' event).
"""
import json
from datetime import datetime, timedelta, timezone

from psycopg.types.json import Jsonb

from . import ai, config
from .db import connect
from .schemas import ReminderCopy

COPY_SYSTEM = """Write a short reminder email to an employer using only the facts
given. Plain, friendly, under 60 words in the body, no made-up details.
Return JSON: {"subject": "...", "body": "..."}"""

STALE_SAVE_DAYS = 3
FEEDBACK_DUE_HOURS = 48


def due_reminders(conn, now: datetime) -> list[dict]:
    """Pure rule evaluation: returns reminders that are due and not yet sent."""
    due = []
    # interviews: 24h and 2h before (window = one cron interval)
    for kind, lo, hi in (("interview_24h", timedelta(hours=2), timedelta(hours=24)),
                         ("interview_2h", timedelta(0), timedelta(hours=2))):
        rows = conn.execute(
            """select employer_id, candidate_id, payload->>'interview_at' as at
               from connections_current
               where status = 'interview_scheduled'
                 and (payload->>'interview_at')::timestamptz > %s
                 and (payload->>'interview_at')::timestamptz <= %s""",
            (now + lo, now + hi)).fetchall()
        for r in rows:
            due.append({**r, "kind": kind, "key": f"{kind}:{r['employer_id']}:{r['candidate_id']}:{r['at']}"})

    # saved > 3 days, no connection started, still saved
    for r in conn.execute(
            """select d.employer_id, d.candidate_id, d.occurred_at from candidate_decisions d
               left join connections_current c using (employer_id, candidate_id)
               where d.event_type = 'candidate.saved' and c.status is null
                 and d.occurred_at <= %s""", (now - timedelta(days=STALE_SAVE_DAYS),)).fetchall():
        due.append({**r, "kind": "stale_save",
                    "key": f"stale_save:{r['employer_id']}:{r['candidate_id']}:{r['occurred_at'].isoformat()}"})

    # interviewed but no feedback after 48h
    for r in conn.execute(
            """select employer_id, candidate_id, occurred_at from connections_current
               where status = 'interviewed' and occurred_at <= %s""",
            (now - timedelta(hours=FEEDBACK_DUE_HOURS),)).fetchall():
        due.append({**r, "kind": "feedback_overdue",
                    "key": f"feedback_overdue:{r['employer_id']}:{r['candidate_id']}:{r['occurred_at'].isoformat()}"})

    sent = {r["k"] for r in conn.execute(
        "select payload->>'key' as k from events where event_type='reminder.sent' and payload->>'key' = any(%s)",
        ([d["key"] for d in due],)).fetchall()} if due else set()
    return [d for d in due if d["key"] not in sent]


def run(now: datetime | None = None, send=None) -> list[dict]:
    now = now or datetime.now(timezone.utc)
    send = send or _send_email
    out = []
    with connect() as conn:
        for d in due_reminders(conn, now):
            facts = conn.execute(
                """select e.company_name as employer_name, a.email, c.full_name as candidate_name, c.headline as role
                   from employers e join accounts a on a.id = e.account_id, candidates c
                   where e.id = %s and c.id = %s""", (d["employer_id"], d["candidate_id"])).fetchone()
            fact_obj = {"kind": d["kind"], "employer_name": facts["employer_name"],
                        "candidate_name": facts["candidate_name"], "role": facts["role"],
                        "interview_at": d.get("at")}
            ctx = ai.CallContext(conn=conn, employer_id=d["employer_id"])
            copy = ai.chat_json("reminder_copy", COPY_SYSTEM, json.dumps(fact_obj), ReminderCopy, ctx)
            # record first, then send: a failed send rolls the record back and cron retries
            conn.execute(
                "insert into events (employer_id, candidate_id, event_type, payload) values (%s,%s,'reminder.sent',%s)",
                (d["employer_id"], d["candidate_id"], Jsonb({"key": d["key"], "kind": d["kind"],
                                                              "subject": copy.subject})))
            send(facts["email"], copy.subject, copy.body)
            out.append({"to": facts["email"], "kind": d["kind"], "subject": copy.subject})
    return out


def _send_email(to, subject, body):
    """Resend / Postmark go here. Logs only until EMAIL_API_KEY is set."""
    key = config.env("RESEND_API_KEY")
    if not key:
        print(f"[email] to={to} subject={subject!r}")
        return
    import httpx
    httpx.post("https://api.resend.com/emails", headers={"Authorization": f"Bearer {key}"}, timeout=20,
               json={"from": config.env("EMAIL_FROM"), "to": [to], "subject": subject, "text": body}
               ).raise_for_status()


if __name__ == "__main__":
    for r in run():
        print(r)
