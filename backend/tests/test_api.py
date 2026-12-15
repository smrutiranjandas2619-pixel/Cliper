import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path
from unittest.mock import AsyncMock, patch

import pytest
from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.config import settings
from app.db import get_conn, init_db
from app.main import app
from app.models import AudioTrackOption, QualityOption, SubtitleOption, VideoInfoResponse
from app.processor import _build_drawtext_filter, _can_stream_copy
from app.youtube import _parse_audio_tracks, _parse_qualities, extract_youtube_id, map_ytdlp_error


@pytest.fixture(autouse=True)
def isolated_db(tmp_path, monkeypatch):
    db_file = tmp_path / "test_cliper.db"
    monkeypatch.setattr(settings, "db_path", db_file)
    init_db()
    yield


def test_extract_youtube_id_variants():
    assert extract_youtube_id("https://www.youtube.com/watch?v=dQw4w9WgXcQ") == "dQw4w9WgXcQ"
    assert extract_youtube_id("https://youtu.be/dQw4w9WgXcQ?t=42") == "dQw4w9WgXcQ"
    assert extract_youtube_id("https://youtube.com/shorts/dQw4w9WgXcQ") == "dQw4w9WgXcQ"
    assert extract_youtube_id("youtube.com/live/dQw4w9WgXcQ") == "dQw4w9WgXcQ"


def test_extract_youtube_id_rejects_invalid():
    from fastapi import HTTPException

    with pytest.raises(HTTPException) as exc:
        extract_youtube_id("https://vimeo.com/123456")
    assert exc.value.status_code == 400


def test_map_ytdlp_errors():
    priv = map_ytdlp_error(Exception("ERROR: Private video. Sign in if you've been granted access"))
    assert priv.status_code == 403
    age = map_ytdlp_error(Exception("Sign in to confirm your age. This video may be inappropriate"))
    assert age.status_code == 403
    gone = map_ytdlp_error(Exception("ERROR: Video unavailable"))
    assert gone.status_code == 404


def test_parse_qualities_and_audio_tracks():
    formats = [
        {"vcodec": "avc1", "height": 360, "fps": 30},
        {"vcodec": "avc1", "height": 720, "fps": 30},
        {"vcodec": "vp9", "height": 1080, "fps": 60},
        {"vcodec": "none", "acodec": "mp4a", "language": "hi", "format_note": "Hindi"},
        {"vcodec": "none", "acodec": "mp4a", "language": "en", "format_note": "English original", "language_preference": 10},
    ]
    qualities = _parse_qualities(formats)
    assert [q.label for q in qualities] == ["360p", "720p", "1080p"]
    assert qualities[-1].has_60fps is True

    tracks = _parse_audio_tracks(formats)
    assert len(tracks) == 2
    assert tracks[0].language == "en"
    assert tracks[0].is_original is True


def test_paid_only_access_checkout_extension_and_history():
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

    with TestClient(app) as client:
        # 1. Visitors can preview /api/info and view /api/plans
        with patch("app.main.fetch_video_info", new=AsyncMock(return_value=mock_info)):
            info_res = client.post("/api/info", json={"url": "https://youtu.be/dQw4w9WgXcQ"})
            assert info_res.status_code == 200

        plans_res = client.get("/api/plans")
        assert plans_res.status_code == 200
        plans = plans_res.json()["plans"]
        assert [p["price_inr"] for p in plans] == [49.0, 99.0, 199.0, 499.0, 799.0]
        assert [p["price_usd"] for p in plans] == [0.99, 1.49, 2.99, 7.99, 11.99]

        # 2. Middleware blocks /clip, /status, /download without active subscription (402)
        blocked_clip = client.post(
            "/api/clip",
            json={
                "url": "https://youtu.be/dQw4w9WgXcQ",
                "segments": [{"label": "Intro", "start_seconds": 0, "end_seconds": 10}],
            },
        )
        assert blocked_clip.status_code == 402
        assert "subscription required" in blocked_clip.json()["detail"].lower()
        assert client.get("/api/status/nonexistent").status_code == 402
        assert client.get("/api/download/nonexistent").status_code == 402

        # 3. Sign up and verify still blocked before paying
        signup_res = client.post(
            "/api/auth/signup",
            json={"email": "creator@example.com", "password": "secret123", "name": "Creator"},
        )
        assert signup_res.status_code == 200
        token = signup_res.json()["access_token"]
        headers = {"Authorization": f"Bearer {token}"}

        blocked_unpaid = client.post(
            "/api/clip",
            headers=headers,
            json={
                "url": "https://youtu.be/dQw4w9WgXcQ",
                "segments": [{"label": "Intro", "start_seconds": 0, "end_seconds": 10}],
            },
        )
        assert blocked_unpaid.status_code == 402

        # 4. Checkout + simulated webhook activates 1-day pass instantly
        chk1 = client.post(
            "/api/billing/checkout",
            headers=headers,
            json={"plan_id": "1-day", "currency": "INR", "gateway": "razorpay"},
        )
        assert chk1.status_code == 200
        ord1 = chk1.json()["order_id"]
        wh1 = client.post("/api/billing/webhook/simulate", headers=headers, json={"order_id": ord1})
        assert wh1.status_code == 200
        sub1 = wh1.json()["subscription"]
        assert sub1["has_active_plan"] is True
        assert sub1["days_remaining"] == 1
        first_exp = datetime.fromisoformat(sub1["expires_at"])

        # 5. Buying another plan while active EXTENDS end date (1 + 7 = 8 days)
        chk2 = client.post(
            "/api/billing/checkout",
            headers=headers,
            json={"plan_id": "weekly", "currency": "INR", "gateway": "razorpay"},
        )
        ord2 = chk2.json()["order_id"]
        wh2 = client.post("/api/billing/webhook/simulate", headers=headers, json={"order_id": ord2})
        sub2 = wh2.json()["subscription"]
        second_exp = datetime.fromisoformat(sub2["expires_at"])
        assert int(round((second_exp - first_exp).total_seconds() / 86400)) == 7

        # 6. Active subscriber can create clip & check status
        with patch("app.main.fetch_video_info", new=AsyncMock(return_value=mock_info)):
            with patch("app.main.process_clip_job", new=AsyncMock()):
                clip_res = client.post(
                    "/api/clip",
                    headers=headers,
                    json={
                        "url": "https://youtu.be/dQw4w9WgXcQ",
                        "segments": [{"label": "Intro", "start_seconds": 5, "end_seconds": 25}],
                        "audio_language": "en",
                        "quality": "720p",
                        "format": "mp4",
                        "aspect_ratio": "9:16",
                        "confirmed_rights": True,
                    },
                )
                assert clip_res.status_code == 202
                job = clip_res.json()
                assert client.get(f"/api/status/{job['job_id']}", headers=headers).status_code == 200

        # 7. When plan expires, user keeps account & history, but /clip and /download are blocked
        past = (datetime.now(timezone.utc) - timedelta(days=2)).isoformat()
        with get_conn() as conn:
            conn.execute("UPDATE subscriptions SET expires_at = ?", (past,))

        hist_res = client.get("/api/history", headers=headers)
        assert hist_res.status_code == 200
        assert len(hist_res.json()["history"]) == 1

        expired_clip = client.post(
            "/api/clip",
            headers=headers,
            json={
                "url": "https://youtu.be/dQw4w9WgXcQ",
                "segments": [{"label": "Intro", "start_seconds": 0, "end_seconds": 10}],
            },
        )
        assert expired_clip.status_code == 402
        assert "renew" in expired_clip.json()["detail"].lower()


def test_admin_edit_prices_and_fair_use_limit():
    with TestClient(app) as client:
        # Non-admin user blocked from admin panel
        u_res = client.post(
            "/api/auth/google",
            json={"email": "user@gmail.com", "name": "Google User"},
        )
        assert u_res.status_code == 200
        u_headers = {"Authorization": f"Bearer {u_res.json()['access_token']}"}
        assert client.get("/api/admin/overview", headers=u_headers).status_code == 403

        # Admin logs in and updates 1-day price & daily clip limit
        a_res = client.post(
            "/api/auth/login",
            json={"email": settings.default_admin_email, "password": settings.default_admin_password},
        )
        assert a_res.status_code == 200
        a_headers = {"Authorization": f"Bearer {a_res.json()['access_token']}"}

        upd_plan = client.put(
            "/api/admin/plans/1-day",
            headers=a_headers,
            json={"price_inr": 59, "price_usd": 1.19},
        )
        assert upd_plan.status_code == 200
        assert upd_plan.json()["plan"]["price_inr"] == 59.0

        upd_cfg = client.put(
            "/api/admin/settings",
            headers=a_headers,
            json={"daily_clip_limit": 50, "max_clip_duration_seconds": 300},
        )
        assert upd_cfg.status_code == 200
        assert upd_cfg.json()["fair_use"]["daily_clip_limit"] == 50


def test_drawtext_filter_and_stream_copy():
    assert _build_drawtext_filter(None, "bottom", "shadow", "md") is None
    flt = _build_drawtext_filter("Part 1: Don't miss 100%", "top", "box", "lg")
    assert flt is not None and "box=1" in flt
    assert _can_stream_copy("h264", "aac", "mp4", "original", None) is True
    assert _can_stream_copy("h264", "aac", "mp4", "9:16", None) is False
