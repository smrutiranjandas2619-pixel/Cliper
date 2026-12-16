---
last_mapped_commit: 74fe92bb813608836111493f80b25bd51ecfe296
last_mapped_at: 2026-12-16
---
# Technology Stack

**Analysis Date:** 2026-12-16

## Languages

**Primary:**
- Python 3.11 (containerized target in `Dockerfile`; Python 3.10.0 in local `backend/.venv`) - Backend REST API, authentication, billing, SQLite persistence, job queue, and video processing pipeline (`backend/app/*.py`, `backend/tests/test_api.py`)
- TypeScript `^5.7.2` (strict mode, `ES2020` target in `frontend/tsconfig.json`) - Frontend single-page application (`frontend/src/**/*.ts`, `frontend/src/**/*.tsx`)

**Secondary:**
- HTML5 / CSS3 - SPA entry shell (`frontend/index.html`) and Tailwind utility stylesheet (`frontend/src/index.css`)
- PowerShell / Windows Batch - Local startup automation (`start-windows.ps1`, `start-windows.bat`)
- Docker / YAML - Multi-stage container build and Render deployment blueprint (`Dockerfile`, `render.yaml`)

## Runtime

**Environment:**
- Backend ASGI Runtime: Python (`python:3.11-slim` in `Dockerfile`) running Uvicorn (`uvicorn app.main:app`) on port `8000` (or `$PORT`)
- Frontend Build Runtime: Node.js (`node:22-alpine` in `Dockerfile`; local system `v26.13.1`)
- System Media Runtime: FFmpeg & FFprobe (`ffmpeg` + `fonts-dejavu-core` installed via `apt-get` in `Dockerfile`; local FFmpeg `9.0.2` verified) - Probing codecs, trimming clips, cropping aspect ratios, rendering `drawtext` overlays, and encoding MP4/WebM/MP3 outputs (`backend/app/processor.py`)

**Package Manager:**
- Python: `pip` (`backend/requirements.txt`)
  - Lockfile: missing (uses unpinned lower-bound `>=` specifiers in `backend/requirements.txt`)
- Frontend: `npm` (`npm 11.20.0` locally; `frontend/package.json`)
  - Lockfile: present (`frontend/package-lock.json`)
- Workspace Root: `npm` (`package.json`)
  - Lockfile: present (`package-lock.json`)

## Frameworks

**Core:**
- FastAPI `>=0.115.0` (`0.162.5` installed in `backend/.venv`) - Backend HTTP API, subscription guard middleware, dependency injection, and static SPA fallback serving (`backend/app/main.py`, `backend/app/auth.py`, `backend/app/billing.py`, `backend/app/admin.py`)
- React `^19.0.0` & React DOM `^19.0.0` (`frontend/package.json`) - Component UI and context state management (`frontend/src/main.tsx`, `frontend/src/App.tsx`, `frontend/src/context/*.tsx`)
- React Router DOM `^7.1.0` (`frontend/package.json`) - Client-side routing across Studio, Pricing, FAQ, How It Works, Refund Policy, Terms, Contact, Share, and Admin pages (`frontend/src/App.tsx`)
- Tailwind CSS `^3.4.17` (`frontend/tailwind.config.js`, `frontend/postcss.config.js`) - Utility-first styling with class-based dark mode (`darkMode: "class"`), custom `brand` palette, and `Inter` / `JetBrains Mono` font stacks
- Lucide React `^0.468.0` (`frontend/package.json`) - UI icon library across frontend components and pages

**Testing:**
- pytest `>=8.3.0,<9.0.0` (`8.4.2` installed in `backend/.venv`) - Backend API and unit tests using FastAPI `TestClient`, `monkeypatch` isolated SQLite DBs, and `unittest.mock.patch` (`backend/tests/test_api.py`)
- Frontend testing framework: Not detected (only TypeScript type-checking via `tsc -b` in `frontend/package.json`)

**Build/Dev:**
- Vite `^6.0.5` & `@vitejs/plugin-react` `^4.3.4` (`frontend/vite.config.ts`, `frontend/package.json`) - Frontend dev server (port `5173` with `/api` proxy to `http://127.0.0.1:8000`) and production bundle build (`frontend/dist`)
- Uvicorn `[standard]>=0.32.0` (`0.54.0` installed in `backend/.venv`) - ASGI web server (`Dockerfile`, `start-windows.ps1`)
- PostCSS `^8.4.49` & Autoprefixer `^10.4.20` (`frontend/postcss.config.js`, `frontend/package.json`) - CSS processing pipeline

## Key Dependencies

**Critical:**
- `yt-dlp>=2025.1.0` (`2026.10.21` installed in `backend/.venv`) - Fetches YouTube video metadata, quality buckets, audio tracks, and subtitles (`backend/app/youtube.py`), and downloads full or time-ranged media streams (`backend/app/processor.py`)
- `pydantic>=2.9.0` (`2.14.4` installed in `backend/.venv`) - Schema validation for video metadata, clip segments, job status, and API payloads (`backend/app/models.py`, `backend/app/auth.py`, `backend/app/billing.py`, `backend/app/admin.py`)
- `pydantic-settings>=2.6.0` (`2.15.0` installed in `backend/.venv`) - Environment variable and `.env` loading via `Settings(BaseSettings)` (`backend/app/config.py`)
- `httpx>=0.27.0` (`0.29.0` installed in `backend/.venv`) - Async HTTP client for Google `tokeninfo` verification (`backend/app/auth.py`), Razorpay Orders API, and Stripe Checkout Sessions API (`backend/app/billing.py`)
- `sqlite3` (Python standard library) - Embedded relational database for users, plans, subscriptions, payment orders, fair-use settings, daily usage, and clip history (`backend/app/db.py`)

**Infrastructure:**
- `redis>=5.2.0` (`8.1.0` installed in `backend/.venv`) - Optional async Redis client (`redis.asyncio`) for persistent job status storage (`backend/app/queue_manager.py`); automatically falls back to an in-memory `asyncio.Queue` and dict when `REDIS_URL` is unset or unreachable
- Python standard library cryptography & archiving (`hashlib`, `hmac`, `base64`, `secrets`, `zipfile`, `subprocess`) - Custom HS256 JWT tokens (`backend/app/auth.py`), PBKDF2-HMAC-SHA256 password hashing (`backend/app/db.py`), webhook HMAC verification (`backend/app/billing.py`), FFmpeg subprocess invocation, and multi-clip `.zip` bundling (`backend/app/processor.py`)
- `gsap` `^3.15.1` & `@gsap/react` `^2.1.2` (`package.json`) - Installed at workspace root only; not referenced in `frontend/src/` or `frontend/package.json`

## Configuration

**Environment:**
- Backend loads environment variables and an optional `.env` file via `pydantic_settings.BaseSettings` (`backend/app/config.py`). An `.env.example` template exists at the repository root (`.env` is excluded via `.gitignore` and `.dockerignore`).
- Frontend reads `import.meta.env.VITE_API_BASE_URL` (defaults to `"/api"`) in `frontend/src/lib/api.ts`.
- Key runtime configs (`backend/app/config.py`, `render.yaml`):
  - Paths & storage: `DB_PATH`, `TEMP_DIR`, `FILE_TTL_MINUTES`, `CLEANUP_INTERVAL_SECONDS`
  - Auth & admin seeding: `JWT_SECRET`, `JWT_EXP_HOURS`, `DEFAULT_ADMIN_EMAIL`, `DEFAULT_ADMIN_PASSWORD`, `GOOGLE_CLIENT_ID`
  - Networking & queue: `CORS_ORIGINS`, `REDIS_URL`
  - Payments: `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`
  - Fair-use defaults: `DEFAULT_DAILY_CLIP_LIMIT`, `DEFAULT_MAX_CLIP_DURATION_SECONDS`, `MAX_CLIPS_PER_BATCH`

**Build:**
- `Dockerfile` - Two-stage build (`node:22-alpine` compiles `frontend/dist`; `python:3.11-slim` installs `ffmpeg`, `fonts-dejavu-core`, Python dependencies, and copies both `backend/app` and `frontend/dist`)
- `render.yaml` - Render Web Service (`runtime: docker`, `plan: free`, `healthCheckPath: /api/health`)
- `frontend/vite.config.ts` - Vite bundler config and `/api` dev proxy
- `frontend/tsconfig.json` - Strict TypeScript compiler options (`noEmit: true`, `noUnusedLocals: true`, `noUnusedParameters: true`)
- `frontend/tailwind.config.js` & `frontend/postcss.config.js` - Tailwind and PostCSS build setup
- `start-windows.ps1` & `start-windows.bat` - Local Windows single-process runner that builds `frontend/dist` if missing (or with `-RebuildFrontend`) and starts Uvicorn on port `8000`

## Platform Requirements

**Development:**
- Python 3.10+ with virtual environment (`backend/.venv`) and dependencies from `backend/requirements.txt`
- Node.js + npm for building/developing the Vite React frontend (`frontend/`)
- `ffmpeg` and `ffprobe` binaries available on `PATH` for clip trimming, probing, and encoding (`backend/app/processor.py`)
- Optional Redis server if testing persistent job storage via `REDIS_URL` (`backend/app/queue_manager.py`)

**Production:**
- Docker container hosted on Render (`render.yaml`, `Dockerfile`) serving both the compiled React SPA and FastAPI API on a single origin (`EXPOSE 8000`)
- System packages `ffmpeg`, `fonts-dejavu-core`, and `ca-certificates` installed in container image (`Dockerfile`)
- Optional hardware H.264 acceleration probed at runtime (`h264_nvenc`, `h264_qsv`, `h264_amf`) with automatic fallback to CPU `libx264` (`-preset ultrafast`) (`backend/app/processor.py`)
- Persistent disk recommended (`plan: starter` + disk mount in `render.yaml`) for production SQLite persistence; Render free tier stores SQLite in `/tmp/cliper.db`, which resets on container restarts

---

*Stack analysis: 2026-12-16*
