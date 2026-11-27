import type { ExportSettings, VideoProject } from '../types/editor';
import { renderBuiltinBeatBuffer } from './audioEngine';
import { getAspectDimensions, getProjectDuration, renderTimelineFrame, StudioMediaCache } from './compositor';

export interface RenderProgress {
  percent: number;
  frame: number;
  totalFrames: number;
  phase: 'audio' | 'video' | 'finalizing';
}

export interface ExportResult {
  blob: Blob;
  file: File;
  url: string;
  mimeType: string;
  fileName: string;
  durationSec: number;
}

function selectBestMimeType(preferred: 'webm' | 'mp4'): { mimeType: string; ext: 'webm' | 'mp4' } {
  const mp4Candidates = [
    'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
    'video/mp4;codecs=avc1,mp4a',
    'video/mp4',
  ];
  const webmCandidates = [
    'video/webm;codecs=vp9,opus',
    'video/webm;codecs=vp8,opus',
    'video/webm',
  ];

  const list = preferred === 'mp4' ? [...mp4Candidates, ...webmCandidates] : [...webmCandidates, ...mp4Candidates];
  for (const type of list) {
    if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(type)) {
      return { mimeType: type, ext: type.startsWith('video/mp4') ? 'mp4' : 'webm' };
    }
  }
  return { mimeType: 'video/webm', ext: 'webm' };
}

async function mixTimelineAudioOffline(project: VideoProject, totalDuration: number): Promise<AudioBuffer | null> {
  const sampleRate = 44100;
  const length = Math.max(1, Math.ceil(totalDuration * sampleRate));
  const offline = new OfflineAudioContext(2, length, sampleRate);
  const mutedTrackIds = new Set(project.tracks.filter((tr) => tr.muted).map((tr) => tr.id));

  const audioClips = project.clips.filter(
    (c) =>
      (c.mediaType === 'audio' || (c.mediaType === 'video' && c.audio.volume > 0)) &&
      !c.audio.muted &&
      !mutedTrackIds.has(c.trackId)
  );

  if (audioClips.length === 0) return null;

  const masterComp = offline.createDynamicsCompressor();
  masterComp.connect(offline.destination);

  for (const clip of audioClips) {
    try {
      let buf: AudioBuffer;
      if (clip.src.startsWith('builtin://')) {
        buf = await renderBuiltinBeatBuffer(offline, clip.src.replace('builtin://', ''), Math.max(24, clip.duration + 2));
      } else if (clip.src) {
        const res = await fetch(clip.src);
        const arr = await res.arrayBuffer();
        buf = await offline.decodeAudioData(arr);
      } else {
        continue;
      }

      const srcNode = offline.createBufferSource();
      srcNode.buffer = buf;
      srcNode.playbackRate.value = clip.speed;

      const bass = offline.createBiquadFilter();
      bass.type = 'lowshelf';
      bass.frequency.value = 120;
      bass.gain.value = clip.audio.bass;

      const mid = offline.createBiquadFilter();
      mid.type = 'peaking';
      mid.frequency.value = 1000;
      mid.gain.value = clip.audio.mid;

      const treble = offline.createBiquadFilter();
      treble.type = 'highshelf';
      treble.frequency.value = 6000;
      treble.gain.value = clip.audio.treble;

      const gain = offline.createGain();
      const baseGain = (clip.audio.volume / 100) * (clip.audio.normalize ? 1.1 : 1.0);
      const startAt = Math.max(0, clip.startTime);
      const endAt = Math.min(totalDuration, clip.startTime + clip.duration);

      gain.gain.setValueAtTime(baseGain, startAt);
      if (clip.audio.fadeIn > 0) {
        gain.gain.setValueAtTime(0.001, startAt);
        gain.gain.linearRampToValueAtTime(baseGain, Math.min(endAt, startAt + clip.audio.fadeIn));
      }
      if (clip.audio.fadeOut > 0) {
        const fadeStart = Math.max(startAt, endAt - clip.audio.fadeOut);
        gain.gain.setValueAtTime(baseGain, fadeStart);
        gain.gain.linearRampToValueAtTime(0.001, endAt);
      }

      srcNode.connect(bass);
      bass.connect(mid);
      mid.connect(treble);
      treble.connect(gain);
      gain.connect(masterComp);

      srcNode.start(startAt, Math.min(buf.duration - 0.05, Math.max(0, clip.sourceStart)), Math.max(0.05, endAt - startAt) * clip.speed);
    } catch (err) {
      console.warn('Skipping unrenderable audio clip:', clip.name, err);
    }
  }

  return await offline.startRendering();
}

export async function renderProjectOffline(
  project: VideoProject,
  settings: ExportSettings,
  onProgress: (p: RenderProgress) => void,
  signal?: AbortSignal
): Promise<ExportResult> {
  const durationSec = getProjectDuration(project);
  const resHeight = settings.resolution === '2160p' ? 2160 : settings.resolution === '1080p' ? 1080 : 720;
  const { width, height } = getAspectDimensions(project.aspectRatio, resHeight);
  const fps = settings.fps;
  const totalFrames = Math.max(1, Math.ceil(durationSec * fps));

  onProgress({ percent: 4, frame: 0, totalFrames, phase: 'audio' });
  const mixedAudio = await mixTimelineAudioOffline(project, durationSec);
  if (signal?.aborted) throw new Error('Render cancelled');

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) throw new Error('Canvas 2D context unavailable.');

  const cache = new StudioMediaCache();
  // Preload image assets before recording loop
  await Promise.all(
    project.clips
      .filter((c) => c.mediaType === 'image' && c.src)
      .map(
        (c) =>
          new Promise<void>((resolve) => {
            const img = new Image();
            img.crossOrigin = 'anonymous';
            img.onload = () => resolve();
            img.onerror = () => resolve();
            img.src = c.src;
            cache.getImage(c.src);
          })
      )
  );

  const canvasStream = canvas.captureStream(fps);
  let audioCtx: AudioContext | null = null;
  let audioSource: AudioBufferSourceNode | null = null;

  if (mixedAudio) {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    audioCtx = new AudioCtx();
    const dest = audioCtx.createMediaStreamDestination();
    audioSource = audioCtx.createBufferSource();
    audioSource.buffer = mixedAudio;
    audioSource.connect(dest);
    dest.stream.getAudioTracks().forEach((tr) => canvasStream.addTrack(tr));
  }

  const { mimeType, ext } = selectBestMimeType(settings.format);
  const recorder = new MediaRecorder(canvasStream, {
    mimeType,
    videoBitsPerSecond: settings.bitrateMbps * 1_000_000,
    audioBitsPerSecond: 192_000,
  });

  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (e) => {
    if (e.data && e.data.size > 0) chunks.push(e.data);
  };

  const stoppedPromise = new Promise<void>((resolve) => {
    recorder.onstop = () => resolve();
  });

  recorder.start(250);
  if (audioSource) {
    audioSource.start(0);
  }

  const frameIntervalMs = 1000 / fps;
  for (let frame = 0; frame < totalFrames; frame++) {
    if (signal?.aborted) {
      recorder.stop();
      cache.dispose();
      audioCtx?.close().catch(() => {});
      throw new Error('Render cancelled');
    }

    const t = frame / fps;
    renderTimelineFrame(ctx, width, height, project, t, cache, {
      isPlaying: false,
      bypassColor: false,
      showSafeZone: false,
    });

    const pct = Math.min(96, Math.round(8 + (frame / totalFrames) * 88));
    if (frame % 3 === 0 || frame === totalFrames - 1) {
      onProgress({ percent: pct, frame: frame + 1, totalFrames, phase: 'video' });
    }

    await new Promise((r) => setTimeout(r, frameIntervalMs * 0.72));
  }

  onProgress({ percent: 98, frame: totalFrames, totalFrames, phase: 'finalizing' });
  recorder.stop();
  await stoppedPromise;

  if (audioSource) {
    try {
      audioSource.stop();
    } catch {
      // Ignore
    }
  }
  audioCtx?.close().catch(() => {});
  cache.dispose();

  const blob = new Blob(chunks, { type: mimeType });
  const safeBase = (project.title || 'framecut_export')
    .replace(/[^a-zA-Z0-9_\-\u0980-\u09FF]+/g, '_')
    .slice(0, 48);
  const fileName = `${safeBase}_${settings.resolution}.${ext}`;
  const file = new File([blob], fileName, { type: mimeType });
  const url = URL.createObjectURL(blob);

  onProgress({ percent: 100, frame: totalFrames, totalFrames, phase: 'finalizing' });

  return { blob, file, url, mimeType, fileName, durationSec };
}
