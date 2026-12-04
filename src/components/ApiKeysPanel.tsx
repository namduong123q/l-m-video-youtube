import React, { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, KeyRound, Loader2, PlugZap, Trash2, XCircle } from 'lucide-react';

type ApiProvider = 'gemini' | 'pexels' | 'pixabay';

interface ProviderStatus {
  configured: boolean;
  source: 'ui' | 'env' | 'none';
  masked: string;
  envConfigured: boolean;
}

interface ProviderMeta {
  id: ApiProvider;
  name: string;
  purpose: string;
  getKeyUrl: string;
  getKeyLabel: string;
  placeholder: string;
}

const PROVIDERS: ProviderMeta[] = [
  {
    id: 'gemini',
    name: 'Gemini API (Google AI Studio)',
    purpose: 'Viết kịch bản, phân cảnh, phân tích video tham chiếu, SEO YouTube và giọng đọc Gemini TTS.',
    getKeyUrl: 'https://aistudio.google.com/apikey',
    getKeyLabel: 'Lấy khóa miễn phí tại Google AI Studio',
    placeholder: 'Dán khóa Gemini (bắt đầu bằng AIza...)',
  },
  {
    id: 'pexels',
    name: 'Pexels Stock API',
    purpose: 'Tìm ảnh stock miễn phí cho phân cảnh.',
    getKeyUrl: 'https://www.pexels.com/api/',
    getKeyLabel: 'Lấy khóa miễn phí tại Pexels',
    placeholder: 'Dán khóa Pexels',
  },
  {
    id: 'pixabay',
    name: 'Pixabay Stock API',
    purpose: 'Tìm ảnh stock miễn phí cho phân cảnh.',
    getKeyUrl: 'https://pixabay.com/api/docs/',
    getKeyLabel: 'Lấy khóa miễn phí tại Pixabay',
    placeholder: 'Dán khóa Pixabay',
  },
];

interface RowState {
  draft: string;
  busy: 'save' | 'test' | 'clear' | null;
  message: string;
  ok: boolean | null;
}

const EMPTY_ROW: RowState = { draft: '', busy: null, message: '', ok: null };

export const ApiKeysPanel: React.FC<{ compact?: boolean }> = ({ compact = false }) => {
  const [statuses, setStatuses] = useState<Record<ApiProvider, ProviderStatus> | null>(null);
  const [rows, setRows] = useState<Record<ApiProvider, RowState>>({
    gemini: { ...EMPTY_ROW },
    pexels: { ...EMPTY_ROW },
    pixabay: { ...EMPTY_ROW },
  });
  const [loadError, setLoadError] = useState('');

  const refresh = useCallback(async () => {
    try {
      const r = await fetch('/api/settings/api-keys');
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const data = (await r.json()) as { providers: Record<ApiProvider, ProviderStatus> };
      setStatuses(data.providers);
      setLoadError('');
    } catch {
      setLoadError('Không đọc được trạng thái khóa API từ máy chủ. Kiểm tra server đang chạy rồi thử lại.');
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const patchRow = (id: ApiProvider, patch: Partial<RowState>) =>
    setRows((prev) => ({ ...prev, [id]: { ...prev[id], ...patch } }));

  const saveKey = async (id: ApiProvider) => {
    const draft = rows[id].draft.trim();
    if (!draft) {
      patchRow(id, { ok: false, message: 'Hãy dán khóa API vào ô trước khi bấm Lưu.' });
      return;
    }
    patchRow(id, { busy: 'save', message: '', ok: null });
    try {
      const r = await fetch('/api/settings/api-keys', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ provider: id, apiKey: draft }),
      });
      const data = (await r.json()) as { ok?: boolean; message?: string; error?: string };
      if (!r.ok || !data.ok) throw new Error(data.error || 'Lưu khóa thất bại.');
      patchRow(id, { busy: null, draft: '', ok: true, message: data.message || 'Đã lưu khóa API.' });
      await refresh();
    } catch (err) {
      patchRow(id, {
        busy: null,
        ok: false,
        message: err instanceof Error ? err.message : 'Lưu khóa thất bại.',
      });
    }
  };

  const testKey = async (id: ApiProvider) => {
    patchRow(id, { busy: 'test', message: '', ok: null });
    try {
      const r = await fetch('/api/settings/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ provider: id, apiKey: rows[id].draft.trim() }),
      });
      const data = (await r.json()) as { ok?: boolean; message?: string; error?: string };
      patchRow(id, {
        busy: null,
        ok: Boolean(data.ok),
        message: data.message || data.error || 'Không nhận được kết quả kiểm tra.',
      });
    } catch (err) {
      patchRow(id, {
        busy: null,
        ok: false,
        message: err instanceof Error ? err.message : 'Kiểm tra kết nối thất bại.',
      });
    }
  };

  const clearKey = async (id: ApiProvider) => {
    patchRow(id, { busy: 'clear', message: '', ok: null });
    try {
      const r = await fetch('/api/settings/api-keys', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ provider: id, apiKey: '' }),
      });
      const data = (await r.json()) as { ok?: boolean; message?: string; error?: string };
      if (!r.ok || !data.ok) throw new Error(data.error || 'Xóa khóa thất bại.');
      patchRow(id, { busy: null, draft: '', ok: true, message: data.message || 'Đã xóa khóa.' });
      await refresh();
    } catch (err) {
      patchRow(id, {
        busy: null,
        ok: false,
        message: err instanceof Error ? err.message : 'Xóa khóa thất bại.',
      });
    }
  };

  return (
    <div className="flex flex-col gap-4">
      {!compact && (
        <div>
          <h3 className="text-base font-display font-semibold text-zinc-100 flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-[#F2B705]" />
            Thêm API — dán khóa là dùng được ngay
          </h3>
          <p className="text-xs text-zinc-400 mt-1 leading-relaxed">
            Dán khóa API vào ô của từng nhà cung cấp rồi bấm <strong className="text-zinc-200">Lưu khóa</strong>.
            Khóa được lưu trên máy chủ của ứng dụng (SQLite local), có hiệu lực ngay không cần khởi động lại,
            và không bao giờ bị đưa lên GitHub. Bấm <strong className="text-zinc-200">Kiểm tra kết nối</strong> để
            chắc chắn khóa dùng được.
          </p>
        </div>
      )}

      {loadError && (
        <p className="text-xs text-rose-300 border border-rose-500/40 bg-rose-950/30 rounded-lg px-3 py-2">
          {loadError}
        </p>
      )}

      {PROVIDERS.map((prov) => {
        const status = statuses?.[prov.id];
        const row = rows[prov.id];
        return (
          <div
            key={prov.id}
            className="bg-[#09090B] border border-[#27272A] rounded-xl p-4 flex flex-col gap-3"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h4 className="text-sm font-semibold text-zinc-100">{prov.name}</h4>
                <p className="text-xs text-zinc-400 mt-0.5 leading-relaxed">{prov.purpose}</p>
              </div>
              <span
                className={`text-[11px] font-mono px-2 py-0.5 rounded border whitespace-nowrap shrink-0 ${
                  status?.configured
                    ? 'text-emerald-400 border-emerald-500/30 bg-emerald-950/30'
                    : 'text-amber-300 border-amber-500/30 bg-amber-950/30'
                }`}
              >
                {status?.configured
                  ? `Đã cấu hình ${status.masked}${status.source === 'env' ? ' (.env)' : ''}`
                  : 'Chưa có khóa'}
              </span>
            </div>

            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="password"
                autoComplete="off"
                value={row.draft}
                onChange={(e) => patchRow(prov.id, { draft: e.target.value })}
                placeholder={status?.configured ? 'Dán khóa mới để thay khóa cũ' : prov.placeholder}
                className="flex-1 bg-[#111114] border border-[#27272A] rounded-lg px-3 py-2 text-sm font-mono text-zinc-100"
              />
              <div className="flex gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => void saveKey(prov.id)}
                  disabled={row.busy !== null}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-[#F2B705] text-[#08080A] hover:bg-[#eab308] disabled:opacity-60"
                >
                  {row.busy === 'save' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <KeyRound className="w-3.5 h-3.5" />}
                  Lưu khóa
                </button>
                <button
                  type="button"
                  onClick={() => void testKey(prov.id)}
                  disabled={row.busy !== null}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium border border-[#27272A] bg-[#111114] text-zinc-200 hover:border-zinc-500 disabled:opacity-60"
                >
                  {row.busy === 'test' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <PlugZap className="w-3.5 h-3.5" />}
                  Kiểm tra kết nối
                </button>
                {status?.source === 'ui' && (
                  <button
                    type="button"
                    onClick={() => void clearKey(prov.id)}
                    disabled={row.busy !== null}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium border border-rose-500/40 text-rose-200 hover:bg-rose-950/40 disabled:opacity-60"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Xóa
                  </button>
                )}
              </div>
            </div>

            <div className="flex items-center justify-between gap-3">
              <a
                href={prov.getKeyUrl}
                target="_blank"
                rel="noreferrer"
                className="text-xs text-sky-300 hover:text-sky-200 underline underline-offset-2"
              >
                {prov.getKeyLabel}
              </a>
              {row.message && (
                <span
                  className={`inline-flex items-center gap-1.5 text-xs ${
                    row.ok ? 'text-emerald-400' : 'text-rose-300'
                  }`}
                >
                  {row.ok ? <CheckCircle2 className="w-3.5 h-3.5" /> : <XCircle className="w-3.5 h-3.5" />}
                  {row.message}
                </span>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
};
