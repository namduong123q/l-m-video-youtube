import type { ProviderDescriptor, UserProviderSettings } from '../types/studio';

export const PROVIDER_CATALOG: ProviderDescriptor[] = [
  // TextProvider
  {
    id: 'gemini_free_tier',
    name: 'Gemini API (Free-Tier)',
    category: 'text',
    costTier: 'free-tier',
    description:
      'Viết kịch bản giữ chân người xem, phân cảnh JSON, phân tích video tham chiếu và tối ưu SEO YouTube.',
    limitations:
      'Giới hạn số lượt gọi theo phút (RPM) và ngày (RPD) trên gói miễn phí; yêu cầu kết nối Internet.',
    lockedByDefault: false,
    requiresKey: true,
    fallbackTo: 'ollama_local',
  },
  {
    id: 'ollama_local',
    name: 'Ollama / LM Studio (Local LLM)',
    category: 'text',
    costTier: 'local',
    description:
      'Chạy mô hình ngôn ngữ hoàn toàn offline trên máy Windows (Llama 3, Qwen 2.5, Mistral).',
    limitations:
      'Cần RAM tối thiểu 8–16GB; chất lượng JSON tiếng Việt phụ thuộc kích thước mô hình.',
    lockedByDefault: false,
    requiresKey: false,
  },

  // ImageProvider
  {
    id: 'comfyui_sd_local',
    name: 'ComfyUI / Stable Diffusion (Local GPU)',
    category: 'image',
    costTier: 'local',
    description:
      'Tạo ảnh phân cảnh nhất quán nhân vật bằng IP-Adapter/ControlNet trên GPU cục bộ.',
    limitations:
      'Yêu cầu GPU NVIDIA VRAM ≥ 6GB trên máy Windows và ComfyUI đang chạy cổng 8188.',
    lockedByDefault: false,
    requiresKey: false,
    fallbackTo: 'cinematic_slideshow_engine',
  },
  {
    id: 'pexels_free',
    name: 'Pexels Stock API (Key miễn phí tự nhập)',
    category: 'image',
    costTier: 'free',
    description: 'Tìm ảnh và video stock miễn phí bản quyền Pexels License (không cần ghi công bắt buộc).',
    limitations: 'Giới hạn 200 request/giờ; phụ thuộc từ khóa tiếng Anh để kết quả phong phú.',
    lockedByDefault: false,
    requiresKey: true,
    fallbackTo: 'cinematic_slideshow_engine',
  },
  {
    id: 'pixabay_free',
    name: 'Pixabay Stock API (Key miễn phí tự nhập)',
    category: 'image',
    costTier: 'free',
    description: 'Kho ảnh, video và hiệu ứng âm thanh miễn phí theo Pixabay Content License.',
    limitations: 'Giới hạn 100 request/phút; cần tự đăng ký API key miễn phí.',
    lockedByDefault: false,
    requiresKey: true,
    fallbackTo: 'cinematic_slideshow_engine',
  },

  // VideoProvider
  {
    id: 'google_flow_cloud',
    name: 'Google Flow / Veo / Imagen (AI Plus Account)',
    category: 'video',
    costTier: 'free-tier',
    description: 'Tạo cảnh quay điện ảnh và hình ảnh động trực tiếp từ gói tài khoản Google AI Plus / Workspace của bạn.',
    limitations: 'Yêu cầu tài khoản Google AI Plus/Workspace hợp lệ và hạn mức cloud.',
    lockedByDefault: false,
    requiresKey: true,
    fallbackTo: 'cinematic_slideshow_engine',
  },
  {
    id: 'wan_ltx_local',
    name: 'ComfyUI Wan 2.1 / LTX-Video (Local GPU)',
    category: 'video',
    costTier: 'local',
    description: 'Sinh clip chuyển động 4–6 giây trực tiếp từ prompt và ảnh neo nhân vật.',
    limitations:
      'Cần GPU NVIDIA VRAM 12GB–24GB; thời gian render 30–120 giây mỗi shot trên máy cá nhân.',
    lockedByDefault: false,
    requiresKey: false,
    fallbackTo: 'cinematic_slideshow_engine',
  },
  {
    id: 'cinematic_slideshow_engine',
    name: 'Cinematic Slideshow & Parallax Engine',
    category: 'video',
    costTier: 'local',
    description:
      'Tự động dựng cảnh nhiều lớp parallax, chuyển động camera Ken Burns, hạt phim, ánh sáng và chuyển cảnh không cần GPU.',
    limitations:
      'Hoạt họa phong cách đồ họa điện ảnh/slideshow thay vì video người thật photorealistic.',
    lockedByDefault: false,
    requiresKey: false,
  },
  {
    id: 'paid_cloud_video',
    name: 'Cloud Video API (Veo / Runway / Kling)',
    category: 'video',
    costTier: 'paid',
    description: 'Mô hình tạo video đám mây trả phí theo giây hoặc credit.',
    limitations: 'Tốn phí API trực tiếp — bị khóa mặc định để bảo vệ chi phí bằng 0.',
    lockedByDefault: true,
    requiresKey: true,
  },

  // TTSProvider
  {
    id: 'piper_local',
    name: 'Piper TTS (Windows Local Offline)',
    category: 'tts',
    costTier: 'local',
    description:
      'Đọc văn bản thành giọng nói WAV tốc độ rất nhanh trên CPU, hỗ trợ tiếng Việt (vi_VN-vais1000 / 25hours) và tiếng Anh.',
    limitations:
      'Cần tải file nhị phân piper.exe và voice model .onnx về thư mục models/piper trên Windows.',
    lockedByDefault: false,
    requiresKey: false,
    fallbackTo: 'gemini_tts_free_tier',
  },
  {
    id: 'gemini_tts_free_tier',
    name: 'Gemini TTS (Free-Tier)',
    category: 'tts',
    costTier: 'free-tier',
    description: 'Giọng đọc AI tự nhiên (Kore, Puck, Charon, Fenrir, Zephyr) xuất WAV 24kHz.',
    limitations: 'Chịu giới hạn hạn mức miễn phí theo ngày/phút của Gemini API.',
    lockedByDefault: false,
    requiresKey: true,
    fallbackTo: 'browser_speech',
  },
  {
    id: 'browser_speech',
    name: 'Web Speech API (Trình duyệt dự phòng)',
    category: 'tts',
    costTier: 'free',
    description: 'Đọc lời thoại trực tiếp bằng giọng hệ điều hành Windows/Edge/Chrome.',
    limitations: 'Không ghi trực tiếp ra file WAV nếu không dùng Piper hoặc Gemini TTS.',
    lockedByDefault: false,
    requiresKey: false,
  },

  // MusicProvider
  {
    id: 'webaudio_ffmpeg_synth',
    name: 'Procedural Ambient Score & FreeSFX',
    category: 'music',
    costTier: 'local',
    description:
      'Tổng hợp nhạc nền hợp âm điện ảnh theo tâm trạng từng cảnh + thư viện SFX local miễn phí CC0.',
    limitations: 'Nhạc nền dạng ambient/cinematic pad nhẹ nhàng, không có lời hát.',
    lockedByDefault: false,
    requiresKey: false,
  },

  // SubtitleProvider
  {
    id: 'faster_whisper_local',
    name: 'faster-whisper / whisper.cpp (Local)',
    category: 'subtitle',
    costTier: 'local',
    description:
      'Nhận diện giọng nói và căn timestamp phụ đề SRT/ASS từng từ (hỗ trợ karaoke \\kf) hoàn toàn offline.',
    limitations: 'Chạy CPU mất ~0.3–1x thời lượng video; chạy GPU nhanh hơn 5–10x.',
    lockedByDefault: false,
    requiresKey: false,
    fallbackTo: 'timeline_subtitle_aligner',
  },
  {
    id: 'timeline_subtitle_aligner',
    name: 'Timeline Audio-Aligned SRT/ASS Builder',
    category: 'subtitle',
    costTier: 'local',
    description: 'Căn thời gian phụ đề chính xác theo thời lượng WAV từng shot và xuất SRT + ASS.',
    limitations: 'Không tự nghe âm thanh ngoài nếu chưa bật faster-whisper.',
    lockedByDefault: false,
    requiresKey: false,
  },

  // StorageProvider
  {
    id: 'local_folder_bundle',
    name: 'Xuất thư mục Local & Gói ZIP',
    category: 'storage',
    costTier: 'local',
    description: 'Lưu trọn bộ video, thumbnail, phụ đề, caption.txt, metadata.json, license_log.csv.',
    limitations: 'Lưu trên ổ đĩa máy tính cá nhân; cần đồng bộ thêm nếu muốn chia sẻ từ xa.',
    lockedByDefault: false,
    requiresKey: false,
  },
  {
    id: 'google_drive_rclone',
    name: 'Google Drive (OAuth / rclone)',
    category: 'storage',
    costTier: 'free',
    description: 'Tải tự động gói bàn giao lên thư mục Google Drive cá nhân (15GB miễn phí).',
    limitations: 'Yêu cầu cấu hình rclone trên Windows hoặc cấp quyền Google Drive OAuth.',
    lockedByDefault: false,
    requiresKey: false,
  },

  // UploadProvider
  {
    id: 'youtube_data_api_v3',
    name: 'YouTube Data API v3 (OAuth chính thức)',
    category: 'upload',
    costTier: 'free-tier',
    description:
      'Đăng tải video qua API chính thức ở chế độ private/unlisted để người dùng duyệt trước.',
    limitations:
      'Hạn mức mặc định 10.000 units/ngày (~6 lần upload video/ngày). Cần tự tạo OAuth Client trên Google Cloud miễn phí.',
    lockedByDefault: false,
    requiresKey: true,
    fallbackTo: 'google_drive_rclone',
  },
];

export const DEFAULT_PROVIDER_SETTINGS: UserProviderSettings = {
  preferredTextProvider: 'gemini_free_tier',
  preferredTtsProvider: 'piper_local',
  preferredVisualProvider: 'cinematic_slideshow',
  ollamaUrl: 'http://127.0.0.1:11434',
  ollamaModel: 'qwen2.5:7b',
  comfyUiUrl: 'http://127.0.0.1:8188',
  pexelsApiKey: '',
  pixabayApiKey: '',
  localOutputDir: 'C:\\AIVideoStudio\\output',
  rcloneRemote: 'gdrive:AIVideoStudio',
  youtubeDefaultPrivacy: 'private',
  unlockedPaidProviders: [],
};

export function isProviderAllowed(
  provider: ProviderDescriptor,
  settings: UserProviderSettings
): boolean {
  if (provider.costTier !== 'paid') return true;
  return settings.unlockedPaidProviders.includes(provider.id);
}
