import asyncio
import gc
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

    # Prefer avc1 (H.264) + m4a (AAC) so MP4 clips can use instant zero-reencode stream copy!
    return (
        f"bestvideo[height<={max_h}][vcodec^=avc1][ext=mp4]+{audio_filter}[ext=m4a]/"
        f"bestvideo[height<={max_h}][ext=mp4]+{audio_filter}[ext=m4a]/"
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
    last_emit = [0.0]

    def _hook(d: dict[str, Any]) -> None:
        if not on_progress or d.get("status") != "downloading":
            return
        now = time.monotonic()
        if now - last_emit[0] < 0.8:
            return
        total = d.get("total_bytes") or d.get("total_bytes_estimate") or 0
        downloaded = d.get("downloaded_bytes") or 0
        speed = d.get("speed") or 0
        if total > 0:
            ratio = min(1.0, max(0.0, downloaded / total))
            dl_mb = downloaded / (1024 * 1024)
            tot_mb = total / (1024 * 1024)
            spd_mb = speed / (1024 * 1024) if speed else 0.0
            msg = f"Downloading video: {ratio * 100:.0f}% ({dl_mb:.0f} / {tot_mb:.0f} MB at {spd_mb:.1f} MB/s)..."
            last_emit[0] = now
            on_progress(ratio, msg)

    ydl_opts: dict[str, Any] = {
        "quiet": True,
        "no_warnings": True,
        "noplaylist": True,
        "format": format_selector,
        "outtmpl": out_template,
        "concurrent_fragment_downloads": 2 if LOW_MEMORY_MODE else 8,
        "buffersize": 65536,
        "merge_output_format": "mp4",
        "progress_hooks": [_hook],
    }

    if use_range_download and start_s is not None and end_s is not None:
        pad_start = max(0.0, start_s - 2.0)
        pad_end = end_s + 2.0
        ydl_opts["download_ranges"] = download_range_func(None, [(pad_start, pad_end)])
        ydl_opts["force_keyframes_at_cuts"] = True
        ydl_opts["merge_output_format"] = "mkv"
        if LOW_MEMORY_MODE:
            ydl_opts["external_downloader_args"] = {"ffmpeg_i": ["-threads", "2"]}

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
    return {"info": info, "pad_start": pad_start}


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
                cmd.extend(["-threads", "2"])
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
                cmd.extend(["-threads", "2"])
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

    try:
        if total_segments > 2:
            # Fast batch path: download the video once with concurrent fragments, then slice in parallel
            shared_dir = job_dir / "shared"
            shared_dir.mkdir(parents=True, exist_ok=True)

            job.status = "fetching"
            job.progress = 12
            job.message = f"Downloading source video once for {total_segments} clips..."
            await queue_manager.save_job(job)

            subtitle_lang = request.subtitle_language if request.include_subtitles else None
            use_range = total_segments <= 4
            min_start = min(s.start_seconds for s in request.segments)
            max_end = max(s.end_seconds for s in request.segments)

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
                dl_res = await asyncio.to_thread(
                    _download_media_sync,
                    canonical_url,
                    str(shared_dir / "source.%(ext)s"),
                    format_selector,
                    min_start,
                    max_end,
                    subtitle_lang,
                    use_range,
                    _emit_dl_progress,
                    is_youtube,
                )
            except DownloadError as exc:
                mapped = map_ytdlp_error(exc, source_label=platform_label)
                raise RuntimeError(mapped.detail) from exc

            source_file = _find_downloaded_media(shared_dir)
            if not source_file:
                raise RuntimeError("Failed to download video stream for clipping.")

            pad_start = float(dl_res["pad_start"])
            source_codecs = await asyncio.to_thread(_probe_codecs_sync, source_file)

            shared_sub_url: str | None = None
            sub_file = _find_subtitle_file(shared_dir)
            if sub_file and sub_file.exists():
                target_sub = job_dir / f"subtitle_0{sub_file.suffix}"
                sub_file.replace(target_sub)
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
                f"Fast-splitting {total_segments} clips in parallel (stream copy)..."
                if fast_copy
                else f"Encoding {total_segments} clips across {MAX_PARALLEL_FFMPEG} parallel workers..."
            )
            await queue_manager.save_job(job)

            sem = asyncio.Semaphore(MAX_PARALLEL_FFMPEG)
            completed_count = 0
            progress_lock = asyncio.Lock()

            async def _process_one(idx: int, segment) -> tuple[ClipFileResult, tuple[Path, str]]:
                nonlocal completed_count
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
                        completed_count += 1
                        pct = 30 + int((completed_count / total_segments) * 65)
                        job.progress = min(96, pct)
                        job.message = f"Processed {completed_count}/{total_segments} clips..."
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
                    return result, (out_path, out_filename)

            batch_outputs = await asyncio.gather(
                *(_process_one(idx, seg) for idx, seg in enumerate(request.segments))
            )
            results = [item[0] for item in batch_outputs]
            created_files = [item[1] for item in batch_outputs]
        else:
            # Small job (1–2 clips): fetch only requested time range(s)
            results = []
            created_files = []
            for idx, segment in enumerate(request.segments):
                seg_dir = job_dir / f"seg_{idx}"
                seg_dir.mkdir(parents=True, exist_ok=True)
                base_progress = int((idx / total_segments) * 85)

                job.status = "fetching"
                job.progress = min(90, base_progress + 10)
                job.message = f"Fetching stream for {segment.label} ({idx + 1}/{total_segments})..."
                await queue_manager.save_job(job)

                subtitle_lang = request.subtitle_language if (request.include_subtitles and idx == 0) else None
                try:
                    dl_res = await asyncio.to_thread(
                        _download_media_sync,
                        canonical_url,
                        str(seg_dir / "source.%(ext)s"),
                        format_selector,
                        segment.start_seconds,
                        segment.end_seconds,
                        subtitle_lang,
                        True,
                        None,
                        is_youtube,
                    )
                except DownloadError as exc:
                    mapped = map_ytdlp_error(exc, source_label=platform_label)
                    raise RuntimeError(mapped.detail) from exc

                source_file = _find_downloaded_media(seg_dir)
                if not source_file:
                    raise RuntimeError("Failed to download video stream for clipping.")

                pad_start = float(dl_res["pad_start"])
                source_codecs = await asyncio.to_thread(_probe_codecs_sync, source_file)

                sub_file = _find_subtitle_file(seg_dir)
                sub_url = None
                if sub_file and sub_file.exists():
                    target_sub = job_dir / f"subtitle_{idx}{sub_file.suffix}"
                    sub_file.replace(target_sub)
                    sub_url = f"/api/download/{job_id}/subtitle?index={idx}"

                job.status = "trimming"
                job.progress = min(94, base_progress + max(2, int(25 / total_segments)))
                job.message = f"Trimming {segment.label} ({idx + 1}/{total_segments})..."
                await queue_manager.save_job(job)

                clip_duration = segment.end_seconds - segment.start_seconds
                relative_start = max(0.0, segment.start_seconds - pad_start)

                job.status = "encoding"
                job.progress = min(97, base_progress + max(4, int(55 / total_segments)))
                job.message = f"Encoding {segment.label} ({idx + 1}/{total_segments}) to {request.format.upper()}..."
                await queue_manager.save_job(job)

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

                created_files.append((out_path, out_filename))
                results.append(
                    ClipFileResult(
                        index=idx,
                        label=segment.label,
                        filename=out_filename,
                        file_size_bytes=out_path.stat().st_size,
                        duration_seconds=round(clip_duration, 2),
                        download_url=f"/api/download/{job_id}?index={idx}",
                        preview_url=f"/api/download/{job_id}?index={idx}&preview=1",
                        subtitle_url=sub_url,
                    )
                )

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
