---
last_mapped_commit: 74fe92bb813608836111493f80b25bd51ecfe296
last_mapped_at: 2026-12-16
---
# Testing Patterns

**Analysis Date:** 2026-12-16

## Test Framework

**Runner:**
- **Backend:** `pytest` (`>=8.3.0,<9.0.0`, observed running `pytest-8.4.2` on Python `3.10.0` via `backend/.venv/Scripts/python.exe`) with `anyio-4.16.0` plugin installed (`backend/requirements.txt`).
- **Frontend:** Not configured (no test runner or test scripts in `frontend/package.json`; only `tsc -b && vite build` typechecking/bundling is configured).
- Config: None detected (`pytest.ini`, `pyproject.toml`, `vitest.config.*`, or `jest.config.*` do not exist). `backend/tests/test_api.py` configures `sys.path.insert(0, str(Path(__file__).resolve().parent.parent))` directly at module top so `app.*` imports resolve regardless of working directory.

**Assertion Library:**
- Native Python `assert` statements and `pytest.raises(...)` (`backend/tests/test_api.py`).

**Run Commands:**
```powershell
# Backend: run all tests from repo root using backend venv
.\backend\.venv\Scripts\python.exe -m pytest .\backend\tests -v

# Backend: run unit tests only (excluding full lifespan API test)
.\backend\.venv\Scripts\python.exe -m pytest .\backend\tests\test_api.py -k "not test_paid_only_access" -v

# Frontend: typecheck and production build verification (no test suite present)
Push-Location .\frontend; npm.cmd run build; Pop-Location
```

## Test File Organization

**Location:**
- Place backend tests in a separate `backend/tests/` directory (currently `backend/tests/test_api.py`).
- No `frontend/` test files exist; if frontend unit tests are added, place them under `frontend/src/` co-located (`*.test.ts`/`*.test.tsx`) or in `frontend/tests/`.

**Naming:**
- Name Python test modules `test_<feature>.py` (`backend/tests/test_api.py`) and test functions `test_<behavior_under_test>()` (`test_extract_youtube_id_variants`, `test_map_ytdlp_errors`, `test_admin_edit_prices_and_fair_use_limit`).

**Structure:**
```
backend/
├── app/
│   ├── __init__.py
│   ├── admin.py
│   ├── auth.py
│   ├── billing.py
│   ├── cleanup.py
│   ├── config.py
│   ├── db.py
│   ├── main.py
│   ├── models.py
│   ├── processor.py
│   ├── queue_manager.py
│   └── youtube.py
└── tests/
    └── test_api.py
```

## Test Structure

**Suite Organization:**
Use flat module-level test functions grouped into pure unit tests and end-to-end `TestClient` workflow tests, backed by an `autouse` SQLite isolation fixture in `backend/tests/test_api.py`:

```python
@pytest.fixture(autouse=True)
def isolated_db(tmp_path, monkeypatch):
    db_file = tmp_path / "test_cliper.db"
    monkeypatch.setattr(settings, "db_path", db_file)
    init_db()
    yield
```

**Patterns:**
- **Setup:** Use `monkeypatch.setattr(settings, "db_path", tmp_path / "test_cliper.db")` followed by `init_db()` in an `autouse=True` fixture so every test gets a fresh SQLite file with seeded plans, fair-use defaults, and default admin credentials.
- **Teardown:** Rely on pytest's `tmp_path` cleanup and `with TestClient(app) as client:` context manager to run FastAPI `lifespan` startup/shutdown (`backend/tests/test_api.py`).
- **Assertion pattern:** Assert exact HTTP status codes (`200`, `202`, `402`, `403`, `404`), JSON field lists/values, and case-insensitive substring matches on error `detail` strings (`assert "subscription required" in blocked_clip.json()["detail"].lower()`).
- **Direct DB manipulation for time-based states:** Update SQLite timestamps directly via `with get_conn() as conn:` when testing expiration flows (`UPDATE subscriptions SET expires_at = ?`).

## Mocking

**Framework:**
- `unittest.mock` (`AsyncMock`, `patch`) combined with pytest's `monkeypatch` (`backend/tests/test_api.py`).

**Patterns:**
Patch async external dependencies on the importing module (`app.main`) with `AsyncMock` and inline Pydantic return objects:

```python
with patch("app.main.fetch_video_info", new=AsyncMock(return_value=mock_info)):
    info_res = client.post("/api/info", json={"url": "https://youtu.be/dQw4w9WgXcQ"})
    assert info_res.status_code == 200
```

> **Important Pitfall Observed (`backend/tests/test_api.py:157` vs `backend/app/main.py:60`):** `lifespan()` calls `await queue_manager.start(process_clip_job)` when `TestClient(app)` starts, capturing the original `process_clip_job` function reference inside `queue_manager._processor_fn`. Patching `app.main.process_clip_job` inside the `with TestClient(app)` block does **not** replace `queue_manager._processor_fn`, so `test_paid_only_access_checkout_extension_and_history` stalls/triggers real background execution when `/api/clip` enqueues a job. Patch `queue_manager._processor_fn` (or patch `app.main.process_clip_job` *before* entering `TestClient(app)`) when testing `/api/clip` without real `yt-dlp`/`ffmpeg` execution.

**What to Mock:**
- `app.main.fetch_video_info` (avoids live network calls to YouTube via `yt-dlp`).
- `queue_manager._processor_fn` / `process_clip_job` before `lifespan` start (avoids downloading video streams and spawning `ffmpeg`/`ffprobe` subprocesses).
- `settings.db_path` (and `settings.temp_dir` for processor/cleanup tests) via `monkeypatch` so tests never touch `backend/cliper.db` or `backend/tmp_clips/`.
- External payment gateway HTTP calls (`httpx.AsyncClient`) if testing live Razorpay/Stripe branches instead of `/api/billing/webhook/simulate`.

**What NOT to Mock:**
- FastAPI `subscription_guard_middleware`, dependency injection (`get_current_user`, `require_active_subscription`, `require_admin`), and Pydantic validation — exercise them directly through `TestClient(app)`.
- SQLite queries in `backend/app/db.py` — run against the temporary `tmp_path` SQLite database initialized by `init_db()`.
- Pure parsing/filter helpers (`extract_youtube_id`, `map_ytdlp_error`, `_parse_qualities`, `_parse_audio_tracks`, `_build_drawtext_filter`, `_can_stream_copy`).

## Fixtures and Factories

**Test Data:**
Construct Pydantic response models and inline format dictionaries directly inside each test function (`backend/tests/test_api.py`); no separate `conftest.py` or factory module exists yet:

```python
mock_info = VideoInfoResponse(
    video_id="dQw4w9WgXcQ",
    title="Sample Creative Commons Talk",
    uploader="Open Media",
    duration=180,
    thumbnail="https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg",
    webpage_url="https://www.youtube.com/watch?v=dQw4w9WgXcQ",
    is_live=False,
    audio_tracks=[AudioTrackOption(id="en", label="English (Original)", language="en", is_original=True)],
    qualities=[QualityOption(label="360p", height=360), QualityOption(label="720p", height=720)],
    formats=["mp4", "webm", "mp3"],
    subtitles=[SubtitleOption(code="en", label="English", is_auto=False)],
)
```

**Location:**
- Shared fixtures currently live at the top of `backend/tests/test_api.py`; move shared fixtures into `backend/tests/conftest.py` once additional test files are added.

## Coverage

**Requirements:** None enforced (`pytest-cov` is not listed in `backend/requirements.txt`, and no coverage thresholds exist).

**View Coverage:**
```powershell
# Not currently configured; install pytest-cov to measure coverage if needed
.\backend\.venv\Scripts\python.exe -m pytest .\backend\tests --cov=app --cov-report=term-missing
```

## Test Types

**Unit Tests:**
- Located in `backend/tests/test_api.py` (5 functions): tests YouTube URL parsing (`extract_youtube_id`), error mapping (`map_ytdlp_error`), format/track parsing (`_parse_qualities`, `_parse_audio_tracks`), FFmpeg drawtext filter generation (`_build_drawtext_filter`), and stream-copy eligibility (`_can_stream_copy`).

**Integration Tests:**
- Located in `backend/tests/test_api.py` (2 functions): uses FastAPI `TestClient(app)` against a real temporary SQLite DB to test auth signup/login/Google fallback, paywall middleware (`402`), checkout + simulated webhook subscription extension, `/api/clip` + `/api/status/{job_id}`, `/api/history` after plan expiry, and `/api/admin/*` RBAC (`403` vs `200`).
- **Missing integration coverage:** `backend/app/processor.py` (`process_clip_job`, `_run_ffmpeg_trim_sync`, `_create_zip_bundle_sync`), `backend/app/cleanup.py` (`cleanup_expired_files_once`), `backend/app/queue_manager.py` (Redis mode), `/api/download/*` endpoints, and Razorpay/Stripe HMAC webhook signature verification in `backend/app/billing.py` are untested.

**E2E Tests:**
- Not used (no Playwright, Cypress, or Vitest browser tests exist for `frontend/`).

## Common Patterns

**Async & Middleware Testing:**
Wrap FastAPI `TestClient(app)` in a `with` block to initialize `lifespan` (DB seeding, queue worker, cleanup loop) and pass Bearer tokens in headers (`backend/tests/test_api.py`):

```python
with TestClient(app) as client:
    signup_res = client.post(
        "/api/auth/signup",
        json={"email": "creator@example.com", "password": "secret123", "name": "Creator"},
    )
    token = signup_res.json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}
```

**Error Testing:**
Use `pytest.raises(HTTPException) as exc:` for direct function tests and inspect `exc.value.status_code`, or assert `res.status_code` and `res.json()["detail"]` on `TestClient` responses (`backend/tests/test_api.py`):

```python
with pytest.raises(HTTPException) as exc:
    extract_youtube_id("https://vimeo.com/123456")
assert exc.value.status_code == 400
```

---

*Testing analysis: 2026-12-16*
