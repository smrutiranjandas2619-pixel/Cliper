---
last_mapped_commit: 74fe92bb813608836111493f80b25bd51ecfe296
last_mapped_at: 2026-12-16
---
# External Integrations

**Analysis Date:** 2026-12-16

## APIs & External Services

**Media Extraction & Playback:**
- YouTube (video metadata, stream download, subtitles, and embedded preview) - Extracts video info, formats, audio tracks, and subtitles; downloads media segments; embeds privacy-enhanced player in UI
  - SDK/Client: `yt-dlp` (`YoutubeDL` in `backend/app/youtube.py` and `backend/app/processor.py`); frontend `<iframe>` embed (`https://www.youtube-nocookie.com/embed/{video_id}?enablejsapi=1&rel=0&modestbranding=1`) controlled via `window.postMessage` (`seekTo`, `playVideo`) in `frontend/src/components/VideoPreview.tsx`; fallback thumbnail URL `https://i.ytimg.com/vi/{video_id}/hqdefault.jpg` in `backend/app/youtube.py`
  - Auth: None (public anonymous extraction; age-restricted/private/members-only videos return HTTP `403` via `map_ytdlp_error` in `backend/app/youtube.py`)

**Payment Gateways:**
- Razorpay - Creates INR/USD payment orders (`POST https://api.razorpay.com/v1/orders`) and activates/extends subscriptions via webhook (`backend/app/billing.py`)
  - SDK/Client: `httpx.AsyncClient` REST calls (`backend/app/billing.py`); no official Razorpay SDK installed
  - Auth: HTTP Basic Auth using `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET`; webhook signature verified with `RAZORPAY_WEBHOOK_SECRET`
- Stripe - Creates Stripe Checkout Sessions (`POST https://api.stripe.com/v1/checkout/sessions`) and redirects users to `checkout_url` when `mode === "live"` (`backend/app/billing.py`, `frontend/src/components/PaywallModal.tsx`)
  - SDK/Client: `httpx.AsyncClient` REST calls (`backend/app/billing.py`); no official Stripe SDK installed
  - Auth: `Authorization: Bearer` using `STRIPE_SECRET_KEY`; webhook signature verified with `STRIPE_WEBHOOK_SECRET`
- Sandbox Fallback - When live payment keys/webhook secrets are not configured, `POST /billing/checkout` returns `mode: "sandbox"` and `frontend/src/components/PaywallModal.tsx` calls `POST /api/billing/webhook/simulate` (`backend/app/billing.py`)

**Typography CDN:**
- Google Fonts - Loads `Inter` and `JetBrains Mono` stylesheets in `frontend/index.html` (`https://fonts.googleapis.com`, `https://fonts.gstatic.com`)

## Data Storage

**Databases:**
- SQLite (`sqlite3` Python standard library)
  - Connection: `DB_PATH` environment variable (`settings.db_path` in `backend/app/config.py`, defaulting to `backend/cliper.db`; configured as `/tmp/cliper.db` in `render.yaml`)
  - Client: Direct parameterized SQL via `sqlite3.connect(..., check_same_thread=False)` context manager `get_conn()` in `backend/app/db.py` (no ORM). Tables: `users`, `plans`, `subscriptions`, `payment_orders`, `app_settings`, `daily_usage`, `clip_history`

**File Storage:**
- Local filesystem only
  - Clip output directory: `TEMP_DIR` environment variable (`settings.temp_dir` in `backend/app/config.py`, defaulting to `backend/tmp_clips`; configured as `/tmp/tmp_clips` in `render.yaml`)
  - Lifecycle: Stores downloaded source streams, rendered clips, subtitles, and `.zip` bundles per `job_id`, purged after `FILE_TTL_MINUTES` (default `60`) by `run_cleanup_loop()` in `backend/app/cleanup.py`
  - Client browser storage: `localStorage` keys `cliper_access_token` (`frontend/src/lib/api.ts`), `cliper_currency` (`frontend/src/context/AuthContext.tsx`), and `cliper_pending_draft` (`frontend/src/pages/HomePage.tsx`)

**Caching & Job Queue:**
- Redis (optional)
  - Connection: `REDIS_URL` environment variable (`backend/app/config.py`)
  - Client: `redis.asyncio` (`aioredis.from_url` in `backend/app/queue_manager.py`) storing serialized `JobStatusResponse` JSON at `cliper:job:{job_id}` with TTL `max(300, file_ttl_minutes * 60 + 300)`
  - Fallback: Automatically falls back to in-memory `dict` + `asyncio.Queue` if `REDIS_URL` is unset or connection fails on startup (`backend/app/queue_manager.py`)

## Authentication & Identity

**Auth Provider:**
- Custom Email/Password + HS256 JWT + Google OAuth Token Verification (`backend/app/auth.py`)
  - Implementation:
    - Tokens: Custom HMAC-SHA256 JWT (`create_access_token`, `decode_access_token` in `backend/app/auth.py`) signed with `JWT_SECRET` (default TTL `336` hours), accepted via `Authorization: Bearer <token>`, `?token=<token>` query parameter (for media preview/download `<video>`/link URLs in `frontend/src/lib/api.ts`), and `HttpOnly` cookie `cliper_token` (`SameSite=Lax`)
    - Password hashing: PBKDF2-HMAC-SHA256 with 120,000 iterations and 16-byte random salt (`hash_password`, `verify_password` in `backend/app/db.py`)
    - Google Sign-In (`POST /auth/google` in `backend/app/auth.py`): Verifies `id_token` via `GET https://oauth2.googleapis.com/tokeninfo` using `httpx.AsyncClient` and checks `aud == GOOGLE_CLIENT_ID` when `GOOGLE_CLIENT_ID` is set; falls back to accepting `{email, name}` directly for local development when `GOOGLE_CLIENT_ID` is unset (`frontend/src/components/PaywallModal.tsx` currently collects and submits Google email/name directly)
    - Authorization: `subscription_guard_middleware` (`backend/app/main.py`) and `require_active_subscription` (`backend/app/auth.py`) block `/clip`, `/status`, and `/download` (plus `/api/*` aliases) with HTTP `402 Payment Required` unless the user has an active unexpired subscription; `require_admin` (`backend/app/auth.py`) gates `/admin/*` endpoints

## Monitoring & Observability

**Error Tracking:**
- None (no external error tracking SDKs integrated)

**Logs:**
- Python standard library `logging` (`logging.basicConfig` to stdout in `backend/app/main.py`) with named loggers `cliper.processor`, `cliper.queue`, and `cliper.cleanup`
- Health check endpoint: `GET /health` and `GET /api/health` returning `{status, ttl_minutes, redis_connected}` (`backend/app/main.py`)

## CI/CD & Deployment

**Hosting:**
- Render Web Service (`render.yaml`) using Docker (`Dockerfile`) to serve both the compiled React frontend (`frontend/dist`) and FastAPI backend from a single origin on port `8000` (`$PORT`)

**CI Pipeline:**
- None (no GitHub Actions, GitLab CI, or other CI configuration files present)

## Environment Configuration

**Required / Supported env vars (`backend/app/config.py`, `render.yaml`, `frontend/src/lib/api.ts`):**
- Core & Storage: `DB_PATH`, `TEMP_DIR`, `FILE_TTL_MINUTES`, `CLEANUP_INTERVAL_SECONDS`, `CORS_ORIGINS`, `PORT`
- Auth & Admin: `JWT_SECRET`, `JWT_EXP_HOURS`, `DEFAULT_ADMIN_EMAIL`, `DEFAULT_ADMIN_PASSWORD`, `GOOGLE_CLIENT_ID`
- Queue: `REDIS_URL`
- Payment Gateways: `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`
- Fair-Use Limits: `DEFAULT_DAILY_CLIP_LIMIT`, `DEFAULT_MAX_CLIP_DURATION_SECONDS`, `MAX_CLIPS_PER_BATCH`
- Frontend Build-Time: `VITE_API_BASE_URL` (optional; defaults to `"/api"`)

**Secrets location:**
- Local development: `.env` file loaded by `pydantic-settings` (`backend/app/config.py`); `.env.example` template exists at repository root and `.env` is excluded via `.gitignore` and `.dockerignore`
- Production: Render service environment variables configured via `render.yaml` (`JWT_SECRET` uses `generateValue: true`; `DEFAULT_ADMIN_PASSWORD` uses `sync: false`)

## Webhooks & Callbacks

**Incoming:**
- `POST /billing/webhook/razorpay` and `POST /api/billing/webhook/razorpay` (`backend/app/billing.py`) - Verifies `x-razorpay-signature` header via HMAC-SHA256 using `RAZORPAY_WEBHOOK_SECRET` (when configured), marks `payment_orders` row as `paid`, and calls `activate_or_extend_subscription()`
- `POST /billing/webhook/stripe` and `POST /api/billing/webhook/stripe` (`backend/app/billing.py`) - Parses `stripe-signature` header (`t=` and `v1=`), verifies HMAC-SHA256 signature of `{timestamp}.{raw_body}` using `STRIPE_WEBHOOK_SECRET` (when configured), marks `payment_orders` row as `paid`, and calls `activate_or_extend_subscription()`
- `POST /billing/webhook/simulate` and `POST /api/billing/webhook/simulate` (`backend/app/billing.py`) - Authenticated sandbox payment completion endpoint; disabled (`403 Forbidden`) whenever `RAZORPAY_WEBHOOK_SECRET` or `STRIPE_WEBHOOK_SECRET` is set

**Outgoing:**
- Stripe Checkout Session redirect URLs (`success_url`: `{first_cors_origin}/?checkout=success&order_id={order_id}`, `cancel_url`: `{first_cors_origin}/?checkout=cancelled`) sent in Stripe API payload (`backend/app/billing.py`)

---

*Integration audit: 2026-12-16*
