import uuid
from datetime import datetime

import stripe
from fastapi import Depends, FastAPI, HTTPException, Request
from psycopg.types.json import Jsonb
from pydantic import BaseModel

from . import ai, billing, brief as brief_mod, connections, search
from .auth import current_account
from .db import get_conn

app = FastAPI(title="AI Recruiter API", version="1.0")


def employer(acct):
    if not acct["employer_id"]:
        raise HTTPException(409, "create an employer profile first")
    return acct["employer_id"]


def require_active(conn, acct):
    if not billing.can_create_briefs(conn, acct["id"]):
        raise HTTPException(402, "subscription inactive: account is read-only")


# ---------------------------------------------------------------- employer
class EmployerIn(BaseModel):
    company_name: str


@app.post("/employer")
def create_employer(body: EmployerIn, acct=Depends(current_account), conn=Depends(get_conn)):
    if acct["employer_id"]:
        return {"employer_id": str(acct["employer_id"])}
    row = conn.execute("insert into employers (account_id, company_name) values (%s,%s) returning id",
                       (acct["id"], body.company_name)).fetchone()
    return {"employer_id": str(row["id"])}


@app.get("/me")
def me(acct=Depends(current_account), conn=Depends(get_conn)):
    sub = conn.execute("select status, current_period_end from subscription_current where account_id=%s",
                       (acct["id"],)).fetchone()
    return {"account_id": str(acct["id"]), "email": acct["email"],
            "employer_id": str(acct["employer_id"]) if acct["employer_id"] else None,
            "subscription": sub["status"] if sub else "none",
            "can_create_briefs": billing.can_create_briefs(conn, acct["id"])}


# ---------------------------------------------------------------- briefs
class ChatIn(BaseModel):
    session_id: uuid.UUID | None = None
    message: str


@app.post("/briefs/chat")
def brief_chat(body: ChatIn, acct=Depends(current_account), conn=Depends(get_conn)):
    require_active(conn, acct)
    sid = body.session_id or uuid.uuid4()
    try:
        d = brief_mod.handle_message(conn, account_id=acct["id"], employer_id=employer(acct),
                                     session_id=sid, message=body.message[:4000])
    except ai.AIError as e:
        raise HTTPException(502, str(e))
    return {"session_id": str(sid), "brief": d["brief"], "complete": d["complete"],
            "next_question": d.get("next_question"), "followups_asked": len(d["asked"])}


class CreateBriefIn(BaseModel):
    session_id: uuid.UUID


@app.post("/briefs")
def create_brief(body: CreateBriefIn, acct=Depends(current_account), conn=Depends(get_conn)):
    require_active(conn, acct)
    emp = employer(acct)
    if conn.execute("select 1 from briefs where session_id=%s", (body.session_id,)).fetchone():
        raise HTTPException(409, "brief already created for this session")
    d = brief_mod.load_draft(conn, body.session_id)
    if not d["brief"]:
        raise HTTPException(400, "chat first")
    row = conn.execute(
        "insert into briefs (employer_id, session_id, brief, transcript) values (%s,%s,%s,%s) returning id",
        (emp, body.session_id, Jsonb(d["brief"]), Jsonb(d["transcript"]))).fetchone()
    try:
        sl = search.shortlist(conn, brief_id=row["id"], session_id=body.session_id,
                              employer_id=emp, brief=d["brief"])
    except ai.AIError as e:
        raise HTTPException(502, str(e))
    return {"brief_id": str(row["id"]), "brief": d["brief"], **sl}


@app.get("/briefs")
def list_briefs(acct=Depends(current_account), conn=Depends(get_conn)):
    rows = conn.execute(
        """select b.id::text, b.brief, b.created_at, bc.cost_usd from briefs b
           join brief_costs bc on bc.brief_id = b.id where b.employer_id=%s order by b.created_at desc""",
        (employer(acct),)).fetchall()
    return rows


@app.get("/briefs/{brief_id}/shortlist")
def get_shortlist(brief_id: uuid.UUID, acct=Depends(current_account), conn=Depends(get_conn)):
    row = conn.execute(
        """select s.id::text, s.retrieved, s.results, s.created_at from shortlists s
           join briefs b on b.id = s.brief_id
           where s.brief_id=%s and b.employer_id=%s order by s.created_at desc limit 1""",
        (brief_id, employer(acct))).fetchone()
    if not row:
        raise HTTPException(404)
    return row


# ---------------------------------------------------------------- candidates
@app.post("/candidates/{candidate_id}/{decision}")
def decide(candidate_id: uuid.UUID, decision: str, acct=Depends(current_account), conn=Depends(get_conn)):
    if decision == "connect":
        require_active(conn, acct)
        try:
            return connections.advance(conn, account_id=acct["id"], employer_id=employer(acct),
                                       candidate_id=candidate_id, to="requested")
        except connections.TransitionError as e:
            raise HTTPException(409, str(e))
    if decision not in ("save", "ignore", "unsave"):
        raise HTTPException(404)
    connections.decide(conn, account_id=acct["id"], employer_id=employer(acct), candidate_id=candidate_id,
                       decision={"save": "saved", "ignore": "ignored", "unsave": "unsaved"}[decision])
    return {"ok": True}


@app.get("/saved")
def saved(acct=Depends(current_account), conn=Depends(get_conn)):
    return conn.execute(
        """select c.id::text, c.full_name, c.headline, c.location, d.occurred_at as saved_at
           from candidate_decisions d join candidates c on c.id = d.candidate_id
           where d.employer_id=%s and d.event_type='candidate.saved' order by d.occurred_at desc""",
        (employer(acct),)).fetchall()


@app.get("/connections")
def list_connections(acct=Depends(current_account), conn=Depends(get_conn)):
    return conn.execute(
        """select c.id::text as candidate_id, c.full_name, c.headline, cc.status, cc.payload, cc.occurred_at
           from connections_current cc join candidates c on c.id = cc.candidate_id
           where cc.employer_id=%s order by cc.occurred_at desc""", (employer(acct),)).fetchall()


class AdvanceIn(BaseModel):
    to: str
    interview_at: datetime | None = None
    note: str | None = None


@app.post("/connections/{candidate_id}/status")
def advance(candidate_id: uuid.UUID, body: AdvanceIn, acct=Depends(current_account), conn=Depends(get_conn)):
    try:
        return connections.advance(conn, account_id=acct["id"], employer_id=employer(acct),
                                   candidate_id=candidate_id, to=body.to,
                                   interview_at=body.interview_at, note=body.note)
    except connections.TransitionError as e:
        raise HTTPException(409, str(e))


# ---------------------------------------------------------------- billing
@app.post("/billing/checkout")
def checkout(acct=Depends(current_account), conn=Depends(get_conn)):
    return {"url": billing.create_checkout(conn, acct)}


@app.post("/billing/webhook")
async def webhook(request: Request, conn=Depends(get_conn)):
    payload = await request.body()
    try:
        return billing.handle_webhook(conn, payload, request.headers.get("stripe-signature", ""))
    except (ValueError, stripe.SignatureVerificationError) as e:
        raise HTTPException(400, f"bad webhook: {e}")


@app.get("/health")
def health():
    from . import config
    return {"ok": True, "ai_mode": config.ai_mode(),
            "deepseek": config.deepseek_ready(), "google": config.google_ready()}
