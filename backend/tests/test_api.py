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
    monkeypatch.setattr(settings, "database_url", None)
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

    # Wrong signing secret (>= 32 bytes to satisfy RFC 7518 HS256 minimum key length)
    wrong_secret_token = jwt.encode(claims, "wrong-secret-key-at-least-32-bytes-long!", algorithm="HS256")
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

        # Non-JSON or non-dict 200 tokeninfo response -> 502 (WR-01)
        bad_json_resp = MagicMock()
        bad_json_resp.status_code = 200
        bad_json_resp.json.side_effect = ValueError("invalid json")
        with patch("app.auth.httpx.AsyncClient.get", new=AsyncMock(return_value=bad_json_resp)):
            assert client.post("/api/auth/google", json={"id_token": "html-proxy-page"}).status_code == 502

        with patch("app.auth.httpx.AsyncClient.get", new=AsyncMock(return_value=_make_resp(200, ["not-a-dict"]))):
            assert client.post("/api/auth/google", json={"id_token": "list-json"}).status_code == 502

        # Existing Google user with mismatched sub -> 401 (CR-01)
        with patch(
            "app.auth.httpx.AsyncClient.get",
            new=AsyncMock(
                return_value=_make_resp(
                    200,
                    {
                        "aud": "client-123.apps.googleusercontent.com",
                        "email": "verified.user@gmail.com",
                        "email_verified": "true",
                        "sub": "different-google-sub-000",
                    },
                )
            ),
        ):
            mismatch_res = client.post("/api/auth/google", json={"id_token": "wrong-sub-token"})
            assert mismatch_res.status_code == 401

        # Existing email/password user cannot be hijacked via Google login -> 409 (CR-01)
        email_signup = client.post(
            "/api/auth/signup",
            json={"email": "victim@gmail.com", "password": "secret-password", "name": "Victim"},
            headers={"x-forwarded-proto": "https"},
        )
        assert email_signup.status_code == 200
        set_cookie_hdr = email_signup.headers.get("set-cookie", "").lower()
        assert "httponly" in set_cookie_hdr
        assert "secure" in set_cookie_hdr

        with patch(
            "app.auth.httpx.AsyncClient.get",
            new=AsyncMock(
                return_value=_make_resp(
                    200,
                    {
                        "aud": "client-123.apps.googleusercontent.com",
                        "email": "victim@gmail.com",
                        "email_verified": "true",
                        "sub": "google-sub-victim",
                    },
                )
            ),
        ):
            hijack_res = client.post("/api/auth/google", json={"id_token": "victim-google-token"})
            assert hijack_res.status_code == 409


def test_request_state_single_read_on_paid_endpoints(tmp_path, monkeypatch):
    from starlette.requests import Request
    import app.auth as auth_mod
    import app.db as db_mod
    import app.main as main_mod
    from app.models import ClipFileResult
    from app.queue_manager import queue_manager

    monkeypatch.setattr(settings, "temp_dir", tmp_path / "tmp_clips")
    settings.temp_dir.mkdir(parents=True, exist_ok=True)

    mock_info = VideoInfoResponse(
        video_id="dQw4w9WgXcQ",
        title="Single Read Test Video",
        uploader="Open Media",
        duration=120,
        thumbnail="https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg",
        webpage_url="https://www.youtube.com/watch?v=dQw4w9WgXcQ",
        is_live=False,
        audio_tracks=[AudioTrackOption(id="en", label="English (Original)", language="en", is_original=True)],
        qualities=[QualityOption(label="720p", height=720)],
        formats=["mp4", "webm", "mp3"],
        subtitles=[],
    )

    with TestClient(app) as client:
        signup = client.post(
            "/api/auth/signup",
            json={"email": "cache@example.com", "password": "secret123", "name": "Cache User"},
        )
        assert signup.status_code == 200
        headers = {"Authorization": f"Bearer {signup.json()['access_token']}"}

        # Unpaid user gets 402
        unpaid_res = client.post(
            "/api/clip",
            headers=headers,
            json={
                "url": "https://youtu.be/dQw4w9WgXcQ",
                "segments": [{"label": "Intro", "start_seconds": 0, "end_seconds": 10}],
            },
        )
        assert unpaid_res.status_code == 402
        assert "subscription required" in unpaid_res.json()["detail"].lower()

        # Activate subscription
        chk = client.post(
            "/api/billing/checkout",
            headers=headers,
            json={"plan_id": "1-day", "currency": "INR", "gateway": "razorpay"},
        )
        assert chk.status_code == 200
        wh = client.post(
            "/api/billing/webhook/simulate",
            headers=headers,
            json={"order_id": chk.json()["order_id"]},
        )
        assert wh.status_code == 200

        counts = {"user": 0, "sub": 0, "fair_use": 0, "decode": 0}
        orig_get_user = db_mod.get_user_by_id
        orig_get_sub = db_mod.get_subscription_summary
        orig_get_fair_use = db_mod.get_fair_use_settings
        orig_decode = auth_mod.decode_access_token

        def spy_get_user(user_id: str):
            counts["user"] += 1
            return orig_get_user(user_id)

        def spy_get_sub(user_id: str):
            counts["sub"] += 1
            return orig_get_sub(user_id)

        def spy_get_fair_use():
            counts["fair_use"] += 1
            return orig_get_fair_use()

        def spy_decode(token: str):
            counts["decode"] += 1
            return orig_decode(token)

        monkeypatch.setattr(auth_mod, "get_user_by_id", spy_get_user)
        monkeypatch.setattr(auth_mod, "get_subscription_summary", spy_get_sub)
        monkeypatch.setattr(main_mod, "get_subscription_summary", spy_get_sub)
        monkeypatch.setattr(db_mod, "get_fair_use_settings", spy_get_fair_use)
        if hasattr(main_mod, "get_fair_use_settings"):
            monkeypatch.setattr(main_mod, "get_fair_use_settings", spy_get_fair_use)
        monkeypatch.setattr(auth_mod, "decode_access_token", spy_decode)

        # 1. POST /api/clip -> at most 1 user lookup, 1 subscription lookup, 1 fair-use lookup
        counts.update({"user": 0, "sub": 0, "fair_use": 0, "decode": 0})
        monkeypatch.setattr(queue_manager, "_processor_fn", AsyncMock())
        with patch("app.main.fetch_video_info", new=AsyncMock(return_value=mock_info)):
            with patch("app.main.process_clip_job", new=AsyncMock()):
                clip_res = client.post(
                    "/api/clip",
                    headers=headers,
                    json={
                        "url": "https://youtu.be/dQw4w9WgXcQ",
                        "segments": [{"label": "Intro", "start_seconds": 0, "end_seconds": 10}],
                        "confirmed_rights": True,
                    },
                )
        assert clip_res.status_code == 202
        assert counts["user"] == 1
        assert counts["sub"] == 1
        assert counts["fair_use"] == 1
        job_id = clip_res.json()["job_id"]

        # 2. GET /api/status/{job_id} -> 1 user lookup, 1 subscription lookup
        counts.update({"user": 0, "sub": 0, "fair_use": 0, "decode": 0})
        status_res = client.get(f"/api/status/{job_id}", headers=headers)
        assert status_res.status_code == 200
        assert counts["user"] == 1
        assert counts["sub"] == 1

        # Prepare completed clip file for download test
        job_dir = settings.temp_dir / job_id
        job_dir.mkdir(parents=True, exist_ok=True)
        clip_file = job_dir / "clip_0_intro.mp4"
        clip_file.write_bytes(b"fake-mp4-data")
        job_obj = queue_manager._jobs[job_id]
        job_obj.status = "completed"
        job_obj.progress = 100
        job_obj.results = [
            ClipFileResult(
                index=0,
                label="Intro",
                filename="intro.mp4",
                file_size_bytes=13,
                duration_seconds=10.0,
                download_url=f"/api/download/{job_id}?index=0",
                preview_url=f"/api/download/{job_id}?index=0&preview=1",
            )
        ]

        # 3. GET /api/download/{job_id} -> 1 user lookup, 1 subscription lookup
        counts.update({"user": 0, "sub": 0, "fair_use": 0, "decode": 0})
        dl_res = client.get(f"/api/download/{job_id}", headers=headers)
        assert dl_res.status_code == 200
        assert counts["user"] == 1
        assert counts["sub"] == 1

        # 4. Repeated get_optional_user on unauthenticated Request caches None via _UNSET
        counts.update({"user": 0, "sub": 0, "fair_use": 0, "decode": 0})
        scope = {
            "type": "http",
            "method": "GET",
            "path": "/api/clip",
            "headers": [(b"authorization", b"Bearer invalid.token.here")],
            "query_string": b"",
        }
        req = Request(scope)
        assert auth_mod.get_optional_user(req) is None
        assert auth_mod.get_optional_user(req) is None
        assert counts["decode"] == 1
        assert counts["user"] == 0


def test_youtube_bot_error_mapping_and_fallback_extraction(tmp_path, monkeypatch):
    import base64
    from app import youtube as yt_mod

    bot_err = yt_mod.map_ytdlp_error(Exception("ERROR: [youtube] x: Sign in to confirm you're not a bot."))
    assert bot_err.status_code == 503
    assert "bot check" in bot_err.detail.lower()

    rate_err = yt_mod.map_ytdlp_error(Exception("HTTP Error 429: Too Many Requests"))
    assert rate_err.status_code == 503

    timeout_err = yt_mod.map_ytdlp_error(Exception("Unable to download API page: The read operation timed out"))
    assert timeout_err.status_code == 504

    sanitized_err = yt_mod.map_ytdlp_error(
        Exception("ERROR: [youtube] Fghb_ONEqDA: Failed to extract any player response; please report this issue on https://github.com")
    )
    assert sanitized_err.status_code == 502
    assert "please report" not in sanitized_err.detail.lower()

    captured_bot = yt_mod.map_ytdlp_error(
        Exception("ERROR: [youtube] Fghb_ONEqDA: Failed to extract any player response"),
        ["WARNING: [youtube] Fghb_ONEqDA: Sign in to confirm you're not a bot"],
    )
    assert captured_bot.status_code == 503
    assert "bot check" in captured_bot.detail.lower()

    captured_warn_502 = yt_mod.map_ytdlp_error(
        Exception("ERROR: [youtube] Fghb_ONEqDA: Failed to extract any player response; please report this issue"),
        ["WARNING: [youtube] Unable to download API page: HTTP Error 403: Forbidden"],
    )
    assert captured_warn_502.status_code == 502
    assert "HTTP Error 403" in captured_warn_502.detail
    assert "please report" not in captured_warn_502.detail

    monkeypatch.setattr(settings, "temp_dir", tmp_path)
    cookie_txt = "# Netscape HTTP Cookie File\n.youtube.com\tTRUE\t/\tTRUE\t0\tPREF\t1\n"
    monkeypatch.setattr(
        settings,
        "youtube_cookies",
        "base64:" + base64.b64encode(cookie_txt.encode("utf-8")).decode("ascii"),
    )
    monkeypatch.setattr(settings, "yt_dlp_proxy", "http://127.0.0.1:8888")

    attempts = []

    class FakeYDL:
        def __init__(self, opts):
            self.opts = opts

        def __enter__(self):
            return self

        def __exit__(self, *args):
            return False

        def extract_info(self, url, download=False):
            attempts.append(self.opts.get("extractor_args"))
            if len(attempts) == 1:
                raise yt_mod.DownloadError("Sign in to confirm you're not a bot")
            return {"id": "Fghb_ONEqDA", "title": "Recovered Video"}

    with patch.object(yt_mod, "YoutubeDL", FakeYDL):
        info = yt_mod.extract_info_with_fallback("https://www.youtube.com/watch?v=Fghb_ONEqDA", {"skip_download": True})
    assert info["id"] == "Fghb_ONEqDA"
    assert len(attempts) == 2
    assert (tmp_path / ".yt_cookies.txt").read_text(encoding="utf-8") == cookie_txt

    # Private video errors must fail fast without cycling through fallback clients
    fast_fail_attempts = 0

    class FastFailYDL(FakeYDL):
        def extract_info(self, url, download=False):
            nonlocal fast_fail_attempts
            fast_fail_attempts += 1
            raise yt_mod.DownloadError("Private video. Sign in if you've been granted access")

    with patch.object(yt_mod, "YoutubeDL", FastFailYDL):
        with pytest.raises(yt_mod.DownloadError):
            yt_mod.extract_info_with_fallback("https://www.youtube.com/watch?v=Fghb_ONEqDA")
    assert fast_fail_attempts == 1


def test_multi_platform_url_resolution_ssrf_and_embeds():
    import asyncio
    from fastapi import HTTPException
    from app import youtube as yt_mod

    # Accepted platforms
    tw_url, _, tw_is_yt, tw_plat, tw_label = yt_mod.resolve_media_target("https://www.twitch.tv/videos/2145678901")
    assert tw_is_yt is False and tw_plat == "twitch" and tw_label == "Twitch"
    assert yt_mod._build_embed_url("twitch", "2145678901", tw_url) == "https://player.twitch.tv/?video=2145678901&autoplay=false"

    tw_clip_url, _, _, tw_clip_plat, _ = yt_mod.resolve_media_target("https://clips.twitch.tv/FunnyClipSlug")
    assert tw_clip_plat == "twitch"
    assert yt_mod._build_embed_url("twitch", "FunnyClipSlug", tw_clip_url) == "https://clips.twitch.tv/embed?clip=FunnyClipSlug&autoplay=false"

    gd_url, _, gd_is_yt, gd_plat, _ = yt_mod.resolve_media_target("https://drive.google.com/file/d/1AbCdEfGhIjKlMnOp/view?usp=sharing")
    assert gd_is_yt is False and gd_plat == "google_drive"
    assert yt_mod._build_embed_url("google_drive", "1AbCdEfGhIjKlMnOp", gd_url) == "https://drive.google.com/file/d/1AbCdEfGhIjKlMnOp/preview"

    kick_url, _, kick_is_yt, kick_plat, kick_label = yt_mod.resolve_media_target("https://kick.com/creator/clips/clip_01ABC")
    assert kick_is_yt is False and kick_plat == "kick" and kick_label == "Kick"
    assert yt_mod._build_embed_url("kick", "clip_01ABC", kick_url) is None

    # SSRF & disallowed scheme protections
    for bad_url in [
        "http://127.0.0.1:8000/secret",
        "http://169.254.169.254/latest/meta-data/",
        "http://10.0.0.1/internal.mp4",
        "http://localhost/video.mp4",
        "file:///etc/passwd",
        "javascript:alert(1)",
    ]:
        with pytest.raises(HTTPException) as exc:
            yt_mod.resolve_media_target(bad_url)
        assert exc.value.status_code == 400

    # End-to-end fetch_video_info on single-stream direct format (e.g. Google Drive / generic MP4 without formats list)
    mock_raw = {
        "id": "1AbCdEfGhIjKlMnOp",
        "title": "Podcast Episode Raw Cut",
        "uploader": "Studio Drive",
        "duration": 95.4,
        "url": "https://cdn.example.com/raw.mp4",
        "ext": "mp4",
        "extractor_key": "GoogleDrive",
    }
    with patch("app.youtube._fetch_info_sync", return_value=mock_raw):
        info = asyncio.run(yt_mod.fetch_video_info("https://drive.google.com/file/d/1AbCdEfGhIjKlMnOp/view"))
    assert info.platform == "google_drive"
    assert info.embed_url == "https://drive.google.com/file/d/1AbCdEfGhIjKlMnOp/preview"
    assert info.duration == 95
    assert info.thumbnail == ""
    assert [q.label for q in info.qualities] == ["1080p"]


def test_complimentary_owner_email_gets_free_access():
    with TestClient(app) as client:
        owner_signup = client.post(
            "/api/auth/signup",
            json={
                "email": "smrutiranjandas2619@gmail.com",
                "password": "owner-password-123",
                "name": "Owner",
            },
        )
        assert owner_signup.status_code == 200
        owner_data = owner_signup.json()
        assert owner_data["subscription"]["has_active_plan"] is True
        assert owner_data["subscription"]["plan_name"] == "Owner Pass (Free)"
        owner_token = owner_data["access_token"]

        mock_info = VideoInfoResponse(
            video_id="dQw4w9WgXcQ",
            title="Owner Clip",
            uploader="Owner",
            duration=120,
            thumbnail="https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg",
            webpage_url="https://www.youtube.com/watch?v=dQw4w9WgXcQ",
            is_live=False,
            audio_tracks=[AudioTrackOption(id="en", label="English (Original)", language="en", is_original=True)],
            qualities=[QualityOption(label="720p", height=720)],
            formats=["mp4", "webm", "mp3"],
            subtitles=[],
        )
        from app.queue_manager import queue_manager

        with patch("app.main.fetch_video_info", new=AsyncMock(return_value=mock_info)), patch.object(
            queue_manager, "_processor_fn", new=AsyncMock()
        ):
            clip_res = client.post(
                "/api/clip",
                headers={"Authorization": f"Bearer {owner_token}"},
                json={
                    "url": "https://youtu.be/dQw4w9WgXcQ",
                    "segments": [{"label": "Clip 1", "start_seconds": 0, "end_seconds": 15}],
                    "confirmed_rights": True,
                },
            )
            assert clip_res.status_code == 202

        # Regular users must still require a paid pass
        other_signup = client.post(
            "/api/auth/signup",
            json={
                "email": "regular-user@example.com",
                "password": "user-password-123",
                "name": "Regular",
            },
        )
        assert other_signup.status_code == 200
        assert other_signup.json()["subscription"]["has_active_plan"] is False


def test_postgres_adapter_and_atomic_daily_usage(monkeypatch):
    from app import db as db_mod

    # 1. SQLite WAL mode & atomic daily usage accumulation
    with db_mod.get_conn() as conn:
        mode = conn.execute("PRAGMA journal_mode").fetchone()[0]
    assert str(mode).lower() == "wal"

    assert db_mod.increment_daily_usage("usr_atomic", 3) == 3
    assert db_mod.increment_daily_usage("usr_atomic", 4) == 7

    # 2. PostgreSQL URL normalization & ? -> %s adapter translation
    monkeypatch.setattr(settings, "database_url", "postgres://user:pass@host.example.com/cliper?sslmode=require")
    assert db_mod._normalized_database_url() == "postgresql://user:pass@host.example.com/cliper?sslmode=require"

    executed = []

    class FakeRawCur:
        def execute(self, sql, params=None):
            executed.append((sql, params))

        def fetchone(self):
            return {"count": 5}

        def fetchall(self):
            return [{"id": "u1"}]

    adapter = db_mod._PgCursorAdapter(FakeRawCur())
    adapter.execute("SELECT COUNT(*) AS count FROM users WHERE id = ?", ("u1",))
    assert executed[0] == ("SELECT COUNT(*) AS count FROM users WHERE id = %s", ("u1",))
    row = adapter.fetchone()
    assert row is not None and row[0] == 5 and row["count"] == 5


def test_unlimited_batch_clips_over_200():
    with TestClient(app) as client:
        owner_signup = client.post(
            "/api/auth/signup",
            json={
                "email": "smrutiranjandas2619@gmail.com",
                "password": "owner-password-123",
                "name": "Owner",
            },
        )
        assert owner_signup.status_code == 200
        owner_token = owner_signup.json()["access_token"]

        mock_info = VideoInfoResponse(
            video_id="longvid001",
            title="Long Stream",
            uploader="Owner",
            duration=25728,
            thumbnail="https://i.ytimg.com/vi/longvid001/hqdefault.jpg",
            webpage_url="https://www.youtube.com/watch?v=longvid001",
            is_live=False,
            audio_tracks=[AudioTrackOption(id="en", label="English (Original)", language="en", is_original=True)],
            qualities=[QualityOption(label="720p", height=720)],
            formats=["mp4", "webm", "mp3"],
            subtitles=[],
        )
        segments = [
            {"label": f"Clip {i + 1}", "start_seconds": i * 30, "end_seconds": (i + 1) * 30}
            for i in range(250)
        ]

        from app.queue_manager import queue_manager

        with patch("app.main.fetch_video_info", new=AsyncMock(return_value=mock_info)), patch.object(
            queue_manager, "_processor_fn", new=AsyncMock()
        ):
            clip_res = client.post(
                "/api/clip",
                headers={"Authorization": f"Bearer {owner_token}"},
                json={
                    "url": "https://youtu.be/longvid001",
                    "segments": segments,
                    "confirmed_rights": True,
                },
            )
            assert clip_res.status_code == 202


def test_processor_window_grouping_and_format_selector():
    from app.models import ClipRequest, ClipSegment
    from app.processor import _build_format_selector, _group_segments_into_windows

    segs = [
        ClipSegment(label="Clip 1", start_seconds=10, end_seconds=40),
        ClipSegment(label="Clip 2", start_seconds=50, end_seconds=80),
        ClipSegment(label="Clip 3", start_seconds=3600, end_seconds=3630),
    ]
    windows = _group_segments_into_windows(segs, gap_seconds=20.0)
    assert len(windows) == 2
    assert windows[0][0] == 10 and windows[0][1] == 80 and len(windows[0][2]) == 2
    assert windows[1][0] == 3600 and windows[1][1] == 3630 and len(windows[1][2]) == 1

    req = ClipRequest(
        url="https://youtu.be/dQw4w9WgXcQ",
        segments=[segs[0]],
        quality="1080p",
        format="mp4",
    )
    fmt = _build_format_selector(req)
    assert "vcodec^=avc1" in fmt
    assert "vcodec!^=av01" in fmt






