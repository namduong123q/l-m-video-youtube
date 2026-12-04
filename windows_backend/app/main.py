import os
import shutil
import urllib.error
import urllib.request
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

ENV_PATH = Path(__file__).resolve().parent.parent / ".env"
API_KEY_ENV_NAMES = {
    "gemini": "GEMINI_API_KEY",
    "pexels": "PEXELS_API_KEY",
    "pixabay": "PIXABAY_API_KEY",
}


def _clean_key(raw: str | None) -> str:
    if not raw:
        return ""
    return raw.strip().strip("\"'").strip()


def _mask_key(key: str) -> str:
    if not key:
        return ""
    return "••••" if len(key) <= 8 else f"••••{key[-4:]}"


def _write_env_key(env_name: str, value: str) -> None:
    lines: list[str] = []
    if ENV_PATH.exists():
        lines = ENV_PATH.read_text(encoding="utf-8").splitlines()
    found = False
    out: list[str] = []
    for line in lines:
        if line.startswith(f"{env_name}="):
            if value:
                out.append(f"{env_name}={value}")
            found = True
        else:
            out.append(line)
    if not found and value:
        out.append(f"{env_name}={value}")
    ENV_PATH.write_text("\n".join(out) + "\n", encoding="utf-8")
    if value:
        os.environ[env_name] = value
    else:
        os.environ.pop(env_name, None)

from .db import get_project, init_db, list_projects, upsert_project
from .pipeline.ffmpeg_builder import render_project_bundle
from .providers.implementations import RcloneDriveStorageProvider, YouTubeOfficialUploadProvider

load_dotenv()
init_db()

app = FastAPI(title="AI Video Studio Windows Backend", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000", "http://127.0.0.1:3000"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


class RenderRequest(BaseModel):
    output_dir: str = os.getenv("OUTPUT_DIR", "./output")


class PublishDriveRequest(BaseModel):
    bundle_dir: str
    remote_destination: str = os.getenv("RCLONE_REMOTE", "gdrive:AIVideoStudio")


class PublishYouTubeRequest(BaseModel):
    video_path: str
    metadata: dict[str, Any]
    privacy_status: str = "private"


@app.get("/api/health/tools")
async def health_tools() -> dict[str, Any]:
    ffmpeg_ok = bool(shutil.which("ffmpeg"))
    piper_ok = bool(os.getenv("PIPER_EXE_PATH") or shutil.which("piper"))
    rclone_ok = bool(shutil.which("rclone"))
    has_gemini = bool(os.getenv("GEMINI_API_KEY"))
    return {
        "runtime": "windows-fastapi",
        "tools": [
            {"id": "ffmpeg", "available": ffmpeg_ok, "costTier": "local"},
            {"id": "piper_tts", "available": piper_ok, "costTier": "local"},
            {"id": "rclone", "available": rclone_ok, "costTier": "free"},
            {"id": "gemini_free_tier", "available": has_gemini, "costTier": "free-tier"},
        ],
    }


class ApiKeyRequest(BaseModel):
    provider: str
    apiKey: str = ""


@app.get("/api/settings/api-keys")
async def api_keys_status() -> dict[str, Any]:
    providers = {}
    for provider, env_name in API_KEY_ENV_NAMES.items():
        key = _clean_key(os.getenv(env_name))
        providers[provider] = {
            "configured": bool(key),
            "source": "env" if key else "none",
            "masked": _mask_key(key),
            "envConfigured": bool(key),
        }
    return {"providers": providers}


@app.post("/api/settings/api-keys")
async def api_save_key(req: ApiKeyRequest) -> dict[str, Any]:
    env_name = API_KEY_ENV_NAMES.get(req.provider)
    if not env_name:
        raise HTTPException(status_code=400, detail="Nhà cung cấp không hợp lệ (gemini, pexels hoặc pixabay).")
    key = _clean_key(req.apiKey)
    _write_env_key(env_name, key)
    return {
        "ok": True,
        "provider": req.provider,
        "message": "Đã lưu khóa API vào windows_backend/.env, có hiệu lực ngay." if key else "Đã xóa khóa API.",
    }


@app.post("/api/settings/test")
async def api_test_key(req: ApiKeyRequest) -> dict[str, Any]:
    env_name = API_KEY_ENV_NAMES.get(req.provider)
    if not env_name:
        raise HTTPException(status_code=400, detail="Nhà cung cấp không hợp lệ (gemini, pexels hoặc pixabay).")
    key = _clean_key(req.apiKey) or _clean_key(os.getenv(env_name))
    if not key:
        return {"ok": False, "message": "Chưa có khóa API để kiểm tra. Hãy dán khóa rồi bấm Lưu."}
    if req.provider == "gemini":
        url = f"https://generativelanguage.googleapis.com/v1beta/models?pageSize=1&key={key}"
        request = urllib.request.Request(url)
    elif req.provider == "pexels":
        request = urllib.request.Request(
            "https://api.pexels.com/v1/search?query=nature&per_page=1",
            headers={"Authorization": key},
        )
    else:
        request = urllib.request.Request(f"https://pixabay.com/api/?key={key}&q=nature&per_page=3")
    try:
        with urllib.request.urlopen(request, timeout=10) as resp:
            ok = 200 <= resp.status < 300
            return {"ok": ok, "message": "Kết nối API thành công. Khóa dùng được." if ok else f"API từ chối khóa (HTTP {resp.status})."}
    except urllib.error.HTTPError as exc:
        return {"ok": False, "message": f"API từ chối khóa (HTTP {exc.code}). Kiểm tra lại khóa."}
    except Exception as exc:  # noqa: BLE001
        return {"ok": False, "message": f"Không gọi được nhà cung cấp: {exc}. Kiểm tra kết nối Internet."}


@app.get("/api/projects")
async def api_list_projects() -> dict[str, Any]:
    return {"projects": list_projects()}


@app.post("/api/projects")
async def api_save_project(project: dict[str, Any]) -> dict[str, Any]:
    if "id" not in project:
        raise HTTPException(status_code=400, detail="Thiếu trường id của dự án.")
    now = datetime.now(timezone.utc).isoformat()
    project["updatedAt"] = now
    upsert_project(project, now)
    return {"ok": True, "project": project}


@app.post("/api/render/{project_id}")
async def api_render_project(project_id: str, req: RenderRequest) -> dict[str, Any]:
    project = get_project(project_id)
    if not project:
        raise HTTPException(status_code=404, detail="Không tìm thấy dự án trong SQLite.")
    try:
        result = await render_project_bundle(project, req.output_dir)
        return {"ok": True, **result}
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc)) from exc


@app.post("/api/publish/drive")
async def api_publish_drive(req: PublishDriveRequest) -> dict[str, Any]:
    try:
        provider = RcloneDriveStorageProvider()
        return await provider.export_bundle(req.bundle_dir, req.remote_destination)
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc)) from exc


@app.post("/api/publish/youtube")
async def api_publish_youtube(req: PublishYouTubeRequest) -> dict[str, Any]:
    try:
        provider = YouTubeOfficialUploadProvider()
        return await provider.upload_video(req.video_path, req.metadata, req.privacy_status)
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc)) from exc
