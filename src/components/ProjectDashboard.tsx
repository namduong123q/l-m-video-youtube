import React, { useMemo, useState } from 'react';
import { Copy, Download, FolderOpen, Plus, Search, Trash2 } from 'lucide-react';
import type { ProductionMode, StudioProject } from '../types/studio';

interface ProjectDashboardProps {
  projects: StudioProject[];
  activeProjectId: string;
  onSelectProject: (project: StudioProject) => void;
  onNewVideo: () => void;
  onDuplicateProject: (project: StudioProject) => void;
  onDeleteProject: (id: string) => void;
}

const MODE_LABELS: Record<ProductionMode, string> = {
  film: 'Film Mode',
  shorts: 'Shorts Mode',
  slideshow: 'Slideshow Mode',
};

export const ProjectDashboard: React.FC<ProjectDashboardProps> = ({
  projects,
  activeProjectId,
  onSelectProject,
  onNewVideo,
  onDuplicateProject,
  onDeleteProject,
}) => {
  const [query, setQuery] = useState('');
  const [filterMode, setFilterMode] = useState<'all' | ProductionMode>('all');

  const filtered = useMemo(() => {
    return projects.filter((p) => {
      if (filterMode !== 'all' && p.mode !== filterMode) return false;
      if (query.trim()) {
        const q = query.toLowerCase();
        return (
          p.title.toLowerCase().includes(q) ||
          p.genre.toLowerCase().includes(q) ||
          p.idea.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [projects, filterMode, query]);

  const totalShots = useMemo(
    () => projects.reduce((sum, p) => sum + p.shots.length, 0),
    [projects]
  );

  return (
    <div className="flex flex-col gap-8">
      {/* Hero Summary Row */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 border-b border-[#27272A] pb-6">
        <div className="max-w-2xl">
          <p className="text-xs text-zinc-400">
            Local-first YouTube Studio · SQLite · Chi phí ước tính 0 đ
          </p>
          <h1 className="text-3xl sm:text-4xl font-display font-bold tracking-tight text-zinc-100 mt-2">
            Quản lý dự án sản xuất video
          </h1>
          <p className="text-sm sm:text-base text-zinc-400 mt-2 leading-relaxed">
            Tạo kịch bản giữ chân khán giả, phân cảnh chi tiết, giọng đọc miễn phí, phụ đề SRT/ASS và đóng gói đầy đủ tài nguyên đăng tải YouTube.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <a
            href="/api/download/windows-backend"
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-xs font-medium border border-[#27272A] bg-[#111114] text-zinc-200 hover:border-zinc-500 transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="w-4 h-4 text-[#F2B705]" />
            Tải gói Windows Local (.zip)
          </a>
          <button
            type="button"
            onClick={onNewVideo}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-xs font-semibold bg-[#F2B705] text-[#08080A] hover:bg-[#eab308] transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            Tạo video mới
          </button>
        </div>
      </div>

      {/* 4-column Key Metrics Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-[#111114] border border-[#27272A] rounded-xl p-4">
          <span className="text-xs text-zinc-400">Tổng dự án đã lưu</span>
          <p className="text-2xl font-mono tabular-nums font-semibold text-zinc-100 mt-1">
            {projects.length}
          </p>
        </div>
        <div className="bg-[#111114] border border-[#27272A] rounded-xl p-4">
          <span className="text-xs text-zinc-400">Tổng số cảnh (shots)</span>
          <p className="text-2xl font-mono tabular-nums font-semibold text-zinc-100 mt-1">
            {totalShots}
          </p>
        </div>
        <div className="bg-[#111114] border border-[#27272A] rounded-xl p-4">
          <span className="text-xs text-zinc-400">Chính sách chi phí</span>
          <p className="text-2xl font-mono tabular-nums font-semibold text-emerald-400 mt-1">
            0 đ
          </p>
        </div>
        <div className="bg-[#111114] border border-[#27272A] rounded-xl p-4">
          <span className="text-xs text-zinc-400">Provider trả phí</span>
          <p className="text-2xl font-mono tabular-nums font-semibold text-zinc-100 mt-1">
            Đã khóa
          </p>
        </div>
      </div>

      {/* Filter & Search Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-1 p-1 bg-[#111114] border border-[#27272A] rounded-lg w-fit">
          {(
            [
              { id: 'all', label: 'Tất cả' },
              { id: 'film', label: 'Film Mode' },
              { id: 'shorts', label: 'Shorts Mode' },
              { id: 'slideshow', label: 'Slideshow' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilterMode(tab.id)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                filterMode === tab.id
                  ? 'bg-zinc-800 text-zinc-100'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Tìm theo tên hoặc chủ đề..."
            className="w-full bg-[#111114] border border-[#27272A] rounded-lg pl-9 pr-3 py-2 text-sm text-zinc-100 focus:outline-none focus:border-[#F2B705]"
          />
        </div>
      </div>

      {/* Project Grid */}
      {filtered.length === 0 ? (
        <div className="bg-[#111114] border border-[#27272A] rounded-xl p-10 text-center flex flex-col items-center gap-3">
          <p className="text-base font-medium text-zinc-200">
            Chưa có dự án nào khớp bộ lọc
          </p>
          <p className="text-sm text-zinc-400 max-w-md">
            Hãy bắt đầu bằng cách bấm nút tạo video mới từ ý tưởng, kịch bản hoặc video tham chiếu.
          </p>
          <button
            type="button"
            onClick={onNewVideo}
            className="mt-2 inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold bg-[#F2B705] text-[#08080A]"
          >
            <Plus className="w-4 h-4" />
            Tạo video đầu tiên
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {filtered.map((proj) => {
            const totalSec = proj.shots.reduce((s, sh) => s + sh.duration_sec, 0);
            const isCurrent = proj.id === activeProjectId;
            return (
              <div
                key={proj.id}
                className={`bg-[#111114] border rounded-xl p-5 flex flex-col justify-between gap-4 transition-colors ${
                  isCurrent ? 'border-[#F2B705]' : 'border-[#27272A] hover:border-zinc-600'
                }`}
              >
                <div className="flex flex-col gap-2">
                  <div className="flex items-center gap-2 text-xs text-zinc-400 font-mono tabular-nums">
                    <span>{MODE_LABELS[proj.mode]}</span>
                    <span aria-hidden="true">·</span>
                    <span>{proj.aspectRatio}</span>
                    <span aria-hidden="true">·</span>
                    <span>{proj.shots.length} shots</span>
                    <span aria-hidden="true">·</span>
                    <span>{totalSec}s</span>
                  </div>
                  <h3 className="text-lg font-display font-semibold text-zinc-100 line-clamp-2">
                    {proj.title}
                  </h3>
                  <p className="text-xs text-zinc-400 line-clamp-2 leading-relaxed">
                    {proj.tagline || proj.idea}
                  </p>
                </div>

                {/* Palette Strip */}
                <div className="flex h-1.5 rounded-sm overflow-hidden gap-0.5">
                  {proj.shots.slice(0, 6).map((sh) => (
                    <div
                      key={sh.shot_id}
                      className="flex-1"
                      style={{ backgroundColor: sh.accentColor }}
                    />
                  ))}
                </div>

                <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#27272A]">
                  <button
                    type="button"
                    onClick={() => onSelectProject(proj)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-zinc-800 hover:bg-zinc-700 text-zinc-100 transition-colors whitespace-nowrap shrink-0"
                  >
                    <FolderOpen className="w-3.5 h-3.5 text-[#F2B705]" />
                    Mở trong Studio
                  </button>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => onDuplicateProject(proj)}
                      title="Nhân bản dự án"
                      className="p-2 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 transition-colors"
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteProject(proj.id)}
                      disabled={projects.length <= 1}
                      title="Xóa dự án"
                      className="p-2 rounded-lg text-zinc-400 hover:text-rose-400 hover:bg-zinc-800 disabled:opacity-30 transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
