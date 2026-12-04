import React, { useState } from 'react';
import { AlertTriangle, CheckCircle2, Download, Lock, RefreshCw, ShieldCheck, Trash2, Unlock } from 'lucide-react';
import { PROVIDER_CATALOG } from '../providers/registry';
import { ApiKeysPanel } from './ApiKeysPanel';
import type { CostTier, ErrorLogEntry, ToolHealthStatus, UserProviderSettings } from '../types/studio';

interface SettingsAndLogsViewProps {
  settings: UserProviderSettings;
  toolsHealth: ToolHealthStatus[];
  isCheckingHealth: boolean;
  errorLogs: ErrorLogEntry[];
  onUpdateSettings: (patch: Partial<UserProviderSettings>) => void;
  onRefreshHealth: () => void;
  onClearLogs: () => void;
}

const COST_LABELS: Record<CostTier, { text: string; cls: string }> = {
  local: { text: 'LOCAL · 0 đ', cls: 'text-emerald-400 border-emerald-500/30 bg-emerald-950/30' },
  free: { text: 'FREE · 0 đ', cls: 'text-sky-300 border-sky-500/30 bg-sky-950/30' },
  'free-tier': { text: 'FREE-TIER · 0 đ', cls: 'text-amber-300 border-amber-500/30 bg-amber-950/30' },
  paid: { text: 'PAID · TRẢ PHÍ', cls: 'text-rose-300 border-rose-500/40 bg-rose-950/30' },
};

export const SettingsAndLogsView: React.FC<SettingsAndLogsViewProps> = ({
  settings,
  toolsHealth,
  isCheckingHealth,
  errorLogs,
  onUpdateSettings,
  onRefreshHealth,
  onClearLogs,
}) => {
  const [confirmPaidId, setConfirmPaidId] = useState<string | null>(null);

  const togglePaidUnlock = (providerId: string) => {
    const isUnlocked = settings.unlockedPaidProviders.includes(providerId);
    if (isUnlocked) {
      onUpdateSettings({
        unlockedPaidProviders: settings.unlockedPaidProviders.filter((id) => id !== providerId),
      });
    } else {
      setConfirmPaidId(providerId);
    }
  };

  const confirmUnlock = () => {
    if (!confirmPaidId) return;
    onUpdateSettings({
      unlockedPaidProviders: [...settings.unlockedPaidProviders, confirmPaidId],
    });
    setConfirmPaidId(null);
  };

  return (
    <div className="flex flex-col gap-8">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-[#27272A] pb-5">
        <div>
          <p className="text-xs text-zinc-400">
            Quản lý Provider · Kiểm tra công cụ Windows · Chi phí ước tính: 0 đ
          </p>
          <h1 className="text-2xl sm:text-3xl font-display font-bold text-zinc-100 mt-1">
            Cài đặt Provider, Tình trạng công cụ &amp; Nhật ký lỗi
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onRefreshHealth}
            disabled={isCheckingHealth}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-medium border border-[#27272A] bg-[#111114] text-zinc-200 hover:border-zinc-500 transition-colors whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isCheckingHealth ? 'animate-spin' : ''}`} />
            Kiểm tra lại công cụ
          </button>
          <a
            href="/api/download/windows-backend"
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold bg-[#F2B705] text-[#08080A] hover:bg-[#eab308] transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            Tải bộ cài Windows (.zip)
          </a>
        </div>
      </div>

      {/* Section 1: Runtime Tool Health Probe */}
      <section className="flex flex-col gap-4">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-display font-semibold text-zinc-100">
            01. Kiểm tra tình trạng công cụ trên máy chủ hiện tại
          </h2>
          <span className="text-xs font-mono tabular-nums text-emerald-400">
            Chi phí hiện tại: $0.00
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {toolsHealth.map((tool) => (
            <div
              key={tool.id}
              className="bg-[#111114] border border-[#27272A] rounded-xl p-4 flex flex-col justify-between gap-3"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-zinc-100">{tool.name}</h3>
                  <p className="text-xs text-zinc-400 mt-0.5">{tool.detail}</p>
                </div>
                <span
                  className={`text-[11px] font-mono px-2 py-0.5 rounded border whitespace-nowrap shrink-0 ${
                    COST_LABELS[tool.costTier].cls
                  }`}
                >
                  {COST_LABELS[tool.costTier].text}
                </span>
              </div>

              <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#27272A] text-xs">
                <span
                  className={`inline-flex items-center gap-1.5 font-medium ${
                    tool.available ? 'text-emerald-400' : 'text-amber-300'
                  }`}
                >
                  {tool.available ? (
                    <CheckCircle2 className="w-3.5 h-3.5" />
                  ) : (
                    <AlertTriangle className="w-3.5 h-3.5" />
                  )}
                  {tool.available ? 'Sẵn sàng' : 'Chưa cài / Dự phòng tự động'}
                </span>
              </div>
              {!tool.available && (
                <p className="text-xs text-zinc-400 leading-relaxed">{tool.installHint}</p>
              )}
            </div>
          ))}
        </div>
      </section>

      {/* Section 2: User Preferences & Free API Keys */}
      <section className="bg-[#111114] border border-[#27272A] rounded-xl p-5 flex flex-col gap-5">
        <h2 className="text-lg font-display font-semibold text-zinc-100">
          02. Thêm API &amp; Cấu hình ưu tiên
        </h2>

        <ApiKeysPanel />

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-medium text-zinc-400">TextProvider (Kịch bản &amp; SEO)</span>
            <select
              value={settings.preferredTextProvider}
              onChange={(e) =>
                onUpdateSettings({
                  preferredTextProvider: e.target.value as UserProviderSettings['preferredTextProvider'],
                })
              }
              className="bg-[#09090B] border border-[#27272A] rounded-lg px-3 py-2 text-sm text-zinc-100"
            >
              <option value="gemini_free_tier">Gemini API (Free-Tier)</option>
              <option value="ollama_local">Ollama Local (Windows Offline)</option>
            </select>
          </label>

          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-medium text-zinc-400">TTSProvider (Giọng đọc)</span>
            <select
              value={settings.preferredTtsProvider}
              onChange={(e) =>
                onUpdateSettings({
                  preferredTtsProvider: e.target.value as UserProviderSettings['preferredTtsProvider'],
                })
              }
              className="bg-[#09090B] border border-[#27272A] rounded-lg px-3 py-2 text-sm text-zinc-100"
            >
              <option value="piper_local">Piper TTS (Local Windows · Tự chuyển dự phòng)</option>
              <option value="gemini_tts_free_tier">Gemini TTS (Free-Tier)</option>
              <option value="browser_speech">Web Speech API (Trình duyệt)</option>
            </select>
          </label>

          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-medium text-zinc-400">Visual / VideoProvider</span>
            <select
              value={settings.preferredVisualProvider}
              onChange={(e) =>
                onUpdateSettings({
                  preferredVisualProvider: e.target.value as UserProviderSettings['preferredVisualProvider'],
                })
              }
              className="bg-[#09090B] border border-[#27272A] rounded-lg px-3 py-2 text-sm text-zinc-100"
            >
              <option value="google_flow_cloud">Google Flow / Veo (AI Plus Account)</option>
              <option value="cinematic_slideshow">Cinematic Slideshow (Không cần GPU)</option>
              <option value="comfyui_local">ComfyUI / Wan / LTX (Local GPU)</option>
              <option value="pexels_free">Pexels Stock (Free Key)</option>
              <option value="pixabay_free">Pixabay Stock (Free Key)</option>
            </select>
          </label>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 pt-2 border-t border-[#27272A]">
          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-medium text-zinc-400">Trạng thái đăng YouTube mặc định</span>
            <select
              value={settings.youtubeDefaultPrivacy}
              onChange={(e) =>
                onUpdateSettings({
                  youtubeDefaultPrivacy: e.target.value as 'private' | 'unlisted',
                })
              }
              className="bg-[#09090B] border border-[#27272A] rounded-lg px-3 py-2 text-sm text-zinc-100"
            >
              <option value="private">Private (Riêng tư để duyệt trước)</option>
              <option value="unlisted">Unlisted (Không công khai)</option>
            </select>
          </label>

          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-medium text-zinc-400">Thư mục xuất Windows Local</span>
            <input
              type="text"
              value={settings.localOutputDir}
              onChange={(e) => onUpdateSettings({ localOutputDir: e.target.value })}
              className="bg-[#09090B] border border-[#27272A] rounded-lg px-3 py-2 text-sm font-mono text-zinc-100"
            />
          </label>

          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-medium text-zinc-400">Google Drive rclone remote</span>
            <input
              type="text"
              value={settings.rcloneRemote}
              onChange={(e) => onUpdateSettings({ rcloneRemote: e.target.value })}
              className="bg-[#09090B] border border-[#27272A] rounded-lg px-3 py-2 text-sm font-mono text-zinc-100"
            />
          </label>

          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-medium text-zinc-400">Model Ollama Local</span>
            <input
              type="text"
              value={settings.ollamaModel}
              onChange={(e) => onUpdateSettings({ ollamaModel: e.target.value })}
              className="bg-[#09090B] border border-[#27272A] rounded-lg px-3 py-2 text-sm font-mono text-zinc-100"
            />
          </label>
        </div>
      </section>

      {/* Section 3: All 8 Provider Abstractions & Paid Lock */}
      <section className="flex flex-col gap-4">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-display font-semibold text-zinc-100">
            03. Kiến trúc Provider Abstraction &amp; Nhãn chi phí
          </h2>
          <span className="inline-flex items-center gap-1.5 text-xs text-zinc-400">
            <ShieldCheck className="w-4 h-4 text-emerald-400" />
            Provider trả phí mặc định luôn bị khóa
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {PROVIDER_CATALOG.map((prov) => {
            const isPaid = prov.costTier === 'paid';
            const isUnlocked = settings.unlockedPaidProviders.includes(prov.id);
            return (
              <div
                key={prov.id}
                className="bg-[#111114] border border-[#27272A] rounded-xl p-4 flex flex-col justify-between gap-3"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2 text-xs text-zinc-400 font-mono">
                      <span>{prov.category.toUpperCase()}Provider</span>
                      {prov.fallbackTo && <span>· Dự phòng: {prov.fallbackTo}</span>}
                    </div>
                    <h3 className="text-sm font-semibold text-zinc-100 mt-1">{prov.name}</h3>
                  </div>
                  <span
                    className={`text-[11px] font-mono px-2 py-0.5 rounded border whitespace-nowrap shrink-0 ${
                      COST_LABELS[prov.costTier].cls
                    }`}
                  >
                    {COST_LABELS[prov.costTier].text}
                  </span>
                </div>

                <p className="text-xs text-zinc-300 leading-relaxed">{prov.description}</p>
                <p className="text-xs text-zinc-500 leading-relaxed">
                  Giới hạn thực tế: {prov.limitations}
                </p>

                {isPaid && (
                  <div className="pt-2 border-t border-[#27272A] flex items-center justify-between">
                    <span className="text-xs text-rose-300">
                      {isUnlocked ? 'Đã mở khóa thủ công' : 'Đang khóa để giữ chi phí 0 đ'}
                    </span>
                    <button
                      type="button"
                      onClick={() => togglePaidUnlock(prov.id)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-rose-500/40 text-rose-200 hover:bg-rose-950/40"
                    >
                      {isUnlocked ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
                      {isUnlocked ? 'Khóa lại' : 'Mở khóa (Có phí)'}
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Section 4: Error Log & Remediation Guide */}
      <section className="bg-[#111114] border border-[#27272A] rounded-xl p-5 flex flex-col gap-4">
        <div className="flex items-center justify-between gap-4">
          <h2 className="text-lg font-display font-semibold text-zinc-100">
            04. Nhật ký lỗi &amp; Hướng dẫn khắc phục
          </h2>
          {errorLogs.length > 0 && (
            <button
              type="button"
              onClick={onClearLogs}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Xóa nhật ký
            </button>
          )}
        </div>

        {errorLogs.length === 0 ? (
          <p className="text-sm text-zinc-400">
            Chưa ghi nhận lỗi nào trong quá trình sản xuất. Nếu một công cụ gặp sự cố, hướng dẫn khắc phục chi tiết sẽ xuất hiện tại đây.
          </p>
        ) : (
          <div className="flex flex-col divide-y divide-[#27272A]">
            {errorLogs.map((log) => (
              <div key={log.id} className="py-3 flex flex-col gap-1">
                <div className="flex items-center gap-2 text-xs text-zinc-400 font-mono tabular-nums">
                  <span>{new Date(log.timestamp).toLocaleString('vi-VN')}</span>
                  <span aria-hidden="true">·</span>
                  <span className={log.severity === 'error' ? 'text-rose-400' : 'text-amber-300'}>
                    {log.stage}
                  </span>
                </div>
                <p className="text-sm text-zinc-100">{log.message}</p>
                <p className="text-xs text-emerald-300">Cách khắc phục: {log.remediation}</p>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Paid Unlock Explicit Confirmation Dialog */}
      {confirmPaidId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4">
          <div className="w-full max-w-md bg-[#111114] border border-rose-500/40 rounded-2xl p-6 flex flex-col gap-4">
            <h3 className="text-lg font-semibold text-zinc-100">
              Xác nhận mở khóa Provider trả phí?
            </h3>
            <p className="text-sm text-zinc-300 leading-relaxed">
              Provider này thuộc nhóm <strong className="text-rose-300">PAID</strong> và có thể phát sinh chi phí API bên ngoài. Mặc định AI Video Studio khóa toàn bộ dịch vụ trả phí để bảo vệ chi phí 0 đ. Bạn có chắc muốn mở khóa không?
            </p>
            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setConfirmPaidId(null)}
                className="px-4 py-2 rounded-lg text-xs font-medium text-zinc-300 hover:bg-zinc-800"
              >
                Giữ khóa (0 đ)
              </button>
              <button
                type="button"
                onClick={confirmUnlock}
                className="px-4 py-2 rounded-lg text-xs font-semibold bg-rose-600 text-white hover:bg-rose-500"
              >
                Tôi hiểu và xác nhận mở khóa
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
