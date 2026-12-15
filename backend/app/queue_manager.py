import asyncio
import json
import logging
from datetime import datetime, timedelta, timezone
from typing import Awaitable, Callable

from redis import asyncio as aioredis

from app.config import settings
from app.models import ClipRequest, JobStatusResponse

logger = logging.getLogger("cliper.queue")


class JobQueueManager:
    """Manages clip jobs using Redis when configured, with automatic in-memory fallback."""

    def __init__(self) -> None:
        self._jobs: dict[str, JobStatusResponse] = {}
        self._queue: asyncio.Queue[tuple[str, ClipRequest]] | None = None
        self._redis: aioredis.Redis | None = None
        self._worker_task: asyncio.Task | None = None
        self._processor_fn: Callable[[str, ClipRequest], Awaitable[None]] | None = None

    async def start(self, processor_fn: Callable[[str, ClipRequest], Awaitable[None]]) -> None:
        self._processor_fn = processor_fn
        self._queue = asyncio.Queue()
        if settings.redis_url:
            try:
                client = aioredis.from_url(settings.redis_url, decode_responses=True)
                await client.ping()
                self._redis = client
                logger.info("Connected to Redis job store at %s", settings.redis_url)
            except Exception as exc:
                logger.warning("Redis unavailable (%s); falling back to in-memory queue.", exc)
                self._redis = None
        self._worker_task = asyncio.create_task(self._worker_loop(), name="cliper-job-worker")

    async def stop(self) -> None:
        if self._worker_task:
            self._worker_task.cancel()
            try:
                await self._worker_task
            except asyncio.CancelledError:
                pass
        if self._redis:
            await self._redis.aclose()

    async def create_job(self, job_id: str, request: ClipRequest, video_title: str, video_id: str) -> JobStatusResponse:
        now = datetime.now(timezone.utc)
        expires = now + timedelta(minutes=settings.file_ttl_minutes)
        job = JobStatusResponse(
            job_id=job_id,
            status="queued",
            progress=5,
            message="Clip job queued...",
            video_title=video_title,
            video_id=video_id,
            format=request.format,
            quality=request.quality,
            aspect_ratio=request.aspect_ratio,
            created_at=now.isoformat(),
            expires_at=expires.isoformat(),
            results=[],
        )
        await self.save_job(job)
        if self._queue is None:
            self._queue = asyncio.Queue()
        await self._queue.put((job_id, request))
        return job

    async def save_job(self, job: JobStatusResponse) -> None:
        self._jobs[job.job_id] = job
        if self._redis:
            ttl_seconds = max(300, settings.file_ttl_minutes * 60 + 300)
            await self._redis.set(f"cliper:job:{job.job_id}", job.model_dump_json(), ex=ttl_seconds)

    async def get_job(self, job_id: str) -> JobStatusResponse | None:
        if job_id in self._jobs:
            return self._jobs[job_id]
        if self._redis:
            raw = await self._redis.get(f"cliper:job:{job_id}")
            if raw:
                job = JobStatusResponse.model_validate(json.loads(raw))
                self._jobs[job_id] = job
                return job
        return None

    async def delete_job(self, job_id: str) -> None:
        self._jobs.pop(job_id, None)
        if self._redis:
            await self._redis.delete(f"cliper:job:{job_id}")

    async def _worker_loop(self) -> None:
        assert self._queue is not None
        while True:
            job_id, request = await self._queue.get()
            try:
                if self._processor_fn:
                    await self._processor_fn(job_id, request)
            except Exception as exc:
                logger.exception("Unhandled error processing job %s: %s", job_id, exc)
                job = await self.get_job(job_id)
                if job:
                    job.status = "failed"
                    job.progress = 100
                    job.error = str(exc)
                    job.message = "Clip processing failed."
                    await self.save_job(job)
            finally:
                self._queue.task_done()


queue_manager = JobQueueManager()
