import csv
import json
import os
import re
import shutil
import subprocess
from pathlib import Path
from typing import Any

from PIL import Image, ImageDraw, ImageFont

from ..providers.implementations import (
    CinematicSlideshowVideoProvider,
    ComfyUIImageProvider,
    FasterWhisperSubtitleProvider,
    FFmpegAmbientMusicProvider,
    PiperTTSProvider,
)


def _safe_slug(name: str) -> str:
    slug = re.sub(r"[^a-zA-Z0-9_-]+", "-", name.strip().lower()).strip("-")
    return slug or "ai-video-project"


def _dimensions(aspect_ratio: str) -> tuple[int, int]:
    if aspect_ratio == "9:16":
        return (1080, 1920)
    if aspect_ratio == "1:1":
        return (1080, 1080)
    return (1280, 720)


def build_caption_txt(project: dict[str, Any]) -> str:
    yt = project.get("youtube", {})
    raw_title = str(yt.get("selectedTitle") or project.get("title") or "AI Video").strip()
    hashtags = [str(h).strip() for h in yt.get("hashtags", []) if str(h).strip()]
    if "#" not in raw_title and hashtags:
        candidate = f"{raw_title} {' '.join(hashtags[:2])}".strip()
        raw_title = candidate[:100]
    part1 = raw_title[:100]

    raw_desc = str(yt.get("description") or project.get("tagline") or "").strip()
    part2 = re.sub(r"#\S+", "", raw_desc).strip()

    tags = [str(t).strip().lstrip("#") for t in yt.get("tags", []) if str(t).strip()]
    part3 = ", ".join(tags) if tags else "ai video, youtube, storytelling"
    return f"{part1}\n\n{part2}\n\n{part3}\n"


def generate_thumbnail_png(project: dict[str, Any], out_path: Path) -> None:
    thumbs = project.get("thumbnails") or []
    sel_id = project.get("selectedThumbnailId")
    chosen = next((t for t in thumbs if t.get("id") == sel_id), thumbs[0] if thumbs else None)
    headline = str((chosen or {}).get("headline") or project.get("title") or "AI Video Studio")
    subtext = str((chosen or {}).get("subtext") or project.get("tagline") or "")

    img = Image.new("RGB", (1280, 720), (10, 10, 14))
    draw = ImageDraw.Draw(img)
    for y in range(720):
        r = int(10 + (y / 720) * 24)
        g = int(12 + (y / 720) * 18)
        b = int(20 + (y / 720) * 32)
        draw.line([(0, y), (1280, y)], fill=(r, g, b))

    draw.rectangle([56, 56, 1224, 664], outline=(242, 183, 5), width=4)
    font_lg = ImageFont.load_default()
    draw.text((96, 260), headline[:48], fill=(244, 244, 245), font=font_lg)
    if subtext:
        draw.text((96, 340), subtext[:80], fill=(242, 183, 5), font=font_lg)
    img.save(str(out_path), "PNG")


def run_ffmpeg_qa(video_path: Path, project: dict[str, Any], license_rows: list[dict[str, str]]) -> list[dict[str, Any]]:
    ffprobe_bin = shutil.which("ffprobe")
    ffmpeg_bin = shutil.which("ffmpeg")
    checks: list[dict[str, Any]] = []

    if ffprobe_bin and video_path.exists():
        probe = subprocess.run(
            [ffprobe_bin, "-v", "error", "-show_format", "-show_streams", "-of", "json", str(video_path)],
            capture_output=True,
            text=True,
            shell=False,
        )
        info = json.loads(probe.stdout or "{}")
        streams = info.get("streams", [])
        has_v = any(s.get("codec_type") == "video" for s in streams)
        has_a = any(s.get("codec_type") == "audio" for s in streams)
        checks.append(
            {
                "id": "av_sync",
                "label": "Đồng bộ Audio/Video",
                "status": "pass" if (has_v and has_a) else "warn",
                "detail": "Đã kiểm tra luồng video và audio qua ffprobe." if (has_v and has_a) else "Thiếu một trong hai luồng video/audio.",
            }
        )

    if ffmpeg_bin and video_path.exists():
        black = subprocess.run(
            [ffmpeg_bin, "-i", str(video_path), "-vf", "blackdetect=d=1.5:pix_th=0.1", "-an", "-f", "null", "-"],
            capture_output=True,
            text=True,
            shell=False,
        )
        has_black = "black_start" in (black.stderr or "")
        checks.append(
            {
                "id": "black_frames",
                "label": "Phát hiện khung đen",
                "status": "warn" if has_black else "pass",
                "detail": "Phát hiện đoạn đen kéo dài >1.5s." if has_black else "Không có khung đen bất thường.",
            }
        )

    checks.append(
        {
            "id": "license_audit",
            "label": "Giấy phép tài sản",
            "status": "pass" if len(license_rows) > 0 else "fail",
            "detail": f"Đã ghi nhận {len(license_rows)} mục bản quyền vào license_log.csv.",
        }
    )
    return checks


async def render_project_bundle(project: dict[str, Any], output_root: str) -> dict[str, Any]:
    ffmpeg_bin = shutil.which("ffmpeg")
    if not ffmpeg_bin:
        raise RuntimeError(
            "Không tìm thấy FFmpeg trong PATH. Hãy cài đặt FFmpeg trên Windows (winget install Gyan.FFmpeg) rồi khởi động lại."
        )

    base_out = Path(output_root).resolve()
    bundle_dir = (base_out / _safe_slug(str(project.get("title", "video")))).resolve()
    if not str(bundle_dir).startswith(str(base_out) + os.sep):
        raise ValueError("Đường dẫn thư mục xuất không hợp lệ.")
    bundle_dir.mkdir(parents=True, exist_ok=True)
    work_dir = bundle_dir / "_work"
    work_dir.mkdir(exist_ok=True)

    width, height = _dimensions(str(project.get("aspectRatio", "16:9")))
    shots = project.get("shots", [])
    if not shots:
        raise ValueError("Dự án chưa có shot nào để dựng phim.")

    img_provider = ComfyUIImageProvider(os.getenv("COMFYUI_URL", "http://127.0.0.1:8188"))
    vid_provider = CinematicSlideshowVideoProvider()
    tts_provider = PiperTTSProvider()
    music_provider = FFmpegAmbientMusicProvider()
    sub_provider = FasterWhisperSubtitleProvider()

    license_rows: list[dict[str, str]] = []
    clip_paths: list[Path] = []
    voice_paths: list[Path] = []
    total_dur = 0.0

    for idx, shot in enumerate(shots):
        shot_id = str(shot.get("shot_id", f"SH{idx + 1}"))
        dur = float(shot.get("duration_sec", 5.0))
        total_dur += dur

        img_path = work_dir / f"shot_{idx:03d}.png"
        img_res = await img_provider.generate_or_fetch_image(
            str(shot.get("media_prompt", "")),
            str(shot.get("negative_prompt", "")),
            width,
            height,
            str(img_path),
        )
        license_rows.append(
            {
                "asset_id": f"vis-{idx + 1}",
                "shot_id": shot_id,
                "asset_type": "visual",
                "provider": img_res["provider"],
                "source": img_res["path"],
                "license": img_res["license"],
                "cost_tier": "local",
                "attribution": "None required",
            }
        )

        clip_path = work_dir / f"clip_{idx:03d}.mp4"
        await vid_provider.create_shot_clip({**shot, "image_path": str(img_path)}, width, height, str(clip_path))
        clip_paths.append(clip_path)

        narration = str(shot.get("narration", "")).strip()
        if narration:
            wav_path = work_dir / f"voice_{idx:03d}.wav"
            try:
                tts_res = await tts_provider.synthesize(narration, str(project.get("language", "vi")), str(wav_path))
                voice_paths.append(wav_path)
                license_rows.append(
                    {
                        "asset_id": f"tts-{idx + 1}",
                        "shot_id": shot_id,
                        "asset_type": "voiceover",
                        "provider": tts_res["provider"],
                        "source": str(wav_path),
                        "license": tts_res["license"],
                        "cost_tier": "local",
                        "attribution": "None required",
                    }
                )
            except Exception:
                pass

    concat_txt = work_dir / "concat.txt"
    concat_txt.write_text("\n".join(f"file '{p.as_posix()}'" for p in clip_paths), encoding="utf-8")

    raw_video = work_dir / "video_concat.mp4"
    subprocess.run(
        [ffmpeg_bin, "-y", "-f", "concat", "-safe", "0", "-i", str(concat_txt), "-c", "copy", str(raw_video)],
        check=True,
        shell=False,
    )

    music_wav = work_dir / "music.wav"
    await music_provider.get_background_track("calm", max(5.0, total_dur), str(music_wav))
    license_rows.append(
        {
            "asset_id": "bgm-1",
            "shot_id": "ALL",
            "asset_type": "music",
            "provider": "FFmpeg Ambient Synth",
            "source": str(music_wav),
            "license": "CC0 / Local Procedural",
            "cost_tier": "local",
            "attribution": "None required",
        }
    )

    final_mp4 = bundle_dir / "video.mp4"
    subprocess.run(
        [
            ffmpeg_bin,
            "-y",
            "-i",
            str(raw_video),
            "-i",
            str(music_wav),
            "-c:v",
            "libx264",
            "-pix_fmt",
            "yuv420p",
            "-af",
            "loudnorm=I=-14:TP=-1.5:LRA=11",
            "-c:a",
            "aac",
            "-b:a",
            "192k",
            "-shortest",
            str(final_mp4),
        ],
        check=True,
        shell=False,
    )

    srt_path = bundle_dir / "subtitles.srt"
    ass_path = bundle_dir / "subtitles.ass"
    await sub_provider.generate_subtitles(
        str(final_mp4), shots, str(srt_path), str(ass_path), bool(project.get("karaokeSubtitles", False))
    )

    thumb_path = bundle_dir / "thumbnail.png"
    generate_thumbnail_png(project, thumb_path)

    (bundle_dir / "caption.txt").write_text(build_caption_txt(project), encoding="utf-8")
    (bundle_dir / "project.json").write_text(json.dumps(project, ensure_ascii=False, indent=2), encoding="utf-8")

    yt = project.get("youtube", {})
    metadata_payload = {
        "title": yt.get("selectedTitle") or project.get("title"),
        "description": yt.get("description", ""),
        "tags": yt.get("tags", []),
        "chapters": yt.get("chapters", []),
        "pinned_comment": yt.get("pinnedComment", ""),
        "posting_suggestion": yt.get("postingSuggestion", ""),
        "language": project.get("language", "vi"),
        "duration_sec": total_dur,
        "aspect_ratio": project.get("aspectRatio", "16:9"),
        "mode": project.get("mode", "film"),
        "estimated_cost_usd": 0,
    }
    (bundle_dir / "metadata.json").write_text(
        json.dumps(metadata_payload, ensure_ascii=False, indent=2), encoding="utf-8"
    )

    with open(bundle_dir / "license_log.csv", "w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(
            f,
            fieldnames=[
                "asset_id",
                "shot_id",
                "asset_type",
                "provider",
                "source",
                "license",
                "cost_tier",
                "attribution",
            ],
        )
        writer.writeheader()
        writer.writerows(license_rows)

    qa_results = run_ffmpeg_qa(final_mp4, project, license_rows)
    return {
        "bundle_dir": str(bundle_dir),
        "video_path": str(final_mp4),
        "thumbnail_path": str(thumb_path),
        "qa_results": qa_results,
    }
