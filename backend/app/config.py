from pathlib import Path
from pydantic_settings import BaseSettings, SettingsConfigDict


_ROOT_DIR = Path(__file__).resolve().parent.parent.parent


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=(
            str(_ROOT_DIR / ".env"),
            str(_ROOT_DIR / ".env.local"),
            ".env",
            ".env.local",
        ),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_name: str = "Cliper API"
    cors_origins: str = "http://localhost:5173,http://localhost:3000,http://127.0.0.1:5173"
    temp_dir: Path = Path(__file__).resolve().parent.parent / "tmp_clips"
    db_path: Path = Path(__file__).resolve().parent.parent / "cliper.db"
    database_url: str | None = None
    file_ttl_minutes: int = 60
    cleanup_interval_seconds: int = 120

    # Default fair-use settings (editable from Admin Panel)
    default_daily_clip_limit: int = 100
    default_max_clip_duration_seconds: int = 600
    max_clips_per_batch: int | None = None

    # Queue & Redis (falls back cleanly to in-memory asyncio queue if Redis isn't running)
    redis_url: str | None = None

    # Auth & Admin
    jwt_secret: str = "cliper-jwt-dev-secret-change-in-production"
    jwt_exp_hours: int = 24 * 14
    google_client_id: str | None = None
    default_admin_email: str = "admin@cliper.app"
    default_admin_password: str = "admin1234"
    complimentary_emails: str = "smrutiranjandas2619@gmail.com"

    # Payment Gateways (Razorpay + Stripe)
    razorpay_key_id: str | None = None
    razorpay_key_secret: str | None = None
    razorpay_webhook_secret: str | None = None
    stripe_secret_key: str | None = None
    stripe_webhook_secret: str | None = None

    # YouTube / yt-dlp extraction helpers for cloud deployments
    youtube_cookies: str | None = None
    youtube_cookies_file: str | None = None
    yt_dlp_proxy: str | None = None
    youtube_po_token: str | None = None
    yt_dlp_force_ipv4: bool = False


settings = Settings()
settings.temp_dir.mkdir(parents=True, exist_ok=True)
settings.db_path.parent.mkdir(parents=True, exist_ok=True)
