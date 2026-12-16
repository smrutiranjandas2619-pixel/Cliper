# Requirements: Cliper

**Defined:** 2026-12-16
**Core Value:** Paying subscribers can reliably cut and download clean, watermark-free clips from authorized videos with real, verified checkout and zero security bypasses.

## v1 Requirements

Requirements for the Production Hardening, Live Payments & Polish milestone. Each maps to roadmap phases.

### Authentication & Security

- [x] **AUTH-01**: Google Sign-In enforces verified Google `id_token` validation and removes the unverified email-only login bypass
- [x] **AUTH-02**: Auth tokens use `PyJWT` (`HS256` with `exp`/`iat` checks) and include `token_version` invalidation on logout or password/role updates
- [x] **AUTH-03**: `subscription_guard_middleware` and `require_active_subscription` share resolved user/subscription via `request.state` without duplicate SQLite queries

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
| AUTH-01 | Phase 1 | Complete |
| AUTH-02 | Phase 1 | Complete |
| AUTH-03 | Phase 1 | Complete |
| PAY-01 | Phase 2 | Pending |
| PAY-02 | Phase 2 | Pending |
| PAY-03 | Phase 2 | Pending |
| REL-01 | Phase 3 | Pending |
| REL-02 | Phase 3 | Pending |
| REL-03 | Phase 3 | Pending |
| REL-04 | Phase 5 | Pending |
| MED-01 | Phase 4 | Pending |
| MED-02 | Phase 4 | Pending |
| UX-01 | Phase 5 | Pending |
| UX-02 | Phase 5 | Pending |

**Coverage:**
- v1 requirements: 14 total
- Mapped to phases: 14
- Unmapped: 0 ✓

---
*Requirements defined: 2026-12-16*
*Last updated: 2026-12-16 after roadmap creation*
