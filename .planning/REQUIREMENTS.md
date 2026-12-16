# Requirements: Cliper

**Defined:** 2026-12-16
**Core Value:** Paying subscribers can reliably cut and download clean, watermark-free clips from authorized videos with real, verified checkout and zero security bypasses.

## v1 Requirements

Requirements for the Production Hardening, Live Payments & Polish milestone. Each maps to roadmap phases.

### Authentication & Security

- [ ] **AUTH-01**: Google Sign-In enforces verified Google `id_token` validation and removes the unverified email-only login bypass
- [ ] **AUTH-02**: Auth tokens use `PyJWT` (`HS256` with `exp`/`iat` checks) and include `token_version` invalidation on logout or password/role updates
- [ ] **AUTH-03**: `subscription_guard_middleware` and `require_active_subscription` share resolved user/subscription via `request.state` without duplicate SQLite queries

### Live Payments & Checkout

- [ ] **PAY-01**: Live Razorpay Checkout JS SDK modal opens when `mode === "live"` and activates the pass via webhook verification
- [ ] **PAY-02**: Stripe Checkout return (`/?checkout=success&order_id=...`) refreshes the subscription and automatically resumes the saved clip draft
- [ ] **PAY-03**: Existing 5 paid plans (`1 Day`, `Weekly`, `Monthly`, `6 Months`, `Yearly`) remain editable in `/admin` with INR/USD prices untouched in seed code

### Reliability & Backend Hardening

- [ ] **REL-01**: SQLite enables `PRAGMA journal_mode=WAL` + `busy_timeout=5000` and atomic daily usage updates
- [ ] **REL-02**: Failed clip jobs automatically refund the user's daily fair-use clip quota
- [ ] **REL-03**: Contact & DMCA takedown form submits to `POST /api/contact`, persists submissions in SQLite, and removes placeholder contact emails
- [ ] **REL-04**: `HomePage` polling effect keys on `job_id` and `status` without recreating intervals every 1.2s, and unused root `package.json`/temp files are cleaned up

### Media Pipeline & UX Polish

- [ ] **MED-01**: Disjoint 3–4 clip batches fetch targeted segment ranges instead of downloading large intermediate spans
- [ ] **MED-02**: Multi-clip batches time-slice and attach `.srt` subtitles for every clip and honor resolved audio `format_id`
- [ ] **UX-01**: Shared clip links (`/share/{job_id}`) allow recipients with a signed share token to view/download active clips cleanly
- [ ] **UX-02**: `gsap` and `@gsap/react` are moved into `frontend/package.json` for smooth UI transitions, and encoding copy accurately reflects runtime hardware/CPU capabilities

## v2 Requirements

Deferred to future release. Tracked but not in current roadmap.

### Growth & Analytics

- **ANLY-01**: Admin revenue and conversion dashboard charts (checkout starts vs completed passes)
- **NOTF-01**: Transactional email receipts and expiry reminder notifications

## Out of Scope

| Feature | Reason |
|---------|--------|
| Changing plan prices or durations in code | User will tune INR/USD prices post-launch via `/admin` |
| Free tier or guest clipping | Cliper is strictly paid-only |
| External microservices split | Single-container Render + SQLite setup stays intact for this milestone |

## Traceability

Which phases cover which requirements. Updated during roadmap creation.

| Requirement | Phase | Status |
|-------------|-------|--------|
| AUTH-01 | Pending | Pending |
| AUTH-02 | Pending | Pending |
| AUTH-03 | Pending | Pending |
| PAY-01 | Pending | Pending |
| PAY-02 | Pending | Pending |
| PAY-03 | Pending | Pending |
| REL-01 | Pending | Pending |
| REL-02 | Pending | Pending |
| REL-03 | Pending | Pending |
| REL-04 | Pending | Pending |
| MED-01 | Pending | Pending |
| MED-02 | Pending | Pending |
| UX-01 | Pending | Pending |
| UX-02 | Pending | Pending |

**Coverage:**
- v1 requirements: 14 total
- Mapped to phases: 0
- Unmapped: 14 ⚠️

---
*Requirements defined: 2026-12-16*
*Last updated: 2026-12-16 after initial definition*
