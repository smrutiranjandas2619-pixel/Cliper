import hashlib
import secrets
import time
from datetime import datetime, timezone
from typing import Any

import httpx
import jwt
from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from jwt import InvalidTokenError
from pydantic import BaseModel, Field

from app.config import settings
from app.db import (
    get_conn,
    get_subscription_summary,
    get_user_by_email,
    get_user_by_id,
    hash_password,
    increment_token_version,
    verify_password,
)

auth_router = APIRouter(prefix="/auth", tags=["auth"])


def create_access_token(user: dict[str, Any]) -> str:
    """Sign a revocable HS256 JWT containing sub, email, is_admin, tv, iat, and exp."""
    now = int(time.time())
    payload = {
        "sub": user["id"],
        "email": user["email"],
        "is_admin": bool(user["is_admin"]),
        "tv": int(user.get("token_version", 1)),
        "iat": now,
        "exp": now + settings.jwt_exp_hours * 3600,
    }
    return jwt.encode(payload, settings.jwt_secret, algorithm="HS256")


def decode_access_token(token: str) -> dict[str, Any] | None:
    """Verify HS256 JWT signature and required claims (exp, iat, sub)."""
    try:
        return jwt.decode(
            token,
            settings.jwt_secret,
            algorithms=["HS256"],
            options={"require": ["exp", "iat", "sub"]},
        )
    except InvalidTokenError:
        return None


def extract_token_from_request(request: Request) -> str | None:
    auth_header = request.headers.get("authorization")
    if auth_header and auth_header.lower().startswith("bearer "):
        return auth_header[7:].strip()
    query_token = request.query_params.get("token")
    if query_token:
        return query_token.strip()
    cookie_token = request.cookies.get("cliper_token")
    if cookie_token:
        return cookie_token.strip()
    return None


def get_optional_user(request: Request) -> dict[str, Any] | None:
    token = extract_token_from_request(request)
    if not token:
        return None
    payload = decode_access_token(token)
    if not payload:
        return None
    try:
        token_tv = int(payload.get("tv"))
    except (TypeError, ValueError):
        return None
    user = get_user_by_id(str(payload.get("sub", "")))
    if not user or token_tv != int(user.get("token_version", 1)):
        return None
    return user


def get_current_user(request: Request) -> dict[str, Any]:
    user = get_optional_user(request)
    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Please sign up or log in to continue.",
        )
    return user


def require_active_subscription(request: Request) -> dict[str, Any]:
    user = get_optional_user(request)
    if not user:
        raise HTTPException(
            status_code=status.HTTP_402_PAYMENT_REQUIRED,
            detail="Subscription required. Please sign in and choose a plan to continue.",
        )
    sub = get_subscription_summary(user["id"])
    if not sub["has_active_plan"]:
        msg = (
            "Your plan has expired. Please renew to create or download clips."
            if sub["status"] == "expired"
            else "Subscription required. Choose a plan to continue."
        )
        raise HTTPException(
            status_code=status.HTTP_402_PAYMENT_REQUIRED,
            detail=msg,
        )
    return {"user": user, "subscription": sub}


def require_admin(user: dict[str, Any] = Depends(get_current_user)) -> dict[str, Any]:
    if not user.get("is_admin"):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Admin access required.",
        )
    return user


class SignupRequest(BaseModel):
    email: str = Field(..., min_length=4, max_length=200)
    password: str = Field(..., min_length=6, max_length=128)
    name: str = Field(default="Creator", min_length=1, max_length=80)


class LoginRequest(BaseModel):
    email: str = Field(..., min_length=4, max_length=200)
    password: str = Field(..., min_length=1, max_length=128)


class GoogleAuthRequest(BaseModel):
    id_token: str | None = None
    email: str | None = None
    name: str | None = None


def _public_user_payload(user: dict[str, Any], token: str | None = None) -> dict[str, Any]:
    sub = get_subscription_summary(user["id"])
    data: dict[str, Any] = {
        "user": {
            "id": user["id"],
            "email": user["email"],
            "name": user["name"],
            "auth_provider": user["auth_provider"],
            "is_admin": bool(user["is_admin"]),
        },
        "subscription": sub,
    }
    if token:
        data["access_token"] = token
    return data


def _set_auth_cookie(response: Response, token: str) -> None:
    response.set_cookie(
        key="cliper_token",
        value=token,
        httponly=True,
        samesite="lax",
        max_age=settings.jwt_exp_hours * 3600,
    )


@auth_router.post("/signup")
async def signup(payload: SignupRequest, response: Response):
    email = payload.email.lower().strip()
    if "@" not in email:
        raise HTTPException(status_code=400, detail="Please enter a valid email address.")
    if get_user_by_email(email):
        raise HTTPException(status_code=409, detail="An account with this email already exists. Please log in.")

    user_id = f"usr_{secrets.token_hex(8)}"
    now = datetime.now(timezone.utc).isoformat()
    with get_conn() as conn:
        conn.execute(
            """
            INSERT INTO users (id, email, name, password_hash, auth_provider, is_admin, created_at)
            VALUES (?, ?, ?, ?, 'email', 0, ?)
            """,
            (user_id, email, payload.name.strip() or email.split("@")[0], hash_password(payload.password), now),
        )
    user = get_user_by_id(user_id)
    assert user is not None
    token = create_access_token(user)
    _set_auth_cookie(response, token)
    return _public_user_payload(user, token)


@auth_router.post("/login")
async def login(payload: LoginRequest, response: Response):
    email = payload.email.lower().strip()
    user = get_user_by_email(email)
    if not user or not verify_password(payload.password, user.get("password_hash")):
        raise HTTPException(status_code=401, detail="Invalid email or password.")
    token = create_access_token(user)
    _set_auth_cookie(response, token)
    return _public_user_payload(user, token)


@auth_router.post("/google")
async def google_login(payload: GoogleAuthRequest, response: Response):
    email: str | None = None
    name: str | None = None
    sub_id: str | None = None

    if payload.id_token and settings.google_client_id:
        async with httpx.AsyncClient(timeout=8.0) as client:
            resp = await client.get(
                "https://oauth2.googleapis.com/tokeninfo",
                params={"id_token": payload.id_token},
            )
            if resp.status_code != 200:
                raise HTTPException(status_code=401, detail="Invalid Google sign-in token.")
            info = resp.json()
            if info.get("aud") != settings.google_client_id:
                raise HTTPException(status_code=401, detail="Google token audience mismatch.")
            email = (info.get("email") or "").lower().strip()
            name = info.get("name") or email.split("@")[0]
            sub_id = info.get("sub")
    elif payload.email and "@" in payload.email:
        # Local development fallback when GOOGLE_CLIENT_ID is not configured
        email = payload.email.lower().strip()
        name = (payload.name or email.split("@")[0]).strip()
        sub_id = f"dev_google_{hashlib.sha256(email.encode()).hexdigest()[:12]}"
    else:
        raise HTTPException(status_code=400, detail="Google sign-in requires a valid Google account.")

    user = get_user_by_email(email)
    if not user:
        user_id = f"usr_{secrets.token_hex(8)}"
        now = datetime.now(timezone.utc).isoformat()
        with get_conn() as conn:
            conn.execute(
                """
                INSERT INTO users (id, email, name, password_hash, auth_provider, google_sub, is_admin, created_at)
                VALUES (?, ?, ?, NULL, 'google', ?, 0, ?)
                """,
                (user_id, email, name, sub_id, now),
            )
        user = get_user_by_id(user_id)

    assert user is not None
    token = create_access_token(user)
    _set_auth_cookie(response, token)
    return _public_user_payload(user, token)


@auth_router.post("/logout")
async def logout(request: Request, response: Response):
    user = get_optional_user(request)
    if user:
        increment_token_version(user["id"])
    response.delete_cookie("cliper_token")
    return {"ok": True}


@auth_router.get("/me")
async def get_me(user: dict[str, Any] = Depends(get_current_user)):
    return _public_user_payload(user)
