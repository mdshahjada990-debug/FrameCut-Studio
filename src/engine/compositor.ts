import type { AspectRatio, ColorGrading, TimelineClip, VideoProject } from '../types/editor';
import { glslLutEngine } from './glslLut';

let scratchCanvas: HTMLCanvasElement | null = null;
function getScratchContext(w: number, h: number): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } | null {
  if (typeof document === 'undefined') return null;
  if (!scratchCanvas) {
    scratchCanvas = document.createElement('canvas');
  }
  if (scratchCanvas.width !== w || scratchCanvas.height !== h) {
    scratchCanvas.width = w;
    scratchCanvas.height = h;
  }
  const ctx = scratchCanvas.getContext('2d');
  if (!ctx) return null;
  ctx.clearRect(0, 0, w, h);
  return { canvas: scratchCanvas, ctx };
}

export function getAspectDimensions(
  aspectRatio: AspectRatio,
  targetHeightOrBase: 720 | 1080 | 2160 | 'preview' = 'preview'
): { width: number; height: number } {
  const base = targetHeightOrBase === 'preview' ? 720 : targetHeightOrBase;
  switch (aspectRatio) {
    case '9:16': {
      const w = Math.round((base * 9) / 16);
      return { width: w % 2 === 0 ? w : w + 1, height: base };
    }
    case '16:9': {
      const h = Math.round((base * 9) / 16);
      return { width: base === 720 ? 1280 : base === 1080 ? 1920 : 3840, height: h % 2 === 0 ? h : h + 1 };
    }
    case '1:1':
      return { width: base, height: base };
    case '4:5': {
      const w = Math.round((base * 4) / 5);
      return { width: w % 2 === 0 ? w : w + 1, height: base };
    }
  }
}

export class StudioMediaCache {
  private images = new Map<string, HTMLImageElement>();
  private videos = new Map<string, HTMLVideoElement>();
  private loading = new Set<string>();

  getImage(src: string): HTMLImageElement | null {
    if (!src) return null;
    const cached = this.images.get(src);
    if (cached && cached.complete && cached.naturalWidth > 0) return cached;
    if (!this.loading.has(src)) {
      this.loading.add(src);
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        this.images.set(src, img);
        this.loading.delete(src);
      };
      img.onerror = () => {
        this.loading.delete(src);
      };
      img.src = src;
    }
    return cached?.complete && cached.naturalWidth > 0 ? cached : null;
  }

  getVideo(src: string): HTMLVideoElement | null {
    if (!src) return null;
    let vid = this.videos.get(src);
    if (!vid) {
      vid = document.createElement('video');
      vid.crossOrigin = 'anonymous';
      vid.playsInline = true;
      vid.muted = true;
      vid.preload = 'auto';
      vid.src = src;
      this.videos.set(src, vid);
    }
    return vid;
  }

  syncVideoTime(src: string, mediaTime: number, isPlaying: boolean, playbackRate = 1): HTMLVideoElement | null {
    const vid = this.getVideo(src);
    if (!vid || vid.readyState < 2) return null;
    const target = Math.max(0, Math.min(mediaTime, vid.duration || mediaTime));
    if (Math.abs(vid.currentTime - target) > (isPlaying ? 0.25 : 0.04)) {
      try {
        vid.currentTime = target;
      } catch {
        // Ignore seek errors while buffering
      }
    }
    if (vid.playbackRate !== playbackRate) {
      vid.playbackRate = playbackRate;
    }
    if (isPlaying && vid.paused) {
      vid.play().catch(() => {});
    } else if (!isPlaying && !vid.paused) {
      vid.pause();
    }
    return vid;
  }

  pauseAllVideos() {
    this.videos.forEach((v) => {
      if (!v.paused) v.pause();
    });
  }

  dispose() {
    this.pauseAllVideos();
    this.videos.clear();
    this.images.clear();
    this.loading.clear();
  }
}

function drawCoverSource(
  ctx: CanvasRenderingContext2D,
  source: HTMLImageElement | HTMLVideoElement,
  w: number,
  h: number,
  clip: TimelineClip,
  localTime: number,
  extraScale = 1,
  extraX = 0,
  extraY = 0
) {
  const srcW = source instanceof HTMLVideoElement ? source.videoWidth : source.naturalWidth;
  const srcH = source instanceof HTMLVideoElement ? source.videoHeight : source.naturalHeight;
  if (!srcW || !srcH) return;

  const progress = clip.duration > 0 ? Math.min(1, Math.max(0, localTime / clip.duration)) : 0;
  let kbScale = 1;
  let kbX = 0;
  if (clip.kenBurns === 'zoom-in') {
    kbScale = 1 + progress * 0.12;
  } else if (clip.kenBurns === 'zoom-out') {
    kbScale = 1.12 - progress * 0.12;
  } else if (clip.kenBurns === 'pan-right') {
    kbScale = 1.1;
    kbX = (progress - 0.5) * w * 0.08;
  }

  const baseScale = Math.max(w / srcW, h / srcH) * clip.scale * kbScale * extraScale;
  const drawW = srcW * baseScale;
  const drawH = srcH * baseScale;
  const x = (w - drawW) / 2 + (clip.offsetX / 100) * w + kbX + extraX;
  const y = (h - drawH) / 2 + (clip.offsetY / 100) * h + extraY;

  ctx.drawImage(source, x, y, drawW, drawH);
}

function applyColorPost(ctx: CanvasRenderingContext2D, w: number, h: number, color: ColorGrading) {
  if (color.temperature !== 0) {
    ctx.save();
    if (color.temperature > 0) {
      ctx.fillStyle = `rgba(255, 162, 72, ${Math.min(0.26, (color.temperature / 50) * 0.22)})`;
      ctx.globalCompositeOperation = 'soft-light';
    } else {
      ctx.fillStyle = `rgba(72, 148, 255, ${Math.min(0.26, (Math.abs(color.temperature) / 50) * 0.22)})`;
      ctx.globalCompositeOperation = 'soft-light';
    }
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
  }

  if (color.fade > 0) {
    ctx.save();
    ctx.fillStyle = `rgba(24, 28, 38, ${Math.min(0.35, color.fade / 100)})`;
    ctx.globalCompositeOperation = 'lighten';
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
  }

  if (color.vignette > 0) {
    ctx.save();
    const grad = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.25, w / 2, h / 2, Math.max(w, h) * 0.72);
    grad.addColorStop(0, 'rgba(0,0,0,0)');
    grad.addColorStop(1, `rgba(0,0,0,${Math.min(0.82, (color.vignette / 100) * 0.85)})`);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
  }
}

function buildFilterString(color: ColorGrading, bypassColor: boolean): string {
  if (bypassColor) return 'none';
  const b = color.brightness / 100;
  const c = color.contrast / 100;
  const s = color.saturation / 100;
  const blurPx = color.blur > 0 ? ` blur(${color.blur.toFixed(1)}px)` : '';
  return `brightness(${b}) contrast(${c}) saturate(${s})${blurPx}`;
}

function drawClipVisual(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  clip: TimelineClip,
  currentTime: number,
  cache: StudioMediaCache,
  isPlaying: boolean,
  bypassColor: boolean,
  extraAlpha = 1,
  extraScale = 1,
  extraX = 0,
  extraY = 0
) {
  const localTime = Math.max(0, currentTime - clip.startTime);
  const mediaTime = clip.sourceStart + localTime * clip.speed;
  const source =
    clip.mediaType === 'video'
      ? cache.syncVideoTime(clip.src, mediaTime, isPlaying, clip.speed)
      : cache.getImage(clip.src);

  const lutId = clip.color.glslLutId ?? 'none';
  const lutIntensity = clip.color.glslLutIntensity ?? 100;
  const shouldUseGlsl = !bypassColor && lutId !== 'none' && lutIntensity > 0;

  if (shouldUseGlsl && source) {
    const scratch = getScratchContext(w, h);
    if (scratch) {
      scratch.ctx.save();
      scratch.ctx.filter = buildFilterString(clip.color, bypassColor);
      drawCoverSource(scratch.ctx, source, w, h, clip, localTime, extraScale, extraX, extraY);
      scratch.ctx.restore();

      const lutCanvas = glslLutEngine.processFrame(scratch.canvas, w, h, lutId, lutIntensity);
      if (lutCanvas) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, Math.min(1, (clip.opacity / 100) * extraAlpha));
        ctx.drawImage(lutCanvas, 0, 0, w, h);
        ctx.restore();
        applyColorPost(ctx, w, h, clip.color);
        return;
      }
    }
  }

  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, (clip.opacity / 100) * extraAlpha));
  ctx.filter = buildFilterString(clip.color, bypassColor);

  if (source) {
    drawCoverSource(ctx, source, w, h, clip, localTime, extraScale, extraX, extraY);
  } else {
    const grad = ctx.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, '#121622');
    grad.addColorStop(1, '#1e2433');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
  }
  ctx.restore();

  if (!bypassColor) {
    applyColorPost(ctx, w, h, clip.color);
  }
}

function wrapTextLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    const test = current ? `${current} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && current) {
      lines.push(current);
      current = word;
    } else {
      current = test;
    }
  }
  if (current) lines.push(current);
  return lines;
}

function drawTextOverlay(ctx: CanvasRenderingContext2D, w: number, h: number, clip: TimelineClip, currentTime: number) {
  if (!clip.textStyle || !clip.textStyle.text.trim()) return;
  const style = clip.textStyle;
  const localTime = Math.max(0, currentTime - clip.startTime);
  const animWindow = Math.min(0.45, clip.duration * 0.35);
  const progress = animWindow > 0 ? Math.min(1, localTime / animWindow) : 1;
  const eased = 1 - Math.pow(1 - progress, 3);

  let alpha = clip.opacity / 100;
  let scale = 1;
  let yShift = 0;

  if (style.animation === 'fade') {
    alpha *= eased;
  } else if (style.animation === 'pop') {
    alpha *= eased;
    scale = 0.8 + eased * 0.2;
  } else if (style.animation === 'slide-up') {
    alpha *= eased;
    yShift = (1 - eased) * (h * 0.045);
  }

  const fontPx = Math.round((style.fontSize / 1080) * Math.min(w, h) * 1.15);
  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
  ctx.font = `${style.fontWeight === 'bold' ? '700' : '500'} ${fontPx}px "Plus Jakarta Sans", "Hind Siliguri", sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const maxLineWidth = w * 0.84;
  const lines = wrapTextLines(ctx, style.text, maxLineWidth);
  const lineHeight = fontPx * 1.32;
  const totalTextHeight = lines.length * lineHeight;
  const centerX = w / 2;
  const centerY = (style.yPercent / 100) * h + yShift;

  ctx.translate(centerX, centerY);
  ctx.scale(scale, scale);

  const longestLine = Math.max(...lines.map((l) => ctx.measureText(l).width), 40);
  const padX = fontPx * 0.65;
  const padY = fontPx * 0.36;

  if (style.bgOpacity > 0) {
    ctx.save();
    ctx.globalAlpha *= style.bgOpacity;
    ctx.fillStyle = style.bgColor || '#090B0F';
    const boxW = longestLine + padX * 2;
    const boxH = totalTextHeight + padY * 1.6;
    const rx = Math.min(14, boxH * 0.24);
    ctx.beginPath();
    ctx.roundRect(-boxW / 2, -boxH / 2, boxW, boxH, rx);
    ctx.fill();
    ctx.restore();
  }

  ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
  ctx.shadowBlur = 12;
  ctx.shadowOffsetY = 2;
  ctx.fillStyle = style.color || '#F8FAFC';

  const startY = -((lines.length - 1) * lineHeight) / 2;
  lines.forEach((line, idx) => {
    ctx.fillText(line, 0, startY + idx * lineHeight);
  });

  ctx.restore();
}

export interface RenderFrameOptions {
  isPlaying?: boolean;
  bypassColor?: boolean;
  showSafeZone?: boolean;
}

export function getProjectDuration(project: VideoProject): number {
  let maxEnd = 0;
  for (const clip of project.clips) {
    maxEnd = Math.max(maxEnd, clip.startTime + clip.duration);
  }
  return Math.max(4, Number(maxEnd.toFixed(2)));
}

export function renderTimelineFrame(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  project: VideoProject,
  currentTime: number,
  cache: StudioMediaCache,
  options: RenderFrameOptions = {}
) {
  const { isPlaying = false, bypassColor = false, showSafeZone = false } = options;

  ctx.save();
  ctx.fillStyle = '#06070A';
  ctx.fillRect(0, 0, w, h);

  const trackMap = new Map(project.tracks.map((tr) => [tr.id, tr]));

  // 1. Primary Video Track (V1) with Transitions
  const v1Track = trackMap.get('v1');
  if (!v1Track?.hidden) {
    const v1Clips = project.clips
      .filter((c) => c.trackId === 'v1' && (c.mediaType === 'video' || c.mediaType === 'image'))
      .sort((a, b) => a.startTime - b.startTime);

    const activeIdx = v1Clips.findIndex((c) => currentTime >= c.startTime && currentTime < c.startTime + c.duration);
    const activeClip = activeIdx >= 0 ? v1Clips[activeIdx] : null;
    const prevClip = activeIdx > 0 ? v1Clips[activeIdx - 1] : null;

    if (activeClip) {
      const elapsedInClip = currentTime - activeClip.startTime;
      const transDur = activeClip.transitionIn !== 'none' ? Math.min(activeClip.transitionDuration, activeClip.duration * 0.6) : 0;

      if (transDur > 0 && elapsedInClip < transDur) {
        const p = Math.min(1, Math.max(0, elapsedInClip / transDur));
        const eased = 1 - Math.pow(1 - p, 2.5);

        switch (activeClip.transitionIn) {
          case 'dissolve':
            if (prevClip) {
              drawClipVisual(ctx, w, h, prevClip, currentTime, cache, false, bypassColor, 1);
            }
            drawClipVisual(ctx, w, h, activeClip, currentTime, cache, isPlaying, bypassColor, eased);
            break;

          case 'dip-black':
            if (p < 0.5 && prevClip) {
              drawClipVisual(ctx, w, h, prevClip, currentTime, cache, false, bypassColor, 1 - p * 2);
            } else {
              drawClipVisual(ctx, w, h, activeClip, currentTime, cache, isPlaying, bypassColor, Math.max(0, (p - 0.5) * 2));
            }
            break;

          case 'slide-left':
            if (prevClip) {
              drawClipVisual(ctx, w, h, prevClip, currentTime, cache, false, bypassColor, 1, 1, -eased * w, 0);
            }
            drawClipVisual(ctx, w, h, activeClip, currentTime, cache, isPlaying, bypassColor, 1, 1, (1 - eased) * w, 0);
            break;

          case 'slide-right':
            if (prevClip) {
              drawClipVisual(ctx, w, h, prevClip, currentTime, cache, false, bypassColor, 1, 1, eased * w, 0);
            }
            drawClipVisual(ctx, w, h, activeClip, currentTime, cache, isPlaying, bypassColor, 1, 1, -(1 - eased) * w, 0);
            break;

          case 'zoom-in':
            if (prevClip) {
              drawClipVisual(ctx, w, h, prevClip, currentTime, cache, false, bypassColor, 1 - eased, 1 + eased * 0.25);
            }
            drawClipVisual(ctx, w, h, activeClip, currentTime, cache, isPlaying, bypassColor, eased, 1.35 - eased * 0.35);
            break;

          case 'wipe':
            if (prevClip) {
              drawClipVisual(ctx, w, h, prevClip, currentTime, cache, false, bypassColor, 1);
            }
            ctx.save();
            ctx.beginPath();
            ctx.rect(0, 0, w * eased, h);
            ctx.clip();
            drawClipVisual(ctx, w, h, activeClip, currentTime, cache, isPlaying, bypassColor, 1);
            ctx.restore();
            break;

          case 'flash':
            drawClipVisual(ctx, w, h, activeClip, currentTime, cache, isPlaying, bypassColor, 1);
            ctx.save();
            ctx.fillStyle = `rgba(255, 255, 255, ${(1 - eased) * 0.85})`;
            ctx.fillRect(0, 0, w, h);
            ctx.restore();
            break;

          default:
            drawClipVisual(ctx, w, h, activeClip, currentTime, cache, isPlaying, bypassColor, 1);
        }
      } else {
        drawClipVisual(ctx, w, h, activeClip, currentTime, cache, isPlaying, bypassColor, 1);
      }
    }
  }

  // 2. Overlay / PiP Track (V2)
  const v2Track = trackMap.get('v2');
  if (!v2Track?.hidden) {
    const v2Clips = project.clips.filter(
      (c) => c.trackId === 'v2' && currentTime >= c.startTime && currentTime < c.startTime + c.duration
    );
    for (const pip of v2Clips) {
      const pipW = w * 0.42 * pip.scale;
      const pipH = h * 0.42 * pip.scale;
      const pipX = w * 0.54 + (pip.offsetX / 100) * w;
      const pipY = h * 0.08 + (pip.offsetY / 100) * h;

      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, pip.opacity / 100));
      ctx.beginPath();
      ctx.roundRect(pipX, pipY, pipW, pipH, 16);
      ctx.clip();

      const localTime = Math.max(0, currentTime - pip.startTime);
      const mediaTime = pip.sourceStart + localTime * pip.speed;
      const source =
        pip.mediaType === 'video'
          ? cache.syncVideoTime(pip.src, mediaTime, isPlaying, pip.speed)
          : cache.getImage(pip.src);
      if (source) {
        const srcW = source instanceof HTMLVideoElement ? source.videoWidth : source.naturalWidth;
        const srcH = source instanceof HTMLVideoElement ? source.videoHeight : source.naturalHeight;
        if (srcW && srcH) {
          const s = Math.max(pipW / srcW, pipH / srcH);
          const dw = srcW * s;
          const dh = srcH * s;
          const pipLutId = pip.color.glslLutId ?? 'none';
          const pipLutIntensity = pip.color.glslLutIntensity ?? 100;
          if (!bypassColor && pipLutId !== 'none' && pipLutIntensity > 0) {
            const iw = Math.max(2, Math.round(pipW));
            const ih = Math.max(2, Math.round(pipH));
            const scratch = getScratchContext(iw, ih);
            if (scratch) {
              scratch.ctx.save();
              scratch.ctx.filter = buildFilterString(pip.color, bypassColor);
              scratch.ctx.drawImage(source, (iw - dw) / 2, (ih - dh) / 2, dw, dh);
              scratch.ctx.restore();
              const lutCanvas = glslLutEngine.processFrame(scratch.canvas, iw, ih, pipLutId, pipLutIntensity);
              if (lutCanvas) {
                ctx.drawImage(lutCanvas, pipX, pipY, pipW, pipH);
              } else {
                ctx.filter = buildFilterString(pip.color, bypassColor);
                ctx.drawImage(source, pipX + (pipW - dw) / 2, pipY + (pipH - dh) / 2, dw, dh);
              }
            }
          } else {
            ctx.filter = buildFilterString(pip.color, bypassColor);
            ctx.drawImage(source, pipX + (pipW - dw) / 2, pipY + (pipH - dh) / 2, dw, dh);
          }
        }
      }
      ctx.restore();

      ctx.save();
      ctx.strokeStyle = 'rgba(255,255,255,0.28)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(pipX, pipY, pipW, pipH, 16);
      ctx.stroke();
      ctx.restore();
    }
  }

  // 3. Text & Captions Track (T1)
  const t1Track = trackMap.get('t1');
  if (!t1Track?.hidden) {
    const textClips = project.clips.filter(
      (c) => c.trackId === 't1' && c.mediaType === 'text' && currentTime >= c.startTime && currentTime < c.startTime + c.duration
    );
    for (const tc of textClips) {
      drawTextOverlay(ctx, w, h, tc, currentTime);
    }
  }

  // 4. Preview Safe Zone Guide (only in editor preview, never exported)
  if (showSafeZone) {
    ctx.save();
    ctx.strokeStyle = 'rgba(99, 102, 241, 0.55)';
    ctx.setLineDash([6, 6]);
    ctx.lineWidth = 1.5;
    const padX = w * 0.08;
    const padTop = h * 0.12;
    const padBottom = h * 0.2;
    ctx.strokeRect(padX, padTop, w - padX * 2, h - padTop - padBottom);
    ctx.restore();
  }

  ctx.restore();
}
