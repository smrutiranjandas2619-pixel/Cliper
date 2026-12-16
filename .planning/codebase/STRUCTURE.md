---
last_mapped_commit: 74fe92bb813608836111493f80b25bd51ecfe296
last_mapped_at: 2026-12-16
---
# Codebase Structure

**Analysis Date:** 2026-12-16

## Directory Layout

```
cliperzz/
├── backend/                     # FastAPI API, SQLite DB, yt-dlp + FFmpeg worker
│   ├── app/                     # Python application package
│   │   ├── __init__.py
│   │   ├── admin.py             # Admin API router (/admin/overview, plans, settings)
│   │   ├── auth.py              # JWT auth, password hashing, subscription & admin guards
│   │   ├── billing.py           # Plans, Razorpay/Stripe checkout, webhook handlers
│   │   ├── cleanup.py           # Periodic TTL cleanup loop for expired clip directories
│   │   ├── config.py            # Pydantic BaseSettings configuration & directory setup
│   │   ├── db.py                # SQLite schema initialization & CRUD helpers
│   │   ├── main.py              # FastAPI app, lifespan, paywall middleware, clip/SPA routes
│   │   ├── models.py            # Pydantic request/response schemas
│   │   ├── processor.py         # yt-dlp downloader, ffprobe/ffmpeg trimmer, ZIP bundler
│   │   ├── queue_manager.py     # Async worker queue with optional Redis job store
│   │   └── youtube.py           # YouTube URL parsing, metadata probing, error mapping
│   ├── tests/                   # Pytest test suite
│   │   └── test_api.py          # API integration & unit tests using TestClient
│   ├── tmp_clips/               # Runtime temporary storage for job media & ZIP bundles
│   └── requirements.txt         # Python dependencies
├── frontend/                    # React 19 + TypeScript + Tailwind CSS Vite SPA
│   ├── public/                  # Static assets copied verbatim to dist/
│   │   └── favicon.svg
│   ├── src/                     # TypeScript/TSX application source
│   │   ├── components/          # Reusable UI components & modals
│   │   ├── context/             # React Context providers (Auth, History, I18n, Theme)
│   │   ├── lib/                 # Typed API client & time/byte formatting utilities
│   │   ├── pages/               # Route-level page views
│   │   ├── types/               # Shared TypeScript interfaces & union types
│   │   ├── App.tsx              # Root router, providers, layout shell, global modals
│   │   ├── index.css            # Tailwind directives & custom utility classes
│   │   ├── main.tsx             # ReactDOM entry point
│   │   └── vite-env.d.ts        # Vite client env type declarations
│   ├── dist/                    # Compiled frontend bundle (served by FastAPI in single-origin mode)
│   ├── index.html               # HTML shell with Google Fonts & mount node
│   ├── package.json             # Frontend npm manifest & build scripts
│   ├── postcss.config.js        # PostCSS config (tailwindcss + autoprefixer)
│   ├── tailwind.config.js       # Tailwind theme & darkMode: "class" config
│   ├── tsconfig.json            # Strict TypeScript compiler options
│   └── vite.config.ts           # Vite dev server & /api proxy to localhost:8000
├── .planning/                   # GSD planning & codebase analysis artifacts
│   └── codebase/
├── .env.example                 # Environment variable template (secrets omitted)
├── .dockerignore                # Docker build context exclusions
├── .gitignore                   # Git exclusions (.env, .venv, node_modules, dist, *.db, tmp_clips)
├── Dockerfile                   # Multi-stage Node 22 + Python 3.11 + FFmpeg container build
├── package.json                 # Root manifest (unused by frontend/build; lists gsap)
├── README.md                    # Render deployment & Windows quick-start docs
├── render.yaml                  # Render Blueprint service & env var specification
├── start-windows.bat            # Windows batch wrapper invoking start-windows.ps1
└── start-windows.ps1            # PowerShell local build & Uvicorn runner
```

## Directory Purposes

**`backend/app/`:**
- Purpose: Houses the entire backend REST API, authentication, billing webhooks, SQLite persistence, and asynchronous YouTube/FFmpeg media pipeline.
- Contains: Flat Python modules organized by domain/capability rather than nested subpackages.
- Key files: `backend/app/main.py` (app assembly & clip/SPA endpoints), `backend/app/processor.py` (media pipeline), `backend/app/db.py` (persistence), `backend/app/auth.py` (security/guards).

**`backend/tests/`:**
- Purpose: Automated verification of API endpoints, subscription paywall enforcement, billing workflows, admin controls, and media helper functions.
- Contains: Pytest modules using FastAPI `TestClient` and `monkeypatch`ed SQLite paths.
- Key files: `backend/tests/test_api.py`.

**`frontend/src/pages/`:**
- Purpose: Route-level components mapped in `frontend/src/App.tsx`.
- Contains: Page views for the studio workspace (`HomePage.tsx`), pricing (`PricingPage.tsx`), admin dashboard (`AdminPage.tsx`), shared clip viewer (`ShareClipPage.tsx`), and informational pages (`HowItWorksPage.tsx`, `FaqPage.tsx`, `RefundPolicyPage.tsx`, `TermsPage.tsx`, `ContactPage.tsx`).
- Key files: `frontend/src/pages/HomePage.tsx`, `frontend/src/pages/AdminPage.tsx`, `frontend/src/pages/ShareClipPage.tsx`.

**`frontend/src/components/`:**
- Purpose: Reusable presentation and interactive studio components.
- Contains: Video preview (`VideoPreview.tsx`), timeline scrubber (`TimelineSlider.tsx`), batch segment editor (`ClipSegmentList.tsx`), export controls (`OptionsPanel.tsx`), job progress/results (`ProgressCard.tsx`, `ResultCard.tsx`), billing UI (`PaywallModal.tsx`, `PricingSection.tsx`, `RenewBanner.tsx`), history drawer (`HistoryDrawer.tsx`), and chrome (`Header.tsx`, `Footer.tsx`, `Logo.tsx`).
- Key files: `frontend/src/components/PaywallModal.tsx`, `frontend/src/components/OptionsPanel.tsx`, `frontend/src/components/ResultCard.tsx`.

**`frontend/src/context/`:**
- Purpose: Application-wide React Context providers and hooks.
- Contains: `AuthContext.tsx` (`useAuth`), `HistoryContext.tsx` (`useHistory`), `ThemeContext.tsx` (`useTheme`), `I18nContext.tsx` (`useI18n`).
- Key files: `frontend/src/context/AuthContext.tsx`, `frontend/src/context/HistoryContext.tsx`.

**`frontend/src/lib/`:**
- Purpose: Non-UI client utilities and API communication.
- Contains: `api.ts` (typed fetch wrapper and auth header/URL helpers) and `time.ts` (HMS formatting/parsing and byte formatting).
- Key files: `frontend/src/lib/api.ts`, `frontend/src/lib/time.ts`.

**`frontend/src/types/`:**
- Purpose: Canonical TypeScript interfaces mirroring backend Pydantic schemas.
- Contains: `clip.ts`.
- Key files: `frontend/src/types/clip.ts`.

## Key File Locations

**Entry Points:**
- `backend/app/main.py`: FastAPI ASGI application (`app`), HTTP middleware, lifespan workers, `/api/*` and SPA static serving.
- `frontend/src/main.tsx`: Browser React root entry point.
- `frontend/src/App.tsx`: Client-side route table (`BrowserRouter` + `Routes`) and global layout/modals.
- `start-windows.ps1` / `start-windows.bat`: Windows single-command launcher.

**Configuration:**
- `backend/app/config.py`: Central `Settings` class reading `.env` / environment variables (`DB_PATH`, `TEMP_DIR`, `REDIS_URL`, `JWT_SECRET`, Razorpay/Stripe/Google keys).
- `.env.example`: Documented environment variable template.
- `frontend/vite.config.ts`: Dev server port (`5173`) and `/api` proxy target (`http://127.0.0.1:8000`).
- `frontend/tailwind.config.js`: Brand color tokens (`brand.purple`, `brand.blue`, `brand.cyan`), font families, and class-based dark mode.
- `frontend/tsconfig.json`: Strict TypeScript settings (`strict: true`, `noUnusedLocals: true`, `noUnusedParameters: true`).
- `Dockerfile` & `render.yaml`: Production multi-stage container build and Render Blueprint deployment definition.

**Core Logic:**
- `backend/app/processor.py`: End-to-end download, probe, stream-copy/transcode, text overlay (`drawtext`), aspect cropping, and ZIP packaging.
- `backend/app/youtube.py`: YouTube host/ID validation and metadata parsing.
- `backend/app/queue_manager.py`: Background worker loop and job state store.
- `backend/app/db.py`: SQLite schema, migrations/seeding, subscription extension math, and usage/history queries.
- `backend/app/auth.py` & `backend/app/billing.py`: Account authentication, paywall enforcement, and payment gateway/webhook processing.

**Testing:**
- `backend/tests/test_api.py`: Backend pytest unit and integration suite.

## Naming Conventions

**Files:**
- **Backend Python modules:** Lowercase `snake_case.py` named by domain/responsibility (`queue_manager.py`, `billing.py`, `test_api.py`).
- **Frontend React components & pages:** `PascalCase.tsx` with role suffixes (`*Page.tsx` in `frontend/src/pages/`, `*Context.tsx` in `frontend/src/context/`, `*Modal.tsx` / `*Card.tsx` / `*Panel.tsx` / `*Drawer.tsx` / `*Banner.tsx` in `frontend/src/components/`).
- **Frontend utilities & types:** Lowercase `camelCase.ts` or single-word `.ts` (`api.ts`, `time.ts`, `clip.ts`).

**Directories:**
- **Backend & Frontend folders:** Lowercase (`app/`, `tests/`, `components/`, `context/`, `lib/`, `pages/`, `types/`).
- **Runtime job temp directories:** `{settings.temp_dir}/{job_id}/` containing `seg_{idx}/` or `shared/` subdirectories, `clip_{idx}_{slug}.{ext}`, `subtitle_{idx}.{ext}`, and `bundle_{slug}_clips.zip`.

## Where to Add New Code

**New Backend API Domain / Feature:**
- Route handlers: Add a new `APIRouter` module in `backend/app/<feature>.py`, then register it on `router` in `backend/app/main.py` (`router.include_router(...)`) so both `/` and `/api` prefixes work automatically.
- Request/response schemas: Add Pydantic models to `backend/app/models.py` (or module-local request models if strictly endpoint-scoped, matching `auth.py`/`billing.py`/`admin.py`).
- Database tables/queries: Add DDL in `init_db()` and query helpers in `backend/app/db.py`.
- Configuration keys: Add typed fields to `Settings` in `backend/app/config.py` and document in `.env.example` / `render.yaml`.
- Tests: Add test functions to `backend/tests/test_api.py` (or `backend/tests/test_<feature>.py`) using the `isolated_db` fixture pattern.

**New Frontend Page:**
- Implementation: Create `frontend/src/pages/<Name>Page.tsx` exporting a named component (`export function <Name>Page()`).
- Route registration: Add `<Route path="/..." element={<NamePage />} />` inside `frontend/src/App.tsx`.
- Navigation links: Add nav/footer entries in `frontend/src/components/Header.tsx` and `frontend/src/components/Footer.tsx`.

**New Frontend Component or Modal:**
- Implementation: Place reusable UI blocks in `frontend/src/components/<Name>.tsx`.
- Global overlays: Mount app-wide modals/drawers inside `frontend/src/App.tsx` alongside `<HistoryDrawer />` and `<PaywallModal />`.

**New Shared State / API Endpoint Binding:**
- TypeScript contracts: Add interfaces/types in `frontend/src/types/clip.ts` (or a domain-specific file in `frontend/src/types/`).
- API functions: Add typed `fetch` wrappers using `API_BASE`, `authHeaders()`, and `handleJson()` in `frontend/src/lib/api.ts`.
- Shared state: Add React context providers in `frontend/src/context/<Name>Context.tsx` and wrap inside `frontend/src/App.tsx`.

**Utilities:**
- Backend shared helpers: Place domain-specific helpers in the owning module (`backend/app/youtube.py`, `backend/app/processor.py`, `backend/app/db.py`).
- Frontend shared helpers: Place pure formatting/parsing utilities in `frontend/src/lib/`.

## Special Directories

**`backend/tmp_clips/`:**
- Purpose: Ephemeral per-job workspace for downloaded YouTube source streams, trimmed clips, subtitles, and ZIP bundles.
- Generated: Yes (created automatically by `backend/app/config.py:39` and `backend/app/processor.py:422`; cleaned up by `backend/app/cleanup.py`).
- Committed: No (excluded via `.gitignore`).

**`frontend/dist/`:**
- Purpose: Vite production bundle served directly by FastAPI (`backend/app/main.py:328`) in Docker and Windows single-process runs.
- Generated: Yes (`npm run build` inside `frontend/`).
- Committed: No (excluded via `.gitignore`).

**`backend/.venv/` & `frontend/node_modules/`:**
- Purpose: Local Python virtual environment and npm dependency tree.
- Generated: Yes (package installation).
- Committed: No (excluded via `.gitignore`).

**`.planning/`:**
- Purpose: GSD workflow planning state and codebase mapping documents.
- Generated: Yes (by GSD tooling).
- Committed: Optional (tracked in repository workspace when committed by orchestrator).

---

*Structure analysis: 2026-12-16*
