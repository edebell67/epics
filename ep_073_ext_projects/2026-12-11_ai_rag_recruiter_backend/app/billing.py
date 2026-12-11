"""One annual Stripe subscription.

- Checkout Session is created server-side (price id never comes from the client).
- Webhook: signature verified, idempotent on Stripe event id (stripe_events PK),
  out-of-order safe (older events than the last applied one are ignored).
- Lapsed = read-only: data stays visible, new briefs are blocked.
"""
import json
from datetime import datetime, timezone

import stripe
from psycopg.types.json import Jsonb

from . import config

ACTIVE = {"active", "trialing"}


def create_checkout(conn, account: dict) -> str:
    stripe.api_key = config.env("STRIPE_SECRET_KEY")
    session = stripe.checkout.Session.create(
        mode="subscription",
        line_items=[{"price": config.env("STRIPE_ANNUAL_PRICE_ID"), "quantity": 1}],
        customer_email=account["email"],
        client_reference_id=str(account["id"]),
        subscription_data={"metadata": {"account_id": str(account["id"])}},
        success_url=config.env("APP_URL", "http://localhost:3000") + "/billing/success?session_id={CHECKOUT_SESSION_ID}",
        cancel_url=config.env("APP_URL", "http://localhost:3000") + "/billing",
    )
    return session.url


def handle_webhook(conn, payload: bytes, signature: str) -> dict:
    # verify the signature (raises on mismatch / stale timestamp), then work on plain JSON
    stripe.WebhookSignature.verify_header(payload.decode(), signature, config.env("STRIPE_WEBHOOK_SECRET"),
                                          tolerance=300)
    event = json.loads(payload)
    first = conn.execute(
        "insert into stripe_events (id, type) values (%s,%s) on conflict (id) do nothing returning id",
        (event["id"], event["type"]),
    ).fetchone()
    if not first:
        return {"status": "duplicate", "id": event["id"]}

    obj = event["data"]["object"]
    if event["type"] == "checkout.session.completed" and obj.get("mode") == "subscription":
        _record(conn, obj["client_reference_id"], "active", None, obj.get("subscription"), event)
    elif event["type"] in ("customer.subscription.created", "customer.subscription.updated",
                           "customer.subscription.deleted"):
        account_id = (obj.get("metadata") or {}).get("account_id")
        if account_id:
            status = "canceled" if event["type"].endswith("deleted") else obj["status"]
            _record(conn, account_id, status, _period_end(obj), obj["id"], event)
    return {"status": "processed", "id": event["id"], "type": event["type"]}


def _period_end(sub) -> int | None:
    if sub.get("current_period_end"):
        return sub["current_period_end"]
    items = (sub.get("items") or {}).get("data") or []          # newer API versions
    return items[0].get("current_period_end") if items else None


def _record(conn, account_id, status, period_end_ts, subscription_id, event):
    last = conn.execute(
        """select (payload->>'stripe_created')::bigint as c from events
           where event_type='subscription.status' and account_id=%s order by id desc limit 1""",
        (account_id,)).fetchone()
    if last and last["c"] and last["c"] > event["created"]:
        return                                                    # stale, out-of-order event
    conn.execute(
        """insert into events (account_id, event_type, payload) values (%s,'subscription.status',%s)""",
        (account_id, Jsonb({
            "status": status, "subscription_id": subscription_id, "stripe_event": event["id"],
            "stripe_created": event["created"],
            "current_period_end": datetime.fromtimestamp(period_end_ts, timezone.utc).isoformat()
            if period_end_ts else None,
        })),
    )


def can_create_briefs(conn, account_id) -> bool:
    row = conn.execute("select status, current_period_end from subscription_current where account_id=%s",
                       (account_id,)).fetchone()
    if not row or row["status"] not in ACTIVE:
        return False
    return row["current_period_end"] is None or row["current_period_end"] > datetime.now(timezone.utc)
