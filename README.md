# AI Video Studio — Xưởng sản xuất video YouTube Local-First (Miễn phí)

**AI Video Studio** biến ý tưởng, kịch bản hoặc video tham chiếu thành gói xuất bản YouTube hoàn chỉnh (`MP4/WebM`, `thumbnail.png 1280x720`, `subtitles.srt`, `subtitles.ass`, `caption.txt`, `metadata.json`, `project.json`, `license_log.csv`) bằng các công cụ **miễn phí hoặc chạy local trên máy tính Windows**.

---

## Cấu trúc thư mục dự án

```text
ai-video-studio/
├── index.html
├── package.json
├── server.ts                          # Preview Express + SQLite + Gemini Free-Tier proxy
├── .env.example
├── README.md
├── public/                            # Biểu tượng PWA (SVG & PNG 192/512/maskable)
├── src/
│   ├── App.tsx                        # Giao diện Studio tối màu (Dashboard, Wizard, Storyboard, Batch, Settings)
│   ├── components/                    # Các module giao diện chức năng
│   ├── lib/                           # Canvas 60fps, WebAudio, QA Engine, Thumbnails, SRT/ASS/ZIP Exporters
│   ├── providers/                     # Provider registry với nhãn chi phí & khóa paid mặc định
│   └── types/                         # TypeScript schema cho Scene/Shot, Character, QA, Batch
└── windows_backend/                   # Bộ backend Python FastAPI chạy nguyên bản trên Windows
    ├── start.bat                      # Script khởi chạy 1 chạm cho Windows
    ├── requirements.txt
    └── app/
        ├── main.py                    # FastAPI server (localhost:8000)
        ├── db.py                      # SQLite persistence (projects, batch_jobs, assets_cache, error_logs)
        ├── providers/                 # TextProvider, ImageProvider, VideoProvider, TTSProvider, MusicProvider, SubtitleProvider, StorageProvider, UploadProvider
        └── pipeline/                  # FFmpeg video assembly (-14 LUFS), Pillow thumbnail, faster-whisper & QA
```

---

## Hướng dẫn cài đặt từng bước trên Windows

### Bước 1: Cài đặt phần mềm nền (Miễn phí)
1. **Python 3.11+**: Tải tại [python.org](https://www.python.org/downloads/) (nhớ tick **Add Python to PATH**).
2. **Node.js 20+**: Tải bản LTS tại [nodejs.org](https://nodejs.org/).
3. **FFmpeg** (Bắt buộc để dựng MP4 trên Windows): Mở PowerShell / Command Prompt và chạy:
   ```powershell
   winget install Gyan.FFmpeg
   ```
   Sau đó mở cửa sổ Terminal mới và kiểm tra bằng `ffmpeg -version`.

### Bước 2: Cài công cụ giọng đọc & phụ đề local (Tùy chọn khuyến nghị)
1. **Piper TTS (Đọc tiếng Việt offline)**:
   - Tải `piper_windows_amd64.zip` từ GitHub `rhasspy/piper` và giải nén vào `C:\piper\`.
   - Tải mô hình giọng tiếng Việt `vi_VN-vais1000-medium.onnx` + file `.json` đi kèm đặt vào `windows_backend\models\piper\`.
2. **Ollama (Chạy LLM viết kịch bản hoàn toàn offline)**:
   - Tải tại [ollama.com](https://ollama.com) và chạy lệnh:
     ```powershell
     ollama pull qwen2.5:7b
     ```
3. **ComfyUI + Wan 2.1 / LTX (Chỉ khi máy có GPU NVIDIA VRAM >= 8–16GB)**:
   - Khởi chạy ComfyUI ở địa chỉ mặc định `http://127.0.0.1:8188`. Nếu máy không có GPU, hệ thống sẽ tự động chuyển sang chế độ **Cinematic Slideshow & Parallax Engine** (chạy mượt trên CPU).

### Bước 3: Thêm API bằng nút bấm trên giao diện (Cách chính — không cần sửa file)
1. Mở giao diện web tại `http://localhost:3000`, bấm nút **Thêm API** ở góc trên bên phải (hoặc vào tab **Cài đặt**, mục **02. Thêm API**).
2. Dán khóa API vào ô của nhà cung cấp tương ứng rồi bấm **Lưu khóa**. Khóa có hiệu lực ngay, không cần khởi động lại:
   - **Gemini API** (viết kịch bản, SEO, giọng đọc): lấy khóa miễn phí tại [aistudio.google.com/apikey](https://aistudio.google.com/apikey).
   - **Pexels / Pixabay** (ảnh stock miễn phí): lấy khóa miễn phí tại [pexels.com/api](https://www.pexels.com/api/) và [pixabay.com/api/docs](https://pixabay.com/api/docs/).
3. Bấm **Kiểm tra kết nối** để chắc chắn khóa dùng được. Trạng thái "Đã cấu hình ••••1234" nghĩa là khóa đã lưu thành công.
4. Khóa được lưu local trên máy của bạn (SQLite `data/studio.db` phía server web; backend Windows lưu vào `windows_backend/.env`) và không bao giờ bị đưa lên GitHub.

> Phương án dự phòng thủ công: sao chép `.env.example` thành `.env` rồi điền `GEMINI_API_KEY=...`, sau đó khởi động lại server. Nút **Thêm API** trên giao diện luôn được ưu tiên hơn `.env`.

### Bước 4: Khởi chạy trên Windows
Mở thư mục `windows_backend` và nhấp đúp **`start.bat`** (hoặc chạy trong Terminal):
- Backend FastAPI chạy tại: `http://127.0.0.1:8000`
- Giao diện Web / PWA chạy tại: `http://localhost:3000`

### Bước 5: Kết nối Google Drive & YouTube Data API (Tùy chọn)
- **Google Drive qua rclone**: Cài `winget install Rclone.Rclone`, chạy `rclone config` để tạo remote tên `gdrive`, sau đó điền `gdrive:AIVideoStudio` vào Cài đặt.
- **YouTube Data API v3**: Tạo OAuth Desktop App miễn phí trên Google Cloud Console, bật `YouTube Data API v3`, tải file `client_secrets.json` đặt vào `windows_backend/`. Video luôn mặc định tải lên ở trạng thái **`private`** hoặc **`unlisted`** để bạn kiểm duyệt trước.

---

## Bảng giới hạn thực tế của từng công cụ miễn phí

| Công cụ | Nhóm chi phí | Giới hạn thực tế cần biết | Phương án dự phòng tự động |
| :--- | :--- | :--- | :--- |
| **FFmpeg CLI** | `local` | Cần cài vào Windows PATH; không chạy trực tiếp trong sandbox trình duyệt nếu máy chủ thiếu FFmpeg. | Trình duyệt xuất `.webm` qua Canvas + MediaRecorder; Windows xuất `.mp4`. |
| **Piper TTS** | `local` | Giọng đọc nhanh và ổn định trên CPU, nhưng ngữ điệu cảm xúc kém hơn mô hình cloud lớn; cần tải file `.onnx` ~60MB. | Tự chuyển sang **Gemini TTS (Free-Tier)** hoặc **Web Speech API**. |
| **faster-whisper** | `local` | Chạy CPU mất khoảng 0.3–1x thời lượng video; model `large-v3` cần nhiều RAM/VRAM, nên mặc định dùng `small`. | Tự chuyển sang **Timeline Audio-Aligned SRT/ASS Builder**. |
| **ComfyUI / Wan / LTX** | `local` | Tạo video AI local đòi hỏi GPU NVIDIA VRAM 12–24GB; render 1 shot 5 giây mất 30–120 giây. | Tự động kích hoạt **Cinematic Slideshow & Parallax Engine** (chạy mọi máy). |
| **Ollama (Local LLM)** | `local` | Cần RAM tối thiểu 8–16GB; mô hình nhỏ có thể tạo JSON sai cấu trúc với prompt quá dài. | Chuyển sang **Gemini API (Free-Tier)**. |
| **Gemini API Free-Tier** | `free-tier` | Bị giới hạn số request/phút (RPM) và request/ngày (RPD) theo chính sách Google AI Studio. | Chuyển sang **Ollama Local** hoặc chỉnh sửa thủ công trên Storyboard. |
| **Pexels / Pixabay** | `free` | Pexels giới hạn ~200 req/giờ; Pixabay ~100 req/phút; từ khóa tiếng Anh cho kết quả chính xác hơn tiếng Việt. | Dùng ảnh vẽ procedural của **Cinematic Slideshow** hoặc ảnh tải lên từ máy bạn. |
| **YouTube Data API v3** | `free-tier` | Hạn mức mặc định 10.000 units/ngày (~6 video upload/ngày). Video từ app chưa verify Google có thể bị giữ ở chế độ riêng tư. | Xuất gói bàn giao hoàn chỉnh ra thư mục local hoặc Google Drive để tự đăng. |
