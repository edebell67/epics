"""Chat to structured brief.

Per employer message:
  1. Flash extracts any brief fields stated in the message (strict JSON).
  2. CODE picks the next missing field to ask about (fixed priority order).
  3. Flash only words that question.
Max 6 follow-up questions per brief; after that the brief is completed as-is.
"""
import json

from psycopg.types.json import Jsonb

from . import ai, config
from .schemas import BriefExtraction, FollowupWording, HiringBrief

FIELD_ORDER = ["role_title", "seniority", "must_have_skills", "location", "work_mode",
               "min_years_experience", "salary_max_gbp", "right_to_work_uk_required"]

EXTRACT_SYSTEM = """You turn an employer's chat message into hiring-brief fields.
Return JSON: {"updates": {...}} using ONLY these keys, and only for facts the
employer actually stated in this message (omit anything not stated):
role_title (string), seniority ("junior"|"mid"|"senior"|"lead"),
must_have_skills (array of lowercase strings), nice_to_have_skills (array),
location (UK city), work_mode ("onsite"|"hybrid"|"remote"),
min_years_experience (integer), salary_max_gbp (integer, annual GBP),
right_to_work_uk_required (boolean), summary (one sentence).
Never guess. No extra keys. JSON only."""

WORDING_SYSTEM = """You write one short, friendly follow-up question an AI recruiter
asks an employer. You are told which field to ask about; ask about that field
only, in under 25 words. Return JSON: {"question": "..."}"""


def load_draft(conn, session_id) -> dict:
    row = conn.execute(
        """select payload from events where event_type = 'brief.draft'
           and payload->>'session_id' = %s order by id desc limit 1""",
        (str(session_id),),
    ).fetchone()
    return row["payload"] if row else {"session_id": str(session_id), "brief": {},
                                       "asked": [], "transcript": [], "complete": False}


def next_field(brief: dict, asked: list[str]) -> str | None:
    if len(asked) >= config.limit("max_followup_questions"):
        return None
    for f in FIELD_ORDER:
        if brief.get(f) in (None, []) and asked.count(f) < 2:
            return f
    return None


def handle_message(conn, *, account_id, employer_id, session_id, message: str) -> dict:
    draft = load_draft(conn, session_id)
    if draft["complete"]:
        return draft
    ctx = ai.CallContext(conn=conn, session_id=session_id, employer_id=employer_id)

    ext = ai.chat_json("brief_extract", EXTRACT_SYSTEM,
                       json.dumps({"employer_message": message,
                                   "already_known": {k: v for k, v in draft["brief"].items() if v is not None}}),
                       BriefExtraction, ctx)
    merged = {**draft["brief"], **ext.updates.model_dump(exclude_none=True)}
    brief = HiringBrief.model_validate(merged).model_dump(exclude_none=True)

    field = next_field(brief, draft["asked"])
    question = None
    if field:
        question = ai.chat_json("followup_wording", WORDING_SYSTEM,
                                json.dumps({"field": field, "brief_so_far": brief}),
                                FollowupWording, ctx).question
    draft = {
        "session_id": str(session_id),
        "brief": brief,
        "asked": draft["asked"] + ([field] if field else []),
        "transcript": draft["transcript"] + [{"role": "employer", "text": message}]
                      + ([{"role": "recruiter", "text": question}] if question else []),
        "complete": field is None,
        "next_question": question,
    }
    conn.execute(
        "insert into events (account_id, employer_id, event_type, payload) values (%s,%s,'brief.draft',%s)",
        (account_id, employer_id, Jsonb(draft)),
    )
    return draft
