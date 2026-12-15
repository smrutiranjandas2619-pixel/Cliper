import asyncio
import re
from typing import Any
from urllib.parse import parse_qs, urlparse

from fastapi import HTTPException, status
from yt_dlp import YoutubeDL
from yt_dlp.utils import DownloadError

from app.models import AudioTrackOption, QualityOption, SubtitleOption, VideoInfoResponse


YOUTUBE_HOSTS = {
    "youtube.com",
    "www.youtube.com",
    "m.youtube.com",
    "music.youtube.com",
    "youtu.be",
    "www.youtu.be",
    "youtube-nocookie.com",
    "www.youtube-nocookie.com",
}

VIDEO_ID_RE = re.compile(r"^[A-Za-z0-9_-]{11}$")

QUALITY_BUCKETS = [
    (2160, "4K"),
    (1440, "1440p"),
    (1080, "1080p"),
    (720, "720p"),
    (480, "480p"),
    (360, "360p"),
]

LANGUAGE_NAMES = {
    "en": "English",
    "en-us": "English (US)",
    "en-gb": "English (UK)",
    "hi": "Hindi",
    "es": "Spanish",
    "es-419": "Spanish (Latin America)",
    "fr": "French",
    "de": "German",
    "pt": "Portuguese",
    "pt-br": "Portuguese (Brazil)",
    "ja": "Japanese",
    "ko": "Korean",
    "zh": "Chinese",
    "zh-hans": "Chinese (Simplified)",
    "zh-hant": "Chinese (Traditional)",
    "ar": "Arabic",
    "ru": "Russian",
    "it": "Italian",
    "id": "Indonesian",
    "tr": "Turkish",
    "vi": "Vietnamese",
    "th": "Thai",
    "bn": "Bengali",
    "ta": "Tamil",
    "te": "Telugu",
    "mr": "Marathi",
}


def extract_youtube_id(raw_url: str) -> str:
    """Validate that the URL is a valid YouTube link and return its 11-char video ID."""
    url = raw_url.strip()
    if not url:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Please paste a YouTube link.")

    if not url.startswith(("http://", "https://")):
        url = f"https://{url}"

    parsed = urlparse(url)
    host = (parsed.hostname or "").lower()
    if host not in YOUTUBE_HOSTS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid YouTube URL. Please enter a valid youtube.com or youtu.be link.",
        )

    video_id: str | None = None
    path_parts = [part for part in parsed.path.split("/") if part]

    if "youtu.be" in host:
        if path_parts:
            video_id = path_parts[0]
    elif parsed.path == "/watch":
        qs = parse_qs(parsed.query)
        video_id = (qs.get("v") or [None])[0]
    elif len(path_parts) >= 2 and path_parts[0] in {"shorts", "embed", "live", "v"}:
        video_id = path_parts[1]

    if not video_id or not VIDEO_ID_RE.match(video_id):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Could not find a valid YouTube video ID in that link.",
        )

    return video_id


def map_ytdlp_error(exc: Exception) -> HTTPException:
    """Convert raw yt-dlp exceptions into clear, user-friendly HTTP errors."""
    msg = str(exc).lower()
    if "private video" in msg or "this video is private" in msg:
        return HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="This video is private and cannot be accessed.",
        )
    if "sign in to confirm your age" in msg or "age-restricted" in msg or "age gate" in msg:
        return HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="This video is age-restricted on YouTube and cannot be fetched anonymously.",
        )
    if "members-only" in msg or "join this channel" in msg:
        return HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="This video is restricted to channel members only.",
        )
    if "video unavailable" in msg or "has been removed" in msg or "does not exist" in msg:
        return HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="This YouTube video is unavailable or has been removed.",
        )
    if "copyright" in msg or "blocked it in your country" in msg or "not available in your country" in msg:
        return HTTPException(
            status_code=status.HTTP_451_UNAVAILABLE_FOR_LEGAL_REASONS,
            detail="This video is blocked due to regional or copyright restrictions.",
        )
    if "live event will begin" in msg or "is_live" in msg:
        return HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Ongoing live streams cannot be clipped until the stream finishes.",
        )
    return HTTPException(
        status_code=status.HTTP_502_BAD_GATEWAY,
        detail="Could not fetch video information from YouTube right now. Please verify the link and try again.",
    )


def _language_label(code: str, note: str | None = None) -> str:
    norm = code.lower().strip()
    base = LANGUAGE_NAMES.get(norm) or LANGUAGE_NAMES.get(norm.split("-")[0]) or code.upper()
    if note and "original" in note.lower() and "original" not in base.lower():
        return f"{base} (Original)"
    return base


def _parse_audio_tracks(formats: list[dict[str, Any]]) -> list[AudioTrackOption]:
    tracks_by_lang: dict[str, AudioTrackOption] = {}
    has_explicit_original = False

    for fmt in formats:
        acodec = fmt.get("acodec")
        if not acodec or acodec == "none":
            continue

        lang = (fmt.get("language") or "").strip()
        note = str(fmt.get("format_note") or "")
        lang_pref = fmt.get("language_preference")
        is_original = "original" in note.lower() or (isinstance(lang_pref, (int, float)) and lang_pref >= 10)
        if is_original:
            has_explicit_original = True

        if not lang:
            continue

        key = lang.lower()
        existing = tracks_by_lang.get(key)
        if existing is None or (is_original and not existing.is_original):
            tracks_by_lang[key] = AudioTrackOption(
                id=key,
                label=_language_label(lang, note if is_original else None),
                language=key,
                is_original=is_original,
                format_id=fmt.get("format_id"),
            )

    if not tracks_by_lang:
        return [
            AudioTrackOption(
                id="original",
                label="Original (Default)",
                language="original",
                is_original=True,
            )
        ]

    ordered = sorted(
        tracks_by_lang.values(),
        key=lambda t: (0 if t.is_original else 1, t.label.lower()),
    )
    if not has_explicit_original and ordered:
        ordered[0].is_original = True
        if "(Original)" not in ordered[0].label:
            ordered[0].label = f"{ordered[0].label} (Original)"
    return ordered


def _parse_qualities(formats: list[dict[str, Any]]) -> list[QualityOption]:
    bucket_fps: dict[int, bool] = {}

    for fmt in formats:
        vcodec = fmt.get("vcodec")
        height = fmt.get("height")
        if not vcodec or vcodec == "none" or not isinstance(height, int):
            continue

        fps = fmt.get("fps") or 0
        # Match to standard bucket (allowing slight aspect/encoding height variance like 1078 or 2158)
        matched_height: int | None = None
        for target_h, _ in QUALITY_BUCKETS:
            if abs(height - target_h) <= 40:
                matched_height = target_h
                break
        if matched_height is None:
            continue

        prev_fps = bucket_fps.get(matched_height, False)
        bucket_fps[matched_height] = prev_fps or (fps >= 50)

    qualities: list[QualityOption] = []
    for target_h, label in QUALITY_BUCKETS:
        if target_h in bucket_fps:
            qualities.append(QualityOption(label=label, height=target_h, has_60fps=bucket_fps[target_h]))

    # Keep ascending order from 360p up to 4K as requested in UI
    return list(reversed(qualities))


def _parse_subtitles(info: dict[str, Any]) -> list[SubtitleOption]:
    seen: dict[str, SubtitleOption] = {}
    for code, entries in (info.get("subtitles") or {}).items():
        if code == "live_chat" or not entries:
            continue
        seen[code] = SubtitleOption(code=code, label=_language_label(code), is_auto=False)

    for code, entries in (info.get("automatic_captions") or {}).items():
        if code == "live_chat" or not entries or code in seen:
            continue
        # Only expose popular / clean auto-captions so dropdown isn't flooded with 150 translated codes
        if code in {"en", "en-US", "en-GB", "hi", "es", "fr", "de", "pt", "ja", "ko", "ar"}:
            seen[code] = SubtitleOption(
                code=code,
                label=f"{_language_label(code)} (Auto)",
                is_auto=True,
            )

    return sorted(seen.values(), key=lambda s: (1 if s.is_auto else 0, s.label.lower()))


def _fetch_info_sync(canonical_url: str) -> dict[str, Any]:
    ydl_opts = {
        "quiet": True,
        "no_warnings": True,
        "skip_download": True,
        "noplaylist": True,
        "extract_flat": False,
    }
    with YoutubeDL(ydl_opts) as ydl:
        return ydl.extract_info(canonical_url, download=False)


async def fetch_video_info(raw_url: str) -> VideoInfoResponse:
    video_id = extract_youtube_id(raw_url)
    canonical_url = f"https://www.youtube.com/watch?v={video_id}"

    try:
        info = await asyncio.to_thread(_fetch_info_sync, canonical_url)
    except DownloadError as exc:
        raise map_ytdlp_error(exc) from exc
    except Exception as exc:
        raise map_ytdlp_error(exc) from exc

    if info.get("is_live"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Live streams cannot be clipped while active. Try again after the broadcast ends.",
        )

    duration = int(info.get("duration") or 0)
    if duration <= 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Unable to determine the duration of this video.",
        )

    formats = info.get("formats") or []
    qualities = _parse_qualities(formats)
    audio_tracks = _parse_audio_tracks(formats)
    subtitles = _parse_subtitles(info)

    thumbnail = info.get("thumbnail") or f"https://i.ytimg.com/vi/{video_id}/hqdefault.jpg"

    return VideoInfoResponse(
        video_id=video_id,
        title=info.get("title") or "Untitled Video",
        uploader=info.get("uploader") or info.get("channel") or "YouTube Creator",
        duration=duration,
        thumbnail=thumbnail,
        webpage_url=canonical_url,
        is_live=False,
        audio_tracks=audio_tracks,
        qualities=qualities,
        formats=["mp4", "webm", "mp3"],
        subtitles=subtitles,
    )
