# Phase 1: Authentication & Security Hardening - Pattern Map

**Mapped:** 2026-12-16
**Files analyzed:** 10
**Analogs found:** 9 / 10 (1 new utility has partial `role-match` + research-sourced DOM script pattern)

## File Classification

| New/Modified File | Role | Data Flow | Closest Analog | Match Quality |
|-------------------|------|-----------|----------------|---------------|
| `backend/requirements.txt` | config | declarative | `backend/requirements.txt` | exact |
| `backend/app/db.py` | model / repository | CRUD | `backend/app/db.py` | exact |
| `backend/app/auth.py` | controller / auth service | request-response | `backend/app/auth.py` | exact |
| `backend/app/main.py` | middleware / route controller | request-response | `backend/app/main.py` | exact |
| `backend/tests/test_api.py` | test | request-response | `backend/tests/test_api.py` | exact |
| `frontend/src/lib/api.ts` | utility / API client | request-response | `frontend/src/lib/api.ts` | exact |
| `frontend/src/lib/googleGis.ts` | utility (new) | event-driven | `frontend/src/lib/api.ts` | role-match |
| `frontend/src/context/AuthContext.tsx` | provider / store | event-driven | `frontend/src/context/AuthContext.tsx` | exact |
| `frontend/src/components/PaywallModal.tsx` | component | event-driven | `frontend/src/components/PaywallModal.tsx` | exact |
| `frontend/src/pages/HomePage.tsx` | component (page) | request-response | `frontend/src/pages/HomePage.tsx` | exact |

---

## Pattern Assignments

### `backend/requirements.txt` (config, declarative)

**Analog:** `backend/requirements.txt` (in-place modification)

**Dependency pin pattern** (lines 1-8):
```text
fastapi>=0.115.0
uvicorn[standard]>=0.32.0
yt-dlp>=2025.1.0
pydantic>=2.9.0
pydantic-settings>=2.6.0
redis>=5.2.0
httpx>=0.27.0
pytest>=8.3.0,<9.0.0
```
- Add `PyJWT>=2.9.0` using the same lower-bound `>=` specifier style (note `01-RESEARCH.md` Package Legitimacy Audit gate before installation).

---

### `backend/app/db.py` (model / repository, CRUD)

**Analog:** `backend/app/db.py` (in-place modification)

**Imports & password hashing pattern** (lines 1-32):
```python
import hashlib
import hmac
import json
import secrets
import sqlite3
from contextlib import contextmanager
from datetime import datetime, timedelta, timezone
from typing import Any, Iterator

from app.config import settings
...
def hash_password(password: str) -> str:
    salt = secrets.token_hex(16)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt.encode("utf-8"), 120_000).hex()
    return f"{salt}${digest}"
```

**Connection & transaction context pattern** (lines 35-43):
```python
@contextmanager
def get_conn() -> Iterator[sqlite3.Connection]:
    conn = sqlite3.connect(str(settings.db_path), check_same_thread=False)
    conn.row_factory = sqlite3.Row
    try:
        yield conn
        conn.commit()
    finally:
        conn.close()
```

**Schema DDL & `init_db()` pattern** (lines 46-60, 155-170):
```python
def init_db() -> None:
    with get_conn() as conn:
        cur = conn.cursor()
        cur.executescript(
            """
            CREATE TABLE IF NOT EXISTS users (
                id TEXT PRIMARY KEY,
                email TEXT UNIQUE NOT NULL,
                name TEXT NOT NULL,
                password_hash TEXT,
                auth_provider TEXT NOT NULL DEFAULT 'email',
                google_sub TEXT,
                is_admin INTEGER NOT NULL DEFAULT 0,
                created_at TEXT NOT NULL
            );
            ...
            """
        )
```
- Add `token_version INTEGER NOT NULL DEFAULT 1` inside `CREATE TABLE IF NOT EXISTS users (...)` and run an idempotent `PRAGMA table_info(users)` check + `ALTER TABLE users ADD COLUMN token_version INTEGER NOT NULL DEFAULT 1` right after `cur.executescript(...)` for existing databases.

**Atomic `UPDATE` & lookup return pattern** (lines 216-225, 393-398):
```python
def get_user_by_id(user_id: str) -> dict[str, Any] | None:
    with get_conn() as conn:
        row = conn.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()
    return dict(row) if row else None
...
def mark_clip_downloaded(job_id: str) -> None:
    with get_conn() as conn:
        conn.execute(
            "UPDATE clip_history SET downloaded_count = downloaded_count + 1 WHERE job_id = ?",
            (job_id,),
        )
```
- Model `increment_token_version(user_id: str) -> int`, `update_user_password(user_id: str, new_password: str) -> None` (calling `hash_password` and `SET password_hash = ?, token_version = token_version + 1`), and `update_user_role(user_id: str, is_admin: bool) -> None` (`SET is_admin = ?, token_version = token_version + 1`) on this single-statement `with get_conn() as conn:` transaction pattern.

---

### `backend/app/auth.py` (controller / auth service, request-response)

**Analog:** `backend/app/auth.py` (in-place modification)

**Imports & router setup** (lines 1-24):
```python
import secrets
import time
from datetime import datetime, timezone
from typing import Any

import httpx
from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from pydantic import BaseModel, Field

from app.config import settings
from app.db import (
    get_conn,
    get_subscription_summary,
    get_user_by_email,
    get_user_by_id,
    hash_password,
    verify_password,
)

auth_router = APIRouter(prefix="/auth", tags=["auth"])
```
- Replace `base64`/`hashlib`/`hmac`/`json` manual JWT imports with `import jwt` and `from jwt import InvalidTokenError`, and import `increment_token_version` from `app.db`.

**Token resolution & dependency guard pattern** (lines 77-137):
```python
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
    ...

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
```
- Cache `request.state.auth_user` in `get_optional_user(request)` using module-level `_UNSET = object()` (`cached = getattr(request.state, "auth_user", _UNSET)`) so `None` is cached too.
- Check `payload.get("tv")` against `user.get("token_version", 1)` before caching `user`.
- In `require_active_subscription(request)`, read `getattr(request.state, "subscription", _UNSET)` before calling `get_subscription_summary(user["id"])`.

**Pydantic validation, cookie, & Google `tokeninfo` route pattern** (lines 151-181, 220-271):
```python
class GoogleAuthRequest(BaseModel):
    id_token: str | None = None
    email: str | None = None
    name: str | None = None
...
def _set_auth_cookie(response: Response, token: str) -> None:
    response.set_cookie(
        key="cliper_token",
        value=token,
        httponly=True,
        samesite="lax",
        max_age=settings.jwt_exp_hours * 3600,
    )
...
@auth_router.post("/google")
async def google_login(payload: GoogleAuthRequest, response: Response):
    ...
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
...
@auth_router.post("/logout")
async def logout(response: Response):
    response.delete_cookie("cliper_token")
    return {"ok": True}
```
- Tighten `GoogleAuthRequest` to `id_token: str = Field(..., min_length=1)` (removing `email` and `name`).
- In `google_login`, normalize `(settings.google_client_id or "").strip()`, return `503` if empty, wrap `httpx` in `try ... except httpx.HTTPError:` returning `502`, check `aud`, `str(info.get("email_verified", "")).lower() == "true"`, non-empty `email`, and non-empty `sub`.
- Add `@auth_router.get("/config")` returning `{"google_client_id": (settings.google_client_id or "").strip()}`.
- In `@auth_router.post("/logout")`, accept `request: Request, response: Response`, resolve `user = get_optional_user(request)`, call `increment_token_version(user["id"])` if `user`, then `response.delete_cookie("cliper_token")`.

---

### `backend/app/main.py` (middleware / route controller, request-response)

**Analog:** `backend/app/main.py` (in-place modification)

**Subscription guard middleware pattern** (lines 47-54, 85-109):
```python
PAID_PROTECTED_PREFIXES = (
    "/clip",
    "/api/clip",
    "/status",
    "/api/status",
    "/download",
    "/api/download",
)
...
@app.middleware("http")
async def subscription_guard_middleware(request: Request, call_next):
    """Block /clip, /status, and /download for any user without an active, unexpired subscription."""
    path = request.url.path
    if request.method != "OPTIONS" and any(
        path == p or path.startswith(f"{p}/") for p in PAID_PROTECTED_PREFIXES
    ):
        user = get_optional_user(request)
        if not user:
            return JSONResponse(
                status_code=status.HTTP_402_PAYMENT_REQUIRED,
                content={"detail": "Subscription required. Please sign in and choose a plan to continue."},
            )
        sub = get_subscription_summary(user["id"])
        if not sub["has_active_plan"]:
            detail = (
                "Subscription required: your plan has expired. Please renew to continue."
                if sub["status"] == "expired"
                else "Subscription required. Please choose a plan to continue."
            )
            return JSONResponse(
                status_code=status.HTTP_402_PAYMENT_REQUIRED,
                content={"detail": detail},
            )
    return await call_next(request)
```
- Store `request.state.subscription = sub` right after `sub = get_subscription_summary(user["id"])` so downstream `Depends(require_active_subscription)` reuses both `request.state.auth_user` and `request.state.subscription`.

**Route dependency & fair-use read pattern** (lines 136-169):
```python
@router.post("/clip", response_model=JobStatusResponse, status_code=status.HTTP_202_ACCEPTED)
async def create_clip_job(
    payload: ClipRequest,
    ctx: dict[str, Any] = Depends(require_active_subscription),
):
    user = ctx["user"]
    sub = ctx["subscription"]
    fair_use = get_fair_use_settings()
    ...
    daily_limit = fair_use["daily_clip_limit"]
    ...
    max_dur = fair_use["max_clip_duration_seconds"]
```
- Optionally read `sub["daily_clip_limit"]` and `sub["max_clip_duration_seconds"]` directly from `sub` (already populated by `get_subscription_summary` in `backend/app/db.py` lines 259-260, 279-280) to eliminate the extra `get_fair_use_settings()` SQLite read inside `create_clip_job`.

---

### `backend/tests/test_api.py` (test, request-response)

**Analog:** `backend/tests/test_api.py` (in-place modification)

**Test fixture & `TestClient` + `monkeypatch` + `patch` pattern** (lines 1-24, 84-127, 196-206):
```python
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path
from unittest.mock import AsyncMock, patch

import pytest
from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.config import settings
from app.db import get_conn, init_db
from app.main import app
...
@pytest.fixture(autouse=True)
def isolated_db(tmp_path, monkeypatch):
    db_file = tmp_path / "test_cliper.db"
    monkeypatch.setattr(settings, "db_path", db_file)
    init_db()
    yield
...
def test_admin_edit_prices_and_fair_use_limit():
    with TestClient(app) as client:
        # Non-admin user blocked from admin panel
        u_res = client.post(
            "/api/auth/google",
            json={"email": "user@gmail.com", "name": "Google User"},
        )
        assert u_res.status_code == 200
        u_headers = {"Authorization": f"Bearer {u_res.json()['access_token']}"}
        assert client.get("/api/admin/overview", headers=u_headers).status_code == 403
```
- Replace the `/api/auth/google` call in `test_admin_edit_prices_and_fair_use_limit` (lines 199-203) with `/api/auth/signup` so the non-admin test does not depend on the removed bypass.
- Follow the `isolated_db` + `monkeypatch.setattr` + `patch(..., new=AsyncMock(...))` + `TestClient(app)` pattern for new tests covering `AUTH-01` (`GET /api/auth/config`, `503` unconfigured, `422` email-only payload, mocked `httpx.AsyncClient.get` for `tokeninfo`), `AUTH-02` (`PyJWT` tampering/expiration/missing claims, legacy `users` table migration via `init_db()`, `POST /api/auth/logout`, `update_user_password`, `update_user_role`), and `AUTH-03` (call-count assertions on `get_user_by_id` and `get_subscription_summary` across `/api/clip`, `/api/status/{job_id}`, `/api/download/{job_id}`).

---

### `frontend/src/lib/api.ts` (utility / API client, request-response)

**Analog:** `frontend/src/lib/api.ts` (in-place modification)

**Fetch wrapper, headers, and error normalization pattern** (lines 18-62, 88-91, 120-132):
```typescript
const API_BASE = import.meta.env.VITE_API_BASE_URL ?? "/api";
const TOKEN_KEY = "cliper_access_token";
...
function authHeaders(extra: Record<string, string> = {}): Record<string, string> {
  const token = getStoredToken();
  return token ? { ...extra, Authorization: `Bearer ${token}` } : extra;
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function handleJson<T>(res: Response): Promise<T> {
  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const body = await res.json();
      if (typeof body?.detail === "string") {
        message = body.detail;
      } else if (Array.isArray(body?.detail) && body.detail[0]?.msg) {
        message = body.detail[0].msg;
      }
    } catch {
      // ignore non-JSON body
    }
    throw new ApiError(message, res.status);
  }
  return res.json() as Promise<T>;
}
...
export async function fetchPlans(): Promise<{ plans: Plan[] }> {
  const res = await fetch(`${API_BASE}/plans`);
  return handleJson<{ plans: Plan[] }>(res);
}
...
export async function loginWithGoogle(payload: {
  email?: string;
  name?: string;
  id_token?: string;
}): Promise<AuthResponse> {
  const res = await fetch(`${API_BASE}/auth/google`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify(payload),
  });
  return handleJson<AuthResponse>(res);
}
```
- Add `fetchAuthConfig(): Promise<{ google_client_id: string }>` modeled directly on `fetchPlans()` (GET `${API_BASE}/auth/config` + `handleJson`).
- Tighten `loginWithGoogle(payload: { id_token: string }): Promise<AuthResponse>` to remove `email` and `name`.

---

### `frontend/src/lib/googleGis.ts` (utility, event-driven)

**Analog:** `frontend/src/lib/api.ts` (`role-match` for `frontend/src/lib/` TypeScript conventions, named exports, and typed Promise rejections)

**Module export & Promise error convention** (`frontend/src/lib/api.ts` lines 38-44, 88-91):
```typescript
export class ApiError extends Error { ... }
export async function fetchPlans(): Promise<{ plans: Plan[] }> { ... }
```
- Follow `frontend/src/lib/` conventions: named exports only (no default export, no barrel file), strict TypeScript interfaces (`GsiCredentialResponse`, `GsiButtonConfiguration`, `Window.google` declaration), and `Promise<void>` rejections with `new Error(...)`.
- Note: No DOM `<script>` lazy-loader exists in the codebase yet; implement `loadGoogleGisScript()` using the verified singleton Promise + `document.createElement("script")` pattern in `01-RESEARCH.md` lines 490-541.

---

### `frontend/src/context/AuthContext.tsx` (provider / store, event-driven)

**Analog:** `frontend/src/context/AuthContext.tsx` (in-place modification; also matches `frontend/src/context/ThemeContext.tsx` provider pattern)

**Context definition, session sync, and auth mutation pattern** (lines 14-39, 80-140, 206-210):
```typescript
interface AuthContextValue {
  ...
  handleGoogleLogin: (email: string, name: string) => Promise<AuthResponse>;
  handleLogout: () => Promise<void>;
  ...
}
...
  const refreshSession = useCallback(async () => {
    if (!getStoredToken()) {
      setUser(null);
      setSubscription(null);
      setLoadingAuth(false);
      return;
    }
    try {
      const me = await fetchMe();
      setUser(me.user);
      setSubscription(me.subscription);
    } catch {
      setStoredToken(null);
      setUser(null);
      setSubscription(null);
    } finally {
      setLoadingAuth(false);
    }
  }, []);
...
  const handleGoogleLogin = async (email: string, name: string) => {
    const res = await loginWithGoogle({ email, name });
    applyAuth(res);
    return res;
  };
...
export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
```
- Change `handleGoogleLogin` signature to `(idToken: string) => Promise<AuthResponse>` calling `loginWithGoogle({ id_token: idToken })`.
- Add a local session-clear helper (e.g., `clearAuthSession` setting `setStoredToken(null)`, `setUser(null)`, `setSubscription(null)`) usable by `refreshSession()` and exposed/triggered whenever any authenticated API call receives `ApiError` with `status === 401` (matching `01-UI-SPEC.md` backstop requirement).

---

### `frontend/src/components/PaywallModal.tsx` (component, event-driven)

**Analog:** `frontend/src/components/PaywallModal.tsx` (in-place modification) + `frontend/src/components/Header.tsx` (theme + `aria-label` pattern)

**Theme & icon-only `aria-label` pattern** (`frontend/src/components/Header.tsx` lines 11, 133-140 and `PaywallModal.tsx` lines 191-225):
```tsx
// Header.tsx line 11:
const { theme, toggleTheme } = useTheme();

// PaywallModal.tsx lines 191-199, 218-225:
            {step !== "plans" && !authOnlyMode && (
              <button
                type="button"
                onClick={() => setStep(step === "checkout" && !user ? "auth" : "plans")}
                className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-100 dark:border-slate-800 dark:text-slate-300 dark:hover:bg-slate-900"
              >
                <ArrowLeft className="h-4 w-4" />
              </button>
            )}
...
          <button
            type="button"
            onClick={closePaywall}
            aria-label="Close modal"
            className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 text-slate-500 hover:bg-slate-100 dark:border-slate-800 dark:hover:bg-slate-900"
          >
            <X className="h-5 w-5" />
          </button>
```
- Import `useTheme` from `"../context/ThemeContext"` so the GIS `renderButton` `theme` switches between `"filled_black"` (`theme === "dark"`) and `"outline"` (`theme === "light"`).
- Add `aria-label="Back"` and `min-h-[44px] min-w-[44px]` (or `h-11 w-11` per `01-UI-SPEC.md` 44px touch-target exception) on the `ArrowLeft` back button and preserve `aria-label="Close modal"` with `min-h-[44px] min-w-[44px]` on the `X` button.

**Error banner & Step 2 Auth layout pattern** (`PaywallModal.tsx` lines 228-233, 307-360):
```tsx
        {error && (
          <div className="mt-4 flex items-center gap-2 rounded-2xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs font-semibold text-rose-600 dark:text-rose-400">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}
...
            <div className="relative flex items-center py-1">
              <div className="flex-grow border-t border-slate-200 dark:border-slate-800" />
              <span className="mx-3 text-xs font-semibold uppercase text-slate-400">or with email</span>
              <div className="flex-grow border-t border-slate-200 dark:border-slate-800" />
            </div>
```
- Remove `googleEmail`, `showGoogleInput`, `handleGoogleSubmit`, and the `Sparkles` fake email form (lines 42-43, 54, 150-163, 321-352).
- Replace lines 321-352 with GIS config fetch (`fetchAuthConfig()` with `import.meta.env.VITE_GOOGLE_CLIENT_ID` fallback), lazy `loadGoogleGisScript()`, ref-stabilized credential callback (`handleGoogleLogin(response.credential)` -> `onAfterAuthSuccess`), and the three `01-UI-SPEC.md` states:
  1. Loading placeholder (`min-h-[44px]`, `Loading Google Sign-In...`)
  2. Unconfigured neutral card (`Google Sign-In unavailable` + body copy, no purple accent)
  3. Populated centered `min-h-[44px]` GIS button container.
- Add `break-words` to the error `<span>` and email inputs per `01-UI-SPEC.md` overflow check, and ensure checkout `initOrder` (`lines 91-93`) handles `401` via session reset if the user's token was revoked.

---

### `frontend/src/pages/HomePage.tsx` (component, request-response)

**Analog:** `frontend/src/pages/HomePage.tsx` (in-place modification, if wiring `401` session reset on clip submit)

**`ApiError` status check pattern** (lines 295-301):
```typescript
    } catch (err) {
      if (err instanceof ApiError && err.status === 402) {
        openPaywall(subscription?.plan_id ?? undefined);
      } else {
        setErrorMsg(err instanceof Error ? err.message : "Failed to start clip job.");
      }
    }
```
- Extend `ApiError` status checks on authenticated calls (`submitClipJobNow`, polling) with `err instanceof ApiError && err.status === 401` to reset stale auth state via `AuthContext` (`refreshSession` / `clearAuthSession`) and prompt sign-in cleanly.

---

## Shared Patterns

### Authentication & Request-Scoped Cache (`_UNSET` + `PyJWT` + `token_version`)
**Source:** `backend/app/auth.py` (lines 77-137) & `backend/app/main.py` (lines 85-109)
**Apply to:** `backend/app/auth.py`, `backend/app/main.py`, and all protected routes (`/clip`, `/status`, `/download`, `/auth/me`, `/auth/logout`, `/admin/*`)
- Use module-level `_UNSET = object()` sentinel when reading `request.state.auth_user` and `request.state.subscription`.
- Resolve `extract_token_from_request(request)` -> `decode_access_token(token)` (`PyJWT` `HS256`, `options={"require": ["exp", "iat", "sub"]}`) -> `get_user_by_id(sub)` -> `int(payload.get("tv")) == int(user.get("token_version", 1))`.
- Always assign `request.state.auth_user = user` (including `None`) before returning from `get_optional_user`.

### Standardized Backend HTTP Errors
**Source:** `backend/app/auth.py` (lines 103-136, 188-190, 214, 233-246) & `backend/app/main.py` (lines 94-108)
**Apply to:** `backend/app/auth.py`, `backend/app/main.py`
- Raise `HTTPException(status_code=status.HTTP_..., detail="...")` for route handlers (`400`, `401`, `402`, `403`, `409`, `502`, `503`) and return `JSONResponse(status_code=status.HTTP_402_PAYMENT_REQUIRED, content={"detail": ...})` in `subscription_guard_middleware`.
- Preserve `"subscription required"` and `"renew"` substrings in `402` messages (asserted by `backend/tests/test_api.py` lines 105, 193).

### Frontend Strict TypeScript & Error Normalization
**Source:** `frontend/src/lib/api.ts` (lines 38-62) & `frontend/tsconfig.json`
**Apply to:** `frontend/src/lib/api.ts`, `frontend/src/lib/googleGis.ts`, `frontend/src/context/AuthContext.tsx`, `frontend/src/components/PaywallModal.tsx`, `frontend/src/pages/HomePage.tsx`
- Named exports only (`export function ...`, `export class ...`); no barrel `index.ts` files.
- Use `import type { ... }` for TypeScript-only imports (enforced by `isolatedModules: true`, `noUnusedLocals: true`, `noUnusedParameters: true`).
- Normalize HTTP errors into `ApiError(message, status)` via `handleJson<T>(res)` and branch on `err instanceof ApiError && err.status === 401 | 402` in UI/context handlers.

---

## No Analog Found

Files or capabilities with no direct codebase analog (planner should follow `01-RESEARCH.md` and `01-UI-SPEC.md` patterns):

| File / Capability | Role | Data Flow | Reason |
|-------------------|------|-----------|--------|
| `frontend/src/lib/googleGis.ts` (GIS `<script>` loader + `window.google` ambient types) | utility | event-driven | No external third-party browser script lazy-loader exists in `frontend/src/`; use `01-RESEARCH.md` lines 490-541 (`loadGoogleGisScript` singleton promise + `GsiButtonConfiguration`) |

---

## Metadata

**Analog search scope:** `backend/app/*.py`, `backend/tests/*.py`, `backend/requirements.txt`, `frontend/src/lib/*.ts`, `frontend/src/context/*.tsx`, `frontend/src/components/*.tsx`, `frontend/src/pages/*.tsx`
**Files scanned:** 12 tracked source files (verified via `git ls-files`)
**Pattern extraction date:** 2026-12-16
