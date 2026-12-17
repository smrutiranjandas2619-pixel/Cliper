---
phase: 01-authentication-security-hardening
fixed_at: 2026-12-17T07:16:00Z
review_path: .planning/phases/01-authentication-security-hardening/01-REVIEW.md
iteration: 1
findings_in_scope: 12
fixed: 12
skipped: 0
status: all_fixed
---

# Phase 01: Code Review Fix Report

**Fixed at:** 2026-12-17T07:16:00Z
**Source review:** `.planning/phases/01-authentication-security-hardening/01-REVIEW.md`
**Iteration:** 1

**Summary:**
- Findings in scope: 12 (`CR-01`..`CR-02`, `WR-01`..`WR-06`, `IN-01`..`IN-04`)
- Fixed: 12
- Skipped: 0

## Verification Environment

- **Per-fix verification:** Ran in isolated git worktree (`C:/cliperzz/.agents/worktrees/rf-01-20380-1797414086` on branch `gsd-reviewfix/01-20380-1797414086`): Python `ast.parse` on modified backend modules and `pytest backend/tests/test_api.py -v` (`11 passed, 0 InsecureKeyLengthWarning` in 45.35s).
- **Post-merge main checkout verification (`c:/cliperzz`, `HEAD` at `156ef72`):**
  - `c:/cliperzz/backend/.venv/Scripts/python.exe -m pytest backend/tests/test_api.py -v` → `11 passed, 2 warnings in 31.67s` (exit 0; zero `InsecureKeyLengthWarning`).
  - `npm.cmd --prefix c:/cliperzz/frontend run build` (`tsc -b && vite build`) → `✓ 1621 modules transformed`, `✓ built in 20.31s` (exit 0).

## Fixed Issues

### CR-01: Google Sign-In permits pre-account hijacking and omits `google_sub` binding verification

**Files modified:** `backend/app/auth.py`
**Commit:** `c1ee511`
**Status:** fixed: requires human verification
**Applied fix:** Added `_verify_or_bind_google_user` in `google_login`: rejects existing `email`+`password_hash` accounts with `409 Conflict`, rejects mismatched non-empty `google_sub` via `secrets.compare_digest` with `401 Unauthorized`, and binds `google_sub` for legacy Google rows lacking one.

### CR-02: Revoked/expired session `401` handler in `HomePage.tsx` is unreachable on `/api/clip` and `/api/status`, causing stale auth state and infinite polling

**Files modified:** `frontend/src/pages/HomePage.tsx`
**Commit:** `04f6b34`
**Status:** fixed: requires human verification
**Applied fix:** Extracted `handlePaymentRequired` helper that verifies session validity via `fetchMe()` on `402` responses (clearing session and opening auth modal on `401`, otherwise opening `PaywallModal`). Stopped the polling interval (`window.clearInterval(timer)` + cancellation guard) on both `401` and `402` in `fetchJobStatus`, and wired `submitClipJobNow` `402` handling through `handlePaymentRequired`.

### WR-01: Unhandled `ValueError`/`JSONDecodeError` when Google `tokeninfo` returns non-JSON 200 response

**Files modified:** `backend/app/auth.py`
**Commit:** `2b242cf`
**Applied fix:** Wrapped `resp.json()` in `try ... except (ValueError, TypeError)` and checked `isinstance(info, dict)`, raising `502 Bad Gateway` (`"Could not verify Google sign-in token. Please try again."`) on malformed payloads.

### WR-02: Check-then-insert race in `signup` and `google_login` raises unhandled `sqlite3.IntegrityError`

**Files modified:** `backend/app/auth.py`
**Commit:** `965b623`
**Applied fix:** Caught `sqlite3.IntegrityError` around `INSERT INTO users` in `signup` (returning `409 Conflict`) and in `google_login` (re-fetching `get_user_by_email(email)` and enforcing `_verify_or_bind_google_user`).

### WR-03: Auth cookie `cliper_token` omits `secure` flag over HTTPS

**Files modified:** `backend/app/auth.py`
**Commit:** `aaca9a6`
**Applied fix:** Added `_is_https_request(request)` checking `request.url.scheme == "https"` or `x-forwarded-proto == "https"`, passed `request` into `signup`, `login`, and `google_login` for `_set_auth_cookie(response, token, request)` with `secure=_is_https_request(request)`, and matched `httponly=True, samesite="lax", secure=_is_https_request(request)` in `logout` `delete_cookie`.

### WR-04: `AuthContext.refreshSession` clears valid session token on transient 5xx or network errors

**Files modified:** `frontend/src/context/AuthContext.tsx`
**Commit:** `20ac48f`
**Applied fix:** Restricted `clearAuthSession()` in `refreshSession()` catch block to `err instanceof ApiError && (err.status === 401 || err.status === 403)` so transient `5xx` or network drops preserve the stored token.

### WR-05: Fixed GIS button `width: 320` overflows narrow mobile screens and remains clickable while `busy`

**Files modified:** `frontend/src/components/PaywallModal.tsx`
**Commit:** `946e516`
**Applied fix:** Computed responsive button width `Math.min(320, Math.max(200, Math.floor(container.clientWidth || 320)))`, added `pointer-events-none opacity-60` and `aria-disabled={busy}` to the GIS wrapper while `busy`, and added `if (busyRef.current || !response?.credential) return;` guard in `onCredentialRef.current`.

### WR-06: Missing `Log Out` destructive confirmation notice required by `01-UI-SPEC.md`

**Files modified:** `frontend/src/components/HistoryDrawer.tsx`
**Commit:** `4c7eefb`
**Applied fix:** Added an inline `confirmLogout` alertdialog step displaying the exact `01-UI-SPEC.md` notice (`"Signing out immediately invalidates your session token on this device and requires signing in again to clip or download."`) with `Cancel` and `Confirm Sign Out` controls (`min-h-[44px]`, `aria-label`, 4px-multiple spacing).

### IN-02: `PaywallModal.tsx` re-fetches `/api/auth/config` and double-runs GIS initialization on modal reopen

**Files modified:** `frontend/src/components/PaywallModal.tsx`
**Commit:** `272e0b3`
**Applied fix:** Cached the resolved `googleClientId` once `fetchAuthConfig()` succeeds (`cachedGoogleClientId` + `configLoadedRef`) to prevent redundant network requests and GIS re-initialization flashes on repeat modal opens.

### IN-03: Failed GIS `<script>` tags remain in `document.head` across retries

**Files modified:** `frontend/src/lib/googleGis.ts`
**Commit:** `b363534`
**Applied fix:** Called `script.remove()` before resetting `gisLoadPromise = null` in both `script.onerror` and the missing-`window.google.accounts.id` `script.onload` failure path.

### IN-04: 16-byte test secret emits `InsecureKeyLengthWarning` in pytest

**Files modified:** `backend/tests/test_api.py`
**Commit:** `156ef72`
**Applied fix:** Updated test secret in `test_jwt_pyjwt_claims_tampering_and_expiration` to a 40-byte string (`"wrong-secret-key-at-least-32-bytes-long!"`) and added regression tests for `CR-01` (email/password account `409`, mismatched `google_sub` `401`), `WR-01` (malformed/non-dict `tokeninfo` `502`), and `WR-03` (`Secure` cookie flag over `x-forwarded-proto: https`).

### IN-01: Impossible-state guard — `typeof window === "undefined"` in client-only Vite SPA

**Files modified:** `frontend/src/lib/googleGis.ts`
**Commit:** `74d0161`
**Status:** fixed: requires human verification
**Applied fix:** Removed the unreachable `typeof window === "undefined"` SSR guard from `loadGoogleGisScript()`.

---

_Fixed: 2026-12-17T07:16:00Z_
_Fixer: the agent (gsd-code-fixer)_
_Iteration: 1_
