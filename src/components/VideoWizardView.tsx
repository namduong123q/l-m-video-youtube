import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  CloudUpload,
  Download,
  FileText,
  FolderOutput,
  Film,
  Loader2,
  Plus,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  Video,
  Youtube,
} from 'lucide-react';
import {
  buildCaptionTxt,
  buildDeliverableZip,
  buildLicenseRows,
  renderThumbnailToCanvas,
  runAutomatedQA,
} from '../lib/packageExporter';
import type {
  AspectRatio,
  LanguageMode,
  ProductionMode,
  ReferenceInsights,
  StudioProject,
  UserProviderSettings,
  VideoStyle,
} from '../types/studio';

interface VideoWizardViewProps {
  project: StudioProject;
  settings: UserProviderSettings;
  renderedVideoBlob: Blob | null;
  isExportingVideo: boolean;
  exportVideoProgress: number;
  onUpdateProject: (patch: Partial<StudioProject>) => void;
  onReplaceProject: (next: StudioProject) => void;
  onGoToStoryboard: () => void;
  onExportWebmVideo: () => Promise<Blob | null>;
  onLogError: (stage: string, message: string, remediation: string) => void;
}

export const VideoWizardView: React.FC<VideoWizardViewProps> = ({
  project,
  settings,
  renderedVideoBlob,
  isExportingVideo,
  exportVideoProgress,
  onUpdateProject,
  onReplaceProject,
  onGoToStoryboard,
  onExportWebmVideo,
  onLogError,
}) => {
  const [wizardStep, setWizardStep] = useState<1 | 2 | 3>(1);
  const [ideaInput, setIdeaInput] = useState(project.idea);
  const [mode, setMode] = useState<ProductionMode>(project.mode);
  const [style, setStyle] = useState<VideoStyle>(project.style);
  const [language, setLanguage] = useState<LanguageMode>(project.language);
  const [aspectRatio, setAspectRatio] = useState<AspectRatio>(project.aspectRatio);
  const [shotCount, setShotCount] = useState<number>(Math.max(4, project.shots.length || 5));

  const [refUrl, setRefUrl] = useState('');
  const [refTranscriptHint, setRefTranscriptHint] = useState('');
  const [refInsights, setRefInsights] = useState<ReferenceInsights | undefined>(
    project.referenceInsights
  );
  const [isAnalyzingRef, setIsAnalyzingRef] = useState(false);
  const [isGeneratingPipeline, setIsGeneratingPipeline] = useState(false);
  const [wizardError, setWizardError] = useState<string | null>(null);
  const [publishNotice, setPublishNotice] = useState<string | null>(null);
  const [isPackagingZip, setIsPackagingZip] = useState(false);

  const docInputRef = useRef<HTMLInputElement>(null);
  const mp4InputRef = useRef<HTMLInputElement>(null);
  const thumbCanvasRefs = useRef<Record<string, HTMLCanvasElement | null>>({});

  useEffect(() => {
    setIdeaInput(project.idea);
    setMode(project.mode);
    setStyle(project.style);
    setLanguage(project.language);
    setAspectRatio(project.aspectRatio);
    setRefInsights(project.referenceInsights);
  }, [project.id]);

  // Draw thumbnail previews whenever step 3 (QA & Packaging) is visible
  useEffect(() => {
    if (wizardStep !== 3) return;
    project.thumbnails.forEach((variant) => {
      const c = thumbCanvasRefs.current[variant.id];
      if (c) renderThumbnailToCanvas(c, variant, project);
    });
  }, [wizardStep, project]);

  const handleDocUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setWizardError(null);
    try {
      const buf = await file.arrayBuffer();
      const bytes = new Uint8Array(buf);
      let binary = '';
      for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
      const base64Data = btoa(binary);

      const res = await fetch('/api/parse-document', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ filename: file.name, base64Data }),
      });
      const data = (await res.json()) as { text?: string; error?: string };
      if (!res.ok || !data.text) {
        throw new Error(data.error || 'Không đọc được nội dung tệp.');
      }
      setIdeaInput(data.text);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Lỗi đọc tài liệu.';
      setWizardError(msg);
      onLogError('Đọc tài liệu TXT/DOCX/PDF', msg, 'Kiểm tra lại định dạng tệp không bị mã hóa mật khẩu.');
    } finally {
      e.target.value = '';
    }
  };

  const sampleMp4Keyframes = async (file: File): Promise<{ duration: number; frames: string[] }> => {
    return new Promise((resolve) => {
      const url = URL.createObjectURL(file);
      const video = document.createElement('video');
      video.src = url;
      video.muted = true;
      video.playsInline = true;

      const cleanup = () => URL.revokeObjectURL(url);

      video.onloadedmetadata = async () => {
        const dur = Number.isFinite(video.duration) ? video.duration : 10;
        const frames: string[] = [];
        const canvas = document.createElement('canvas');
        canvas.width = 480;
        canvas.height = 270;
        const ctx = canvas.getContext('2d');
        const points = [0.05, 0.45, 0.85].map((p) => Math.min(dur - 0.1, dur * p));

        for (const t of points) {
          await new Promise<void>((resSeek) => {
            video.currentTime = Math.max(0, t);
            video.onseeked = () => {
              if (ctx) {
                ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
                frames.push(canvas.toDataURL('image/jpeg', 0.72));
              }
              resSeek();
            };
          });
        }
        cleanup();
        resolve({ duration: dur, frames });
      };

      video.onerror = () => {
        cleanup();
        resolve({ duration: 0, frames: [] });
      };
    });
  };

  const handleAnalyzeReference = async (mp4File?: File) => {
    setIsAnalyzingRef(true);
    setWizardError(null);
    try {
      let durationSec = 0;
      let sampledFrames: string[] = [];
      let fileName = '';
      if (mp4File) {
        fileName = mp4File.name;
        const sampled = await sampleMp4Keyframes(mp4File);
        durationSec = sampled.duration;
        sampledFrames = sampled.frames;
      }

      const res = await fetch('/api/analyze-reference', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url: refUrl.trim(),
          transcriptHint: refTranscriptHint.trim(),
          fileName,
          durationSec,
          sampledFrames,
        }),
      });
      const data = (await res.json()) as { insights?: ReferenceInsights; error?: string };
      if (!res.ok || !data.insights) {
        throw new Error(data.error || 'Không thể phân tích video tham chiếu.');
      }
      setRefInsights(data.insights);
      onUpdateProject({ referenceInsights: data.insights });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Lỗi phân tích video tham chiếu.';
      setWizardError(msg);
      onLogError(
        'Học cấu trúc video tham chiếu',
        msg,
        'Đảm bảo URL công khai hợp lệ hoặc tải file MP4 kèm mô tả ngắn, và kiểm tra GEMINI_API_KEY.'
      );
    } finally {
      setIsAnalyzingRef(false);
    }
  };

  const handleGeneratePipeline = async () => {
    setIsGeneratingPipeline(true);
    setWizardError(null);
    try {
      const res = await fetch('/api/generate-pipeline', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          idea: ideaInput.trim(),
          mode,
          style,
          language,
          aspectRatio,
          shotCount,
          referenceInsights: refInsights || null,
        }),
      });
      const data = (await res.json()) as {
        pipeline?: Partial<StudioProject>;
        error?: string;
      };
      if (!res.ok || !data.pipeline) {
        throw new Error(data.error || 'Không thể chạy pipeline tạo kịch bản.');
      }

      const now = new Date().toISOString();
      const nextProject: StudioProject = {
        ...project,
        id: project.id.startsWith('proj-sample') ? `proj-${Date.now()}` : project.id,
        title: data.pipeline.title || 'Dự án video mới',
        tagline: data.pipeline.tagline || '',
        idea: ideaInput.trim(),
        genre: data.pipeline.genre || 'Kể chuyện',
        language,
        aspectRatio,
        mode,
        style,
        audienceAnalysis: data.pipeline.audienceAnalysis || project.audienceAnalysis,
        referenceInsights: refInsights,
        characters: data.pipeline.characters || [],
        shots: data.pipeline.shots || [],
        thumbnails: data.pipeline.thumbnails || project.thumbnails,
        selectedThumbnailId:
          data.pipeline.thumbnails?.[0]?.id || project.selectedThumbnailId,
        youtube: data.pipeline.youtube || project.youtube,
        updatedAt: now,
      };
      nextProject.qaResults = runAutomatedQA(nextProject);
      nextProject.licenseLog = buildLicenseRows(nextProject);

      onReplaceProject(nextProject);
      setWizardStep(2);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Lỗi sinh kịch bản.';
      setWizardError(msg);
      onLogError(
        'Pipeline sinh kịch bản',
        msg,
        'Bấm nút Thêm API ở góc trên, dán khóa Gemini miễn phí rồi bấm Lưu; hoặc chuyển sang Ollama Local trên Windows.'
      );
    } finally {
      setIsGeneratingPipeline(false);
    }
  };

  const qaResults = runAutomatedQA(project);
  const licenseRows = buildLicenseRows(project);
  const captionPreview = buildCaptionTxt(project);

  const getSelectedThumbBlob = async (): Promise<Blob | null> => {
    const chosen =
      project.thumbnails.find((t) => t.id === project.selectedThumbnailId) ||
      project.thumbnails[0];
    if (!chosen) return null;
    const c = document.createElement('canvas');
    renderThumbnailToCanvas(c, chosen, project);
    return new Promise((resolve) => c.toBlob((b) => resolve(b), 'image/png'));
  };

  const handleDownloadThumbnail = async () => {
    const blob = await getSelectedThumbBlob();
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'thumbnail-1280x720.png';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDownloadZipBundle = async () => {
    setIsPackagingZip(true);
    setPublishNotice(null);
    try {
      const thumbBlob = await getSelectedThumbBlob();
      const zipBlob = await buildDeliverableZip(project, thumbBlob, renderedVideoBlob);
      const url = URL.createObjectURL(zipBlob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${project.id}-youtube-bundle.zip`;
      a.click();
      URL.revokeObjectURL(url);
      setPublishNotice(
        renderedVideoBlob
          ? 'Đã tải gói ZIP đầy đủ gồm video, thumbnail 1280x720, SRT, ASS, caption.txt, metadata.json, project.json và license_log.csv.'
          : 'Đã tải gói tài nguyên (Thumbnail, SRT, ASS, caption, metadata, license_log). Hãy bấm "Xuất video" trước nếu muốn gộp cả file video vào ZIP.'
      );
    } finally {
      setIsPackagingZip(false);
    }
  };

  const handleSaveToLocalDirectory = async () => {
    setPublishNotice(null);
    const picker = (window as unknown as {
      showDirectoryPicker?: () => Promise<FileSystemDirectoryHandle>;
    }).showDirectoryPicker;
    if (!picker) {
      setPublishNotice(
        'Trình duyệt hiện tại hoặc khung iframe không cho phép mở Directory Picker trực tiếp. Hãy dùng nút "Tải gói bàn giao (.zip)" hoặc chạy qua Windows FastAPI backend.'
      );
      return;
    }
    try {
      const dirHandle = await picker();
      const thumbBlob = await getSelectedThumbBlob();
      const writeFile = async (name: string, content: BlobPart) => {
        const fh = await dirHandle.getFileHandle(name, { create: true });
        const writable = await fh.createWritable();
        await writable.write(content);
        await writable.close();
      };
      if (thumbBlob) await writeFile('thumbnail.png', thumbBlob);
      if (renderedVideoBlob) await writeFile('video.webm', renderedVideoBlob);
      const { buildSrt, buildAss, buildLicenseCsv } = await import('../lib/packageExporter');
      await writeFile('subtitles.srt', buildSrt(project));
      await writeFile('subtitles.ass', buildAss(project));
      await writeFile('caption.txt', captionPreview);
      await writeFile('license_log.csv', buildLicenseCsv(project));
      await writeFile('project.json', JSON.stringify(project, null, 2));
      setPublishNotice('Đã ghi toàn bộ gói file vào thư mục trên máy tính của bạn.');
    } catch (err) {
      if ((err as Error).name !== 'AbortError') {
        setPublishNotice('Không thể ghi trực tiếp vào thư mục; vui lòng tải gói ZIP.');
      }
    }
  };

  const handleTriggerWindowsBackend = async (target: 'render' | 'drive' | 'youtube') => {
    setPublishNotice(null);
    try {
      if (target === 'render') {
        await fetch('http://127.0.0.1:8000/api/projects', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(project),
        });
        const r = await fetch(`http://127.0.0.1:8000/api/render/${project.id}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ output_dir: settings.localOutputDir }),
        });
        const d = (await r.json()) as { bundle_dir?: string; detail?: string };
        if (!r.ok) throw new Error(d.detail || 'Lỗi render FFmpeg trên Windows.');
        setPublishNotice(`Windows FastAPI đã xuất MP4 chuẩn YouTube tại: ${d.bundle_dir}`);
      } else if (target === 'drive') {
        const r = await fetch('http://127.0.0.1:8000/api/publish/drive', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            bundle_dir: settings.localOutputDir,
            remote_destination: settings.rcloneRemote,
          }),
        });
        const d = (await r.json()) as { destination?: string; detail?: string };
        if (!r.ok) throw new Error(d.detail || 'Lỗi tải lên Google Drive qua rclone.');
        setPublishNotice(`Đã đồng bộ gói bàn giao lên Google Drive: ${d.destination}`);
      } else {
        const r = await fetch('http://127.0.0.1:8000/api/publish/youtube', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            video_path: `${settings.localOutputDir}/video.mp4`,
            metadata: project.youtube,
            privacy_status: settings.youtubeDefaultPrivacy,
          }),
        });
        const d = (await r.json()) as { video_id?: string; detail?: string };
        if (!r.ok) throw new Error(d.detail || 'Chưa kết nối OAuth YouTube Data API v3.');
        setPublishNotice(
          `Đã tải video lên YouTube ở chế độ ${settings.youtubeDefaultPrivacy} (ID: ${d.video_id}).`
        );
      }
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Không kết nối được tới Windows FastAPI tại http://127.0.0.1:8000.';
      setPublishNotice(
        `Chưa kết nối được Windows FastAPI (${msg}). Bạn hãy tải gói ZIP hoặc khởi chạy windows_backend/start.bat trên máy Windows.`
      );
    }
  };

  return (
    <div className="flex flex-col gap-6">
      {/* Stepper */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#27272A] pb-4">
        <div className="flex flex-wrap items-center gap-2">
          {[
            { num: 1 as const, label: '01. Đầu vào & Tham chiếu' },
            { num: 2 as const, label: '02. Khán giả & Nhân vật' },
            { num: 3 as const, label: '03. QA, Thumbnail & Xuất bản' },
          ].map((st) => (
            <button
              key={st.num}
              type="button"
              onClick={() => setWizardStep(st.num)}
              className={`px-3.5 py-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                wizardStep === st.num
                  ? 'bg-[#F2B705] text-[#08080A] font-semibold'
                  : 'bg-[#111114] border border-[#27272A] text-zinc-300 hover:text-zinc-100'
              }`}
            >
              {st.label}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={onGoToStoryboard}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-medium border border-[#27272A] bg-[#111114] text-zinc-200 hover:border-zinc-500 transition-colors whitespace-nowrap shrink-0"
        >
          <Film className="w-3.5 h-3.5 text-[#F2B705]" />
          Mở Bảng Storyboard &amp; Timeline
        </button>
      </div>

      {wizardError && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-950/30 px-4 py-3 text-sm text-rose-200">
          {wizardError}
        </div>
      )}

      {/* STEP 1: Input + Reference Video Learner */}
      {wizardStep === 1 && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-7 bg-[#111114] border border-[#27272A] rounded-xl p-5 flex flex-col gap-5">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-display font-semibold text-zinc-100">
                  Ý tưởng, Kịch bản hoặc Tải tài liệu
                </h2>
                <p className="text-xs text-zinc-400 mt-0.5">
                  Hỗ trợ nhập trực tiếp hoặc tải tệp .txt, .docx, .pdf từ máy tính.
                </p>
              </div>
              <input
                ref={docInputRef}
                type="file"
                accept=".txt,.md,.docx,.pdf"
                onChange={handleDocUpload}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => docInputRef.current?.click()}
                className="inline-flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-medium border border-[#27272A] bg-[#09090B] text-zinc-200 hover:border-zinc-500 whitespace-nowrap shrink-0"
              >
                <FileText className="w-3.5 h-3.5 text-[#F2B705]" />
                Tải TXT / DOCX / PDF
              </button>
            </div>

            <textarea
              rows={6}
              value={ideaInput}
              onChange={(e) => setIdeaInput(e.target.value)}
              placeholder="Mô tả ý tưởng video hoặc dán kịch bản đầy đủ vào đây..."
              className="w-full bg-[#09090B] border border-[#27272A] rounded-xl px-4 py-3 text-sm text-zinc-100 leading-relaxed focus:outline-none focus:border-[#F2B705]"
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              <label className="flex flex-col gap-1.5">
                <span className="text-xs font-medium text-zinc-400">Chế độ sản xuất</span>
                <select
                  value={mode}
                  onChange={(e) => {
                    const next = e.target.value as ProductionMode;
                    setMode(next);
                    if (next === 'shorts') setAspectRatio('9:16');
                  }}
                  className="bg-[#09090B] border border-[#27272A] rounded-lg px-3 py-2 text-sm text-zinc-100"
                >
                  <option value="film">Film Mode (Nhiều góc quay)</option>
                  <option value="shorts">Shorts Mode (Nhịp nhanh, dọc)</option>
                  <option value="slideshow">Slideshow Mode (Chậm, Ken Burns)</option>
                </select>
              </label>

              <label className="flex flex-col gap-1.5">
                <span className="text-xs font-medium text-zinc-400">Phong cách kể chuyện</span>
                <select
                  value={style}
                  onChange={(e) => setStyle(e.target.value as VideoStyle)}
                  className="bg-[#09090B] border border-[#27272A] rounded-lg px-3 py-2 text-sm text-zinc-100"
                >
                  <option value="film_complex">Phim nhiều cảnh phức tạp</option>
                  <option value="explainer">Video giải thích kiến thức</option>
                  <option value="storytelling">Kể chuyện truyền cảm</option>
                  <option value="product_review">Review đánh giá sản phẩm</option>
                  <option value="slow_slideshow">Slideshow chậm thư giãn</option>
                </select>
              </label>

              <label className="flex flex-col gap-1.5">
                <span className="text-xs font-medium text-zinc-400">Tỉ lệ khung hình</span>
                <select
                  value={aspectRatio}
                  onChange={(e) => setAspectRatio(e.target.value as AspectRatio)}
                  className="bg-[#09090B] border border-[#27272A] rounded-lg px-3 py-2 text-sm font-mono text-zinc-100"
                >
                  <option value="16:9">16:9 (YouTube dài)</option>
                  <option value="9:16">9:16 (Shorts / TikTok)</option>
                  <option value="1:1">1:1 (Vuông)</option>
                </select>
              </label>

              <label className="flex flex-col gap-1.5">
                <span className="text-xs font-medium text-zinc-400">Ngôn ngữ</span>
                <select
                  value={language}
                  onChange={(e) => setLanguage(e.target.value as LanguageMode)}
                  className="bg-[#09090B] border border-[#27272A] rounded-lg px-3 py-2 text-sm text-zinc-100"
                >
                  <option value="vi">Tiếng Việt</option>
                  <option value="en">Tiếng Anh</option>
                  <option value="bilingual">Song ngữ (Việt + Anh)</option>
                </select>
              </label>

              <label className="flex flex-col gap-1.5">
                <span className="text-xs font-medium text-zinc-400">Số lượng shot (Hỗ trợ tối đa 25 shot với Plus)</span>
                <input
                  type="number"
                  min={3}
                  max={25}
                  value={shotCount}
                  onChange={(e) => setShotCount(Math.min(25, Math.max(3, Number(e.target.value) || 5)))}
                  className="bg-[#09090B] border border-[#27272A] rounded-lg px-3 py-2 text-sm font-mono tabular-nums text-zinc-100"
                />
              </label>
            </div>

            <div className="pt-2 border-t border-[#27272A] flex items-center justify-between gap-4">
              <span className="text-xs text-zinc-400">
                Provider kịch bản: Gemini Free-Tier · Chi phí 0 đ
              </span>
              <button
                type="button"
                onClick={handleGeneratePipeline}
                disabled={isGeneratingPipeline || !ideaInput.trim()}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg text-xs font-semibold bg-[#F2B705] text-[#08080A] hover:bg-[#eab308] disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
              >
                {isGeneratingPipeline ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Đang chạy Pipeline AI...
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4" />
                    Phân tích &amp; Dựng kịch bản
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Right 5 cols: MVP 2 Reference Video Learner */}
          <div className="lg:col-span-5 bg-[#111114] border border-[#27272A] rounded-xl p-5 flex flex-col gap-4">
            <div>
              <h2 className="text-lg font-display font-semibold text-zinc-100">
                Học cấu trúc từ video tham chiếu
              </h2>
              <p className="text-xs text-zinc-400 mt-1 leading-relaxed">
                Chỉ phân tích hook 0–3s, nhịp cắt, góc quay, ánh sáng và phong cách phụ đề để tạo kịch bản gốc mới — không sao chép lời văn, nhạc hay hình ảnh bản quyền.
              </p>
            </div>

            <label className="flex flex-col gap-1.5">
              <span className="text-xs font-medium text-zinc-400">Link video tham chiếu (YouTube / URL công khai)</span>
              <input
                type="url"
                value={refUrl}
                onChange={(e) => setRefUrl(e.target.value)}
                placeholder="https://www.youtube.com/watch?v=..."
                className="bg-[#09090B] border border-[#27272A] rounded-lg px-3 py-2 text-sm text-zinc-100"
              />
            </label>

            <label className="flex flex-col gap-1.5">
              <span className="text-xs font-medium text-zinc-400">Ghi chú nhịp dựng / Transcript tóm tắt (tùy chọn)</span>
              <textarea
                rows={2}
                value={refTranscriptHint}
                onChange={(e) => setRefTranscriptHint(e.target.value)}
                placeholder="Ví dụ: Mở đầu hỏi ngược trong 2 giây, cắt cảnh mỗi 3 giây, phụ đề vàng đậm..."
                className="bg-[#09090B] border border-[#27272A] rounded-lg px-3 py-2 text-sm text-zinc-100 resize-none"
              />
            </label>

            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={mp4InputRef}
                type="file"
                accept="video/mp4,video/webm"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void handleAnalyzeReference(f);
                  e.target.value = '';
                }}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => void handleAnalyzeReference()}
                disabled={isAnalyzingRef || (!refUrl.trim() && !refTranscriptHint.trim())}
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-medium bg-zinc-800 hover:bg-zinc-700 text-zinc-100 disabled:opacity-45 whitespace-nowrap shrink-0"
              >
                {isAnalyzingRef ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Video className="w-3.5 h-3.5 text-[#F2B705]" />}
                Phân tích từ Link / Mô tả
              </button>

              <button
                type="button"
                onClick={() => mp4InputRef.current?.click()}
                disabled={isAnalyzingRef}
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-medium border border-[#27272A] hover:border-zinc-500 text-zinc-200 whitespace-nowrap shrink-0"
              >
                <Upload className="w-3.5 h-3.5" />
                Tải file MP4 mẫu
              </button>
            </div>

            {refInsights && (
              <div className="border-t border-[#27272A] pt-3 flex flex-col gap-2 text-xs">
                <p className="font-semibold text-[#F2B705]">
                  Cấu trúc đã trích xuất: {refInsights.sourceLabel}
                </p>
                <p className="text-zinc-300">
                  <strong className="text-zinc-100">Hook:</strong> {refInsights.hookPattern}
                </p>
                <p className="text-zinc-300">
                  <strong className="text-zinc-100">Nhịp cắt:</strong> ~{refInsights.averageCutSec}s/shot ·{' '}
                  {refInsights.editingTempo}
                </p>
                <p className="text-zinc-300">
                  <strong className="text-zinc-100">Góc quay &amp; Ánh sáng:</strong>{' '}
                  {refInsights.cameraAndLightingStyle}
                </p>
                <p className="text-emerald-300">
                  <strong className="text-emerald-200">Hướng sáng tạo gốc:</strong>{' '}
                  {refInsights.originalAdaptationNotes}
                </p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* STEP 2: Audience Analysis & Character Consistency */}
      {wizardStep === 2 && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-6 bg-[#111114] border border-[#27272A] rounded-xl p-5 flex flex-col gap-4">
            <h2 className="text-lg font-display font-semibold text-zinc-100">
              Phân tích khán giả &amp; Kịch bản giữ chân người xem
            </h2>

            <label className="flex flex-col gap-1">
              <span className="text-xs font-medium text-zinc-400">Khán giả mục tiêu</span>
              <input
                type="text"
                value={project.audienceAnalysis.targetAudience}
                onChange={(e) =>
                  onUpdateProject({
                    audienceAnalysis: { ...project.audienceAnalysis, targetAudience: e.target.value },
                  })
                }
                className="bg-[#09090B] border border-[#27272A] rounded-lg px-3 py-2 text-sm text-zinc-100"
              />
            </label>

            <label className="flex flex-col gap-1">
              <span className="text-xs font-medium text-zinc-400">Hook 0–3 giây đầu</span>
              <textarea
                rows={2}
                value={project.audienceAnalysis.hook_0_3s}
                onChange={(e) =>
                  onUpdateProject({
                    audienceAnalysis: { ...project.audienceAnalysis, hook_0_3s: e.target.value },
                  })
                }
                className="bg-[#09090B] border border-[#27272A] rounded-lg px-3 py-2 text-sm text-zinc-100 resize-none"
              />
            </label>

            <label className="flex flex-col gap-1">
              <span className="text-xs font-medium text-zinc-400">Vòng lặp tò mò (Curiosity Loop)</span>
              <textarea
                rows={2}
                value={project.audienceAnalysis.curiosity_loop}
                onChange={(e) =>
                  onUpdateProject({
                    audienceAnalysis: { ...project.audienceAnalysis, curiosity_loop: e.target.value },
                  })
                }
                className="bg-[#09090B] border border-[#27272A] rounded-lg px-3 py-2 text-sm text-zinc-100 resize-none"
              />
            </label>

            <label className="flex flex-col gap-1">
              <span className="text-xs font-medium text-zinc-400">Cao trào &amp; Kêu gọi hành động (CTA)</span>
              <textarea
                rows={2}
                value={`${project.audienceAnalysis.climax} | CTA: ${project.audienceAnalysis.cta_ending}`}
                onChange={(e) =>
                  onUpdateProject({
                    audienceAnalysis: { ...project.audienceAnalysis, climax: e.target.value },
                  })
                }
                className="bg-[#09090B] border border-[#27272A] rounded-lg px-3 py-2 text-sm text-zinc-100 resize-none"
              />
            </label>
          </div>

          {/* Character Consistency Profiles (MVP 3) */}
          <div className="lg:col-span-6 bg-[#111114] border border-[#27272A] rounded-xl p-5 flex flex-col gap-4">
            <div className="flex items-center justify-between gap-4">
              <div>
                <h2 className="text-lg font-display font-semibold text-zinc-100">
                  Hồ sơ nhân vật nhất quán (MVP 3)
                </h2>
                <p className="text-xs text-zinc-400 mt-0.5">
                  Token nhất quán và Seed cố định được chèn tự động vào prompt từng shot.
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  onUpdateProject({
                    characters: [
                      ...project.characters,
                      {
                        id: `char-${Date.now()}`,
                        name: `Nhân vật ${project.characters.length + 1}`,
                        role: 'Vai phụ',
                        appearance: 'Mô tả khuôn mặt, độ tuổi, kiểu tóc',
                        wardrobe: 'Trang phục cố định xuyên suốt phim',
                        consistencyToken: `char_token_${Date.now().toString().slice(-4)}`,
                        seed: Math.floor(1000 + Math.random() * 8999),
                      },
                    ],
                  })
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-zinc-800 hover:bg-zinc-700 text-zinc-100 whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                Thêm nhân vật
              </button>
            </div>

            {project.characters.length === 0 ? (
              <p className="text-sm text-zinc-400">
                Chưa có nhân vật riêng. Bạn có thể thêm nhân vật để giữ ngoại hình đồng nhất giữa nhiều góc quay.
              </p>
            ) : (
              <div className="flex flex-col gap-3">
                {project.characters.map((ch, idx) => (
                  <div
                    key={ch.id}
                    className="bg-[#09090B] border border-[#27272A] rounded-xl p-3.5 flex flex-col gap-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <input
                        type="text"
                        value={ch.name}
                        onChange={(e) => {
                          const next = [...project.characters];
                          next[idx] = { ...ch, name: e.target.value };
                          onUpdateProject({ characters: next });
                        }}
                        className="text-sm font-semibold text-zinc-100 bg-transparent focus:outline-none"
                      />
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-mono tabular-nums text-zinc-400">
                          Seed: {ch.seed}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateProject({
                              characters: project.characters.filter((c) => c.id !== ch.id),
                            })
                          }
                          className="p-1 text-zinc-500 hover:text-rose-400"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                    <input
                      type="text"
                      value={ch.appearance}
                      onChange={(e) => {
                        const next = [...project.characters];
                        next[idx] = { ...ch, appearance: e.target.value };
                        onUpdateProject({ characters: next });
                      }}
                      placeholder="Ngoại hình..."
                      className="text-xs text-zinc-300 bg-[#111114] border border-[#27272A] rounded px-2.5 py-1.5"
                    />
                    <input
                      type="text"
                      value={ch.consistencyToken}
                      onChange={(e) => {
                        const next = [...project.characters];
                        next[idx] = { ...ch, consistencyToken: e.target.value };
                        onUpdateProject({ characters: next });
                      }}
                      placeholder="Consistency Token..."
                      className="text-xs font-mono text-[#F2B705] bg-[#111114] border border-[#27272A] rounded px-2.5 py-1.5"
                    />
                  </div>
                ))}
              </div>
            )}

            <div className="pt-2 flex justify-end gap-3">
              <button
                type="button"
                onClick={onGoToStoryboard}
                className="px-4 py-2 rounded-lg text-xs font-semibold bg-[#F2B705] text-[#08080A] hover:bg-[#eab308]"
              >
                Tiếp tục: Chỉnh Storyboard &amp; Dựng phim
              </button>
            </div>
          </div>
        </div>
      )}

      {/* STEP 3: Automated QA + 1280x720 Thumbnails + Caption + Packaging & Publishing */}
      {wizardStep === 3 && (
        <div className="flex flex-col gap-6">
          {publishNotice && (
            <div className="rounded-xl border border-zinc-700 bg-zinc-900 px-4 py-3 text-sm text-zinc-100">
              {publishNotice}
            </div>
          )}

          {/* Export Action Bar */}
          <div className="bg-[#111114] border border-[#27272A] rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div>
              <h2 className="text-lg font-display font-semibold text-zinc-100">
                Đóng gói bàn giao &amp; Xuất bản YouTube
              </h2>
              <p className="text-xs text-zinc-400 mt-1">
                Đầy đủ đầu ra: Video, Thumbnail 1280x720 PNG, SRT, ASS, caption.txt 3 phần, metadata.json, project.json và license_log.csv.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => void onExportWebmVideo()}
                disabled={isExportingVideo}
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold bg-zinc-800 hover:bg-zinc-700 text-zinc-100 disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                {isExportingVideo ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-[#F2B705]" />
                    Đang xuất video {exportVideoProgress}%
                  </>
                ) : (
                  <>
                    <Video className="w-3.5 h-3.5 text-[#F2B705]" />
                    {renderedVideoBlob ? 'Render lại Video (.webm)' : 'Render Video (.webm)'}
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={handleDownloadZipBundle}
                disabled={isPackagingZip}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold bg-[#F2B705] text-[#08080A] hover:bg-[#eab308] whitespace-nowrap shrink-0"
              >
                <Download className="w-3.5 h-3.5" />
                Tải gói bàn giao (.zip)
              </button>

              <button
                type="button"
                onClick={handleSaveToLocalDirectory}
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-medium border border-[#27272A] hover:border-zinc-500 text-zinc-200 whitespace-nowrap shrink-0"
              >
                <FolderOutput className="w-3.5 h-3.5" />
                Lưu thư mục máy
              </button>
            </div>
          </div>

          {/* Automated 9-Point QA Check */}
          <section className="bg-[#111114] border border-[#27272A] rounded-xl p-5 flex flex-col gap-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-display font-semibold text-zinc-100 inline-flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-[#F2B705]" />
                Kiểm tra chất lượng tự động (9 tiêu chí)
              </h3>
              <span className="text-xs font-mono tabular-nums text-zinc-400">
                {qaResults.filter((q) => q.status === 'pass').length}/{qaResults.length} đạt chuẩn
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {qaResults.map((qa) => (
                <div
                  key={qa.id}
                  className="bg-[#09090B] border border-[#27272A] rounded-xl p-3.5 flex flex-col gap-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-zinc-100">{qa.label}</span>
                    {qa.status === 'pass' ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                    ) : (
                      <AlertTriangle
                        className={`w-4 h-4 shrink-0 ${
                          qa.status === 'fail' ? 'text-rose-400' : 'text-amber-400'
                        }`}
                      />
                    )}
                  </div>
                  <p className="text-xs text-zinc-400 leading-relaxed">{qa.detail}</p>
                  {qa.remediation && (
                    <p className="text-[11px] text-amber-300">Gợi ý: {qa.remediation}</p>
                  )}
                </div>
              ))}
            </div>
          </section>

          {/* 3 Thumbnail Variants 1280x720 */}
          <section className="bg-[#111114] border border-[#27272A] rounded-xl p-5 flex flex-col gap-4">
            <div className="flex items-center justify-between gap-4">
              <h3 className="text-base font-display font-semibold text-zinc-100">
                Phương án Thumbnail PNG (1280 × 720)
              </h3>
              <button
                type="button"
                onClick={handleDownloadThumbnail}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-zinc-800 hover:bg-zinc-700 text-zinc-100"
              >
                <Download className="w-3.5 h-3.5" />
                Tải Thumbnail đã chọn (.png)
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {project.thumbnails.map((variant) => {
                const selected = variant.id === project.selectedThumbnailId;
                return (
                  <div
                    key={variant.id}
                    onClick={() => onUpdateProject({ selectedThumbnailId: variant.id })}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') onUpdateProject({ selectedThumbnailId: variant.id });
                    }}
                    className={`rounded-xl border overflow-hidden cursor-pointer transition-colors ${
                      selected ? 'border-[#F2B705]' : 'border-[#27272A] hover:border-zinc-500'
                    }`}
                  >
                    <canvas
                      ref={(el) => {
                        thumbCanvasRefs.current[variant.id] = el;
                      }}
                      className="w-full aspect-video block bg-black"
                    />
                    <div className="p-3 bg-[#09090B] flex items-center justify-between text-xs">
                      <span className="font-medium text-zinc-200 truncate">{variant.headline}</span>
                      <span className="font-mono text-zinc-400 shrink-0">
                        {selected ? 'Đang chọn' : 'Chọn'}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Caption 3-Part + Windows FFmpeg / Drive / YouTube Official Handoff */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <section className="lg:col-span-7 bg-[#111114] border border-[#27272A] rounded-xl p-5 flex flex-col gap-3">
              <h3 className="text-base font-display font-semibold text-zinc-100">
                Nội dung caption.txt (Đúng 3 phần) &amp; Metadata
              </h3>
              <pre className="bg-[#09090B] border border-[#27272A] rounded-xl p-4 text-xs font-mono text-zinc-200 whitespace-pre-wrap leading-relaxed">
                {captionPreview}
              </pre>
              <p className="text-xs text-zinc-400">
                Gợi ý bình luận ghim: <span className="text-zinc-200">{project.youtube.pinnedComment}</span>
              </p>
              <p className="text-xs text-zinc-400">
                Gợi ý đăng bài: <span className="text-zinc-200">{project.youtube.postingSuggestion}</span>
              </p>
            </section>

            <section className="lg:col-span-5 bg-[#111114] border border-[#27272A] rounded-xl p-5 flex flex-col gap-3">
              <h3 className="text-base font-display font-semibold text-zinc-100">
                Kết xuất Windows &amp; Đăng tải chính thức
              </h3>
              <p className="text-xs text-zinc-400 leading-relaxed">
                Khi đang chạy <code className="text-zinc-200">windows_backend/start.bat</code> trên máy Windows, bạn có thể dựng MP4 FFmpeg (-14 LUFS), đẩy lên Drive qua rclone, hoặc tải bản nháp riêng tư qua YouTube Data API v3 chính thức.
              </p>

              <div className="flex flex-col gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => void handleTriggerWindowsBackend('render')}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-xs font-semibold bg-zinc-800 hover:bg-zinc-700 text-zinc-100"
                >
                  <Film className="w-4 h-4 text-[#F2B705]" />
                  Dựng MP4 FFmpeg (Windows FastAPI :8000)
                </button>
                <button
                  type="button"
                  onClick={() => void handleTriggerWindowsBackend('drive')}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-xs font-medium border border-[#27272A] hover:border-zinc-500 text-zinc-200"
                >
                  <CloudUpload className="w-4 h-4 text-sky-400" />
                  Đẩy gói bàn giao lên Google Drive (rclone)
                </button>
                <button
                  type="button"
                  onClick={() => void handleTriggerWindowsBackend('youtube')}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-xs font-medium border border-[#27272A] hover:border-zinc-500 text-zinc-200"
                >
                  <Youtube className="w-4 h-4 text-rose-400" />
                  Đăng nháp YouTube OAuth ({settings.youtubeDefaultPrivacy})
                </button>
              </div>
            </section>
          </div>

          {/* License Log Table */}
          <section className="bg-[#111114] border border-[#27272A] rounded-xl p-5 flex flex-col gap-3">
            <h3 className="text-base font-display font-semibold text-zinc-100">
              Nhật ký bản quyền tài sản (license_log.csv)
            </h3>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[#27272A] text-zinc-400">
                  <tr>
                    <th className="py-2 pr-4">Shot</th>
                    <th className="py-2 pr-4">Loại</th>
                    <th className="py-2 pr-4">Provider</th>
                    <th className="py-2 pr-4">Giấy phép</th>
                    <th className="py-2">Chi phí</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#27272A]">
                  {licenseRows.map((row) => (
                    <tr key={row.asset_id}>
                      <td className="py-2 pr-4 font-mono text-zinc-300">{row.shot_id}</td>
                      <td className="py-2 pr-4 text-zinc-300">{row.asset_type}</td>
                      <td className="py-2 pr-4 text-zinc-200">{row.provider}</td>
                      <td className="py-2 pr-4 text-zinc-400">{row.license}</td>
                      <td className="py-2 font-mono text-emerald-400">{row.cost_tier}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}
    </div>
  );
};
