<!-- GSD:project-start source:PROJECT.md -->

## Project

**Cliper**

Cliper is a paid-only, watermark-free YouTube video clipping web application built with React + Tailwind CSS and FastAPI + `yt-dlp` + `FFmpeg`. Creators paste an authorized YouTube URL, preview metadata and timeline ranges, and export MP4, WebM, or MP3 clips (single or multi-clip auto-split batches) after purchasing a timed pass in INR or USD.

**Core Value:** Paying subscribers can reliably cut and download clean, watermark-free clips from authorized videos with real, verified checkout and zero security bypasses.

### Constraints

- **Pricing**: Keep current INR/USD prices (`₹49/₹99/₹199/₹499/₹799` and `$0.99/$1.49/$2.99/$7.99/$11.99`) unchanged in seed code — adjusted post-launch via `/admin`
- **Deployment**: Must continue building cleanly via root multi-stage `Dockerfile` on Render and `start-windows.bat` on Windows
- **Watermarks**: Never add Cliper watermarks to exported clips; `"Made with Cliper"` stays website-only
- **Legal/Safety**: Preserve ownership confirmation checkbox, Terms/DMCA notice, and 24-hour no-download refund policy

<!-- GSD:project-end -->

<!-- GSD:stack-start source:codebase/STACK.md -->

## Technology Stack

## Languages

- Python 3.11 (containerized target in `Dockerfile`; Python 3.10.0 in local `backend/.venv`) - Backend REST API, authentication, billing, SQLite persistence, job queue, and video processing pipeline (`backend/app/*.py`, `backend/tests/test_api.py`)
- TypeScript `^5.7.2` (strict mode, `ES2020` target in `frontend/tsconfig.json`) - Frontend single-page application (`frontend/src/**/*.ts`, `frontend/src/**/*.tsx`)
- HTML5 / CSS3 - SPA entry shell (`frontend/index.html`) and Tailwind utility stylesheet (`frontend/src/index.css`)
- PowerShell / Windows Batch - Local startup automation (`start-windows.ps1`, `start-windows.bat`)
- Docker / YAML - Multi-stage container build and Render deployment blueprint (`Dockerfile`, `render.yaml`)

## Runtime

- Backend ASGI Runtime: Python (`python:3.11-slim` in `Dockerfile`) running Uvicorn (`uvicorn app.main:app`) on port `8000` (or `$PORT`)
- Frontend Build Runtime: Node.js (`node:22-alpine` in `Dockerfile`; local system `v26.13.1`)
- System Media Runtime: FFmpeg & FFprobe (`ffmpeg` + `fonts-dejavu-core` installed via `apt-get` in `Dockerfile`; local FFmpeg `9.0.2` verified) - Probing codecs, trimming clips, cropping aspect ratios, rendering `drawtext` overlays, and encoding MP4/WebM/MP3 outputs (`backend/app/processor.py`)
- Python: `pip` (`backend/requirements.txt`)
- Frontend: `npm` (`npm 11.20.0` locally; `frontend/package.json`)
- Workspace Root: `npm` (`package.json`)

## Frameworks

- FastAPI `>=0.115.0` (`0.162.5` installed in `backend/.venv`) - Backend HTTP API, subscription guard middleware, dependency injection, and static SPA fallback serving (`backend/app/main.py`, `backend/app/auth.py`, `backend/app/billing.py`, `backend/app/admin.py`)
- React `^19.0.0` & React DOM `^19.0.0` (`frontend/package.json`) - Component UI and context state management (`frontend/src/main.tsx`, `frontend/src/App.tsx`, `frontend/src/context/*.tsx`)
- React Router DOM `^7.1.0` (`frontend/package.json`) - Client-side routing across Studio, Pricing, FAQ, How It Works, Refund Policy, Terms, Contact, Share, and Admin pages (`frontend/src/App.tsx`)
- Tailwind CSS `^3.4.17` (`frontend/tailwind.config.js`, `frontend/postcss.config.js`) - Utility-first styling with class-based dark mode (`darkMode: "class"`), custom `brand` palette, and `Inter` / `JetBrains Mono` font stacks
- Lucide React `^0.468.0` (`frontend/package.json`) - UI icon library across frontend components and pages
- pytest `>=8.3.0,<9.0.0` (`8.4.2` installed in `backend/.venv`) - Backend API and unit tests using FastAPI `TestClient`, `monkeypatch` isolated SQLite DBs, and `unittest.mock.patch` (`backend/tests/test_api.py`)
- Frontend testing framework: Not detected (only TypeScript type-checking via `tsc -b` in `frontend/package.json`)
- Vite `^6.0.5` & `@vitejs/plugin-react` `^4.3.4` (`frontend/vite.config.ts`, `frontend/package.json`) - Frontend dev server (port `5173` with `/api` proxy to `http://127.0.0.1:8000`) and production bundle build (`frontend/dist`)
- Uvicorn `[standard]>=0.32.0` (`0.54.0` installed in `backend/.venv`) - ASGI web server (`Dockerfile`, `start-windows.ps1`)
- PostCSS `^8.4.49` & Autoprefixer `^10.4.20` (`frontend/postcss.config.js`, `frontend/package.json`) - CSS processing pipeline

## Key Dependencies

- `yt-dlp>=2025.1.0` (`2026.10.21` installed in `backend/.venv`) - Fetches YouTube video metadata, quality buckets, audio tracks, and subtitles (`backend/app/youtube.py`), and downloads full or time-ranged media streams (`backend/app/processor.py`)
- `pydantic>=2.9.0` (`2.14.4` installed in `backend/.venv`) - Schema validation for video metadata, clip segments, job status, and API payloads (`backend/app/models.py`, `backend/app/auth.py`, `backend/app/billing.py`, `backend/app/admin.py`)
- `pydantic-settings>=2.6.0` (`2.15.0` installed in `backend/.venv`) - Environment variable and `.env` loading via `Settings(BaseSettings)` (`backend/app/config.py`)
- `httpx>=0.27.0` (`0.29.0` installed in `backend/.venv`) - Async HTTP client for Google `tokeninfo` verification (`backend/app/auth.py`), Razorpay Orders API, and Stripe Checkout Sessions API (`backend/app/billing.py`)
- `sqlite3` (Python standard library) - Embedded relational database for users, plans, subscriptions, payment orders, fair-use settings, daily usage, and clip history (`backend/app/db.py`)
- `redis>=5.2.0` (`8.1.0` installed in `backend/.venv`) - Optional async Redis client (`redis.asyncio`) for persistent job status storage (`backend/app/queue_manager.py`); automatically falls back to an in-memory `asyncio.Queue` and dict when `REDIS_URL` is unset or unreachable
- Python standard library cryptography & archiving (`hashlib`, `hmac`, `base64`, `secrets`, `zipfile`, `subprocess`) - Custom HS256 JWT tokens (`backend/app/auth.py`), PBKDF2-HMAC-SHA256 password hashing (`backend/app/db.py`), webhook HMAC verification (`backend/app/billing.py`), FFmpeg subprocess invocation, and multi-clip `.zip` bundling (`backend/app/processor.py`)
- `gsap` `^3.15.1` & `@gsap/react` `^2.1.2` (`package.json`) - Installed at workspace root only; not referenced in `frontend/src/` or `frontend/package.json`

## Configuration

- Backend loads environment variables and an optional `.env` file via `pydantic_settings.BaseSettings` (`backend/app/config.py`). An `.env.example` template exists at the repository root (`.env` is excluded via `.gitignore` and `.dockerignore`).
- Frontend reads `import.meta.env.VITE_API_BASE_URL` (defaults to `"/api"`) in `frontend/src/lib/api.ts`.
- Key runtime configs (`backend/app/config.py`, `render.yaml`):
- `Dockerfile` - Two-stage build (`node:22-alpine` compiles `frontend/dist`; `python:3.11-slim` installs `ffmpeg`, `fonts-dejavu-core`, Python dependencies, and copies both `backend/app` and `frontend/dist`)
- `render.yaml` - Render Web Service (`runtime: docker`, `plan: free`, `healthCheckPath: /api/health`)
- `frontend/vite.config.ts` - Vite bundler config and `/api` dev proxy
- `frontend/tsconfig.json` - Strict TypeScript compiler options (`noEmit: true`, `noUnusedLocals: true`, `noUnusedParameters: true`)
- `frontend/tailwind.config.js` & `frontend/postcss.config.js` - Tailwind and PostCSS build setup
- `start-windows.ps1` & `start-windows.bat` - Local Windows single-process runner that builds `frontend/dist` if missing (or with `-RebuildFrontend`) and starts Uvicorn on port `8000`

## Platform Requirements

- Python 3.10+ with virtual environment (`backend/.venv`) and dependencies from `backend/requirements.txt`
- Node.js + npm for building/developing the Vite React frontend (`frontend/`)
- `ffmpeg` and `ffprobe` binaries available on `PATH` for clip trimming, probing, and encoding (`backend/app/processor.py`)
- Optional Redis server if testing persistent job storage via `REDIS_URL` (`backend/app/queue_manager.py`)
- Docker container hosted on Render (`render.yaml`, `Dockerfile`) serving both the compiled React SPA and FastAPI API on a single origin (`EXPOSE 8000`)
- System packages `ffmpeg`, `fonts-dejavu-core`, and `ca-certificates` installed in container image (`Dockerfile`)
- Optional hardware H.264 acceleration probed at runtime (`h264_nvenc`, `h264_qsv`, `h264_amf`) with automatic fallback to CPU `libx264` (`-preset ultrafast`) (`backend/app/processor.py`)
- Persistent disk recommended (`plan: starter` + disk mount in `render.yaml`) for production SQLite persistence; Render free tier stores SQLite in `/tmp/cliper.db`, which resets on container restarts

<!-- GSD:stack-end -->

<!-- GSD:conventions-start source:CONVENTIONS.md -->

## Conventions

## Naming Patterns

- **Backend Python modules:** Use `snake_case.py` under `backend/app/` (e.g., `backend/app/queue_manager.py`, `backend/app/billing.py`, `backend/app/youtube.py`) and `test_<scope>.py` under `backend/tests/` (`backend/tests/test_api.py`).
- **Frontend React components & pages:** Use `PascalCase.tsx` for UI components in `frontend/src/components/` (`ClipSegmentList.tsx`, `PaywallModal.tsx`, `TimelineSlider.tsx`), pages in `frontend/src/pages/` (`HomePage.tsx`, `AdminPage.tsx`, `ShareClipPage.tsx`), and context providers in `frontend/src/context/` (`AuthContext.tsx`, `HistoryContext.tsx`, `I18nContext.tsx`, `ThemeContext.tsx`).
- **Frontend utilities & type modules:** Use `camelCase.ts` or lowercase single-word `.ts` under `frontend/src/lib/` (`api.ts`, `time.ts`) and `frontend/src/types/` (`clip.ts`).
- **Python:** Use `snake_case` for all functions, route handlers, and helpers (`extract_youtube_id`, `get_subscription_summary`, `create_clip_job`). Prefix module-private helpers with a single leading underscore (`_parse_qualities`, `_build_drawtext_filter`, `_resolve_job_file`, `_complete_order_from_webhook`, `_enrich_plan`).
- **TypeScript / React:** Use `camelCase` for utility functions (`formatHMS`, `parseHMS`, `fetchVideoInfo`, `resolveMediaUrl`), `use<Name>` for custom hooks (`useAuth`, `useHistory`, `useI18n`, `useTheme`), and `PascalCase` for React components (`HomePage`, `OptionsPanel`, `AuthProvider`). Prefix UI event handlers with `handle` (`handleFetchVideo`, `handleEmailLogin`, `handlePlanPicked`) or `on` for callback props (`onOpenHistory`, `onSelect`, `onSplitByDuration`).
- **Python:** Use `snake_case` for local variables and parameters (`job_id`, `video_title`, `daily_limit`), and `UPPER_SNAKE_CASE` for module-level constants (`DEFAULT_PLANS`, `MEDIA_TYPES`, `PAID_PROTECTED_PREFIXES`, `QUALITY_TO_HEIGHT`, `YOUTUBE_HOSTS`, `LANGUAGE_NAMES`).
- **TypeScript:** Use `camelCase` for local variables, state, and props (`urlInput`, `fetchingInfo`, `activeSegmentId`), and `UPPER_SNAKE_CASE` for module constants (`API_BASE`, `TOKEN_KEY`, `DRAFT_KEY`, `DURATION_PRESETS`, `ASPECT_OPTIONS`, `TRANSLATIONS`).
- **LocalStorage keys:** Prefix persisted browser keys with `cliper_` (`cliper_access_token`, `cliper_currency`, `cliper_history`, `cliper_theme`, `cliper_pending_draft`).
- **Database IDs & Redis keys:** Prefix generated IDs with entity tags (`usr_`, `sub_`, `ord_`, `gw_`, `rzp_`, `str_`, `sim_`) via `secrets.token_hex(...)`, and namespace Redis job keys with `cliper:job:{job_id}` in `backend/app/queue_manager.py`.
- **Python:** Use `PascalCase` for Pydantic `BaseModel` schemas (`ClipRequest`, `ClipSegment`, `JobStatusResponse`, `VideoInfoResponse`, `CheckoutRequest`, `UpdatePlanRequest`) and modern PEP 604 union syntax (`str | None`, `dict[str, Any]`, `list[str]`) rather than `Optional`/`Dict`/`List`.
- **TypeScript:** Use `PascalCase` for `interface` and `type` declarations in `frontend/src/types/clip.ts` and component prop interfaces (`<ComponentName>Props`, `<Name>ContextValue`). Mirror backend JSON field names in `snake_case` inside API response/payload interfaces (`job_id`, `video_title`, `has_active_plan`, `price_inr`), and map to `camelCase` only when converting to client-only structures like `ClipHistoryEntry` in `frontend/src/context/HistoryContext.tsx`.

## Code Style

- No dedicated formatter config (`.prettierrc*`, `pyproject.toml`, or `ruff.toml`) is configured in the repository; follow the observed source formatting.
- **Python (`backend/`):** 4-space indentation, double quotes for strings, trailing commas on multi-line argument lists/dicts/collections, and two blank lines between top-level functions and classes.
- **TypeScript / React (`frontend/`):** 2-space indentation, double quotes for strings, semicolons at statement ends, and trailing commas in multi-line objects/arrays/imports.
- No ESLint, Biome, Ruff, or Flake8 config exists.
- **TypeScript strictness:** Enforce compiler checks via `frontend/tsconfig.json` (`strict: true`, `noUnusedLocals: true`, `noUnusedParameters: true`, `noFallthroughCasesInSwitch: true`, `isolatedModules: true`). Run `npm run build` (`tsc -b && vite build`) in `frontend/` to validate types before shipping changes.
- **Tailwind CSS:** Use utility classes directly in JSX with `dark:` variants (`darkMode: "class"` in `frontend/tailwind.config.js`) and custom utilities defined in `frontend/src/index.css` (`.brand-gradient`, `.brand-gradient-text`, `.no-select`).

## Import Organization

- None configured. Use relative imports (`../lib/api`, `../types/clip`, `../context/AuthContext`) in `frontend/src/` and absolute `app.*` package imports (`from app.models import ClipRequest`) in `backend/app/`.
- Use `import type { ... }` in TypeScript for interfaces and union types (`frontend/src/lib/api.ts`, `frontend/src/context/AuthContext.tsx`, `frontend/src/pages/HomePage.tsx`).

## Error Handling

- **Backend API boundary:** Raise FastAPI `HTTPException` with explicit `status` constants (`status.HTTP_400_BAD_REQUEST`, `status.HTTP_401_UNAUTHORIZED`, `status.HTTP_402_PAYMENT_REQUIRED`, `status.HTTP_403_FORBIDDEN`, `status.HTTP_404_NOT_FOUND`, `status.HTTP_409_CONFLICT`, `status.HTTP_429_TOO_MANY_REQUESTS`, `status.HTTP_502_BAD_GATEWAY`) and user-facing `detail` strings (`backend/app/main.py`, `backend/app/auth.py`, `backend/app/youtube.py`).
- **Exception mapping:** Translate third-party library failures (`yt_dlp.utils.DownloadError`) into domain `HTTPException` responses using `map_ytdlp_error(exc)` in `backend/app/youtube.py`.
- **Background jobs & loops:** Catch `Exception as exc` at the top level of background tasks (`process_clip_job` in `backend/app/processor.py` and `_worker_loop` in `backend/app/queue_manager.py`), log with `logger.exception(...)`, transition the job state to `"failed"` with `progress = 100` and `job.error = str(exc)`, and persist via `await queue_manager.save_job(job)`.
- **Frontend API client:** Wrap `fetch` responses through `handleJson<T>(res)` in `frontend/src/lib/api.ts`, throwing a typed `ApiError(message, res.status)` extracted from FastAPI's `body.detail` (string or Pydantic validation array):
- **Frontend UI components:** Catch errors in async handlers, inspect `err instanceof ApiError && err.status === 402` to trigger `openPaywall()` (`frontend/src/pages/HomePage.tsx`), and fall back to `err instanceof Error ? err.message : "..."` for inline error banners. Use silent `catch {}` blocks only for non-critical `localStorage`/fallback operations (`AuthContext.tsx`, `HistoryContext.tsx`).

## Logging

- **Backend:** Python standard library `logging`, configured once in `backend/app/main.py` (`logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(name)s: %(message)s")`).
- **Frontend:** None; no `console.log`/`console.error` calls are left in `frontend/src/`.
- Instantiate module loggers under the `cliper.*` hierarchy (`logger = logging.getLogger("cliper.processor")`, `"cliper.queue"`, `"cliper.cleanup"`).
- Use `%`-style formatting rather than f-strings in log calls (`logger.info("Using hardware H.264 encoder: %s", encoder_name)`).
- Log recoverable infrastructure fallbacks at `WARNING` (`backend/app/queue_manager.py`, `backend/app/cleanup.py`) and unexpected job failures with `logger.exception(...)`.

## Comments

- Add concise inline comments to explain non-obvious constraints, performance trade-offs, or fallbacks (e.g., `# Prefer avc1 (H.264) + m4a (AAC) so MP4 clips can use instant zero-reencode stream copy!` in `backend/app/processor.py`, `# Fast batch path: download the video once...` in `backend/app/processor.py`, `# Local development fallback when GOOGLE_CLIENT_ID is not configured` in `backend/app/auth.py`, `/* Prevent accidental text selection while dragging timeline handles on touch/mouse */` in `frontend/src/index.css`).
- **Python:** Use single-line triple-quoted docstrings on key public functions, route handlers, and helpers (`extract_youtube_id`, `map_ytdlp_error`, `activate_or_extend_subscription`, `subscription_guard_middleware`, `serve_frontend_spa`).
- **TypeScript:** Use `/** ... */` JSDoc blocks on pure utility helpers in `frontend/src/lib/time.ts` (`formatHMS`, `parseHMS`, `formatDurationHuman`).

## Function Design

- Keep utility helpers and database query functions small and single-purpose (`backend/app/db.py`, `backend/app/youtube.py`, `frontend/src/lib/time.ts`). Note that page orchestrators (`frontend/src/pages/HomePage.tsx`, `frontend/src/components/PaywallModal.tsx`) and `process_clip_job` (`backend/app/processor.py`) currently contain multi-step logic in larger functions; extract new sub-behaviors into focused helpers or components rather than expanding them further.
- **Python:** Use explicit typed parameters for `db.py` functions and Pydantic models (`BaseModel`) for all request payloads (`ClipRequest`, `SignupRequest`, `CheckoutRequest`). Prefix intentionally unused FastAPI dependency injection parameters with `_` (`_app: FastAPI`, `_admin: dict[str, Any] = Depends(require_admin)`).
- **TypeScript:** Accept a single typed `payload` object for API functions with 2+ fields (`signupWithEmail(payload: { ... })` in `frontend/src/lib/api.ts`) and destructure `<Component>Props` interfaces directly in component signatures.
- **Python:** Return typed Pydantic models from API endpoints declared with `response_model=...` (`VideoInfoResponse`, `JobStatusResponse`), plain `dict[str, Any]` payloads for auth/billing/admin JSON responses, and `None` when lookups miss (`dict(row) if row else None`).
- **TypeScript:** Return `Promise<T>` typed explicitly via `handleJson<T>(res)` in `frontend/src/lib/api.ts`, and `null` for invalid parsed values (`parseHMS` in `frontend/src/lib/time.ts`).

## Module Design

- **Backend:** Define feature routers per module (`auth_router` in `backend/app/auth.py`, `billing_router` in `backend/app/billing.py`, `admin_router` in `backend/app/admin.py`) and mount them onto `router` in `backend/app/main.py` under both `/` and `/api`. Export a module-level singleton for shared infrastructure (`settings` in `backend/app/config.py`, `queue_manager` in `backend/app/queue_manager.py`).
- **Frontend:** Use named exports (`export function ComponentName`, `export function useAuth`) across `frontend/src/components/`, `frontend/src/pages/`, `frontend/src/context/`, and `frontend/src/lib/`. Keep `export default App` only in `frontend/src/App.tsx`.
- Do not use `index.ts`/`index.tsx` barrel files. Import directly from concrete module files (`../components/PaywallModal`, `../lib/api`, `../types/clip`).
- Define each React context in `frontend/src/context/<Name>Context.tsx` with an `undefined` default, a named `<Name>Provider`, and a custom `use<Name>()` hook that throws an explicit error when called outside its provider (`frontend/src/context/AuthContext.tsx`, `HistoryContext.tsx`, `I18nContext.tsx`, `ThemeContext.tsx`).

<!-- GSD:conventions-end -->

<!-- GSD:architecture-start source:ARCHITECTURE.md -->

## Architecture

## System Overview

```text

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

- **Single-Origin Deployment:** In production (`Dockerfile`) and Windows local startup (`start-windows.ps1`), FastAPI serves both `/api/*` endpoints and the compiled Vite SPA from `frontend/dist/`. During development (`frontend/vite.config.ts`), Vite proxies `/api/*` to `http://127.0.0.1:8000`.
- **Dual-Prefix API Mounting:** `backend/app/main.py` mounts `router` at both root (`/info`, `/clip`, `/auth/*`, `/billing/*`, `/admin/*`) and `/api` (`/api/info`, `/api/clip`, etc.).
- **Layered Subscription Enforcement:** Paid endpoints are gated twice—first at the HTTP middleware layer (`subscription_guard_middleware` in `backend/app/main.py`) and again via FastAPI dependencies (`require_active_subscription` in `backend/app/auth.py`), returning HTTP `402 Payment Required` when no active subscription exists.
- **Synchronous SQLite + Async Event Loop:** Database calls in `backend/app/db.py` use short-lived synchronous `sqlite3` connections (`with get_conn() as conn:`), while CPU/IO-heavy `yt-dlp` and `ffmpeg` invocations run off the event loop via `asyncio.to_thread`.

## Layers

- Purpose: Renders the clipping workspace, pricing/checkout modals, share pages, static informational pages, and admin dashboard.
- Location: `frontend/src/pages/`, `frontend/src/components/`, `frontend/src/context/`
- Contains: React 19 functional components, Tailwind CSS utility markup, React Context providers (`AuthContext`, `HistoryContext`, `ThemeContext`, `I18nContext`).
- Depends on: `frontend/src/lib/api.ts`, `frontend/src/lib/time.ts`, `frontend/src/types/clip.ts`
- Used by: End-user browsers via `frontend/index.html` and `frontend/src/main.tsx`.
- Purpose: Centralizes HTTP requests, auth header injection, error parsing, and TypeScript domain contracts matching backend Pydantic models.
- Location: `frontend/src/lib/api.ts`, `frontend/src/types/clip.ts`
- Contains: Typed fetch functions, `ApiError`, `resolveMediaUrl()`, and interfaces (`VideoInfoResponse`, `JobStatusResponse`, `SubscriptionSummary`, etc.).
- Depends on: Browser `fetch` and `localStorage` (`cliper_access_token`).
- Used by: `frontend/src/context/*`, `frontend/src/pages/*`, `frontend/src/components/*`.
- Purpose: Exposes REST endpoints, enforces CORS and paid-tier access control, validates inputs, and serves generated media files.
- Location: `backend/app/main.py`, `backend/app/auth.py`, `backend/app/billing.py`, `backend/app/admin.py`, `backend/app/models.py`
- Contains: FastAPI `app`, `APIRouter` instances, HTTP middleware, Pydantic schemas, and dependency guards (`get_current_user`, `require_active_subscription`, `require_admin`).
- Depends on: `backend/app/db.py`, `backend/app/queue_manager.py`, `backend/app/youtube.py`, `backend/app/config.py`.
- Used by: Frontend SPA and external payment webhooks (Razorpay/Stripe).
- Purpose: Extracts YouTube metadata, downloads streams/subtitles, trims/crops/overlays/encodes clips with FFmpeg, creates ZIP bundles, and cleans expired artifacts.
- Location: `backend/app/youtube.py`, `backend/app/processor.py`, `backend/app/queue_manager.py`, `backend/app/cleanup.py`
- Contains: `JobQueueManager`, `process_clip_job`, FFmpeg/ffprobe subprocess wrappers, `yt-dlp` wrappers, and `run_cleanup_loop`.
- Depends on: System binaries (`ffmpeg`, `ffprobe`), `yt-dlp`, `backend/app/db.py`, `backend/app/config.py`, optional Redis (`redis.asyncio`).
- Used by: `backend/app/main.py` (lifespan startup and route handlers).
- Purpose: Stores user accounts, plans, subscriptions, payment orders, fair-use app settings, daily clip counters, and clip job history; persists transient job files on disk.
- Location: `backend/app/db.py` (SQLite) and `settings.temp_dir` (default `backend/tmp_clips/`)
- Contains: Raw parameterized SQL queries via `sqlite3`, PBKDF2 password utilities, and filesystem clip artifacts.
- Depends on: `backend/app/config.py`.
- Used by: API routers and `backend/app/processor.py`.

## Data Flow

### Primary Request Path: Video Inspection & Clip Creation

### Auth & Checkout Flow

- **Server State:** Persistent domain state lives in SQLite (`settings.db_path`). Transient job progress/status lives in `JobQueueManager._jobs` dict (plus optional Redis keys `cliper:job:{job_id}` with TTL). Generated files live on local disk under `settings.temp_dir/{job_id}/` until `cleanup.py` removes directories older than `file_ttl_minutes`.
- **Client State:** Global state is split across four React contexts in `frontend/src/context/` (`AuthContext`, `HistoryContext`, `ThemeContext`, `I18nContext`), backed by `localStorage` keys (`cliper_access_token`, `cliper_currency`, `cliper_history`, `cliper_theme`, `cliper_lang`, `cliper_pending_draft`).

## Key Abstractions

- Purpose: Decouples HTTP clip creation from long-running FFmpeg/`yt-dlp` execution and abstracts job state storage across in-memory dict and optional Redis.
- Examples: `backend/app/queue_manager.py`, instantiated as singleton `queue_manager`.
- Pattern: Singleton async producer/consumer queue (`asyncio.Queue`) with write-through caching (`_jobs` + Redis) and a single background worker loop (`_worker_loop`).
- Purpose: Uniformly resolves JWTs from `Authorization: Bearer`, `?token=`, or `cliper_token` cookie and enforces role/subscription gates.
- Examples: `get_optional_user`, `get_current_user`, `require_active_subscription`, `require_admin` in `backend/app/auth.py`.
- Pattern: FastAPI `Depends()` dependency chain layered on top of `subscription_guard_middleware`.
- Purpose: Preserves user intent when an unauthenticated or unpaid visitor clicks "Create Clip", automatically resuming clip submission after sign-in and checkout.
- Examples: `registerPendingClipCallback` / `runPendingClipAfterPayment` in `frontend/src/context/AuthContext.tsx:163`, consumed by `frontend/src/pages/HomePage.tsx:354` and `frontend/src/components/PaywallModal.tsx:177`.
- Pattern: React Context callback registration combined with `localStorage` form draft persistence (`cliper_pending_draft`).

## Entry Points

- Location: `backend/app/main.py` (`app = FastAPI(...)`)
- Triggers: `uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000}` via `Dockerfile:26` or `start-windows.ps1:29`.
- Responsibilities: Runs `lifespan` (`init_db()`, `queue_manager.start()`, `run_cleanup_loop()`), attaches middleware, registers API routers at `/` and `/api`, and serves `frontend/dist/index.html` for client routes.
- Location: `frontend/src/main.tsx` (loaded by `frontend/index.html`)
- Triggers: Browser load of `/` or any SPA route.
- Responsibilities: Mounts React 19 `StrictMode` root rendering `App` (`frontend/src/App.tsx`).
- Location: `start-windows.bat` / `start-windows.ps1`
- Triggers: Local developer execution (`.\start-windows.bat`).
- Responsibilities: Builds `frontend/dist` if missing (or with `-RebuildFrontend`), checks port availability, and launches `backend/.venv/Scripts/uvicorn.exe`.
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

### Token Leakage in Media Query Strings

### Unauthenticated Google Dev Fallback

## Error Handling

- **YouTube Error Mapping:** `map_ytdlp_error()` (`backend/app/youtube.py:103`) translates raw `yt-dlp` error strings (private, age-restricted, members-only, removed, geo/copyright-blocked, live stream) into structured HTTP status codes.
- **Async Job Error Capture:** Unhandled exceptions inside `process_clip_job()` (`backend/app/processor.py:676`) and `JobQueueManager._worker_loop()` (`backend/app/queue_manager.py:101`) transition `job.status` to `"failed"`, set `job.progress = 100`, and persist `job.error` so polling clients display failure messages cleanly.
- **Silent Context Fallbacks:** `AuthContext.tsx` and `HistoryContext.tsx` catch network failures on background session/history refreshes and fall back gracefully to unauthenticated or `localStorage`-cached states.

## Cross-Cutting Concerns

<!-- GSD:architecture-end -->

<!-- GSD:skills-start source:skills/ -->

## Project Skills

No project skills found. Add skills to any of: `.agents/skills/`, `.agents/skills/`, `.cursor/skills/`, `.github/skills/`, or `.codex/skills/` with a `SKILL.md` index file.
<!-- GSD:skills-end -->

<!-- GSD:workflow-start source:GSD defaults -->

## GSD Workflow Enforcement

Before using Edit, Write, or other file-changing tools, start work through a GSD command so planning artifacts and execution context stay in sync.

Use these entry points:
- `/gsd-fast` for a trivial task inline, with no subagents and no PLAN.md
- `/gsd-quick` for small fixes, doc updates, and ad-hoc tasks
- `/gsd-debug` for investigation and bug fixing
- `/gsd-execute-phase` for planned phase work

Do not make direct repo edits outside a GSD workflow unless the user explicitly asks to bypass it.
<!-- GSD:workflow-end -->

<!-- GSD:profile-start -->

## Developer Profile

> Profile not yet configured. Run `/gsd-profile-user` to generate your developer profile.
> This section is managed by `generate-claude-profile` -- do not edit manually.
<!-- GSD:profile-end -->
