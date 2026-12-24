import asyncio
import base64
import hashlib
import ipaddress
import logging
import os
import re
import socket
from pathlib import Path
from typing import Any
from urllib.parse import parse_qs, urlparse

from fastapi import HTTPException, status
from yt_dlp import YoutubeDL
from yt_dlp.utils import DownloadError

try:
    from yt_dlp.networking.impersonate import ImpersonateTarget
except Exception:  # pragma: no cover - optional extra
    ImpersonateTarget = None  # type: ignore[assignment]

from app.config import settings
from app.models import AudioTrackOption, QualityOption, SubtitleOption, VideoInfoResponse

logger = logging.getLogger("cliper.youtube")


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
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Please paste a video link.")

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


def _is_disallowed_ip(ip_str: str) -> bool:
    try:
        ip = ipaddress.ip_address(ip_str)
    except ValueError:
        return True
    return (
        ip.is_private
        or ip.is_loopback
        or ip.is_link_local
        or ip.is_multicast
        or ip.is_reserved
        or ip.is_unspecified
    )


def detect_platform(host: str, extractor_key: str = "") -> tuple[str, str]:
    """Identify a human-readable platform slug and display label from hostname/extractor."""
    h = host.lower().removeprefix("www.")
    ext = extractor_key.lower()
    if h in YOUTUBE_HOSTS or "youtube" in ext:
        return "youtube", "YouTube"
    if "twitch.tv" in h or "twitch" in ext:
        return "twitch", "Twitch"
    if h == "kick.com" or h.endswith(".kick.com") or "kick" in ext:
        return "kick", "Kick"
    if h in {"drive.google.com", "docs.google.com"} or "googledrive" in ext:
        return "google_drive", "Google Drive"
    if "vimeo.com" in h or "vimeo" in ext:
        return "vimeo", "Vimeo"
    if "tiktok.com" in h or "tiktok" in ext:
        return "tiktok", "TikTok"
    if "instagram.com" in h or "instagram" in ext:
        return "instagram", "Instagram"
    if h in {"x.com", "twitter.com", "mobile.twitter.com"} or "twitter" in ext:
        return "twitter", "X / Twitter"
    if "facebook.com" in h or h == "fb.watch" or "facebook" in ext:
        return "facebook", "Facebook"
    if "reddit.com" in h or h == "redd.it" or "reddit" in ext:
        return "reddit", "Reddit"
    if "dailymotion.com" in h or h == "dai.ly" or "dailymotion" in ext:
        return "dailymotion", "Dailymotion"
    if "rumble.com" in h or "rumble" in ext:
        return "rumble", "Rumble"
    if "loom.com" in h or "loom" in ext:
        return "loom", "Loom"
    if "streamable.com" in h or "streamable" in ext:
        return "streamable", "Streamable"
    return "web", h or "Video Source"


def resolve_media_target(raw_url: str) -> tuple[str, str, bool, str, str]:
    """Validate any public HTTP(S) media URL (blocking SSRF) and classify platform."""
    url = raw_url.strip()
    if not url:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Please paste a video link.")

    lowered = url.lower()
    if "://" in url and not lowered.startswith(("http://", "https://")):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Only public http:// or https:// video links are supported.",
        )
    if not lowered.startswith(("http://", "https://")):
        if re.match(r"^[a-zA-Z][a-zA-Z0-9+.-]*:", url):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Only public http:// or https:// video links are supported.",
            )
        url = f"https://{url}"

    parsed = urlparse(url)
    host = (parsed.hostname or "").lower()
    if (
        not host
        or "." not in host
        or host in {"localhost", "localhost.localdomain"}
        or host.endswith((".local", ".internal", ".localhost"))
    ):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Please enter a valid public video URL.",
        )

    # Block literal private/loopback/link-local IPs
    try:
        ipaddress.ip_address(host)
        if _is_disallowed_ip(host):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Private or local network URLs are not allowed.",
            )
    except ValueError:
        # Hostname: inspect resolved IPs when DNS is available to prevent SSRF
        try:
            addr_infos = socket.getaddrinfo(host, None, type=socket.SOCK_STREAM)
            for info_item in addr_infos:
                resolved_ip = info_item[4][0]
                if _is_disallowed_ip(resolved_ip):
                    raise HTTPException(
                        status_code=status.HTTP_400_BAD_REQUEST,
                        detail="Private or local network URLs are not allowed.",
                    )
        except socket.gaierror:
            pass

    if host in YOUTUBE_HOSTS:
        video_id = extract_youtube_id(url)
        return (
            f"https://www.youtube.com/watch?v={video_id}",
            video_id,
            True,
            "youtube",
            "YouTube",
        )

    platform_slug, platform_label = detect_platform(host)
    fallback_id = f"{platform_slug}_{hashlib.sha256(url.encode('utf-8')).hexdigest()[:11]}"
    return url, fallback_id, False, platform_slug, platform_label


def _build_embed_url(platform: str, video_id: str, canonical_url: str) -> str | None:
    if platform == "youtube":
        return f"https://www.youtube-nocookie.com/embed/{video_id}?enablejsapi=1&rel=0&modestbranding=1"
    if platform == "google_drive":
        m = re.search(r"/file/d/([A-Za-z0-9_-]+)", canonical_url)
        if not m:
            qs = parse_qs(urlparse(canonical_url).query)
            drive_id = (qs.get("id") or [None])[0]
        else:
            drive_id = m.group(1)
        if drive_id:
            return f"https://drive.google.com/file/d/{drive_id}/preview"
        if re.match(r"^[A-Za-z0-9_-]{10,}$", video_id):
            return f"https://drive.google.com/file/d/{video_id}/preview"
        return None
    if platform == "twitch":
        vod_match = re.search(r"/videos/(\d+)", canonical_url)
        if vod_match:
            return f"https://player.twitch.tv/?video={vod_match.group(1)}&autoplay=false"
        clip_match = re.search(r"(?:clips\.twitch\.tv/|/clip/)([A-Za-z0-9_-]+)", canonical_url)
        if clip_match:
            return f"https://clips.twitch.tv/embed?clip={clip_match.group(1)}&autoplay=false"
        return None
    if platform == "vimeo":
        m = re.search(r"vimeo\.com/(?:video/)?(\d+)", canonical_url)
        if m:
            return f"https://player.vimeo.com/video/{m.group(1)}"
        return None
    if platform == "dailymotion" and re.match(r"^[A-Za-z0-9]+$", video_id):
        return f"https://www.dailymotion.com/embed/video/{video_id}"
    if platform == "loom":
        m = re.search(r"loom\.com/share/([A-Za-z0-9]+)", canonical_url)
        if m:
            return f"https://www.loom.com/embed/{m.group(1)}"
    return None


class _YdlCaptureLogger:
    """Capture yt-dlp warnings/errors cleanly without printing noisy console noise."""

    def __init__(self) -> None:
        self.messages: list[str] = []

    def debug(self, msg: str) -> None:
        return

    def warning(self, msg: str) -> None:
        cleaned = str(msg).strip()
        if cleaned:
            self.messages.append(cleaned)

    def error(self, msg: str) -> None:
        cleaned = str(msg).strip()
        if cleaned:
            self.messages.append(cleaned)


def _is_bot_check_error(msg: str) -> bool:
    return (
        "confirm you're not a bot" in msg
        or "confirm you\u2019re not a bot" in msg
        or ("not a bot" in msg and "sign in" in msg)
        or "how-do-i-pass-cookies" in msg
        or "cookies-from-browser" in msg
        or "your ip is likely being blocked by youtube" in msg
    )


def _sanitize_ytdlp_reason(exc: Exception, captured_logs: list[str] | None = None) -> str:
    candidates = list(captured_logs or []) + [str(exc)]
    picked = str(exc)
    for item in candidates:
        low = item.lower()
        if "failed to extract any player response" not in low and "please report this issue" not in low:
            picked = item
            break
    text = re.sub(r"https?://\S+", "", picked).strip()
    text = re.sub(r"\s+", " ", text)
    text = re.sub(r"^(?:ERROR|WARNING):\s*(?:\[[^\]]+\]\s*[A-Za-z0-9_-]{6,}:\s*)?", "", text, flags=re.IGNORECASE)
    first_sentence = text.split(". Use ")[0].split(" See ")[0].split("; please report")[0].strip(" .")
    return first_sentence[:140]


def _is_definitive_video_error(msg: str) -> bool:
    return any(
        needle in msg
        for needle in (
            "private video",
            "this video is private",
            "sign in to confirm your age",
            "age-restricted",
            "age gate",
            "members-only",
            "join this channel",
            "video unavailable",
            "has been removed",
            "does not exist",
            "copyright",
            "blocked it in your country",
            "not available in your country",
            "live event will begin",
            "is_live",
        )
    )


def map_ytdlp_error(
    exc: Exception,
    captured_logs: list[str] | None = None,
    source_label: str = "this source",
) -> HTTPException:
    """Convert raw yt-dlp exceptions and captured warnings into clear, user-friendly HTTP errors."""
    logs = list(captured_logs or getattr(exc, "_ytdlp_logs", []) or [])
    logger.warning("yt-dlp error (%s): %s | captured_warnings=%s", source_label, exc, logs[-4:])
    msg = (str(exc) + "\n" + "\n".join(logs)).lower()
    if "unsupported url" in msg:
        return HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="This link is not recognized as a supported video page or direct media file.",
        )
    if "private video" in msg or "this video is private" in msg or "permission" in msg or "access denied" in msg:
        return HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=f"This video on {source_label} is private or restricted. Check sharing permissions and try again.",
        )
    if "sign in to confirm your age" in msg or "age-restricted" in msg or "age gate" in msg:
        return HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="This video is age-restricted and cannot be fetched anonymously.",
        )
    if "members-only" in msg or "join this channel" in msg or "subscriber-only" in msg or "subscribers only" in msg:
        return HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=f"This video is restricted to paid members or subscribers on {source_label}.",
        )
    if "quota exceeded" in msg and "google" in msg:
        return HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Google Drive temporarily hit its download quota for this shared file. Please try again later.",
        )
    if "video unavailable" in msg or "has been removed" in msg or "does not exist" in msg or "404" in msg:
        return HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"This video on {source_label} is unavailable or has been removed.",
        )
    if "copyright" in msg or "blocked it in your country" in msg or "not available in your country" in msg:
        return HTTPException(
            status_code=status.HTTP_451_UNAVAILABLE_FOR_LEGAL_REASONS,
            detail="This video is blocked due to regional or copyright restrictions.",
        )
    if "live event will begin" in msg or "is_live" in msg or "this live stream" in msg:
        return HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Ongoing live streams cannot be clipped until the broadcast finishes.",
        )
    if _is_bot_check_error(msg):
        return HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=(
                f"{source_label} temporarily blocked automated requests from this server IP (bot check). "
                "Add YOUTUBE_COOKIES or YT_DLP_PROXY in your Render environment settings, or run Cliper locally."
            ),
        )
    if "429" in msg or "too many requests" in msg:
        return HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=(
                f"{source_label} rate-limited this server IP (HTTP 429). "
                "Wait a few minutes or configure YOUTUBE_COOKIES / YT_DLP_PROXY in Render Environment."
            ),
        )
    if "timed out" in msg or "timeout" in msg:
        return HTTPException(
            status_code=status.HTTP_504_GATEWAY_TIMEOUT,
            detail=f"Timed out connecting to {source_label} from this server. Please retry in a moment.",
        )
    if "no supported javascript runtime" in msg or "nsig extraction failed" in msg:
        return HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Video signature challenge could not be solved right now. Please try again in a moment.",
        )
    reason = _sanitize_ytdlp_reason(exc, logs)
    suffix = f" ({reason})" if reason else ""
    return HTTPException(
        status_code=status.HTTP_502_BAD_GATEWAY,
        detail=f"Could not fetch video information from {source_label} right now{suffix}. Please verify the link and try again.",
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
    has_any_video = False

    for fmt in formats:
        vcodec = fmt.get("vcodec")
        ext = (fmt.get("ext") or "").lower()
        if vcodec == "none":
            continue
        if not vcodec and ext in {"mp3", "m4a", "aac", "opus", "ogg", "wav", "flac"}:
            continue
        has_any_video = True
        height = fmt.get("height")
        if not isinstance(height, int):
            continue

        fps = fmt.get("fps") or 0
        # Match to standard bucket (allowing slight aspect/encoding height variance like 1078 or 716)
        matched_height: int | None = None
        for target_h, _ in QUALITY_BUCKETS:
            if abs(height - target_h) <= 60:
                matched_height = target_h
                break
        if matched_height is None:
            matched_height = min((h for h, _ in QUALITY_BUCKETS), key=lambda h: abs(height - h))

        prev_fps = bucket_fps.get(matched_height, False)
        bucket_fps[matched_height] = prev_fps or (fps >= 50)

    qualities: list[QualityOption] = []
    for target_h, label in QUALITY_BUCKETS:
        if target_h in bucket_fps:
            qualities.append(QualityOption(label=label, height=target_h, has_60fps=bucket_fps[target_h]))

    if not qualities and has_any_video:
        return [QualityOption(label="1080p", height=1080, has_60fps=False)]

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


def _resolve_youtube_cookiefile() -> str | None:
    if settings.youtube_cookies_file:
        cookie_path = Path(settings.youtube_cookies_file).expanduser()
        if cookie_path.is_file():
            return str(cookie_path)

    raw_cookies = (settings.youtube_cookies or "").strip()
    if not raw_cookies:
        return None

    if raw_cookies.startswith("base64:"):
        try:
            decoded = base64.b64decode(raw_cookies[7:].strip()).decode("utf-8")
        except Exception as exc:
            logger.warning("Failed to decode base64 YOUTUBE_COOKIES: %s", exc)
            return None
    else:
        decoded = raw_cookies.replace("\\n", "\n")

    target = settings.temp_dir / ".yt_cookies.txt"
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(decoded, encoding="utf-8")
    try:
        os.chmod(target, 0o600)
    except OSError:
        pass
    return str(target)


def build_ydl_base_opts() -> dict[str, Any]:
    """Return shared yt-dlp options configured with JS runtimes, retries, proxy, and optional cookies."""
    opts: dict[str, Any] = {
        "quiet": True,
        "no_warnings": True,
        "noplaylist": True,
        "socket_timeout": 12,
        "retries": 1,
        "extractor_retries": 1,
        "js_runtimes": {"node": {}, "deno": {}, "quickjs": {}},
        "remote_components": ["ejs:github"],
        "http_headers": {"Accept-Language": "en-US,en;q=0.9"},
    }
    if settings.yt_dlp_force_ipv4:
        opts["source_address"] = "0.0.0.0"
    if settings.yt_dlp_proxy and settings.yt_dlp_proxy.strip():
        opts["proxy"] = settings.yt_dlp_proxy.strip()
    cookiefile = _resolve_youtube_cookiefile()
    if cookiefile:
        opts["cookiefile"] = cookiefile
    return opts


def extract_info_with_fallback(
    canonical_url: str,
    extra_opts: dict[str, Any] | None = None,
    *,
    download: bool = False,
    is_youtube: bool = True,
) -> dict[str, Any]:
    """Run yt-dlp extract_info across resilient client/TLS-impersonation profiles."""
    base_opts = build_ydl_base_opts()
    if extra_opts:
        base_opts.update(extra_opts)

    if is_youtube:
        has_cookies = bool(base_opts.get("cookiefile"))
        profiles: list[tuple[list[str] | None, bool, bool]] = (
            [
                (None, False, True),
                (["web_safari"], True, True),
                (["android_vr"], True, False),
                (None, True, False),
            ]
            if has_cookies
            else [
                (None, False, False),
                (None, True, False),
                (["android_vr"], True, False),
                (["tv"], False, False),
            ]
        )
    else:
        # Generic sites (Twitch, Kick, Google Drive, Vimeo, etc.): standard extractor first, then Chrome TLS impersonation
        profiles = [
            (None, False, False),
            (None, True, False),
        ]

    last_exc: Exception | None = None
    bot_exc: Exception | None = None
    collected_logs: list[str] = []
    po_token = (settings.youtube_po_token or "").strip()

    for clients, use_impersonate, use_cookies in profiles:
        if use_impersonate and ImpersonateTarget is None:
            continue
        attempt_logger = _YdlCaptureLogger()
        attempt_opts = dict(base_opts)
        if not use_cookies:
            attempt_opts.pop("cookiefile", None)
        attempt_opts["logger"] = attempt_logger
        if use_impersonate and ImpersonateTarget is not None:
            attempt_opts["impersonate"] = ImpersonateTarget("chrome")
        if is_youtube:
            yt_args: dict[str, Any] = {}
            if clients is not None:
                yt_args["player_client"] = clients
            if po_token:
                yt_args["po_token"] = [po_token]
            if yt_args:
                attempt_opts["extractor_args"] = {"youtube": yt_args}

        try:
            with YoutubeDL(attempt_opts) as ydl:
                return ydl.extract_info(canonical_url, download=download)
        except Exception as exc:
            if getattr(exc, "_abort_retry", False):
                raise
            collected_logs.extend(attempt_logger.messages)
            combined_msg = (str(exc) + "\n" + "\n".join(attempt_logger.messages)).lower()
            logger.warning(
                "yt-dlp extraction failed (clients=%s, impersonate=%s, url=%s): %s | logs=%s",
                clients or "default",
                use_impersonate,
                canonical_url,
                exc,
                attempt_logger.messages[-3:],
            )
            last_exc = exc
            if _is_bot_check_error(combined_msg) and bot_exc is None:
                bot_exc = exc
            if _is_definitive_video_error(combined_msg) or "unsupported url" in combined_msg:
                setattr(exc, "_ytdlp_logs", collected_logs)
                raise

    target_exc = bot_exc if bot_exc is not None else last_exc
    assert target_exc is not None
    setattr(target_exc, "_ytdlp_logs", collected_logs)
    raise target_exc


def _fetch_info_sync(canonical_url: str, *, is_youtube: bool = True) -> dict[str, Any]:
    return extract_info_with_fallback(
        canonical_url,
        {
            "skip_download": True,
            "extract_flat": False,
        },
        download=False,
        is_youtube=is_youtube,
    )


async def fetch_video_info(raw_url: str) -> VideoInfoResponse:
    canonical_url, fallback_id, is_youtube, platform_slug, platform_label = resolve_media_target(raw_url)

    try:
        info = await asyncio.to_thread(_fetch_info_sync, canonical_url, is_youtube=is_youtube)
    except DownloadError as exc:
        raise map_ytdlp_error(exc, source_label=platform_label) from exc
    except Exception as exc:
        raise map_ytdlp_error(exc, source_label=platform_label) from exc

    if isinstance(info, dict) and info.get("entries"):
        entries = [e for e in info["entries"] if isinstance(e, dict)]
        if entries:
            info = entries[0]

    if info.get("is_live"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Live streams cannot be clipped while active. Try again after the broadcast ends.",
        )

    raw_duration = float(info.get("duration") or 0)
    duration = int(round(raw_duration))
    if raw_duration > 0 and duration == 0:
        duration = 1
    if duration <= 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Unable to determine the duration of this video.",
        )

    formats = info.get("formats") or ([info] if info.get("url") else [])
    qualities = _parse_qualities(formats)
    audio_tracks = _parse_audio_tracks(formats)
    subtitles = _parse_subtitles(info)

    resolved_id = str(info.get("id") or fallback_id)
    extractor_key = str(info.get("extractor_key") or info.get("extractor") or "")
    detected_slug, _ = detect_platform(urlparse(canonical_url).hostname or "", extractor_key)
    final_platform = platform_slug if platform_slug != "web" else detected_slug

    thumbnail = info.get("thumbnail") or ""
    if not thumbnail and isinstance(info.get("thumbnails"), list) and info["thumbnails"]:
        thumbnail = str(info["thumbnails"][-1].get("url") or "")
    if not thumbnail and is_youtube:
        thumbnail = f"https://i.ytimg.com/vi/{resolved_id}/hqdefault.jpg"

    embed_url = _build_embed_url(final_platform, resolved_id, canonical_url)

    return VideoInfoResponse(
        video_id=resolved_id,
        title=info.get("title") or "Untitled Video",
        uploader=info.get("uploader") or info.get("channel") or info.get("creator") or platform_label,
        duration=duration,
        thumbnail=thumbnail,
        webpage_url=info.get("webpage_url") or canonical_url,
        platform=final_platform,
        embed_url=embed_url,
        is_live=False,
        audio_tracks=audio_tracks,
        qualities=qualities,
        formats=["mp4", "webm", "mp3"],
        subtitles=subtitles,
    )
