# Phase 1: Authentication & Security Hardening - Context

**Gathered:** 2026-12-16
**Status:** Ready for planning
**Mode:** Autonomous smart-discuss (MVP)

<domain>
## Phase Boundary

Harden authentication, session lifecycle, and request-level subscription checks without changing plan pricing or removing the paid-only gate:
- Verified Google Sign-In (`id_token` validation via Google `tokeninfo`, removing the unverified email-only login bypass).
- Revocable `PyJWT` (`HS256`) tokens validating `exp`, `iat`, and `token_version` across logout, password changes, and role updates.
- Single-read `request.state` sharing between `subscription_guard_middleware` and `require_active_subscription` for paid endpoints (`/clip`, `/status`, `/download`).

</domain>

<decisions>
## Implementation Decisions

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

</decisions>

<specifics>
## Specific Ideas

- Google Sign-In failure or unconfigured state should never block users from creating an account via the email/password tabs directly beneath it in `PaywallModal.tsx`.
- Middleware + dependency caching must preserve the existing `402 Payment Required` JSON payloads (`Subscription required...`) on `/clip`, `/status`, `/download` and `/api/*` equivalents.

</specifics>

<deferred>
## Deferred Ideas

- Removing `?token=` from media download URLs and introducing dedicated signed clip-share tokens (covered in Phase 5: `UX-01`).
- SQLite `PRAGMA journal_mode=WAL` and async password hashing offloading (covered in Phase 3: `REL-01`).
- Auth & `/info` rate limiting (post-hardening or Phase 3 if needed).

</deferred>
