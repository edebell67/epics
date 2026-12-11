"""Supabase Auth: verify the user's JWT, then map it to an account + employer.

Clerk works the same way: swap the verify step for Clerk's JWKS.
AUTH_DEV_BYPASS=1 accepts an `X-Dev-User: <id>|<email>` header (tests / local only).
"""
import jwt
from fastapi import Depends, Header, HTTPException

from . import config
from .db import get_conn


def _claims(authorization: str | None, x_dev_user: str | None) -> dict:
    if config.env("AUTH_DEV_BYPASS") == "1" and x_dev_user:
        uid, email = x_dev_user.split("|", 1)
        return {"sub": uid, "email": email}
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(401, "missing bearer token")
    try:
        return jwt.decode(authorization[7:], config.env("SUPABASE_JWT_SECRET"),
                          algorithms=["HS256"], audience="authenticated")
    except jwt.PyJWTError as e:
        raise HTTPException(401, f"invalid token: {e}")


def current_account(authorization: str | None = Header(None), x_dev_user: str | None = Header(None),
                    conn=Depends(get_conn)) -> dict:
    c = _claims(authorization, x_dev_user)
    acct = conn.execute("select * from accounts where auth_user_id=%s", (c["sub"],)).fetchone()
    if not acct:
        acct = conn.execute(
            """insert into accounts (auth_user_id, email) values (%s,%s)
               on conflict (auth_user_id) do nothing returning *""", (c["sub"], c.get("email", ""))).fetchone() \
            or conn.execute("select * from accounts where auth_user_id=%s", (c["sub"],)).fetchone()
    emp = conn.execute("select * from employers where account_id=%s order by created_at limit 1",
                       (acct["id"],)).fetchone()
    return {**acct, "employer_id": emp["id"] if emp else None}
