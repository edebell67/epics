"""Save / ignore / connect, and the connection status sequence (enforced in code)."""
from datetime import datetime

from psycopg.types.json import Jsonb

# status -> allowed next statuses. Anything else is rejected.
TRANSITIONS = {
    None:                  {"requested"},
    "requested":           {"accepted", "declined", "withdrawn"},
    "accepted":            {"interview_scheduled", "withdrawn"},
    "interview_scheduled": {"interview_scheduled", "interviewed", "withdrawn"},   # reschedule allowed
    "interviewed":         {"feedback_given"},
    "feedback_given":      {"offer_made", "rejected"},
    "offer_made":          {"hired", "offer_declined"},
    "declined": set(), "withdrawn": set(), "rejected": set(), "hired": set(), "offer_declined": set(),
}


class TransitionError(ValueError):
    pass


def decide(conn, *, account_id, employer_id, candidate_id, decision: str):
    assert decision in ("saved", "ignored", "unsaved")
    conn.execute(
        "insert into events (account_id, employer_id, candidate_id, event_type) values (%s,%s,%s,%s)",
        (account_id, employer_id, candidate_id, f"candidate.{decision}"),
    )


def current_status(conn, employer_id, candidate_id) -> str | None:
    row = conn.execute("select status from connections_current where employer_id=%s and candidate_id=%s",
                       (employer_id, candidate_id)).fetchone()
    return row["status"] if row else None


def advance(conn, *, account_id, employer_id, candidate_id, to: str,
            interview_at: datetime | None = None, note: str | None = None) -> dict:
    # serialise transitions for this pair so two requests can't both pass the check
    conn.execute("select pg_advisory_xact_lock(hashtext(%s))", (f"{employer_id}:{candidate_id}",))
    frm = current_status(conn, employer_id, candidate_id)
    if to not in TRANSITIONS.get(frm, set()):
        raise TransitionError(f"cannot go from {frm or 'none'} to {to}")
    if to == "interview_scheduled" and interview_at is None:
        raise TransitionError("interview_at is required")
    payload = {"status": to, "from": frm}
    if interview_at:
        payload["interview_at"] = interview_at.isoformat()
    if note:
        payload["note"] = note
    conn.execute(
        """insert into events (account_id, employer_id, candidate_id, event_type, payload)
           values (%s,%s,%s,'connection.status',%s)""",
        (account_id, employer_id, candidate_id, Jsonb(payload)),
    )
    return payload
