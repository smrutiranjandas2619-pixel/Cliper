---
last_mapped_commit: 74fe92bb813608836111493f80b25bd51ecfe296
last_mapped_at: 2026-12-16
---
# Coding Conventions

**Analysis Date:** 2026-12-16

## Naming Patterns

**Files:**
- **Backend Python modules:** Use `snake_case.py` under `backend/app/` (e.g., `backend/app/queue_manager.py`, `backend/app/billing.py`, `backend/app/youtube.py`) and `test_<scope>.py` under `backend/tests/` (`backend/tests/test_api.py`).
- **Frontend React components & pages:** Use `PascalCase.tsx` for UI components in `frontend/src/components/` (`ClipSegmentList.tsx`, `PaywallModal.tsx`, `TimelineSlider.tsx`), pages in `frontend/src/pages/` (`HomePage.tsx`, `AdminPage.tsx`, `ShareClipPage.tsx`), and context providers in `frontend/src/context/` (`AuthContext.tsx`, `HistoryContext.tsx`, `I18nContext.tsx`, `ThemeContext.tsx`).
- **Frontend utilities & type modules:** Use `camelCase.ts` or lowercase single-word `.ts` under `frontend/src/lib/` (`api.ts`, `time.ts`) and `frontend/src/types/` (`clip.ts`).

**Functions:**
- **Python:** Use `snake_case` for all functions, route handlers, and helpers (`extract_youtube_id`, `get_subscription_summary`, `create_clip_job`). Prefix module-private helpers with a single leading underscore (`_parse_qualities`, `_build_drawtext_filter`, `_resolve_job_file`, `_complete_order_from_webhook`, `_enrich_plan`).
- **TypeScript / React:** Use `camelCase` for utility functions (`formatHMS`, `parseHMS`, `fetchVideoInfo`, `resolveMediaUrl`), `use<Name>` for custom hooks (`useAuth`, `useHistory`, `useI18n`, `useTheme`), and `PascalCase` for React components (`HomePage`, `OptionsPanel`, `AuthProvider`). Prefix UI event handlers with `handle` (`handleFetchVideo`, `handleEmailLogin`, `handlePlanPicked`) or `on` for callback props (`onOpenHistory`, `onSelect`, `onSplitByDuration`).

**Variables:**
- **Python:** Use `snake_case` for local variables and parameters (`job_id`, `video_title`, `daily_limit`), and `UPPER_SNAKE_CASE` for module-level constants (`DEFAULT_PLANS`, `MEDIA_TYPES`, `PAID_PROTECTED_PREFIXES`, `QUALITY_TO_HEIGHT`, `YOUTUBE_HOSTS`, `LANGUAGE_NAMES`).
- **TypeScript:** Use `camelCase` for local variables, state, and props (`urlInput`, `fetchingInfo`, `activeSegmentId`), and `UPPER_SNAKE_CASE` for module constants (`API_BASE`, `TOKEN_KEY`, `DRAFT_KEY`, `DURATION_PRESETS`, `ASPECT_OPTIONS`, `TRANSLATIONS`).
- **LocalStorage keys:** Prefix persisted browser keys with `cliper_` (`cliper_access_token`, `cliper_currency`, `cliper_history`, `cliper_theme`, `cliper_pending_draft`).
- **Database IDs & Redis keys:** Prefix generated IDs with entity tags (`usr_`, `sub_`, `ord_`, `gw_`, `rzp_`, `str_`, `sim_`) via `secrets.token_hex(...)`, and namespace Redis job keys with `cliper:job:{job_id}` in `backend/app/queue_manager.py`.

**Types:**
- **Python:** Use `PascalCase` for Pydantic `BaseModel` schemas (`ClipRequest`, `ClipSegment`, `JobStatusResponse`, `VideoInfoResponse`, `CheckoutRequest`, `UpdatePlanRequest`) and modern PEP 604 union syntax (`str | None`, `dict[str, Any]`, `list[str]`) rather than `Optional`/`Dict`/`List`.
- **TypeScript:** Use `PascalCase` for `interface` and `type` declarations in `frontend/src/types/clip.ts` and component prop interfaces (`<ComponentName>Props`, `<Name>ContextValue`). Mirror backend JSON field names in `snake_case` inside API response/payload interfaces (`job_id`, `video_title`, `has_active_plan`, `price_inr`), and map to `camelCase` only when converting to client-only structures like `ClipHistoryEntry` in `frontend/src/context/HistoryContext.tsx`.

## Code Style

**Formatting:**
- No dedicated formatter config (`.prettierrc*`, `pyproject.toml`, or `ruff.toml`) is configured in the repository; follow the observed source formatting.
- **Python (`backend/`):** 4-space indentation, double quotes for strings, trailing commas on multi-line argument lists/dicts/collections, and two blank lines between top-level functions and classes.
- **TypeScript / React (`frontend/`):** 2-space indentation, double quotes for strings, semicolons at statement ends, and trailing commas in multi-line objects/arrays/imports.

**Linting:**
- No ESLint, Biome, Ruff, or Flake8 config exists.
- **TypeScript strictness:** Enforce compiler checks via `frontend/tsconfig.json` (`strict: true`, `noUnusedLocals: true`, `noUnusedParameters: true`, `noFallthroughCasesInSwitch: true`, `isolatedModules: true`). Run `npm run build` (`tsc -b && vite build`) in `frontend/` to validate types before shipping changes.
- **Tailwind CSS:** Use utility classes directly in JSX with `dark:` variants (`darkMode: "class"` in `frontend/tailwind.config.js`) and custom utilities defined in `frontend/src/index.css` (`.brand-gradient`, `.brand-gradient-text`, `.no-select`).

## Import Organization

**Order:**
1. **Python (`backend/app/*.py`):** Standard library imports first (alphabetical), blank line, third-party imports (`fastapi`, `httpx`, `pydantic`, `redis`, `yt_dlp`), blank line, internal `app.*` imports (`from app.config import settings`, `from app.db import ...`).
2. **TypeScript (`frontend/src/**/*.tsx`):** React core imports first, third-party packages (`react-router-dom`, `lucide-react`), internal `../lib/*` and `../types/*` (`import type` for type-only imports), then `../context/*` hooks and `../components/*` or `./*` siblings.

**Path Aliases:**
- None configured. Use relative imports (`../lib/api`, `../types/clip`, `../context/AuthContext`) in `frontend/src/` and absolute `app.*` package imports (`from app.models import ClipRequest`) in `backend/app/`.

**Type-Only Imports:**
- Use `import type { ... }` in TypeScript for interfaces and union types (`frontend/src/lib/api.ts`, `frontend/src/context/AuthContext.tsx`, `frontend/src/pages/HomePage.tsx`).

## Error Handling

**Patterns:**
- **Backend API boundary:** Raise FastAPI `HTTPException` with explicit `status` constants (`status.HTTP_400_BAD_REQUEST`, `status.HTTP_401_UNAUTHORIZED`, `status.HTTP_402_PAYMENT_REQUIRED`, `status.HTTP_403_FORBIDDEN`, `status.HTTP_404_NOT_FOUND`, `status.HTTP_409_CONFLICT`, `status.HTTP_429_TOO_MANY_REQUESTS`, `status.HTTP_502_BAD_GATEWAY`) and user-facing `detail` strings (`backend/app/main.py`, `backend/app/auth.py`, `backend/app/youtube.py`).
- **Exception mapping:** Translate third-party library failures (`yt_dlp.utils.DownloadError`) into domain `HTTPException` responses using `map_ytdlp_error(exc)` in `backend/app/youtube.py`.
- **Background jobs & loops:** Catch `Exception as exc` at the top level of background tasks (`process_clip_job` in `backend/app/processor.py` and `_worker_loop` in `backend/app/queue_manager.py`), log with `logger.exception(...)`, transition the job state to `"failed"` with `progress = 100` and `job.error = str(exc)`, and persist via `await queue_manager.save_job(job)`.
- **Frontend API client:** Wrap `fetch` responses through `handleJson<T>(res)` in `frontend/src/lib/api.ts`, throwing a typed `ApiError(message, res.status)` extracted from FastAPI's `body.detail` (string or Pydantic validation array):
```typescript
export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}
```
- **Frontend UI components:** Catch errors in async handlers, inspect `err instanceof ApiError && err.status === 402` to trigger `openPaywall()` (`frontend/src/pages/HomePage.tsx`), and fall back to `err instanceof Error ? err.message : "..."` for inline error banners. Use silent `catch {}` blocks only for non-critical `localStorage`/fallback operations (`AuthContext.tsx`, `HistoryContext.tsx`).

## Logging

**Framework:**
- **Backend:** Python standard library `logging`, configured once in `backend/app/main.py` (`logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(name)s: %(message)s")`).
- **Frontend:** None; no `console.log`/`console.error` calls are left in `frontend/src/`.

**Patterns:**
- Instantiate module loggers under the `cliper.*` hierarchy (`logger = logging.getLogger("cliper.processor")`, `"cliper.queue"`, `"cliper.cleanup"`).
- Use `%`-style formatting rather than f-strings in log calls (`logger.info("Using hardware H.264 encoder: %s", encoder_name)`).
- Log recoverable infrastructure fallbacks at `WARNING` (`backend/app/queue_manager.py`, `backend/app/cleanup.py`) and unexpected job failures with `logger.exception(...)`.

## Comments

**When to Comment:**
- Add concise inline comments to explain non-obvious constraints, performance trade-offs, or fallbacks (e.g., `# Prefer avc1 (H.264) + m4a (AAC) so MP4 clips can use instant zero-reencode stream copy!` in `backend/app/processor.py`, `# Fast batch path: download the video once...` in `backend/app/processor.py`, `# Local development fallback when GOOGLE_CLIENT_ID is not configured` in `backend/app/auth.py`, `/* Prevent accidental text selection while dragging timeline handles on touch/mouse */` in `frontend/src/index.css`).

**JSDoc/TSDoc & Docstrings:**
- **Python:** Use single-line triple-quoted docstrings on key public functions, route handlers, and helpers (`extract_youtube_id`, `map_ytdlp_error`, `activate_or_extend_subscription`, `subscription_guard_middleware`, `serve_frontend_spa`).
- **TypeScript:** Use `/** ... */` JSDoc blocks on pure utility helpers in `frontend/src/lib/time.ts` (`formatHMS`, `parseHMS`, `formatDurationHuman`).

## Function Design

**Size:**
- Keep utility helpers and database query functions small and single-purpose (`backend/app/db.py`, `backend/app/youtube.py`, `frontend/src/lib/time.ts`). Note that page orchestrators (`frontend/src/pages/HomePage.tsx`, `frontend/src/components/PaywallModal.tsx`) and `process_clip_job` (`backend/app/processor.py`) currently contain multi-step logic in larger functions; extract new sub-behaviors into focused helpers or components rather than expanding them further.

**Parameters:**
- **Python:** Use explicit typed parameters for `db.py` functions and Pydantic models (`BaseModel`) for all request payloads (`ClipRequest`, `SignupRequest`, `CheckoutRequest`). Prefix intentionally unused FastAPI dependency injection parameters with `_` (`_app: FastAPI`, `_admin: dict[str, Any] = Depends(require_admin)`).
- **TypeScript:** Accept a single typed `payload` object for API functions with 2+ fields (`signupWithEmail(payload: { ... })` in `frontend/src/lib/api.ts`) and destructure `<Component>Props` interfaces directly in component signatures.

**Return Values:**
- **Python:** Return typed Pydantic models from API endpoints declared with `response_model=...` (`VideoInfoResponse`, `JobStatusResponse`), plain `dict[str, Any]` payloads for auth/billing/admin JSON responses, and `None` when lookups miss (`dict(row) if row else None`).
- **TypeScript:** Return `Promise<T>` typed explicitly via `handleJson<T>(res)` in `frontend/src/lib/api.ts`, and `null` for invalid parsed values (`parseHMS` in `frontend/src/lib/time.ts`).

## Module Design

**Exports:**
- **Backend:** Define feature routers per module (`auth_router` in `backend/app/auth.py`, `billing_router` in `backend/app/billing.py`, `admin_router` in `backend/app/admin.py`) and mount them onto `router` in `backend/app/main.py` under both `/` and `/api`. Export a module-level singleton for shared infrastructure (`settings` in `backend/app/config.py`, `queue_manager` in `backend/app/queue_manager.py`).
- **Frontend:** Use named exports (`export function ComponentName`, `export function useAuth`) across `frontend/src/components/`, `frontend/src/pages/`, `frontend/src/context/`, and `frontend/src/lib/`. Keep `export default App` only in `frontend/src/App.tsx`.

**Barrel Files:**
- Do not use `index.ts`/`index.tsx` barrel files. Import directly from concrete module files (`../components/PaywallModal`, `../lib/api`, `../types/clip`).

**Context & Hooks Pattern (Frontend):**
- Define each React context in `frontend/src/context/<Name>Context.tsx` with an `undefined` default, a named `<Name>Provider`, and a custom `use<Name>()` hook that throws an explicit error when called outside its provider (`frontend/src/context/AuthContext.tsx`, `HistoryContext.tsx`, `I18nContext.tsx`, `ThemeContext.tsx`).

---

*Convention analysis: 2026-12-16*
