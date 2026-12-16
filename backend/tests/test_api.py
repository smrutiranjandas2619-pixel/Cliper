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
            "/api/auth/signup",
            json={"email": "user@example.com", "password": "userpass123", "name": "Regular User"},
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


def test_jwt_pyjwt_claims_tampering_and_expiration():
    import time
    import jwt
    from app.auth import create_access_token, decode_access_token

    user = {
        "id": "usr_test123",
        "email": "jwt@example.com",
        "is_admin": False,
        "token_version": 3,
    }
    token = create_access_token(user)
    claims = jwt.decode(token, settings.jwt_secret, algorithms=["HS256"])
    assert claims["sub"] == "usr_test123"
    assert claims["email"] == "jwt@example.com"
    assert claims["is_admin"] is False
    assert claims["tv"] == 3
    assert isinstance(claims["iat"], int)
    assert isinstance(claims["exp"], int)
    assert claims["exp"] > claims["iat"]

    decoded = decode_access_token(token)
    assert decoded is not None and decoded["tv"] == 3

    # Tampered signature
    parts = token.split(".")
    tampered_sig = parts[2][:-2] + ("AA" if parts[2][-2:] != "AA" else "BB")
    tampered_token = f"{parts[0]}.{parts[1]}.{tampered_sig}"
    assert decode_access_token(tampered_token) is None

    # Wrong signing secret
    wrong_secret_token = jwt.encode(claims, "wrong-secret-key", algorithm="HS256")
    assert decode_access_token(wrong_secret_token) is None

    # Expired token
    now = int(time.time())
    expired_token = jwt.encode(
        {"sub": "usr_test123", "iat": now - 100, "exp": now - 10, "tv": 3},
        settings.jwt_secret,
        algorithm="HS256",
    )
    assert decode_access_token(expired_token) is None

    # Missing required claims (iat or sub)
    missing_iat = jwt.encode({"sub": "usr_test123", "exp": now + 300, "tv": 3}, settings.jwt_secret, algorithm="HS256")
    missing_sub = jwt.encode({"iat": now, "exp": now + 300, "tv": 3}, settings.jwt_secret, algorithm="HS256")
    assert decode_access_token(missing_iat) is None
    assert decode_access_token(missing_sub) is None

    with TestClient(app) as client:
        for bad_token in (tampered_token, wrong_secret_token, expired_token, missing_iat, missing_sub):
            res = client.get("/api/auth/me", headers={"Authorization": f"Bearer {bad_token}"})
            assert res.status_code == 401


def test_token_version_legacy_migration_and_revocation(tmp_path, monkeypatch):
    import sqlite3
    from app.db import (
        get_user_by_id,
        increment_token_version,
        update_user_password,
        update_user_role,
    )

    legacy_db = tmp_path / "legacy_cliper.db"
    conn = sqlite3.connect(str(legacy_db))
    conn.executescript(
        """
        CREATE TABLE users (
            id TEXT PRIMARY KEY,
            email TEXT UNIQUE NOT NULL,
            name TEXT NOT NULL,
            password_hash TEXT,
            auth_provider TEXT NOT NULL DEFAULT 'email',
            google_sub TEXT,
            is_admin INTEGER NOT NULL DEFAULT 0,
            created_at TEXT NOT NULL
        );
        INSERT INTO users (id, email, name, password_hash, auth_provider, is_admin, created_at)
        VALUES ('usr_legacy1', 'legacy@example.com', 'Legacy', 'x$y', 'email', 0, '2026-01-01T00:00:00Z');
        """
    )
    conn.commit()
    conn.close()

    monkeypatch.setattr(settings, "db_path", legacy_db)
    init_db()
    init_db()  # Idempotent second run

    with get_conn() as db_conn:
        cols = [row["name"] for row in db_conn.execute("PRAGMA table_info(users)").fetchall()]
        assert "token_version" in cols
        legacy_user = db_conn.execute("SELECT token_version FROM users WHERE id = 'usr_legacy1'").fetchone()
        assert legacy_user["token_version"] == 1

    with TestClient(app) as client:
        signup = client.post(
            "/api/auth/signup",
            json={"email": "rev@example.com", "password": "password123", "name": "Rev User"},
        )
        assert signup.status_code == 200
        tok1 = signup.json()["access_token"]
        user_id = signup.json()["user"]["id"]
        h1 = {"Authorization": f"Bearer {tok1}"}

        assert client.get("/api/auth/me", headers=h1).status_code == 200

        # Logout revokes tok1
        out_res = client.post("/api/auth/logout", headers=h1)
        assert out_res.status_code == 200
        u_after_logout = get_user_by_id(user_id)
        assert u_after_logout is not None and u_after_logout["token_version"] == 2
        assert client.get("/api/auth/me", headers=h1).status_code == 401
        assert client.post(
            "/api/clip",
            headers=h1,
            json={"url": "https://youtu.be/dQw4w9WgXcQ", "segments": [{"label": "A", "start_seconds": 0, "end_seconds": 10}]},
        ).status_code == 402

        # Re-login gives tok2 with tv=2
        login2 = client.post("/api/auth/login", json={"email": "rev@example.com", "password": "password123"})
        assert login2.status_code == 200
        tok2 = login2.json()["access_token"]
        h2 = {"Authorization": f"Bearer {tok2}"}
        assert client.get("/api/auth/me", headers=h2).status_code == 200

        # Password change atomically increments token_version and revokes tok2
        update_user_password(user_id, "newpassword456")
        u_after_pw = get_user_by_id(user_id)
        assert u_after_pw is not None and u_after_pw["token_version"] == 3
        assert client.get("/api/auth/me", headers=h2).status_code == 401

        login3 = client.post("/api/auth/login", json={"email": "rev@example.com", "password": "newpassword456"})
        assert login3.status_code == 200
        tok3 = login3.json()["access_token"]
        h3 = {"Authorization": f"Bearer {tok3}"}
        assert client.get("/api/auth/me", headers=h3).status_code == 200

        # Role change atomically increments token_version and revokes tok3
        update_user_role(user_id, True)
        u_after_role = get_user_by_id(user_id)
        assert u_after_role is not None
        assert u_after_role["token_version"] == 4
        assert bool(u_after_role["is_admin"]) is True
        assert client.get("/api/auth/me", headers=h3).status_code == 401

        # Fresh login succeeds and reflects updated role
        login4 = client.post("/api/auth/login", json={"email": "rev@example.com", "password": "newpassword456"})
        assert login4.status_code == 200
        tok4 = login4.json()["access_token"]
        assert client.get("/api/auth/me", headers={"Authorization": f"Bearer {tok4}"}).status_code == 200

        # Direct increment_token_version returns incremented version
        assert increment_token_version(user_id) == 5
        assert client.get("/api/auth/me", headers={"Authorization": f"Bearer {tok4}"}).status_code == 401


def test_google_auth_config_and_enforced_verification(monkeypatch):
    from unittest.mock import MagicMock
    import httpx

    with TestClient(app) as client:
        # 1. Config discovery returns empty string when unset and trimmed ID when configured
        monkeypatch.setattr(settings, "google_client_id", None)
        cfg_unset = client.get("/api/auth/config")
        assert cfg_unset.status_code == 200
        assert cfg_unset.json() == {"google_client_id": ""}

        monkeypatch.setattr(settings, "google_client_id", "  client-123.apps.googleusercontent.com  ")
        cfg_set = client.get("/api/auth/config")
        assert cfg_set.status_code == 200
        assert cfg_set.json() == {"google_client_id": "client-123.apps.googleusercontent.com"}

        # 2. Email-only payload and empty id_token rejected with 422
        assert client.post("/api/auth/google", json={"email": "attacker@gmail.com", "name": "Attacker"}).status_code == 422
        assert client.post("/api/auth/google", json={"id_token": ""}).status_code == 422

        # 3. Unconfigured google_client_id (None / empty / whitespace) returns 503
        for unset_val in (None, "", "   "):
            monkeypatch.setattr(settings, "google_client_id", unset_val)
            res_503 = client.post("/api/auth/google", json={"id_token": "some-token"})
            assert res_503.status_code == 503

        # 4. Configured client_id checks tokeninfo cleanly
        monkeypatch.setattr(settings, "google_client_id", "client-123.apps.googleusercontent.com")

        # Transport error -> 502
        with patch("app.auth.httpx.AsyncClient.get", new=AsyncMock(side_effect=httpx.ConnectError("timeout"))):
            res_502 = client.post("/api/auth/google", json={"id_token": "valid-shape-token"})
            assert res_502.status_code == 502

        def _make_resp(status_code: int, data: dict):
            m = MagicMock()
            m.status_code = status_code
            m.json.return_value = data
            return m

        # Non-200 tokeninfo -> 401
        with patch("app.auth.httpx.AsyncClient.get", new=AsyncMock(return_value=_make_resp(400, {"error": "invalid_token"}))):
            assert client.post("/api/auth/google", json={"id_token": "bad-token"}).status_code == 401

        # Wrong aud -> 401
        with patch(
            "app.auth.httpx.AsyncClient.get",
            new=AsyncMock(
                return_value=_make_resp(
                    200,
                    {"aud": "other-client", "email": "u@gmail.com", "email_verified": "true", "sub": "sub1"},
                )
            ),
        ):
            assert client.post("/api/auth/google", json={"id_token": "wrong-aud"}).status_code == 401

        # Unverified email ("false" and False) -> 401
        for verified_val in ("false", False):
            with patch(
                "app.auth.httpx.AsyncClient.get",
                new=AsyncMock(
                    return_value=_make_resp(
                        200,
                        {
                            "aud": "client-123.apps.googleusercontent.com",
                            "email": "u@gmail.com",
                            "email_verified": verified_val,
                            "sub": "sub1",
                        },
                    )
                ),
            ):
                assert client.post("/api/auth/google", json={"id_token": "unverified"}).status_code == 401

        # Valid tokeninfo -> 200 with access_token, user, subscription
        with patch(
            "app.auth.httpx.AsyncClient.get",
            new=AsyncMock(
                return_value=_make_resp(
                    200,
                    {
                        "aud": "client-123.apps.googleusercontent.com",
                        "email": "Verified.User@gmail.com",
                        "email_verified": "true",
                        "sub": "google-sub-999",
                        "name": "Verified Creator",
                    },
                )
            ),
        ):
            ok_res = client.post("/api/auth/google", json={"id_token": "good-google-id-token"})
            assert ok_res.status_code == 200
            body = ok_res.json()
            assert "access_token" in body
            assert body["user"]["email"] == "verified.user@gmail.com"
            assert body["user"]["auth_provider"] == "google"
            assert "subscription" in body
            me_res = client.get("/api/auth/me", headers={"Authorization": f"Bearer {body['access_token']}"})
            assert me_res.status_code == 200
