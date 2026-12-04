import type { AspectRatio, ShotItem, StudioProject } from '../types/studio';

export function getCanvasDimensions(aspectRatio: AspectRatio): { width: number; height: number } {
  if (aspectRatio === '9:16') return { width: 720, height: 1280 };
  if (aspectRatio === '1:1') return { width: 1080, height: 1080 };
  return { width: 1280, height: 720 };
}

function hash(n: number): number {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return x - Math.floor(x);
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = (hex || '#F2B705').replace('#', '');
  if (clean.length !== 6) return `rgba(242, 183, 5, ${alpha})`;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function wrapText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

function drawSkyAndLight(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  shot: ShotItem,
  t: number
) {
  const skyGrad = ctx.createLinearGradient(0, 0, 0, h * 0.85);
  skyGrad.addColorStop(0, shot.skyTop);
  skyGrad.addColorStop(0.65, shot.skyBottom);
  skyGrad.addColorStop(1, shot.horizonColor);
  ctx.fillStyle = skyGrad;
  ctx.fillRect(0, 0, w, h);

  const orbX = w * (0.68 + Math.sin(t * 0.15) * 0.02);
  const orbY = shot.lighting === 'sunset' || shot.lighting === 'golden' ? h * 0.48 : h * 0.24;
  const orbRadius = shot.lighting === 'moonlight' ? 42 : 76;

  const glow = ctx.createRadialGradient(orbX, orbY, orbRadius * 0.2, orbX, orbY, orbRadius * 4.5);
  glow.addColorStop(0, hexToRgba(shot.accentColor, 0.55));
  glow.addColorStop(0.35, hexToRgba(shot.accentColor, 0.16));
  glow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, w, h);

  if (shot.lighting !== 'overcast') {
    ctx.beginPath();
    ctx.arc(orbX, orbY, orbRadius * 0.72, 0, Math.PI * 2);
    ctx.fillStyle = hexToRgba(shot.accentColor, shot.lighting === 'neon' ? 0.35 : 0.85);
    ctx.fill();
  }
}

function drawEnvironment(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  shot: ShotItem,
  t: number
) {
  const horizonY = h * 0.68;
  switch (shot.environment) {
    case 'city_night':
    case 'cyber_rain': {
      const isCyber = shot.environment === 'cyber_rain';
      ctx.fillStyle = hexToRgba(shot.horizonColor, 0.75);
      for (let i = 0; i < 24; i++) {
        const bw = 42 + hash(i * 3) * 65;
        const bh = 110 + hash(i * 7) * 230;
        ctx.fillRect(i * 58 - 20, horizonY - bh, bw, bh + 40);
      }
      for (let i = 0; i < 18; i++) {
        const bw = 54 + hash(i * 11 + 2) * 76;
        const bh = 90 + hash(i * 13 + 5) * 250;
        const bx = i * 74 - 15;
        const by = horizonY - bh;
        ctx.fillStyle = '#090B12';
        ctx.fillRect(bx, by, bw, bh + 60);
        if (isCyber && i % 3 === 0) {
          ctx.fillStyle = hexToRgba(shot.accentColor, 0.75);
          ctx.fillRect(bx + 8, by + 18, 4, bh * 0.55);
        }
        const cols = Math.floor((bw - 16) / 14);
        const rows = Math.floor((bh - 24) / 18);
        for (let r = 0; r < rows; r++) {
          for (let c = 0; c < cols; c++) {
            if (hash(i * 100 + r * 17 + c) > 0.58) {
              ctx.fillStyle =
                isCyber && hash(r + c * 9) > 0.7
                  ? hexToRgba(shot.accentColor, 0.65)
                  : 'rgba(255, 224, 150, 0.42)';
              ctx.fillRect(bx + 10 + c * 14, by + 14 + r * 18, 6, 8);
            }
          }
        }
      }
      const groundGrad = ctx.createLinearGradient(0, horizonY, 0, h);
      groundGrad.addColorStop(0, '#090A0F');
      groundGrad.addColorStop(1, '#040407');
      ctx.fillStyle = groundGrad;
      ctx.fillRect(0, horizonY, w, h - horizonY);
      break;
    }

    case 'mountain_dawn': {
      [
        { base: h * 0.56, amp: 120, alpha: 0.45 },
        { base: h * 0.64, amp: 95, alpha: 0.72 },
        { base: h * 0.74, amp: 70, alpha: 0.96 },
      ].forEach((layer, idx) => {
        ctx.beginPath();
        ctx.moveTo(0, h);
        for (let x = 0; x <= w; x += 24) {
          const ridge =
            Math.sin(x * 0.005 + idx * 2.1) * layer.amp * 0.6 +
            Math.cos(x * 0.013 + idx * 4.2) * layer.amp * 0.4;
          ctx.lineTo(x, layer.base - Math.abs(ridge));
        }
        ctx.lineTo(w, h);
        ctx.closePath();
        ctx.fillStyle = idx === 2 ? '#090B10' : hexToRgba(shot.horizonColor, layer.alpha);
        ctx.fill();
      });
      break;
    }

    case 'deep_space': {
      for (let i = 0; i < 4; i++) {
        const cx = w * (0.2 + i * 0.22) + Math.sin(t * 0.2 + i) * 18;
        const cy = h * (0.3 + (i % 2) * 0.18);
        const neb = ctx.createRadialGradient(cx, cy, 20, cx, cy, 280);
        neb.addColorStop(0, hexToRgba(shot.accentColor, 0.22));
        neb.addColorStop(0.5, hexToRgba(shot.skyBottom, 0.14));
        neb.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = neb;
        ctx.fillRect(0, 0, w, h);
      }
      const px = w * 0.28;
      const py = h * 0.34;
      ctx.beginPath();
      ctx.arc(px, py, 64, 0, Math.PI * 2);
      ctx.fillStyle = hexToRgba(shot.accentColor, 0.65);
      ctx.fill();
      ctx.strokeStyle = hexToRgba(shot.accentColor, 0.45);
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.ellipse(px, py, 120, 20, -0.22, 0, Math.PI * 2);
      ctx.stroke();
      break;
    }

    case 'ocean_storm': {
      for (let layer = 0; layer < 5; layer++) {
        const baseY = h * (0.58 + layer * 0.075);
        ctx.beginPath();
        ctx.moveTo(0, h);
        for (let x = 0; x <= w; x += 18) {
          const wave =
            Math.sin(x * 0.012 + t * (1.2 + layer * 0.25) + layer) * (10 + layer * 3) +
            Math.cos(x * 0.028 - t * 0.9) * 5;
          ctx.lineTo(x, baseY + wave);
        }
        ctx.lineTo(w, h);
        ctx.closePath();
        ctx.fillStyle = hexToRgba(shot.horizonColor, 0.45 + layer * 0.13);
        ctx.fill();
      }
      break;
    }

    case 'forest_mist': {
      for (let i = 0; i < 28; i++) {
        const tx = i * (w / 24) + (hash(i) - 0.5) * 20;
        const th = 180 + hash(i * 5) * 200;
        const ty = h - 40;
        ctx.fillStyle = i % 2 === 0 ? '#070A09' : hexToRgba(shot.horizonColor, 0.85);
        ctx.beginPath();
        ctx.moveTo(tx, ty - th);
        ctx.lineTo(tx - 38, ty);
        ctx.lineTo(tx + 38, ty);
        ctx.closePath();
        ctx.fill();
      }
      ctx.fillStyle = '#050706';
      ctx.fillRect(0, h - 55, w, 55);
      break;
    }

    case 'desert_dusk': {
      [
        { y: h * 0.62, amp: 38, freq: 0.004, color: hexToRgba(shot.horizonColor, 0.65) },
        { y: h * 0.72, amp: 46, freq: 0.0055, color: hexToRgba(shot.horizonColor, 0.88) },
        { y: h * 0.82, amp: 30, freq: 0.007, color: '#0A0708' },
      ].forEach((d, idx) => {
        ctx.beginPath();
        ctx.moveTo(0, h);
        for (let x = 0; x <= w; x += 20) {
          ctx.lineTo(x, d.y + Math.sin(x * d.freq + idx * 1.9) * d.amp);
        }
        ctx.lineTo(w, h);
        ctx.closePath();
        ctx.fillStyle = d.color;
        ctx.fill();
      });
      break;
    }

    case 'lantern_town': {
      ctx.fillStyle = '#07080D';
      ctx.fillRect(0, horizonY + 12, w, h - horizonY);
      for (let i = 0; i < 9; i++) {
        const bx = i * 155 - 20;
        const bw = 128;
        const bh = 85 + hash(i * 7) * 55;
        const by = horizonY - bh + 20;
        ctx.fillStyle = '#0B0B10';
        ctx.fillRect(bx + 12, by + 22, bw - 24, bh);
        ctx.fillStyle = hexToRgba(shot.accentColor, 0.55);
        ctx.fillRect(bx + bw / 2 - 14, horizonY - 34, 28, 36);
      }
      for (let i = 0; i < 16; i++) {
        const lx = hash(i * 31) * w;
        const ly =
          ((hash(i * 47) * h * 0.72 - t * (12 + hash(i) * 14)) % (h * 0.72) + h * 0.72) %
          (h * 0.72);
        const glow = ctx.createRadialGradient(lx, ly, 2, lx, ly, 22);
        glow.addColorStop(0, hexToRgba(shot.accentColor, 0.9));
        glow.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = glow;
        ctx.fillRect(lx - 22, ly - 22, 44, 44);
        ctx.fillStyle = '#FFF4D4';
        ctx.fillRect(lx - 4, ly - 6, 8, 11);
      }
      break;
    }
  }
}

function drawSubject(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  shot: ShotItem,
  t: number
) {
  const baseY = h * 0.75;
  ctx.save();
  switch (shot.subject) {
    case 'traveler': {
      const walkX = w * 0.45 + Math.sin(t * 0.35) * 14;
      const bob = Math.abs(Math.sin(t * 3.2)) * 4;
      const y = baseY - bob;
      ctx.fillStyle = '#050507';
      ctx.beginPath();
      ctx.arc(walkX, y - 62, 10, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(walkX - 10, y - 50);
      ctx.lineTo(walkX + 12, y - 50);
      ctx.lineTo(walkX + 20, y - 4);
      ctx.lineTo(walkX - 16, y - 4);
      ctx.closePath();
      ctx.fill();
      const lx = walkX + 22;
      const ly = y - 28;
      const lGlow = ctx.createRadialGradient(lx, ly, 2, lx, ly, 52);
      lGlow.addColorStop(0, hexToRgba(shot.accentColor, 0.85));
      lGlow.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = lGlow;
      ctx.fillRect(lx - 52, ly - 52, 104, 104);
      break;
    }
    case 'couple': {
      const cx = w * 0.5;
      ctx.fillStyle = '#050507';
      ctx.beginPath();
      ctx.arc(cx - 14, baseY - 64, 9.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillRect(cx - 22, baseY - 53, 16, 48);
      ctx.beginPath();
      ctx.arc(cx + 12, baseY - 58, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillRect(cx + 4, baseY - 48, 16, 43);
      break;
    }
    case 'boat': {
      const bx = w * 0.48 + Math.sin(t * 0.25) * 28;
      const by = h * 0.72 + Math.sin(t * 1.4) * 5;
      ctx.fillStyle = '#050507';
      ctx.beginPath();
      ctx.moveTo(bx - 55, by);
      ctx.lineTo(bx + 55, by);
      ctx.lineTo(bx + 38, by + 18);
      ctx.lineTo(bx - 40, by + 18);
      ctx.closePath();
      ctx.fill();
      break;
    }
    case 'astronaut': {
      const ax = w * 0.56 + Math.sin(t * 0.5) * 18;
      const ay = h * 0.46 + Math.cos(t * 0.7) * 14;
      ctx.fillStyle = '#18181B';
      ctx.beginPath();
      ctx.roundRect(ax - 12, ay - 24, 26, 40, 8);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(ax + 4, ay - 36, 15, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = hexToRgba(shot.accentColor, 0.8);
      ctx.beginPath();
      ctx.arc(ax + 8, ay - 36, 8, -0.7, 0.7);
      ctx.fill();
      break;
    }
    case 'lighthouse': {
      const lx = w * 0.74;
      const ly = h * 0.68;
      ctx.fillStyle = '#07080D';
      ctx.beginPath();
      ctx.moveTo(lx - 18, ly);
      ctx.lineTo(lx - 10, ly - 150);
      ctx.lineTo(lx + 10, ly - 150);
      ctx.lineTo(lx + 18, ly);
      ctx.closePath();
      ctx.fill();
      break;
    }
    case 'castle': {
      const cx = w * 0.62;
      const cy = h * 0.66;
      ctx.fillStyle = '#07070B';
      ctx.fillRect(cx - 65, cy - 85, 130, 95);
      ctx.fillRect(cx - 16, cy - 165, 32, 175);
      break;
    }
    case 'robot': {
      const rx = w * 0.48;
      ctx.fillStyle = '#0D0F16';
      ctx.beginPath();
      ctx.roundRect(rx - 18, baseY - 66, 36, 44, 8);
      ctx.fill();
      ctx.beginPath();
      ctx.roundRect(rx - 14, baseY - 94, 28, 24, 6);
      ctx.fill();
      ctx.fillStyle = hexToRgba(shot.accentColor, 0.9);
      ctx.fillRect(rx - 8, baseY - 85, 16, 4);
      break;
    }
    case 'birds': {
      ctx.strokeStyle = '#090B10';
      ctx.lineWidth = 2.4;
      for (let i = 0; i < 7; i++) {
        const bx = ((w * 0.25 + i * 38 + t * 32) % (w + 100)) - 50;
        const by = h * 0.28 + Math.abs(i - 3) * 16 + Math.sin(t * 2 + i) * 5;
        const flap = Math.sin(t * 6 + i * 0.7) * 6;
        ctx.beginPath();
        ctx.moveTo(bx - 12, by + flap);
        ctx.quadraticCurveTo(bx - 5, by - 6, bx, by);
        ctx.quadraticCurveTo(bx + 5, by - 6, bx + 12, by + flap);
        ctx.stroke();
      }
      break;
    }
    default:
      break;
  }
  ctx.restore();
}

function drawParticles(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  shot: ShotItem,
  t: number
) {
  if (shot.particles === 'none') return;
  ctx.save();
  switch (shot.particles) {
    case 'rain':
      ctx.strokeStyle = 'rgba(205, 225, 255, 0.28)';
      ctx.lineWidth = 1.2;
      for (let i = 0; i < 95; i++) {
        const x = (hash(i * 13) * w + t * 90) % w;
        const y = (hash(i * 29) * h + t * 620) % h;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x - 6, y + 22);
        ctx.stroke();
      }
      break;
    case 'snow':
      for (let i = 0; i < 70; i++) {
        const x = (hash(i * 17) * w + Math.sin(t + i) * 28 + w) % w;
        const y = (hash(i * 31) * h + t * (45 + hash(i) * 35)) % h;
        ctx.fillStyle = 'rgba(244, 244, 250, 0.65)';
        ctx.beginPath();
        ctx.arc(x, y, 2, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    case 'stars':
      for (let i = 0; i < 110; i++) {
        const x = hash(i * 19) * w;
        const y = hash(i * 23) * h * 0.72;
        const twinkle = 0.25 + 0.75 * Math.abs(Math.sin(t * 1.8 + i * 1.3));
        ctx.fillStyle = `rgba(255,255,255,${twinkle * 0.8})`;
        ctx.fillRect(x, y, 2, 2);
      }
      break;
    case 'embers':
      for (let i = 0; i < 55; i++) {
        const x = (hash(i * 11) * w + Math.sin(t * 1.5 + i) * 35 + w) % w;
        const y = h - ((hash(i * 37) * h + t * 75) % h);
        ctx.fillStyle = hexToRgba(shot.accentColor, 0.75);
        ctx.beginPath();
        ctx.arc(x, y, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    case 'fireflies':
      for (let i = 0; i < 36; i++) {
        const x = hash(i * 13) * w + Math.sin(t * 0.9 + i * 2) * 40;
        const y = h * 0.35 + hash(i * 41) * h * 0.52 + Math.cos(t * 1.1 + i) * 20;
        const alpha = 0.25 + 0.75 * Math.abs(Math.sin(t * 2.2 + i));
        const glow = ctx.createRadialGradient(x, y, 0.5, x, y, 12);
        glow.addColorStop(0, hexToRgba(shot.accentColor, alpha));
        glow.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = glow;
        ctx.fillRect(x - 12, y - 12, 24, 24);
      }
      break;
    case 'dust':
      for (let i = 0; i < 45; i++) {
        const x = (hash(i * 21) * w + t * 18) % w;
        const y = hash(i * 43) * h + Math.sin(t * 0.8 + i) * 14;
        ctx.fillStyle = hexToRgba(shot.accentColor, 0.28);
        ctx.beginPath();
        ctx.arc(x, y, 1.8, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
  }
  ctx.restore();
}

export function renderStudioFrame(
  ctx: CanvasRenderingContext2D,
  project: StudioProject,
  globalTimeSec: number,
  imageCache: Map<string, HTMLImageElement>,
  showSafeZone = false
) {
  const w = ctx.canvas.width;
  const h = ctx.canvas.height;
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = '#050507';
  ctx.fillRect(0, 0, w, h);

  if (project.shots.length === 0) return;

  let elapsed = 0;
  let activeIdx = project.shots.length - 1;
  let localTime = 0;
  for (let i = 0; i < project.shots.length; i++) {
    const dur = Math.max(1, project.shots[i].duration_sec);
    if (globalTimeSec <= elapsed + dur || i === project.shots.length - 1) {
      activeIdx = i;
      localTime = Math.max(0, globalTimeSec - elapsed);
      break;
    }
    elapsed += dur;
  }

  const shot = project.shots[activeIdx];
  const progress = Math.min(1, localTime / Math.max(1, shot.duration_sec));

  // Camera motion + angle framing
  let scale = shot.camera_angle === 'closeup' || shot.camera_angle === 'extreme_closeup' ? 1.18 : 1.0;
  let offsetX = 0;
  let offsetY = 0;
  switch (shot.camera_motion) {
    case 'zoom_in':
    case 'dolly_in':
      scale += progress * 0.16;
      break;
    case 'zoom_out':
      scale += 0.16 - progress * 0.16;
      break;
    case 'pan_left':
      scale += 0.12;
      offsetX = (0.5 - progress) * 65;
      break;
    case 'pan_right':
      scale += 0.12;
      offsetX = (progress - 0.5) * 65;
      break;
    case 'tilt_up':
      scale += 0.1;
      offsetY = (progress - 0.5) * 45;
      break;
    case 'parallax_drift':
      scale += 0.08 + progress * 0.06;
      offsetX = Math.sin(progress * Math.PI) * 18;
      break;
    default:
      break;
  }

  ctx.save();
  ctx.translate(w / 2 + offsetX, h / 2 + offsetY);
  ctx.scale(scale, scale);
  ctx.translate(-w / 2, -h / 2);

  const customImg = shot.customImageUrl ? imageCache.get(shot.customImageUrl) : undefined;
  if (customImg && customImg.complete && customImg.naturalWidth > 0) {
    const imgRatio = customImg.naturalWidth / customImg.naturalHeight;
    const canvasRatio = w / h;
    let dw = w;
    let dh = h;
    let dx = 0;
    let dy = 0;
    if (imgRatio > canvasRatio) {
      dw = h * imgRatio;
      dx = -(dw - w) / 2;
    } else {
      dh = w / imgRatio;
      dy = -(dh - h) / 2;
    }
    ctx.drawImage(customImg, dx, dy, dw, dh);
    ctx.fillStyle = hexToRgba(shot.skyTop, 0.18);
    ctx.fillRect(0, 0, w, h);
    drawParticles(ctx, w, h, shot, globalTimeSec);
  } else {
    drawSkyAndLight(ctx, w, h, shot, globalTimeSec);
    drawEnvironment(ctx, w, h, shot, globalTimeSec);
    drawSubject(ctx, w, h, shot, globalTimeSec);
    drawParticles(ctx, w, h, shot, globalTimeSec);
  }
  ctx.restore();

  // Vignette
  const vig = ctx.createRadialGradient(w / 2, h / 2, w * 0.25, w / 2, h / 2, w * 0.72);
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(1, 'rgba(0,0,0,0.58)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, w, h);

  if (project.filmGrain) {
    ctx.fillStyle = 'rgba(255,255,255,0.03)';
    const seed = Math.floor(globalTimeSec * 24);
    for (let i = 0; i < 140; i++) {
      ctx.fillRect(hash(seed + i * 7) * w, hash(seed * 3 + i * 11) * h, 2, 2);
    }
  }

  // Transition effect
  if (shot.transition === 'dissolve' || shot.transition === 'match_cut') {
    let fade = 0;
    if (localTime < 0.35) fade = 1 - localTime / 0.35;
    else if (shot.duration_sec - localTime < 0.35) fade = 1 - (shot.duration_sec - localTime) / 0.35;
    if (fade > 0) {
      ctx.fillStyle = `rgba(5,5,7,${Math.min(1, fade * 0.8)})`;
      ctx.fillRect(0, 0, w, h);
    }
  } else if (shot.transition === 'wipe' && localTime < 0.35) {
    const coverW = w * (1 - localTime / 0.35);
    ctx.fillStyle = '#050507';
    ctx.fillRect(w - coverW, 0, coverW, h);
  }

  // Opening title overlay in first 2.8s
  if (globalTimeSec < 2.8 && project.title) {
    const alpha = globalTimeSec > 2.2 ? Math.max(0, (2.8 - globalTimeSec) / 0.6) : 1;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = 'rgba(0,0,0,0.34)';
    ctx.fillRect(0, 0, w, h);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#FAFAFA';
    const titleSize = project.aspectRatio === '9:16' ? 38 : 48;
    ctx.font = `700 ${titleSize}px "Bricolage Grotesque", sans-serif`;
    ctx.fillText(project.title, w / 2, h * 0.44, w * 0.84);
    if (project.tagline) {
      ctx.fillStyle = '#E4E4E7';
      ctx.font = `400 ${Math.round(titleSize * 0.44)}px "Plus Jakarta Sans", sans-serif`;
      ctx.fillText(project.tagline, w / 2, h * 0.52, w * 0.8);
    }
    ctx.restore();
  }

  // Subtitles (supports Karaoke & Shorts large bold placement + Bilingual)
  const subPrimary = shot.subtitle_line || shot.narration;
  if (subPrimary && globalTimeSec >= 0.35) {
    ctx.save();
    const isShorts = project.mode === 'shorts' || project.aspectRatio === '9:16';
    const fontSize = isShorts ? 34 : 26;
    ctx.font = `700 ${fontSize}px "Plus Jakarta Sans", sans-serif`;
    const bottomPad = isShorts ? Math.round(h * 0.16) : 34;
    const lines = wrapText(ctx, subPrimary, w * 0.8).slice(0, 2);

    const scrimTop = h - bottomPad - lines.length * (fontSize + 10) - (shot.subtitle_secondary ? 40 : 24);
    const scrim = ctx.createLinearGradient(0, scrimTop, 0, h - bottomPad + 24);
    scrim.addColorStop(0, 'rgba(0,0,0,0)');
    scrim.addColorStop(1, 'rgba(0,0,0,0.78)');
    ctx.fillStyle = scrim;
    ctx.fillRect(0, scrimTop, w, h - bottomPad + 24 - scrimTop);

    ctx.textAlign = 'center';
    ctx.shadowColor = 'rgba(0,0,0,0.92)';
    ctx.shadowBlur = 10;

    if (project.karaokeSubtitles) {
      const allWords = subPrimary.split(/\s+/).filter(Boolean);
      const activeWordCount = Math.ceil(progress * allWords.length);
      let wordCursor = 0;
      lines.forEach((line, idx) => {
        const y = h - bottomPad - (lines.length - 1 - idx) * (fontSize + 10);
        const lineWords = line.split(/\s+/).filter(Boolean);
        const totalLineWidth = ctx.measureText(line).width;
        let xCursor = w / 2 - totalLineWidth / 2;
        ctx.textAlign = 'left';
        lineWords.forEach((lw) => {
          const isLit = wordCursor < activeWordCount;
          ctx.fillStyle = isLit ? '#F2B705' : '#FFFFFF';
          ctx.fillText(lw, xCursor, y);
          xCursor += ctx.measureText(`${lw} `).width;
          wordCursor++;
        });
      });
    } else {
      lines.forEach((line, idx) => {
        const y = h - bottomPad - (lines.length - 1 - idx) * (fontSize + 10);
        ctx.fillStyle = '#FFFFFF';
        ctx.fillText(line, w / 2, y);
      });
    }

    if (project.language === 'bilingual' && shot.subtitle_secondary) {
      ctx.textAlign = 'center';
      ctx.font = `500 ${Math.round(fontSize * 0.72)}px "Plus Jakarta Sans", sans-serif`;
      ctx.fillStyle = '#F2B705';
      ctx.fillText(shot.subtitle_secondary, w / 2, h - bottomPad + 26, w * 0.82);
    }
    ctx.restore();
  }

  // Optional Safe-Zone overlay for Shorts / YouTube UI clearance check
  if (showSafeZone) {
    ctx.save();
    ctx.strokeStyle = 'rgba(242, 183, 5, 0.7)';
    ctx.lineWidth = 2;
    ctx.setLineDash([8, 6]);
    const mx = Math.round(w * 0.08);
    const mt = Math.round(h * 0.08);
    const mb = project.aspectRatio === '9:16' ? Math.round(h * 0.22) : Math.round(h * 0.1);
    ctx.strokeRect(mx, mt, w - mx * 2, h - mt - mb);
    ctx.restore();
  }
}
