import asyncio
import logging
import shutil
import time

from app.config import settings
from app.queue_manager import queue_manager

logger = logging.getLogger("cliper.cleanup")


async def cleanup_expired_files_once() -> int:
    """Delete temporary clip directories older than settings.file_ttl_minutes."""
    cutoff = time.time() - (settings.file_ttl_minutes * 60)
    removed = 0
    if not settings.temp_dir.exists():
        return 0

    for item in settings.temp_dir.iterdir():
        if not item.is_dir():
            continue
        if item.name == "_source_cache":
            for cached in item.iterdir():
                if not cached.is_dir():
                    continue
                try:
                    if cached.stat().st_mtime < cutoff:
                        shutil.rmtree(cached, ignore_errors=True)
                        removed += 1
                except Exception as exc:
                    logger.warning("Failed to clean cached source %s: %s", cached, exc)
            continue
        try:
            mtime = item.stat().st_mtime
            if mtime < cutoff:
                shutil.rmtree(item, ignore_errors=True)
                await queue_manager.delete_job(item.name)
                removed += 1
        except Exception as exc:
            logger.warning("Failed to clean temp dir %s: %s", item, exc)

    if removed:
        logger.info("Cleaned up %d expired clip directory(ies).", removed)
    return removed


async def run_cleanup_loop() -> None:
    while True:
        try:
            await cleanup_expired_files_once()
        except Exception as exc:
            logger.warning("Cleanup loop error: %s", exc)
        await asyncio.sleep(settings.cleanup_interval_seconds)
