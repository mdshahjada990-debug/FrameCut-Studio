export type Language = 'bn' | 'en';

export type AspectRatio = '9:16' | '16:9' | '1:1' | '4:5';

export type TrackType = 'video' | 'overlay' | 'text' | 'audio';

export type TransitionType =
  | 'none'
  | 'dissolve'
  | 'dip-black'
  | 'slide-left'
  | 'slide-right'
  | 'zoom-in'
  | 'wipe'
  | 'flash';

export type TextAnimation = 'none' | 'fade' | 'pop' | 'slide-up';

export interface ColorGrading {
  presetId: string;
  brightness: number; // 50 - 150 (100 neutral)
  contrast: number; // 50 - 150 (100 neutral)
  saturation: number; // 0 - 200 (100 neutral)
  temperature: number; // -50 - 50 (0 neutral)
  vignette: number; // 0 - 100
  fade: number; // 0 - 40
  sharpness: number; // 0 - 50
  blur: number; // 0 - 12
  glslLutId?: string;
  glslLutIntensity?: number; // 0 - 100
}

export interface AudioEQ {
  volume: number; // 0 - 150 (%)
  fadeIn: number; // seconds
  fadeOut: number; // seconds
  bass: number; // -12 to +12 dB
  mid: number; // -12 to +12 dB
  treble: number; // -12 to +12 dB
  normalize: boolean;
  muted: boolean;
}

export interface TextOverlayStyle {
  text: string;
  fontSize: number; // relative px on 1080 base
  color: string;
  bgColor: string;
  bgOpacity: number; // 0 - 1
  yPercent: number; // 10 - 90
  animation: TextAnimation;
  fontWeight: 'medium' | 'bold';
}

export interface TimelineTrack {
  id: string;
  name: string;
  nameBn: string;
  type: TrackType;
  muted: boolean;
  hidden: boolean;
  locked: boolean;
}

export interface TimelineClip {
  id: string;
  trackId: string;
  mediaType: 'video' | 'image' | 'audio' | 'text';
  name: string;
  src: string; // URL, blob URL, or builtin://beat-*
  localAssetKey?: string; // IndexedDB key for local uploads
  startTime: number; // seconds on timeline
  duration: number; // seconds on timeline
  sourceStart: number; // trim in-point inside original media
  sourceDuration: number; // total original duration
  speed: number; // 0.25 - 4.0
  opacity: number; // 0 - 100
  scale: number; // 0.5 - 2.0
  offsetX: number; // -50 to 50 %
  offsetY: number; // -50 to 50 %
  kenBurns: 'none' | 'zoom-in' | 'zoom-out' | 'pan-right';
  transitionIn: TransitionType;
  transitionDuration: number; // 0.2 - 2.0 sec
  color: ColorGrading;
  audio: AudioEQ;
  textStyle?: TextOverlayStyle;
  waveformPeaks?: number[];
}

export interface MediaAsset {
  id: string;
  name: string;
  mediaType: 'video' | 'image' | 'audio';
  src: string;
  duration: number;
  aspectLabel: string;
  localAssetKey?: string;
  waveformPeaks?: number[];
}

export interface ExportSettings {
  resolution: '720p' | '1080p' | '2160p';
  fps: 24 | 30 | 60;
  format: 'webm' | 'mp4';
  bitrateMbps: number;
}

export interface VideoProject {
  id: string;
  title: string;
  aspectRatio: AspectRatio;
  fps: 24 | 30 | 60;
  autoSaveEnabled: boolean;
  lastDevice: string;
  tracks: TimelineTrack[];
  clips: TimelineClip[];
  exportPreset: ExportSettings;
  updatedAtMs: number;
}

export interface CloudProjectSummary {
  id: string;
  title: string;
  aspectRatio: AspectRatio;
  fps: number;
  clipsCount: number;
  lastDevice: string;
  updatedAtMs: number;
}

export interface AiVoiceArtist {
  id: string;
  name: string;
  nameBn: string;
  gender: 'female' | 'male';
  role: string;
  roleBn: string;
  prebuiltVoice: 'Kore' | 'Puck' | 'Charon' | 'Fenrir' | 'Zephyr';
  styleDirective: string;
  accentHex: string;
}

