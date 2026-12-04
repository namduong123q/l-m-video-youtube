import 'dotenv/config';
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import { createRequire } from 'node:module';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import express from 'express';
import JSZip from 'jszip';
import { extractText } from 'unpdf';
import { GoogleGenAI, Type } from '@google/genai';

const execFileAsync = promisify(execFile);
const require = createRequire(import.meta.url);
void require;

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT) || 3000;

// Initialize SQLite database with parameterized prepared statements
const DATA_DIR = path.resolve(__dirname, 'data');
fs.mkdirSync(DATA_DIR, { recursive: true });
const DB_PATH = path.join(DATA_DIR, 'studio.db');
const db = new DatabaseSync(DB_PATH);

db.exec(`
  CREATE TABLE IF NOT EXISTS projects (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    mode TEXT NOT NULL,
    aspect_ratio TEXT NOT NULL,
    language TEXT NOT NULL,
    payload_json TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS batch_jobs (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    status TEXT NOT NULL,
    payload_json TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS asset_cache (
    cache_key TEXT PRIMARY KEY,
    asset_type TEXT NOT NULL,
    payload_json TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS error_logs (
    id TEXT PRIMARY KEY,
    timestamp TEXT NOT NULL,
    stage TEXT NOT NULL,
    message TEXT NOT NULL,
    remediation TEXT NOT NULL,
    severity TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS app_settings (
    setting_key TEXT PRIMARY KEY,
    setting_value TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
`);

type ApiKeyProvider = 'gemini' | 'pexels' | 'pixabay';
const API_KEY_PROVIDERS: ApiKeyProvider[] = ['gemini', 'pexels', 'pixabay'];

function cleanApiKey(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().replace(/^["']|["']$/g, '').trim();
}

function getStoredApiKey(provider: ApiKeyProvider): string {
  try {
    const row = db
      .prepare('SELECT setting_value FROM app_settings WHERE setting_key = ?')
      .get(`api_key:${provider}`) as { setting_value: string } | undefined;
    return cleanApiKey(row?.setting_value || '');
  } catch {
    return '';
  }
}

function setStoredApiKey(provider: ApiKeyProvider, apiKey: string): void {
  const now = new Date().toISOString();
  if (!apiKey) {
    db.prepare('DELETE FROM app_settings WHERE setting_key = ?').run(`api_key:${provider}`);
    return;
  }
  db.prepare(
    `INSERT INTO app_settings (setting_key, setting_value, updated_at)
     VALUES (?, ?, ?)
     ON CONFLICT(setting_key) DO UPDATE SET setting_value = excluded.setting_value, updated_at = excluded.updated_at`
  ).run(`api_key:${provider}`, apiKey, now);
}

function getGeminiApiKey(): string {
  const stored = getStoredApiKey('gemini');
  if (stored) return stored;
  const envKey = cleanApiKey(process.env.GEMINI_API_KEY || '');
  if (!envKey || envKey === 'MY_GEMINI_API_KEY') return '';
  return envKey;
}

function maskApiKey(apiKey: string): string {
  if (!apiKey) return '';
  if (apiKey.length <= 8) return '••••';
  return `••••${apiKey.slice(-4)}`;
}

function apiKeyStatus(provider: ApiKeyProvider) {
  const stored = getStoredApiKey(provider);
  const envKey =
    provider === 'gemini' ? cleanApiKey(process.env.GEMINI_API_KEY || '') : '';
  const effective = provider === 'gemini' ? getGeminiApiKey() : stored;
  return {
    configured: Boolean(effective),
    source: stored ? 'ui' : effective ? 'env' : 'none',
    masked: maskApiKey(effective),
    envConfigured: Boolean(envKey && envKey !== 'MY_GEMINI_API_KEY'),
  };
}

function getAiClients() {
  const apiKey = getGeminiApiKey();
  if (!apiKey) {
    return null;
  }
  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
  const ttsAi = new GoogleGenAI({
    apiKey,
    apiVersion: 'v1beta',
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
  return { ai, ttsAi };
}

function isSafePublicHttpUrl(raw: string): URL | null {
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '0.0.0.0' ||
      host === '::1' ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      host.startsWith('169.254.') ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host)
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

async function probeCommand(cmd: string, args: string[]): Promise<{ ok: boolean; version: string }> {
  try {
    const { stdout, stderr } = await execFileAsync(cmd, args, { timeout: 2500 });
    const line = (stdout || stderr || '').split(/\r?\n/)[0]?.trim() || 'Sẵn sàng';
    return { ok: true, version: line.slice(0, 90) };
  } catch {
    return { ok: false, version: '' };
  }
}

async function probeLocalHttp(url: string): Promise<boolean> {
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 1200);
    const res = await fetch(url, { signal: ctrl.signal });
    clearTimeout(timer);
    return res.ok;
  } catch {
    return false;
  }
}

const VALID_VOICES = new Set(['Kore', 'Puck', 'Charon', 'Fenrir', 'Zephyr']);
const ENVIRONMENTS = [
  'city_night',
  'mountain_dawn',
  'deep_space',
  'ocean_storm',
  'forest_mist',
  'desert_dusk',
  'cyber_rain',
  'lantern_town',
];
const SUBJECTS = [
  'traveler',
  'astronaut',
  'boat',
  'couple',
  'castle',
  'lighthouse',
  'robot',
  'birds',
  'none',
];
const PARTICLES = ['rain', 'snow', 'stars', 'embers', 'fireflies', 'dust', 'none'];
const CAMERA_ANGLES = [
  'wide',
  'medium',
  'closeup',
  'extreme_closeup',
  'over_shoulder',
  'low_angle',
  'high_angle',
  'aerial',
];
const CAMERA_MOTIONS = [
  'static',
  'zoom_in',
  'zoom_out',
  'pan_left',
  'pan_right',
  'tilt_up',
  'dolly_in',
  'parallax_drift',
];
const LIGHTING_MOODS = ['golden', 'neon', 'moonlight', 'overcast', 'sunset', 'studio_soft'];
const MUSIC_CUES = ['calm', 'dramatic', 'mysterious', 'uplifting', 'melancholic'];
const TRANSITIONS = ['cut', 'dissolve', 'match_cut', 'j_cut', 'l_cut', 'wipe'];

function sanitizeHex(val: unknown, fallback: string): string {
  if (typeof val === 'string' && /^#[0-9a-fA-F]{6}$/.test(val.trim())) {
    return val.trim();
  }
  return fallback;
}

function addZipDirRecursive(zipFolder: JSZip, fsDir: string, rootBaseDir: string) {
  const entries = fs.readdirSync(fsDir, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.name === '__pycache__' || entry.name === '.venv' || entry.name === 'output') {
      continue;
    }
    const fullPath = path.resolve(fsDir, entry.name);
    if (!fullPath.startsWith(rootBaseDir + path.sep)) continue;
    if (entry.isDirectory()) {
      const sub = zipFolder.folder(entry.name);
      if (sub) addZipDirRecursive(sub, fullPath, rootBaseDir);
    } else if (entry.isFile()) {
      zipFolder.file(entry.name, fs.readFileSync(fullPath));
    }
  }
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '15mb' }));

  // 1. Health Check for all Local / Free-Tier Tools
  app.get('/api/health/tools', async (_req, res) => {
    const [ffmpeg, python, piper, whisper, rclone, ollama, comfyui] = await Promise.all([
      probeCommand('ffmpeg', ['-version']),
      probeCommand('python3', ['--version']),
      probeCommand('piper', ['--help']),
      probeCommand('python3', ['-c', 'import faster_whisper; print("faster-whisper ready")']),
      probeCommand('rclone', ['version']),
      probeLocalHttp('http://127.0.0.1:11434/api/tags'),
      probeLocalHttp('http://127.0.0.1:8188/system_stats'),
    ]);

    const hasGemini = Boolean(getGeminiApiKey());

    return res.json({
      runtime: process.platform,
      tools: [
        {
          id: 'sqlite_db',
          name: 'SQLite Database',
          category: 'storage',
          costTier: 'local',
          available: true,
          detail: 'Đang lưu dự án & cache tại data/studio.db',
          installHint: 'Tích hợp sẵn trong ứng dụng.',
        },
        {
          id: 'gemini_free_tier',
          name: 'Gemini API (Free-Tier)',
          category: 'text',
          costTier: 'free-tier',
          available: hasGemini,
          detail: hasGemini
            ? 'Đã kết nối khóa Gemini API'
            : 'Chưa cấu hình khóa Gemini API',
          installHint:
            'Bấm nút "Thêm API" ở góc trên giao diện, dán khóa Gemini miễn phí lấy tại aistudio.google.com/apikey rồi bấm Lưu.',
        },
        {
          id: 'ollama_local',
          name: 'Ollama Local LLM',
          category: 'text',
          costTier: 'local',
          available: ollama,
          detail: ollama ? 'Đang chạy tại 127.0.0.1:11434' : 'Không phát hiện Ollama trên cổng 11434',
          installHint: 'Cài Ollama cho Windows và chạy: ollama pull qwen2.5:7b',
        },
        {
          id: 'ffmpeg_cli',
          name: 'FFmpeg Video Engine',
          category: 'video',
          costTier: 'local',
          available: ffmpeg.ok,
          detail: ffmpeg.ok
            ? ffmpeg.version
            : 'Chưa cài FFmpeg trong môi trường này (trình duyệt dùng WebM exporter dự phòng)',
          installHint: 'Trên Windows chạy: winget install Gyan.FFmpeg hoặc chạy start.bat.',
        },
        {
          id: 'python_fastapi',
          name: 'Python FastAPI Runtime',
          category: 'video',
          costTier: 'local',
          available: python.ok,
          detail: python.ok ? python.version : 'Chưa phát hiện Python 3',
          installHint: 'Cài Python 3.11+ cho Windows từ python.org và chạy windows_backend/start.bat.',
        },
        {
          id: 'piper_local',
          name: 'Piper TTS (Offline)',
          category: 'tts',
          costTier: 'local',
          available: piper.ok,
          detail: piper.ok
            ? 'Piper TTS sẵn sàng'
            : 'Chưa cài Piper trên máy chủ xem trước (dùng Gemini TTS free-tier dự phòng)',
          installHint: 'Tải piper_windows_amd64.zip + voice vi_VN đặt vào windows_backend/models/piper.',
        },
        {
          id: 'faster_whisper_local',
          name: 'faster-whisper (Local)',
          category: 'subtitle',
          costTier: 'local',
          available: whisper.ok,
          detail: whisper.ok
            ? 'faster-whisper sẵn sàng'
            : 'Chưa cài faster-whisper trên máy chủ xem trước (dùng Timeline Aligner dự phòng)',
          installHint: 'Cài qua pip install faster-whisper trong môi trường Windows FastAPI.',
        },
        {
          id: 'comfyui_sd_local',
          name: 'ComfyUI / Wan / LTX (GPU)',
          category: 'image',
          costTier: 'local',
          available: comfyui,
          detail: comfyui
            ? 'Đang kết nối ComfyUI tại 127.0.0.1:8188'
            : 'Không phát hiện GPU/ComfyUI (tự động dùng Cinematic Slideshow Engine)',
          installHint: 'Khởi chạy ComfyUI trên Windows với cờ --listen 127.0.0.1 --port 8188.',
        },
        {
          id: 'rclone_drive',
          name: 'rclone Google Drive',
          category: 'storage',
          costTier: 'free',
          available: rclone.ok,
          detail: rclone.ok ? rclone.version : 'Chưa cài rclone trên máy chủ này',
          installHint: 'Trên Windows chạy: winget install Rclone.Rclone && rclone config.',
        },
      ],
    });
  });

  // 2. SQLite Projects CRUD
  app.get('/api/projects', (_req, res) => {
    try {
      const rows = db
        .prepare('SELECT payload_json FROM projects ORDER BY updated_at DESC LIMIT 100')
        .all() as Array<{ payload_json: string }>;
      const projects = rows.map((r) => JSON.parse(r.payload_json));
      return res.json({ projects });
    } catch (err) {
      return res.status(500).json({
        error: err instanceof Error ? err.message : 'Lỗi đọc danh sách dự án SQLite.',
      });
    }
  });

  app.post('/api/projects', (req, res) => {
    try {
      const p = req.body;
      if (!p || typeof p.id !== 'string' || typeof p.title !== 'string') {
        return res.status(400).json({ error: 'Dữ liệu dự án không hợp lệ.' });
      }
      const now = new Date().toISOString();
      const projectToSave = { ...p, updatedAt: now };
      db.prepare(
        `INSERT INTO projects (id, title, mode, aspect_ratio, language, payload_json, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           title = excluded.title,
           mode = excluded.mode,
           aspect_ratio = excluded.aspect_ratio,
           language = excluded.language,
           payload_json = excluded.payload_json,
           updated_at = excluded.updated_at`
      ).run(
        p.id,
        p.title,
        String(p.mode || 'film'),
        String(p.aspectRatio || '16:9'),
        String(p.language || 'vi'),
        JSON.stringify(projectToSave),
        now
      );
      return res.json({ ok: true, project: projectToSave });
    } catch (err) {
      return res.status(500).json({
        error: err instanceof Error ? err.message : 'Lỗi lưu dự án vào SQLite.',
      });
    }
  });

  app.delete('/api/projects/:id', (req, res) => {
    try {
      const id = String(req.params.id || '');
      db.prepare('DELETE FROM projects WHERE id = ?').run(id);
      return res.json({ ok: true });
    } catch (err) {
      return res.status(500).json({
        error: err instanceof Error ? err.message : 'Lỗi xóa dự án.',
      });
    }
  });

  // 3. SQLite Batch Jobs Queue CRUD
  app.get('/api/batch-jobs', (_req, res) => {
    try {
      const rows = db
        .prepare('SELECT payload_json FROM batch_jobs ORDER BY created_at DESC LIMIT 200')
        .all() as Array<{ payload_json: string }>;
      return res.json({ jobs: rows.map((r) => JSON.parse(r.payload_json)) });
    } catch (err) {
      return res.status(500).json({
        error: err instanceof Error ? err.message : 'Lỗi đọc hàng đợi batch.',
      });
    }
  });

  app.post('/api/batch-jobs', (req, res) => {
    try {
      const job = req.body;
      if (!job || typeof job.id !== 'string' || typeof job.title !== 'string') {
        return res.status(400).json({ error: 'Dữ liệu job hàng loạt không hợp lệ.' });
      }
      const createdAt = job.createdAt || new Date().toISOString();
      db.prepare(
        `INSERT INTO batch_jobs (id, title, status, payload_json, created_at)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           title = excluded.title,
           status = excluded.status,
           payload_json = excluded.payload_json`
      ).run(job.id, job.title, String(job.status || 'pending'), JSON.stringify(job), createdAt);
      return res.json({ ok: true, job });
    } catch (err) {
      return res.status(500).json({
        error: err instanceof Error ? err.message : 'Lỗi lưu job batch.',
      });
    }
  });

  app.delete('/api/batch-jobs/:id', (req, res) => {
    try {
      db.prepare('DELETE FROM batch_jobs WHERE id = ?').run(String(req.params.id || ''));
      return res.json({ ok: true });
    } catch (err) {
      return res.status(500).json({
        error: err instanceof Error ? err.message : 'Lỗi xóa job batch.',
      });
    }
  });

  // 4. SQLite Error Logs
  app.get('/api/error-logs', (_req, res) => {
    try {
      const rows = db
        .prepare(
          'SELECT id, timestamp, stage, message, remediation, severity FROM error_logs ORDER BY timestamp DESC LIMIT 100'
        )
        .all();
      return res.json({ logs: rows });
    } catch (err) {
      return res.status(500).json({ error: 'Không thể đọc nhật ký lỗi.' });
    }
  });

  app.post('/api/error-logs', (req, res) => {
    try {
      const { id, timestamp, stage, message, remediation, severity } = req.body || {};
      if (!id || !message) return res.status(400).json({ error: 'Thiếu nội dung nhật ký.' });
      db.prepare(
        `INSERT OR REPLACE INTO error_logs (id, timestamp, stage, message, remediation, severity)
         VALUES (?, ?, ?, ?, ?, ?)`
      ).run(
        String(id),
        String(timestamp || new Date().toISOString()),
        String(stage || 'Hệ thống'),
        String(message),
        String(remediation || 'Kiểm tra lại kết nối và cấu hình provider.'),
        severity === 'warning' ? 'warning' : 'error'
      );
      return res.json({ ok: true });
    } catch (err) {
      return res.status(500).json({ error: 'Không thể ghi nhật ký lỗi.' });
    }
  });

  app.delete('/api/error-logs', (_req, res) => {
    db.prepare('DELETE FROM error_logs').run();
    return res.json({ ok: true });
  });

  // 5. Asset Cache Check/Store (for Batch Production & Deduplication)
  app.post('/api/cache/check', (req, res) => {
    try {
      const key = typeof req.body?.cacheKey === 'string' ? req.body.cacheKey : '';
      if (!key) return res.json({ hit: false });
      const row = db
        .prepare('SELECT payload_json FROM asset_cache WHERE cache_key = ?')
        .get(key) as { payload_json: string } | undefined;
      if (!row) return res.json({ hit: false });
      return res.json({ hit: true, payload: JSON.parse(row.payload_json) });
    } catch {
      return res.json({ hit: false });
    }
  });

  app.post('/api/cache/store', (req, res) => {
    try {
      const { cacheKey, assetType, payload } = req.body || {};
      if (typeof cacheKey !== 'string' || !cacheKey) {
        return res.status(400).json({ error: 'Thiếu cacheKey.' });
      }
      db.prepare(
        `INSERT OR REPLACE INTO asset_cache (cache_key, asset_type, payload_json, created_at)
         VALUES (?, ?, ?, ?)`
      ).run(cacheKey, String(assetType || 'pipeline'), JSON.stringify(payload), new Date().toISOString());
      return res.json({ ok: true });
    } catch {
      return res.status(500).json({ error: 'Không thể lưu cache.' });
    }
  });

  // 6. Document Parser (TXT / DOCX / PDF / CSV / JSON)
  app.post('/api/parse-document', async (req, res) => {
    try {
      const filename = typeof req.body?.filename === 'string' ? req.body.filename : 'upload.txt';
      const base64Data = typeof req.body?.base64Data === 'string' ? req.body.base64Data : '';
      if (!base64Data) {
        return res.status(400).json({ error: 'Tệp tải lên bị trống.' });
      }
      const buffer = Buffer.from(base64Data, 'base64');
      if (buffer.byteLength > 8 * 1024 * 1024) {
        return res.status(400).json({ error: 'Tệp vượt quá giới hạn 8MB.' });
      }
      const ext = path.extname(filename).toLowerCase();

      if (ext === '.docx') {
        const zip = await JSZip.loadAsync(buffer);
        const docXml = await zip.file('word/document.xml')?.async('text');
        if (!docXml) {
          return res.status(400).json({ error: 'File DOCX không đúng cấu trúc chuẩn.' });
        }
        const plain = docXml
          .replace(/<w:p[^>]*>/g, '\n')
          .replace(/<[^>]+>/g, ' ')
          .replace(/&amp;/g, '&')
          .replace(/&lt;/g, '<')
          .replace(/&gt;/g, '>')
          .replace(/&quot;/g, '"')
          .replace(/[ \t]+/g, ' ')
          .replace(/\n\s*\n/g, '\n')
          .trim();
        return res.json({ text: plain, format: 'docx' });
      }

      if (ext === '.pdf') {
        const result = await extractText(new Uint8Array(buffer), { mergePages: true });
        const text = typeof result.text === 'string' ? result.text.trim() : '';
        return res.json({ text, format: 'pdf' });
      }

      const text = buffer.toString('utf8').trim();
      return res.json({ text, format: ext.replace('.', '') || 'txt' });
    } catch (err) {
      return res.status(500).json({
        error: err instanceof Error ? err.message : 'Không thể đọc nội dung tệp tải lên.',
      });
    }
  });

  // 7. Reference Video Structure Learner (Original adaptation only, no copying)
  app.post('/api/analyze-reference', async (req, res) => {
    try {
      const clients = getAiClients();
      if (!clients) {
        return res.status(400).json({
          error:
            'Chưa có khóa Gemini API. Bấm nút Thêm API ở góc trên giao diện, dán khóa miễn phí từ Google AI Studio rồi bấm Lưu.',
        });
      }

      const referenceUrl = typeof req.body?.url === 'string' ? req.body.url.trim() : '';
      const transcriptHint =
        typeof req.body?.transcriptHint === 'string' ? req.body.transcriptHint.trim() : '';
      const fileName = typeof req.body?.fileName === 'string' ? req.body.fileName.trim() : '';
      const durationSec = Number(req.body?.durationSec) || 0;
      const sampledFrames = Array.isArray(req.body?.sampledFrames)
        ? (req.body.sampledFrames as string[]).slice(0, 4)
        : [];

      let remoteTitle = '';
      if (referenceUrl) {
        const safeUrl = isSafePublicHttpUrl(referenceUrl);
        if (!safeUrl) {
          return res.status(400).json({
            error: 'Đường dẫn tham chiếu phải là URL http/https công khai hợp lệ.',
          });
        }
        try {
          // Try fetching public oEmbed info for YouTube/Vimeo safely (no scraping of restricted streams)
          if (
            safeUrl.hostname.includes('youtube.com') ||
            safeUrl.hostname.includes('youtu.be')
          ) {
            const oembedUrl = `https://www.youtube.com/oembed?url=${encodeURIComponent(safeUrl.toString())}&format=json`;
            const oRes = await fetch(oembedUrl);
            if (oRes.ok) {
              const oJson = (await oRes.json()) as { title?: string; author_name?: string };
              remoteTitle = `${oJson.title || ''} (${oJson.author_name || ''})`.trim();
            }
          }
        } catch {
          // Non-fatal; continue with provided metadata
        }
      }

      const parts: Array<
        | { text: string }
        | { inlineData: { mimeType: string; data: string } }
      > = [
        {
          text: `Analyze this reference video strictly for structural learning (pacing, hook mechanism, story arc, camera/lighting language, subtitle style, editing tempo).
CRITICAL COPYRIGHT RULE: Never copy verbatim text, transcripts, brand names, music, or footage. Extract ONLY abstract structural patterns and propose an ORIGINAL creative adaptation angle in Vietnamese.

Reference Metadata:
- Source URL: ${referenceUrl || 'Local MP4 file'}
- Detected Title/Author: ${remoteTitle || fileName || 'Unknown'}
- Duration: ${durationSec > 0 ? `${durationSec.toFixed(1)}s` : 'Unknown'}
- Notes / Transcript excerpt provided by user: ${transcriptHint || 'Not provided'}`,
        },
      ];

      for (const frameDataUrl of sampledFrames) {
        const match = /^data:(image\/(?:jpeg|png|webp));base64,(.+)$/.exec(frameDataUrl);
        if (match) {
          parts.push({
            inlineData: {
              mimeType: match[1],
              data: match[2],
            },
          });
        }
      }

      const response = await clients.ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: { parts },
        config: {
          systemInstruction:
            'You are a YouTube retention architect and film editor. Respond strictly in JSON matching the schema, writing values in Vietnamese.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              sourceLabel: { type: Type.STRING },
              hookPattern: { type: Type.STRING },
              storyStructure: { type: Type.STRING },
              averageCutSec: { type: Type.NUMBER },
              cameraAndLightingStyle: { type: Type.STRING },
              subtitleStyle: { type: Type.STRING },
              editingTempo: { type: Type.STRING, enum: ['fast', 'medium', 'slow'] },
              originalAdaptationNotes: { type: Type.STRING },
            },
            required: [
              'sourceLabel',
              'hookPattern',
              'storyStructure',
              'averageCutSec',
              'cameraAndLightingStyle',
              'subtitleStyle',
              'editingTempo',
              'originalAdaptationNotes',
            ],
          },
        },
      });

      const parsed = JSON.parse((response.text ?? '{}').trim());
      return res.json({
        insights: {
          ...parsed,
          sampledFrameDataUrls: sampledFrames,
        },
      });
    } catch (err) {
      return res.status(500).json({
        error: err instanceof Error ? err.message : 'Lỗi phân tích video tham chiếu.',
      });
    }
  });

  // 8. Full 9-Step Pipeline Generator (Audience, Retention Script, Character Consistency, Scene/Shot JSON, Thumbnails, YouTube Metadata)
  app.post('/api/generate-pipeline', async (req, res) => {
    try {
      const clients = getAiClients();
      if (!clients) {
        return res.status(400).json({
          error:
            'Chưa có khóa Gemini API. Bấm nút Thêm API ở góc trên giao diện, dán khóa miễn phí từ Google AI Studio rồi bấm Lưu.',
        });
      }

      const idea = typeof req.body?.idea === 'string' ? req.body.idea.trim() : '';
      const mode =
        req.body?.mode === 'shorts' || req.body?.mode === 'slideshow'
          ? req.body.mode
          : 'film';
      const style = typeof req.body?.style === 'string' ? req.body.style : 'storytelling';
      const language =
        req.body?.language === 'en' || req.body?.language === 'bilingual'
          ? req.body.language
          : 'vi';
      const aspectRatio =
        req.body?.aspectRatio === '9:16' || req.body?.aspectRatio === '1:1'
          ? req.body.aspectRatio
          : '16:9';
      const shotCount = Math.min(10, Math.max(3, Number(req.body?.shotCount) || 5));
      const referenceInsights = req.body?.referenceInsights || null;

      if (!idea || idea.length < 3) {
        return res.status(400).json({ error: 'Vui lòng nhập ý tưởng hoặc kịch bản (tối thiểu 3 ký tự).' });
      }

      const langInstruction =
        language === 'vi'
          ? 'All narration, dialogue, subtitles, titles, descriptions, and tags MUST be in natural Vietnamese (except technical media_prompt in English for image/video models).'
          : language === 'en'
            ? 'All narration, dialogue, subtitles, titles, descriptions, and tags MUST be in natural English.'
            : 'Provide primary narration in Vietnamese and subtitle_secondary in English (bilingual mode).';

      const prompt = `Build a complete, 100% original YouTube video production blueprint.
Input Idea / Script:
"""
${idea.slice(0, 6000)}
"""
Production Settings:
- Mode: ${mode} (film = multi-angle cinematic cuts, shot-reverse-shot, match_cut/j_cut/l_cut; shorts = fast vertical pacing, bold 0-3s hook; slideshow = calm Ken Burns narration)
- Style: ${style}
- Aspect Ratio: ${aspectRatio}
- Language: ${language}
- Target Shot Count: ${shotCount}
${referenceInsights ? `- Reference Structure Blueprint (learn pacing & hook ONLY, write 100% original content): ${JSON.stringify(referenceInsights)}` : ''}

Requirements:
1. ${langInstruction}
2. Audience & Retention Analysis: define target audience, pain points, 0-3s hook, curiosity loop, pattern interrupts, climax, and CTA ending.
3. Consistent Characters: create 1-3 recurring CharacterProfile entries with detailed appearance, wardrobe, consistencyToken, and numeric seed.
4. Shot List (${shotCount} shots grouped across scenes):
   - Every shot MUST include: scene_id, shot_id, title, duration_sec (3-9s), visual_description, media_prompt (English visual prompt including character consistency token), negative_prompt, characters, character_consistency, camera_angle, camera_motion, lens, lighting, setting, environment, subject, particles, hex palette (skyTop, skyBottom, horizonColor, accentColor), dialogue, narration, music_cue, sfx_cue, transition, subtitle_line, subtitle_secondary.
5. Thumbnails: generate 3 distinct high-CTR 1280x720 thumbnail concepts (short bold 3-6 word headline, subtext, layout, hex colors).
6. YouTube Metadata:
   - 3 catchy SEO titles (each <= 90 chars)
   - selectedTitle (with 1-2 relevant hashtags appended, total <= 100 chars)
   - Long description WITHOUT any hashtags (#)
   - tags array (10-15 relevant keywords)
   - hashtags array (2-3 hashtags)
   - chapters array starting at "00:00"
   - pinnedComment & postingSuggestion`;

      const response = await clients.ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          systemInstruction:
            'You are an expert YouTube showrunner, film director, and retention strategist. Return strictly valid JSON matching the schema.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING },
              tagline: { type: Type.STRING },
              genre: { type: Type.STRING },
              audienceAnalysis: {
                type: Type.OBJECT,
                properties: {
                  targetAudience: { type: Type.STRING },
                  painPointsAndHooks: { type: Type.STRING },
                  hook_0_3s: { type: Type.STRING },
                  curiosity_loop: { type: Type.STRING },
                  pattern_interrupts: { type: Type.ARRAY, items: { type: Type.STRING } },
                  climax: { type: Type.STRING },
                  cta_ending: { type: Type.STRING },
                },
                required: [
                  'targetAudience',
                  'painPointsAndHooks',
                  'hook_0_3s',
                  'curiosity_loop',
                  'pattern_interrupts',
                  'climax',
                  'cta_ending',
                ],
              },
              characters: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    id: { type: Type.STRING },
                    name: { type: Type.STRING },
                    role: { type: Type.STRING },
                    appearance: { type: Type.STRING },
                    wardrobe: { type: Type.STRING },
                    consistencyToken: { type: Type.STRING },
                    seed: { type: Type.INTEGER },
                  },
                  required: ['id', 'name', 'role', 'appearance', 'wardrobe', 'consistencyToken', 'seed'],
                },
              },
              shots: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    scene_id: { type: Type.STRING },
                    shot_id: { type: Type.STRING },
                    title: { type: Type.STRING },
                    duration_sec: { type: Type.NUMBER },
                    visual_description: { type: Type.STRING },
                    media_prompt: { type: Type.STRING },
                    negative_prompt: { type: Type.STRING },
                    characters: { type: Type.ARRAY, items: { type: Type.STRING } },
                    character_consistency: { type: Type.STRING },
                    camera_angle: { type: Type.STRING, enum: CAMERA_ANGLES },
                    camera_motion: { type: Type.STRING, enum: CAMERA_MOTIONS },
                    lens: { type: Type.STRING },
                    lighting: { type: Type.STRING, enum: LIGHTING_MOODS },
                    setting: { type: Type.STRING },
                    environment: { type: Type.STRING, enum: ENVIRONMENTS },
                    subject: { type: Type.STRING, enum: SUBJECTS },
                    particles: { type: Type.STRING, enum: PARTICLES },
                    skyTop: { type: Type.STRING },
                    skyBottom: { type: Type.STRING },
                    horizonColor: { type: Type.STRING },
                    accentColor: { type: Type.STRING },
                    dialogue: { type: Type.STRING },
                    narration: { type: Type.STRING },
                    music_cue: { type: Type.STRING, enum: MUSIC_CUES },
                    sfx_cue: { type: Type.STRING },
                    transition: { type: Type.STRING, enum: TRANSITIONS },
                    subtitle_line: { type: Type.STRING },
                    subtitle_secondary: { type: Type.STRING },
                  },
                  required: [
                    'scene_id',
                    'shot_id',
                    'title',
                    'duration_sec',
                    'visual_description',
                    'media_prompt',
                    'negative_prompt',
                    'characters',
                    'character_consistency',
                    'camera_angle',
                    'camera_motion',
                    'lens',
                    'lighting',
                    'setting',
                    'environment',
                    'subject',
                    'particles',
                    'skyTop',
                    'skyBottom',
                    'horizonColor',
                    'accentColor',
                    'dialogue',
                    'narration',
                    'music_cue',
                    'sfx_cue',
                    'transition',
                    'subtitle_line',
                  ],
                },
              },
              thumbnails: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    id: { type: Type.STRING },
                    headline: { type: Type.STRING },
                    subtext: { type: Type.STRING },
                    layout: {
                      type: Type.STRING,
                      enum: ['split_bold', 'cinematic_center', 'high_contrast_badge'],
                    },
                    accentColor: { type: Type.STRING },
                    bgTop: { type: Type.STRING },
                    bgBottom: { type: Type.STRING },
                  },
                  required: ['id', 'headline', 'subtext', 'layout', 'accentColor', 'bgTop', 'bgBottom'],
                },
              },
              youtube: {
                type: Type.OBJECT,
                properties: {
                  titles: { type: Type.ARRAY, items: { type: Type.STRING } },
                  selectedTitle: { type: Type.STRING },
                  description: { type: Type.STRING },
                  tags: { type: Type.ARRAY, items: { type: Type.STRING } },
                  hashtags: { type: Type.ARRAY, items: { type: Type.STRING } },
                  chapters: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        time: { type: Type.STRING },
                        label: { type: Type.STRING },
                      },
                      required: ['time', 'label'],
                    },
                  },
                  pinnedComment: { type: Type.STRING },
                  postingSuggestion: { type: Type.STRING },
                },
                required: [
                  'titles',
                  'selectedTitle',
                  'description',
                  'tags',
                  'hashtags',
                  'chapters',
                  'pinnedComment',
                  'postingSuggestion',
                ],
              },
            },
            required: [
              'title',
              'tagline',
              'genre',
              'audienceAnalysis',
              'characters',
              'shots',
              'thumbnails',
              'youtube',
            ],
          },
        },
      });

      const parsed = JSON.parse((response.text ?? '{}').trim()) as Record<string, unknown>;
      const rawShots = Array.isArray(parsed.shots) ? parsed.shots : [];
      const shots = rawShots.map((s: Record<string, unknown>, idx: number) => ({
        scene_id: typeof s.scene_id === 'string' && s.scene_id ? s.scene_id : `SC${Math.floor(idx / 2) + 1}`,
        shot_id: typeof s.shot_id === 'string' && s.shot_id ? s.shot_id : `SH${idx + 1}`,
        title: typeof s.title === 'string' && s.title ? s.title : `Shot ${idx + 1}`,
        duration_sec:
          typeof s.duration_sec === 'number' && s.duration_sec >= 2 && s.duration_sec <= 20
            ? Math.round(s.duration_sec)
            : mode === 'shorts'
              ? 4
              : 6,
        visual_description: String(s.visual_description || ''),
        media_prompt: String(s.media_prompt || ''),
        negative_prompt: String(s.negative_prompt || 'blurry, distorted, watermark, text'),
        characters: Array.isArray(s.characters) ? s.characters.map(String) : [],
        character_consistency: String(s.character_consistency || ''),
        camera_angle: CAMERA_ANGLES.includes(String(s.camera_angle))
          ? String(s.camera_angle)
          : 'wide',
        camera_motion: CAMERA_MOTIONS.includes(String(s.camera_motion))
          ? String(s.camera_motion)
          : 'zoom_in',
        lens: String(s.lens || '35mm cinematic'),
        lighting: LIGHTING_MOODS.includes(String(s.lighting)) ? String(s.lighting) : 'golden',
        setting: String(s.setting || ''),
        environment: ENVIRONMENTS.includes(String(s.environment))
          ? String(s.environment)
          : 'city_night',
        subject: SUBJECTS.includes(String(s.subject)) ? String(s.subject) : 'traveler',
        particles: PARTICLES.includes(String(s.particles)) ? String(s.particles) : 'dust',
        skyTop: sanitizeHex(s.skyTop, '#0B1021'),
        skyBottom: sanitizeHex(s.skyBottom, '#1D2D44'),
        horizonColor: sanitizeHex(s.horizonColor, '#0D1321'),
        accentColor: sanitizeHex(s.accentColor, '#F2B705'),
        dialogue: String(s.dialogue || ''),
        narration: String(s.narration || ''),
        music_cue: MUSIC_CUES.includes(String(s.music_cue)) ? String(s.music_cue) : 'calm',
        sfx_cue: String(s.sfx_cue || ''),
        transition: TRANSITIONS.includes(String(s.transition)) ? String(s.transition) : 'dissolve',
        subtitle_line: String(s.subtitle_line || s.narration || ''),
        subtitle_secondary: typeof s.subtitle_secondary === 'string' ? s.subtitle_secondary : '',
        mediaSourceProvider: 'Cinematic Slideshow Engine',
        mediaLicense: 'CC0 / Procedural Local Generation',
      }));

      return res.json({
        pipeline: {
          ...parsed,
          shots,
        },
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Lỗi sinh kịch bản pipeline.';
      return res.status(500).json({ error: msg });
    }
  });

  // 9. Gemini Free-Tier TTS Endpoint
  app.post('/api/tts', async (req, res) => {
    try {
      const clients = getAiClients();
      if (!clients) {
        return res.status(400).json({
          error:
            'Chưa có khóa Gemini API. Bấm nút Thêm API để dán khóa, hoặc dùng Piper TTS local trên Windows.',
        });
      }
      const text = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
      const voiceName = VALID_VOICES.has(req.body?.voiceName) ? req.body.voiceName : 'Kore';
      const style =
        typeof req.body?.style === 'string' && req.body.style.trim()
          ? req.body.style.trim().slice(0, 120)
          : 'Clear, engaging YouTube narrator';

      if (!text) return res.status(400).json({ error: 'Lời thoại trống.' });

      const response = await clients.ttsAi.models.generateContent({
        model: 'gemini-3.8-flash-lite-tts',
        contents: [
          {
            role: 'user',
            parts: [{ text: text.slice(0, 1200), speechMetadata: { style } }],
          },
        ],
        config: {
          responseModalities: ['AUDIO'],
          speechConfig: {
            voiceConfig: { prebuiltVoiceConfig: { voiceName } },
          },
        },
      });

      const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
      if (!base64Audio) {
        return res.status(502).json({ error: 'Không nhận được âm thanh WAV từ Gemini TTS.' });
      }
      return res.json({ audioBase64: base64Audio, mimeType: 'audio/wav', provider: 'Gemini TTS (Free-Tier)' });
    } catch (err) {
      return res.status(500).json({
        error: err instanceof Error ? err.message : 'Lỗi tạo giọng đọc TTS.',
      });
    }
  });

  // 10. Optional Free Stock Media Search (Pexels / Pixabay with user-provided free key)
  app.post('/api/stock/search', async (req, res) => {
    try {
      const provider = req.body?.provider === 'pixabay' ? 'pixabay' : 'pexels';
      const query = typeof req.body?.query === 'string' ? req.body.query.trim() : '';
      const apiKey =
        cleanApiKey(req.body?.apiKey) || getStoredApiKey(provider === 'pixabay' ? 'pixabay' : 'pexels');
      if (!query || !apiKey) {
        return res.status(400).json({
          error:
            'Cần nhập từ khóa và API key miễn phí của Pexels hoặc Pixabay. Bấm nút "Thêm API" để dán khóa một lần, hệ thống sẽ tự dùng lại.',
        });
      }

      if (provider === 'pexels') {
        const url = `https://api.pexels.com/v1/search?query=${encodeURIComponent(query)}&per_page=6`;
        const r = await fetch(url, { headers: { Authorization: apiKey } });
        if (!r.ok) {
          return res.status(r.status).json({ error: 'Pexels API từ chối khóa hoặc quá giới hạn.' });
        }
        const json = (await r.json()) as {
          photos?: Array<{ id: number; photographer: string; url: string; src: { large: string } }>;
        };
        const items = (json.photos || []).map((p) => ({
          id: `pexels-${p.id}`,
          previewUrl: p.src.large,
          sourceUrl: p.url,
          author: p.photographer,
          provider: 'Pexels (Free)',
          license: 'Pexels License (Free for commercial use, no attribution required)',
        }));
        return res.json({ items });
      }

      const pxUrl = `https://pixabay.com/api/?key=${encodeURIComponent(apiKey)}&q=${encodeURIComponent(query)}&image_type=photo&per_page=6`;
      const pr = await fetch(pxUrl);
      if (!pr.ok) {
        return res.status(pr.status).json({ error: 'Pixabay API từ chối khóa hoặc quá giới hạn.' });
      }
      const pJson = (await pr.json()) as {
        hits?: Array<{ id: number; user: string; pageURL: string; largeImageURL: string }>;
      };
      const items = (pJson.hits || []).map((h) => ({
        id: `pixabay-${h.id}`,
        previewUrl: h.largeImageURL,
        sourceUrl: h.pageURL,
        author: h.user,
        provider: 'Pixabay (Free)',
        license: 'Pixabay Content License (Free for commercial use)',
      }));
      return res.json({ items });
    } catch (err) {
      return res.status(500).json({
        error: err instanceof Error ? err.message : 'Lỗi tìm ảnh stock.',
      });
    }
  });

  // 11. API Keys Settings (nút "Thêm API" trên giao diện)
  app.get('/api/settings/api-keys', (_req, res) => {
    return res.json({
      providers: {
        gemini: apiKeyStatus('gemini'),
        pexels: apiKeyStatus('pexels'),
        pixabay: apiKeyStatus('pixabay'),
      },
    });
  });

  app.post('/api/settings/api-keys', (req, res) => {
    try {
      const provider = req.body?.provider as ApiKeyProvider;
      if (!API_KEY_PROVIDERS.includes(provider)) {
        return res.status(400).json({ error: 'Nhà cung cấp không hợp lệ (gemini, pexels hoặc pixabay).' });
      }
      const apiKey = cleanApiKey(req.body?.apiKey);
      setStoredApiKey(provider, apiKey);
      return res.json({
        ok: true,
        provider,
        status: apiKeyStatus(provider),
        message: apiKey
          ? 'Đã lưu khóa API. Khóa có hiệu lực ngay, không cần khởi động lại.'
          : 'Đã xóa khóa API đã lưu.',
      });
    } catch (err) {
      return res.status(500).json({
        error: err instanceof Error ? err.message : 'Không thể lưu khóa API.',
      });
    }
  });

  app.post('/api/settings/test', async (req, res) => {
    const provider = req.body?.provider as ApiKeyProvider;
    if (!API_KEY_PROVIDERS.includes(provider)) {
      return res.status(400).json({ error: 'Nhà cung cấp không hợp lệ (gemini, pexels hoặc pixabay).' });
    }
    const apiKey =
      cleanApiKey(req.body?.apiKey) ||
      (provider === 'gemini' ? getGeminiApiKey() : getStoredApiKey(provider));
    if (!apiKey) {
      return res.json({ ok: false, message: 'Chưa có khóa API để kiểm tra. Hãy dán khóa rồi bấm Lưu.' });
    }
    try {
      if (provider === 'gemini') {
        const r = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models?pageSize=1&key=${encodeURIComponent(apiKey)}`
        );
        if (r.ok) {
          return res.json({ ok: true, message: 'Kết nối Gemini API thành công. Khóa dùng được.' });
        }
        const body = (await r.text()).slice(0, 200);
        return res.json({
          ok: false,
          message: `Gemini API từ chối khóa (HTTP ${r.status}). Kiểm tra khóa tại aistudio.google.com/apikey. ${body}`,
        });
      }
      if (provider === 'pexels') {
        const r = await fetch('https://api.pexels.com/v1/search?query=nature&per_page=1', {
          headers: { Authorization: apiKey },
        });
        return res.json({
          ok: r.ok,
          message: r.ok
            ? 'Kết nối Pexels API thành công. Khóa dùng được.'
            : `Pexels API từ chối khóa (HTTP ${r.status}). Kiểm tra khóa tại pexels.com/api.`,
        });
      }
      const r = await fetch(
        `https://pixabay.com/api/?key=${encodeURIComponent(apiKey)}&q=nature&per_page=3`
      );
      return res.json({
        ok: r.ok,
        message: r.ok
          ? 'Kết nối Pixabay API thành công. Khóa dùng được.'
          : `Pixabay API từ chối khóa (HTTP ${r.status}). Kiểm tra khóa tại pixabay.com/api/docs.`,
      });
    } catch (err) {
      return res.json({
        ok: false,
        message: `Không gọi được nhà cung cấp: ${err instanceof Error ? err.message : 'lỗi mạng'}. Kiểm tra kết nối Internet rồi thử lại.`,
      });
    }
  });

  // 12. Download complete Windows Local-First Project Bundle as ZIP
  app.get('/api/download/windows-backend', async (_req, res) => {
    try {
      const zip = new JSZip();
      for (const dirName of ['windows_backend', 'src', 'public']) {
        const absDir = path.resolve(__dirname, dirName);
        if (fs.existsSync(absDir)) {
          const folder = zip.folder(dirName);
          if (folder) addZipDirRecursive(folder, absDir, absDir);
        }
      }
      for (const fileName of [
        'package.json',
        'tsconfig.json',
        'vite.config.ts',
        'index.html',
        'server.ts',
        'metadata.json',
        'README.md',
        '.env.example',
      ]) {
        const absFile = path.resolve(__dirname, fileName);
        if (fs.existsSync(absFile)) {
          zip.file(fileName, fs.readFileSync(absFile));
        }
      }
      const buf = await zip.generateAsync({ type: 'nodebuffer' });
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Disposition', 'attachment; filename="ai-video-studio-windows.zip"');
      return res.send(buf);
    } catch (err) {
      return res.status(500).json({
        error: err instanceof Error ? err.message : 'Không thể nén gói Windows backend.',
      });
    }
  });

  const httpServer = http.createServer(app);

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        ws: { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`AI Video Studio server running at http://localhost:${PORT}`);
  });
}

startServer();
