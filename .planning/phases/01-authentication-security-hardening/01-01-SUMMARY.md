---
phase: 01-authentication-security-hardening
plan: 01
subsystem: auth
tags: [pyjwt, google-oauth, sqlite, fastapi, request-state, security]

# Dependency graph
requires: []
provides:
  - "Revocable PyJWT HS256 sessions backed by users.token_version and idempotent SQLite migration"
  - "Verified Google id_token login via oauth2.googleapis.com/tokeninfo and dynamic GET /api/auth/config discovery"
  - "Single-read request.state caching for auth_user and subscription across middleware and paid route dependencies"
affects:
  - "01-02 (Frontend GIS Google Sign-In, /api/auth/config integration, and 401 session reset)"
  - "Phase 3 (SQLite concurrency and async hashing)"

# Actuals (#2632)
actuals:
  tokens: 8292
  tasks: 3
  commits: 6
commits: 6
plan_head_before: 2ae9ba701471f59da0e1336622dd77e1a8601ffe
plan_head_after: 181f4670d25a467b4f9ba375f0c712f400f92eb9

# Tech tracking
tech-stack:
  added: ["PyJWT>=2.9.0 (2.15.1 installed)"]
  patterns:
    - "HS256 JWT issuance/verification via PyJWT requiring exp, iat, sub, and tv == users.token_version"
    - "Module-private _UNSET sentinel on request.state for caching None and active auth/subscription lookups"
    - "Atomic SQLite token_version increment helpers (increment_token_version, update_user_password, update_user_role)"

key-files:
  created: []
  modified:
    - "backend/requirements.txt"
    - "backend/app/db.py"
    - "backend/app/auth.py"
    - "backend/app/main.py"
    - "backend/tests/test_api.py"

key-decisions:
  - "Removed legacy email-only fallback in POST /api/auth/google and enforced id_token verification via Google tokeninfo with aud, email_verified, email, and sub checks"
  - "Used PyJWT (HS256, requiring exp/iat/sub) plus tv claim matched against users.token_version for immediate revocation on logout, password update, and role change"
  - "Used module-level _UNSET sentinel on request.state.auth_user and request.state.subscription so unauthenticated None results are cached and create_clip_job reuses sub fair-use limits without re-querying SQLite"

patterns-established:
  - "Request-scoped state caching: store request.state.auth_user (including None) in get_optional_user and request.state.subscription in subscription_guard_middleware / require_active_subscription"
  - "Atomic session revocation: pair password and role mutations with token_version = token_version + 1 inside a single SQLite transaction"

requirements-completed:
  - AUTH-01
  - AUTH-02
  - AUTH-03

coverage:
  - id: D1
    description: "PyJWT HS256 token issuance/verification requiring exp, iat, sub, and tv == users.token_version with idempotent SQLite migration and logout/password/role revocation"
    requirement: "AUTH-02"
    verification:
      - kind: unit
        ref: "backend/tests/test_api.py#test_jwt_pyjwt_claims_tampering_and_expiration"
        status: pass
      - kind: integration
        ref: "backend/tests/test_api.py#test_token_version_legacy_migration_and_revocation"
        status: pass
    human_judgment: false
  - id: D2
    description: "Hardened POST /api/auth/google requiring verified id_token via tokeninfo (503 unconfigured, 502 transport error, 401 invalid/unverified, 422 email-only) and GET /api/auth/config discovery"
    requirement: "AUTH-01"
    verification:
      - kind: integration
        ref: "backend/tests/test_api.py#test_google_auth_config_and_enforced_verification"
        status: pass
    human_judgment: false
  - id: D3
    description: "Single-read request.state.auth_user and request.state.subscription caching across subscription_guard_middleware, require_active_subscription, and create_clip_job"
    requirement: "AUTH-03"
    verification:
      - kind: integration
        ref: "backend/tests/test_api.py#test_request_state_single_read_on_paid_endpoints"
        status: pass
    human_judgment: false

# Metrics
duration: 5min
completed: 2026-12-16
status: complete
---

# Phase 1 Plan 01: Backend PyJWT Revocation, Verified Google Auth & Single-Read Gating Summary

**Replaced hand-rolled JWT parsing with revocable `PyJWT` (`HS256` + `users.token_version`), enforced Google `id_token` verification via `tokeninfo` with `/api/auth/config` discovery, and eliminated duplicate SQLite auth/subscription queries via `request.state` caching.**

## Performance

- **Duration:** 5 min
- **Started:** 2026-12-16T09:26:23Z
- **Completed:** 2026-12-16T09:31:20Z
- **Tasks:** 3
- **Files modified:** 5

## Accomplishments
- Added `PyJWT>=2.9.0` (`2.15.1` installed in `backend/.venv`), migrated `users` schema with `token_version INTEGER NOT NULL DEFAULT 1` via idempotent `PRAGMA table_info(users)` + `ALTER TABLE`, and added `increment_token_version`, `update_user_password`, and `update_user_role` in `backend/app/db.py`.
- Replaced manual base64/HMAC JWT code in `backend/app/auth.py` with `jwt.encode` / `jwt.decode` (`HS256`, `options={"require": ["exp", "iat", "sub"]}`), validated `tv == user["token_version"]` in `get_optional_user`, and wired `POST /api/auth/logout` to call `increment_token_version`.
- Tightened `GoogleAuthRequest` to `id_token: str = Field(..., min_length=1)`, added `GET /api/auth/config`, and enforced `503` (unconfigured), `502` (`httpx.HTTPError`), and `401` (`aud`, `email_verified`, `email`, `sub`) checks in `POST /api/auth/google`.
- Cached `request.state.auth_user` (with `_UNSET` sentinel including `None`) and `request.state.subscription` across `subscription_guard_middleware`, `require_active_subscription`, and `create_clip_job`, eliminating duplicate SQLite reads on `/clip`, `/status`, and `/download`.

## Task Commits

Each task followed TDD (failing test commit followed by implementation commit):

1. **Task 1 (RED): PyJWT claims and token_version revocation tests** - `7f71460` (`test`)
2. **Task 1 (GREEN): Revocable PyJWT sessions and users.token_version** - `c714b82` (`feat`)
3. **Task 2 (RED): Google id_token verification and /auth/config tests** - `42ac240` (`test`)
4. **Task 2 (GREEN): Verified Google id_token login and /auth/config discovery** - `e021d4d` (`feat`)
5. **Task 3 (RED): request.state single-read caching test** - `c3079c3` (`test`)
6. **Task 3 (GREEN): Share auth_user and subscription via request.state** - `181f467` (`feat`)

## Files Created/Modified
- `backend/requirements.txt` - Pinned `PyJWT>=2.9.0`.
- `backend/app/db.py` - Added `users.token_version`, idempotent `ALTER TABLE` migration, `increment_token_version`, `update_user_password`, and `update_user_role` without altering `DEFAULT_PLANS`.
- `backend/app/auth.py` - Implemented `PyJWT` signing/verification, `tv` check, `logout` revocation, `GET /auth/config`, hardened `POST /auth/google`, and `_UNSET` `request.state` caching.
- `backend/app/main.py` - Cached `request.state.subscription = sub` in `subscription_guard_middleware` and reused `sub["daily_clip_limit"]` / `sub["max_clip_duration_seconds"]` in `create_clip_job`.
- `backend/tests/test_api.py` - Updated `test_admin_edit_prices_and_fair_use_limit` to use `/api/auth/signup` and added 4 comprehensive `AUTH-01`, `AUTH-02`, and `AUTH-03` tests (all 11 tests passing).

## Decisions Made
- Removed the unverified email-only fallback in `POST /api/auth/google` cleanly and returned HTTP `503` when `GOOGLE_CLIENT_ID` is unset or whitespace.
- Reused `sub["daily_clip_limit"]` and `sub["max_clip_duration_seconds"]` already populated by `get_subscription_summary` inside `create_clip_job` instead of issuing a second `get_fair_use_settings()` query.

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered

None.

## User Setup Required

None - no external service configuration required for backend tests (`GOOGLE_CLIENT_ID` remains optional at runtime and returns `503` on `/api/auth/google` when unset).

## Next Phase Readiness
- Backend endpoints `/api/auth/config`, `/api/auth/google`, `/api/auth/logout`, `/api/auth/me`, `/api/clip`, `/api/status/{job_id}`, and `/api/download/{job_id}` are verified and ready for Plan `01-02` (Frontend GIS Google Sign-In & `401` session handling).
- All 11 tests in `backend/tests/test_api.py` pass (`pytest` exit 0).

## Self-Check: PASSED
- Verified files exist: `backend/requirements.txt`, `backend/app/db.py`, `backend/app/auth.py`, `backend/app/main.py`, `backend/tests/test_api.py`.
- Verified commits exist in history (`7f71460`, `c714b82`, `42ac240`, `e021d4d`, `c3079c3`, `181f467`).
- Full backend pytest run after final code edit: `11 passed, 3 warnings in 31.86s`.

---
*Phase: 01-authentication-security-hardening*
*Completed: 2026-12-16*
