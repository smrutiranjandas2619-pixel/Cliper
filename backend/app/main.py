import asyncio
import logging
import uuid
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any

from fastapi import APIRouter, Depends, FastAPI, HTTPException, Query, Request, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse

from app.admin import admin_router
from app.auth import (
    auth_router,
    get_current_user,
    get_optional_user,
    require_active_subscription,
)
from app.billing import billing_router
from app.cleanup import run_cleanup_loop
from app.config import settings
from app.db import (
    get_clip_owner,
    get_subscription_summary,
    get_user_clip_history,
    increment_daily_usage,
    init_db,
    mark_clip_downloaded,
    upsert_clip_history,
)
from app.models import JobStatusResponse, VideoInfoRequest, VideoInfoResponse, ClipRequest
from app.processor import process_clip_job
from app.queue_manager import queue_manager
from app.youtube import fetch_video_info

logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(name)s: %(message)s")

MEDIA_TYPES = {
    ".mp4": "video/mp4",
    ".webm": "video/webm",
    ".mp3": "audio/mpeg",
    ".srt": "application/x-subrip",
    ".vtt": "text/vtt",
}

PAID_PROTECTED_PREFIXES = (
    "/clip",
    "/api/clip",
    "/status",
    "/api/status",
    "/download",
    "/api/download",
)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    init_db()
    await queue_manager.start(process_clip_job)
    cleanup_task = asyncio.create_task(run_cleanup_loop(), name="cliper-cleanup-loop")
    try:
        yield
    finally:
        cleanup_task.cancel()
        try:
            await cleanup_task
        except asyncio.CancelledError:
            pass
        await queue_manager.stop()


app = FastAPI(title=settings.app_name, version="2.0.0", lifespan=lifespan)

origins = [origin.strip() for origin in settings.cors_origins.split(",") if origin.strip()]
app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.middleware("http")
async def subscription_guard_middleware(request: Request, call_next):
    """Block /clip, /status, and /download for any user without an active, unexpired subscription."""
    path = request.url.path
    if request.method != "OPTIONS" and any(
        path == p or path.startswith(f"{p}/") for p in PAID_PROTECTED_PREFIXES
    ):
        user = get_optional_user(request)
        if not user:
            return JSONResponse(
                status_code=status.HTTP_402_PAYMENT_REQUIRED,
                content={"detail": "Subscription required. Please sign in and choose a plan to continue."},
            )
        sub = get_subscription_summary(user["id"])
        request.state.subscription = sub
        if not sub["has_active_plan"]:
            detail = (
                "Subscription required: your plan has expired. Please renew to continue."
                if sub["status"] == "expired"
                else "Subscription required. Please choose a plan to continue."
            )
            return JSONResponse(
                status_code=status.HTTP_402_PAYMENT_REQUIRED,
                content={"detail": detail},
            )
    return await call_next(request)


router = APIRouter()


@router.get("/health")
async def health_check():
    return {
        "status": "ok",
        "ttl_minutes": settings.file_ttl_minutes,
        "redis_connected": queue_manager._redis is not None,
    }


@router.post("/info", response_model=VideoInfoResponse)
async def get_video_info(payload: VideoInfoRequest):
    """Open preview endpoint so visitors can inspect video thumbnail, title, duration, and formats."""
    return await fetch_video_info(payload.url)


@router.get("/history")
async def list_my_history(user: dict[str, Any] = Depends(get_current_user)):
    """Keep user clip history accessible even if their plan has expired."""
    return {"history": get_user_clip_history(user["id"])}


@router.post("/clip", response_model=JobStatusResponse, status_code=status.HTTP_202_ACCEPTED)
async def create_clip_job(
    payload: ClipRequest,
    ctx: dict[str, Any] = Depends(require_active_subscription),
):
    user = ctx["user"]
    sub = ctx["subscription"]

    if not payload.confirmed_rights:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Please confirm that you own or have permission to clip this content.",
        )

    if (
        settings.max_clips_per_batch is not None
        and settings.max_clips_per_batch > 0
        and len(payload.segments) > settings.max_clips_per_batch
    ):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Maximum {settings.max_clips_per_batch} clips per batch allowed.",
        )

    daily_limit = sub["daily_clip_limit"]
    if sub["clips_used_today"] + len(payload.segments) > daily_limit:
        remaining = max(0, daily_limit - sub["clips_used_today"])
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=(
                f"Fair-use daily cap reached ({daily_limit} clips/day). "
                f"You have {remaining} clip(s) remaining today."
            ),
        )

    info = await fetch_video_info(payload.url)
    max_dur = sub["max_clip_duration_seconds"]

    for seg in payload.segments:
        if seg.end_seconds > info.duration + 1:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Segment '{seg.label}' end time exceeds the video duration ({info.duration}s).",
            )
        if (seg.end_seconds - seg.start_seconds) > max_dur:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Each clip must be {max_dur // 60} minutes ({max_dur}s) or shorter under fair-use policy.",
            )

    job_id = uuid.uuid4().hex[:16]
    job = await queue_manager.create_job(
        job_id=job_id,
        request=payload,
        video_title=info.title,
        video_id=info.video_id,
    )
    increment_daily_usage(user["id"], len(payload.segments))
    upsert_clip_history(
        job_id=job_id,
        user_id=user["id"],
        video_title=info.title,
        video_id=info.video_id,
        thumbnail=info.thumbnail,
        fmt=payload.format,
        quality=payload.quality,
        aspect_ratio=payload.aspect_ratio,
        created_at=job.created_at,
        expires_at=job.expires_at,
    )
    return job


@router.get("/status/{job_id}", response_model=JobStatusResponse)
async def get_job_status(
    job_id: str,
    ctx: dict[str, Any] = Depends(require_active_subscription),
):
    user = ctx["user"]
    owner = get_clip_owner(job_id)
    if owner and owner != user["id"] and not user.get("is_admin"):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not authorized for this clip job.")

    job = await queue_manager.get_job(job_id)
    if not job:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Clip job not found or expired.",
        )
    return job


def _resolve_job_file(job_id: str, prefix: str) -> Path:
    job_dir = settings.temp_dir / job_id
    if not job_dir.exists():
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Clip file has expired and was automatically deleted.",
        )
    matches = sorted(job_dir.glob(f"{prefix}*"))
    if not matches:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Requested file not found.")
    return matches[0]


@router.get("/download/{job_id}")
async def download_clip(
    job_id: str,
    index: int = Query(default=0, ge=0),
    preview: int = Query(default=0),
    ctx: dict[str, Any] = Depends(require_active_subscription),
):
    user = ctx["user"]
    owner = get_clip_owner(job_id)
    if owner and owner != user["id"] and not user.get("is_admin"):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not authorized for this clip.")

    job = await queue_manager.get_job(job_id)
    if not job:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Clip job not found or expired.")
    if job.status != "completed":
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Clip is still processing.")

    file_path = _resolve_job_file(job_id, f"clip_{index}_")
    result_meta = next((r for r in job.results if r.index == index), None)
    download_name = result_meta.filename if result_meta else file_path.name
    media_type = MEDIA_TYPES.get(file_path.suffix.lower(), "application/octet-stream")
    disposition = "inline" if preview == 1 else "attachment"

    if preview != 1:
        mark_clip_downloaded(job_id)

    return FileResponse(
        path=file_path,
        media_type=media_type,
        filename=download_name,
        headers={"Content-Disposition": f'{disposition}; filename="{download_name}"'},
    )


@router.get("/download/{job_id}/subtitle")
async def download_subtitle(
    job_id: str,
    index: int = Query(default=0, ge=0),
    ctx: dict[str, Any] = Depends(require_active_subscription),
):
    user = ctx["user"]
    owner = get_clip_owner(job_id)
    if owner and owner != user["id"] and not user.get("is_admin"):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not authorized for this clip.")

    file_path = _resolve_job_file(job_id, f"subtitle_{index}")
    media_type = MEDIA_TYPES.get(file_path.suffix.lower(), "text/plain")
    return FileResponse(
        path=file_path,
        media_type=media_type,
        filename=f"cliper_subtitles{file_path.suffix}",
    )


@router.get("/download/{job_id}/zip")
async def download_zip_bundle(
    job_id: str,
    ctx: dict[str, Any] = Depends(require_active_subscription),
):
    user = ctx["user"]
    owner = get_clip_owner(job_id)
    if owner and owner != user["id"] and not user.get("is_admin"):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not authorized for this clip.")

    job = await queue_manager.get_job(job_id)
    if not job:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Clip job not found or expired.")
    if job.status != "completed":
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Clips are still processing.")

    zip_path = _resolve_job_file(job_id, "bundle_")
    download_name = zip_path.name.removeprefix("bundle_")
    mark_clip_downloaded(job_id)
    return FileResponse(
        path=zip_path,
        media_type="application/zip",
        filename=download_name,
        headers={"Content-Disposition": f'attachment; filename="{download_name}"'},
    )


router.include_router(auth_router)
router.include_router(billing_router)
router.include_router(admin_router)

# Expose both root endpoints (/info, /clip, /status, /download, /auth/*, /billing/*, /admin/*) and /api/* aliases
app.include_router(router)
app.include_router(router, prefix="/api")

FRONTEND_DIST = Path(__file__).resolve().parent.parent.parent / "frontend" / "dist"
API_RESERVED_PREFIXES = (
    "api",
    "docs",
    "redoc",
    "openapi.json",
    "health",
    "info",
    "clip",
    "status",
    "download",
    "auth",
    "billing",
    "admin",
    "plans",
    "history",
)


@app.get("/api")
@app.get("/api/")
async def api_root_status():
    return {
        "service": "Cliper API",
        "status": "running",
        "docs": "/docs",
    }


@app.get("/{full_path:path}")
async def serve_frontend_spa(full_path: str):
    """Serve the built React app on Windows/single-process runs when frontend/dist exists."""
    cleaned = full_path.strip("/")
    first_segment = cleaned.split("/", 1)[0].lower() if cleaned else ""
    if first_segment in API_RESERVED_PREFIXES:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Not Found")

    index_file = FRONTEND_DIST / "index.html"
    if not index_file.is_file():
        return {
            "service": "Cliper API",
            "status": "running",
            "docs": "/docs",
            "frontend_dev_url": "http://localhost:5173",
        }

    if cleaned:
        dist_root = FRONTEND_DIST.resolve()
        candidate = (FRONTEND_DIST / cleaned).resolve()
        if candidate.is_relative_to(dist_root) and candidate.is_file():
            return FileResponse(path=candidate)

    return FileResponse(path=index_file)
