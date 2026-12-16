---
last_mapped_commit: 74fe92bb813608836111493f80b25bd51ecfe296
last_mapped_at: 2026-12-16
---
<!-- refreshed: 2026-12-16 -->
# Architecture

**Analysis Date:** 2026-12-16

## System Overview

```text
┌───────────────────────────────────────────────────────────────────────────┐
│                         React SPA (`frontend/src/`)                       │
├──────────────────────┬──────────────────────────┬─────────────────────────┤
│   Pages & Router     │   React Context Store    │   Typed API Client      │
│ `frontend/src/App.tsx`│ `frontend/src/context/*`│ `frontend/src/lib/api.ts`│
└──────────┬───────────┴──────────────┬───────────┴────────────┬────────────┘
           │                          │                        │
           │         HTTP/JSON + Bearer/Cookie Auth            │
           ▼                          ▼                        ▼
┌───────────────────────────────────────────────────────────────────────────┐
│                 FastAPI Application (`backend/app/main.py`)               │
│  CORS + `subscription_guard_middleware` + Root & `/api` Dual-Prefix Router│
├────────────────┬───────────────────┬──────────────────┬───────────────────┤
│  Auth & Billing│   Admin Router    │  YouTube Inspect │  Clip Job Routes  │
│ `app/auth.py`  │ `app/admin.py`    │ `app/youtube.py` │ `app/main.py`     │
│ `app/billing.py`│                  │                  │                   │
└────────┬───────┴─────────┬─────────┴────────┬─────────┴─────────┬─────────┘
         │                 │                  │                   │
         ▼                 ▼                  ▼                   ▼
┌───────────────────────────────────────┐   ┌───────────────────────────────┐
│        SQLite Data Layer              │   │  Async Job Queue & Media Pipe │
│           `backend/app/db.py`         │   │  `app/queue_manager.py`       │
│  users, plans, subscriptions, orders, │   │  `app/processor.py` (yt-dlp + │
│  app_settings, daily_usage, history   │   │  FFmpeg + ffprobe + ZIP)      │
└───────────────────────────────────────┘   └──────────────┬────────────────┘
                                                           │
                                                           ▼
                                            ┌───────────────────────────────┐
                                            │  Redis (Optional) + Temp Disk │
                                            │  `backend/tmp_clips/{job_id}/`│
                                            │  + `app/cleanup.py` TTL Loop  │
                                            └───────────────────────────────┘
```

## Component Responsibilities

| Component | Responsibility | File |
|-----------|----------------|------|
| FastAPI Entry & Guard | Lifespan hooks, HTTP subscription paywall middleware, clip/download routes, SPA static fallback | `backend/app/main.py` |
| Configuration | Environment-backed settings (`Settings` via `pydantic-settings`), paths, defaults | `backend/app/config.py` |
| SQLite Persistence | Connection management, schema DDL, seed data, user/plan/subscription/usage/history CRUD | `backend/app/db.py` |
| Auth & Authorization | Custom HS256 JWT signing/verification, PBKDF2 password hashing, Google tokeninfo login, FastAPI auth dependencies | `backend/app/auth.py` |
| Billing & Webhooks | Plan enrichment, Razorpay/Stripe order creation, HMAC webhook signature checks, sandbox simulation | `backend/app/billing.py` |
| Admin API | Admin overview metrics, plan pricing/status mutations, fair-use limit updates | `backend/app/admin.py` |
| YouTube Metadata | URL validation/ID extraction, `yt-dlp` metadata probing, quality/audio/subtitle parsing | `backend/app/youtube.py` |
| Clip Processing | `yt-dlp` single/batch downloading, `ffprobe` codec detection, `ffmpeg` stream-copy or transcode + filters + ZIP bundling | `backend/app/processor.py` |
| Job Queue Manager | `asyncio.Queue` worker loop with optional Redis job state persistence and in-memory map | `backend/app/queue_manager.py` |
| TTL Cleanup Worker | Periodic background deletion of expired clip directories and job cache entries | `backend/app/cleanup.py` |
| Pydantic Contracts | Request/response schemas and segment validators | `backend/app/models.py` |
| Frontend Shell & Router | Provider composition, client-side routing (`react-router-dom`), global modals and drawers | `frontend/src/App.tsx` |
| Frontend API Client | `fetch` wrapper, Bearer token & cookie credentials, media URL token attachment, `ApiError` normalization | `frontend/src/lib/api.ts` |
| Auth & Paywall State | Session restoration, currency selection, pending clip callback queue across checkout | `frontend/src/context/AuthContext.tsx` |
| Clip History State | Server-synced clip history with `localStorage` fallback | `frontend/src/context/HistoryContext.tsx` |
| Studio Workspace UI | URL fetch, video preview, timeline scrubbing, batch segment splitting, export options, job polling | `frontend/src/pages/HomePage.tsx` |
| Paywall & Checkout Modal | 3-step modal (`plans` → `auth` → `checkout`) with sandbox/live gateway dispatch | `frontend/src/components/PaywallModal.tsx` |

## Pattern Overview

**Overall:** Monolithic Full-Stack SPA + REST API with Asynchronous Background Worker

**Key Characteristics:**
- **Single-Origin Deployment:** In production (`Dockerfile`) and Windows local startup (`start-windows.ps1`), FastAPI serves both `/api/*` endpoints and the compiled Vite SPA from `frontend/dist/`. During development (`frontend/vite.config.ts`), Vite proxies `/api/*` to `http://127.0.0.1:8000`.
- **Dual-Prefix API Mounting:** `backend/app/main.py` mounts `router` at both root (`/info`, `/clip`, `/auth/*`, `/billing/*`, `/admin/*`) and `/api` (`/api/info`, `/api/clip`, etc.).
- **Layered Subscription Enforcement:** Paid endpoints are gated twice—first at the HTTP middleware layer (`subscription_guard_middleware` in `backend/app/main.py`) and again via FastAPI dependencies (`require_active_subscription` in `backend/app/auth.py`), returning HTTP `402 Payment Required` when no active subscription exists.
- **Synchronous SQLite + Async Event Loop:** Database calls in `backend/app/db.py` use short-lived synchronous `sqlite3` connections (`with get_conn() as conn:`), while CPU/IO-heavy `yt-dlp` and `ffmpeg` invocations run off the event loop via `asyncio.to_thread`.

## Layers

**Presentation Layer (React SPA):**
- Purpose: Renders the clipping workspace, pricing/checkout modals, share pages, static informational pages, and admin dashboard.
- Location: `frontend/src/pages/`, `frontend/src/components/`, `frontend/src/context/`
- Contains: React 19 functional components, Tailwind CSS utility markup, React Context providers (`AuthContext`, `HistoryContext`, `ThemeContext`, `I18nContext`).
- Depends on: `frontend/src/lib/api.ts`, `frontend/src/lib/time.ts`, `frontend/src/types/clip.ts`
- Used by: End-user browsers via `frontend/index.html` and `frontend/src/main.tsx`.

**Client Integration & Type Layer:**
- Purpose: Centralizes HTTP requests, auth header injection, error parsing, and TypeScript domain contracts matching backend Pydantic models.
- Location: `frontend/src/lib/api.ts`, `frontend/src/types/clip.ts`
- Contains: Typed fetch functions, `ApiError`, `resolveMediaUrl()`, and interfaces (`VideoInfoResponse`, `JobStatusResponse`, `SubscriptionSummary`, etc.).
- Depends on: Browser `fetch` and `localStorage` (`cliper_access_token`).
- Used by: `frontend/src/context/*`, `frontend/src/pages/*`, `frontend/src/components/*`.

**API & Middleware Layer:**
- Purpose: Exposes REST endpoints, enforces CORS and paid-tier access control, validates inputs, and serves generated media files.
- Location: `backend/app/main.py`, `backend/app/auth.py`, `backend/app/billing.py`, `backend/app/admin.py`, `backend/app/models.py`
- Contains: FastAPI `app`, `APIRouter` instances, HTTP middleware, Pydantic schemas, and dependency guards (`get_current_user`, `require_active_subscription`, `require_admin`).
- Depends on: `backend/app/db.py`, `backend/app/queue_manager.py`, `backend/app/youtube.py`, `backend/app/config.py`.
- Used by: Frontend SPA and external payment webhooks (Razorpay/Stripe).

**Media Processing & Background Workers Layer:**
- Purpose: Extracts YouTube metadata, downloads streams/subtitles, trims/crops/overlays/encodes clips with FFmpeg, creates ZIP bundles, and cleans expired artifacts.
- Location: `backend/app/youtube.py`, `backend/app/processor.py`, `backend/app/queue_manager.py`, `backend/app/cleanup.py`
- Contains: `JobQueueManager`, `process_clip_job`, FFmpeg/ffprobe subprocess wrappers, `yt-dlp` wrappers, and `run_cleanup_loop`.
- Depends on: System binaries (`ffmpeg`, `ffprobe`), `yt-dlp`, `backend/app/db.py`, `backend/app/config.py`, optional Redis (`redis.asyncio`).
- Used by: `backend/app/main.py` (lifespan startup and route handlers).

**Data & Persistence Layer:**
- Purpose: Stores user accounts, plans, subscriptions, payment orders, fair-use app settings, daily clip counters, and clip job history; persists transient job files on disk.
- Location: `backend/app/db.py` (SQLite) and `settings.temp_dir` (default `backend/tmp_clips/`)
- Contains: Raw parameterized SQL queries via `sqlite3`, PBKDF2 password utilities, and filesystem clip artifacts.
- Depends on: `backend/app/config.py`.
- Used by: API routers and `backend/app/processor.py`.

## Data Flow

### Primary Request Path: Video Inspection & Clip Creation

1. **Public Preview (`POST /api/info`):** User pastes a YouTube URL in `frontend/src/pages/HomePage.tsx`. `fetchVideoInfo()` (`frontend/src/lib/api.ts:79`) calls `get_video_info` (`backend/app/main.py:124`), which delegates to `fetch_video_info()` (`backend/app/youtube.py:265`) to validate the host/ID and probe formats, audio tracks, and subtitles via `yt-dlp` without authentication.
2. **Draft & Paywall Check:** User scrubs start/end handles (`TimelineSlider.tsx`), configures segments (`ClipSegmentList.tsx`), and selects format/quality/aspect/overlay options (`OptionsPanel.tsx`). Clicking "Create Clip" saves a `localStorage` draft (`cliper_pending_draft` in `HomePage.tsx:330`). If `subscription?.has_active_plan` is false, `HomePage.tsx:353` registers a pending submit callback in `AuthContext` and opens `PaywallModal`.
3. **Job Submission (`POST /api/clip`):** `createClipJob()` sends the `ClipRequest` with Bearer JWT (`Authorization` header) and HTTP-only cookie (`cliper_token`). `subscription_guard_middleware` (`backend/app/main.py:85`) and `require_active_subscription` (`backend/app/auth.py:110`) verify active subscription status (returning `402` otherwise). `create_clip_job` (`backend/app/main.py:136`) validates rights confirmation, batch size (`max_clips_per_batch`), fair-use daily quota, segment bounds, and duration limits, then enqueues the job via `queue_manager.create_job()` (`backend/app/queue_manager.py:49`), increments `daily_usage`, and writes an initial row to `clip_history`.
4. **Async Processing (`process_clip_job`):** `JobQueueManager._worker_loop()` (`backend/app/queue_manager.py:94`) dequeues `(job_id, request)` and runs `process_clip_job()` (`backend/app/processor.py:416`):
   - **1–2 clips:** Downloads each time range (`±2s` padding with `download_range_func`) into `tmp_clips/{job_id}/seg_{idx}/` sequentially.
   - **>2 clips (Batch path):** Downloads the source once into `tmp_clips/{job_id}/shared/` (using range download for 3–4 clips, full video for >4 clips) and slices segments concurrently bounded by `asyncio.Semaphore(MAX_PARALLEL_FFMPEG)` (`backend/app/processor.py:505`).
   - **Stream-copy vs. Encode:** `_can_stream_copy()` (`backend/app/processor.py:298`) checks if codec/format/aspect/overlay allow zero-reencode `-c copy`; otherwise `_run_ffmpeg_trim_sync()` applies crop/drawtext filters and encodes via hardware (`h264_nvenc`, `h264_qsv`, `h264_amf`) or CPU (`libx264` / `libvpx-vp9` / `libmp3lame`).
   - **Bundle & Persist:** Multi-clip jobs produce `bundle_{title}_clips.zip`. Completion updates `queue_manager` (memory + Redis) and updates `clip_history.results_json` in SQLite (`backend/app/processor.py:662`).
5. **Polling & Download (`GET /api/status/{job_id}`, `GET /api/download/{job_id}`):** `HomePage.tsx:107` polls `fetchJobStatus()` every `1200ms` until `completed` or `failed`. `ResultCard.tsx` renders inline `<video>` previews and download links via `resolveMediaUrl()` (`frontend/src/lib/api.ts:64`), which appends `?token=<jwt>` so browser `<video>` and `<a download>` requests pass `subscription_guard_middleware`.

### Auth & Checkout Flow

1. **Signup/Login (`POST /api/auth/signup`, `/login`, `/google`):** `backend/app/auth.py` validates credentials (or verifies Google `id_token` via `oauth2.googleapis.com/tokeninfo` when `GOOGLE_CLIENT_ID` is set, falling back to email-based dev login when unset), signs an HS256 JWT, sets an `HttpOnly` `cliper_token` cookie, and returns `access_token` + `user` + `subscription`. Frontend stores `access_token` in `localStorage`.
2. **Checkout (`POST /api/billing/checkout`):** `backend/app/billing.py:66` inserts a `payment_orders` row (`status = 'created'`). If Razorpay/Stripe credentials are configured, it calls their REST APIs via `httpx` and returns `mode: "live"`; otherwise it returns `mode: "sandbox"`.
3. **Activation (`POST /api/billing/webhook/{razorpay,stripe,simulate}`):** Live webhooks verify HMAC-SHA256 signatures; sandbox mode uses `/billing/webhook/simulate` (blocked with `403` whenever live webhook secrets are configured). `_complete_order_from_webhook()` marks the order `paid` and calls `activate_or_extend_subscription()` (`backend/app/db.py:284`), extending from `expires_at` if a plan is already active. `PaywallModal` updates `AuthContext` and invokes `runPendingClipAfterPayment()`.

**State Management:**
- **Server State:** Persistent domain state lives in SQLite (`settings.db_path`). Transient job progress/status lives in `JobQueueManager._jobs` dict (plus optional Redis keys `cliper:job:{job_id}` with TTL). Generated files live on local disk under `settings.temp_dir/{job_id}/` until `cleanup.py` removes directories older than `file_ttl_minutes`.
- **Client State:** Global state is split across four React contexts in `frontend/src/context/` (`AuthContext`, `HistoryContext`, `ThemeContext`, `I18nContext`), backed by `localStorage` keys (`cliper_access_token`, `cliper_currency`, `cliper_history`, `cliper_theme`, `cliper_lang`, `cliper_pending_draft`).

## Key Abstractions

**`JobQueueManager` (`backend/app/queue_manager.py`):**
- Purpose: Decouples HTTP clip creation from long-running FFmpeg/`yt-dlp` execution and abstracts job state storage across in-memory dict and optional Redis.
- Examples: `backend/app/queue_manager.py`, instantiated as singleton `queue_manager`.
- Pattern: Singleton async producer/consumer queue (`asyncio.Queue`) with write-through caching (`_jobs` + Redis) and a single background worker loop (`_worker_loop`).

**FastAPI Auth & Paywall Dependencies (`backend/app/auth.py`):**
- Purpose: Uniformly resolves JWTs from `Authorization: Bearer`, `?token=`, or `cliper_token` cookie and enforces role/subscription gates.
- Examples: `get_optional_user`, `get_current_user`, `require_active_subscription`, `require_admin` in `backend/app/auth.py`.
- Pattern: FastAPI `Depends()` dependency chain layered on top of `subscription_guard_middleware`.

**`AuthContext` Pending-Action Continuation (`frontend/src/context/AuthContext.tsx`):**
- Purpose: Preserves user intent when an unauthenticated or unpaid visitor clicks "Create Clip", automatically resuming clip submission after sign-in and checkout.
- Examples: `registerPendingClipCallback` / `runPendingClipAfterPayment` in `frontend/src/context/AuthContext.tsx:163`, consumed by `frontend/src/pages/HomePage.tsx:354` and `frontend/src/components/PaywallModal.tsx:177`.
- Pattern: React Context callback registration combined with `localStorage` form draft persistence (`cliper_pending_draft`).

## Entry Points

**Backend ASGI Entry Point:**
- Location: `backend/app/main.py` (`app = FastAPI(...)`)
- Triggers: `uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000}` via `Dockerfile:26` or `start-windows.ps1:29`.
- Responsibilities: Runs `lifespan` (`init_db()`, `queue_manager.start()`, `run_cleanup_loop()`), attaches middleware, registers API routers at `/` and `/api`, and serves `frontend/dist/index.html` for client routes.

**Frontend Browser Entry Point:**
- Location: `frontend/src/main.tsx` (loaded by `frontend/index.html`)
- Triggers: Browser load of `/` or any SPA route.
- Responsibilities: Mounts React 19 `StrictMode` root rendering `App` (`frontend/src/App.tsx`).

**Windows Local Launcher:**
- Location: `start-windows.bat` / `start-windows.ps1`
- Triggers: Local developer execution (`.\start-windows.bat`).
- Responsibilities: Builds `frontend/dist` if missing (or with `-RebuildFrontend`), checks port availability, and launches `backend/.venv/Scripts/uvicorn.exe`.

**Test Entry Point:**
- Location: `backend/tests/test_api.py`
- Triggers: `pytest` inside `backend/`.
- Responsibilities: Exercises FastAPI endpoints via `TestClient(app)` against an isolated `tmp_path` SQLite DB and unit-tests YouTube/FFmpeg helpers.

## Architectural Constraints

- **Single-Worker Job Queue Execution:** `JobQueueManager` (`backend/app/queue_manager.py:37`) spawns a single `_worker_task` consuming an in-process `asyncio.Queue`. Although `JobQueueManager` stores serialized `JobStatusResponse` JSON in Redis when `REDIS_URL` is configured, the work queue itself is in-memory (`self._queue`), so running multiple Uvicorn worker processes would cause jobs to execute only in the process that received `POST /clip`, while other workers reading `self._jobs` / Redis would see status updates but could not share local `tmp_clips` files unless mounted on shared storage.
- **Global Mutable Singletons:** `settings` (`backend/app/config.py:38`), `queue_manager` (`backend/app/queue_manager.py:114`), and the `@lru_cache(maxsize=1)` hardware encoder probe `_detect_fast_h264_encoder` (`backend/app/processor.py:129`) are module-level singletons.
- **Synchronous SQLite on Async Handlers:** All functions in `backend/app/db.py` call `sqlite3.connect(..., check_same_thread=False)` synchronously inside `async def` FastAPI routes without a connection pool or async driver.
- **No Circular Imports Observed:** Dependency direction is acyclic (`config` → `models`/`db` → `auth`/`youtube` → `queue_manager`/`processor`/`billing`/`admin` → `main`), except `cleanup.py` imports `queue_manager` while `main.py` coordinates both.
- **Ephemeral Container Storage on Free Tier:** `render.yaml` configures `DB_PATH=/tmp/cliper.db` and `TEMP_DIR=/tmp/tmp_clips` on `plan: free`, meaning container restarts wipe accounts, subscriptions, and history unless upgraded with a persistent disk.

## Anti-Patterns

### In-Process `asyncio.Queue` Coupled with Multi-Process Expectations

**What happens:** `backend/app/queue_manager.py:15` advertises Redis support, yet `create_job` (`backend/app/queue_manager.py:69`) only pushes `(job_id, request)` onto an in-memory `asyncio.Queue`, never to a Redis list/stream.
**Why it's wrong:** Scaling beyond 1 Uvicorn worker (`--workers N`) or restarting mid-job drops queued work or strands jobs in `"queued"` state even when Redis is connected.
**Do this instead:** Keep Uvicorn at 1 worker process (current `Dockerfile:26` and `start-windows.ps1:29` behavior), or move job dispatch to Redis Streams/BRPOP when scaling horizontally.

### Token Leakage in Media Query Strings

**What happens:** `resolveMediaUrl()` (`frontend/src/lib/api.ts:64`) appends `?token=<jwt>` to preview/download/ZIP URLs, and `extract_token_from_request()` (`backend/app/auth.py:81`) accepts `token` from query parameters.
**Why it's wrong:** While `auth.py` already issues an `HttpOnly` `cliper_token` cookie (`backend/app/auth.py:175`), passing the JWT in query strings exposes bearer credentials in server access logs, browser history, and proxy logs.
**Do this instead:** Rely on the `HttpOnly` `cliper_token` cookie for same-origin `<video>`/`<a>` media requests (already sent automatically by browsers on same-origin requests) and avoid embedding JWTs in URLs where possible.

### Unauthenticated Google Dev Fallback

**What happens:** In `backend/app/auth.py:240`, when `GOOGLE_CLIENT_ID` is not set (or `id_token` is omitted), `POST /auth/google` accepts any raw `email` payload and issues a valid session JWT for that email without verification.
**Why it's wrong:** If deployed to production without `GOOGLE_CLIENT_ID` configured, anyone can authenticate as any existing user (including `admin@cliper.app`) simply by sending `{"email": "..."}` to `/api/auth/google`.
**Do this instead:** Gate the email-only fallback behind an explicit development flag (e.g., `settings.allow_dev_google_login`) so production deployments reject unverified Google logins when `GOOGLE_CLIENT_ID` is unset.

## Error Handling

**Strategy:** Backend raises `fastapi.HTTPException` with user-facing `detail` strings and semantic HTTP status codes (`400`, `401`, `402`, `403`, `404`, `409`, `429`, `451`, `502`); frontend `handleJson()` (`frontend/src/lib/api.ts:46`) converts non-OK responses into `ApiError(message, status)` so UI components can branch on `err.status === 402` to open `PaywallModal`.

**Patterns:**
- **YouTube Error Mapping:** `map_ytdlp_error()` (`backend/app/youtube.py:103`) translates raw `yt-dlp` error strings (private, age-restricted, members-only, removed, geo/copyright-blocked, live stream) into structured HTTP status codes.
- **Async Job Error Capture:** Unhandled exceptions inside `process_clip_job()` (`backend/app/processor.py:676`) and `JobQueueManager._worker_loop()` (`backend/app/queue_manager.py:101`) transition `job.status` to `"failed"`, set `job.progress = 100`, and persist `job.error` so polling clients display failure messages cleanly.
- **Silent Context Fallbacks:** `AuthContext.tsx` and `HistoryContext.tsx` catch network failures on background session/history refreshes and fall back gracefully to unauthenticated or `localStorage`-cached states.

## Cross-Cutting Concerns

**Logging:** Python standard library `logging` configured at root in `backend/app/main.py:37` (`INFO` level), with named loggers `cliper.processor`, `cliper.queue`, and `cliper.cleanup`.
**Validation:** Strict schema validation on the backend via Pydantic v2 models (`backend/app/models.py`, inline request models in `auth.py`, `billing.py`, `admin.py`), paired with TypeScript strict mode (`frontend/tsconfig.json`) and client-side time/segment checks (`frontend/src/lib/time.ts`).
**Authentication:** Custom HMAC-SHA256 JWT (`backend/app/auth.py`) delivered simultaneously via JSON `access_token` (`localStorage` + `Authorization: Bearer`) and `HttpOnly; SameSite=Lax` cookie (`cliper_token`).

---

*Architecture analysis: 2026-12-16*
