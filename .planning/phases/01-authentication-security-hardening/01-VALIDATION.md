---
phase: "1"
slug: "authentication-security-hardening"
status: draft
nyquist_compliant: false
wave_0_complete: false
created: "2026-12-16"
---

# Phase 1 — Validation Strategy

> Per-phase validation contract for feedback sampling during execution.

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | `pytest` `8.4.2` + TypeScript `tsc -b && vite build` |
| **Config file** | None (`backend/tests/test_api.py` uses `isolated_db` autouse fixture with `tmp_path`) |
| **Quick run command** | `c:/cliperzz/backend/.venv/Scripts/python.exe -m pytest backend/tests/test_api.py -v` |
| **Full suite command** | `c:/cliperzz/backend/.venv/Scripts/python.exe -m pytest backend/tests/test_api.py -v; Set-Location c:/cliperzz/frontend; npm.cmd run build` |
| **Estimated runtime** | ~25 seconds |

---

## Sampling Rate

- **After every task commit:** Run `c:/cliperzz/backend/.venv/Scripts/python.exe -m pytest backend/tests/test_api.py -v`
- **After every plan wave:** Run `c:/cliperzz/backend/.venv/Scripts/python.exe -m pytest backend/tests/test_api.py -v; Set-Location c:/cliperzz/frontend; npm.cmd run build`
- **Before `/gsd-verify-work`:** Full suite must be green
- **Max feedback latency:** 30 seconds

---

## Per-Task Verification Map

| Task ID | Plan | Wave | Requirement | Threat Ref | Secure Behavior | Test Type | Automated Command | File Exists | Status |
|---------|------|------|-------------|------------|-----------------|-----------|-------------------|-------------|--------|
| 1-01-01 | 01 | 1 | AUTH-02 | T-01-01 | `PyJWT` `HS256` rejects tampered/expired/claim-missing tokens; legacy DB migrates `token_version`; logout/password/role mutations bump `token_version` and reject old tokens | unit + API | `c:/cliperzz/backend/.venv/Scripts/python.exe -m pytest backend/tests/test_api.py -k "jwt or token_version or paid_only" -v` | ❌ W0 | ⬜ pending |
| 1-01-02 | 01 | 1 | AUTH-01 | T-01-02 | Email-only `/api/auth/google` rejected (`422`); unconfigured `google_client_id` returns `503`; valid mocked `tokeninfo` verified on `aud` and `email_verified` | API integration | `c:/cliperzz/backend/.venv/Scripts/python.exe -m pytest backend/tests/test_api.py -k "google or admin_edit" -v` | ❌ W0 | ⬜ pending |
| 1-01-03 | 01 | 1 | AUTH-03 | T-01-03 | `/api/clip`, `/api/status`, `/api/download` resolve `get_user_by_id` and `get_subscription_summary` once per request via `request.state` | API integration | `c:/cliperzz/backend/.venv/Scripts/python.exe -m pytest backend/tests/test_api.py -v` | ❌ W0 | ⬜ pending |
| 1-02-01 | 02 | 2 | AUTH-01, AUTH-02 | T-01-05 | `api.ts`, `googleGis.ts`, and `AuthContext.tsx` fetch `/api/auth/config`, load GIS cleanly, and reject email-only Google calls while clearing revoked `401` sessions | source assertion + typecheck | `c:/cliperzz/backend/.venv/Scripts/python.exe -c "from pathlib import Path; ..."` | ✅ | ⬜ pending |
| 1-02-02 | 02 | 2 | AUTH-01, AUTH-02 | T-01-06 | `PaywallModal.tsx` and `HomePage.tsx` comply with `01-UI-SPEC.md`, preserve `401` auth error state cleanly, and pass strict `tsc -b && vite build` | typecheck + build | `npm.cmd --prefix c:/cliperzz/frontend run build` | ✅ | ⬜ pending |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements

- [ ] Update `backend/tests/test_api.py` (`test_admin_edit_prices_and_fair_use_limit`) from email-only `/api/auth/google` to `/api/auth/signup` before removing the bypass.
- [ ] Add `AUTH-01`, `AUTH-02`, and `AUTH-03` tests in `backend/tests/test_api.py` covering `GET /api/auth/config`, `POST /api/auth/google` (422/503/401/200), `PyJWT` + `token_version` migration and revocation, and `request.state` single-read assertions.

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| Visual layout of unconfigured Google Sign-In unavailable notice and GIS button rendering when `GOOGLE_CLIENT_ID` is set | AUTH-01 | Live Google Identity Services iframe & dark/light visual check | Open `PaywallModal` Step 2 in browser without and with `GOOGLE_CLIENT_ID`, verify alignment with `01-UI-SPEC.md` and email fallback usability |

---

## Validation Sign-Off

- [ ] All tasks have `<automated>` verify or Wave 0 dependencies
- [ ] Sampling continuity: no 3 consecutive tasks without automated verify
- [ ] Wave 0 covers all MISSING references
- [ ] No watch-mode flags
- [ ] Feedback latency < 30s
- [ ] `nyquist_compliant: true` set in frontmatter

**Approval:** pending
