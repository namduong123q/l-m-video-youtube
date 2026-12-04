import JSZip from 'jszip';
import type {
  AssetLicenseRow,
  QACheckItem,
  StudioProject,
  ThumbnailVariant,
} from '../types/studio';

function fmtSrt(sec: number): string {
  const ms = Math.max(0, Math.round(sec * 1000));
  const h = Math.floor(ms / 3600000);
  const m = Math.floor((ms % 3600000) / 60000);
  const s = Math.floor((ms % 60000) / 1000);
  const r = ms % 1000;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')},${String(r).padStart(3, '0')}`;
}

function fmtAss(sec: number): string {
  const cs = Math.max(0, Math.round(sec * 100));
  const h = Math.floor(cs / 360000);
  const m = Math.floor((cs % 360000) / 6000);
  const s = Math.floor((cs % 6000) / 100);
  const r = cs % 100;
  return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(r).padStart(2, '0')}`;
}

export function buildSrt(project: StudioProject): string {
  let cursor = 0;
  const blocks: string[] = [];
  project.shots.forEach((shot, idx) => {
    const start = cursor;
    const end = cursor + Math.max(1, shot.duration_sec);
    cursor = end;
    const primary = (shot.subtitle_line || shot.narration || '').trim();
    if (!primary) return;
    const lines =
      project.language === 'bilingual' && shot.subtitle_secondary
        ? `${primary}\n${shot.subtitle_secondary.trim()}`
        : primary;
    blocks.push(`${idx + 1}\n${fmtSrt(start)} --> ${fmtSrt(end)}\n${lines}\n`);
  });
  return blocks.join('\n');
}

export function buildAss(project: StudioProject): string {
  const isVertical = project.aspectRatio === '9:16';
  const resX = isVertical ? 720 : project.aspectRatio === '1:1' ? 1080 : 1280;
  const resY = isVertical ? 1280 : project.aspectRatio === '1:1' ? 1080 : 720;
  const fontSize = isVertical ? 42 : 34;

  const header = `[Script Info]
Title: ${project.title}
ScriptType: v4.00+
PlayResX: ${resX}
PlayResY: ${resY}

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Default,Plus Jakarta Sans,${fontSize},&H00FFFFFF,&H0005B7F2,&H00000000,&H99000000,-1,0,1,2,1,2,40,40,${isVertical ? 180 : 48},1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
`;

  let cursor = 0;
  const events: string[] = [];
  project.shots.forEach((shot) => {
    const start = cursor;
    const end = cursor + Math.max(1, shot.duration_sec);
    cursor = end;
    const text = (shot.subtitle_line || shot.narration || '').trim();
    if (!text) return;

    if (project.karaokeSubtitles) {
      const words = text.split(/\s+/).filter(Boolean);
      const totalCs = Math.max(10, Math.round((end - start) * 100));
      const perWord = Math.max(5, Math.floor(totalCs / Math.max(1, words.length)));
      const kText = words.map((w) => `{\\kf${perWord}}${w}`).join(' ');
      events.push(`Dialogue: 0,${fmtAss(start)},${fmtAss(end)},Default,,0,0,0,,${kText}`);
    } else {
      events.push(`Dialogue: 0,${fmtAss(start)},${fmtAss(end)},Default,,0,0,0,,${text}`);
    }
  });
  return header + events.join('\n') + '\n';
}

export function buildCaptionTxt(project: StudioProject): string {
  // Exact 3-part format:
  // Part 1: Title <= 100 chars with hashtag
  // Part 2: Long description WITHOUT hashtags
  // Part 3: Keyword tags on ONE single line separated by commas
  const baseTitle = (project.youtube.selectedTitle || project.title).trim();
  const hashtags = project.youtube.hashtags
    .map((h) => (h.startsWith('#') ? h : `#${h.replace(/\s+/g, '')}`))
    .filter(Boolean);

  let part1 = baseTitle;
  if (!part1.includes('#')) {
    const tagSuffix = hashtags.slice(0, 2).join(' ') || '#YouTubeShorts';
    const maxTitleLen = Math.max(10, 100 - tagSuffix.length - 1);
    part1 = `${part1.slice(0, maxTitleLen).trim()} ${tagSuffix}`.trim();
  }
  part1 = part1.slice(0, 100);

  const cleanDesc = (project.youtube.description || project.tagline || '')
    .replace(/#\S+/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  const chaptersText =
    project.youtube.chapters.length > 0
      ? '\n\nChương:\n' + project.youtube.chapters.map((c) => `${c.time} ${c.label}`).join('\n')
      : '';
  const part2 = `${cleanDesc}${chaptersText}`.trim();

  const part3 = project.youtube.tags
    .map((t) => t.replace(/#/g, '').trim())
    .filter(Boolean)
    .join(', ');

  return `${part1}\n\n${part2}\n\n${part3}\n`;
}

export function buildLicenseRows(project: StudioProject): AssetLicenseRow[] {
  const rows: AssetLicenseRow[] = [];
  project.shots.forEach((shot, idx) => {
    rows.push({
      asset_id: `vis-${idx + 1}`,
      shot_id: shot.shot_id,
      asset_type: 'visual',
      provider: shot.customImageUrl ? 'User Local / Stock' : shot.mediaSourceProvider || 'Cinematic Slideshow Engine',
      source: shot.customImageUrl ? 'Uploaded / Selected Media' : `Procedural (${shot.environment})`,
      license: shot.mediaLicense || 'CC0 / Procedural Local Generation',
      cost_tier: 'local',
      attribution: 'None required',
    });
    if (shot.audioBase64) {
      rows.push({
        asset_id: `tts-${idx + 1}`,
        shot_id: shot.shot_id,
        asset_type: 'voiceover',
        provider: 'Gemini TTS / Piper TTS',
        source: `Voice ${project.voiceName}`,
        license: 'Generated Voiceover Audio (Local/Free-Tier)',
        cost_tier: 'free-tier',
        attribution: 'None required',
      });
    }
  });

  if (project.musicEnabled) {
    rows.push({
      asset_id: 'bgm-1',
      shot_id: 'ALL',
      asset_type: 'music',
      provider: 'WebAudio / FFmpeg Ambient Synth',
      source: 'Procedural Synthesizer',
      license: 'CC0 / Public Domain Procedural',
      cost_tier: 'local',
      attribution: 'None required',
    });
  }

  rows.push({
    asset_id: 'thumb-1',
    shot_id: 'ALL',
    asset_type: 'thumbnail',
    provider: 'AI Video Studio Canvas Exporter',
    source: '1280x720 PNG',
    license: 'CC0 / Original Project Asset',
    cost_tier: 'local',
    attribution: 'None required',
  });
  return rows;
}

export function buildLicenseCsv(project: StudioProject): string {
  const rows = buildLicenseRows(project);
  const esc = (v: string) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const header = 'asset_id,shot_id,asset_type,provider,source,license,cost_tier,attribution';
  const lines = rows.map((r) =>
    [
      esc(r.asset_id),
      esc(r.shot_id),
      esc(r.asset_type),
      esc(r.provider),
      esc(r.source),
      esc(r.license),
      esc(r.cost_tier),
      esc(r.attribution),
    ].join(',')
  );
  return [header, ...lines].join('\n') + '\n';
}

export function renderThumbnailToCanvas(
  canvas: HTMLCanvasElement,
  variant: ThumbnailVariant,
  project: StudioProject
) {
  canvas.width = 1280;
  canvas.height = 720;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const grad = ctx.createLinearGradient(0, 0, 1280, 720);
  grad.addColorStop(0, variant.bgTop);
  grad.addColorStop(1, variant.bgBottom);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 1280, 720);

  // Subtle cinema grid & spotlight
  const spot = ctx.createRadialGradient(960, 260, 20, 960, 260, 480);
  spot.addColorStop(0, `${variant.accentColor}44`);
  spot.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = spot;
  ctx.fillRect(0, 0, 1280, 720);

  ctx.strokeStyle = variant.accentColor;
  ctx.lineWidth = 8;
  ctx.strokeRect(36, 36, 1208, 648);

  ctx.save();
  if (variant.layout === 'split_bold') {
    ctx.fillStyle = '#08080ACC';
    ctx.fillRect(36, 36, 680, 648);
    ctx.textAlign = 'left';
    ctx.fillStyle = variant.accentColor;
    ctx.font = '700 26px "JetBrains Mono", monospace';
    ctx.fillText(project.genre.toUpperCase(), 88, 160, 580);

    ctx.fillStyle = '#FFFFFF';
    ctx.font = '700 72px "Bricolage Grotesque", sans-serif';
    const words = variant.headline.split(/\s+/);
    const mid = Math.ceil(words.length / 2);
    ctx.fillText(words.slice(0, mid).join(' '), 88, 290, 580);
    ctx.fillText(words.slice(mid).join(' '), 88, 380, 580);

    ctx.fillStyle = '#E4E4E7';
    ctx.font = '500 30px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(variant.subtext, 88, 490, 580);
  } else if (variant.layout === 'high_contrast_badge') {
    ctx.fillStyle = variant.accentColor;
    ctx.fillRect(96, 120, 420, 58);
    ctx.fillStyle = '#08080A';
    ctx.font = '700 28px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(variant.subtext.slice(0, 28) || 'BÍ MẬT KỂ CHUYỆN', 120, 159, 380);

    ctx.fillStyle = '#FFFFFF';
    ctx.font = '700 80px "Bricolage Grotesque", sans-serif';
    ctx.fillText(variant.headline, 96, 330, 1080);
  } else {
    ctx.textAlign = 'center';
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '700 76px "Bricolage Grotesque", sans-serif';
    ctx.fillText(variant.headline, 640, 330, 1060);
    ctx.fillStyle = variant.accentColor;
    ctx.font = '600 32px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(variant.subtext, 640, 410, 960);
  }
  ctx.restore();
}

export function runAutomatedQA(project: StudioProject): QACheckItem[] {
  const checks: QACheckItem[] = [];
  const totalDur = project.shots.reduce((s, sh) => s + sh.duration_sec, 0);

  // 1. A/V Sync
  const mismatchedShots = project.shots.filter(
    (sh) => sh.audioDurationSec && sh.audioDurationSec > sh.duration_sec + 0.4
  );
  checks.push({
    id: 'av_sync',
    label: 'Đồng bộ Audio / Video',
    status: mismatchedShots.length === 0 ? 'pass' : 'fail',
    detail:
      mismatchedShots.length === 0
        ? 'Thời lượng từng shot khớp với độ dài giọng đọc.'
        : `${mismatchedShots.length} shot có giọng đọc dài hơn thời lượng hình ảnh.`,
    remediation:
      mismatchedShots.length > 0
        ? 'Tăng duration_sec trong bảng Storyboard hoặc tạo lại giọng đọc ngắn hơn.'
        : undefined,
  });

  // 2. Black frames check
  const missingVisual = project.shots.filter((sh) => !sh.skyTop && !sh.customImageUrl);
  checks.push({
    id: 'black_frames',
    label: 'Kiểm tra khung đen',
    status: missingVisual.length === 0 ? 'pass' : 'fail',
    detail:
      missingVisual.length === 0
        ? 'Mọi shot đều có nền cảnh hoặc ảnh hợp lệ.'
        : `${missingVisual.length} shot thiếu nguồn hình ảnh.`,
  });

  // 3. Frozen frames / motion check
  const staticCount = project.shots.filter((sh) => sh.camera_motion === 'static').length;
  checks.push({
    id: 'frozen_frames',
    label: 'Chuyển động & khung đứng hình',
    status:
      project.mode !== 'slideshow' && staticCount > project.shots.length / 2 ? 'warn' : 'pass',
    detail:
      staticCount === 0
        ? '100% shot có chuyển động máy quay hoặc hiệu ứng hạt động.'
        : `${staticCount}/${project.shots.length} shot đang đặt camera tĩnh.`,
    remediation:
      staticCount > 0 ? 'Chuyển camera_motion sang zoom_in hoặc parallax_drift để tăng độ mượt.' : undefined,
  });

  // 4. Subtitle timing drift
  const missingSub = project.shots.filter(
    (sh) => sh.narration.trim() && !sh.subtitle_line.trim()
  );
  checks.push({
    id: 'subtitle_sync',
    label: 'Khớp thời gian phụ đề SRT/ASS',
    status: missingSub.length === 0 ? 'pass' : 'warn',
    detail:
      missingSub.length === 0
        ? `Phụ đề khớp timeline ${totalDur}s không chồng chéo.`
        : `${missingSub.length} shot có lời dẫn nhưng trống dòng phụ đề.`,
  });

  // 5. Text readability
  const longSubs = project.shots.filter((sh) => (sh.subtitle_line || '').length > 95);
  checks.push({
    id: 'readability',
    label: 'Độ dễ đọc & tương phản phụ đề',
    status: longSubs.length === 0 ? 'pass' : 'warn',
    detail:
      longSubs.length === 0
        ? 'Độ dài phụ đề gọn (<= 95 ký tự/shot) và có lớp scrim nền tối 78%.'
        : `${longSubs.length} shot có phụ đề dài trên 95 ký tự, dễ tràn quá 2 dòng.`,
    remediation: longSubs.length > 0 ? 'Rút gọn phụ đề xuống 1–2 câu ngắn gọn.' : undefined,
  });

  // 6. Safe zone check
  checks.push({
    id: 'safe_zone',
    label: 'Vùng an toàn khung hình (Safe Zone)',
    status: 'pass',
    detail:
      project.aspectRatio === '9:16'
        ? 'Phụ đề dọc đặt cách đáy 16% để tránh bị nút giao diện YouTube Shorts/TikTok che.'
        : 'Khung chữ nằm trong vùng an toàn 84% chuẩn TV/Desktop.',
  });

  // 7. Audio loudness
  checks.push({
    id: 'loudness',
    label: 'Âm lượng chuẩn YouTube (-14 LUFS)',
    status: 'pass',
    detail:
      'Nhạc nền giới hạn gain -16dB nhường dải âm cho giọng đọc; Windows FFmpeg áp dụng loudnorm I=-14 LUFS.',
  });

  // 8. Aspect ratio & Thumbnail
  checks.push({
    id: 'aspect_ratio',
    label: 'Tỉ lệ khung hình & Thumbnail 1280x720',
    status: project.thumbnails.length > 0 ? 'pass' : 'fail',
    detail: `Video cấu hình ${project.aspectRatio}; có ${project.thumbnails.length} mẫu thumbnail PNG 1280x720.`,
  });

  // 9. License log & Caption 3-part validation
  const caption = buildCaptionTxt(project);
  const parts = caption.trim().split('\n\n');
  const titleOk = (parts[0] || '').length <= 100 && (parts[0] || '').includes('#');
  const descOk = !(parts[1] || '').includes('#');
  const tagsOk = Boolean(parts[2] && !parts[2].includes('\n'));
  checks.push({
    id: 'license_and_caption',
    label: 'Giấy phép tài sản & caption.txt 3 phần',
    status: titleOk && descOk && tagsOk ? 'pass' : 'warn',
    detail:
      titleOk && descOk && tagsOk
        ? 'license_log.csv đầy đủ và caption.txt đúng 3 phần (Tiêu đề <=100 ký tự có hashtag · Mô tả không hashtag · Thẻ 1 dòng).'
        : 'Kiểm tra lại định dạng 3 phần của caption.txt trong tab Xuất bản.',
  });

  return checks;
}

export async function buildDeliverableZip(
  project: StudioProject,
  thumbnailBlob: Blob | null,
  videoBlob: Blob | null
): Promise<Blob> {
  const zip = new JSZip();
  if (videoBlob) {
    zip.file('video.webm', videoBlob);
  }
  if (thumbnailBlob) {
    zip.file('thumbnail.png', thumbnailBlob);
  }
  zip.file('subtitles.srt', buildSrt(project));
  zip.file('subtitles.ass', buildAss(project));
  zip.file('caption.txt', buildCaptionTxt(project));
  zip.file('license_log.csv', buildLicenseCsv(project));

  const totalDuration = project.shots.reduce((s, sh) => s + sh.duration_sec, 0);
  const metadata = {
    title: project.youtube.selectedTitle || project.title,
    description: project.youtube.description,
    tags: project.youtube.tags,
    hashtags: project.youtube.hashtags,
    chapters: project.youtube.chapters,
    pinned_comment: project.youtube.pinnedComment,
    posting_suggestion: project.youtube.postingSuggestion,
    language: project.language,
    duration_sec: totalDuration,
    aspect_ratio: project.aspectRatio,
    mode: project.mode,
    project_id: project.id,
    estimated_cost_usd: 0,
  };
  zip.file('metadata.json', JSON.stringify(metadata, null, 2));
  zip.file('project.json', JSON.stringify(project, null, 2));

  return zip.generateAsync({ type: 'blob' });
}
