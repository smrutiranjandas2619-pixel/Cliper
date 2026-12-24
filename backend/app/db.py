import hashlib
import hmac
import json
import secrets
import sqlite3
from contextlib import contextmanager
from datetime import datetime, timedelta, timezone
from typing import Any, Iterator

from app.config import settings

try:
    import psycopg
    from psycopg.rows import dict_row
    DB_INTEGRITY_ERRORS: tuple[type[BaseException], ...] = (sqlite3.IntegrityError, psycopg.IntegrityError)
except Exception:  # pragma: no cover - optional dependency fallback
    psycopg = None  # type: ignore[assignment]
    dict_row = None  # type: ignore[assignment]
    DB_INTEGRITY_ERRORS = (sqlite3.IntegrityError,)

DEFAULT_PLANS = [
    ("1-day", "1 Day", 1, 49.0, 0.99, "Low-Risk Pass", 1),
    ("weekly", "Weekly", 7, 99.0, 1.49, "", 2),
    ("monthly", "Monthly", 30, 199.0, 2.99, "Most Popular", 3),
    ("6-months", "6 Months", 180, 499.0, 7.99, "", 4),
    ("yearly", "Yearly", 365, 799.0, 11.99, "Best Value", 5),
]


def hash_password(password: str) -> str:
    salt = secrets.token_hex(16)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt.encode("utf-8"), 120_000).hex()
    return f"{salt}${digest}"


def verify_password(password: str, stored: str | None) -> bool:
    if not stored or "$" not in stored:
        return False
    salt, expected = stored.split("$", 1)
    actual = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt.encode("utf-8"), 120_000).hex()
    return hmac.compare_digest(actual, expected)


class _PgRow(dict):
    """Dict row supporting both row['col'] and row[0] indexing like sqlite3.Row."""

    def __getitem__(self, key: Any) -> Any:
        if isinstance(key, int):
            return list(self.values())[key]
        return super().__getitem__(key)


class _PgCursorAdapter:
    def __init__(self, cur: Any) -> None:
        self._cur = cur

    def execute(self, sql: str, params: tuple[Any, ...] | list[Any] | None = None) -> "_PgCursorAdapter":
        pg_sql = sql.replace("?", "%s")
        if params is None:
            self._cur.execute(pg_sql)
        else:
            self._cur.execute(pg_sql, params)
        return self

    def executescript(self, script: str) -> None:
        for stmt in script.split(";"):
            cleaned = stmt.strip()
            if cleaned:
                self._cur.execute(cleaned)

    def fetchone(self) -> _PgRow | None:
        row = self._cur.fetchone()
        return _PgRow(row) if row is not None else None

    def fetchall(self) -> list[_PgRow]:
        return [_PgRow(r) for r in self._cur.fetchall()]


class _PgConnAdapter:
    def __init__(self, raw_conn: Any) -> None:
        self._conn = raw_conn

    def cursor(self) -> _PgCursorAdapter:
        return _PgCursorAdapter(self._conn.cursor())

    def execute(self, sql: str, params: tuple[Any, ...] | list[Any] | None = None) -> _PgCursorAdapter:
        cur = self.cursor()
        return cur.execute(sql, params)

    def commit(self) -> None:
        self._conn.commit()

    def rollback(self) -> None:
        self._conn.rollback()

    def close(self) -> None:
        self._conn.close()


def _normalized_database_url() -> str | None:
    raw = (settings.database_url or "").strip()
    if not raw:
        return None
    if raw.startswith("postgres://"):
        return "postgresql://" + raw[len("postgres://") :]
    return raw


@contextmanager
def get_conn() -> Iterator[Any]:
    pg_url = _normalized_database_url()
    if pg_url:
        if psycopg is None or dict_row is None:
            raise RuntimeError("DATABASE_URL is configured but psycopg is not installed.")
        conn = _PgConnAdapter(psycopg.connect(pg_url, row_factory=dict_row))
        try:
            yield conn
            conn.commit()
        except Exception:
            conn.rollback()
            raise
        finally:
            conn.close()
        return

    conn = sqlite3.connect(str(settings.db_path), timeout=5.0, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA busy_timeout=5000")
    try:
        yield conn
        conn.commit()
    finally:
        conn.close()


def init_db() -> None:
    pg_url = _normalized_database_url()
    schema_sql = """
            CREATE TABLE IF NOT EXISTS users (
                id TEXT PRIMARY KEY,
                email TEXT UNIQUE NOT NULL,
                name TEXT NOT NULL,
                password_hash TEXT,
                auth_provider TEXT NOT NULL DEFAULT 'email',
                google_sub TEXT,
                is_admin INTEGER NOT NULL DEFAULT 0,
                token_version INTEGER NOT NULL DEFAULT 1,
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS plans (
                id TEXT PRIMARY KEY,
                slug TEXT UNIQUE NOT NULL,
                name TEXT NOT NULL,
                duration_days INTEGER NOT NULL,
                price_inr REAL NOT NULL,
                price_usd REAL NOT NULL,
                badge TEXT NOT NULL DEFAULT '',
                sort_order INTEGER NOT NULL DEFAULT 0,
                is_active INTEGER NOT NULL DEFAULT 1
            );

            CREATE TABLE IF NOT EXISTS subscriptions (
                id TEXT PRIMARY KEY,
                user_id TEXT NOT NULL,
                plan_id TEXT NOT NULL,
                plan_name TEXT NOT NULL,
                starts_at TEXT NOT NULL,
                expires_at TEXT NOT NULL,
                status TEXT NOT NULL,
                amount_paid REAL NOT NULL,
                currency TEXT NOT NULL,
                gateway TEXT NOT NULL,
                payment_id TEXT NOT NULL,
                created_at TEXT NOT NULL,
                FOREIGN KEY (user_id) REFERENCES users(id)
            );

            CREATE TABLE IF NOT EXISTS payment_orders (
                order_id TEXT PRIMARY KEY,
                user_id TEXT NOT NULL,
                plan_id TEXT NOT NULL,
                currency TEXT NOT NULL,
                amount REAL NOT NULL,
                gateway TEXT NOT NULL,
                status TEXT NOT NULL,
                gateway_order_id TEXT,
                created_at TEXT NOT NULL,
                paid_at TEXT
            );

            CREATE TABLE IF NOT EXISTS app_settings (
                key TEXT PRIMARY KEY,
                value TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS daily_usage (
                user_id TEXT NOT NULL,
                usage_date TEXT NOT NULL,
                clips_count INTEGER NOT NULL DEFAULT 0,
                PRIMARY KEY (user_id, usage_date)
            );

            CREATE TABLE IF NOT EXISTS clip_history (
                job_id TEXT PRIMARY KEY,
                user_id TEXT NOT NULL,
                video_title TEXT NOT NULL,
                video_id TEXT NOT NULL,
                thumbnail TEXT NOT NULL,
                format TEXT NOT NULL,
                quality TEXT NOT NULL,
                aspect_ratio TEXT NOT NULL,
                created_at TEXT NOT NULL,
                expires_at TEXT NOT NULL,
                results_json TEXT NOT NULL DEFAULT '[]',
                zip_download_url TEXT,
                downloaded_count INTEGER NOT NULL DEFAULT 0
            );
            """
    with get_conn() as conn:
        cur = conn.cursor()
        if not pg_url:
            conn.execute("PRAGMA journal_mode=WAL")
        cur.executescript(schema_sql)

        if pg_url:
            cur.execute("ALTER TABLE users ADD COLUMN IF NOT EXISTS token_version INTEGER NOT NULL DEFAULT 1")
        else:
            # Idempotent migration for existing databases created before token_version
            user_cols = {row["name"] for row in cur.execute("PRAGMA table_info(users)").fetchall()}
            if "token_version" not in user_cols:
                cur.execute("ALTER TABLE users ADD COLUMN token_version INTEGER NOT NULL DEFAULT 1")

        # Seed default paid plans if empty
        existing_plans = cur.execute("SELECT COUNT(*) FROM plans").fetchone()[0]
        if existing_plans == 0:
            for slug, name, days, inr, usd, badge, order in DEFAULT_PLANS:
                cur.execute(
                    """
                    INSERT INTO plans (id, slug, name, duration_days, price_inr, price_usd, badge, sort_order, is_active)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)
                    """,
                    (slug, slug, name, days, inr, usd, badge, order),
                )

        # Seed fair-use settings
        cur.execute(
            "INSERT INTO app_settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO NOTHING",
            ("daily_clip_limit", str(settings.default_daily_clip_limit)),
        )
        cur.execute(
            "INSERT INTO app_settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO NOTHING",
            ("max_clip_duration_seconds", str(settings.default_max_clip_duration_seconds)),
        )

        # Seed default admin user if not exists
        admin_row = cur.execute("SELECT id FROM users WHERE email = ?", (settings.default_admin_email.lower(),)).fetchone()
        if not admin_row:
            cur.execute(
                """
                INSERT INTO users (id, email, name, password_hash, auth_provider, is_admin, created_at)
                VALUES (?, ?, ?, ?, 'email', 1, ?)
                """,
                (
                    f"usr_{secrets.token_hex(8)}",
                    settings.default_admin_email.lower(),
                    "Cliper Admin",
                    hash_password(settings.default_admin_password),
                    datetime.now(timezone.utc).isoformat(),
                ),
            )


def get_fair_use_settings() -> dict[str, int]:
    with get_conn() as conn:
        rows = conn.execute("SELECT key, value FROM app_settings").fetchall()
    data = {r["key"]: r["value"] for r in rows}
    return {
        "daily_clip_limit": int(data.get("daily_clip_limit", settings.default_daily_clip_limit)),
        "max_clip_duration_seconds": int(
            data.get("max_clip_duration_seconds", settings.default_max_clip_duration_seconds)
        ),
    }


def update_fair_use_settings(daily_clip_limit: int, max_clip_duration_seconds: int) -> dict[str, int]:
    with get_conn() as conn:
        conn.execute(
            "INSERT INTO app_settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value",
            ("daily_clip_limit", str(daily_clip_limit)),
        )
        conn.execute(
            "INSERT INTO app_settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value",
            ("max_clip_duration_seconds", str(max_clip_duration_seconds)),
        )
    return {
        "daily_clip_limit": daily_clip_limit,
        "max_clip_duration_seconds": max_clip_duration_seconds,
    }


def list_plans(include_inactive: bool = False) -> list[dict[str, Any]]:
    with get_conn() as conn:
        if include_inactive:
            rows = conn.execute("SELECT * FROM plans ORDER BY sort_order ASC").fetchall()
        else:
            rows = conn.execute("SELECT * FROM plans WHERE is_active = 1 ORDER BY sort_order ASC").fetchall()
    return [dict(r) for r in rows]


def get_plan(plan_id: str) -> dict[str, Any] | None:
    with get_conn() as conn:
        row = conn.execute("SELECT * FROM plans WHERE id = ? OR slug = ?", (plan_id, plan_id)).fetchone()
    return dict(row) if row else None


def get_user_by_id(user_id: str) -> dict[str, Any] | None:
    with get_conn() as conn:
        row = conn.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()
    return dict(row) if row else None


def get_user_by_email(email: str) -> dict[str, Any] | None:
    with get_conn() as conn:
        row = conn.execute("SELECT * FROM users WHERE email = ?", (email.lower().strip(),)).fetchone()
    return dict(row) if row else None


def increment_token_version(user_id: str) -> int:
    """Atomically increment and return a user's token_version."""
    with get_conn() as conn:
        conn.execute(
            "UPDATE users SET token_version = token_version + 1 WHERE id = ?",
            (user_id,),
        )
        row = conn.execute(
            "SELECT token_version FROM users WHERE id = ?",
            (user_id,),
        ).fetchone()
    return int(row["token_version"]) if row else 1


def update_user_password(user_id: str, new_password: str) -> None:
    """Update password hash and atomically revoke all existing sessions."""
    pw_hash = hash_password(new_password)
    with get_conn() as conn:
        conn.execute(
            "UPDATE users SET password_hash = ?, token_version = token_version + 1 WHERE id = ?",
            (pw_hash, user_id),
        )


def update_user_role(user_id: str, is_admin: bool) -> None:
    """Update admin role and atomically revoke all existing sessions."""
    with get_conn() as conn:
        conn.execute(
            "UPDATE users SET is_admin = ?, token_version = token_version + 1 WHERE id = ?",
            (1 if is_admin else 0, user_id),
        )


def get_subscription_summary(user_id: str) -> dict[str, Any]:
    now = datetime.now(timezone.utc)
    today = now.strftime("%Y-%m-%d")
    fair_use = get_fair_use_settings()

    with get_conn() as conn:
        user_row = conn.execute(
            "SELECT email FROM users WHERE id = ?",
            (user_id,),
        ).fetchone()
        rows = conn.execute(
            """
            SELECT * FROM subscriptions
            WHERE user_id = ?
            ORDER BY expires_at DESC
            """,
            (user_id,),
        ).fetchall()
        usage_row = conn.execute(
            "SELECT clips_count FROM daily_usage WHERE user_id = ? AND usage_date = ?",
            (user_id, today),
        ).fetchone()

    clips_used_today = int(usage_row["clips_count"]) if usage_row else 0

    vip_emails = {
        e.strip().lower()
        for e in (settings.complimentary_emails or "").split(",")
        if e.strip()
    }
    if user_row and str(user_row["email"]).lower().strip() in vip_emails:
        return {
            "has_active_plan": True,
            "status": "active",
            "plan_id": "owner-complimentary",
            "plan_name": "Owner Pass (Free)",
            "expires_at": "2099-12-31T23:59:59+00:00",
            "days_remaining": 36500,
            "clips_used_today": clips_used_today,
            "daily_clip_limit": max(fair_use["daily_clip_limit"], 1000000),
            "max_clip_duration_seconds": max(fair_use["max_clip_duration_seconds"], 3600),
        }

    latest = dict(rows[0]) if rows else None

    if not latest:
        return {
            "has_active_plan": False,
            "status": "none",
            "plan_id": None,
            "plan_name": None,
            "expires_at": None,
            "days_remaining": 0,
            "clips_used_today": clips_used_today,
            "daily_clip_limit": fair_use["daily_clip_limit"],
            "max_clip_duration_seconds": fair_use["max_clip_duration_seconds"],
        }

    expires_dt = datetime.fromisoformat(latest["expires_at"])
    if expires_dt.tzinfo is None:
        expires_dt = expires_dt.replace(tzinfo=timezone.utc)

    is_active = expires_dt > now
    seconds_left = max(0, (expires_dt - now).total_seconds())
    days_remaining = int((seconds_left + 86399) // 86400) if is_active else 0

    return {
        "has_active_plan": is_active,
        "status": "active" if is_active else "expired",
        "plan_id": latest["plan_id"],
        "plan_name": latest["plan_name"],
        "expires_at": latest["expires_at"],
        "days_remaining": days_remaining,
        "clips_used_today": clips_used_today,
        "daily_clip_limit": fair_use["daily_clip_limit"],
        "max_clip_duration_seconds": fair_use["max_clip_duration_seconds"],
    }


def activate_or_extend_subscription(
    user_id: str,
    plan: dict[str, Any],
    currency: str,
    amount_paid: float,
    gateway: str,
    payment_id: str,
) -> dict[str, Any]:
    """Activate a new plan, or extend the existing end date if a plan is already active."""
    now = datetime.now(timezone.utc)
    current = get_subscription_summary(user_id)

    base_dt = now
    if current["has_active_plan"] and current["expires_at"]:
        prev_exp = datetime.fromisoformat(current["expires_at"])
        if prev_exp.tzinfo is None:
            prev_exp = prev_exp.replace(tzinfo=timezone.utc)
        if prev_exp > now:
            base_dt = prev_exp

    new_expires = base_dt + timedelta(days=int(plan["duration_days"]))
    sub_id = f"sub_{secrets.token_hex(8)}"

    with get_conn() as conn:
        conn.execute(
            """
            INSERT INTO subscriptions (
                id, user_id, plan_id, plan_name, starts_at, expires_at,
                status, amount_paid, currency, gateway, payment_id, created_at
            )
            VALUES (?, ?, ?, ?, ?, ?, 'active', ?, ?, ?, ?, ?)
            """,
            (
                sub_id,
                user_id,
                plan["id"],
                plan["name"],
                now.isoformat(),
                new_expires.isoformat(),
                amount_paid,
                currency,
                gateway,
                payment_id,
                now.isoformat(),
            ),
        )
    return get_subscription_summary(user_id)


def increment_daily_usage(user_id: str, clip_count: int) -> int:
    today = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    with get_conn() as conn:
        conn.execute(
            """
            INSERT INTO daily_usage (user_id, usage_date, clips_count)
            VALUES (?, ?, ?)
            ON CONFLICT (user_id, usage_date) DO UPDATE
            SET clips_count = daily_usage.clips_count + EXCLUDED.clips_count
            """,
            (user_id, today, clip_count),
        )
        row = conn.execute(
            "SELECT clips_count FROM daily_usage WHERE user_id = ? AND usage_date = ?",
            (user_id, today),
        ).fetchone()
    return int(row["clips_count"]) if row else clip_count


def upsert_clip_history(
    job_id: str,
    user_id: str,
    video_title: str,
    video_id: str,
    thumbnail: str,
    fmt: str,
    quality: str,
    aspect_ratio: str,
    created_at: str,
    expires_at: str,
    results: list[dict[str, Any]] | None = None,
    zip_download_url: str | None = None,
) -> None:
    with get_conn() as conn:
        existing = conn.execute("SELECT downloaded_count FROM clip_history WHERE job_id = ?", (job_id,)).fetchone()
        dl_count = int(existing["downloaded_count"]) if existing else 0
        conn.execute(
            """
            INSERT INTO clip_history (
                job_id, user_id, video_title, video_id, thumbnail, format,
                quality, aspect_ratio, created_at, expires_at, results_json,
                zip_download_url, downloaded_count
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT (job_id) DO UPDATE SET
                video_title = EXCLUDED.video_title,
                video_id = EXCLUDED.video_id,
                thumbnail = EXCLUDED.thumbnail,
                format = EXCLUDED.format,
                quality = EXCLUDED.quality,
                aspect_ratio = EXCLUDED.aspect_ratio,
                created_at = EXCLUDED.created_at,
                expires_at = EXCLUDED.expires_at,
                results_json = EXCLUDED.results_json,
                zip_download_url = EXCLUDED.zip_download_url,
                downloaded_count = EXCLUDED.downloaded_count
            """,
            (
                job_id,
                user_id,
                video_title,
                video_id,
                thumbnail,
                fmt,
                quality,
                aspect_ratio,
                created_at,
                expires_at,
                json.dumps(results or []),
                zip_download_url,
                dl_count,
            ),
        )


def mark_clip_downloaded(job_id: str) -> None:
    with get_conn() as conn:
        conn.execute(
            "UPDATE clip_history SET downloaded_count = downloaded_count + 1 WHERE job_id = ?",
            (job_id,),
        )


def get_user_clip_history(user_id: str) -> list[dict[str, Any]]:
    with get_conn() as conn:
        rows = conn.execute(
            "SELECT * FROM clip_history WHERE user_id = ? ORDER BY created_at DESC LIMIT 50",
            (user_id,),
        ).fetchall()
    out: list[dict[str, Any]] = []
    for r in rows:
        item = dict(r)
        try:
            item["results"] = json.loads(item.pop("results_json", "[]"))
        except Exception:
            item["results"] = []
        out.append(item)
    return out


def get_clip_owner(job_id: str) -> str | None:
    with get_conn() as conn:
        row = conn.execute("SELECT user_id FROM clip_history WHERE job_id = ?", (job_id,)).fetchone()
    return row["user_id"] if row else None
