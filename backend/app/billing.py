import hashlib
import hmac
import json
import secrets
from datetime import datetime, timezone
from typing import Any, Literal

import httpx
from fastapi import APIRouter, Depends, HTTPException, Request, status
from pydantic import BaseModel

from app.auth import get_current_user
from app.config import settings
from app.db import (
    activate_or_extend_subscription,
    get_conn,
    get_plan,
    get_subscription_summary,
    list_plans,
)

billing_router = APIRouter(tags=["billing"])


def _enrich_plan(plan: dict[str, Any], one_day_inr: float, one_day_usd: float) -> dict[str, Any]:
    days = max(1, int(plan["duration_days"]))
    per_day_inr = round(float(plan["price_inr"]) / days, 1)
    per_day_usd = round(float(plan["price_usd"]) / days, 2)
    savings_pct = 0
    if days > 1 and one_day_inr > 0:
        savings_pct = max(0, round((1 - (per_day_inr / one_day_inr)) * 100))
    return {
        **plan,
        "per_day_inr": per_day_inr,
        "per_day_usd": per_day_usd,
        "savings_percent": savings_pct,
    }


@billing_router.get("/plans")
async def get_public_plans():
    plans = list_plans(include_inactive=False)
    base_plan = next((p for p in plans if p["duration_days"] == 1), plans[0] if plans else None)
    one_day_inr = float(base_plan["price_inr"]) if base_plan else 49.0
    one_day_usd = float(base_plan["price_usd"]) if base_plan else 0.99
    return {
        "plans": [_enrich_plan(p, one_day_inr, one_day_usd) for p in plans],
        "gateways": {
            "razorpay_configured": bool(settings.razorpay_key_id and settings.razorpay_key_secret),
            "stripe_configured": bool(settings.stripe_secret_key),
        },
    }


@billing_router.get("/billing/subscription")
async def get_my_subscription(user: dict[str, Any] = Depends(get_current_user)):
    return get_subscription_summary(user["id"])


class CheckoutRequest(BaseModel):
    plan_id: str
    currency: Literal["INR", "USD"] = "INR"
    gateway: Literal["razorpay", "stripe"] = "razorpay"


@billing_router.post("/billing/checkout")
async def create_checkout_order(payload: CheckoutRequest, user: dict[str, Any] = Depends(get_current_user)):
    plan = get_plan(payload.plan_id)
    if not plan or not plan.get("is_active"):
        raise HTTPException(status_code=404, detail="Selected plan not found.")

    amount = float(plan["price_inr"] if payload.currency == "INR" else plan["price_usd"])
    amount_minor = int(round(amount * 100))
    order_id = f"ord_{secrets.token_hex(8)}"
    gateway_order_id = f"gw_{secrets.token_hex(8)}"
    now = datetime.now(timezone.utc).isoformat()
    mode = "sandbox"
    checkout_url: str | None = None

    if payload.gateway == "razorpay" and settings.razorpay_key_id and settings.razorpay_key_secret:
        async with httpx.AsyncClient(timeout=10.0) as client:
            resp = await client.post(
                "https://api.razorpay.com/v1/orders",
                auth=(settings.razorpay_key_id, settings.razorpay_key_secret),
                json={
                    "amount": amount_minor,
                    "currency": payload.currency,
                    "receipt": order_id,
                    "notes": {"order_id": order_id, "user_id": user["id"], "plan_id": plan["id"]},
                },
            )
            if resp.status_code >= 400:
                raise HTTPException(status_code=502, detail="Failed to initialize Razorpay order.")
            gateway_order_id = resp.json()["id"]
            mode = "live"

    elif payload.gateway == "stripe" and settings.stripe_secret_key:
        async with httpx.AsyncClient(timeout=10.0) as client:
            resp = await client.post(
                "https://api.stripe.com/v1/checkout/sessions",
                headers={"Authorization": f"Bearer {settings.stripe_secret_key}"},
                data={
                    "mode": "payment",
                    "success_url": f"{settings.cors_origins.split(',')[0]}/?checkout=success&order_id={order_id}",
                    "cancel_url": f"{settings.cors_origins.split(',')[0]}/?checkout=cancelled",
                    "line_items[0][price_data][currency]": payload.currency.lower(),
                    "line_items[0][price_data][product_data][name]": f"Cliper {plan['name']} Pass",
                    "line_items[0][price_data][unit_amount]": str(amount_minor),
                    "line_items[0][quantity]": "1",
                    "metadata[order_id]": order_id,
                    "metadata[user_id]": user["id"],
                    "metadata[plan_id]": plan["id"],
                },
            )
            if resp.status_code >= 400:
                raise HTTPException(status_code=502, detail="Failed to initialize Stripe Checkout.")
            sdata = resp.json()
            gateway_order_id = sdata["id"]
            checkout_url = sdata.get("url")
            mode = "live"

    with get_conn() as conn:
        conn.execute(
            """
            INSERT INTO payment_orders (
                order_id, user_id, plan_id, currency, amount, gateway, status, gateway_order_id, created_at
            )
            VALUES (?, ?, ?, ?, ?, ?, 'created', ?, ?)
            """,
            (order_id, user["id"], plan["id"], payload.currency, amount, payload.gateway, gateway_order_id, now),
        )

    return {
        "order_id": order_id,
        "gateway": payload.gateway,
        "gateway_order_id": gateway_order_id,
        "mode": mode,
        "currency": payload.currency,
        "amount": amount,
        "amount_minor": amount_minor,
        "plan": plan,
        "razorpay_key_id": settings.razorpay_key_id,
        "checkout_url": checkout_url,
    }


def _complete_order_from_webhook(order_id: str, payment_id: str) -> dict[str, Any]:
    with get_conn() as conn:
        row = conn.execute("SELECT * FROM payment_orders WHERE order_id = ?", (order_id,)).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Payment order not found.")
        order = dict(row)
        if order["status"] == "paid":
            return get_subscription_summary(order["user_id"])

        plan = get_plan(order["plan_id"])
        if not plan:
            raise HTTPException(status_code=404, detail="Plan associated with order not found.")

        conn.execute(
            "UPDATE payment_orders SET status = 'paid', paid_at = ? WHERE order_id = ?",
            (datetime.now(timezone.utc).isoformat(), order_id),
        )

    return activate_or_extend_subscription(
        user_id=order["user_id"],
        plan=plan,
        currency=order["currency"],
        amount_paid=float(order["amount"]),
        gateway=order["gateway"],
        payment_id=payment_id,
    )


@billing_router.post("/billing/webhook/razorpay")
async def razorpay_webhook(request: Request):
    raw_body = await request.body()
    if settings.razorpay_webhook_secret:
        signature = request.headers.get("x-razorpay-signature", "")
        expected = hmac.new(
            settings.razorpay_webhook_secret.encode("utf-8"),
            raw_body,
            hashlib.sha256,
        ).hexdigest()
        if not hmac.compare_digest(signature, expected):
            raise HTTPException(status_code=400, detail="Invalid Razorpay webhook signature.")

    event = json.loads(raw_body.decode("utf-8"))
    payment_entity = ((event.get("payload") or {}).get("payment") or {}).get("entity") or {}
    notes = payment_entity.get("notes") or {}
    order_id = notes.get("order_id") or event.get("order_id")
    payment_id = payment_entity.get("id") or f"rzp_{secrets.token_hex(6)}"
    if not order_id:
        raise HTTPException(status_code=400, detail="Missing order_id in Razorpay webhook.")

    sub = _complete_order_from_webhook(order_id, payment_id)
    return {"ok": True, "subscription": sub}


@billing_router.post("/billing/webhook/stripe")
async def stripe_webhook(request: Request):
    raw_body = await request.body()
    if settings.stripe_webhook_secret:
        sig_header = request.headers.get("stripe-signature", "")
        parts = dict(item.split("=", 1) for item in sig_header.split(",") if "=" in item)
        timestamp = parts.get("t", "")
        v1 = parts.get("v1", "")
        signed_payload = f"{timestamp}.{raw_body.decode('utf-8')}".encode("utf-8")
        expected = hmac.new(
            settings.stripe_webhook_secret.encode("utf-8"),
            signed_payload,
            hashlib.sha256,
        ).hexdigest()
        if not v1 or not hmac.compare_digest(v1, expected):
            raise HTTPException(status_code=400, detail="Invalid Stripe webhook signature.")

    event = json.loads(raw_body.decode("utf-8"))
    obj = (event.get("data") or {}).get("object") or {}
    metadata = obj.get("metadata") or {}
    order_id = metadata.get("order_id") or event.get("order_id")
    payment_id = obj.get("payment_intent") or obj.get("id") or f"str_{secrets.token_hex(6)}"
    if not order_id:
        raise HTTPException(status_code=400, detail="Missing order_id in Stripe webhook.")

    sub = _complete_order_from_webhook(order_id, payment_id)
    return {"ok": True, "subscription": sub}


class SimulateWebhookRequest(BaseModel):
    order_id: str


@billing_router.post("/billing/webhook/simulate")
async def simulate_webhook(
    payload: SimulateWebhookRequest,
    user: dict[str, Any] = Depends(get_current_user),
):
    """Test-mode webhook verification when live Razorpay/Stripe keys are not configured."""
    if settings.razorpay_webhook_secret or settings.stripe_webhook_secret:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Live payment webhook secrets are active; simulated payments are disabled.",
        )

    with get_conn() as conn:
        row = conn.execute("SELECT user_id FROM payment_orders WHERE order_id = ?", (payload.order_id,)).fetchone()
    if not row or row["user_id"] != user["id"]:
        raise HTTPException(status_code=404, detail="Order not found for current user.")

    sub = _complete_order_from_webhook(payload.order_id, f"sim_{secrets.token_hex(6)}")
    return {"ok": True, "subscription": sub}
