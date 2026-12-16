# Roadmap: Cliper

## Overview

Cliper already delivers core YouTube metadata inspection, timeline trimming, FFmpeg encoding, and sandbox billing. This roadmap hardens the application for live production payments and reliable daily operations across five focused phases: securing authentication and session handling, wiring live Razorpay and Stripe checkouts with draft resumption, hardening SQLite concurrency, quota refunds, and DMCA contact persistence, fixing disjoint batch downloads and per-clip subtitle/audio processing, and polishing tokenized clip sharing, polling stability, and GSAP UI transitions.

## Phases

**Phase Numbering:**
- Integer phases (1, 2, 3): Planned milestone work
- Decimal phases (2.1, 2.2): Urgent insertions (marked with INSERTED)

Decimal phases appear between their surrounding integers in numeric order.

- [ ] **Phase 1: Authentication & Security Hardening** - Enforce verified Google OAuth, revocable PyJWT sessions, and single-read request-scoped subscription checks
- [ ] **Phase 2: Live Razorpay & Stripe Checkout** - Wire live Razorpay SDK and Stripe redirect/draft resumption while preserving `/admin` plan editing
- [ ] **Phase 3: Database Reliability, Quota Integrity & DMCA Contact** - Enable SQLite WAL concurrency, atomic daily quota with failure refunds, and persistent Contact/DMCA submissions
- [ ] **Phase 4: Media Batch Range & Subtitle Pipeline** - Download targeted ranges for disjoint 3–4 clip batches, slice per-clip `.srt` subtitles, and honor audio `format_id`
- [ ] **Phase 5: Tokenized Clip Sharing, Polling Stability & UI Polish** - Support signed `/share/{job_id}` access, stabilize job polling, clean root artifacts, add GSAP transitions, and align runtime encoding copy

## Phase Details

### Phase 1: Authentication & Security Hardening
**Goal**: Users authenticate securely via verified Google OAuth or email/password with revocable PyJWT sessions and single-read subscription checks.
**Mode:** mvp
**Depends on**: Nothing (first phase)
**Requirements**: AUTH-01, AUTH-02, AUTH-03
**Success Criteria** (what must be TRUE):
  1. Signing in with Google requires a verified Google `id_token`, and submitting an unverified email-only payload to `/api/auth/google` is rejected.
  2. Auth tokens are signed and verified with `PyJWT` (`HS256` checking `exp` and `iat`), and logging out or updating a password or role immediately invalidates prior tokens via `token_version`.
  3. Paid endpoints (`/clip`, `/status`, `/download`) resolve the authenticated user and subscription status once via `request.state` without duplicate SQLite queries between middleware and route dependencies.
**Plans:** 1/2 plans executed

Plans:
- [x] 01-01-PLAN.md — Backend PyJWT revocation, verified Google id_token auth, and request.state single-read gating
- [ ] 01-02-PLAN.md — Frontend official Google Identity Services UI, /auth/config discovery, and 401 session cleanup
**UI hint**: yes

### Phase 2: Live Razorpay & Stripe Checkout
**Goal**: Creators can complete live INR (Razorpay) and USD (Stripe) checkouts with verified webhook activation, automatic clip draft resumption, and live-editable `/admin` pricing.
**Mode:** mvp
**Depends on**: Phase 1
**Requirements**: PAY-01, PAY-02, PAY-03
**Success Criteria** (what must be TRUE):
  1. Selecting Razorpay when `mode === "live"` opens the Razorpay Checkout JS SDK modal and activates the user's pass after webhook signature verification.
  2. Returning from Stripe Checkout to `/?checkout=success&order_id=...` refreshes the user's subscription state and automatically resumes the saved clip draft.
  3. All 5 paid plans (`1 Day`, `Weekly`, `Monthly`, `6 Months`, `Yearly`) keep their INR and USD prices unchanged in seed code while remaining editable in `/admin`.
**Plans**: TBD
**UI hint**: yes

### Phase 3: Database Reliability, Quota Integrity & DMCA Contact
**Goal**: Concurrent requests and failed clip jobs preserve SQLite stability and fair-use quota accuracy, while Contact and DMCA takedown submissions persist to the backend.
**Mode:** mvp
**Depends on**: Phase 2
**Requirements**: REL-01, REL-02, REL-03
**Success Criteria** (what must be TRUE):
  1. SQLite runs with `PRAGMA journal_mode=WAL` and `busy_timeout=5000`, and concurrent `/clip` submissions update `daily_usage` atomically without lock errors or quota undercounts.
  2. When a queued clip job fails during `yt-dlp` or `FFmpeg` processing, the user's daily fair-use clip quota is automatically refunded.
  3. Submitting the Contact or DMCA takedown form sends a `POST /api/contact` request, persists the record in SQLite, and `/contact` displays real contact channels instead of placeholder `.example` emails.
**Plans**: TBD
**UI hint**: yes

### Phase 4: Media Batch Range & Subtitle Pipeline
**Goal**: Multi-clip batches fetch targeted source segments without downloading unused intermediate spans, attach time-sliced `.srt` subtitles to every clip, and honor resolved audio `format_id` selection.
**Mode:** mvp
**Depends on**: Phase 3
**Requirements**: MED-01, MED-02
**Success Criteria** (what must be TRUE):
  1. Submitting a disjoint 3–4 clip batch downloads targeted segment ranges instead of fetching the entire intermediate span between the earliest start and latest end.
  2. Enabling subtitles on a multi-clip batch produces a time-sliced `.srt` subtitle file for every clip in the batch, not only clip 0.
  3. Clipping with a selected audio track honors the resolved audio `format_id` (with consistent language fallback) during `yt-dlp` extraction.
**Plans**: TBD

### Phase 5: Tokenized Clip Sharing, Polling Stability & UI Polish
**Goal**: Recipients can open shared active clips via signed share links, the workspace polls without interval churn or stale dependency artifacts, and UI transitions and encoding copy reflect the real runtime.
**Mode:** mvp
**Depends on**: Phase 4
**Requirements**: UX-01, REL-04, UX-02
**Success Criteria** (what must be TRUE):
  1. Opening a shared clip link (`/share/{job_id}`) with a valid signed share token lets recipients view and download active clips without `402` or `403` errors, while invalid or expired share tokens are denied.
  2. Active job polling in `HomePage` keys only on `job_id` and `status` without tearing down and recreating intervals every 1.2s, and unused root `package.json`, `package-lock.json`, and stale temp artifacts are removed.
  3. `gsap` and `@gsap/react` live in `frontend/package.json` powering smooth UI transitions in the built bundle, and UI queue/encoding copy accurately reflects runtime hardware/CPU capabilities.
**Plans**: TBD
**UI hint**: yes

## Progress

**Execution Order:**
Phases execute in numeric order: 1 → 2 → 3 → 4 → 5

| Phase | Plans Complete | Status | Completed |
|-------|----------------|--------|-----------|
| 1. Authentication & Security Hardening | 1/2 | In Progress | - |
| 2. Live Razorpay & Stripe Checkout | 0/0 | Not started | - |
| 3. Database Reliability, Quota Integrity & DMCA Contact | 0/0 | Not started | - |
| 4. Media Batch Range & Subtitle Pipeline | 0/0 | Not started | - |
| 5. Tokenized Clip Sharing, Polling Stability & UI Polish | 0/0 | Not started | - |
