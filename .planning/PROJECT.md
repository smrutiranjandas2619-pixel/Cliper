# Cliper

## What This Is

Cliper is a paid-only, watermark-free YouTube video clipping web application built with React + Tailwind CSS and FastAPI + `yt-dlp` + `FFmpeg`. Creators paste an authorized YouTube URL, preview metadata and timeline ranges, and export MP4, WebM, or MP3 clips (single or multi-clip auto-split batches) after purchasing a timed pass in INR or USD.

## Core Value

Paying subscribers can reliably cut and download clean, watermark-free clips from authorized videos with real, verified checkout and zero security bypasses.

## Business Context

- **Customer**: Content creators, editors, and educators repurposing their own, licensed, or Creative Commons videos into Shorts/Reels/clips.
- **Revenue model**: Paid-only timed passes in INR (₹49 / ₹99 / ₹199 / ₹499 / ₹799 inclusive of GST) and USD ($0.99 / $1.49 / $2.99 / $7.99 / $11.99) via Razorpay and Stripe, with all prices editable post-launch in `/admin`.
- **Success metric**: End-to-end conversion from video preview → verified live payment → clean clip/ZIP download without auth bypasses, stuck jobs, or payment failures.
- **Strategy notes**: 1-Day pass (₹49 / $0.99) serves as the low-risk entry pass alongside pre-checkout video previews, sample outputs, and a 24-hour no-download refund policy.

## Requirements

### Validated

- ✓ YouTube link metadata inspection (`POST /api/info`) returning qualities (`360p`–`4K`), audio languages, and subtitles — existing
- ✓ Interactive dual-handle timeline, `HH:MM:SS` inputs, and full-video auto-split (`15s`–`120s` / custom) up to 200 clips — existing
- ✓ `FFmpeg` trimming, `9:16` / `1:1` / `16:9` aspect-ratio cropping, optional custom `drawtext` overlay, stream-copy optimization, and multi-clip `.zip` bundling — existing
- ✓ Paid-only subscription middleware blocking `/clip`, `/status`, and `/download` with HTTP `402` when unauthenticated or expired — existing
- ✓ 5 paid passes seeded in SQLite with active-plan extension, expired Renew banner, preserved clip history, and Admin Panel (`/admin`) — existing
- ✓ Single-service Docker + Render Blueprint deployment (`Dockerfile`, `render.yaml`) and local Windows launcher (`start-windows.bat`) — existing

### Active

- [ ] **Security & Auth Hardening:** Remove the unverified email Google login bypass, replace hand-rolled JWT parsing with `PyJWT` + token revocation/versioning, and eliminate redundant auth DB reads
- [ ] **Live Razorpay & Stripe Checkout:** Wire live Razorpay JS Checkout SDK in `PaywallModal` and handle Stripe redirect return (`/?checkout=success&order_id=...`) so live payments activate passes and resume saved clip drafts automatically
- [ ] **Backend Reliability & Concurrency:** Enable SQLite WAL mode + `busy_timeout`, make daily fair-use quota atomic and refund quota on failed jobs, and wire real Contact/DMCA form persistence (`POST /api/contact`)
- [ ] **Media Batch & Sharing Fixes:** Fix disjoint 3–4 clip batch downloads so widely spaced clips don't download the entire middle span, slice/attach subtitles per clip in batches, fix `ShareClipPage` access or public share tokens, and fix `HomePage` polling interval recreation
- [ ] **UI & UX Polish:** Add GSAP UI animations using the installed animation packages (moving them cleanly into `frontend/package.json` and removing unused root artifacts), align GPU/CPU queue copy with real runtime capabilities, and support audio `format_id` selection

### Out of Scope

- Changing the 5 paid plan prices or durations in code — user will tune prices live via `/admin` after launch
- Re-introducing a free tier or guest clipping — Cliper is strictly paid-only
- Rewriting into multi-service microservices — single-container Render + SQLite architecture stays intact for this milestone

## Context

- Codebase mapped in `.planning/codebase/` (`STACK.md`, `ARCHITECTURE.md`, `STRUCTURE.md`, `CONVENTIONS.md`, `TESTING.md`, `INTEGRATIONS.md`, `CONCERNS.md`) on 2026-12-16.
- Currently live on Render (`plan: free` Docker blueprint) with sandbox checkout working end-to-end, while live Razorpay/Stripe checkout, Google OAuth enforcement, and production hardening items documented in `CONCERNS.md` remain to be completed before taking real customer payments.
- Unused root `package.json` / `package-lock.json` currently hold `gsap` and `@gsap/react` instead of `frontend/package.json`.

## Constraints

- **Pricing**: Keep current INR/USD prices (`₹49/₹99/₹199/₹499/₹799` and `$0.99/$1.49/$2.99/$7.99/$11.99`) unchanged in seed code — adjusted post-launch via `/admin`
- **Deployment**: Must continue building cleanly via root multi-stage `Dockerfile` on Render and `start-windows.bat` on Windows
- **Watermarks**: Never add Cliper watermarks to exported clips; `"Made with Cliper"` stays website-only
- **Legal/Safety**: Preserve ownership confirmation checkbox, Terms/DMCA notice, and 24-hour no-download refund policy

## Key Decisions

| Decision | Rationale | Outcome |
|----------|-----------|---------|
| Paid-only model (no free tier) | Protects media encoding/bandwidth costs; ₹49 1-Day pass acts as low-risk entry | — Pending |
| Single-service Render container | Serves compiled React SPA + FastAPI + `FFmpeg` on one origin without CORS complexity | ✓ Good |
| Keep plan pricing unchanged in code | User will adjust pricing via `/admin` after verifying live traffic | — Pending |

## Evolution

This document evolves at phase transitions and milestone boundaries.

**After each phase transition** (via `/gsd-transition`):
1. Requirements invalidated? → Move to Out of Scope with reason
2. Requirements validated? → Move to Validated with phase reference
3. New requirements emerged? → Add to Active
4. Decisions to log? → Add to Key Decisions
5. "What This Is" still accurate? → Update if drifted

**After each milestone** (via `/gsd-complete-milestone`):
1. Full review of all sections
2. Core Value check — still the right priority?
3. Audit Out of Scope — reasons still valid?
4. Update Context with current state

---
*Last updated: 2026-12-16 after initialization*
