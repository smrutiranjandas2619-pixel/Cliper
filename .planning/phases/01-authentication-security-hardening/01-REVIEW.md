---
phase: 01-authentication-security-hardening
reviewed: 2026-12-16T09:40:00Z
depth: standard
files_reviewed: 10
files_reviewed_list:
  - backend/requirements.txt
  - backend/app/db.py
  - backend/app/auth.py
  - backend/app/main.py
  - backend/tests/test_api.py
  - frontend/src/lib/googleGis.ts
  - frontend/src/lib/api.ts
  - frontend/src/context/AuthContext.tsx
  - frontend/src/components/PaywallModal.tsx
  - frontend/src/pages/HomePage.tsx
findings:
  critical: 2
  warning: 6
  info: 4
  total: 12
  necessity: 1
status: issues_found
---

# Phase 01: Code Review Report

**Reviewed:** 2026-12-16T09:40:00Z
**Depth:** standard
**Files Reviewed:** 10
**Status:** issues_found

## Summary

Reviewed all 10 Phase 1 scoped backend and frontend files at `standard` depth alongside cross-referenced callers (`backend/app/config.py`, `backend/app/billing.py`, `backend/app/admin.py`, `frontend/src/components/Header.tsx`, `frontend/src/components/HistoryDrawer.tsx`, `frontend/src/context/HistoryContext.tsx`, `frontend/src/pages/ShareClipPage.tsx`) and verified `01-UI-SPEC.md` compliance. Existing automated checks pass (`pytest backend/tests/test_api.py -v`: 11 passed; `npm --prefix frontend run build`: exit 0), and PyJWT revocation, `request.state` single-read caching, and GIS button rendering are cleanly structured overall.

However, adversarial review uncovered **2 Critical** defects and **6 Warnings** that must be addressed before shipping:
1. **OAuth Pre-Account Hijacking & Missing `google_sub` Check (`CR-01`)**: `POST /api/auth/google` matches existing users solely by unverified email without verifying `google_sub` or clearing attacker-set passwords from unverified `/api/auth/signup` accounts.
2. **Dead `401` Revocation Handling on Paid Routes (`CR-02`)**: `HomePage.tsx` only clears stale sessions and stops polling on `401`, whereas `subscription_guard_middleware` and `require_active_subscription` always return `402` on `/api/clip`, `/api/status`, and `/api/download` for revoked/expired tokens — leaving the user logged in with an infinite 1.2s polling loop.
3. Additional reliability, security, and `01-UI-SPEC.md` gaps: unhandled `resp.json()` errors in Google `tokeninfo` verification (`WR-01`), check-then-insert SQLite race in signup/Google login (`WR-02`), missing `Secure` cookie attribute (`WR-03`), aggressive session wipe on transient 5xx errors in `AuthContext` (`WR-04`), mobile GIS `width: 320` overflow + concurrent click race while `busy` (`WR-05`), and missing `Log Out` destructive confirmation notice in `HistoryDrawer.tsx` (`WR-06`).

## Narrative Findings (AI reviewer)

## Critical Issues

### CR-01: Google Sign-In permits pre-account hijacking and omits `google_sub` binding verification

**File:** `backend/app/auth.py:263-280`
**Issue:** `POST /api/auth/signup` (`backend/app/auth.py:178-200`) creates email/password accounts without verifying email ownership. In `POST /api/auth/google`, `get_user_by_email(email)` matches an existing user row solely by `email`, ignoring `auth_provider` and `google_sub`:
- An attacker can pre-register `victim@gmail.com` with a known password via `/api/auth/signup`. When the real victim later signs in with Google, `google_login` logs the victim into that pre-created account without clearing `password_hash`, recording `google_sub`, or incrementing `token_version`. The attacker can still log in via `/api/auth/login` with their password to access the victim's paid pass and clip history.
- For existing Google accounts (`user["google_sub"]` set), `google_login` never verifies `user["google_sub"] == sub_id`, allowing takeover if a Google Workspace email is reassigned to a different Google subject.
**Fix:**
```python
    user = get_user_by_email(email)
    if user:
        if user.get("auth_provider") == "email" and user.get("password_hash"):
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="An email/password account already exists for this address. Please log in with your password.",
            )
        stored_sub = (user.get("google_sub") or "").strip()
        if stored_sub and not secrets.compare_digest(stored_sub, sub_id):
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Google account identity mismatch for this email.",
            )
```
*(Alternatively, if auto-linking email accounts to Google is desired, require clearing `password_hash = NULL`, setting `auth_provider = 'google'`, `google_sub = sub_id`, and atomically incrementing `token_version` inside one transaction — though rejecting unverified email accounts or requiring password confirmation is safer against pre-hijacking.)*

### CR-02: Revoked/expired session `401` handler in `HomePage.tsx` is unreachable on `/api/clip` and `/api/status`, causing stale auth state and infinite polling

**File:** `frontend/src/pages/HomePage.tsx:140-150`
**Issue:** Both `fetchJobStatus` polling (`frontend/src/pages/HomePage.tsx:140-150`) and `submitClipJobNow` (`frontend/src/pages/HomePage.tsx:318-326`) only clear the auth session (`clearAuthSession()`), stop the polling interval (`window.clearInterval(timer)`), and open `openAuthModal()` when `err.status === 401`. However, `subscription_guard_middleware` (`backend/app/main.py:91-96`) and `require_active_subscription` (`backend/app/auth.py:104-109`) always return **HTTP `402`** — never `401` — whenever `get_optional_user(request)` returns `None`, including when a stored JWT has expired or been revoked via `token_version` (as explicitly asserted in `backend/tests/test_api.py:353-357`).

As a result, when a subscriber's session is revoked or expired on Studio:
1. `POST /api/clip` returns `402`, enters `else if (err.status === 402)`, leaves `user` and `subscription` populated in `AuthContext` and `Header`, and opens the plan/checkout paywall instead of signing the user out.
2. `GET /api/status/{job_id}` polling returns `402`, skips `window.clearInterval(timer)` and `clearAuthSession()`, and keeps firing `/api/status/{job_id}` and calling `openPaywall()` every 1.2s indefinitely (this also creates an infinite polling loop if a user's pass expires mid-job).
**Fix:** Clear the polling interval on `402` as well, and when `402` occurs while a client session exists, call `fetchMe()` (or inspect session validity) before opening `PaywallModal` so a revoked/expired token triggers `clearAuthSession()` and `openAuthModal()`:
```tsx
        if (err instanceof ApiError && err.status === 401) {
          window.clearInterval(timer);
          clearAuthSession();
          setErrorMsg(err.message || "Your session has expired. Please sign in again.");
          openAuthModal();
        } else if (err instanceof ApiError && err.status === 402) {
          window.clearInterval(timer);
          try {
            await fetchMe();
            openPaywall();
          } catch (meErr) {
            if (meErr instanceof ApiError && meErr.status === 401) {
              clearAuthSession();
              setErrorMsg("Your session has expired. Please sign in again.");
              openAuthModal();
            } else {
              openPaywall();
            }
          }
        }
```
Apply the same `402` session check inside `submitClipJobNow` (`frontend/src/pages/HomePage.tsx:322-324`).

## Warnings

### WR-01: Unhandled `ValueError`/`JSONDecodeError` when Google `tokeninfo` returns non-JSON 200 response

**File:** `backend/app/auth.py:248`
**Issue:** `google_login` catches `httpx.HTTPError` around `client.get(...)`, but calls `info = resp.json()` outside the `try` block. A proxy error page or upstream outage returning HTTP `200` with non-JSON text raises an unhandled `ValueError`/`json.JSONDecodeError` (`500 Internal Server Error`) instead of `502 Bad Gateway`.
**Fix:** Wrap `resp.json()` in `try ... except (ValueError, TypeError):` and verify `isinstance(info, dict)`, raising `HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail="Could not verify Google sign-in token. Please try again.")`.

### WR-02: Check-then-insert race in `signup` and `google_login` raises unhandled `sqlite3.IntegrityError`

**File:** `backend/app/auth.py:183-196`
**Issue:** Both `signup` (`lines 183-195`) and `google_login` (`lines 263-275`) call `get_user_by_email(email)` in one connection and `INSERT INTO users` in a separate connection without handling `sqlite3.IntegrityError` on `users.email UNIQUE`. Concurrent requests for the same email fail with an unhandled `500` error instead of `409 Conflict` (`signup`) or resolving the existing row (`google_login`).
**Fix:** Catch `sqlite3.IntegrityError` around the `INSERT` in `signup` (returning `409 Conflict`) and in `google_login` (re-reading `get_user_by_email(email)` and applying the `auth_provider` / `google_sub` checks from `CR-01`).

### WR-03: Auth cookie `cliper_token` omits `secure` flag over HTTPS

**File:** `backend/app/auth.py:168-175`
**Issue:** `_set_auth_cookie` sets `httponly=True, samesite="lax"`, leaving `secure` at its `False` default even when running behind HTTPS in production (e.g., Render). Similarly, `logout` (`line 288`) calls `response.delete_cookie("cliper_token")` without matching `httponly`/`samesite`/`secure` parameters.
**Fix:** Detect HTTPS from `request.url.scheme == "https" or request.headers.get("x-forwarded-proto", "").split(",")[0].strip().lower() == "https"` and pass `secure=is_https` to both `set_cookie` and `delete_cookie`.

### WR-04: `AuthContext.refreshSession` clears valid session token on transient 5xx or network errors

**File:** `frontend/src/context/AuthContext.tsx:94-103`
**Issue:** `refreshSession()` catches any thrown error from `fetchMe()` and calls `clearAuthSession()`, deleting `cliper_access_token` from `localStorage`. Because `HomePage.tsx` calls `refreshSession()` after clip submission (`line 316`) and completion (`line 137`), a transient `502`/`503` or brief network drop immediately logs the user out.
**Fix:** Check `if (err instanceof ApiError && (err.status === 401 || err.status === 403)) { clearAuthSession(); }` instead of clearing the token on all exceptions.

### WR-05: Fixed GIS button `width: 320` overflows narrow mobile screens and remains clickable while `busy`

**File:** `frontend/src/components/PaywallModal.tsx:160-168`
**Issue:** Two defects in `PaywallModal.tsx`:
1. `googleId.renderButton(container, { ..., width: 320 })` (`line 167`) forces a `320px` iframe inside a modal with `p-4` outer + `p-6` inner padding (`80px` horizontal padding total), overflowing screens under `400px` wide and breaking the `01-UI-SPEC.md` zero-horizontal-scrollbars contract.
2. While `busy === true` (during email auth or an active Google login request), the GIS iframe wrapper (`lines 466-478`) stays interactive and `onCredentialRef.current` (`lines 247-264`) does not guard against concurrent submissions.
**Fix:** Pass `width: Math.min(320, Math.max(200, Math.floor(container.clientWidth || 320)))` to `renderButton`, add `pointer-events-none opacity-60` to the GIS container wrapper when `busy` is true, and guard `if (busyRef.current || !response?.credential) return;` in `onCredentialRef.current`.

### WR-06: Missing `Log Out` destructive confirmation notice required by `01-UI-SPEC.md`

**File:** `frontend/src/components/HistoryDrawer.tsx:56-63`
**Issue:** `.planning/phases/01-authentication-security-hardening/01-UI-SPEC.md` (`line 92`) specifies a Destructive confirmation copy contract: `"Log Out: Signing out immediately invalidates your session token on this device and requires signing in again to clip or download."` The sign-out button in `HistoryDrawer.tsx:56-63` executes `handleLogout()` immediately on click with no confirmation step or warning copy.
**Fix:** Add an inline confirmation toggle/banner on "Sign out" displaying the `01-UI-SPEC.md` notice before invoking `handleLogout()`.

## Info

### IN-01: Impossible-state guard — `typeof window === "undefined"` in client-only Vite SPA

**File:** `frontend/src/lib/googleGis.ts:39-41`
**Category:** necessity
**Issue:** `loadGoogleGisScript()` guards `if (typeof window === "undefined")`, but the frontend is a pure client-side Vite SPA (`frontend/vite.config.ts` uses `@vitejs/plugin-react` with no SSR framework, `frontend/package.json` has no Node test runner, and `backend/app/main.py:364-379` serves `frontend/dist/index.html` statically). Sibling modules (`frontend/src/lib/api.ts:22`, `frontend/src/context/AuthContext.tsx:42-46`) access browser globals unconditionally.
**Fix:** Remove the unreachable SSR guard or document if a Node-based test environment is planned.

### IN-02: `PaywallModal.tsx` re-fetches `/api/auth/config` and double-runs GIS initialization on modal reopen

**File:** `frontend/src/components/PaywallModal.tsx:102-135`
**Issue:** `loadingGoogleConfig` initializes to `false` while the `fetchAuthConfig()` effect sets `setLoadingGoogleConfig(true)` after the first render. Opening the modal directly into `step === "auth"` when `googleClientId` is already known triggers `loadGoogleGisScript()` once, cancels it when `loadingGoogleConfig` turns `true`, and re-runs it when `fetchAuthConfig()` resolves. It also re-fetches `/api/auth/config` on every modal open.
**Fix:** Cache the fetched `googleClientId` once resolved (or skip `fetchAuthConfig()` once loaded) so repeat modal opens render the GIS button without an extra network roundtrip or loading flash.

### IN-03: Failed GIS `<script>` tags remain in `document.head` across retries

**File:** `frontend/src/lib/googleGis.ts:49-67`
**Issue:** On `script.onerror` or missing `window.google.accounts.id`, `loadGoogleGisScript()` resets `gisLoadPromise = null` without removing the failed `<script>` element, causing duplicate `<script>` tags in `<head>` if the user retries.
**Fix:** Call `script.remove()` before resetting `gisLoadPromise = null`.

### IN-04: 16-byte test secret emits `InsecureKeyLengthWarning` in pytest

**File:** `backend/tests/test_api.py:271`
**Issue:** `jwt.encode(claims, "wrong-secret-key", algorithm="HS256")` uses a 16-byte key, triggering `PyJWT`'s `InsecureKeyLengthWarning` (RFC 7518 recommends >= 32 bytes for HS256).
**Fix:** Use a >= 32-byte dummy secret string in the test.

---

_Reviewed: 2026-12-16T09:40:00Z_
_Reviewer: the agent (gsd-code-reviewer)_
_Depth: standard_
