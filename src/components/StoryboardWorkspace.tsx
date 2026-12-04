import React, { useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  Image as ImageIcon,
  Loader2,
  Mic,
  Music,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Search,
  Table,
  Trash2,
  Upload,
  Volume2,
} from 'lucide-react';
import { getCanvasDimensions } from '../lib/studioRenderer';
import type {
  CameraAngle,
  CameraMotion,
  EnvironmentType,
  LightingMood,
  MusicCue,
  ParticleType,
  ShotItem,
  StudioProject,
  SubjectType,
  TransitionType,
  UserProviderSettings,
  VoiceName,
} from '../types/studio';

interface StoryboardWorkspaceProps {
  project: StudioProject;
  settings: UserProviderSettings;
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
  currentTime: number;
  isPlaying: boolean;
  isExporting: boolean;
  exportProgress: number;
  showSafeZone: boolean;
  selectedShotIdx: number;
  generatingTtsShotId: string | null;
  isGeneratingAllTts: boolean;
  onTogglePlay: () => void;
  onRestart: () => void;
  onScrub: (time: number) => void;
  onToggleSafeZone: () => void;
  onSelectShot: (idx: number) => void;
  onUpdateProject: (patch: Partial<StudioProject>) => void;
  onUpdateShot: (shotId: string, patch: Partial<ShotItem>) => void;
  onAddShot: () => void;
  onDeleteShot: (shotId: string) => void;
  onMoveShot: (idx: number, dir: -1 | 1) => void;
  onGenerateSingleTts: (shot: ShotItem) => void;
  onGenerateAllTts: () => void;
  onPreviewShotAudio: (shot: ShotItem) => void;
  onExportVideo: () => void;
  onGoToExportStep: () => void;
}

function fmtTime(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

export const StoryboardWorkspace: React.FC<StoryboardWorkspaceProps> = ({
  project,
  settings,
  canvasRef,
  currentTime,
  isPlaying,
  isExporting,
  exportProgress,
  showSafeZone,
  selectedShotIdx,
  generatingTtsShotId,
  isGeneratingAllTts,
  onTogglePlay,
  onRestart,
  onScrub,
  onToggleSafeZone,
  onSelectShot,
  onUpdateProject,
  onUpdateShot,
  onAddShot,
  onDeleteShot,
  onMoveShot,
  onGenerateSingleTts,
  onGenerateAllTts,
  onPreviewShotAudio,
  onExportVideo,
  onGoToExportStep,
}) => {
  const [viewMode, setViewMode] = useState<'cards' | 'table'>('cards');
  const [stockQuery, setStockQuery] = useState('');
  const [stockProvider, setStockProvider] = useState<'pexels' | 'pixabay'>('pexels');
  const [stockResults, setStockResults] = useState<
    Array<{ id: string; previewUrl: string; sourceUrl: string; author: string; provider: string; license: string }>
  >([]);
  const [stockError, setStockError] = useState<string | null>(null);
  const [isSearchingStock, setIsSearchingStock] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const dims = getCanvasDimensions(project.aspectRatio);
  const totalDuration = useMemo(
    () => project.shots.reduce((s, sh) => s + Math.max(1, sh.duration_sec), 0),
    [project.shots]
  );
  const activeShot = project.shots[selectedShotIdx] ?? project.shots[0];

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !activeShot) return;
    const url = URL.createObjectURL(file);
    onUpdateShot(activeShot.shot_id, {
      customImageUrl: url,
      mediaSourceProvider: 'User Local Upload',
      mediaLicense: 'User Owned Local File',
    });
    e.target.value = '';
  };

  const handleSearchStock = async () => {
    setStockError(null);
    const key = stockProvider === 'pexels' ? settings.pexelsApiKey : settings.pixabayApiKey;
    if (!key) {
      setStockError(
        `Chưa nhập API key miễn phí của ${stockProvider === 'pexels' ? 'Pexels' : 'Pixabay'} trong mục Cài đặt Provider.`
      );
      return;
    }
    if (!stockQuery.trim()) return;
    setIsSearchingStock(true);
    try {
      const r = await fetch('/api/stock/search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ provider: stockProvider, query: stockQuery.trim(), apiKey: key }),
      });
      const d = (await r.json()) as {
        items?: typeof stockResults;
        error?: string;
      };
      if (!r.ok || !d.items) throw new Error(d.error || 'Không tìm thấy ảnh.');
      setStockResults(d.items);
    } catch (err) {
      setStockError(err instanceof Error ? err.message : 'Lỗi tìm ảnh stock.');
    } finally {
      setIsSearchingStock(false);
    }
  };

  const speakBrowserFallback = (text: string) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window) || !text.trim()) return;
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = project.language === 'en' ? 'en-US' : 'vi-VN';
    window.speechSynthesis.speak(utter);
  };

  return (
    <div className="flex flex-col gap-6">
      {/* Studio Action Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-[#27272A] pb-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-400 font-mono tabular-nums">
            <span>{project.mode.toUpperCase()} MODE</span>
            <span aria-hidden="true">·</span>
            <span>{project.aspectRatio}</span>
            <span aria-hidden="true">·</span>
            <span>{project.shots.length} shots</span>
            <span aria-hidden="true">·</span>
            <span>{fmtTime(totalDuration)}</span>
          </div>
          <h1 className="text-xl sm:text-2xl font-display font-bold text-zinc-100 mt-1 truncate">
            {project.title}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <label className="inline-flex items-center gap-2 bg-[#111114] border border-[#27272A] rounded-lg px-3 py-2 text-xs text-zinc-300">
            <span>Giọng:</span>
            <select
              value={project.voiceName}
              onChange={(e) => onUpdateProject({ voiceName: e.target.value as VoiceName })}
              className="bg-transparent text-zinc-100 font-medium focus:outline-none"
            >
              <option value="Kore" className="bg-zinc-900">Kore</option>
              <option value="Puck" className="bg-zinc-900">Puck</option>
              <option value="Charon" className="bg-zinc-900">Charon</option>
              <option value="Fenrir" className="bg-zinc-900">Fenrir</option>
              <option value="Zephyr" className="bg-zinc-900">Zephyr</option>
            </select>
          </label>

          <button
            type="button"
            onClick={onGenerateAllTts}
            disabled={isGeneratingAllTts || isExporting}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-medium bg-[#111114] border border-[#27272A] hover:border-zinc-500 text-zinc-100 disabled:opacity-45 whitespace-nowrap shrink-0"
          >
            {isGeneratingAllTts ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-[#F2B705]" />
            ) : (
              <Mic className="w-3.5 h-3.5 text-[#F2B705]" />
            )}
            Lồng tiếng tất cả
          </button>

          <button
            type="button"
            onClick={onExportVideo}
            disabled={isExporting}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold bg-[#F2B705] text-[#08080A] hover:bg-[#eab308] disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            {isExporting ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                Xuất {exportProgress}%
              </>
            ) : (
              <>
                <Download className="w-3.5 h-3.5" />
                Xuất Video (.webm)
              </>
            )}
          </button>

          <button
            type="button"
            onClick={onGoToExportStep}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium border border-[#27272A] bg-[#111114] text-zinc-200 hover:border-zinc-500 whitespace-nowrap shrink-0"
          >
            QA &amp; Đóng gói
          </button>
        </div>
      </div>

      {/* Main Split: 7 cols Monitor + Timeline, 5 cols Shot Inspector */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 flex flex-col gap-4">
          {/* Canvas Monitor */}
          <div className="bg-[#050507] border border-[#27272A] rounded-xl overflow-hidden">
            <div className="w-full flex items-center justify-center bg-black p-2">
              <canvas
                ref={canvasRef}
                width={dims.width}
                height={dims.height}
                className={`${
                  project.aspectRatio === '9:16'
                    ? 'max-h-[480px] w-auto'
                    : project.aspectRatio === '1:1'
                      ? 'max-h-[460px] w-auto'
                      : 'w-full aspect-video'
                } block rounded`}
              />
            </div>

            <div className="px-4 py-3 bg-[#111114] border-t border-[#27272A] flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onTogglePlay}
                  disabled={isExporting}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold bg-[#F2B705] text-[#08080A] hover:bg-[#eab308]"
                >
                  {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                  {isPlaying ? 'Tạm dừng' : 'Phát'}
                </button>
                <button
                  type="button"
                  onClick={onRestart}
                  className="p-2 rounded-lg border border-[#27272A] text-zinc-300 hover:text-zinc-100"
                >
                  <RotateCcw className="w-4 h-4" />
                </button>
                <span className="text-xs font-mono tabular-nums text-zinc-300">
                  {fmtTime(currentTime)} / {fmtTime(totalDuration)}
                </span>
              </div>

              <input
                type="range"
                min={0}
                max={totalDuration}
                step={0.05}
                value={Math.min(currentTime, totalDuration)}
                onChange={(e) => onScrub(Number(e.target.value))}
                className="flex-1 min-w-[140px] accent-[#F2B705]"
              />

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => onUpdateProject({ karaokeSubtitles: !project.karaokeSubtitles })}
                  className={`px-2.5 py-1.5 rounded-lg text-xs border whitespace-nowrap ${
                    project.karaokeSubtitles
                      ? 'border-[#F2B705] text-[#F2B705] bg-[#F2B705]/10'
                      : 'border-[#27272A] text-zinc-400'
                  }`}
                >
                  Karaoke
                </button>
                <button
                  type="button"
                  onClick={() => onUpdateProject({ musicEnabled: !project.musicEnabled })}
                  className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs border whitespace-nowrap ${
                    project.musicEnabled
                      ? 'border-[#F2B705] text-[#F2B705] bg-[#F2B705]/10'
                      : 'border-[#27272A] text-zinc-400'
                  }`}
                >
                  <Music className="w-3 h-3" />
                  Nhạc
                </button>
                <button
                  type="button"
                  onClick={onToggleSafeZone}
                  className={`px-2.5 py-1.5 rounded-lg text-xs border whitespace-nowrap ${
                    showSafeZone
                      ? 'border-zinc-500 text-zinc-100 bg-zinc-800'
                      : 'border-[#27272A] text-zinc-400'
                  }`}
                >
                  Safe Zone
                </button>
              </div>
            </div>
          </div>

          {/* Storyboard Header & Switch */}
          <div className="bg-[#111114] border border-[#27272A] rounded-xl p-4 flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-semibold text-zinc-100">Bảng phân cảnh (Storyboard)</h2>
                <button
                  type="button"
                  onClick={() => setViewMode(viewMode === 'cards' ? 'table' : 'cards')}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs bg-zinc-900 border border-[#27272A] text-zinc-300 hover:text-zinc-100"
                >
                  <Table className="w-3.5 h-3.5" />
                  {viewMode === 'cards' ? 'Xem dạng bảng JSON' : 'Xem dạng thẻ'}
                </button>
              </div>
              <button
                type="button"
                onClick={onAddShot}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-zinc-900 border border-[#27272A] hover:border-zinc-500 text-zinc-200"
              >
                <Plus className="w-3.5 h-3.5" />
                Thêm Shot
              </button>
            </div>

            {viewMode === 'cards' ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {project.shots.map((sh, idx) => (
                  <div
                    key={sh.shot_id}
                    onClick={() => onSelectShot(idx)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') onSelectShot(idx);
                    }}
                    className={`rounded-xl border p-3 cursor-pointer flex flex-col gap-2 transition-colors ${
                      idx === selectedShotIdx
                        ? 'bg-[#18181D] border-[#F2B705]'
                        : 'bg-[#0C0C0F] border-[#27272A] hover:border-zinc-600'
                    }`}
                  >
                    <div className="flex items-center justify-between text-xs font-mono tabular-nums text-zinc-400">
                      <span>
                        {sh.scene_id} · {sh.shot_id} · {sh.duration_sec}s · {sh.transition}
                      </span>
                      <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                        <button
                          type="button"
                          onClick={() => onMoveShot(idx, -1)}
                          disabled={idx === 0}
                          className="p-0.5 hover:text-zinc-100 disabled:opacity-25"
                        >
                          <ChevronLeft className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onMoveShot(idx, 1)}
                          disabled={idx === project.shots.length - 1}
                          className="p-0.5 hover:text-zinc-100 disabled:opacity-25"
                        >
                          <ChevronRight className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                    <div
                      className="h-1.5 w-full rounded-sm"
                      style={{
                        background: `linear-gradient(90deg, ${sh.skyTop}, ${sh.skyBottom}, ${sh.accentColor})`,
                      }}
                    />
                    <h3 className="text-sm font-semibold text-zinc-100 truncate">{sh.title}</h3>
                    <p className="text-xs text-zinc-400 line-clamp-2">{sh.narration}</p>
                  </div>
                ))}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-[#27272A] text-zinc-400">
                    <tr>
                      <th className="py-2 pr-3">Scene/Shot</th>
                      <th className="py-2 pr-3">Thời lượng</th>
                      <th className="py-2 pr-3">Góc quay / Máy</th>
                      <th className="py-2 pr-3">Chuyển cảnh</th>
                      <th className="py-2">Lời dẫn</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#27272A]">
                    {project.shots.map((sh, idx) => (
                      <tr
                        key={sh.shot_id}
                        onClick={() => onSelectShot(idx)}
                        className={`cursor-pointer ${
                          idx === selectedShotIdx ? 'bg-zinc-800/70' : 'hover:bg-zinc-900'
                        }`}
                      >
                        <td className="py-2 pr-3 font-mono text-zinc-200 whitespace-nowrap">
                          {sh.scene_id}/{sh.shot_id}
                        </td>
                        <td className="py-2 pr-3 font-mono tabular-nums">{sh.duration_sec}s</td>
                        <td className="py-2 pr-3 text-zinc-300">
                          {sh.camera_angle} · {sh.camera_motion}
                        </td>
                        <td className="py-2 pr-3 font-mono text-[#F2B705]">{sh.transition}</td>
                        <td className="py-2 text-zinc-400 line-clamp-1">{sh.narration}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>

        {/* Right 5 cols: Full Shot Editor */}
        {activeShot && (
          <aside className="lg:col-span-5 bg-[#111114] border border-[#27272A] rounded-xl p-5 flex flex-col gap-4">
            <div className="flex items-start justify-between gap-2 border-b border-[#27272A] pb-3">
              <div>
                <p className="text-xs font-mono tabular-nums text-zinc-400">
                  {activeShot.scene_id} · {activeShot.shot_id} · {activeShot.lens}
                </p>
                <h2 className="text-base font-semibold text-zinc-100 mt-0.5">{activeShot.title}</h2>
              </div>
              <button
                type="button"
                onClick={() => onDeleteShot(activeShot.shot_id)}
                disabled={project.shots.length <= 1}
                className="p-2 rounded-lg text-zinc-400 hover:text-rose-400 disabled:opacity-30"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <label className="col-span-2 flex flex-col gap-1">
                <span className="text-xs text-zinc-400">Tên shot</span>
                <input
                  type="text"
                  value={activeShot.title}
                  onChange={(e) => onUpdateShot(activeShot.shot_id, { title: e.target.value })}
                  className="bg-[#09090B] border border-[#27272A] rounded-lg px-3 py-1.5 text-sm text-zinc-100"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-xs text-zinc-400">Giây</span>
                <input
                  type="number"
                  min={2}
                  max={25}
                  value={activeShot.duration_sec}
                  onChange={(e) =>
                    onUpdateShot(activeShot.shot_id, {
                      duration_sec: Math.min(25, Math.max(2, Number(e.target.value) || 5)),
                    })
                  }
                  className="bg-[#09090B] border border-[#27272A] rounded-lg px-3 py-1.5 text-sm font-mono tabular-nums text-zinc-100"
                />
              </label>
            </div>

            <label className="flex flex-col gap-1">
              <span className="text-xs text-zinc-400">Lời dẫn / Thuyết minh</span>
              <textarea
                rows={3}
                value={activeShot.narration}
                onChange={(e) =>
                  onUpdateShot(activeShot.shot_id, {
                    narration: e.target.value,
                    subtitle_line: e.target.value,
                  })
                }
                className="bg-[#09090B] border border-[#27272A] rounded-lg px-3 py-2 text-sm text-zinc-100 resize-none"
              />
            </label>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => onGenerateSingleTts(activeShot)}
                disabled={generatingTtsShotId === activeShot.shot_id || !activeShot.narration.trim()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-zinc-800 hover:bg-zinc-700 text-zinc-100 disabled:opacity-45"
              >
                <Mic className="w-3.5 h-3.5 text-[#F2B705]" />
                {generatingTtsShotId === activeShot.shot_id ? 'Đang tạo...' : 'Tạo giọng AI'}
              </button>
              {activeShot.audioBase64 ? (
                <button
                  type="button"
                  onClick={() => onPreviewShotAudio(activeShot)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs border border-[#27272A] text-zinc-200 hover:bg-zinc-800"
                >
                  <Volume2 className="w-3.5 h-3.5" />
                  Nghe WAV
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => speakBrowserFallback(activeShot.narration)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs border border-[#27272A] text-zinc-300 hover:bg-zinc-800"
                >
                  <Volume2 className="w-3.5 h-3.5" />
                  Nghe thử trình duyệt
                </button>
              )}
            </div>

            <label className="flex flex-col gap-1">
              <span className="text-xs text-zinc-400">Phụ đề hiển thị</span>
              <input
                type="text"
                value={activeShot.subtitle_line}
                onChange={(e) => onUpdateShot(activeShot.shot_id, { subtitle_line: e.target.value })}
                className="bg-[#09090B] border border-[#27272A] rounded-lg px-3 py-1.5 text-sm text-zinc-100"
              />
            </label>

            <div className="grid grid-cols-2 gap-3 pt-2 border-t border-[#27272A]">
              <label className="flex flex-col gap-1">
                <span className="text-xs text-zinc-400">Góc quay (Film Mode)</span>
                <select
                  value={activeShot.camera_angle}
                  onChange={(e) =>
                    onUpdateShot(activeShot.shot_id, { camera_angle: e.target.value as CameraAngle })
                  }
                  className="bg-[#09090B] border border-[#27272A] rounded-lg px-2.5 py-1.5 text-xs text-zinc-100"
                >
                  <option value="wide">Wide (Toàn cảnh)</option>
                  <option value="medium">Medium (Trung cảnh)</option>
                  <option value="closeup">Close-up (Cận cảnh)</option>
                  <option value="extreme_closeup">Extreme Close-up</option>
                  <option value="over_shoulder">Over Shoulder (Qua vai)</option>
                  <option value="low_angle">Low Angle (Góc thấp)</option>
                  <option value="high_angle">High Angle (Góc cao)</option>
                  <option value="aerial">Aerial (Trên cao)</option>
                </select>
              </label>

              <label className="flex flex-col gap-1">
                <span className="text-xs text-zinc-400">Chuyển động máy</span>
                <select
                  value={activeShot.camera_motion}
                  onChange={(e) =>
                    onUpdateShot(activeShot.shot_id, { camera_motion: e.target.value as CameraMotion })
                  }
                  className="bg-[#09090B] border border-[#27272A] rounded-lg px-2.5 py-1.5 text-xs text-zinc-100"
                >
                  <option value="zoom_in">Zoom In</option>
                  <option value="zoom_out">Zoom Out</option>
                  <option value="pan_left">Pan Left</option>
                  <option value="pan_right">Pan Right</option>
                  <option value="tilt_up">Tilt Up</option>
                  <option value="dolly_in">Dolly In</option>
                  <option value="parallax_drift">Parallax Drift</option>
                  <option value="static">Static</option>
                </select>
              </label>

              <label className="flex flex-col gap-1">
                <span className="text-xs text-zinc-400">Chuyển cảnh</span>
                <select
                  value={activeShot.transition}
                  onChange={(e) =>
                    onUpdateShot(activeShot.shot_id, { transition: e.target.value as TransitionType })
                  }
                  className="bg-[#09090B] border border-[#27272A] rounded-lg px-2.5 py-1.5 text-xs text-zinc-100"
                >
                  <option value="cut">Cut (Cắt thẳng)</option>
                  <option value="dissolve">Dissolve (Mờ dần)</option>
                  <option value="match_cut">Match Cut</option>
                  <option value="j_cut">J-Cut (Âm thanh đi trước)</option>
                  <option value="l_cut">L-Cut (Âm thanh nối sau)</option>
                  <option value="wipe">Wipe</option>
                </select>
              </label>

              <label className="flex flex-col gap-1">
                <span className="text-xs text-zinc-400">Bối cảnh</span>
                <select
                  value={activeShot.environment}
                  onChange={(e) =>
                    onUpdateShot(activeShot.shot_id, { environment: e.target.value as EnvironmentType })
                  }
                  className="bg-[#09090B] border border-[#27272A] rounded-lg px-2.5 py-1.5 text-xs text-zinc-100"
                >
                  <option value="city_night">Thành phố đêm</option>
                  <option value="cyber_rain">Mưa phố neon</option>
                  <option value="forest_mist">Rừng thông sương mù</option>
                  <option value="lantern_town">Phố cổ đèn lồng</option>
                  <option value="mountain_dawn">Núi non bình minh</option>
                  <option value="ocean_storm">Biển đêm sóng lớn</option>
                  <option value="desert_dusk">Sa mạc hoàng hôn</option>
                  <option value="deep_space">Vũ trụ sâu thẳm</option>
                </select>
              </label>

              <label className="flex flex-col gap-1">
                <span className="text-xs text-zinc-400">Nhân vật</span>
                <select
                  value={activeShot.subject}
                  onChange={(e) =>
                    onUpdateShot(activeShot.shot_id, { subject: e.target.value as SubjectType })
                  }
                  className="bg-[#09090B] border border-[#27272A] rounded-lg px-2.5 py-1.5 text-xs text-zinc-100"
                >
                  <option value="traveler">Lữ khách</option>
                  <option value="couple">Đôi bạn</option>
                  <option value="boat">Thuyền gỗ</option>
                  <option value="lighthouse">Hải đăng</option>
                  <option value="astronaut">Phi hành gia</option>
                  <option value="robot">Người máy</option>
                  <option value="castle">Lâu đài</option>
                  <option value="birds">Đàn chim</option>
                  <option value="none">Không có</option>
                </select>
              </label>

              <label className="flex flex-col gap-1">
                <span className="text-xs text-zinc-400">Hạt / Thời tiết</span>
                <select
                  value={activeShot.particles}
                  onChange={(e) =>
                    onUpdateShot(activeShot.shot_id, { particles: e.target.value as ParticleType })
                  }
                  className="bg-[#09090B] border border-[#27272A] rounded-lg px-2.5 py-1.5 text-xs text-zinc-100"
                >
                  <option value="dust">Bụi nắng</option>
                  <option value="rain">Mưa rơi</option>
                  <option value="fireflies">Đom đóm</option>
                  <option value="embers">Tàn lửa</option>
                  <option value="snow">Tuyết rơi</option>
                  <option value="stars">Bầu trời sao</option>
                  <option value="none">Tắt</option>
                </select>
              </label>

              <label className="flex flex-col gap-1">
                <span className="text-xs text-zinc-400">Ánh sáng</span>
                <select
                  value={activeShot.lighting}
                  onChange={(e) =>
                    onUpdateShot(activeShot.shot_id, { lighting: e.target.value as LightingMood })
                  }
                  className="bg-[#09090B] border border-[#27272A] rounded-lg px-2.5 py-1.5 text-xs text-zinc-100"
                >
                  <option value="golden">Giờ vàng</option>
                  <option value="neon">Ánh đèn đô thị</option>
                  <option value="moonlight">Ánh trăng</option>
                  <option value="sunset">Hoàng hôn</option>
                  <option value="overcast">U ám</option>
                  <option value="studio_soft">Studio dịu</option>
                </select>
              </label>

              <label className="flex flex-col gap-1">
                <span className="text-xs text-zinc-400">Nhạc nền cảnh</span>
                <select
                  value={activeShot.music_cue}
                  onChange={(e) =>
                    onUpdateShot(activeShot.shot_id, { music_cue: e.target.value as MusicCue })
                  }
                  className="bg-[#09090B] border border-[#27272A] rounded-lg px-2.5 py-1.5 text-xs text-zinc-100"
                >
                  <option value="calm">Êm dịu</option>
                  <option value="mysterious">Bí ẩn</option>
                  <option value="dramatic">Kịch tính</option>
                  <option value="uplifting">Hy vọng</option>
                  <option value="melancholic">Sâu lắng</option>
                </select>
              </label>
            </div>

            <label className="flex flex-col gap-1">
              <span className="text-xs text-zinc-400">Prompt ảnh/video (ComfyUI / Wan / LTX)</span>
              <textarea
                rows={2}
                value={activeShot.media_prompt}
                onChange={(e) => onUpdateShot(activeShot.shot_id, { media_prompt: e.target.value })}
                className="bg-[#09090B] border border-[#27272A] rounded-lg px-3 py-1.5 text-xs font-mono text-zinc-300 resize-none"
              />
            </label>

            {/* Upload custom image OR free Pexels/Pixabay stock */}
            <div className="border-t border-[#27272A] pt-3 flex flex-col gap-2.5">
              <div className="flex items-center justify-between gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleImageUpload}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs border border-[#27272A] hover:bg-zinc-800 text-zinc-200"
                >
                  <Upload className="w-3.5 h-3.5" />
                  Tải ảnh nền máy bạn
                </button>
                {activeShot.customImageUrl && (
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateShot(activeShot.shot_id, {
                        customImageUrl: undefined,
                        mediaSourceProvider: 'Cinematic Slideshow Engine',
                        mediaLicense: 'CC0 / Procedural Local Generation',
                      })
                    }
                    className="text-xs text-zinc-400 hover:text-zinc-100"
                  >
                    Dùng lại cảnh AI
                  </button>
                )}
              </div>

              <div className="flex items-center gap-2">
                <select
                  value={stockProvider}
                  onChange={(e) => setStockProvider(e.target.value as 'pexels' | 'pixabay')}
                  className="bg-[#09090B] border border-[#27272A] rounded-lg px-2 py-1.5 text-xs text-zinc-200"
                >
                  <option value="pexels">Pexels</option>
                  <option value="pixabay">Pixabay</option>
                </select>
                <input
                  type="text"
                  value={stockQuery}
                  onChange={(e) => setStockQuery(e.target.value)}
                  placeholder="Tìm ảnh stock miễn phí (tiếng Anh)..."
                  className="flex-1 bg-[#09090B] border border-[#27272A] rounded-lg px-2.5 py-1.5 text-xs text-zinc-100"
                />
                <button
                  type="button"
                  onClick={handleSearchStock}
                  disabled={isSearchingStock}
                  className="p-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-100"
                >
                  {isSearchingStock ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
                </button>
              </div>
              {stockError && <p className="text-xs text-amber-300">{stockError}</p>}
              {stockResults.length > 0 && (
                <div className="grid grid-cols-3 gap-2">
                  {stockResults.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() =>
                        onUpdateShot(activeShot.shot_id, {
                          customImageUrl: item.previewUrl,
                          mediaSourceProvider: `${item.provider} (${item.author})`,
                          mediaLicense: item.license,
                        })
                      }
                      className="rounded-lg overflow-hidden border border-[#27272A] hover:border-[#F2B705]"
                    >
                      <img
                        src={item.previewUrl}
                        alt={item.author}
                        referrerPolicy="no-referrer"
                        className="w-full h-14 object-cover"
                      />
                    </button>
                  ))}
                </div>
              )}
              <p className="text-[11px] text-zinc-500">
                <ImageIcon className="w-3 h-3 inline mr-1" />
                Nguồn hiện tại: {activeShot.mediaSourceProvider} · {activeShot.mediaLicense}
              </p>
            </div>
          </aside>
        )}
      </div>
    </div>
  );
};
