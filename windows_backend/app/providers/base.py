from abc import ABC, abstractmethod
from dataclasses import dataclass
from typing import Any, Literal

CostTier = Literal["local", "free", "free-tier", "paid"]


class PaidProviderLockedError(RuntimeError):
    """Raised when a paid provider is invoked without explicit user unlock confirmation."""


@dataclass(frozen=True)
class ProviderMeta:
    id: str
    name: str
    cost_tier: CostTier
    locked_by_default: bool = False


def assert_provider_allowed(meta: ProviderMeta, unlocked_paid_ids: set[str]) -> None:
    if meta.cost_tier == "paid" and meta.id not in unlocked_paid_ids:
        raise PaidProviderLockedError(
            f"Provider '{meta.name}' thuộc nhóm trả phí (paid) và bị khóa mặc định. "
            "Chỉ bật khi người dùng xác nhận rõ ràng trong Cài đặt."
        )


class TextProvider(ABC):
    meta: ProviderMeta

    @abstractmethod
    async def generate_json(self, prompt: str, system_instruction: str) -> dict[str, Any]:
        raise NotImplementedError


class ImageProvider(ABC):
    meta: ProviderMeta

    @abstractmethod
    async def generate_or_fetch_image(
        self, prompt: str, negative_prompt: str, width: int, height: int, output_path: str
    ) -> dict[str, str]:
        raise NotImplementedError


class VideoProvider(ABC):
    meta: ProviderMeta

    @abstractmethod
    async def create_shot_clip(
        self, shot: dict[str, Any], width: int, height: int, output_path: str
    ) -> dict[str, str]:
        raise NotImplementedError


class TTSProvider(ABC):
    meta: ProviderMeta

    @abstractmethod
    async def synthesize(self, text: str, language: str, output_wav: str) -> dict[str, Any]:
        raise NotImplementedError


class MusicProvider(ABC):
    meta: ProviderMeta

    @abstractmethod
    async def get_background_track(
        self, mood: str, duration_sec: float, output_wav: str
    ) -> dict[str, str]:
        raise NotImplementedError


class SubtitleProvider(ABC):
    meta: ProviderMeta

    @abstractmethod
    async def generate_subtitles(
        self, audio_or_video_path: str, shots: list[dict[str, Any]], srt_path: str, ass_path: str, karaoke: bool
    ) -> dict[str, Any]:
        raise NotImplementedError


class StorageProvider(ABC):
    meta: ProviderMeta

    @abstractmethod
    async def export_bundle(self, bundle_dir: str, destination: str) -> dict[str, str]:
        raise NotImplementedError


class UploadProvider(ABC):
    meta: ProviderMeta

    @abstractmethod
    async def upload_video(
        self, video_path: str, metadata: dict[str, Any], privacy_status: str = "private"
    ) -> dict[str, str]:
        raise NotImplementedError
