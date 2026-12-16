# Phase 1: Authentication & Security Hardening - Research

**Researched:** 2026-12-16
**Domain:** FastAPI + PyJWT session authentication, Google Identity Services (`id_token`) verification, SQLite token revocation, and request-scoped `request.state` caching
**Confidence:** HIGH

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions
### Google Sign-In Enforcement
- Remove the email-only bypass in `POST /api/auth/google` and `GoogleAuthRequest`: require a non-empty `id_token` string, verify it against `https://oauth2.googleapis.com/tokeninfo`, check `aud == settings.google_client_id`, and require a verified email (`email_verified` truthy and non-empty `email` / `sub`).
- When `settings.google_client_id` is unset on the server, return HTTP `503` ("Google Sign-In is not configured on this server.") rather than falling back to email-only login.
- Expose public auth config via `GET /api/auth/config` returning `{ google_client_id }` (falling back to `VITE_GOOGLE_CLIENT_ID` on the frontend if needed) so Render env configuration takes effect without rebuilding the container.
- Replace the fake email input form in `PaywallModal.tsx` with official Google Identity Services (`https://accounts.google.com/gsi/client`) button rendering when `google_client_id` is configured, and show an unobtrusive unavailable notice encouraging email sign-in when `google_client_id` is empty.

### PyJWT Sessions & Token Revocation
- Replace manual base64/HMAC JWT code in `backend/app/auth.py` with `PyJWT` (`PyJWT>=2.9.0` in `backend/requirements.txt`), signing `HS256` tokens with `sub`, `email`, `is_admin`, `tv` (`token_version`), `iat`, and `exp`.
- Validate tokens with `jwt.decode(..., algorithms=["HS256"], options={"require": ["exp", "iat", "sub"]})` and reject any token whose `tv` claim does not match the database user's `token_version` (default `1`).
- Add `token_version INTEGER NOT NULL DEFAULT 1` to the `users` table schema in `init_db()` alongside an idempotent `ALTER TABLE` migration for existing SQLite databases.
- Increment `token_version` in `POST /api/auth/logout` (when a valid authenticated user/token is resolved), and provide/wire transactional helpers in `db.py` (`increment_token_version`, `update_user_password`, `update_user_role`) so password or role mutations atomically bump `token_version`.

### Request-State Subscription Sharing
- Cache `request.state.auth_user` inside `get_optional_user(request)` using an explicit unset sentinel so repeated calls during the same HTTP request reuse the already-fetched user (even when `None`).
- Store resolved `request.state.subscription` in `subscription_guard_middleware` once validated, and read `request.state.auth_user` / `request.state.subscription` in `require_active_subscription` before touching SQLite.

### the agent's Discretion
- Exact GIS script lazy-loading helper structure in `frontend/src/lib/` and styling alignment with dark/light theme in `PaywallModal.tsx`.
- Whether to include an authenticated `POST /api/auth/change-password` endpoint or exercise password/role `token_version` bump helpers via tested service functions (keep MVP-minimal unless needed cleanly).
- Unit/API test structure inside `backend/tests/test_api.py` covering fake Google payloads, `PyJWT` tampering/expiration, `token_version` revocation, and SQLite query count assertions.

### Deferred Ideas (OUT OF SCOPE)
- Removing `?token=` from media download URLs and introducing dedicated signed clip-share tokens (covered in Phase 5: `UX-01`).
- SQLite `PRAGMA journal_mode=WAL` and async password hashing offloading (covered in Phase 3: `REL-01`).
- Auth & `/info` rate limiting (post-hardening or Phase 3 if needed).
</user_constraints>

## Project Constraints (from GEMINI.md)

- **Pricing:** Keep current INR/USD prices (`₹49/₹99/₹199/₹499/₹799` and `$0.99/$1.49/$2.99/$7.99/$11.99`) unchanged in seed code — adjusted post-launch via `/admin`.
- **Deployment:** Must continue building cleanly via root multi-stage `Dockerfile` (`node:22-alpine` frontend build + `python:3.11-slim` backend) on Render and `start-windows.bat` / `start-windows.ps1` on Windows.
- **Watermarks:** Never add Cliper watermarks to exported clips; `"Made with Cliper"` stays website-only.
- **Legal/Safety:** Preserve ownership confirmation checkbox, Terms/DMCA notice, and 24-hour no-download refund policy.
- **UI & TypeScript Conventions:** Strict TypeScript (`strict: true`, `noUnusedLocals: true`, `noUnusedParameters: true` in `frontend/tsconfig.json`), named exports across `frontend/src/components/`, `context/`, `lib/`, no barrel `index.ts` files, Tailwind `darkMode: "class"`, and strict adherence to `01-UI-SPEC.md` (weights `400`/`600`, copywriting contract, `aria-label="Back"` and `aria-label="Close modal"`, `min-h-[44px]` GIS slot, `filled_black` / `outline` theme matching).

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|------------------|
| AUTH-01 | Google Sign-In enforces verified Google `id_token` validation and removes the unverified email-only login bypass | `GoogleAuthRequest` requires non-empty `id_token`; `POST /auth/google` returns `503` when `settings.google_client_id` is unset, verifies `id_token` against `https://oauth2.googleapis.com/tokeninfo`, checks `aud` and `email_verified`, and rejects unverified payloads; `GET /auth/config` exposes `google_client_id`; `PaywallModal.tsx` renders official GIS button via lazy script loader or shows unconfigured notice. |
| AUTH-02 | Auth tokens use `PyJWT` (`HS256` with `exp`/`iat` checks) and include `token_version` invalidation on logout or password/role updates | `PyJWT>=2.9.0` replaces manual base64/HMAC JWT code in `backend/app/auth.py`; `tv` claim embeds `users.token_version`; `users` schema + idempotent `ALTER TABLE` migration adds `token_version INTEGER NOT NULL DEFAULT 1`; `POST /auth/logout` and atomic `db.py` mutation helpers (`increment_token_version`, `update_user_password`, `update_user_role`) bump `token_version`. |
| AUTH-03 | `subscription_guard_middleware` and `require_active_subscription` share resolved user/subscription via `request.state` without duplicate SQLite queries | `get_optional_user(request)` caches `request.state.auth_user` using an explicit `_UNSET` sentinel; `subscription_guard_middleware` stores `request.state.subscription`; `require_active_subscription` reads cached `request.state.auth_user` and `request.state.subscription` before touching SQLite. |
</phase_requirements>

## Summary

Phase 1 eliminates three concrete security and efficiency defects in the current authentication and subscription-gating layer while keeping the existing paid-only architecture, SQLite database layout, and Render/Windows single-origin deployment intact.

First, `backend/app/auth.py` currently contains a development bypass (`elif payload.email and "@" in payload.email:` at lines 240–244) in `POST /auth/google` that lets any client log in as any email (including admin accounts) without a token, and `PaywallModal.tsx` (lines 322–352) renders a plain email input box for Google login instead of Google Identity Services. Removing the email-only bypass, enforcing `id_token` verification via `https://oauth2.googleapis.com/tokeninfo` (checking `aud`, `email_verified`, `email`, and `sub`), returning HTTP `503` when `settings.google_client_id` is unset, exposing `GET /api/auth/config`, and lazily loading `https://accounts.google.com/gsi/client` in `PaywallModal.tsx` closes `AUTH-01`. Note that `backend/tests/test_api.py:199-203` currently relies on that bypass to create a non-admin test user and must be updated alongside the implementation.

Second, `backend/app/auth.py` currently hand-rolls JWT encoding/decoding (`_b64url_encode`, `_b64url_decode`, `hmac.new` at lines 27–74) without checking `iat`, `sub` presence, or server-side revocation (`logout` at lines 268–271 only clears the cookie). Replacing this with `PyJWT>=2.9.0` (`jwt.encode` / `jwt.decode` with `algorithms=["HS256"]` and `options={"require": ["exp", "iat", "sub"]}`), adding `token_version INTEGER NOT NULL DEFAULT 1` to `users` (with an idempotent `PRAGMA table_info(users)` migration), embedding `"tv"` in JWT claims, verifying `"tv"` against `user["token_version"]` in `get_optional_user`, and incrementing `token_version` atomically on logout, password change, and role update fulfills `AUTH-02`.

Third, `subscription_guard_middleware` (`backend/app/main.py:86-109`) and `require_active_subscription` (`backend/app/auth.py:110-128`) currently execute duplicate SQLite lookups (`get_user_by_id` + `get_subscription_summary`) on every `/clip`, `/status`, and `/download` request. Caching `request.state.auth_user` (with an explicit `_UNSET = object()` sentinel so `None` is also cached) inside `get_optional_user(request)` and caching `request.state.subscription` in `subscription_guard_middleware` for reuse by `require_active_subscription` satisfies `AUTH-03` with zero duplicate SQLite queries.

**Primary recommendation:** Implement `PyJWT` + `token_version` + `request.state` caching in `backend/app/db.py`, `backend/app/auth.py`, and `backend/app/main.py` first, then lock down `POST /auth/google` + `GET /auth/config` and update `frontend/src/` (`api.ts`, lazy GIS helper, `AuthContext.tsx`, `PaywallModal.tsx`) per `01-UI-SPEC.md`, and update/expand `backend/tests/test_api.py` with mocked `tokeninfo`, token tampering/revocation, and SQLite query count assertions.

## Architectural Responsibility Map

| Capability | Primary Tier | Secondary Tier | Rationale |
|------------|-------------|----------------|-----------|
| Google `id_token` acquisition (GIS button) | Browser / Client (`PaywallModal.tsx`, GIS helper) | — | Google Identity Services runs in the browser to authenticate the user and obtain a signed Google `credential` (`id_token`). |
| Google `id_token` verification & audience check | API / Backend (`backend/app/auth.py`) | External (`oauth2.googleapis.com/tokeninfo`) | Server never trusts unverified browser claims; verifies `id_token`, `aud == settings.google_client_id`, and `email_verified` before issuing a session. |
| Public auth configuration discovery | API / Backend (`GET /api/auth/config`) | Browser / Client (`VITE_GOOGLE_CLIENT_ID` fallback) | Lets Render runtime env vars (`GOOGLE_CLIENT_ID`) configure the SPA without rebuilding the Docker image. |
| Session JWT signing, verification & revocation | API / Backend (`backend/app/auth.py`) | Database (`users.token_version` in `db.py`) | `PyJWT` signs `HS256` tokens with `tv`; SQLite stores authoritative `token_version` so logout/password/role changes immediately revoke prior tokens. |
| Request-scoped auth & subscription resolution | API / Backend (`subscription_guard_middleware` + `require_active_subscription`) | Database (`sqlite3` via `db.py`) | Middleware resolves user and subscription once per request into `request.state`, and route dependencies reuse cached state with zero duplicate DB reads. |

## Standard Stack

### Core
| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| `PyJWT` | `>=2.9.0` (verified latest `2.15.1` on PyPI; requires Python `>=3.9`) | `HS256` JWT signing (`jwt.encode`) and strict claim/signature decoding (`jwt.decode`) | Official, actively maintained Python JWT implementation (`github.com/jpadilla/pyjwt`), eliminating hand-rolled base64url/HMAC parsing bugs [CITED: pyjwt.readthedocs.io] [CITED: pypi.org]. *(Flagged `[SUS]` by automated check due to `unknown-downloads` on PyPI JSON API — see Package Legitimacy Audit).* |
| `httpx` | `>=0.27.0` (`0.29.0` installed in `backend/.venv`) | Async HTTP client to verify Google `id_token` against `https://oauth2.googleapis.com/tokeninfo` | Already in `backend/requirements.txt:7` and used in `backend/app/auth.py:10,227` [VERIFIED: backend/requirements.txt:7]. |
| `FastAPI` / `Starlette` | `>=0.115.0` (`0.162.5` installed) | Middleware (`@app.middleware("http")`), `Request.state`, `Depends`, `HTTPException` | Already powers the API (`backend/app/main.py:8`) and provides `request.state` for middleware-to-dependency data sharing [VERIFIED: backend/app/main.py:8] [CITED: fastapi.tiangolo.com]. |
| Google Identity Services (`gsi/client`) | External browser script (`https://accounts.google.com/gsi/client`) | Official Sign-In button rendering (`google.accounts.id.initialize` + `renderButton`) returning signed `CredentialResponse.credential` | Official Google web sign-in SDK; loaded dynamically over HTTPS only when `google_client_id` is configured [CITED: developers.google.com]. |

### Supporting
| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| `sqlite3` | Python stdlib (`3.10.0` local / `3.11` Docker) | `users.token_version` column, migration, atomic `UPDATE` helpers | Used in `backend/app/db.py:5` for all persistent auth/subscription queries [VERIFIED: backend/app/db.py:5]. |
| `pytest` + `unittest.mock` | `8.4.2` installed (`>=8.3.0,<9.0.0`) | API integration tests with `TestClient`, mocked `httpx`, SQLite query tracing | Already configured in `backend/tests/test_api.py:4-7` [VERIFIED: backend/tests/test_api.py:4-7]. |

### Alternatives Considered
| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| `https://oauth2.googleapis.com/tokeninfo` via `httpx` | `google-auth` (`google.oauth2.id_token.verify_oauth2_token`) | Local JWKS verification avoids a per-login HTTP round-trip, but `01-CONTEXT.md` explicitly locks `https://oauth2.googleapis.com/tokeninfo` via existing `httpx` with zero new Google SDK dependencies. |
| `token_version` integer column on `users` | Redis/SQLite JWT denylist (`jti` table) | Denylist supports single-session logout, whereas `token_version` invalidates all prior tokens across logout, password change, and role update in one `INTEGER` column with zero cleanup jobs (locked by `01-CONTEXT.md`). |
| Dynamic `https://accounts.google.com/gsi/client` script | `@react-oauth/google` npm package | Zero new frontend npm dependencies; lazy loading prevents script overhead or errors when `google_client_id` is unset. |

**Installation:**
```bash
# Add PyJWT>=2.9.0 to backend/requirements.txt, then install into backend/.venv:
c:\cliperzz\backend\.venv\Scripts\python.exe -m pip install "PyJWT>=2.9.0"
```

**Version verification:**
```bash
c:\cliperzz\backend\.venv\Scripts\python.exe -m pip index versions PyJWT
# Output: PyJWT (2.15.1) — Available versions: 2.15.1, 2.15.0, ..., 2.9.0, ...
# Verified requires-python = ">=3.9" on PyPI [CITED: pypi.org] (compatible with local Python 3.10.0 and Docker python:3.11-slim).
```

## Package Legitimacy Audit

Ran `gsd-tools.cjs query package-legitimacy check --ecosystem pypi PyJWT`:

| Package | Registry | Age | Downloads | Source Repo | Verdict | Disposition |
|---------|----------|-----|-----------|-------------|---------|-------------|
| `PyJWT` | PyPI | Published `2026-09-28` (latest release `2.15.1`; active since `0.1.1`) | `null` (`unknown-downloads` from PyPI JSON API) | `https://github.com/jpadilla/pyjwt` | `[SUS]` | `PyJWT` [WARNING: flagged as suspicious — verify before using.] — **Planner must add a `checkpoint:human-verify` gate before installing `PyJWT>=2.9.0`**, even though `unknown-downloads` is a known PyPI JSON API metadata limitation and the repo (`jpadilla/pyjwt`) + `pyjwt.readthedocs.io` official docs were verified. |

**Packages removed due to `[SLOP]` verdict:** none
**Packages flagged as suspicious `[SUS]`:** `PyJWT` (reason: `unknown-downloads` from PyPI check; legitimate repo `https://github.com/jpadilla/pyjwt` confirmed via PyPI metadata and official docs).

## Architecture Patterns

### System Architecture Diagram

```text
Browser (PaywallModal.tsx / AuthContext.tsx)
  │
  ├─(1) GET /api/auth/config ─────────────────────────► FastAPI Router (/auth/config)
  │                                                       └─ returns { google_client_id }
  ├─(2a) If google_client_id set:
  │      Lazy-load accounts.google.com/gsi/client
  │      User clicks GIS button ─► credential (id_token)
  │      POST /api/auth/google { id_token } ──────────► google_login()
  │                                                       ├─ unset google_client_id ─► 503
  │                                                       └─ GET oauth2.googleapis.com/tokeninfo
  │                                                            ├─ invalid / aud mismatch / !email_verified ─► 401
  │                                                            └─ verified ─► upsert user ─► PyJWT (tv=token_version)
  │
  ├─(2b) Email signup/login / logout:
  │      POST /api/auth/logout ───────────────────────► get_optional_user() ─► increment_token_version() + clear cookie
  │
  └─(3) Paid request (/clip, /status, /download):
         │
         ▼
  subscription_guard_middleware (backend/app/main.py)
    ├─ calls get_optional_user(request)
    │    ├─ checks request.state.auth_user against _UNSET
    │    ├─ decodes PyJWT (HS256, require exp/iat/sub)
    │    ├─ loads user from SQLite, checks payload["tv"] == user["token_version"]
    │    └─ caches request.state.auth_user (even if None)
    ├─ if no user ─► 402 JSONResponse
    ├─ loads sub = get_subscription_summary(user["id"])
    ├─ caches request.state.subscription = sub
    ├─ if !sub["has_active_plan"] ─► 402 JSONResponse
    └─ calls next() ─► Route Handler Depends(require_active_subscription)
                         ├─ calls get_optional_user(request) ─► CACHE HIT (0 SQLite queries)
                         └─ reads request.state.subscription ─► CACHE HIT (0 SQLite queries)
```

### Recommended Project Structure
```text
backend/
├── requirements.txt             # Add PyJWT>=2.9.0
├── app/
│   ├── auth.py                  # PyJWT encode/decode, tv check, request.state caching, Google tokeninfo, /auth/config, /auth/logout
│   ├── db.py                    # users.token_version schema + migration, increment_token_version, update_user_password, update_user_role
│   └── main.py                  # subscription_guard_middleware populates request.state.subscription via get_optional_user
└── tests/
    └── test_api.py              # Update non-admin signup, add AUTH-01/AUTH-02/AUTH-03 tests + query-count assertions
frontend/
└── src/
    ├── lib/
    │   ├── api.ts               # Tighten loginWithGoogle({ id_token }), add fetchAuthConfig()
    │   └── googleGis.ts         # Lazy-load GIS script, type window.google.accounts.id, renderButton helper
    ├── context/
    │   └── AuthContext.tsx      # handleGoogleLogin(idToken), clear token on 401 session errors
    └── components/
        └── PaywallModal.tsx     # GIS button / loading / unconfigured / error states per 01-UI-SPEC.md + aria-label="Back"
```

### Pattern 1: PyJWT `HS256` with `token_version` (`tv`) Enforcement
**What:** Encode `sub`, `email`, `is_admin`, `tv`, `iat`, and `exp` via `jwt.encode(..., algorithm="HS256")`. Decode via `jwt.decode(..., algorithms=["HS256"], options={"require": ["exp", "iat", "sub"]})` inside `try ... except jwt.InvalidTokenError`. In `get_optional_user`, validate `payload.get("tv")` against `user["token_version"]`.
**When to use:** All session token creation and verification in `backend/app/auth.py`.
**Example:**
```python
# Source: pyjwt.readthedocs.io + 01-CONTEXT.md
import time
import jwt
from jwt import InvalidTokenError

def create_access_token(user: dict[str, Any]) -> str:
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
    try:
        return jwt.decode(
            token,
            settings.jwt_secret,
            algorithms=["HS256"],
            options={"require": ["exp", "iat", "sub"]},
        )
    except InvalidTokenError:
        return None
```
And in `get_optional_user(request: Request)`:
```python
user = get_user_by_id(str(payload.get("sub", "")))
if not user:
    request.state.auth_user = None
    return None
try:
    token_tv = int(payload.get("tv"))
except (TypeError, ValueError):
    request.state.auth_user = None
    return None
if token_tv != int(user.get("token_version", 1)):
    request.state.auth_user = None
    return None
```

### Pattern 2: Sentinel-Guarded `request.state` Caching Across Middleware and Dependencies
**What:** Use `_UNSET = object()` to distinguish "not yet resolved on this request" from "resolved to `None`" (unauthenticated). Cache `request.state.auth_user` inside `get_optional_user(request)` and `request.state.subscription` inside `subscription_guard_middleware` (and `require_active_subscription` if called without middleware).
**When to use:** All requests entering `subscription_guard_middleware` and any route using `Depends(get_optional_user)`, `Depends(get_current_user)`, `Depends(require_admin)`, or `Depends(require_active_subscription)`.
**Example:**
```python
# Source: fastapi.tiangolo.com (Starlette Request.state) + 01-CONTEXT.md
_UNSET = object()

def get_optional_user(request: Request) -> dict[str, Any] | None:
    cached = getattr(request.state, "auth_user", _UNSET)
    if cached is not _UNSET:
        return cached
    # ... resolve token, decode JWT, fetch user, verify tv ...
    request.state.auth_user = user
    return user

def require_active_subscription(request: Request) -> dict[str, Any]:
    user = get_optional_user(request)
    if not user:
        raise HTTPException(
            status_code=status.HTTP_402_PAYMENT_REQUIRED,
            detail="Subscription required. Please sign in and choose a plan to continue.",
        )
    sub = getattr(request.state, "subscription", _UNSET)
    if sub is _UNSET:
        sub = get_subscription_summary(user["id"])
        request.state.subscription = sub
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
Note on `create_clip_job` (`backend/app/main.py:136-167`): `sub` returned by `get_subscription_summary` already contains `"daily_clip_limit"` and `"max_clip_duration_seconds"` (`backend/app/db.py:259-260, 279-280`). Reading those values from `sub` instead of calling `get_fair_use_settings()` a second time inside `create_clip_job` avoids even that extra SQLite read during `/clip` creation!

### Pattern 3: Strict Google `id_token` Verification + `/auth/config` Discovery
**What:** Remove `email` and `name` from `GoogleAuthRequest`, require `id_token: str = Field(..., min_length=1)`, fail closed with `503` if `not settings.google_client_id`, verify against `https://oauth2.googleapis.com/tokeninfo`, validate `aud == settings.google_client_id`, `str(info.get("email_verified")).lower() == "true"`, and non-empty `email` and `sub`.
**When to use:** `POST /auth/google` and `GET /auth/config` in `backend/app/auth.py`.

### Pattern 4: Lazy GIS Script Loading & Theme-Matched Button Rendering
**What:** Dynamically inject `<script src="https://accounts.google.com/gsi/client" async defer>` only when `google_client_id` is non-empty, cache the load promise at module scope so opening/closing the modal never duplicates `<script>` tags, wrap the credential callback in a mutable React ref so re-renders never bind stale closures (`onAfterAuthSuccess`), and call `renderButton` with `theme: theme === "dark" ? "filled_black" : "outline"` and `text: "continue_with"` [CITED: developers.google.com] [VERIFIED: .planning/phases/01-authentication-security-hardening/01-UI-SPEC.md:88,109].

### Anti-Patterns to Avoid
- **Never use `if getattr(request.state, "auth_user", None):` for cache detection:** An unauthenticated request resolves to `None`; checking `None` instead of an `_UNSET` sentinel causes every unauthenticated request to re-decode and query again.
- **Never skip `email_verified` in `tokeninfo`:** Google `tokeninfo` can return `email_verified: "false"` or `false` for unverified accounts; always enforce `str(info.get("email_verified", "")).lower() == "true"` (handles both boolean `True` and string `"true"`).
- **Never auto-increment `token_version` separately from password/role SQL `UPDATE`:** Perform `SET password_hash = ?, token_version = token_version + 1` and `SET is_admin = ?, token_version = token_version + 1` in a single atomic `UPDATE` statement inside `with get_conn() as conn:`.
- **Never call `google.accounts.id.initialize()` with a stale component closure without a ref:** Calling `initialize` multiple times or capturing stale `selectedPlanId` / `authOnlyMode` state causes silent wrong redirects after Google Sign-In.

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| JWT encoding, `HS256` signing, `exp`/`iat`/`sub` validation | Custom `base64` + `json` + `hmac` helpers (`_b64url_encode` / `decode_access_token` in `backend/app/auth.py:27-74`) | `PyJWT` (`jwt.encode` / `jwt.decode` with `options={"require": ["exp", "iat", "sub"]}`) | Hand-rolled JWT code misses algorithm confusion guards, `iat` future-clock checks, missing-claim validation, and standard error taxonomy (`ExpiredSignatureError`, `MissingRequiredClaimError`, `InvalidSignatureError`). |
| Google Sign-In email capture form | Custom `<input type="email">` submitting to `/api/auth/google` (`PaywallModal.tsx:332-351`) | Official Google Identity Services (`https://accounts.google.com/gsi/client`) `renderButton` | Only GIS issues cryptographically signed Google `id_token` credentials verifiable by Google `tokeninfo`. |
| Password hashing & constant-time verify | Custom digest or raw comparison | Existing `hash_password` / `verify_password` in `backend/app/db.py:21-32` (`pbkdf2_hmac` 120k + `hmac.compare_digest`) | Already implements PBKDF2-HMAC-SHA256 with random 16-byte salt and `hmac.compare_digest`. |

**Key insight:** Security regressions in Cliper came directly from hand-rolling JWT parsing (`auth.py:27-74`) and substituting a plain email input for real Google OAuth (`auth.py:240-244`, `PaywallModal.tsx:332-351`). Replacing both with `PyJWT` and GIS + `tokeninfo` eliminates the custom security surface area.

## Common Pitfalls

### Pitfall 1: Existing Test Suite Uses the Removed Google Email Bypass
**What goes wrong:** `backend/tests/test_api.py:199-203` (`test_admin_edit_prices_and_fair_use_limit`) posts `{"email": "user@gmail.com", "name": "Google User"}` to `/api/auth/google`. Once `AUTH-01` removes the bypass, that test will immediately fail with `422` (or `503`).
**Why it happens:** The original test suite used the dev bypass as a shortcut to create a non-admin user.
**How to avoid:** Update `test_admin_edit_prices_and_fair_use_limit` to create the non-admin user via `/api/auth/signup` (or mocked Google `tokeninfo`), and add dedicated negative tests verifying `POST /api/auth/google` rejects email-only payloads (`422`) and unconfigured `google_client_id` (`503`).
**Warning signs:** `test_admin_edit_prices_and_fair_use_limit` failing right after tightening `GoogleAuthRequest`.

### Pitfall 2: `tokeninfo` `email_verified` Type Difference (`"true"` vs `True`)
**What goes wrong:** Google's `https://oauth2.googleapis.com/tokeninfo` JSON payload often returns `"email_verified": "true"` (a string) rather than boolean `true` [CITED: developers.google.com], whereas test mocks frequently return boolean `True`. Checking `info.get("email_verified") is True` fails against real Google responses; checking `bool(info.get("email_verified"))` treats the string `"false"` as truthy!
**Why it happens:** `bool("false")` is `True` in Python.
**How to avoid:** Explicitly check `str(info.get("email_verified", "")).lower() == "true"`.
**Warning signs:** Real Google login rejecting verified accounts, or mocked `"email_verified": "false"` unexpectedly succeeding.

### Pitfall 3: `httpx` Network Errors in `POST /api/auth/google`
**What goes wrong:** If Google's `tokeninfo` endpoint times out or drops the connection, an unhandled `httpx.HTTPError` bubbles up as an unhandled `500 Internal Server Error`.
**Why it happens:** `backend/app/auth.py:227-231` wraps `httpx.AsyncClient(timeout=8.0)` without catching `httpx.HTTPError`.
**How to avoid:** Wrap the `httpx` request in `try ... except httpx.HTTPError:` and raise `HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail="Could not verify Google sign-in token. Please try again.")`.
**Warning signs:** 500 errors during transient network glitches to `oauth2.googleapis.com`.

### Pitfall 4: Existing SQLite Databases Lack `token_version` Column
**What goes wrong:** `CREATE TABLE IF NOT EXISTS users (...)` does not add new columns to an existing `cliper.db` file (e.g., on local dev machines or persistent Render disks), causing `SELECT *` / `UPDATE users SET token_version = ...` to raise `sqlite3.OperationalError: no such column: token_version`.
**Why it happens:** SQLite `CREATE TABLE IF NOT EXISTS` is a no-op when the table already exists.
**How to avoid:** In `init_db()` (`backend/app/db.py`), inspect `PRAGMA table_info(users)` after the `executescript` block and run `ALTER TABLE users ADD COLUMN token_version INTEGER NOT NULL DEFAULT 1` when `"token_version"` is missing. Also add a unit test that creates a legacy `users` table without `token_version` and runs `init_db()` to verify idempotent migration!
**Warning signs:** `OperationalError: no such column: token_version` on pre-existing `.db` files.

### Pitfall 5: Stale Closure / Re-initialization in Google Identity Services (`PaywallModal.tsx`)
**What goes wrong:** `google.accounts.id.initialize({ client_id, callback })` is a global singleton on `window.google.accounts.id` [CITED: developers.google.com]. If `PaywallModal` mounts/unmounts or switches between `authOnlyMode` and plan-checkout mode, a stale `callback` closure can route the user to the wrong modal step or hold an outdated `selectedPlanId`. Also, toggling dark/light theme while the modal is open requires re-rendering the GIS button (`filled_black` vs `outline`) into an emptied container.
**Why it happens:** GIS retains the first registered callback unless updated, and `renderButton` appends an iframe into the target `div` unless `container.innerHTML = ""` is cleared first.
**How to avoid:** Store the latest credential handler in a `useRef` (`onCredentialRef.current = handleGoogleCredential`) and pass `(resp) => onCredentialRef.current(resp)` to `google.accounts.id.initialize(...)` once per `client_id`. On theme/step changes, clear `buttonRef.current.innerHTML = ""` and re-invoke `renderButton`.
**Warning signs:** Duplicate Google buttons rendered inside the container or wrong post-login navigation after switching modes.

### Pitfall 6: `whitespace` / `None` Confusion on `GOOGLE_CLIENT_ID` and Revoked Sessions in Frontend
**What goes wrong:** (1) Setting `GOOGLE_CLIENT_ID=""` in `.env` or `render.yaml:40-41` passes an empty string `""` (not `None`), or whitespace `"   "`. Using `settings.google_client_id` without `.strip()` treats whitespace as configured. (2) If a stored JWT is revoked server-side (`401`), `AuthContext.tsx` clears the token on initial `refreshSession()` (`fetchMe()`), but mid-session `401` errors from `createClipJob`, `createCheckoutOrder`, or `fetchUserHistory` wouldn't clear `user`/`subscription` unless handled.
**How to avoid:** Normalize `(settings.google_client_id or "").strip()` on backend and frontend (`VITE_GOOGLE_CLIENT_ID` fallback). In `AuthContext` / `HomePage`, if an authenticated call fails with `ApiError` status `401`, clear token + reset auth state cleanly (`handleLogout` local cleanup or `refreshSession()`), matching the `01-UI-SPEC.md` backstop requirement.
**Warning signs:** Blank GIS iframe failing with `invalid_client`, or Header still showing user's pass after server-side token revocation.

### Pitfall 7: Middleware vs Dependency `402` Detail Messages
**What goes wrong:** `subscription_guard_middleware` (`backend/app/main.py:94-108`) and `require_active_subscription` (`backend/app/auth.py:113-127`) currently have slightly different strings for expired/none subscriptions, though both return `402`. If middleware short-circuits early, its JSON message is returned; if a route ever bypasses middleware or tests call `require_active_subscription` directly, the dependency returns its `402` message.
**Why it happens:** Both layers were written independently.
**How to avoid:** Keep `402` enforcement in both `subscription_guard_middleware` and `require_active_subscription` using the `request.state` cached `auth_user` and `subscription`, preserving `"subscription required"` and `"renew"` substrings tested in `backend/tests/test_api.py:105,193`.

## Code Examples

Verified patterns from official documentation and existing repo files:

### Backend: PyJWT + `token_version` + `request.state` (`backend/app/auth.py`)
```python
# Sources: pyjwt.readthedocs.io + backend/app/auth.py:77-129
import jwt
from jwt import InvalidTokenError

_UNSET = object()

def create_access_token(user: dict[str, Any]) -> str:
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
    try:
        return jwt.decode(
            token,
            settings.jwt_secret,
            algorithms=["HS256"],
            options={"require": ["exp", "iat", "sub"]},
        )
    except InvalidTokenError:
        return None

def get_optional_user(request: Request) -> dict[str, Any] | None:
    cached = getattr(request.state, "auth_user", _UNSET)
    if cached is not _UNSET:
        return cached

    token = extract_token_from_request(request)
    if not token:
        request.state.auth_user = None
        return None
    payload = decode_access_token(token)
    if not payload:
        request.state.auth_user = None
        return None

    user = get_user_by_id(str(payload.get("sub", "")))
    if not user:
        request.state.auth_user = None
        return None

    try:
        token_tv = int(payload.get("tv"))
    except (TypeError, ValueError):
        request.state.auth_user = None
        return None

    if token_tv != int(user.get("token_version", 1)):
        request.state.auth_user = None
        return None

    request.state.auth_user = user
    return user
```

### Backend: Strict Google `tokeninfo` + `/auth/config` (`backend/app/auth.py`)
```python
# Sources: developers.google.com + 01-CONTEXT.md
class GoogleAuthRequest(BaseModel):
    id_token: str = Field(..., min_length=1)

@auth_router.get("/config")
async def get_auth_config():
    return {"google_client_id": (settings.google_client_id or "").strip()}

@auth_router.post("/google")
async def google_login(payload: GoogleAuthRequest, response: Response):
    client_id = (settings.google_client_id or "").strip()
    if not client_id:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Google Sign-In is not configured on this server.",
        )

    try:
        async with httpx.AsyncClient(timeout=8.0) as client:
            resp = await client.get(
                "https://oauth2.googleapis.com/tokeninfo",
                params={"id_token": payload.id_token.strip()},
            )
    except httpx.HTTPError:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Could not reach Google to verify sign-in token.",
        )

    if resp.status_code != 200:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid Google sign-in token.")

    info = resp.json()
    if info.get("aud") != client_id:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Google token audience mismatch.")

    email = (info.get("email") or "").lower().strip()
    sub_id = (info.get("sub") or "").strip()
    email_verified = str(info.get("email_verified", "")).lower() == "true"
    if not email_verified or not email or not sub_id:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Google account email must be verified.",
        )
    name = (info.get("name") or email.split("@")[0]).strip()
    # ... lookup or create user, issue PyJWT + cookie ...
```

### Backend: Atomic `token_version` Helpers & Migration (`backend/app/db.py`)
```python
# In init_db() after executescript:
cols = {row["name"] for row in cur.execute("PRAGMA table_info(users)").fetchall()}
if "token_version" not in cols:
    cur.execute("ALTER TABLE users ADD COLUMN token_version INTEGER NOT NULL DEFAULT 1")

def increment_token_version(user_id: str) -> int:
    with get_conn() as conn:
        conn.execute(
            "UPDATE users SET token_version = token_version + 1 WHERE id = ?",
            (user_id,),
        )
        row = conn.execute("SELECT token_version FROM users WHERE id = ?", (user_id,)).fetchone()
    return int(row["token_version"]) if row else 1

def update_user_password(user_id: str, new_password: str) -> None:
    new_hash = hash_password(new_password)
    with get_conn() as conn:
        conn.execute(
            "UPDATE users SET password_hash = ?, token_version = token_version + 1 WHERE id = ?",
            (new_hash, user_id),
        )

def update_user_role(user_id: str, is_admin: bool) -> None:
    with get_conn() as conn:
        conn.execute(
            "UPDATE users SET is_admin = ?, token_version = token_version + 1 WHERE id = ?",
            (1 if is_admin else 0, user_id),
        )
```

### Frontend: Lazy GIS Script Loader (`frontend/src/lib/googleGis.ts`)
```typescript
// Source: developers.google.com (GsiButtonConfiguration) + 01-UI-SPEC.md
export interface GsiCredentialResponse {
  credential: string;
  select_by?: string;
}

export interface GsiButtonConfiguration {
  type?: "standard" | "icon";
  theme?: "outline" | "filled_blue" | "filled_black";
  size?: "large" | "medium" | "small";
  text?: "signin_with" | "signup_with" | "continue_with" | "signin";
  shape?: "rectangular" | "pill" | "circle" | "square";
  logo_alignment?: "left" | "center";
  width?: number;
}

let gisLoadPromise: Promise<void> | null = null;

export function loadGoogleGisScript(): Promise<void> {
  if (typeof window === "undefined") {
    return Promise.reject(new Error("Browser environment required"));
  }
  if (window.google?.accounts?.id) {
    return Promise.resolve();
  }
  if (gisLoadPromise) {
    return gisLoadPromise;
  }
  gisLoadPromise = new Promise<void>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://accounts.google.com/gsi/client";
    script.async = true;
    script.defer = true;
    script.onload = () => {
      if (window.google?.accounts?.id) {
        resolve();
      } else {
        gisLoadPromise = null;
        reject(new Error("Google Identity Services did not initialize."));
      }
    };
    script.onerror = () => {
      gisLoadPromise = null;
      reject(new Error("Google Sign-In could not load in this browser."));
    };
    document.head.appendChild(script);
  });
  return gisLoadPromise;
}
```

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| Manual base64url + `hmac.new` JWT parsing (`backend/app/auth.py:27-74`) | `PyJWT>=2.9.0` (`HS256`, `options={"require": ["exp", "iat", "sub"]}`) + `tv` claim check | Phase 1 (`AUTH-02`) | Standard claim/signature verification and immediate session revocation on logout, password update, or role change. |
| Email-only `/api/auth/google` fallback (`backend/app/auth.py:240-244`) + email form (`PaywallModal.tsx:332-351`) | Official GIS button (`accounts.google.com/gsi/client`) + server `tokeninfo` + `503` when unconfigured | Phase 1 (`AUTH-01`) | Eliminates account-takeover bypass; runtime `/api/auth/config` supports Render env configuration without image rebuilds. |
| Duplicate SQLite reads across middleware and route `Depends` | `request.state.auth_user` (with `_UNSET` sentinel) and `request.state.subscription` sharing | Phase 1 (`AUTH-03`) | Cuts auth + subscription SQLite round-trips in half on every `/clip`, `/status`, and `/download` request. |

**Deprecated/outdated:**
- `_b64url_encode`, `_b64url_decode`, and manual `hmac.new` JWT code in `backend/app/auth.py:27-74`: replaced completely by `PyJWT`.
- `GoogleAuthRequest.email` and `GoogleAuthRequest.name` fields (`backend/app/auth.py:153-154`): removed completely.
- `showGoogleInput` / `googleEmail` state and fake Google email form (`PaywallModal.tsx:42-43, 150-163, 321-352`): removed completely.

## Assumptions Log

| # | Claim | Section | Risk if Wrong |
|---|-------|---------|---------------|
| — | *(none — all technical claims verified against repo source files, local tools, or official documentation)* | — | — |

## Open Questions

1. **Should `POST /api/auth/change-password` be exposed as an HTTP route or kept as a tested `db.py` helper (`update_user_password`)?**
   - What we know: `01-CONTEXT.md` places this explicitly in `the agent's Discretion` ("Whether to include an authenticated `POST /api/auth/change-password` endpoint or exercise password/role `token_version` bump helpers via tested service functions (keep MVP-minimal unless needed cleanly)"). Neither `01-UI-SPEC.md` nor existing frontend pages include a Change Password form.
   - Recommendation: Implement `increment_token_version`, `update_user_password`, and `update_user_role` cleanly in `backend/app/db.py` (tested directly in `test_api.py`), and optionally add a minimal `POST /auth/change-password` endpoint if useful for end-to-end API testing without expanding frontend scope.

2. **How should SQLite query count assertions be written for `AUTH-03` tests?**
   - What we know: `backend/app/db.py:36-43` opens `sqlite3.connect(...)` per `get_conn()` call. In Python `sqlite3`, `conn.set_trace_callback(callback)` or monkeypatching/wrapping `get_conn` / `get_user_by_id` / `get_subscription_summary` in `pytest` cleanly counts DB invocations per HTTP request.
   - Recommendation: Assert both `db.get_user_by_id` / `db.get_subscription_summary` call counts (`== 1` per `/clip`, `/status`, `/download` request) AND/OR SQL statement count via `monkeypatch` on `app.auth.get_user_by_id` and `app.main.get_subscription_summary` / `app.auth.get_subscription_summary` so `AUTH-03` regression tests cannot be bypassed.

## Environment Availability

| Dependency | Required By | Available | Version | Fallback |
|------------|------------|-----------|---------|----------|
| Python (`backend/.venv`) | Backend API & pytest | ✓ | `3.10.0` (Docker uses `3.11-slim`) | — |
| `pytest` | Backend test suite | ✓ | `8.4.2` | — |
| `PyJWT` (`pip` package) | `AUTH-02` JWT encode/decode | ✗ (not yet installed in `.venv`) | `2.15.1` on PyPI (`>=2.9.0` requested) | None — install in `backend/.venv` and add to `backend/requirements.txt` |
| Node.js / npm (`frontend/`) | Frontend typecheck & Vite build | ✓ | Node `v26.13.1`, npm `11.20.0` | — |
| `https://oauth2.googleapis.com/tokeninfo` | Live Google Sign-In verification | External internet | — | Mocked `httpx.AsyncClient` in automated tests; returns `503` when `GOOGLE_CLIENT_ID` is unset |

**Missing dependencies with no fallback:**
- `PyJWT>=2.9.0` must be added to `backend/requirements.txt` and installed into `c:\cliperzz\backend\.venv` during Phase 1 execution (gated behind `checkpoint:human-verify` per `[SUS]` `unknown-downloads` verdict).

## Validation Architecture

### Test Framework
| Property | Value |
|----------|-------|
| Framework | `pytest` `8.4.2` (Python backend) + `tsc -b && vite build` (Frontend TypeScript/bundle check) |
| Config file | None (`backend/tests/test_api.py` uses `isolated_db` autouse fixture with `tmp_path`) |
| Quick run command | `c:/cliperzz/backend/.venv/Scripts/python.exe -m pytest backend/tests/test_api.py -v` |
| Full suite command | `c:/cliperzz/backend/.venv/Scripts/python.exe -m pytest backend/tests/test_api.py -v; Set-Location c:/cliperzz/frontend; npm.cmd run build` |

### Phase Requirements → Test Map
| Req ID | Behavior | Test Type | Automated Command | File Exists? |
|--------|----------|-----------|-------------------|-------------|
| AUTH-01 | Reject email-only `/api/auth/google` (`422`); return `503` when `google_client_id` unset; verify `id_token` via mocked `tokeninfo`, rejecting bad `aud` or unverified `email_verified` (`401`), issuing token on valid verified payload; expose `GET /api/auth/config` | API integration (`TestClient` + mocked `httpx`) | `c:/cliperzz/backend/.venv/Scripts/python.exe -m pytest backend/tests/test_api.py -k google -v` | ❌ Wave 0 (update existing `test_admin_edit_prices_and_fair_use_limit` + add Google tests in `backend/tests/test_api.py`) |
| AUTH-02 | `PyJWT` `HS256` tokens reject tampered signatures, expired `exp`, missing `iat`/`sub`/`exp`; `init_db()` migrates legacy `users` without `token_version`; `logout`, `update_user_password`, and `update_user_role` bump `token_version` and immediately reject prior tokens (`401` on `/auth/me`, `402` on `/clip`) | Unit + API integration | `c:/cliperzz/backend/.venv/Scripts/python.exe -m pytest backend/tests/test_api.py -k "jwt or token_version or revocation" -v` | ❌ Wave 0 (add to `backend/tests/test_api.py`) |
| AUTH-03 | `/api/clip`, `/api/status/{job_id}`, and `/api/download/{job_id}` resolve `get_user_by_id` and `get_subscription_summary` at most once per request via `request.state`; unauthenticated `None` is also cached without duplicate lookups | API integration (with call-count spies) | `c:/cliperzz/backend/.venv/Scripts/python.exe -m pytest backend/tests/test_api.py -k request_state -v` | ❌ Wave 0 (add to `backend/tests/test_api.py`) |
| UI-01 (AUTH-01/02 UI) | Frontend TypeScript strict check & production bundle compile (`PaywallModal.tsx`, `AuthContext.tsx`, `api.ts`, `googleGis.ts`) | Typecheck + Build | `npm.cmd run build` (in `c:/cliperzz/frontend`) | ✅ existing (`frontend/package.json`) |

### Sampling Rate
- **Per task commit:** `c:/cliperzz/backend/.venv/Scripts/python.exe -m pytest backend/tests/test_api.py -v`
- **Per wave merge:** Full backend pytest + `npm.cmd run build` in `c:/cliperzz/frontend`
- **Phase gate:** Full suite green + browser smoke check of `PaywallModal.tsx` unconfigured notice & 401 session reset before `/gsd-verify-work`

### Wave 0 Gaps
- Update `backend/tests/test_api.py:199-203` (`test_admin_edit_prices_and_fair_use_limit`) from email-only `/api/auth/google` to `/api/auth/signup` so existing suite passes once the bypass is removed.
- Add test cases in `backend/tests/test_api.py` covering `AUTH-01` (`GET /api/auth/config`, `503` unconfigured, `422` email-only bypass rejected, `401` wrong `aud`/unverified email, `200` valid mocked `tokeninfo`), `AUTH-02` (`PyJWT` tampering/expiration/missing claims, legacy SQLite `ALTER TABLE` migration, `POST /api/auth/logout` revocation, `update_user_password` & `update_user_role` revocation), and `AUTH-03` (`request.state` single-read query/helper count assertions on `/api/clip`, `/api/status`, `/api/download`).

## Security Domain

### Applicable ASVS Categories

| ASVS Category | Applies | Standard Control |
|---------------|---------|-----------------|
| V2 Authentication | yes | Verified Google `id_token` via `oauth2.googleapis.com/tokeninfo` (`aud` + `email_verified` + `sub`); PBKDF2-HMAC-SHA256 (`120,000` iterations) for email/password |
| V3 Session Management | yes | `PyJWT` (`HS256`) enforcing `exp`, `iat`, `sub` + server-side `users.token_version` (`tv`) invalidated on logout, password change, and role update; `HttpOnly` + `SameSite=Lax` cookie + Bearer cleanup on `401` |
| V4 Access Control | yes | `subscription_guard_middleware` + `require_active_subscription` + `require_admin` + `get_clip_owner` job ownership checks |
| V5 Input Validation | yes | Pydantic `GoogleAuthRequest(id_token: str = Field(..., min_length=1))`, normalized email validation, explicit HTTP `400`/`401`/`402`/`403`/`503` failures |
| V6 Cryptography | yes | `PyJWT` (`HS256`) and stdlib `hashlib.pbkdf2_hmac` / `hmac.compare_digest` — zero hand-rolled JWT parsing |

### Known Threat Patterns for FastAPI + PyJWT + Google GIS Stack

| Pattern | STRIDE | Standard Mitigation |
|---------|--------|---------------------|
| Forged/unverified email-only login (`POST /auth/google` account takeover) | Spoofing / Elevation of Privilege | Remove `email`/`name` fields from `GoogleAuthRequest`; require `id_token`, `aud == settings.google_client_id`, `email_verified == true`; return `503` if unconfigured |
| JWT algorithm confusion or missing `exp`/`iat` claims | Tampering / Elevation of Privilege | Hardcode `algorithms=["HS256"]` and `options={"require": ["exp", "iat", "sub"]}` in `jwt.decode` |
| Stolen token remains valid after logout, password reset, or admin demotion | Elevation of Privilege | Embed `tv` (`token_version`) in JWT and reject tokens where `tv != user["token_version"]`; atomically increment `token_version` on logout, password change, and role update |
| `401` / `503` side-channel error leakage or XSS via GIS error messages | Information Disclosure | Return fixed user-safe error messages; React JSX text interpolation escapes server strings; load GIS only from `https://accounts.google.com/gsi/client` |

## Sources

### Primary (HIGH confidence)
- Repository source files read directly in session:
  - `backend/app/auth.py:1-276` (manual JWT, `get_optional_user`, `require_active_subscription`, `GoogleAuthRequest`, `google_login`, `logout`)
  - `backend/app/db.py:1-421` (`users` schema, `init_db`, `get_subscription_summary`, `get_user_by_id`)
  - `backend/app/main.py:85-109, 136-326` (`subscription_guard_middleware`, `PAID_PROTECTED_PREFIXES`, `create_clip_job`, `router` mounting)
  - `backend/app/config.py:1-40` (`Settings`, `jwt_secret`, `google_client_id`)
  - `backend/requirements.txt:1-8` (missing `PyJWT`)
  - `backend/tests/test_api.py:19-237` (test fixtures, `test_admin_edit_prices_and_fair_use_limit` using email-only Google login)
  - `frontend/src/components/PaywallModal.tsx:1-523` (Step 2 Auth fake Google form, missing `aria-label="Back"`)
  - `frontend/src/context/AuthContext.tsx:1-210` (`handleGoogleLogin`, `refreshSession`, `handleLogout`)
  - `frontend/src/lib/api.ts:1-265` (`loginWithGoogle`, `handleJson`, `ApiError`)
  - `frontend/src/context/ThemeContext.tsx:1-41` (`"dark" | "light"` theme state)
  - `frontend/tsconfig.json:1-20`, `Dockerfile:1-26`, `render.yaml:1-41`
  - `.planning/phases/01-authentication-security-hardening/01-CONTEXT.md` & `01-UI-SPEC.md`
- Tool outputs verified in session:
  - `backend/.venv/Scripts/python.exe -m pytest -v` -> 7 passed
  - `backend/.venv/Scripts/python.exe -m pip index versions PyJWT` -> `PyJWT (2.15.1)`
  - `gsd-tools.cjs query package-legitimacy check --ecosystem pypi PyJWT` -> `[SUS]` (`unknown-downloads`, repo `https://github.com/jpadilla/pyjwt`)
  - `npm.cmd run build` (in `frontend/`) -> `tsc -b && vite build` passed

### Secondary (MEDIUM confidence)
- [CITED: pyjwt.readthedocs.io] — `jwt.encode(..., algorithm="HS256")`, `jwt.decode(..., algorithms=["HS256"], options={"require": ["exp", "iat", "sub"]})`, `InvalidTokenError` exception hierarchy.
- [CITED: developers.google.com] — Google Identity Services (`https://accounts.google.com/gsi/client`), `google.accounts.id.initialize`, `renderButton` (`theme: "filled_black" | "outline"`, `text: "continue_with"`), `CredentialResponse.credential`, `https://oauth2.googleapis.com/tokeninfo` verification (`aud`, `email_verified`, `sub`).
- [CITED: fastapi.tiangolo.com] — FastAPI HTTP middleware + `request.state` propagation to `Depends` handlers.
- [CITED: pypi.org] — `PyJWT>=2.9.0` declares `requires-python = ">=3.9"`.

### Tertiary (LOW confidence)
- *(none)*

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH — `PyJWT` (`2.15.1`), `httpx` (`0.29.0`), `FastAPI` (`0.162.5`), and GIS APIs verified against official docs and local toolchain.
- Architecture: HIGH — all target files, line ranges, middleware/dependency order, and test gaps directly inspected.
- Pitfalls: HIGH — concrete issues (`test_api.py:200` bypass dependency, `tokeninfo` `"true"` string vs `True`, legacy SQLite `ALTER TABLE`, GIS singleton callback closure) verified directly from code and docs.

**Research date:** 2026-12-16
**Valid until:** 2027-01-15 (30 days; PyJWT, FastAPI, and Google GIS v3 APIs are stable)
