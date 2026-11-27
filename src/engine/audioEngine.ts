import type { TimelineClip, VideoProject } from '../types/editor';

export function extractPeaksFromBuffer(buffer: AudioBuffer, bars = 72): number[] {
  const data = buffer.getChannelData(0);
  const step = Math.max(1, Math.floor(data.length / bars));
  const peaks: number[] = [];
  for (let i = 0; i < bars; i++) {
    let max = 0;
    const start = i * step;
    const end = Math.min(data.length, start + step);
    for (let j = start; j < end; j += Math.max(1, Math.floor(step / 12))) {
      const val = Math.abs(data[j]);
      if (val > max) max = val;
    }
    peaks.push(Number(Math.min(1, Math.max(0.08, max)).toFixed(2)));
  }
  return peaks;
}

export async function renderBuiltinBeatBuffer(
  ctx: BaseAudioContext,
  beatId: string,
  durationSec = 28
): Promise<AudioBuffer> {
  const sampleRate = ctx.sampleRate || 44100;
  const totalSamples = Math.floor(sampleRate * durationSec);
  const buffer = ctx.createBuffer(2, totalSamples, sampleRate);
  const left = buffer.getChannelData(0);
  const right = buffer.getChannelData(1);

  const bpmMap: Record<string, number> = {
    'beat-lofi': 84,
    'beat-cinema': 96,
    'beat-reels': 118,
    'beat-acoustic': 102,
    'beat-piano': 76,
    'beat-synthwave': 124,
    'beat-corporate': 112,
    'beat-trap': 132,
    'beat-ambient': 70,
    'beat-folk': 92,
    'beat-epic': 128,
    'beat-jazz': 88,
  };
  const bpm = bpmMap[beatId] ?? 96;
  const beatDur = 60 / bpm;

  // Distinct harmonic progressions per track
  const chordsByTrack: Record<string, number[][]> = {
    'beat-lofi': [
      [261.63, 329.63, 392.0, 493.88],
      [220.0, 261.63, 329.63, 392.0],
      [174.61, 220.0, 261.63, 329.63],
      [196.0, 246.94, 293.66, 392.0],
    ],
    'beat-cinema': [
      [220.0, 261.63, 329.63],
      [174.61, 220.0, 261.63],
      [196.0, 246.94, 293.66],
      [164.81, 196.0, 246.94],
    ],
    'beat-reels': [
      [261.63, 329.63, 392.0],
      [196.0, 246.94, 392.0],
      [220.0, 261.63, 329.63],
      [174.61, 220.0, 349.23],
    ],
    'beat-acoustic': [
      [196.0, 246.94, 293.66, 392.0],
      [293.66, 369.99, 440.0, 587.33],
      [220.0, 261.63, 329.63, 440.0],
      [261.63, 329.63, 392.0, 523.25],
    ],
    'beat-piano': [
      [220.0, 261.63, 329.63, 440.0],
      [174.61, 220.0, 261.63, 349.23],
      [261.63, 329.63, 392.0, 523.25],
      [196.0, 246.94, 293.66, 392.0],
    ],
    'beat-synthwave': [
      [220.0, 261.63, 329.63],
      [174.61, 220.0, 261.63],
      [261.63, 329.63, 392.0],
      [196.0, 246.94, 392.0],
    ],
    'beat-corporate': [
      [261.63, 329.63, 392.0],
      [293.66, 349.23, 440.0],
      [220.0, 261.63, 329.63],
      [196.0, 246.94, 392.0],
    ],
    'beat-trap': [
      [146.83, 174.61, 220.0],
      [130.81, 164.81, 196.0],
      [116.54, 146.83, 174.61],
      [130.81, 164.81, 196.0],
    ],
    'beat-ambient': [
      [174.61, 220.0, 261.63, 329.63],
      [196.0, 246.94, 293.66, 392.0],
      [220.0, 261.63, 329.63, 440.0],
      [174.61, 220.0, 261.63, 349.23],
    ],
    'beat-folk': [
      [261.63, 293.66, 392.0, 440.0],
      [220.0, 261.63, 329.63, 392.0],
      [196.0, 220.0, 293.66, 392.0],
      [261.63, 329.63, 392.0, 523.25],
    ],
    'beat-epic': [
      [146.83, 220.0, 293.66],
      [116.54, 174.61, 233.08],
      [130.81, 196.0, 261.63],
      [164.81, 220.0, 329.63],
    ],
    'beat-jazz': [
      [261.63, 311.13, 392.0, 466.16],
      [174.61, 207.65, 261.63, 311.13],
      [196.0, 233.08, 293.66, 349.23],
      [233.08, 293.66, 349.23, 440.0],
    ],
  };

  const chords = chordsByTrack[beatId] ?? chordsByTrack['beat-cinema'];
  const isAmbient = beatId === 'beat-ambient' || beatId === 'beat-piano';
  const isHeavyBeat = beatId === 'beat-trap' || beatId === 'beat-epic' || beatId === 'beat-synthwave';
  const isPluck = beatId === 'beat-reels' || beatId === 'beat-acoustic' || beatId === 'beat-corporate' || beatId === 'beat-folk';

  for (let i = 0; i < totalSamples; i++) {
    const t = i / sampleRate;
    const beatIndex = Math.floor(t / beatDur);
    const beatPos = (t % beatDur) / beatDur;
    const subPos = (t % (beatDur * 0.5)) / (beatDur * 0.5);
    const chord = chords[Math.floor(beatIndex / 4) % chords.length];

    // Warm pad / piano / strings bed
    let pad = 0;
    const pianoDecay = beatId === 'beat-piano' ? Math.exp(-beatPos * 2.2) : 1;
    for (let k = 0; k < chord.length; k++) {
      const freq = chord[k];
      pad += Math.sin(2 * Math.PI * freq * t) * 0.068 * pianoDecay;
      if (k === 0) {
        pad += Math.sin(2 * Math.PI * freq * 0.5 * t) * 0.05;
      }
      if (beatId === 'beat-synthwave' || beatId === 'beat-epic') {
        pad += Math.sin(2 * Math.PI * freq * 2 * t) * 0.024;
      }
    }

    // Bass pulse / 808 sub
    let bass = 0;
    const rootFreq = chord[0] * 0.25;
    if (isHeavyBeat) {
      const bassEnv = Math.exp(-subPos * 3.5);
      bass = Math.sin(2 * Math.PI * rootFreq * t) * bassEnv * 0.28;
    } else if (!isAmbient) {
      bass = Math.sin(2 * Math.PI * rootFreq * t) * 0.14;
    }

    // Kick drum
    let kick = 0;
    const kickHit = isHeavyBeat ? beatIndex % 2 === 0 || (beatIndex % 4 === 3 && beatPos < 0.25) : beatIndex % 2 === 0;
    if (!isAmbient && kickHit && beatPos < 0.28) {
      const kEnv = Math.exp(-beatPos * 16);
      const kFreq = (beatId === 'beat-trap' ? 140 : 112) * Math.exp(-beatPos * 14) + 42;
      kick = Math.sin(2 * Math.PI * kFreq * (beatPos * beatDur)) * kEnv * (isHeavyBeat ? 0.4 : 0.3);
    }

    // Snare / Hi-hat texture
    let perc = 0;
    const pseudoNoise = Math.sin(i * 12.9898) * 43758.5453;
    const white = (pseudoNoise - Math.floor(pseudoNoise)) * 2 - 1;
    if (!isAmbient && beatIndex % 2 === 1 && beatPos < 0.14) {
      perc += white * Math.exp(-beatPos * 26) * (isHeavyBeat ? 0.16 : 0.1);
    }
    if ((beatId === 'beat-trap' || beatId === 'beat-reels' || beatId === 'beat-jazz') && subPos < 0.08) {
      perc += white * Math.exp(-subPos * 45) * 0.055;
    }

    // Melodic pluck / arpeggio / flute harmonic
    let melody = 0;
    if (isPluck || beatId === 'beat-synthwave' || beatId === 'beat-jazz') {
      const noteIdx = (beatIndex + Math.floor(beatPos * 2)) % chord.length;
      const noteFreq = chord[noteIdx] * (beatId === 'beat-folk' ? 2 : 1.5);
      const env = Math.exp(-subPos * (beatId === 'beat-acoustic' ? 7 : 9));
      melody = Math.sin(2 * Math.PI * noteFreq * t) * env * 0.13;
      if (beatId === 'beat-folk') {
        melody += Math.sin(2 * Math.PI * noteFreq * 2 * t) * env * 0.035;
      }
    }

    // Gentle fade-in and fade-out at buffer loop boundaries to avoid clicks
    const edgeFade = Math.min(1, t / 0.15, Math.max(0, (durationSec - t) / 0.25));
    const mixL = Math.tanh((pad + bass + kick + perc + melody * 0.9) * 0.88) * edgeFade;
    const mixR = Math.tanh((pad * 0.96 + bass + kick + perc * 0.9 + melody * 1.1) * 0.88) * edgeFade;
    left[i] = mixL;
    right[i] = mixR;
  }

  return buffer;
}

export class StudioAudioEngine {
  private ctx: AudioContext | null = null;
  private bufferCache = new Map<string, AudioBuffer>();
  private activeNodes: AudioBufferSourceNode[] = [];
  private previewNode: AudioBufferSourceNode | null = null;
  private analyser: AnalyserNode | null = null;
  private masterGain: GainNode | null = null;

  private ensureContext(): AudioContext {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      const compressor = this.ctx.createDynamicsCompressor();
      this.analyser = this.ctx.createAnalyser();
      this.analyser.fftSize = 256;
      this.masterGain.connect(compressor);
      compressor.connect(this.analyser);
      this.analyser.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  async loadAudioBuffer(src: string): Promise<AudioBuffer | null> {
    if (!src) return null;
    const cached = this.bufferCache.get(src);
    if (cached) return cached;
    const ctx = this.ensureContext();
    try {
      let buf: AudioBuffer;
      if (src.startsWith('builtin://')) {
        const beatId = src.replace('builtin://', '');
        buf = await renderBuiltinBeatBuffer(ctx, beatId, 36);
      } else {
        const res = await fetch(src);
        const arr = await res.arrayBuffer();
        buf = await ctx.decodeAudioData(arr);
      }
      this.bufferCache.set(src, buf);
      return buf;
    } catch (err) {
      console.warn('Audio decode failed for:', src, err);
      return null;
    }
  }

  stopPreview() {
    if (this.previewNode) {
      try {
        this.previewNode.stop();
        this.previewNode.disconnect();
      } catch {
        // Ignore already stopped
      }
      this.previewNode = null;
    }
  }

  async previewBuiltinTrack(src: string, onEnded?: () => void) {
    this.stopPreview();
    const buf = await this.loadAudioBuffer(src);
    if (!buf || !this.ctx || !this.masterGain) return;
    const node = this.ctx.createBufferSource();
    node.buffer = buf;
    const gain = this.ctx.createGain();
    gain.gain.value = 0.78;
    node.connect(gain);
    gain.connect(this.masterGain);
    node.onended = () => {
      if (this.previewNode === node) {
        this.previewNode = null;
      }
      onEnded?.();
    };
    node.start(0, 0, Math.min(12, buf.duration));
    this.previewNode = node;
  }

  async getWaveformForSrc(src: string): Promise<number[]> {
    const buf = await this.loadAudioBuffer(src);
    if (!buf) return [];
    return extractPeaksFromBuffer(buf, 72);
  }

  stopAll() {
    this.activeNodes.forEach((node) => {
      try {
        node.stop();
        node.disconnect();
      } catch {
        // Ignore already stopped
      }
    });
    this.activeNodes = [];
  }

  async startPlayback(project: VideoProject, startTime: number) {
    this.stopAll();
    const ctx = this.ensureContext();
    if (!this.masterGain) return;

    const mutedTrackIds = new Set(project.tracks.filter((tr) => tr.muted).map((tr) => tr.id));
    const audioClips = project.clips.filter(
      (c) =>
        (c.mediaType === 'audio' || (c.mediaType === 'video' && c.audio.volume > 0)) &&
        !c.audio.muted &&
        !mutedTrackIds.has(c.trackId) &&
        c.startTime + c.duration > startTime
    );

    for (const clip of audioClips) {
      await this.scheduleClipAudio(ctx, this.masterGain, clip, startTime);
    }
  }

  private async scheduleClipAudio(
    ctx: AudioContext,
    destination: AudioNode,
    clip: TimelineClip,
    playheadStart: number
  ) {
    const buf = await this.loadAudioBuffer(clip.src);
    if (!buf) return;

    const source = ctx.createBufferSource();
    source.buffer = buf;
    source.playbackRate.value = clip.speed;

    // 3-Band EQ
    const bassFilter = ctx.createBiquadFilter();
    bassFilter.type = 'lowshelf';
    bassFilter.frequency.value = 120;
    bassFilter.gain.value = clip.audio.bass;

    const midFilter = ctx.createBiquadFilter();
    midFilter.type = 'peaking';
    midFilter.frequency.value = 1000;
    midFilter.Q.value = 1;
    midFilter.gain.value = clip.audio.mid;

    const trebleFilter = ctx.createBiquadFilter();
    trebleFilter.type = 'highshelf';
    trebleFilter.frequency.value = 6000;
    trebleFilter.gain.value = clip.audio.treble;

    const gainNode = ctx.createGain();
    const baseGain = (clip.audio.volume / 100) * (clip.audio.normalize ? 1.1 : 1.0);

    const now = ctx.currentTime;
    const delaySec = Math.max(0, clip.startTime - playheadStart);
    const offsetInClip = Math.max(0, playheadStart - clip.startTime);
    const remainingDur = Math.max(0.05, clip.duration - offsetInClip);
    const mediaOffset = Math.min(buf.duration - 0.05, Math.max(0, clip.sourceStart + offsetInClip * clip.speed));

    const startAt = now + delaySec;
    const endAt = startAt + remainingDur;

    // Fade in / Fade out gain envelope
    gainNode.gain.setValueAtTime(baseGain, startAt);
    if (clip.audio.fadeIn > 0 && offsetInClip < clip.audio.fadeIn) {
      gainNode.gain.setValueAtTime(0.001, startAt);
      gainNode.gain.linearRampToValueAtTime(baseGain, startAt + (clip.audio.fadeIn - offsetInClip));
    }
    if (clip.audio.fadeOut > 0 && remainingDur > 0.1) {
      const fadeStart = Math.max(startAt, endAt - clip.audio.fadeOut);
      gainNode.gain.setValueAtTime(baseGain, fadeStart);
      gainNode.gain.linearRampToValueAtTime(0.001, endAt);
    }

    source.connect(bassFilter);
    bassFilter.connect(midFilter);
    midFilter.connect(trebleFilter);
    trebleFilter.connect(gainNode);
    gainNode.connect(destination);

    source.start(startAt, mediaOffset, remainingDur * clip.speed);
    this.activeNodes.push(source);
  }

  getMeterLevel(): number {
    if (!this.analyser) return 0;
    const data = new Uint8Array(this.analyser.frequencyBinCount);
    this.analyser.getByteTimeDomainData(data);
    let sum = 0;
    for (let i = 0; i < data.length; i++) {
      const v = (data[i] - 128) / 128;
      sum += v * v;
    }
    const rms = Math.sqrt(sum / data.length);
    return Math.min(1, rms * 2.8);
  }

  dispose() {
    this.stopAll();
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}
