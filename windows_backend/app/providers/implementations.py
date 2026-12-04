import json
import os
import shutil
import subprocess
from pathlib import Path
from typing import Any

import httpx
from PIL import Image, ImageDraw

from .base import (
    ImageProvider,
    MusicProvider,
    ProviderMeta,
    StorageProvider,
    SubtitleProvider,
    TTSProvider,
    TextProvider,
    UploadProvider,
    VideoProvider,
)


class OllamaTextProvider(TextProvider):
    meta = ProviderMeta(id="ollama_local", name="Ollama Local LLM", cost_tier="local")

    def __init__(self, base_url: str = "http://127.0.0.1:11434", model: str = "qwen2.5:7b"):
        self.base_url = base_url.rstrip("/")
        self.model = model

    async def generate_json(self, prompt: str, system_instruction: str) -> dict[str, Any]:
        async with httpx.AsyncClient(timeout=120.0) as client:
            res = await client.post(
                f"{self.base_url}/api/chat",
                json={
                    "model": self.model,
                    "format": "json",
                    "stream": False,
                    "messages": [
                        {"role": "system", "content": system_instruction},
                        {"role": "user", "content": prompt},
                    ],
                },
            )
            res.raise_for_status()
            content = res.json()["message"]["content"]
            return json.loads(content)


class GeminiFreeTierTextProvider(TextProvider):
    meta = ProviderMeta(id="gemini_free_tier", name="Gemini API (Free-Tier)", cost_tier="free-tier")

    async def generate_json(self, prompt: str, system_instruction: str) -> dict[str, Any]:
        api_key = os.getenv("GEMINI_API_KEY", "").strip()
        if not api_key:
            raise RuntimeError("Thiếu GEMINI_API_KEY trong biến môi trường .env")
        from google import genai
        from google.genai import types

        client = genai.Client(api_key=api_key)
        response = client.models.generate_content(
            model="gemini-4-hydrogen",
            contents=prompt,
            config=types.GenerateContentConfig(
                system_instruction=system_instruction,
                response_mime_type="application/json",
            ),
        )
        return json.loads((response.text or "{}").strip())


class ComfyUIImageProvider(ImageProvider):
    meta = ProviderMeta(id="comfyui_sd_local", name="ComfyUI Local GPU", cost_tier="local")

    def __init__(self, comfy_url: str = "http://127.0.0.1:8188"):
        self.comfy_url = comfy_url.rstrip("/")

    async def is_running(self) -> bool:
        try:
            async with httpx.AsyncClient(timeout=1.5) as client:
                r = await client.get(f"{self.comfy_url}/system_stats")
                return r.status_code == 200
        except Exception:
            return False

    async def generate_or_fetch_image(
        self, prompt: str, negative_prompt: str, width: int, height: int, output_path: str
    ) -> dict[str, str]:
        # Fallback procedural cinematic plate if ComfyUI is not active
        if not await self.is_running():
            img = Image.new("RGB", (width, height), (11, 16, 33))
            draw = ImageDraw.Draw(img)
            for y in range(height):
                ratio = y / max(1, height)
                r = int(11 + ratio * 22)
                g = int(16 + ratio * 32)
                b = int(33 + ratio * 45)
                draw.line([(0, y), (width, y)], fill=(r, g, b))
            img.save(output_path, "PNG")
            return {
                "path": output_path,
                "provider": "Cinematic Slideshow Fallback",
                "license": "CC0 / Procedural Local",
            }
        # Queue workflow on local ComfyUI if running (expects standard SD/Wan workflow configured by user)
        raise RuntimeError(
            "Đã phát hiện ComfyUI đang chạy; hãy chọn file workflow JSON trong windows_backend/workflows."
        )


class PiperTTSProvider(TTSProvider):
    meta = ProviderMeta(id="piper_local", name="Piper TTS Local", cost_tier="local")

    def __init__(self) -> None:
        self.piper_bin = os.getenv("PIPER_EXE_PATH", shutil.which("piper") or "")
        self.voice_vi = os.getenv("PIPER_MODEL_VI", "models/piper/vi_VN-vais1000-medium.onnx")
        self.voice_en = os.getenv("PIPER_MODEL_EN", "models/piper/en_US-lessac-medium.onnx")

    async def synthesize(self, text: str, language: str, output_wav: str) -> dict[str, Any]:
        model_path = self.voice_en if language == "en" else self.voice_vi
        if not self.piper_bin or not Path(self.piper_bin).exists() or not Path(model_path).exists():
            raise RuntimeError(
                "Chưa tìm thấy piper.exe hoặc voice model .onnx. Kiểm tra PIPER_EXE_PATH và PIPER_MODEL_VI trong .env."
            )
        subprocess.run(
            [self.piper_bin, "--model", model_path, "--output_file", output_wav],
            input=text.encode("utf-8"),
            check=True,
            shell=False,
        )
        return {"path": output_wav, "provider": "Piper TTS (Local)", "license": "MIT / Local Model"}


class FasterWhisperSubtitleProvider(SubtitleProvider):
    meta = ProviderMeta(id="faster_whisper_local", name="faster-whisper Local", cost_tier="local")

    @staticmethod
    def _fmt_srt(sec: float) -> str:
        ms = int(round(sec * 1000))
        h, rem = divmod(ms, 3600000)
        m, rem = divmod(rem, 60000)
        s, rem = divmod(rem, 1000)
        return f"{h:02d}:{m:02d}:{s:02d},{rem:03d}"

    @staticmethod
    def _fmt_ass(sec: float) -> str:
        cs = int(round(sec * 100))
        h, rem = divmod(cs, 360000)
        m, rem = divmod(rem, 6000)
        s, rem = divmod(rem, 100)
        return f"{h}:{m:02d}:{s:02d}.{rem:02d}"

    async def generate_subtitles(
        self, audio_or_video_path: str, shots: list[dict[str, Any]], srt_path: str, ass_path: str, karaoke: bool
    ) -> dict[str, Any]:
        segments_data: list[tuple[float, float, str]] = []
        used_provider = "Timeline Subtitles Aligner"

        if audio_or_video_path and Path(audio_or_video_path).exists():
            try:
                from faster_whisper import WhisperModel

                model_size = os.getenv("WHISPER_MODEL", "small")
                model = WhisperModel(model_size, device="auto", compute_type="int8")
                segs, _ = model.transcribe(audio_or_video_path, word_timestamps=karaoke)
                for seg in segs:
                    segments_data.append((float(seg.start), float(seg.end), seg.text.strip()))
                used_provider = "faster-whisper (Local)"
            except Exception:
                segments_data = []

        if not segments_data:
            cursor = 0.0
            for shot in shots:
                dur = float(shot.get("duration_sec", 5.0))
                line = str(shot.get("subtitle_line") or shot.get("narration") or "").strip()
                if line:
                    segments_data.append((cursor, cursor + dur, line))
                cursor += dur

        srt_lines = []
        for idx, (start, end, txt) in enumerate(segments_data, start=1):
            srt_lines.append(f"{idx}\n{self._fmt_srt(start)} --> {self._fmt_srt(end)}\n{txt}\n")
        Path(srt_path).write_text("\n".join(srt_lines), encoding="utf-8")

        ass_header = (
            "[Script Info]\nScriptType: v4.00+\nPlayResX: 1280\nPlayResY: 720\n\n"
            "[V4+ Styles]\n"
            "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding\n"
            "Style: Default,Arial,36,&H00FFFFFF,&H0005B7F2,&H00000000,&H80000000,-1,0,1,2,1,2,40,40,48,1\n\n"
            "[Events]\nFormat: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\n"
        )
        events = []
        for start, end, txt in segments_data:
            if karaoke:
                words = txt.split()
                total_cs = max(10, int((end - start) * 100))
                per_word = max(5, total_cs // max(1, len(words)))
                k_text = " ".join(f"{{\\kf{per_word}}}{w}" for w in words)
                events.append(f"Dialogue: 0,{self._fmt_ass(start)},{self._fmt_ass(end)},Default,,0,0,0,,{k_text}")
            else:
                events.append(f"Dialogue: 0,{self._fmt_ass(start)},{self._fmt_ass(end)},Default,,0,0,0,,{txt}")
        Path(ass_path).write_text(ass_header + "\n".join(events) + "\n", encoding="utf-8")

        return {"srt": srt_path, "ass": ass_path, "provider": used_provider}


class FFmpegAmbientMusicProvider(MusicProvider):
    meta = ProviderMeta(id="webaudio_ffmpeg_synth", name="FFmpeg Procedural Ambient", cost_tier="local")

    async def get_background_track(self, mood: str, duration_sec: float, output_wav: str) -> dict[str, str]:
        ffmpeg_bin = shutil.which("ffmpeg")
        if not ffmpeg_bin:
            raise RuntimeError("Không tìm thấy FFmpeg trong PATH để tạo nhạc nền.")
        base_freq = 110 if mood == "dramatic" else 130 if mood == "calm" else 146
        subprocess.run(
            [
                ffmpeg_bin,
                "-y",
                "-f",
                "lavfi",
                "-i",
                f"sine=frequency={base_freq}:duration={duration_sec}",
                "-af",
                "volume=0.06,afade=t=in:ss=0:d=1.5",
                output_wav,
            ],
            check=True,
            shell=False,
        )
        return {"path": output_wav, "provider": "FFmpeg Ambient Synth", "license": "CC0 / Local"}


class CinematicSlideshowVideoProvider(VideoProvider):
    meta = ProviderMeta(
        id="cinematic_slideshow_engine", name="FFmpeg Cinematic Slideshow", cost_tier="local"
    )

    async def create_shot_clip(
        self, shot: dict[str, Any], width: int, height: int, output_path: str
    ) -> dict[str, str]:
        ffmpeg_bin = shutil.which("ffmpeg")
        if not ffmpeg_bin:
            raise RuntimeError("Không tìm thấy FFmpeg trong PATH.")
        img_path = shot.get("image_path")
        dur = float(shot.get("duration_sec", 5.0))
        frames = max(30, int(dur * 30))
        zoom_expr = "min(zoom+0.0012,1.18)"
        subprocess.run(
            [
                ffmpeg_bin,
                "-y",
                "-loop",
                "1",
                "-i",
                str(img_path),
                "-vf",
                f"scale={width}:{height}:force_original_aspect_ratio=increase,crop={width}:{height},"
                f"zoompan=z='{zoom_expr}':d={frames}:x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':s={width}x{height}:fps=30",
                "-t",
                str(dur),
                "-c:v",
                "libx264",
                "-pix_fmt",
                "yuv420p",
                output_path,
            ],
            check=True,
            shell=False,
        )
        return {"path": output_path, "provider": self.meta.name, "license": "CC0 / Local"}


class RcloneDriveStorageProvider(StorageProvider):
    meta = ProviderMeta(id="google_drive_rclone", name="Google Drive (rclone)", cost_tier="free")

    async def export_bundle(self, bundle_dir: str, destination: str) -> dict[str, str]:
        rclone_bin = shutil.which("rclone")
        if not rclone_bin:
            raise RuntimeError("Chưa cài rclone. Cài trên Windows bằng: winget install Rclone.Rclone")
        subprocess.run([rclone_bin, "copy", bundle_dir, destination], check=True, shell=False)
        return {"status": "uploaded", "destination": destination}


class YouTubeOfficialUploadProvider(UploadProvider):
    meta = ProviderMeta(
        id="youtube_data_api_v3", name="YouTube Data API v3 (OAuth)", cost_tier="free-tier"
    )

    async def upload_video(
        self, video_path: str, metadata: dict[str, Any], privacy_status: str = "private"
    ) -> dict[str, str]:
        safe_privacy = privacy_status if privacy_status in {"private", "unlisted"} else "private"
        client_secrets = os.getenv("YOUTUBE_CLIENT_SECRETS_PATH", "client_secrets.json")
        if not Path(client_secrets).exists():
            raise RuntimeError(
                "Thiếu file client_secrets.json OAuth của Google Cloud. Hệ thống đã giữ gói bàn giao ở thư mục local/Drive để đăng thủ công."
            )
        from google_auth_oauthlib.flow import InstalledAppFlow
        from googleapiclient.discovery import build
        from googleapiclient.http import MediaFileUpload

        scopes = ["https://www.googleapis.com/auth/youtube.upload"]
        flow = InstalledAppFlow.from_client_secrets_file(client_secrets, scopes)
        creds = flow.run_local_server(port=0)
        youtube = build("youtube", "v3", credentials=creds)

        body = {
            "snippet": {
                "title": str(metadata.get("title", "AI Video Studio Output"))[:100],
                "description": str(metadata.get("description", "")),
                "tags": list(metadata.get("tags", [])),
                "categoryId": "22",
            },
            "status": {"privacyStatus": safe_privacy},
        }
        media = MediaFileUpload(video_path, chunksize=-1, resumable=True)
        request = youtube.videos().insert(part="snippet,status", body=body, media_body=media)
        response = request.execute()
        return {"video_id": str(response.get("id", "")), "privacy": safe_privacy}
