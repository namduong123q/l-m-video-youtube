import React, { useRef } from 'react';
import { Pause, Play, Plus, RotateCcw, Trash2, Upload } from 'lucide-react';
import type { AspectRatio, BatchJobItem, LanguageMode, ProductionMode } from '../types/studio';

interface BatchQueueViewProps {
  jobs: BatchJobItem[];
  isQueueRunning: boolean;
  onAddJobs: (jobs: BatchJobItem[]) => void;
  onStartQueue: () => void;
  onPauseQueue: () => void;
  onRetryJob: (id: string) => void;
  onDeleteJob: (id: string) => void;
  onOpenProducedProject: (projectId: string) => void;
}

const SAMPLE_CSV = `title,idea,mode,aspectRatio,language
"3 Thói Quen Buổi Sáng Tăng Tập Trung","Giải thích khoa học về ánh sáng mặt trời, uống nước và viết 3 mục tiêu trong ngày",shorts,9:16,vi
"Câu Chuyện Ngọn Hải Đăng Đêm Bão","Truyện ngắn cảm động về người gác hải đăng giữ ánh sáng cho đoàn thuyền",film,16:9,vi
"Mẹo Tiết Kiệm Pin Laptop Windows","5 cài đặt thực tế giúp kéo dài thời lượng pin máy tính làm việc",slideshow,16:9,vi`;

function parseCsvLine(line: string): string[] {
  const result: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      inQuotes = !inQuotes;
    } else if (ch === ',' && !inQuotes) {
      result.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  result.push(cur.trim());
  return result;
}

export const BatchQueueView: React.FC<BatchQueueViewProps> = ({
  jobs,
  isQueueRunning,
  onAddJobs,
  onStartQueue,
  onPauseQueue,
  onRetryJob,
  onDeleteJob,
  onOpenProducedProject,
}) => {
  const fileRef = useRef<HTMLInputElement>(null);

  const importRawText = (raw: string, filename: string) => {
    const now = new Date().toISOString();
    if (filename.toLowerCase().endsWith('.json') || raw.trim().startsWith('[')) {
      const parsed = JSON.parse(raw) as Array<Record<string, unknown>>;
      const items: BatchJobItem[] = parsed.map((row, idx) => ({
        id: `batch-${Date.now()}-${idx}`,
        title: String(row.title || `Video hàng loạt ${idx + 1}`),
        idea: String(row.idea || row.script || ''),
        mode: (row.mode === 'shorts' || row.mode === 'slideshow' ? row.mode : 'film') as ProductionMode,
        aspectRatio: (row.aspectRatio === '9:16' || row.aspectRatio === '1:1' ? row.aspectRatio : '16:9') as AspectRatio,
        language: (row.language === 'en' || row.language === 'bilingual' ? row.language : 'vi') as LanguageMode,
        style: 'storytelling',
        status: 'pending',
        progress: 0,
        createdAt: now,
      }));
      onAddJobs(items.filter((i) => i.idea.trim().length > 0));
      return;
    }

    const lines = raw.split(/\r?\n/).filter((l) => l.trim().length > 0);
    if (lines.length < 2) return;
    const headers = parseCsvLine(lines[0]).map((h) => h.toLowerCase());
    const items: BatchJobItem[] = [];
    for (let i = 1; i < lines.length; i++) {
      const cols = parseCsvLine(lines[i]);
      const map: Record<string, string> = {};
      headers.forEach((h, idx) => {
        map[h] = cols[idx] || '';
      });
      const idea = map.idea || map.script || map.prompt || '';
      if (!idea) continue;
      items.push({
        id: `batch-${Date.now()}-${i}`,
        title: map.title || `Video #${i}`,
        idea,
        mode: (map.mode === 'shorts' || map.mode === 'slideshow' ? map.mode : 'film') as ProductionMode,
        aspectRatio: (map.aspectratio === '9:16' || map.aspectratio === '1:1' ? map.aspectratio : '16:9') as AspectRatio,
        language: (map.language === 'en' || map.language === 'bilingual' ? map.language : 'vi') as LanguageMode,
        style: 'storytelling',
        status: 'pending',
        progress: 0,
        createdAt: now,
      });
    }
    if (items.length > 0) onAddJobs(items);
  };

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    importRawText(text, file.name);
    e.target.value = '';
  };

  const statusText: Record<BatchJobItem['status'], string> = {
    pending: 'Đang chờ',
    running: 'Đang tạo kịch bản & phân cảnh',
    paused: 'Đã tạm dừng',
    completed: 'Hoàn tất',
    failed: 'Thất bại',
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-[#27272A] pb-5">
        <div>
          <p className="text-xs text-zinc-400">MVP 2 · Xử lý hàng loạt &amp; Asset Cache SQLite</p>
          <h1 className="text-2xl sm:text-3xl font-display font-bold text-zinc-100 mt-1">
            Hàng đợi sản xuất hàng loạt (CSV / JSON)
          </h1>
          <p className="text-sm text-zinc-400 mt-1">
            Nhập danh sách nhiều ý tưởng từ CSV hoặc JSON; hệ thống tự kiểm tra cache SQLite để tái sử dụng kết quả trùng lặp, hỗ trợ tạm dừng và thử lại từng mục.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <input
            ref={fileRef}
            type="file"
            accept=".csv,.json"
            onChange={handleFile}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => importRawText(SAMPLE_CSV, 'sample.csv')}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-medium border border-[#27272A] bg-[#111114] text-zinc-200 hover:border-zinc-500 transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            Nạp 3 mẫu CSV
          </button>

          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-medium border border-[#27272A] bg-[#111114] text-zinc-200 hover:border-zinc-500 transition-colors whitespace-nowrap shrink-0"
          >
            <Upload className="w-3.5 h-3.5 text-[#F2B705]" />
            Tải lên CSV / JSON
          </button>

          {isQueueRunning ? (
            <button
              type="button"
              onClick={onPauseQueue}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold bg-zinc-800 text-zinc-100 hover:bg-zinc-700 transition-colors whitespace-nowrap shrink-0"
            >
              <Pause className="w-3.5 h-3.5" />
              Tạm dừng hàng đợi
            </button>
          ) : (
            <button
              type="button"
              onClick={onStartQueue}
              disabled={!jobs.some((j) => j.status === 'pending' || j.status === 'paused')}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold bg-[#F2B705] text-[#08080A] hover:bg-[#eab308] disabled:opacity-45 transition-colors whitespace-nowrap shrink-0"
            >
              <Play className="w-3.5 h-3.5" />
              Chạy hàng đợi
            </button>
          )}
        </div>
      </div>

      {jobs.length === 0 ? (
        <div className="bg-[#111114] border border-[#27272A] rounded-xl p-10 text-center flex flex-col items-center gap-2">
          <p className="text-base font-medium text-zinc-200">Hàng đợi đang trống</p>
          <p className="text-sm text-zinc-400">
            Nhấn &ldquo;Nạp 3 mẫu CSV&rdquo; hoặc tải tệp CSV/JSON có các cột <code className="font-mono text-zinc-200">title, idea, mode, aspectRatio, language</code>.
          </p>
        </div>
      ) : (
        <div className="bg-[#111114] border border-[#27272A] rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-[#27272A] text-xs text-zinc-400">
                <tr>
                  <th className="py-3 px-4 font-medium">Tiêu đề &amp; Ý tưởng</th>
                  <th className="py-3 px-4 font-medium">Cấu hình</th>
                  <th className="py-3 px-4 font-medium">Trạng thái</th>
                  <th className="py-3 px-4 font-medium text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#27272A]">
                {jobs.map((job) => (
                  <tr key={job.id} className="hover:bg-zinc-900/50">
                    <td className="py-3.5 px-4 max-w-md">
                      <p className="font-medium text-zinc-100">{job.title}</p>
                      <p className="text-xs text-zinc-400 line-clamp-1 mt-0.5">{job.idea}</p>
                      {job.error && (
                        <p className="text-xs text-rose-400 mt-1">{job.error}</p>
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-xs text-zinc-400 font-mono tabular-nums whitespace-nowrap">
                      {job.mode} · {job.aspectRatio} · {job.language}
                      {job.cacheHit ? ' · Cache Hit' : ''}
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <div className="flex flex-col gap-1">
                        <span
                          className={`text-xs font-medium ${
                            job.status === 'completed'
                              ? 'text-emerald-400'
                              : job.status === 'failed'
                                ? 'text-rose-400'
                                : job.status === 'running'
                                  ? 'text-[#F2B705]'
                                  : 'text-zinc-300'
                          }`}
                        >
                          {statusText[job.status]} ({job.progress}%)
                        </span>
                        <div className="w-32 h-1.5 bg-zinc-800 rounded-full overflow-hidden">
                          <div
                            className="h-full bg-[#F2B705] transition-all"
                            style={{ width: `${job.progress}%` }}
                          />
                        </div>
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        {job.projectId && job.status === 'completed' && (
                          <button
                            type="button"
                            onClick={() => onOpenProducedProject(job.projectId!)}
                            className="px-2.5 py-1.5 rounded-lg text-xs font-medium bg-zinc-800 hover:bg-zinc-700 text-zinc-100"
                          >
                            Mở dự án
                          </button>
                        )}
                        {job.status === 'failed' && (
                          <button
                            type="button"
                            onClick={() => onRetryJob(job.id)}
                            title="Thử lại"
                            className="p-1.5 rounded-lg text-zinc-300 hover:bg-zinc-800"
                          >
                            <RotateCcw className="w-4 h-4" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onDeleteJob(job.id)}
                          title="Xóa khỏi hàng đợi"
                          className="p-1.5 rounded-lg text-zinc-400 hover:text-rose-400 hover:bg-zinc-800"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
