---
last_mapped_commit: 74fe92bb813608836111493f80b25bd51ecfe296
last_mapped_at: 2026-12-16
---
# Codebase Concerns

**Analysis Date:** 2026-12-16

## Tech Debt

**Custom Hand-Rolled JWT & Password Auth:**
- Issue: Authentication implements raw HS256 JWT encoding/decoding with `base64`/`hmac`/`json` instead of a standard library (`PyJWT`), skips `alg` header validation, lacks token revocation/rotation, and catches all decode exceptions silently.
- Files: `backend/app/auth.py`
- Impact: Increases risk of subtle token-parsing bugs, prevents session invalidation on password/admin changes, and couples auth maintenance to custom crypto glue.
- Fix approach: Replace `_b64url_encode`, `create_access_token`, and `decode_access_token` in `backend/app/auth.py` with `PyJWT` (validating `algorithms=["HS256"]`, `iat`, and `exp`) and add a token version or session table check.

**Synchronous SQLite Connections in Async Handlers:**
- Issue: Every query opens a new `sqlite3.connect(str(settings.db_path), check_same_thread=False)` inside `async def` FastAPI routes without WAL mode or `busy_timeout`.
- Files: `backend/app/db.py`, `backend/app/main.py`, `backend/app/auth.py`, `backend/app/billing.py`, `backend/app/admin.py`
- Impact: Blocks the asyncio event loop on disk I/O and risks `sqlite3.OperationalError: database is locked` under concurrent requests or background job updates (`backend/app/processor.py`).
- Fix approach: Enable `PRAGMA journal_mode=WAL` and `PRAGMA busy_timeout=5000` in `backend/app/db.py`, or migrate to `aiosqlite` / PostgreSQL with connection pooling.

**Duplicate Auth & Subscription Checks:**
- Issue: `subscription_guard_middleware` in `backend/app/main.py` and `Depends(require_active_subscription)` from `backend/app/auth.py` both query `get_optional_user` and `get_subscription_summary` for `/clip`, `/status`, and `/download` routes.
- Files: `backend/app/main.py`, `backend/app/auth.py`
- Impact: Executes two redundant SQLite reads per protected API request and duplicates error-detail formatting logic.
- Fix approach: Rely on the FastAPI dependency (`require_active_subscription`) or attach the resolved user/subscription to `request.state` in the middleware and consume it in the dependency.

**Unused Root `package.json` & Leftover Media Artifact:**
- Issue: Root `package.json` and `package-lock.json` declare `gsap` and `@gsap/react` with an installed root `node_modules/`, which neither `frontend/package.json` nor `Dockerfile` uses. Additionally, a leftover `.mkv` artifact sits in `backend/tmp_clips/5c669214bb444ae8/seg_0/source.mkv`.
- Files: `package.json`, `package-lock.json`, `frontend/package.json`, `Dockerfile`
- Impact: Confuses dependency management and wastes workspace space.
- Fix approach: Remove unused root `package.json`, `package-lock.json`, and root `node_modules/`, and clean stale local files in `backend/tmp_clips/`.

**Misleading UI Claims vs Backend Capabilities:**
- Issue: UI copy advertises "Priority GPU Queue" and "Parallel GPU Encode Mode", while `render.yaml` and `Dockerfile` run a single sequential CPU worker (`libx264 ultrafast`) with no GPU hardware.
- Files: `frontend/src/components/OptionsPanel.tsx`, `frontend/src/components/PricingSection.tsx`, `frontend/src/pages/HomePage.tsx`, `backend/app/queue_manager.py`, `backend/app/processor.py`
- Impact: Sets inaccurate performance expectations for paying customers.
- Fix approach: Align UI copy with actual encoding behavior or configure GPU-backed workers where available.

**Unused `format_id` on Parsed Audio Tracks:**
- Issue: `youtube.py` extracts each audio track's `format_id`, but `_build_format_selector` in `backend/app/processor.py` ignores it and builds `bestaudio[language^={lang}]/bestaudio`.
- Files: `backend/app/youtube.py`, `backend/app/processor.py`
- Impact: Can select an unexpected audio stream or fail to match region-suffixed language codes.
- Fix approach: Pass or validate the resolved audio `format_id` or normalize language prefix matching consistently across `youtube.py` and `processor.py`.

## Known Bugs

**Razorpay Live Checkout Unimplemented & Stripe Redirect Return Unhandled:**
- Symptoms: In live mode (`mode === "live"`), clicking pay in `PaywallModal` with Razorpay selected skips Razorpay SDK checkout (because `checkout_url` is `None`) and falls through to `simulatePaymentWebhook`, which fails with HTTP 403 when webhook secrets are active. For Stripe, `window.location.href = order.checkout_url` navigates away, and returning to `/?checkout=success&order_id=...` never refreshes the subscription or resumes the saved clip draft.
- Files: `frontend/src/components/PaywallModal.tsx`, `frontend/src/pages/HomePage.tsx`, `backend/app/billing.py`
- Trigger: Selecting Razorpay or Stripe in live production mode when `RAZORPAY_KEY_ID` / `STRIPE_SECRET_KEY` and webhook secrets are configured.
- Workaround: Only sandbox mode (`simulatePaymentWebhook` without webhook secrets) works end-to-end.

**Contact / DMCA Form Does Not Submit to Backend:**
- Symptoms: Submitting the Contact / DMCA form displays "Request Recorded" immediately, but no network request is sent and no data is stored or emailed. The page also displays a placeholder email (`dmca@cliper.example`).
- Files: `frontend/src/pages/ContactPage.tsx`
- Trigger: Submitting any form on `/contact`.
- Workaround: None; there is no backend `/contact` or `/dmca` endpoint.

**Shared Clip Links Fail for Recipients:**
- Symptoms: `ResultCard` generates a share URL (`/share/{job_id}`), but `ShareClipPage` calls `GET /api/status/{job_id}`, which rejects non-owners with `403 Forbidden` and unsubscribed visitors with `402 Payment Required`.
- Files: `frontend/src/components/ResultCard.tsx`, `frontend/src/pages/ShareClipPage.tsx`, `backend/app/main.py`
- Trigger: Opening `/share/{job_id}` as any user other than the clip creator (or an admin).
- Workaround: Only the original creator (while their subscription is active) or an admin can view `/share/{job_id}`.

**Disjoint 3–4 Clip Batch Downloads Entire Intermediate Span & Subtitles Only Attach to Clip 0:**
- Symptoms: When 3 or 4 segments are requested (`use_range = total_segments <= 4`), `_download_media_sync` downloads one contiguous range from `min(start_seconds)` to `max(end_seconds)`. Widely spaced segments (e.g., 0:05 and 1:20:00) download the entire 80-minute span. Additionally, subtitles in the batch path (`total_segments > 2`) are only linked on segment index `0` and are not time-sliced to each clip's timestamps.
- Files: `backend/app/processor.py`
- Trigger: Submitting 3–4 clips spread far apart, or enabling subtitles on any batch of >2 clips.
- Workaround: Submit 1–2 clips per job for separate targeted downloads and per-clip subtitle links.

**Daily Fair-Use Quota Race Condition & No Refund on Job Failure:**
- Symptoms: `increment_daily_usage` performs a non-atomic read-then-write in SQLite and increments quota immediately upon queueing in `create_clip_job`. Failed jobs still count permanently against the user's `daily_clip_limit`, and concurrent `/clip` calls can undercount usage.
- Files: `backend/app/db.py`, `backend/app/main.py`
- Trigger: Sending concurrent `POST /api/clip` requests or experiencing a `yt-dlp`/FFmpeg job failure.
- Workaround: None.

**Polling Effect Recreates Interval Every 1.2s:**
- Symptoms: In `HomePage.tsx`, the polling `useEffect` includes `activeJob` in its dependency array, causing `window.clearInterval` and `window.setInterval` to tear down and recreate on every poll tick.
- Files: `frontend/src/pages/HomePage.tsx`
- Trigger: Any active clip job polling status.
- Workaround: Key the effect on `activeJob?.job_id` and `activeJob?.status` only.

## Security Considerations

**Account Takeover via Unverified Google Login Fallback:**
- Risk: `POST /api/auth/google` accepts `{"email": "..."}` without an `id_token` via `elif payload.email and "@" in payload.email:` (`backend/app/auth.py:240`) regardless of whether `GOOGLE_CLIENT_ID` is set. Anyone can supply `admin@cliper.app` or any subscriber's email and receive a valid JWT and session cookie without proving ownership.
- Files: `backend/app/auth.py`, `frontend/src/components/PaywallModal.tsx`, `frontend/src/context/AuthContext.tsx`
- Current mitigation: Frontend hides the email input behind a "Continue with Google" button, and backend checks `id_token` only if `payload.id_token` is provided.
- Recommendations: Require a verified Google `id_token` whenever `GOOGLE_CLIENT_ID` is configured (or outside explicit dev mode), integrate Google Identity Services on the frontend, and never allow the dev fallback to log into existing password/admin accounts.

**Unauthenticated Payment Webhooks & Missing Event/Amount Validation:**
- Risk: In `razorpay_webhook` and `stripe_webhook`, HMAC signature verification is skipped whenever `razorpay_webhook_secret` or `stripe_webhook_secret` is empty (`render.yaml` initializes both to `""`). Moreover, neither handler checks the webhook event type (`payment.captured` / `checkout.session.completed`) or verifies paid amount/currency, and `stripe_webhook` skips timestamp replay checks and overwrites duplicate `v1` keys in `dict(...)`.
- Files: `backend/app/billing.py`, `render.yaml`
- Current mitigation: `/billing/webhook/simulate` blocks when webhook secrets are set, but `/billing/webhook/razorpay` and `/billing/webhook/stripe` remain open without secrets.
- Recommendations: Reject webhook requests with HTTP 503/401 when the corresponding webhook secret is unset; verify event type, payment status, and order amount; validate Stripe timestamp tolerance (`<= 300s`) and check all `v1` signatures.

**Hardcoded Dev Secrets, Default Admin Password, and Broken `CORS_ORIGINS="*"` Config:**
- Risk: `Settings` defaults `jwt_secret` to `"cliper-jwt-dev-secret-change-in-production"` and `default_admin_password` to `"admin1234"`. Meanwhile `render.yaml` sets `CORS_ORIGINS: "*"` while `backend/app/main.py` enables `allow_credentials=True` and `backend/app/billing.py` uses `settings.cors_origins.split(',')[0]` as the base URL for Stripe's `success_url` and `cancel_url` (producing `*/?checkout=success...`).
- Files: `backend/app/config.py`, `backend/app/main.py`, `backend/app/billing.py`, `render.yaml`
- Current mitigation: `render.yaml` sets `generateValue: true` for `JWT_SECRET` and `sync: false` for `DEFAULT_ADMIN_PASSWORD`.
- Recommendations: Refuse startup in production if `jwt_secret` or `default_admin_password` equals defaults; separate `FRONTEND_BASE_URL` from `CORS_ORIGINS`; never combine `CORS_ORIGINS="*"` with `allow_credentials=True`.

**Long-Lived JWTs in URL Query Params, `localStorage`, and Insecure Cookies:**
- Risk: `resolveMediaUrl` appends `?token=<14-day JWT>` to media `<video>`/`<audio>`/`<a>` URLs (`extract_token_from_request` reads `?token=`), leaking bearer credentials into browser history, `Referer` headers, and server access logs. Tokens are also stored in `localStorage` (XSS-accessible), and `_set_auth_cookie` omits `secure=True`.
- Files: `frontend/src/lib/api.ts`, `backend/app/auth.py`
- Current mitigation: Backend also sets an `HttpOnly`, `SameSite=Lax` cookie.
- Recommendations: Rely on `HttpOnly; Secure; SameSite=Lax` cookies or short-lived signed download URLs instead of placing full session JWTs in query parameters or `localStorage`.

**Missing Ownership Fallback When `clip_history` Row Is Absent:**
- Risk: `/status/{job_id}`, `/download/{job_id}`, `/download/{job_id}/subtitle`, and `/download/{job_id}/zip` enforce ownership via `if owner and owner != user["id"] ...`. If `get_clip_owner(job_id)` returns `None`, access is granted to any active subscriber who guesses/knows `job_id`.
- Files: `backend/app/main.py`, `backend/app/db.py`
- Current mitigation: `job_id` is a 16-hex-character random UUID prefix and `clip_history` is populated on creation.
- Recommendations: Deny access with 403/404 whenever `owner is None` (unless `user.get("is_admin")`).

**Unbounded FFmpeg `drawtext` Filter Injection / Escaping Gaps:**
- Risk: `_escape_drawtext` escapes `'`, `\`, `:`, `%`, and `,`, but does not escape `[`, `]`, `;`, or `=`. User-supplied `overlay_text` containing filtergraph control characters can corrupt the `-vf` filtergraph and fail jobs (or alter filter chaining).
- Files: `backend/app/processor.py`
- Current mitigation: `overlay_text` is length-capped at 120 chars (`backend/app/models.py`).
- Recommendations: Write overlay text to a temporary UTF-8 file inside `job_dir` and pass `textfile=...` to FFmpeg `drawtext` instead of inline `text='...'`.

**Missing Rate Limiting on Auth & `/info` Endpoints:**
- Risk: `/api/auth/login`, `/api/auth/signup`, `/api/auth/google`, and `/api/info` (which spawns `yt-dlp`) have no rate limiting, allowing credential stuffing and resource/IP exhaustion.
- Files: `backend/app/auth.py`, `backend/app/main.py`
- Current mitigation: None.
- Recommendations: Add per-IP/per-email rate limiting (e.g., `slowapi` or Redis sliding window).

## Performance Bottlenecks

**Single Global Sequential Job Worker:**
- Problem: `JobQueueManager` runs a single `_worker_loop` task (`cliper-job-worker`), so all users share a 1-job-at-a-time FIFO queue.
- Files: `backend/app/queue_manager.py`
- Cause: Only one `asyncio.create_task(self._worker_loop())` is started in `JobQueueManager.start()`.
- Improvement path: Run configurable worker concurrency (e.g., 2–4 workers backed by Redis/RQ/Celery/ARQ) with separate queues or concurrency caps for heavy re-encode vs stream-copy jobs.

**Triple `yt-dlp` Extraction & Unbounded FFmpeg Subprocesses:**
- Problem: Metadata is fetched via `yt-dlp` on `/info`, fetched again synchronously in `POST /clip` (`main.py:168`), and extracted a third time during `_download_media_sync`. FFmpeg trim calls (`subprocess.run` in `backend/app/processor.py:390`) have no timeout.
- Files: `backend/app/main.py`, `backend/app/youtube.py`, `backend/app/processor.py`
- Cause: No short-TTL metadata cache between `/info` and `/clip`, and no `timeout` parameter on FFmpeg `subprocess.run`.
- Improvement path: Cache `VideoInfoResponse` by `video_id` (e.g., 5–10 minutes in Redis/memory) and enforce explicit FFmpeg timeouts + CPU/thread limits (`-threads`).

**Blocking PBKDF2 Hashing & Duplicate Disk Usage for ZIP Bundles:**
- Problem: 120,000-iteration PBKDF2 runs synchronously on the FastAPI event loop during signup/login (`db.py:21-32`), and `_create_zip_bundle_sync` (`processor.py:409-413`) writes an uncompressed `ZIP_STORED` duplicate of all clips to disk.
- Files: `backend/app/db.py`, `backend/app/auth.py`, `backend/app/processor.py`
- Cause: Synchronous hashing in `async` endpoints and eager ZIP file creation.
- Improvement path: Offload password hashing to `asyncio.to_thread` and stream ZIP downloads on demand (e.g., `zipstream`) to halve disk consumption.

## Fragile Areas

**Ephemeral Database & Temp Directory in Render Config:**
- Files: `render.yaml`, `backend/app/config.py`, `README.md`
- Why fragile: `render.yaml` sets `DB_PATH: /tmp/cliper.db` and `TEMP_DIR: /tmp/tmp_clips` on `plan: free`. Every deploy, crash, or 15-minute idle spin-down wipes all users, subscriptions, payment orders, and clip history.
- Safe modification: Provision a persistent disk (`/app/data`) or external Postgres database before accepting live payments.
- Test coverage: None for persistence across restarts.

**Hybrid In-Memory / Redis Queue Breaks on Restart or Multi-Worker:**
- Files: `backend/app/queue_manager.py`
- Why fragile: Even with `REDIS_URL` set, pending jobs live in an in-memory `asyncio.Queue` (`self._queue`), and `self._jobs` caches `JobStatusResponse` in process memory. Restarting drops queued jobs, and running >1 Uvicorn worker causes split-brain job statuses and lost jobs.
- Safe modification: Push/pop queued job IDs via Redis (`LPUSH`/`BRPOP` or Redis Streams) and do not treat process-local `self._jobs` as authoritative when Redis is enabled.
- Test coverage: Redis code paths in `queue_manager.py` have zero automated tests.

**Cleanup Loop Can Delete Active Long-Running Job Directories:**
- Files: `backend/app/cleanup.py`, `backend/app/processor.py`
- Why fragile: `cleanup_expired_files_once` deletes `settings.temp_dir / job_id` whenever the top-level directory `mtime` is older than `file_ttl_minutes` (60 min), without checking whether `job.status` is still `"fetching"`, `"trimming"`, or `"encoding"`. Writing outputs into `seg_0/` or `shared/` does not refresh `job_dir`'s `mtime`.
- Safe modification: Query `queue_manager.get_job(item.name)` and skip deletion if status is active, or check the newest file `mtime` inside the directory tree.
- Test coverage: `cleanup.py` has no unit tests.

**Unsynchronized Cross-Thread Mutation of `JobStatusResponse`:**
- Files: `backend/app/processor.py`, `backend/app/queue_manager.py`
- Why fragile: `_emit_dl_progress` schedules `_update()` via `asyncio.run_coroutine_threadsafe` which mutates `job.progress` and `job.message` in place while HTTP polling reads the same object reference.
- Safe modification: Guard job updates with per-job locks or serialize state mutations through `queue_manager`.
- Test coverage: Untested under real concurrent download progress.

**Font Path & `ffmpeg`/`ffprobe` Binary Assumptions:**
- Files: `backend/app/processor.py`, `Dockerfile`
- Why fragile: `_resolve_font_file()` checks 4 hardcoded Windows/Linux paths and returns `None` if missing; `_detect_fast_h264_encoder()` caches via `@lru_cache(maxsize=1)` at first call. Missing `ffmpeg`/`ffprobe` in `$PATH` causes runtime job failures rather than failing startup health checks.
- Safe modification: Validate `shutil.which("ffmpeg")` and `shutil.which("ffprobe")` at startup and bundle a known fallback font with the backend.
- Test coverage: `_run_ffmpeg_trim_sync` and `_probe_codecs_sync` are completely untested.

## Scaling Limits

**Single-Process Worker & Local Disk Storage:**
- Current capacity: 1 concurrent clip job in `_worker_loop`; up to 200 clips/batch (`max_clips_per_batch`); up to 4 parallel FFmpeg processes per batch (`MAX_PARALLEL_FFMPEG`).
- Limit: Small cloud containers (e.g., Render Free 512MB RAM / 0.5 vCPU) can OOM or exhaust `/tmp` disk space on a single 4K multi-clip batch + `ZIP_STORED` bundle, or block all other users during a large batch.
- Scaling path: Move job execution to a dedicated worker pool (Celery/ARQ + Redis), store generated clips in object storage (S3/R2) with signed URLs, and cap per-batch resolution/concurrency by host resources.

**Unproxied `yt-dlp` Requests from Cloud IPs:**
- Current capacity: Direct unauthenticated `yt-dlp` calls from the API/worker host.
- Limit: YouTube aggressively rate-limits and bot-challenges cloud datacenter IPs (`render.com`, AWS, GCP), causing `/api/info` and downloads to fail with 429/bot-check errors under moderate traffic.
- Scaling path: Support rotating residential/ISP proxies, `yt-dlp` cookie/PO-token configuration, and short-lived `/info` caching.

## Dependencies at Risk

**`yt-dlp` (`yt-dlp>=2025.1.0`):**
- Risk: YouTube frequently changes player signatures and streaming protocols, breaking older `yt-dlp` releases without notice.
- Impact: Both `/api/info` and all clip downloads fail with `502 Bad Gateway`.
- Migration plan: Automate periodic `yt-dlp` updates in CI/Docker builds and add monitoring alerts on `map_ytdlp_error` 502 spikes.

**Deprecated Starlette/FastAPI Test & Telemetry Dependencies:**
- Risk: Running `pytest` emits `StarletteDeprecationWarning` (`httpx` with `starlette.testclient` deprecated) and `opentelemetry._logs` deprecation warnings in the current virtual environment.
- Impact: Future FastAPI/Starlette minor upgrades may break `TestClient` or telemetry integrations.
- Migration plan: Pin compatible versions in `backend/requirements.txt` and keep `pytest`/FastAPI/Starlette aligned.

**Unused Root Node Dependencies (`package.json`):**
- Risk: Root `package.json` tracks `gsap@^3.15.1` and `@gsap/react@^2.1.2` separately from `frontend/package.json` (`react@^19.0.0`, `vite@^6.0.5`).
- Impact: Tooling confusion and stale lockfile maintenance.
- Migration plan: Delete root `package.json`, `package-lock.json`, and `node_modules/` if unused.

## Missing Critical Features

**Production Payment Completion Flows (Razorpay & Stripe):**
- Problem: Razorpay Checkout JS modal is not integrated on the frontend, and Stripe return URL handling (`?checkout=success&order_id=...`) is missing.
- Blocks: Accepting real paid subscriptions in production.

**Real Google OAuth Verification on Frontend:**
- Problem: Frontend "Continue with Google" only collects an unverified email string instead of an OAuth `id_token` from Google Identity Services.
- Blocks: Secure Google Sign-In in production.

**DMCA Takedown Submission & URL Blocklist:**
- Problem: Terms of Service and Contact page advertise DMCA URL blocking, but no backend endpoint, notification flow, or blocked-URL table exists.
- Blocks: Automated or admin-managed copyright takedown enforcement.

**Email Verification & Password Reset:**
- Problem: Email/password accounts (`backend/app/auth.py`) have no email ownership verification or password recovery flow.
- Blocks: Self-service account recovery and spam/fake-email prevention.

## Test Coverage Gaps

**Zero Frontend Test Coverage:**
- What's not tested: Timeline handle math, `parseHMS`/`formatHMS`, segment splitting, draft persistence, `PaywallModal` state transitions, `AuthContext`, `HistoryContext`, and `ApiError` handling.
- Files: `frontend/src/pages/HomePage.tsx`, `frontend/src/components/PaywallModal.tsx`, `frontend/src/components/TimelineSlider.tsx`, `frontend/src/lib/api.ts`, `frontend/src/lib/time.ts`
- Risk: UI regressions (such as broken checkout steps or timeline boundary bugs) go undetected during builds.
- Priority: High

**FFmpeg, `yt-dlp` Download, ZIP Bundling, and Cleanup Untested:**
- What's not tested: `_download_media_sync`, `_run_ffmpeg_trim_sync`, `_probe_codecs_sync`, batch processing (`total_segments > 2`), `_create_zip_bundle_sync`, and `cleanup_expired_files_once`.
- Files: `backend/app/processor.py`, `backend/app/cleanup.py`, `backend/tests/test_api.py`
- Risk: Bugs in FFmpeg command generation, subtitle paths, batch progress, or premature file deletion reach production unnoticed.
- Priority: High

**Payment Webhook Signature Verification & Error Paths Untested:**
- What's not tested: `razorpay_webhook`, `stripe_webhook`, `create_checkout_order` live branches, and `simulate_webhook` 403 enforcement when secrets are configured.
- Files: `backend/app/billing.py`, `backend/tests/test_api.py`
- Risk: Signature bypasses or malformed payload crashes in billing go undetected.
- Priority: High

**Authorization, Ownership, & Fair-Use Enforcement Tests Missing:**
- What's not tested: Cross-user 403 checks on `/status/{job_id}` and `/download/{job_id}`, 429 daily clip limit enforcement, max duration 400 validation, non-admin 403 on `/admin/plans/*` and `/admin/settings`, and `/download/{job_id}/zip` + `/download/{job_id}/subtitle`.
- Files: `backend/app/main.py`, `backend/app/admin.py`, `backend/tests/test_api.py`
- Risk: Authorization or quota regressions could expose user files or allow unbounded resource usage.
- Priority: Medium

---

*Concerns audit: 2026-12-16*
