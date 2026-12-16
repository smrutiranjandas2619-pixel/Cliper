---
phase: 01-authentication-security-hardening
plan: 02
subsystem: auth
tags: [google-gis, react, typescript, tailwind, auth-context, session-revocation]

# Dependency graph
requires:
  - phase: 01-authentication-security-hardening
    provides: "Revocable PyJWT HS256 sessions, POST /api/auth/google id_token verification, and GET /api/auth/config discovery (Plan 01-01)"
provides:
  - "Runtime /api/auth/config discovery and id_token-only loginWithGoogle in frontend/src/lib/api.ts"
  - "Singleton lazy loader and ambient TypeScript types for Google Identity Services in frontend/src/lib/googleGis.ts"
  - "AuthContext.clearAuthSession() and idToken-only handleGoogleLogin(idToken)"
  - "UI-SPEC-compliant PaywallModal GIS button, unconfigured fallback card, error states, and 401 session expiration recovery"
  - "HomePage 401 revoked-session cleanup in clip submission and job status polling"
affects:
  - "Phase 2 (Checkout & Payment Verification — PaywallModal checkout step)"
  - "Phase 5 (Clip Export UX & Polish)"

# Actuals (#2632)
actuals:
  tokens: 7396
  tasks: 2
  commits: 2
commits: 2
plan_head_before: 0aef8ad2ec59f446537b85139b51eac7d7e9da51
plan_head_after: ad967daf0b2c958cb3995b1fc3883f2b817440d6

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "Singleton dynamic DOM script loader (loadGoogleGisScript) resetting cached promise on failure"
    - "Ref-stabilized GIS credential callback (onCredentialRef) preventing stale closure state across theme re-renders"
    - "Modal open-transition guard (wasOpenRef) preserving 401 session-expired error and step='auth' when clearAuthSession sets user=null"
    - "Centralized 401 ApiError handling via clearAuthSession() across AuthContext, PaywallModal, and HomePage"

key-files:
  created:
    - "frontend/src/lib/googleGis.ts"
  modified:
    - "frontend/src/lib/api.ts"
    - "frontend/src/context/AuthContext.tsx"
    - "frontend/src/components/PaywallModal.tsx"
    - "frontend/src/pages/HomePage.tsx"

key-decisions:
  - "Removed legacy email-only Google input form completely and switched PaywallModal to runtime GET /api/auth/config discovery with VITE_GOOGLE_CLIENT_ID fallback"
  - "Guarded PaywallModal open-state initialization with wasOpenRef so clearing user state on 401 inside checkout preserves step='auth' and the session-expired message"
  - "Cleared the job polling interval on 401 inside HomePage before calling clearAuthSession() and openAuthModal() to avoid repeated unauthenticated /api/status requests"

patterns-established:
  - "GIS theme synchronization: render standard continue_with button with filled_black (dark) or outline (light) inside a mounted min-h-[44px] container"
  - "Revoked-session UI reset: catch ApiError with status === 401, call clearAuthSession(), and route user back to auth modal with clear recovery copy"

requirements-completed:
  - AUTH-01
  - AUTH-02

coverage:
  - id: D1
    description: "Typed /api/auth/config discovery, singleton lazy GIS loader (accounts.google.com/gsi/client), and id_token-only loginWithGoogle/handleGoogleLogin"
    requirement: "AUTH-01"
    verification:
      - kind: other
        ref: "npm.cmd --prefix frontend run build (tsc -b && vite build)"
        status: pass
      - kind: unit
        ref: "backend/.venv/Scripts/python.exe -c Task 1 contract assertions"
        status: pass
    human_judgment: false
  - id: D2
    description: "PaywallModal GIS UI states (Loading Google Sign-In..., neutral Google Sign-In unavailable card, theme-matched continue_with button, GIS error alert, 44px touch targets, 400/600 weights)"
    requirement: "AUTH-01"
    verification:
      - kind: other
        ref: "npm.cmd --prefix frontend run build (tsc -b && vite build)"
        status: pass
      - kind: other
        ref: "PaywallModal.tsx UI-SPEC acceptance string assertions"
        status: pass
    human_judgment: true
    rationale: "Live browser rendering of the external accounts.google.com/gsi/client button iframe, dark/light theme switching, and visual UI-SPEC inspection require manual browser UAT."
  - id: D3
    description: "401 revoked-session cleanup across AuthContext.clearAuthSession(), PaywallModal checkout (with wasOpenRef preservation), and HomePage clip submit + status polling"
    requirement: "AUTH-02"
    verification:
      - kind: integration
        ref: "backend/tests/test_api.py#test_token_version_legacy_migration_and_revocation"
        status: pass
      - kind: other
        ref: "npm.cmd --prefix frontend run build (tsc -b && vite build)"
        status: pass
    human_judgment: false

# Metrics
duration: 3min
completed: 2026-12-16
status: complete
---

# Phase 1 Plan 02: Frontend Google Identity Services & 401 Session Cleanup Summary

**Replaced the fake email-only Google login form with official Google Identity Services (`gsi/client`) backed by `/api/auth/config`, `01-UI-SPEC.md` auth states, and `401` revoked-session cleanup across `AuthContext`, `PaywallModal`, and `HomePage`.**

## Performance

- **Duration:** 3 min
- **Started:** 2026-12-16T15:02:37Z
- **Completed:** 2026-12-16T15:05:34Z
- **Tasks:** 2
- **Files modified:** 5

## Accomplishments
- Added `fetchAuthConfig()` (`GET /api/auth/config`) and tightened `loginWithGoogle(payload: { id_token: string })` in `frontend/src/lib/api.ts`, removing unverified `email`/`name` fields.
- Created `frontend/src/lib/googleGis.ts` with `GsiCredentialResponse`, `GsiButtonConfiguration`, global `Window.google` typings, and the singleton `loadGoogleGisScript()` loader for `https://accounts.google.com/gsi/client`.
- Updated `frontend/src/context/AuthContext.tsx` to expose `handleGoogleLogin(idToken: string)` and `clearAuthSession()`, reusing `clearAuthSession()` in `refreshSession()` and `handleLogout()`.
- Replaced the legacy Google email input in `frontend/src/components/PaywallModal.tsx` with official GIS `continue_with` rendering (`filled_black` in dark mode, `outline` in light mode), `Loading Google Sign-In...` placeholder, neutral `Google Sign-In unavailable` card, GIS error banner, `44px` icon button targets (`aria-label="Back"`, `aria-label="Close modal"`), `48px` inputs/CTA, `400`/`600` weights, `wasOpenRef` open-transition guard, and `401` checkout recovery.
- Wired `ApiError` `status === 401` handling in `frontend/src/pages/HomePage.tsx` (`submitClipJobNow` and `fetchJobStatus` polling) to clear stale tokens via `clearAuthSession()` and prompt sign-in via `openAuthModal()`.

## Task Commits

Each task was committed atomically:

1. **Task 1: Wire typed /auth/config discovery, lazy GIS loader, and id_token-only AuthContext** - `8c738a0` (`feat`)
2. **Task 2: Replace fake Google form in PaywallModal with GIS UI states and wire 401 session reset** - `ad967da` (`feat`)

## Files Created/Modified
- `frontend/src/lib/googleGis.ts` - Created singleton `loadGoogleGisScript()` loader and strict TypeScript types for Google Identity Services.
- `frontend/src/lib/api.ts` - Added `fetchAuthConfig()` and tightened `loginWithGoogle` to `{ id_token: string }`.
- `frontend/src/context/AuthContext.tsx` - Updated `handleGoogleLogin` to accept `idToken: string` and added/exposed `clearAuthSession()`.
- `frontend/src/components/PaywallModal.tsx` - Implemented GIS button & fallback/loading/error states per `01-UI-SPEC.md`, `wasOpenRef` guard, and `401` checkout session reset.
- `frontend/src/pages/HomePage.tsx` - Added `401` revoked-session cleanup in `submitClipJobNow` and `fetchJobStatus` polling.

## Decisions Made
- Kept `gisContainerRef` mounted (visually hidden via `pointer-events-none absolute inset-0 opacity-0`) while `gisReady` is false so `loadGoogleGisScript().then(...)` always has a valid DOM target when initializing and rendering the GIS button.
- Added `window.clearInterval(timer)` on `401` inside `HomePage.tsx` polling so an expired/revoked session does not keep firing unauthenticated `/api/status/{job_id}` requests while the user signs back in.

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered

None.

## User Setup Required

None - Google Sign-In remains optional at runtime; when `GOOGLE_CLIENT_ID` is unset, `PaywallModal` displays the neutral `Google Sign-In unavailable` notice while email/password signup and login remain active.

## Next Phase Readiness
- Phase 1 (`01-01` + `01-02`) implementation is complete and verified (`tsc -b && vite build` exit 0; `pytest backend/tests/test_api.py -v` 11 passed).
- Manual browser UAT (`<human-check>` in `01-02-PLAN.md`) can be exercised during `/gsd-verify-work` with `GOOGLE_CLIENT_ID` unset and set to a test client ID.

## Self-Check: PASSED
- Verified files exist: `frontend/src/lib/api.ts`, `frontend/src/lib/googleGis.ts`, `frontend/src/context/AuthContext.tsx`, `frontend/src/components/PaywallModal.tsx`, `frontend/src/pages/HomePage.tsx`.
- Verified commits exist in history (`8c738a0`, `ad967da`).
- Frontend build (`npm.cmd --prefix frontend run build`) exited 0 (`tsc -b && vite build`).
- Backend test suite (`backend/.venv/Scripts/python.exe -m pytest backend/tests/test_api.py -v`) passed all 11 tests after final edits.

---
*Phase: 01-authentication-security-hardening*
*Completed: 2026-12-16*
