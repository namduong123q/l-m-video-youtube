import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DEFAULT_PROVIDER_SETTINGS } from './providers/registry';
import { AmbientSynth, decodeBase64Wav } from './lib/audioEngine';
import { buildLicenseRows, runAutomatedQA } from './lib/packageExporter';
import { SAMPLE_STUDIO_PROJECT } from './lib/sampleStudioProject';
import { getCanvasDimensions, renderStudioFrame } from './lib/studioRenderer';
import { KeyRound, X } from 'lucide-react';
import { ApiKeysPanel } from './components/ApiKeysPanel';
import { BatchQueueView } from './components/BatchQueueView';
import { OfflineIndicator, PWAInstallButton } from './components/PWAInstallBanner';
import { ProjectDashboard } from './components/ProjectDashboard';
import { SettingsAndLogsView } from './components/SettingsAndLogsView';
import { StoryboardWorkspace } from './components/StoryboardWorkspace';
import { VideoWizardView } from './components/VideoWizardView';
import type {
  BatchJobItem,
  ErrorLogEntry,
  ShotItem,
  StudioProject,
  ToolHealthStatus,
  UserProviderSettings,
} from './types/studio';

type NavTab = 'dashboard' | 'wizard' | 'storyboard' | 'batch' | 'settings';

export default function App() {
  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
  const [projects, setProjects] = useState<StudioProject[]>([SAMPLE_STUDIO_PROJECT]);
  const [activeProjectId, setActiveProjectId] = useState<string>(SAMPLE_STUDIO_PROJECT.id);

  const [batchJobs, setBatchJobs] = useState<BatchJobItem[]>([]);
  const [isQueueRunning, setIsQueueRunning] = useState(false);
  const queuePausedRef = useRef(false);

  const [settings, setSettings] = useState<UserProviderSettings>(() => {
    try {
      const saved = window.localStorage.getItem('ai-video-studio:settings');
      if (saved) {
        return { ...DEFAULT_PROVIDER_SETTINGS, ...(JSON.parse(saved) as Partial<UserProviderSettings>) };
      }
    } catch {
      // localStorage unavailable; fall back to defaults
    }
    return DEFAULT_PROVIDER_SETTINGS;
  });
  const [showApiPanel, setShowApiPanel] = useState(false);

  useEffect(() => {
    try {
      window.localStorage.setItem('ai-video-studio:settings', JSON.stringify(settings));
    } catch {
      // ignore storage failures
    }
  }, [settings]);
  const [toolsHealth, setToolsHealth] = useState<ToolHealthStatus[]>([]);
  const [isCheckingHealth, setIsCheckingHealth] = useState(false);
  const [errorLogs, setErrorLogs] = useState<ErrorLogEntry[]>([]);

  const [selectedShotIdx, setSelectedShotIdx] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [showSafeZone, setShowSafeZone] = useState(false);

  const [generatingTtsShotId, setGeneratingTtsShotId] = useState<string | null>(null);
  const [isGeneratingAllTts, setIsGeneratingAllTts] = useState(false);
  const [isExportingVideo, setIsExportingVideo] = useState(false);
  const [exportProgress, setExportProgress] = useState(0);
  const [renderedVideoBlob, setRenderedVideoBlob] = useState<Blob | null>(null);
  const [globalNotice, setGlobalNotice] = useState<string | null>(null);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const imageCacheRef = useRef<Map<string, HTMLImageElement>>(new Map());
  const audioBufferCacheRef = useRef<Map<string, AudioBuffer>>(new Map());
  const audioCtxRef = useRef<AudioContext | null>(null);
  const synthRef = useRef<AmbientSynth | null>(null);
  const activeVoiceSourceRef = useRef<AudioBufferSourceNode | null>(null);
  const lastTriggeredShotRef = useRef<number>(-1);
  const rafRef = useRef<number | null>(null);
  const playStartWallRef = useRef<number>(0);
  const playStartOffsetRef = useRef<number>(0);

  const project = useMemo(
    () => projects.find((p) => p.id === activeProjectId) ?? projects[0],
    [projects, activeProjectId]
  );
  const projectRef = useRef<StudioProject>(project);
  projectRef.current = project;

  const totalDuration = useMemo(
    () => project.shots.reduce((s, sh) => s + Math.max(1, sh.duration_sec), 0),
    [project.shots]
  );

  const logError = useCallback(
    async (stage: string, message: string, remediation: string, severity: 'warning' | 'error' = 'error') => {
      const entry: ErrorLogEntry = {
        id: `err-${Date.now()}`,
        timestamp: new Date().toISOString(),
        stage,
        message,
        remediation,
        severity,
      };
      setErrorLogs((prev) => [entry, ...prev]);
      try {
        await fetch('/api/error-logs', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(entry),
        });
      } catch {
        // ignore offline log write failure
      }
    },
    []
  );

  const refreshToolsHealth = useCallback(async () => {
    setIsCheckingHealth(true);
    try {
      const res = await fetch('/api/health/tools');
      if (res.ok) {
        const data = (await res.json()) as { tools?: ToolHealthStatus[] };
        if (data.tools) setToolsHealth(data.tools);
      }
    } catch {
      // ignore if offline
    } finally {
      setIsCheckingHealth(false);
    }
  }, []);

  // Load SQLite state on boot
  useEffect(() => {
    const loadInitial = async () => {
      try {
        const [pRes, bRes, lRes] = await Promise.all([
          fetch('/api/projects'),
          fetch('/api/batch-jobs'),
          fetch('/api/error-logs'),
        ]);
        if (pRes.ok) {
          const pData = (await pRes.json()) as { projects?: StudioProject[] };
          if (pData.projects && pData.projects.length > 0) {
            setProjects(pData.projects);
            setActiveProjectId(pData.projects[0].id);
          } else {
            await fetch('/api/projects', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(SAMPLE_STUDIO_PROJECT),
            });
          }
        }
        if (bRes.ok) {
          const bData = (await bRes.json()) as { jobs?: BatchJobItem[] };
          if (bData.jobs) setBatchJobs(bData.jobs);
        }
        if (lRes.ok) {
          const lData = (await lRes.json()) as { logs?: ErrorLogEntry[] };
          if (lData.logs) setErrorLogs(lData.logs);
        }
      } catch {
        // Offline fallback keeps sample project
      }
    };
    void loadInitial();
    void refreshToolsHealth();
  }, [refreshToolsHealth]);

  const persistProject = useCallback((nextProject: StudioProject) => {
    setProjects((prev) => {
      const exists = prev.some((p) => p.id === nextProject.id);
      return exists
        ? prev.map((p) => (p.id === nextProject.id ? nextProject : p))
        : [nextProject, ...prev];
    });
    void fetch('/api/projects', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(nextProject),
    }).catch(() => {});
  }, []);

  const updateActiveProject = useCallback(
    (patch: Partial<StudioProject>) => {
      const updated: StudioProject = {
        ...projectRef.current,
        ...patch,
        updatedAt: new Date().toISOString(),
      };
      persistProject(updated);
    },
    [persistProject]
  );

  const updateShot = useCallback(
    (shotId: string, patch: Partial<ShotItem>) => {
      const nextShots = projectRef.current.shots.map((sh) =>
        sh.shot_id === shotId ? { ...sh, ...patch } : sh
      );
      updateActiveProject({ shots: nextShots });
    },
    [updateActiveProject]
  );

  // Preload custom / stock images
  useEffect(() => {
    project.shots.forEach((sh) => {
      if (sh.customImageUrl && !imageCacheRef.current.has(sh.customImageUrl)) {
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.src = sh.customImageUrl;
        img.onload = () => {
          const ctx = canvasRef.current?.getContext('2d');
          if (ctx && !isPlaying) {
            renderStudioFrame(ctx, projectRef.current, currentTime, imageCacheRef.current, showSafeZone);
          }
        };
        imageCacheRef.current.set(sh.customImageUrl, img);
      }
    });
  }, [project.shots, isPlaying, currentTime, showSafeZone]);

  const ensureAudioContext = useCallback(() => {
    if (!audioCtxRef.current) audioCtxRef.current = new AudioContext();
    if (audioCtxRef.current.state === 'suspended') void audioCtxRef.current.resume();
    return audioCtxRef.current;
  }, []);

  const stopPlaybackAudio = useCallback(() => {
    if (activeVoiceSourceRef.current) {
      try {
        activeVoiceSourceRef.current.stop();
        activeVoiceSourceRef.current.disconnect();
      } catch {
        // ignore
      }
      activeVoiceSourceRef.current = null;
    }
    if (synthRef.current) {
      synthRef.current.stop();
      synthRef.current = null;
    }
    lastTriggeredShotRef.current = -1;
  }, []);

  const triggerShotVoice = useCallback(
    async (shot: ShotItem, offsetSec = 0) => {
      if (!shot.audioBase64) return;
      const ctx = ensureAudioContext();
      let buf = audioBufferCacheRef.current.get(shot.audioBase64);
      if (!buf) {
        buf = await decodeBase64Wav(ctx, shot.audioBase64);
        audioBufferCacheRef.current.set(shot.audioBase64, buf);
      }
      if (activeVoiceSourceRef.current) {
        try {
          activeVoiceSourceRef.current.stop();
        } catch {
          // ignore
        }
      }
      if (offsetSec >= buf.duration) return;
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.connect(ctx.destination);
      src.start(0, Math.max(0, offsetSec));
      activeVoiceSourceRef.current = src;
    },
    [ensureAudioContext]
  );

  // Render static frame when paused
  useEffect(() => {
    if (isPlaying || isExportingVideo || activeTab !== 'storyboard') return;
    const ctx = canvasRef.current?.getContext('2d');
    if (ctx) {
      renderStudioFrame(ctx, project, currentTime, imageCacheRef.current, showSafeZone);
    }
  }, [project, currentTime, isPlaying, isExportingVideo, activeTab, showSafeZone]);

  // Playback loop
  useEffect(() => {
    if (!isPlaying || isExportingVideo) {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      stopPlaybackAudio();
      return;
    }

    const ctx = ensureAudioContext();
    if (projectRef.current.musicEnabled) {
      synthRef.current = new AmbientSynth(ctx, ctx.destination);
      synthRef.current.start(projectRef.current.shots[selectedShotIdx]?.music_cue ?? 'calm', 0.13);
    }

    playStartWallRef.current = performance.now();
    playStartOffsetRef.current = currentTime >= totalDuration - 0.05 ? 0 : currentTime;
    lastTriggeredShotRef.current = -1;

    const tick = (now: number) => {
      const nextTime = playStartOffsetRef.current + (now - playStartWallRef.current) / 1000;
      if (nextTime >= totalDuration) {
        setCurrentTime(totalDuration);
        setIsPlaying(false);
        stopPlaybackAudio();
        return;
      }
      setCurrentTime(nextTime);

      const canvasCtx = canvasRef.current?.getContext('2d');
      if (canvasCtx) {
        renderStudioFrame(canvasCtx, projectRef.current, nextTime, imageCacheRef.current, showSafeZone);
      }

      let acc = 0;
      let idx = 0;
      let localOffset = 0;
      for (let i = 0; i < projectRef.current.shots.length; i++) {
        const d = Math.max(1, projectRef.current.shots[i].duration_sec);
        if (nextTime < acc + d || i === projectRef.current.shots.length - 1) {
          idx = i;
          localOffset = nextTime - acc;
          break;
        }
        acc += d;
      }

      if (idx !== lastTriggeredShotRef.current) {
        lastTriggeredShotRef.current = idx;
        setSelectedShotIdx(idx);
        const sh = projectRef.current.shots[idx];
        if (sh) {
          synthRef.current?.setMood(sh.music_cue);
          void triggerShotVoice(sh, localOffset);
        }
      }

      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      stopPlaybackAudio();
    };
  }, [
    isPlaying,
    isExportingVideo,
    totalDuration,
    showSafeZone,
    ensureAudioContext,
    stopPlaybackAudio,
    triggerShotVoice,
  ]);

  const generateTtsForShot = async (shot: ShotItem) => {
    const res = await fetch('/api/tts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        text: shot.narration,
        voiceName: projectRef.current.voiceName,
        style:
          projectRef.current.language === 'en'
            ? 'Clear engaging YouTube narrator'
            : 'Giọng kể chuyện YouTube truyền cảm, rõ ràng bằng tiếng Việt',
      }),
    });
    const data = (await res.json()) as { audioBase64?: string; error?: string };
    if (!res.ok || !data.audioBase64) {
      throw new Error(data.error || 'Không thể tạo giọng đọc AI.');
    }
    const ctx = ensureAudioContext();
    const buf = await decodeBase64Wav(ctx, data.audioBase64);
    audioBufferCacheRef.current.set(data.audioBase64, buf);
    updateShot(shot.shot_id, {
      audioBase64: data.audioBase64,
      audioDurationSec: buf.duration,
      duration_sec: Math.max(shot.duration_sec, Math.ceil(buf.duration + 0.8)),
    });
  };

  const handleGenerateSingleTts = async (shot: ShotItem) => {
    setGlobalNotice(null);
    setGeneratingTtsShotId(shot.shot_id);
    try {
      await generateTtsForShot(shot);
      setGlobalNotice(`Đã tạo giọng đọc WAV cho ${shot.shot_id}.`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Lỗi tạo giọng đọc.';
      setGlobalNotice(msg);
      void logError('Tạo giọng đọc TTS', msg, 'Kiểm tra GEMINI_API_KEY hoặc dùng Piper TTS local trên Windows.');
    } finally {
      setGeneratingTtsShotId(null);
    }
  };

  const handleGenerateAllTts = async () => {
    setGlobalNotice(null);
    setIsGeneratingAllTts(true);
    try {
      for (const sh of projectRef.current.shots) {
        if (!sh.narration.trim()) continue;
        setGeneratingTtsShotId(sh.shot_id);
        await generateTtsForShot(sh);
      }
      setGlobalNotice('Đã hoàn tất lồng tiếng cho toàn bộ các shot.');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Lỗi lồng tiếng hàng loạt.';
      setGlobalNotice(msg);
      void logError('Lồng tiếng toàn bộ', msg, 'Kiểm tra hạn mức Gemini Free-Tier hoặc cấu hình Piper TTS.');
    } finally {
      setGeneratingTtsShotId(null);
      setIsGeneratingAllTts(false);
    }
  };

  const handleExportWebmVideo = async (): Promise<Blob | null> => {
    if (isExportingVideo) return null;
    if (typeof MediaRecorder === 'undefined') {
      setGlobalNotice('Trình duyệt chưa hỗ trợ MediaRecorder để ghi video.');
      return null;
    }

    // Use active visible canvas or offscreen canvas matching aspect ratio
    const dims = getCanvasDimensions(project.aspectRatio);
    const canvas = canvasRef.current ?? document.createElement('canvas');
    canvas.width = dims.width;
    canvas.height = dims.height;

    setIsPlaying(false);
    stopPlaybackAudio();
    setIsExportingVideo(true);
    setExportProgress(0);
    setGlobalNotice(null);

    try {
      const audioCtx = ensureAudioContext();
      const destNode = audioCtx.createMediaStreamDestination();
      const decodedMap = new Map<string, AudioBuffer>();
      for (const sh of project.shots) {
        if (sh.audioBase64) {
          let buf = audioBufferCacheRef.current.get(sh.audioBase64);
          if (!buf) {
            buf = await decodeBase64Wav(audioCtx, sh.audioBase64);
            audioBufferCacheRef.current.set(sh.audioBase64, buf);
          }
          decodedMap.set(sh.shot_id, buf);
        }
      }

      const stream = new MediaStream([
        ...canvas.captureStream(30).getVideoTracks(),
        ...destNode.stream.getAudioTracks(),
      ]);
      const mimeType =
        ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'].find((m) =>
          MediaRecorder.isTypeSupported(m)
        ) ?? 'video/webm';

      const recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 3_500_000 });
      const chunks: BlobPart[] = [];
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunks.push(e.data);
      };
      const done = new Promise<Blob>((resolve) => {
        recorder.onstop = () => resolve(new Blob(chunks, { type: mimeType }));
      });

      const synth = project.musicEnabled ? new AmbientSynth(audioCtx, destNode) : null;
      synth?.start(project.shots[0]?.music_cue ?? 'calm', 0.13);

      const sources: AudioBufferSourceNode[] = [];
      const baseT = audioCtx.currentTime + 0.08;
      let acc = 0;
      for (const sh of project.shots) {
        const buf = decodedMap.get(sh.shot_id);
        if (buf) {
          const src = audioCtx.createBufferSource();
          src.buffer = buf;
          src.connect(destNode);
          src.connect(audioCtx.destination);
          src.start(baseT + acc);
          sources.push(src);
        }
        acc += Math.max(1, sh.duration_sec);
      }

      recorder.start(250);
      const startWall = performance.now();
      let lastIdx = -1;
      const ctx2d = canvas.getContext('2d')!;

      await new Promise<void>((resolve) => {
        const step = (now: number) => {
          const t = (now - startWall) / 1000;
          if (t >= totalDuration) {
            renderStudioFrame(ctx2d, project, totalDuration, imageCacheRef.current, false);
            setExportProgress(100);
            resolve();
            return;
          }
          renderStudioFrame(ctx2d, project, t, imageCacheRef.current, false);
          setCurrentTime(t);
          setExportProgress(Math.min(99, Math.round((t / totalDuration) * 100)));

          let sAcc = 0;
          for (let i = 0; i < project.shots.length; i++) {
            const d = Math.max(1, project.shots[i].duration_sec);
            if (t < sAcc + d) {
              if (i !== lastIdx) {
                lastIdx = i;
                synth?.setMood(project.shots[i].music_cue);
              }
              break;
            }
            sAcc += d;
          }
          requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
      });

      synth?.stop();
      sources.forEach((s) => {
        try {
          s.stop();
        } catch {
          // ignore
        }
      });
      recorder.stop();
      const videoBlob = await done;
      setRenderedVideoBlob(videoBlob);

      const url = URL.createObjectURL(videoBlob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${project.id}.webm`;
      a.click();
      URL.revokeObjectURL(url);
      setGlobalNotice('Đã xuất file video (.webm) hoàn chỉnh về máy tính.');
      return videoBlob;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Lỗi khi xuất video.';
      setGlobalNotice(msg);
      void logError('Xuất Video WebM', msg, 'Đảm bảo tab trình duyệt không bị thu nhỏ khi đang render.');
      return null;
    } finally {
      setIsExportingVideo(false);
    }
  };

  // Batch Queue Execution with SQLite Cache Check
  const saveBatchJob = (job: BatchJobItem) => {
    setBatchJobs((prev) => prev.map((j) => (j.id === job.id ? job : j)));
    void fetch('/api/batch-jobs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(job),
    }).catch(() => {});
  };

  const runBatchQueue = async () => {
    if (isQueueRunning) return;
    queuePausedRef.current = false;
    setIsQueueRunning(true);

    const pendingList = batchJobs.filter((j) => j.status === 'pending' || j.status === 'paused');
    for (const job of pendingList) {
      if (queuePausedRef.current) {
        saveBatchJob({ ...job, status: 'paused' });
        break;
      }

      saveBatchJob({ ...job, status: 'running', progress: 20, error: undefined });
      try {
        const cacheKey = `${job.idea.trim().toLowerCase()}::${job.mode}::${job.aspectRatio}::${job.language}`;
        const cacheRes = await fetch('/api/cache/check', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ cacheKey }),
        });
        const cacheData = (await cacheRes.json()) as {
          hit: boolean;
          payload?: Partial<StudioProject>;
        };

        let pipeline: Partial<StudioProject>;
        let cacheHit = false;
        if (cacheData.hit && cacheData.payload) {
          pipeline = cacheData.payload;
          cacheHit = true;
        } else {
          const genRes = await fetch('/api/generate-pipeline', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              idea: job.idea,
              mode: job.mode,
              style: job.style,
              language: job.language,
              aspectRatio: job.aspectRatio,
              shotCount: job.mode === 'shorts' ? 4 : 5,
            }),
          });
          const genData = (await genRes.json()) as {
            pipeline?: Partial<StudioProject>;
            error?: string;
          };
          if (!genRes.ok || !genData.pipeline) {
            throw new Error(genData.error || 'Lỗi chạy batch pipeline.');
          }
          pipeline = genData.pipeline;
          await fetch('/api/cache/store', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ cacheKey, assetType: 'pipeline', payload: pipeline }),
          });
        }

        const newId = `proj-batch-${Date.now()}`;
        const now = new Date().toISOString();
        const created: StudioProject = {
          ...SAMPLE_STUDIO_PROJECT,
          id: newId,
          title: pipeline.title || job.title,
          tagline: pipeline.tagline || '',
          idea: job.idea,
          genre: pipeline.genre || 'Kể chuyện',
          language: job.language,
          aspectRatio: job.aspectRatio,
          mode: job.mode,
          style: job.style,
          audienceAnalysis: pipeline.audienceAnalysis || SAMPLE_STUDIO_PROJECT.audienceAnalysis,
          characters: pipeline.characters || [],
          shots: pipeline.shots || [],
          thumbnails: pipeline.thumbnails || SAMPLE_STUDIO_PROJECT.thumbnails,
          selectedThumbnailId: pipeline.thumbnails?.[0]?.id || 'thumb-1',
          youtube: pipeline.youtube || SAMPLE_STUDIO_PROJECT.youtube,
          createdAt: now,
          updatedAt: now,
        };
        created.qaResults = runAutomatedQA(created);
        created.licenseLog = buildLicenseRows(created);
        persistProject(created);

        saveBatchJob({
          ...job,
          status: 'completed',
          progress: 100,
          projectId: newId,
          cacheHit,
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Lỗi xử lý batch job.';
        saveBatchJob({ ...job, status: 'failed', progress: 0, error: msg });
        void logError('Batch Queue', msg, 'Kiểm tra GEMINI_API_KEY hoặc bấm Thử lại sau vài giây.');
      }
    }
    setIsQueueRunning(false);
  };

  return (
    <div className="min-h-screen bg-[#08080A] text-[#F4F4F5] flex flex-col">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="border-b border-[#27272A] bg-[#0B0B0E] px-4 sm:px-6 py-3.5 flex items-center justify-between gap-8">
        {/* Zone 1: Brand Wordmark only */}
        <button
          type="button"
          onClick={() => setActiveTab('dashboard')}
          className="text-lg font-display font-bold tracking-tight text-zinc-100 whitespace-nowrap shrink-0"
        >
          AI Video Studio
        </button>

        {/* Zone 2: 5 single-line navigation links */}
        <nav className="hidden md:flex items-center gap-6 text-sm font-medium">
          {(
            [
              { id: 'dashboard', label: 'Dự án' },
              { id: 'wizard', label: 'Tạo video' },
              { id: 'storyboard', label: 'Storyboard' },
              { id: 'batch', label: 'Hàng đợi' },
              { id: 'settings', label: 'Cài đặt' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`transition-colors whitespace-nowrap shrink-0 ${
                activeTab === item.id
                  ? 'text-[#F2B705]'
                  : 'text-zinc-400 hover:text-zinc-100'
              }`}
            >
              {item.label}
            </button>
          ))}
        </nav>

        {/* Zone 3: Thêm API + 1 Primary CTA */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setShowApiPanel(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold border border-[#F2B705]/60 text-[#F2B705] hover:bg-[#F2B705]/10 transition-colors whitespace-nowrap shrink-0"
          >
            <KeyRound className="w-3.5 h-3.5" />
            Thêm API
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('wizard')}
            className="px-4 py-2 rounded-lg text-xs font-semibold bg-[#F2B705] text-[#08080A] hover:bg-[#eab308] transition-colors whitespace-nowrap shrink-0"
          >
            Tạo video mới
          </button>
        </div>
      </header>

      {/* Mobile Navigation Strip */}
      <div className="flex md:hidden items-center gap-1 px-4 py-2 border-b border-[#27272A] overflow-x-auto bg-[#0B0B0E]">
        {(
          [
            { id: 'dashboard', label: 'Dự án' },
            { id: 'wizard', label: 'Tạo video' },
            { id: 'storyboard', label: 'Storyboard' },
            { id: 'batch', label: 'Hàng đợi' },
            { id: 'settings', label: 'Cài đặt' },
          ] as const
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setActiveTab(item.id)}
            className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap shrink-0 ${
              activeTab === item.id ? 'bg-zinc-800 text-[#F2B705]' : 'text-zinc-400'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      <main className="max-w-[1440px] w-full mx-auto px-4 sm:px-6 py-6 flex-1 flex flex-col gap-5">
        {globalNotice && (
          <div className="rounded-xl border border-zinc-700 bg-zinc-900 px-4 py-3 text-sm text-zinc-100 flex items-center justify-between gap-4">
            <span>{globalNotice}</span>
            <button
              type="button"
              onClick={() => setGlobalNotice(null)}
              className="text-xs text-zinc-400 hover:text-zinc-100"
            >
              Đóng
            </button>
          </div>
        )}

        {activeTab === 'dashboard' && (
          <ProjectDashboard
            projects={projects}
            activeProjectId={project.id}
            onSelectProject={(proj) => {
              setActiveProjectId(proj.id);
              setSelectedShotIdx(0);
              setCurrentTime(0);
              setRenderedVideoBlob(null);
              setActiveTab('storyboard');
            }}
            onNewVideo={() => setActiveTab('wizard')}
            onDuplicateProject={(proj) => {
              const dup: StudioProject = {
                ...proj,
                id: `proj-${Date.now()}`,
                title: `${proj.title} (Bản sao)`,
                createdAt: new Date().toISOString(),
                updatedAt: new Date().toISOString(),
              };
              persistProject(dup);
              setActiveProjectId(dup.id);
            }}
            onDeleteProject={(id) => {
              if (projects.length <= 1) return;
              const next = projects.filter((p) => p.id !== id);
              setProjects(next);
              if (activeProjectId === id && next[0]) setActiveProjectId(next[0].id);
              void fetch(`/api/projects/${encodeURIComponent(id)}`, { method: 'DELETE' }).catch(
                () => {}
              );
            }}
          />
        )}

        {activeTab === 'wizard' && (
          <VideoWizardView
            project={project}
            settings={settings}
            renderedVideoBlob={renderedVideoBlob}
            isExportingVideo={isExportingVideo}
            exportVideoProgress={exportProgress}
            onUpdateProject={updateActiveProject}
            onReplaceProject={(next) => {
              persistProject(next);
              setActiveProjectId(next.id);
              setSelectedShotIdx(0);
              setCurrentTime(0);
              setRenderedVideoBlob(null);
            }}
            onGoToStoryboard={() => setActiveTab('storyboard')}
            onExportWebmVideo={handleExportWebmVideo}
            onLogError={logError}
          />
        )}

        {activeTab === 'storyboard' && (
          <StoryboardWorkspace
            project={project}
            settings={settings}
            canvasRef={canvasRef}
            currentTime={currentTime}
            isPlaying={isPlaying}
            isExporting={isExportingVideo}
            exportProgress={exportProgress}
            showSafeZone={showSafeZone}
            selectedShotIdx={selectedShotIdx}
            generatingTtsShotId={generatingTtsShotId}
            isGeneratingAllTts={isGeneratingAllTts}
            onTogglePlay={() => {
              if (!isPlaying && currentTime >= totalDuration - 0.05) setCurrentTime(0);
              setIsPlaying((p) => !p);
            }}
            onRestart={() => {
              setIsPlaying(false);
              setCurrentTime(0);
            }}
            onScrub={(t) => {
              setIsPlaying(false);
              setCurrentTime(t);
            }}
            onToggleSafeZone={() => setShowSafeZone((s) => !s)}
            onSelectShot={(idx) => {
              setIsPlaying(false);
              setSelectedShotIdx(idx);
              let start = 0;
              for (let i = 0; i < idx; i++) start += Math.max(1, project.shots[i].duration_sec);
              setCurrentTime(start + 0.5);
            }}
            onUpdateProject={updateActiveProject}
            onUpdateShot={updateShot}
            onAddShot={() => {
              const newShot: ShotItem = {
                ...project.shots[project.shots.length - 1],
                shot_id: `SH${project.shots.length + 1}`,
                title: `Shot mới ${project.shots.length + 1}`,
                narration: 'Lời dẫn mới cho cảnh quay tiếp theo.',
                subtitle_line: 'Lời dẫn mới cho cảnh quay tiếp theo.',
                audioBase64: undefined,
                audioDurationSec: undefined,
              };
              updateActiveProject({ shots: [...project.shots, newShot] });
              setSelectedShotIdx(project.shots.length);
            }}
            onDeleteShot={(shotId) => {
              if (project.shots.length <= 1) return;
              const nextShots = project.shots.filter((s) => s.shot_id !== shotId);
              updateActiveProject({ shots: nextShots });
              setSelectedShotIdx(Math.max(0, selectedShotIdx - 1));
            }}
            onMoveShot={(idx, dir) => {
              const target = idx + dir;
              if (target < 0 || target >= project.shots.length) return;
              const next = [...project.shots];
              const [item] = next.splice(idx, 1);
              next.splice(target, 0, item);
              updateActiveProject({ shots: next });
              setSelectedShotIdx(target);
            }}
            onGenerateSingleTts={handleGenerateSingleTts}
            onGenerateAllTts={handleGenerateAllTts}
            onPreviewShotAudio={(sh) => {
              setIsPlaying(false);
              void triggerShotVoice(sh, 0);
            }}
            onExportVideo={() => void handleExportWebmVideo()}
            onGoToExportStep={() => setActiveTab('wizard')}
          />
        )}

        {activeTab === 'batch' && (
          <BatchQueueView
            jobs={batchJobs}
            isQueueRunning={isQueueRunning}
            onAddJobs={(newJobs) => {
              setBatchJobs((prev) => [...newJobs, ...prev]);
              newJobs.forEach((j) => {
                void fetch('/api/batch-jobs', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify(j),
                }).catch(() => {});
              });
            }}
            onStartQueue={() => void runBatchQueue()}
            onPauseQueue={() => {
              queuePausedRef.current = true;
            }}
            onRetryJob={(id) => {
              setBatchJobs((prev) =>
                prev.map((j) => (j.id === id ? { ...j, status: 'pending', error: undefined } : j))
              );
            }}
            onDeleteJob={(id) => {
              setBatchJobs((prev) => prev.filter((j) => j.id !== id));
              void fetch(`/api/batch-jobs/${encodeURIComponent(id)}`, { method: 'DELETE' }).catch(
                () => {}
              );
            }}
            onOpenProducedProject={(projId) => {
              setActiveProjectId(projId);
              setActiveTab('storyboard');
            }}
          />
        )}

        {activeTab === 'settings' && (
          <SettingsAndLogsView
            settings={settings}
            toolsHealth={toolsHealth}
            isCheckingHealth={isCheckingHealth}
            errorLogs={errorLogs}
            onUpdateSettings={(patch) => setSettings((s) => ({ ...s, ...patch }))}
            onRefreshHealth={() => void refreshToolsHealth()}
            onClearLogs={() => {
              setErrorLogs([]);
              void fetch('/api/error-logs', { method: 'DELETE' }).catch(() => {});
            }}
          />
        )}
      </main>

      <footer className="border-t border-[#27272A] px-6 py-4 text-xs text-zinc-500 flex flex-wrap items-center justify-between gap-4">
        <span>AI Video Studio · Local-First trên Windows &amp; PWA · Chi phí ước tính 0 đ</span>
        <div className="flex items-center gap-3">
          <PWAInstallButton />
        </div>
      </footer>

      <OfflineIndicator />

      {showApiPanel && (
        <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/80 p-4 overflow-y-auto">
          <div className="w-full max-w-2xl bg-[#111114] border border-[#27272A] rounded-2xl p-6 flex flex-col gap-4 my-8">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 className="text-lg font-display font-semibold text-zinc-100">Thêm API</h2>
                <p className="text-xs text-zinc-400 mt-1">
                  Dán khóa API rồi bấm Lưu khóa — dùng được ngay, không cần sửa file .env hay khởi động lại.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setShowApiPanel(false);
                  void refreshToolsHealth();
                }}
                className="p-2 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 shrink-0"
                aria-label="Đóng"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <ApiKeysPanel compact />
          </div>
        </div>
      )}
    </div>
  );
}
