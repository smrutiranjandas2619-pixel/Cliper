import asyncio
import gc
import hashlib
import json
import logging
import os
import re
import shutil
import subprocess
import time
import zipfile
from functools import lru_cache
from pathlib import Path
from typing import Any, Callable

from yt_dlp.utils import DownloadError, download_range_func

from app.config import settings
from app.db import get_conn
from app.models import ClipFileResult, ClipRequest
from app.queue_manager import queue_manager
from app.youtube import extract_info_with_fallback, map_ytdlp_error, resolve_media_target

logger = logging.getLogger("cliper.processor")

QUALITY_TO_HEIGHT = {
    "360p": 360,
    "480p": 480,
    "720p": 720,
    "1080p": 1080,
    "1440p": 1440,
    "4K": 2160,
}

FONT_CANDIDATES = [
    r"C:\Windows\Fonts\arial.ttf",
    r"C:\Windows\Fonts\segoeui.ttf",
    "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
    "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf",
]

def _detect_low_memory_container() -> bool:
    """Detect constrained container RAM (<= 1.2 GB, e.g. Render 512 MB free tier)."""
    for cg_path in (
        "/sys/fs/cgroup/memory.max",
        "/sys/fs/cgroup/memory/memory.limit_in_bytes",
    ):
        try:
            raw = Path(cg_path).read_text(encoding="utf-8").strip()
            if raw.isdigit() and int(raw) <= 1_288_490_188:
                return True
        except OSError:
            continue
    return False


LOW_MEMORY_MODE = _detect_low_memory_container()
MAX_PARALLEL_FFMPEG = 1 if LOW_MEMORY_MODE else max(2, min(4, os.cpu_count() or 2))


def _slugify(value: str) -> str:
    cleaned = re.sub(r"[^A-Za-z0-9_-]+", "_", value).strip("_")
    return cleaned[:48] or "cliper_clip"


def _resolve_font_file() -> str | None:
    for candidate in FONT_CANDIDATES:
        if Path(candidate).exists():
            return candidate.replace("\\", "/").replace(":", r"\:")
    return None


def _escape_drawtext(text: str) -> str:
    cleaned = text.strip().replace("\r\n", " ").replace("\n", " ")
    cleaned = cleaned.replace("'", "\u2019")
    cleaned = cleaned.replace("\\", "\\\\")
    cleaned = cleaned.replace(":", r"\:")
    cleaned = cleaned.replace("%", r"\%")
    cleaned = cleaned.replace(",", r"\,")
    return cleaned


def _build_drawtext_filter(
    text: str | None,
    position: str,
    style: str,
    size: str,
) -> str | None:
    if not text or not text.strip():
        return None

    escaped = _escape_drawtext(text)
    font_size_expr = {
        "sm": "max(18\\,h*0.035)",
        "md": "max(24\\,h*0.048)",
        "lg": "max(32\\,h*0.065)",
    }.get(size, "max(24\\,h*0.048)")

    y_expr = {
        "top": "h*0.08",
        "center": "(h-text_h)/2",
        "bottom": "h-text_h-h*0.08",
    }.get(position, "h-text_h-h*0.08")

    parts = []
    font_file = _resolve_font_file()
    if font_file:
        parts.append(f"fontfile='{font_file}'")

    parts.extend(
        [
            f"text='{escaped}'",
            f"fontsize={font_size_expr}",
            "x=(w-text_w)/2",
            f"y={y_expr}",
        ]
    )

    if style == "box":
        parts.extend(["fontcolor=white", "box=1", "boxcolor=black@0.68", "boxborderw=14"])
    elif style == "yellow":
        parts.extend(
            [
                "fontcolor=#FACC15",
                "borderw=3",
                "bordercolor=black@0.85",
                "shadowcolor=black@0.65",
                "shadowx=2",
                "shadowy=2",
            ]
        )
    else:
        parts.extend(
            [
                "fontcolor=white",
                "borderw=2",
                "bordercolor=black@0.75",
                "shadowcolor=black@0.7",
                "shadowx=2",
                "shadowy=2",
            ]
        )

    return "drawtext=" + ":".join(parts)


@lru_cache(maxsize=1)
def _detect_fast_h264_encoder() -> list[str]:
    """Probe hardware H.264 encoders once; fall back to ultrafast libx264."""
    candidates = [
        ("h264_nvenc", ["-c:v", "h264_nvenc", "-preset", "p1", "-cq", "23"]),
        ("h264_qsv", ["-c:v", "h264_qsv", "-preset", "veryfast", "-global_quality", "23"]),
        ("h264_amf", ["-c:v", "h264_amf", "-quality", "speed", "-rc", "cqp", "-qp_i", "24", "-qp_p", "26"]),
    ]
    for encoder_name, flags in candidates:
        test_cmd = [
            "ffmpeg",
            "-v",
            "error",
            "-f",
            "lavfi",
            "-i",
            "color=c=black:s=128x128:d=0.1",
            "-frames:v",
            "1",
            *flags,
            "-f",
            "null",
            "-",
        ]
        try:
            res = subprocess.run(test_cmd, capture_output=True, timeout=5, check=False)
            if res.returncode == 0:
                logger.info("Using hardware H.264 encoder: %s", encoder_name)
                return flags
        except Exception:
            continue

    logger.info("Using CPU libx264 ultrafast encoder")
    return ["-c:v", "libx264", "-preset", "ultrafast", "-crf", "23", "-pix_fmt", "yuv420p"]


def _probe_codecs_sync(input_path: Path) -> tuple[str | None, str | None]:
    """Return (video_codec, audio_codec) using ffprobe."""
    cmd = [
        "ffprobe",
        "-v",
        "error",
        "-show_entries",
        "stream=codec_type,codec_name",
        "-of",
        "json",
        str(input_path),
    ]
    proc = subprocess.run(cmd, capture_output=True, text=True, check=False)
    if proc.returncode != 0:
        return None, None
    try:
        data = json.loads(proc.stdout)
    except Exception:
        return None, None

    vcodec = None
    acodec = None
    for stream in data.get("streams", []):
        stype = stream.get("codec_type")
        cname = (stream.get("codec_name") or "").lower()
        if stype == "video" and not vcodec:
            vcodec = cname
        elif stype == "audio" and not acodec:
            acodec = cname
    return vcodec, acodec


def _probe_duration_sync(input_path: Path) -> float | None:
    """Return probed media duration in seconds, or None if unavailable."""
    cmd = [
        "ffprobe",
        "-v",
        "error",
        "-show_entries",
        "format=duration",
        "-of",
        "default=noprint_wrappers=1:nokey=1",
        str(input_path),
    ]
    proc = subprocess.run(cmd, capture_output=True, text=True, check=False)
    if proc.returncode != 0:
        return None
    try:
        val = float((proc.stdout or "").strip())
        return val if val > 0 else None
    except ValueError:
        return None


def _build_format_selector(request: ClipRequest) -> str:
    """Build a yt-dlp format selector favoring stream-copy-ready codecs for speed."""
    lang = request.audio_language.strip().lower()
    if lang and lang != "original":
        audio_filter = f"bestaudio[language^={lang}]/bestaudio"
    else:
        audio_filter = "bestaudio"

    if request.format == "mp3":
        return f"{audio_filter}/best"

    max_h = QUALITY_TO_HEIGHT.get(request.quality, 1080)
    if request.format == "webm":
        return (
            f"bestvideo[height<={max_h}][ext=webm]+{audio_filter}[ext=webm]/"
            f"bestvideo[height<={max_h}]+{audio_filter}/best[height<={max_h}]/best"
        )

    # Prefer avc1 (H.264) + m4a for zero-reencode stream copy; avoid slow AV1 CPU decode when possible
    return (
        f"bestvideo[height<={max_h}][vcodec^=avc1][ext=mp4]+{audio_filter}[ext=m4a]/"
        f"bestvideo[height<={max_h}][vcodec^=vp9]+{audio_filter}/"
        f"bestvideo[height<={max_h}][vcodec!^=av01][ext=mp4]+{audio_filter}[ext=m4a]/"
        f"bestvideo[height<={max_h}][vcodec!^=av01]+{audio_filter}/"
        f"bestvideo[height<={max_h}]+{audio_filter}/best[height<={max_h}]/best"
    )


def _download_media_sync(
    canonical_url: str,
    out_template: str,
    format_selector: str,
    start_s: float | None,
    end_s: float | None,
    subtitle_lang: str | None,
    use_range_download: bool,
    on_progress: Callable[[float, str], None] | None = None,
    is_youtube: bool = True,
) -> dict[str, Any]:
    """Download either the full video (faster for large multi-clip splits) or a targeted range."""
    pad_start = 0.0
    pad_end = 0.0
    last_emit = [0.0]

    def _hook(d: dict[str, Any]) -> None:
        if d.get("status") != "downloading":
            return
        total = d.get("total_bytes") or d.get("total_bytes_estimate") or 0
        downloaded = d.get("downloaded_bytes") or 0
        effective_bytes = max(total, downloaded)

        if effective_bytes > 0:
            try:
                free_bytes = shutil.disk_usage(settings.temp_dir).free
            except OSError:
                free_bytes = 0
            # Abort early before hitting free-tier 512 MB RAM OOM or exhausting temp storage (works even for HLS without total_bytes)
            if LOW_MEMORY_MODE and (
                effective_bytes > 1_800_000_000
                or (free_bytes and effective_bytes > max(0, free_bytes - 300_000_000))
            ):
                tot_gb = effective_bytes / (1024 * 1024 * 1024)
                err = RuntimeError(
                    f"Source download reached {tot_gb:.1f} GB, which exceeds this server's 512 MB free-tier memory/temp limit. "
                    "Click 'First 20' (or export <= 45 min total), or switch to 360p / 480p / MP3."
                )
                setattr(err, "_abort_retry", True)
                raise err

        if not on_progress:
            return
        now = time.monotonic()
        if now - last_emit[0] < 0.8:
            return
        speed = d.get("speed") or 0
        frag_idx = d.get("fragment_index") or 0
        frag_cnt = d.get("fragment_count") or 0
        if total > 0:
            ratio = min(1.0, max(0.0, downloaded / total))
            dl_mb = downloaded / (1024 * 1024)
            tot_mb = total / (1024 * 1024)
            spd_mb = speed / (1024 * 1024) if speed else 0.0
            msg = f"Downloading video: {ratio * 100:.0f}% ({dl_mb:.0f} / {tot_mb:.0f} MB at {spd_mb:.1f} MB/s)..."
            last_emit[0] = now
            on_progress(ratio, msg)
        elif frag_cnt > 0:
            ratio = min(1.0, max(0.0, frag_idx / frag_cnt))
            dl_mb = downloaded / (1024 * 1024)
            spd_mb = speed / (1024 * 1024) if speed else 0.0
            msg = f"Downloading fragments: {frag_idx}/{frag_cnt} ({dl_mb:.0f} MB at {spd_mb:.1f} MB/s)..."
            last_emit[0] = now
            on_progress(ratio, msg)

    ydl_opts: dict[str, Any] = {
        "quiet": True,
        "no_warnings": True,
        "noplaylist": True,
        "format": format_selector,
        "outtmpl": out_template,
        "concurrent_fragment_downloads": 2 if LOW_MEMORY_MODE else 10,
        "buffersize": 65536,
        "merge_output_format": "mp4",
        "progress_hooks": [_hook],
    }

    if use_range_download and start_s is not None and end_s is not None:
        pad_start = max(0.0, start_s - 4.0)
        pad_end = end_s + 2.0
        ydl_opts["download_ranges"] = download_range_func(None, [(pad_start, pad_end)])
        # Stream-copy range cuts inside yt-dlp so 512 MB containers never re-encode twice or OOM
        ydl_opts["force_keyframes_at_cuts"] = False
        ydl_opts["merge_output_format"] = "mkv"
        if LOW_MEMORY_MODE:
            ydl_opts["external_downloader_args"] = {"ffmpeg_i": ["-threads", "1"]}

    if subtitle_lang:
        ydl_opts.update(
            {
                "writesubtitles": True,
                "writeautomaticsub": True,
                "subtitleslangs": [subtitle_lang],
                "subtitlesformat": "srt/vtt/best",
            }
        )

    info = extract_info_with_fallback(canonical_url, ydl_opts, download=True, is_youtube=is_youtube)
    return {"info": info, "pad_start": pad_start, "pad_end": pad_end}


def _aspect_crop_filter(aspect_ratio: str) -> str | None:
    if aspect_ratio == "9:16":
        return "crop='min(iw,ih*9/16)':'min(ih,iw*16/9)',scale=trunc(iw/2)*2:trunc(ih/2)*2"
    if aspect_ratio == "1:1":
        return "crop='min(iw,ih)':'min(iw,ih)',scale=trunc(iw/2)*2:trunc(ih/2)*2"
    if aspect_ratio == "16:9":
        return "crop='min(iw,ih*16/9)':'min(ih,iw*9/16)',scale=trunc(iw/2)*2:trunc(ih/2)*2"
    return None


def _can_stream_copy(
    vcodec: str | None,
    acodec: str | None,
    output_format: str,
    aspect_ratio: str,
    overlay_text: str | None,
) -> bool:
    if aspect_ratio != "original" or (overlay_text and overlay_text.strip()):
        return False
    if output_format == "mp4":
        return vcodec == "h264" and acodec in {"aac", "mp3", None}
    if output_format == "webm":
        return vcodec in {"vp9", "vp8"} and acodec in {"opus", "vorbis", None}
    return False


def _run_ffmpeg_trim_sync(
    input_path: Path,
    output_path: Path,
    relative_start: float,
    duration: float,
    output_format: str,
    aspect_ratio: str,
    overlay_text: str | None = None,
    overlay_position: str = "bottom",
    overlay_style: str = "shadow",
    overlay_size: str = "md",
    source_codecs: tuple[str | None, str | None] = (None, None),
) -> None:
    """Trim and export clip; uses instant stream-copy when no crop/text/transcode is required."""
    vcodec, acodec = source_codecs
    cmd: list[str] = [
        "ffmpeg",
        "-y",
        "-ss",
        f"{max(0.0, relative_start):.3f}",
        "-i",
        str(input_path),
        "-t",
        f"{duration:.3f}",
    ]

    if output_format == "mp3":
        cmd.extend(["-vn", "-c:a", "libmp3lame", "-b:a", "192k", str(output_path)])
    elif _can_stream_copy(vcodec, acodec, output_format, aspect_ratio, overlay_text):
        cmd.extend(["-c", "copy", "-avoid_negative_ts", "make_zero"])
        if output_format == "mp4":
            cmd.extend(["-movflags", "+faststart"])
        cmd.append(str(output_path))
    else:
        vf_parts: list[str] = []
        crop = _aspect_crop_filter(aspect_ratio)
        if crop:
            vf_parts.append(crop)
        drawtext = _build_drawtext_filter(
            text=overlay_text,
            position=overlay_position,
            style=overlay_style,
            size=overlay_size,
        )
        if drawtext:
            vf_parts.append(drawtext)

        if vf_parts:
            cmd.extend(["-vf", ",".join(vf_parts)])

        if output_format == "webm":
            cmd.extend(
                [
                    "-c:v",
                    "libvpx-vp9",
                    "-crf",
                    "32",
                    "-b:v",
                    "0",
                    "-deadline",
                    "realtime",
                    "-cpu-used",
                    "6",
                    *(["-c:a", "copy"] if acodec in {"opus", "vorbis"} else ["-c:a", "libopus", "-b:a", "128k"]),
                ]
            )
            if LOW_MEMORY_MODE:
                cmd.extend(["-threads", "1"])
            cmd.append(str(output_path))
        else:
            # Reuse video stream if no filters and already H.264; otherwise use hardware or ultrafast x264
            if not vf_parts and vcodec == "h264":
                video_flags = ["-c:v", "copy"]
            else:
                video_flags = _detect_fast_h264_encoder()
            audio_flags = ["-c:a", "copy"] if acodec == "aac" else ["-c:a", "aac", "-b:a", "192k"]
            cmd.extend([*video_flags, *audio_flags, "-movflags", "+faststart"])
            if LOW_MEMORY_MODE:
                cmd.extend(["-threads", "1"])
            cmd.append(str(output_path))

    proc = subprocess.run(cmd, capture_output=True, text=True, check=False)
    if proc.returncode != 0:
        raise RuntimeError(f"FFmpeg failed ({proc.returncode}): {proc.stderr[-500:]}")


def _find_downloaded_media(segment_dir: Path) -> Path | None:
    for candidate in segment_dir.iterdir():
        if candidate.is_file() and candidate.suffix.lower() not in {".srt", ".vtt", ".part", ".ytdl"}:
            return candidate
    return None


def _find_subtitle_file(segment_dir: Path) -> Path | None:
    for ext in (".srt", ".vtt"):
        for candidate in segment_dir.glob(f"*{ext}"):
            return candidate
    return None


def _create_zip_bundle_sync(zip_path: Path, clip_paths: list[tuple[Path, str]]) -> None:
    with zipfile.ZipFile(zip_path, "w", compression=zipfile.ZIP_STORED) as zf:
        for path, arcname in clip_paths:
            if path.exists():
                zf.write(path, arcname=arcname)


def _group_segments_into_windows(
    segments: list[Any],
    gap_seconds: float = 20.0,
    max_window_seconds: float = 900.0,
) -> list[tuple[float, float, list[tuple[int, Any]]]]:
    """Merge nearby segments into bounded download windows so sparse/batch cuts avoid giant temp files."""
    indexed = sorted(enumerate(segments), key=lambda item: (item[1].start_seconds, item[1].end_seconds))
    windows: list[tuple[float, float, list[tuple[int, Any]]]] = []
    for idx, seg in indexed:
        if (
            not windows
            or seg.start_seconds > windows[-1][1] + gap_seconds
            or (max(windows[-1][1], seg.end_seconds) - windows[-1][0]) > max_window_seconds
        ):
            windows.append((seg.start_seconds, seg.end_seconds, [(idx, seg)]))
        else:
            win_start, win_end, items = windows[-1]
            items.append((idx, seg))
            windows[-1] = (win_start, max(win_end, seg.end_seconds), items)
    return windows


def _source_cache_dir() -> Path:
    cache_root = settings.temp_dir / "_source_cache"
    cache_root.mkdir(parents=True, exist_ok=True)
    return cache_root


def _build_source_cache_key(canonical_url: str, format_selector: str, subtitle_lang: str | None) -> str:
    raw = f"{canonical_url}|{format_selector}|{subtitle_lang or ''}"
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()[:20]


def _get_cached_source(cache_key: str) -> tuple[Path, Path | None] | None:
    entry = _source_cache_dir() / cache_key
    if not entry.is_dir():
        return None
    cutoff = time.time() - (settings.file_ttl_minutes * 60)
    try:
        if entry.stat().st_mtime < cutoff:
            shutil.rmtree(entry, ignore_errors=True)
            return None
        media = _find_downloaded_media(entry)
        if not media or not media.exists():
            return None
        os.utime(entry, None)
        return media, _find_subtitle_file(entry)
    except OSError:
        return None


def _store_cached_source(cache_key: str, source_dir: Path) -> None:
    """Persist a full source download cleanly if size and free disk space stay within container bounds."""
    media = _find_downloaded_media(source_dir)
    if not media or not media.exists():
        return
    max_cache_bytes = (600 if LOW_MEMORY_MODE else 2048) * 1024 * 1024
    try:
        size = media.stat().st_size
        free_bytes = shutil.disk_usage(settings.temp_dir).free
        if size > max_cache_bytes or free_bytes < (size + 512 * 1024 * 1024):
            return
        cache_root = _source_cache_dir()
        target = cache_root / cache_key
        if target.exists():
            os.utime(target, None)
            return
        existing = sorted(
            (p for p in cache_root.iterdir() if p.is_dir()),
            key=lambda p: p.stat().st_mtime,
        )
        while len(existing) >= 2:
            shutil.rmtree(existing.pop(0), ignore_errors=True)
        shutil.move(str(source_dir), str(target))
    except OSError as exc:
        logger.debug("Skipping source cache store: %s", exc)


async def process_clip_job(job_id: str, request: ClipRequest) -> None:
    job = await queue_manager.get_job(job_id)
    if not job:
        return

    job_dir = settings.temp_dir / job_id
    job_dir.mkdir(parents=True, exist_ok=True)

    canonical_url, video_id, is_youtube, _, platform_label = resolve_media_target(request.url)
    format_selector = _build_format_selector(request)
    total_segments = len(request.segments)
    safe_title = _slugify(job.video_title or video_id)
    subtitle_lang = request.subtitle_language if request.include_subtitles else None
    cache_key = _build_source_cache_key(canonical_url, format_selector, subtitle_lang)

    async def _slice_from_source(
        source_file: Path,
        pad_start: float,
        indexed_segments: list[tuple[int, Any]],
        shared_sub_url: str | None,
        source_codecs: tuple[str | None, str | None],
        base_pct: int,
        span_pct: int,
    ) -> list[tuple[int, ClipFileResult, tuple[Path, str]]]:
        sem = asyncio.Semaphore(MAX_PARALLEL_FFMPEG)
        completed_local = 0
        progress_lock = asyncio.Lock()
        count_local = len(indexed_segments)

        async def _process_one(idx: int, segment) -> tuple[int, ClipFileResult, tuple[Path, str]]:
            nonlocal completed_local
            async with sem:
                clip_duration = segment.end_seconds - segment.start_seconds
                relative_start = max(0.0, segment.start_seconds - pad_start)
                safe_label = _slugify(segment.label)
                out_filename = f"{safe_title}_{safe_label}.{request.format}"
                out_path = job_dir / f"clip_{idx}_{out_filename}"

                await asyncio.to_thread(
                    _run_ffmpeg_trim_sync,
                    source_file,
                    out_path,
                    relative_start,
                    clip_duration,
                    request.format,
                    request.aspect_ratio,
                    request.overlay_text,
                    request.overlay_position,
                    request.overlay_style,
                    request.overlay_size,
                    source_codecs,
                )

                async with progress_lock:
                    completed_local += 1
                    pct = base_pct + int((completed_local / max(1, count_local)) * span_pct)
                    job.progress = min(96, pct)
                    job.message = f"Processed clip {completed_local}/{count_local}..."
                    await queue_manager.save_job(job)

                result = ClipFileResult(
                    index=idx,
                    label=segment.label,
                    filename=out_filename,
                    file_size_bytes=out_path.stat().st_size,
                    duration_seconds=round(clip_duration, 2),
                    download_url=f"/api/download/{job_id}?index={idx}",
                    preview_url=f"/api/download/{job_id}?index={idx}&preview=1",
                    subtitle_url=shared_sub_url if idx == 0 else None,
                )
                return idx, result, (out_path, out_filename)

        return list(await asyncio.gather(*(_process_one(idx, seg) for idx, seg in indexed_segments)))

    try:
        max_win_s = 360.0 if LOW_MEMORY_MODE else 900.0
        windows = _group_segments_into_windows(request.segments, gap_seconds=20.0, max_window_seconds=max_win_s)
        covered_seconds = sum(w_end - w_start for w_start, w_end, _ in windows)
        cached = _get_cached_source(cache_key)
        use_full_download = cached is not None or len(windows) > 24 or covered_seconds > 3600

        ordered_results: list[ClipFileResult | None] = [None] * total_segments
        ordered_files: list[tuple[Path, str] | None] = [None] * total_segments

        if use_full_download:
            shared_dir = job_dir / "shared"
            used_cache = cached is not None

            if cached is not None:
                source_file, sub_file = cached
                job.status = "trimming"
                job.progress = 28
                job.message = f"Using cached video for {total_segments} clip(s)..."
                await queue_manager.save_job(job)
            else:
                shared_dir.mkdir(parents=True, exist_ok=True)
                job.status = "fetching"
                job.progress = 12
                job.message = f"Downloading source video once for {total_segments} clips..."
                await queue_manager.save_job(job)

                loop = asyncio.get_running_loop()

                def _emit_dl_progress(ratio: float, msg: str) -> None:
                    pct = 8 + int(ratio * 20)

                    async def _update() -> None:
                        if job.status == "fetching":
                            job.progress = max(job.progress, min(28, pct))
                            job.message = msg
                            await queue_manager.save_job(job)

                    asyncio.run_coroutine_threadsafe(_update(), loop)

                try:
                    await asyncio.to_thread(
                        _download_media_sync,
                        canonical_url,
                        str(shared_dir / "source.%(ext)s"),
                        format_selector,
                        None,
                        None,
                        subtitle_lang,
                        False,
                        _emit_dl_progress,
                        is_youtube,
                    )
                except DownloadError as exc:
                    mapped = map_ytdlp_error(exc, source_label=platform_label)
                    raise RuntimeError(mapped.detail) from exc

                source_file = _find_downloaded_media(shared_dir)
                if not source_file:
                    raise RuntimeError("Failed to download video stream for clipping.")
                sub_file = _find_subtitle_file(shared_dir)

            source_codecs = await asyncio.to_thread(_probe_codecs_sync, source_file)

            shared_sub_url: str | None = None
            if sub_file and sub_file.exists():
                target_sub = job_dir / f"subtitle_0{sub_file.suffix}"
                shutil.copy2(sub_file, target_sub) if used_cache else sub_file.replace(target_sub)
                shared_sub_url = f"/api/download/{job_id}/subtitle?index=0"

            fast_copy = _can_stream_copy(
                source_codecs[0],
                source_codecs[1],
                request.format,
                request.aspect_ratio,
                request.overlay_text,
            )
            job.status = "trimming" if fast_copy else "encoding"
            job.progress = 30
            job.message = (
                f"Fast-splitting {total_segments} clips (stream copy)..."
                if fast_copy
                else f"Encoding {total_segments} clips across {MAX_PARALLEL_FFMPEG} parallel worker(s)..."
            )
            await queue_manager.save_job(job)

            indexed_all = list(enumerate(request.segments))
            sliced = await _slice_from_source(
                source_file=source_file,
                pad_start=0.0,
                indexed_segments=indexed_all,
                shared_sub_url=shared_sub_url,
                source_codecs=source_codecs,
                base_pct=30,
                span_pct=65,
            )
            for idx, res, file_pair in sliced:
                ordered_results[idx] = res
                ordered_files[idx] = file_pair

            if not used_cache and shared_dir.exists():
                _store_cached_source(cache_key, shared_dir)
        else:
            # Smart range path: download only compact merged windows instead of multi-hour full files
            num_windows = len(windows)
            for w_idx, (win_start, win_end, win_items) in enumerate(windows):
                win_dir = job_dir / f"win_{w_idx}"
                win_dir.mkdir(parents=True, exist_ok=True)
                base_progress = int((w_idx / num_windows) * 85)
                next_progress = int(((w_idx + 1) / num_windows) * 85)

                job.status = "fetching"
                job.progress = min(90, base_progress + 8)
                job.message = (
                    f"Fetching range {w_idx + 1}/{num_windows} ({len(win_items)} clip(s))..."
                    if num_windows > 1
                    else f"Fetching stream range for {len(win_items)} clip(s)..."
                )
                await queue_manager.save_job(job)

                include_first_sub = bool(subtitle_lang and any(idx == 0 for idx, _ in win_items))
                try:
                    dl_res = await asyncio.to_thread(
                        _download_media_sync,
                        canonical_url,
                        str(win_dir / "source.%(ext)s"),
                        format_selector,
                        win_start,
                        win_end,
                        subtitle_lang if include_first_sub else None,
                        True,
                        None,
                        is_youtube,
                    )
                except DownloadError as exc:
                    mapped = map_ytdlp_error(exc, source_label=platform_label)
                    raise RuntimeError(mapped.detail) from exc

                source_file = _find_downloaded_media(win_dir)
                if not source_file:
                    raise RuntimeError("Failed to download video stream for clipping.")

                pad_start = float(dl_res["pad_start"])
                pad_end = float(dl_res.get("pad_end") or 0.0)
                if pad_start > 0 and pad_end > pad_start:
                    probed_dur = await asyncio.to_thread(_probe_duration_sync, source_file)
                    if probed_dur:
                        extra_front = min(4.0, max(0.0, probed_dur - (pad_end - pad_start)))
                        pad_start = max(0.0, pad_start - extra_front)
                source_codecs = await asyncio.to_thread(_probe_codecs_sync, source_file)

                sub_url = None
                sub_file = _find_subtitle_file(win_dir)
                if include_first_sub and sub_file and sub_file.exists():
                    target_sub = job_dir / f"subtitle_0{sub_file.suffix}"
                    sub_file.replace(target_sub)
                    sub_url = f"/api/download/{job_id}/subtitle?index=0"

                fast_copy = _can_stream_copy(
                    source_codecs[0],
                    source_codecs[1],
                    request.format,
                    request.aspect_ratio,
                    request.overlay_text,
                )
                job.status = "trimming" if fast_copy else "encoding"
                job.progress = min(94, base_progress + max(4, int((next_progress - base_progress) * 0.4)))
                job.message = (
                    f"Fast-trimming {len(win_items)} clip(s) (stream copy)..."
                    if fast_copy
                    else f"Encoding {len(win_items)} clip(s) to {request.format.upper()}..."
                )
                await queue_manager.save_job(job)

                sliced = await _slice_from_source(
                    source_file=source_file,
                    pad_start=pad_start,
                    indexed_segments=win_items,
                    shared_sub_url=sub_url,
                    source_codecs=source_codecs,
                    base_pct=job.progress,
                    span_pct=max(5, next_progress - job.progress),
                )
                for idx, res, file_pair in sliced:
                    ordered_results[idx] = res
                    ordered_files[idx] = file_pair

                shutil.rmtree(win_dir, ignore_errors=True)
                gc.collect()

        results = [r for r in ordered_results if r is not None]
        created_files = [f for f in ordered_files if f is not None]

        if len(created_files) > 1:
            zip_path = job_dir / f"bundle_{safe_title}_clips.zip"
            await asyncio.to_thread(_create_zip_bundle_sync, zip_path, created_files)
            job.zip_download_url = f"/api/download/{job_id}/zip"

        job.status = "completed"
        job.progress = 100
        job.message = (
            f"All {len(results)} clips are ready to preview and download!"
            if len(results) > 1
            else "Your clip is ready to preview and download!"
        )
        job.results = results
        await queue_manager.save_job(job)

        with get_conn() as conn:
            conn.execute(
                """
                UPDATE clip_history
                SET results_json = ?, zip_download_url = ?
                WHERE job_id = ?
                """,
                (
                    json.dumps([r.model_dump() for r in results]),
                    job.zip_download_url,
                    job_id,
                ),
            )

    except Exception as exc:
        logger.exception("Clip job %s failed: %s", job_id, exc)
        job.status = "failed"
        job.progress = 100
        job.error = str(exc)
        job.message = str(exc)
        await queue_manager.save_job(job)
    finally:
        shutil.rmtree(job_dir / "shared", ignore_errors=True)
        gc.collect()
