import json
import sqlite3
from pathlib import Path
from typing import Any, Optional

DB_PATH = Path(__file__).resolve().parent.parent / "data" / "studio.db"


def get_connection() -> sqlite3.Connection:
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(DB_PATH))
    conn.row_factory = sqlite3.Row
    return conn


def init_db() -> None:
    with get_connection() as conn:
        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS projects (
                id TEXT PRIMARY KEY,
                title TEXT NOT NULL,
                mode TEXT NOT NULL,
                aspect_ratio TEXT NOT NULL,
                language TEXT NOT NULL,
                payload_json TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS batch_jobs (
                id TEXT PRIMARY KEY,
                title TEXT NOT NULL,
                status TEXT NOT NULL,
                payload_json TEXT NOT NULL,
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS assets_cache (
                cache_key TEXT PRIMARY KEY,
                asset_type TEXT NOT NULL,
                file_path TEXT NOT NULL,
                license_info TEXT NOT NULL,
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS error_logs (
                id TEXT PRIMARY KEY,
                timestamp TEXT NOT NULL,
                stage TEXT NOT NULL,
                message TEXT NOT NULL,
                remediation TEXT NOT NULL,
                severity TEXT NOT NULL
            );
            """
        )


def upsert_project(project: dict[str, Any], updated_at: str) -> None:
    with get_connection() as conn:
        conn.execute(
            """
            INSERT INTO projects (id, title, mode, aspect_ratio, language, payload_json, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(id) DO UPDATE SET
                title = excluded.title,
                mode = excluded.mode,
                aspect_ratio = excluded.aspect_ratio,
                language = excluded.language,
                payload_json = excluded.payload_json,
                updated_at = excluded.updated_at
            """,
            (
                str(project["id"]),
                str(project.get("title", "Untitled")),
                str(project.get("mode", "film")),
                str(project.get("aspectRatio", "16:9")),
                str(project.get("language", "vi")),
                json.dumps(project, ensure_ascii=False),
                updated_at,
            ),
        )


def list_projects() -> list[dict[str, Any]]:
    with get_connection() as conn:
        rows = conn.execute(
            "SELECT payload_json FROM projects ORDER BY updated_at DESC LIMIT 100"
        ).fetchall()
        return [json.loads(r["payload_json"]) for r in rows]


def get_project(project_id: str) -> Optional[dict[str, Any]]:
    with get_connection() as conn:
        row = conn.execute(
            "SELECT payload_json FROM projects WHERE id = ?", (project_id,)
        ).fetchone()
        return json.loads(row["payload_json"]) if row else None
