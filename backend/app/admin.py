from typing import Any

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from app.auth import require_admin
from app.db import (
    get_conn,
    get_fair_use_settings,
    get_plan,
    list_plans,
    update_fair_use_settings,
)

admin_router = APIRouter(prefix="/admin", tags=["admin"])


class UpdatePlanRequest(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=60)
    duration_days: int | None = Field(default=None, ge=1, le=3650)
    price_inr: float | None = Field(default=None, gt=0)
    price_usd: float | None = Field(default=None, gt=0)
    badge: str | None = Field(default=None, max_length=40)
    is_active: bool | None = None


class UpdateFairUseRequest(BaseModel):
    daily_clip_limit: int = Field(..., ge=1, le=10000)
    max_clip_duration_seconds: int = Field(..., ge=10, le=3600)


@admin_router.get("/overview")
async def admin_overview(_admin: dict[str, Any] = Depends(require_admin)):
    plans = list_plans(include_inactive=True)
    fair_use = get_fair_use_settings()
    with get_conn() as conn:
        total_users = conn.execute("SELECT COUNT(*) FROM users").fetchone()[0]
        total_orders = conn.execute("SELECT COUNT(*) FROM payment_orders WHERE status = 'paid'").fetchone()[0]
        recent_subs = conn.execute(
            """
            SELECT s.id, u.email, s.plan_name, s.amount_paid, s.currency, s.gateway, s.expires_at, s.created_at
            FROM subscriptions s
            JOIN users u ON u.id = s.user_id
            ORDER BY s.created_at DESC
            LIMIT 20
            """
        ).fetchall()

    return {
        "plans": plans,
        "fair_use": fair_use,
        "stats": {
            "total_users": total_users,
            "paid_orders": total_orders,
        },
        "recent_subscriptions": [dict(r) for r in recent_subs],
    }


@admin_router.put("/plans/{plan_id}")
async def admin_update_plan(
    plan_id: str,
    payload: UpdatePlanRequest,
    _admin: dict[str, Any] = Depends(require_admin),
):
    plan = get_plan(plan_id)
    if not plan:
        raise HTTPException(status_code=404, detail="Plan not found.")

    next_name = payload.name if payload.name is not None else plan["name"]
    next_days = payload.duration_days if payload.duration_days is not None else plan["duration_days"]
    next_inr = payload.price_inr if payload.price_inr is not None else plan["price_inr"]
    next_usd = payload.price_usd if payload.price_usd is not None else plan["price_usd"]
    next_badge = payload.badge if payload.badge is not None else plan["badge"]
    next_active = (1 if payload.is_active else 0) if payload.is_active is not None else plan["is_active"]

    with get_conn() as conn:
        conn.execute(
            """
            UPDATE plans
            SET name = ?, duration_days = ?, price_inr = ?, price_usd = ?, badge = ?, is_active = ?
            WHERE id = ?
            """,
            (next_name, next_days, next_inr, next_usd, next_badge, next_active, plan["id"]),
        )

    return {"plan": get_plan(plan["id"])}


@admin_router.put("/settings")
async def admin_update_settings(
    payload: UpdateFairUseRequest,
    _admin: dict[str, Any] = Depends(require_admin),
):
    updated = update_fair_use_settings(
        daily_clip_limit=payload.daily_clip_limit,
        max_clip_duration_seconds=payload.max_clip_duration_seconds,
    )
    return {"fair_use": updated}
