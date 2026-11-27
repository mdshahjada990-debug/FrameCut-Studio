import React, { useEffect, useRef, useState } from 'react';
import {
  AudioLines,
  Blend,
  Captions,
  Film,
  Mic,
  Music,
  Palette,
  Play,
  Plus,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Square,
  Type as TypeIcon,
  Upload,
  Volume2,
  Wand2,
  X,
} from 'lucide-react';
import { GLSL_LUTS, glslLutEngine } from '../engine/glslLut';
import { t } from '../lib/i18n';
import {
  AI_VOICE_ARTISTS,
  BUILTIN_AUDIO_TRACKS,
  type BuiltinMusicCategory,
  COLOR_PRESETS,
  DEFAULT_COLOR,
  SAMPLE_MEDIA_ASSETS,
  TRANSITION_PRESETS,
  TTS_LANGUAGES,
} from '../lib/presets';
import type {
  ColorGrading,
  Language,
  MediaAsset,
  TextAnimation,
  TimelineClip,
  TransitionType,
} from '../types/editor';

export type LeftTab = 'media' | 'ai' | 'filters' | 'color' | 'transitions' | 'audio' | 'text';

const GlslLutPreviewThumb: React.FC<{
  lutId: string;
  previewSrc: string;
  fallbackGradient: string;
}> = ({ lutId, previewSrc, fallbackGradient }) => {
  const thumbRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = thumbRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let cancelled = false;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (cancelled) return;
      const w = canvas.width;
      const h = canvas.height;
      const srcW = img.naturalWidth || w;
      const srcH = img.naturalHeight || h;
      const scale = Math.max(w / srcW, h / srcH);
      const dw = srcW * scale;
      const dh = srcH * scale;
      ctx.clearRect(0, 0, w, h);
      ctx.drawImage(img, (w - dw) / 2, (h - dh) / 2, dw, dh);
      if (lutId !== 'none') {
        const processed = glslLutEngine.processFrame(canvas, w, h, lutId, 100);
        if (processed) {
          ctx.clearRect(0, 0, w, h);
          ctx.drawImage(processed, 0, 0, w, h);
        }
      }
    };
    img.src = previewSrc;
    return () => {
      cancelled = true;
    };
  }, [lutId, previewSrc]);

  return (
    <div className={`relative h-12 w-full rounded overflow-hidden bg-gradient-to-r ${fallbackGradient}`}>
      <canvas ref={thumbRef} width={120} height={64} className="w-full h-full object-cover block" />
    </div>
  );
};

interface LeftToolPanelProps {
  activeTab: LeftTab;
  lang: Language;
  mediaLibrary: MediaAsset[];
  selectedClip: TimelineClip | null;
  aiBusy: string | null;
  aiMessage: string | null;
  onSelectTab: (tab: LeftTab) => void;
  onUploadFiles: (files: FileList) => void;
  onAddMediaToTimeline: (asset: MediaAsset, targetTrack?: 'v1' | 'v2' | 'a1' | 'a2') => void;
  onAddBuiltinAudio: (
    trackId: string,
    name: string,
    src: string,
    duration: number,
    replaceExisting?: boolean
  ) => void;
  previewingAudioSrc?: string | null;
  onTogglePreviewAudio?: (src: string) => void;
  onRecordVoiceoverComplete: (blob: Blob, durationSec: number) => void;
  onAddAiVoiceToTimeline: (blob: Blob, title: string, spokenText: string, addCaption: boolean) => Promise<void>;
  onAddTextOverlay: (text: string, animation: TextAnimation, color: string) => void;
  onUpdateClip: (clipId: string, patch: Partial<TimelineClip>) => void;
  onApplyColorToAll: (color: ColorGrading) => void;
  onApplyGlslLutToAll: (glslLutId: string, glslLutIntensity: number) => void;
  onRunAiAutoColor: (mood: string) => void;
  onRunAiAutoEdit: (goal: string) => void;
  onRunAiCaptions: (topic: string, style: string) => void;
  variant?: 'desktop' | 'drawer';
  onCloseDrawer?: () => void;
}

export const LeftToolPanel: React.FC<LeftToolPanelProps> = ({
  activeTab,
  lang,
  mediaLibrary,
  selectedClip,
  aiBusy,
  aiMessage,
  onSelectTab,
  onUploadFiles,
  onAddMediaToTimeline,
  onAddBuiltinAudio,
  previewingAudioSrc = null,
  onTogglePreviewAudio,
  onRecordVoiceoverComplete,
  onAddAiVoiceToTimeline,
  onAddTextOverlay,
  onUpdateClip,
  onApplyColorToAll,
  onApplyGlslLutToAll,
  onRunAiAutoColor,
  onRunAiAutoEdit,
  onRunAiCaptions,
  variant = 'desktop',
  onCloseDrawer,
}) => {
  const copy = t(lang);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [colorMood, setColorMood] = useState('Balanced Cinematic');
  const [editGoal, setEditGoal] = useState('Viral Reels Beat-Sync');
  const [captionTopic, setCaptionTopic] = useState('');
  const [newText, setNewText] = useState(lang === 'bn' ? 'নতুন ক্যাপশন' : 'New Kinetic Title');
  const [newTextAnim, setNewTextAnim] = useState<TextAnimation>('slide-up');
  const [newTextColor, setNewTextColor] = useState('#F8FAFC');

  // Microphone voiceover recording
  const [isRecording, setIsRecording] = useState(false);
  const [recSeconds, setRecSeconds] = useState(0);
  const recRef = useRef<MediaRecorder | null>(null);
  const recTimerRef = useRef<number | null>(null);
  const recStartRef = useRef<number>(0);

  // Free Background Music Library filters
  const [musicCategory, setMusicCategory] = useState<'all' | BuiltinMusicCategory>('all');
  const [musicQuery, setMusicQuery] = useState('');
  const [replaceBgm, setReplaceBgm] = useState(true);

  // AI Text-to-Voice (Multilingual, 12 Voice Artists)
  const [ttsScript, setTtsScript] = useState(
    lang === 'bn'
      ? 'শহরের বৃষ্টি ভেজা সন্ধ্যায় প্রতিটি গল্প নতুন করে শুরু হয়।'
      : 'Every frame holds a story waiting to come alive.'
  );
  const [ttsLang, setTtsLang] = useState('auto');
  const [ttsCustomLang, setTtsCustomLang] = useState('');
  const [ttsTranslate, setTtsTranslate] = useState(false);
  const [ttsArtistId, setTtsArtistId] = useState(AI_VOICE_ARTISTS[0].id);
  const [ttsStyle, setTtsStyle] = useState('Natural');
  const [ttsAddCaption, setTtsAddCaption] = useState(true);
  const [ttsBusy, setTtsBusy] = useState(false);
  const [ttsError, setTtsError] = useState<string | null>(null);
  const [ttsPreview, setTtsPreview] = useState<{
    url: string;
    blob: Blob;
    title: string;
    spokenText: string;
  } | null>(null);

  useEffect(() => {
    return () => {
      if (ttsPreview?.url) {
        URL.revokeObjectURL(ttsPreview.url);
      }
    };
  }, [ttsPreview]);

  const handleGenerateAiVoice = async () => {
    const cleanScript = ttsScript.trim();
    if (!cleanScript) return;
    const artist = AI_VOICE_ARTISTS.find((a) => a.id === ttsArtistId) ?? AI_VOICE_ARTISTS[0];
    const resolvedLanguage =
      ttsLang === 'custom' ? ttsCustomLang.trim() || 'auto' : ttsLang;

    setTtsBusy(true);
    setTtsError(null);
    try {
      const res = await fetch('/api/ai/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: cleanScript,
          prebuiltVoice: artist.prebuiltVoice,
          artistStyle: artist.styleDirective,
          deliveryStyle: ttsStyle,
          targetLanguage: resolvedLanguage,
          translateToLanguage: ttsLang !== 'auto' && ttsTranslate,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Voice generation failed.');
      }

      const binStr = atob(data.audioBase64);
      const bytes = new Uint8Array(binStr.length);
      for (let i = 0; i < binStr.length; i++) {
        bytes[i] = binStr.charCodeAt(i);
      }
      const blob = new Blob([bytes], { type: data.mimeType || 'audio/wav' });
      if (ttsPreview?.url) {
        URL.revokeObjectURL(ttsPreview.url);
      }
      const previewUrl = URL.createObjectURL(blob);
      const artistDisplay = lang === 'bn' ? artist.nameBn : artist.name;
      const clipTitle = `AI: ${artistDisplay}`;
      const spokenText = String(data.spokenText || cleanScript);

      setTtsPreview({ url: previewUrl, blob, title: clipTitle, spokenText });
      await onAddAiVoiceToTimeline(blob, clipTitle, spokenText, ttsAddCaption);
    } catch (err) {
      setTtsError((err as Error).message);
    } finally {
      setTtsBusy(false);
    }
  };

  const startVoiceRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      const chunks: BlobPart[] = [];
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunks.push(e.data);
      };
      recorder.onstop = () => {
        stream.getTracks().forEach((tr) => tr.stop());
        const dur = Math.max(1, (Date.now() - recStartRef.current) / 1000);
        const blob = new Blob(chunks, { type: recorder.mimeType || 'audio/webm' });
        onRecordVoiceoverComplete(blob, dur);
        setIsRecording(false);
        setRecSeconds(0);
      };
      recStartRef.current = Date.now();
      recorder.start();
      recRef.current = recorder;
      setIsRecording(true);
      recTimerRef.current = window.setInterval(() => {
        setRecSeconds(Math.floor((Date.now() - recStartRef.current) / 1000));
      }, 250);
    } catch (err) {
      console.error('Microphone access denied:', err);
    }
  };

  const stopVoiceRecording = () => {
    if (recTimerRef.current) {
      clearInterval(recTimerRef.current);
      recTimerRef.current = null;
    }
    if (recRef.current && recRef.current.state !== 'inactive') {
      recRef.current.stop();
    }
  };

  const tabs: { id: LeftTab; icon: React.ReactNode; label: string }[] = [
    { id: 'media', icon: <Film className="w-4 h-4" />, label: copy.tabs.media },
    { id: 'ai', icon: <Wand2 className="w-4 h-4" />, label: copy.tabs.ai },
    { id: 'filters', icon: <SlidersHorizontal className="w-4 h-4" />, label: copy.tabs.filters },
    { id: 'color', icon: <Palette className="w-4 h-4" />, label: copy.tabs.color },
    { id: 'transitions', icon: <Blend className="w-4 h-4" />, label: copy.tabs.transitions },
    { id: 'audio', icon: <AudioLines className="w-4 h-4" />, label: copy.tabs.audio },
    { id: 'text', icon: <TypeIcon className="w-4 h-4" />, label: copy.tabs.text },
  ];

  const activeColor = selectedClip?.color ?? DEFAULT_COLOR;

  const updateColorField = (patch: Partial<ColorGrading>) => {
    if (!selectedClip) return;
    onUpdateClip(selectedClip.id, {
      color: { ...selectedClip.color, ...patch },
    });
  };

  const updateAudioField = (patch: Partial<TimelineClip['audio']>) => {
    if (!selectedClip) return;
    onUpdateClip(selectedClip.id, {
      audio: { ...selectedClip.audio, ...patch },
    });
  };

  const isDrawer = variant === 'drawer';

  return (
    <aside
      className={
        isDrawer
          ? 'flex flex-col w-full h-full bg-[#11141B] min-h-0'
          : 'flex h-full border-r border-[#1D2230] bg-[#11141B] shrink-0'
      }
    >
      {/* Vertical Icon Rail (Desktop only) */}
      {!isDrawer && (
        <nav className="w-[70px] border-r border-[#1D2230] bg-[#0D1016] flex flex-col items-center py-3 gap-1.5 shrink-0">
          {tabs.map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onSelectTab(tab.id)}
                className={`w-14 py-2.5 px-1 rounded-lg flex flex-col items-center justify-center gap-1 transition-colors ${
                  isActive
                    ? 'bg-indigo-600/20 text-indigo-300 border border-indigo-500/40'
                    : 'text-slate-400 hover:text-slate-200 hover:bg-[#171B24] border border-transparent'
                }`}
              >
                {tab.icon}
                <span className="text-[10px] font-medium leading-tight text-center line-clamp-1">
                  {tab.label}
                </span>
              </button>
            );
          })}
        </nav>
      )}

      {/* Active Tool Drawer */}
      <div className={isDrawer ? 'w-full flex-1 flex flex-col min-w-0 min-h-0 overflow-hidden' : 'w-72 flex flex-col min-w-0 overflow-hidden'}>
        <div className="h-11 px-4 border-b border-[#1D2230] flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <h2 className="text-xs font-semibold text-slate-200 truncate">
              {tabs.find((x) => x.id === activeTab)?.label}
            </h2>
            {selectedClip && (
              <span className="text-[11px] font-mono-tabular text-slate-400 truncate max-w-[130px]">
                · {selectedClip.name}
              </span>
            )}
          </div>
          {isDrawer && onCloseDrawer && (
            <button
              type="button"
              onClick={onCloseDrawer}
              className="p-2 -mr-2 rounded-lg text-slate-400 hover:text-white hover:bg-[#1A1F2C] min-w-[40px] min-h-[40px] flex items-center justify-center shrink-0"
              aria-label="Close"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-5">
          {/* TAB 1: MEDIA */}
          {activeTab === 'media' && (
            <>
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept="video/*,audio/*,image/*"
                className="hidden"
                onChange={(e) => {
                  if (e.target.files && e.target.files.length > 0) {
                    onUploadFiles(e.target.files);
                    e.target.value = '';
                  }
                }}
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="w-full py-4 px-3 rounded-lg border border-dashed border-[#2E364A] bg-[#151923] hover:border-indigo-500/70 hover:bg-[#191E2B] transition-colors flex flex-col items-center gap-2 text-center"
              >
                <Upload className="w-5 h-5 text-indigo-400" />
                <span className="text-xs font-medium text-slate-200">{copy.mediaPanel.uploadBtn}</span>
                <span className="text-[11px] text-slate-400 leading-snug">{copy.mediaPanel.uploadHint}</span>
              </button>

              {mediaLibrary.length > 0 && (
                <div className="space-y-2.5">
                  <div className="text-xs font-medium text-slate-300">
                    {lang === 'bn' ? 'আপলোড করা মিডিয়া' : 'Imported Media'}
                  </div>
                  <div className={isDrawer ? 'grid grid-cols-2 sm:grid-cols-3 gap-2' : 'grid grid-cols-2 gap-2'}>
                    {mediaLibrary.map((asset) => (
                      <div
                        key={asset.id}
                        className="group rounded-lg bg-[#161A23] border border-[#232938] overflow-hidden flex flex-col"
                      >
                        <div className="h-20 bg-[#0D1016] relative overflow-hidden flex items-center justify-center">
                          {asset.mediaType === 'image' ? (
                            <img
                              src={asset.src}
                              alt={asset.name}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover"
                            />
                          ) : asset.mediaType === 'video' ? (
                            <video src={asset.src} muted className="w-full h-full object-cover" />
                          ) : (
                            <AudioLines className="w-6 h-6 text-indigo-400" />
                          )}
                          <span className="absolute bottom-1 right-1 px-1.5 py-0.5 text-[10px] font-mono-tabular bg-black/75 text-slate-200 rounded">
                            {asset.duration.toFixed(1)}s
                          </span>
                        </div>
                        <div className="p-2 space-y-1.5">
                          <div className="text-[11px] font-medium text-slate-200 truncate">{asset.name}</div>
                          <div className="flex gap-1">
                            <button
                              type="button"
                              onClick={() =>
                                onAddMediaToTimeline(
                                  asset,
                                  asset.mediaType === 'audio' ? 'a1' : 'v1'
                                )
                              }
                              className="flex-1 py-1 text-[11px] font-medium bg-indigo-600 hover:bg-indigo-500 text-white rounded transition-colors"
                            >
                              + {copy.mediaPanel.addToTimeline}
                            </button>
                            {asset.mediaType !== 'audio' && (
                              <button
                                type="button"
                                onClick={() => onAddMediaToTimeline(asset, 'v2')}
                                className="px-1.5 py-1 text-[10px] bg-[#222836] hover:bg-[#2B3345] text-slate-200 rounded transition-colors"
                                title={copy.mediaPanel.pipOverlay}
                              >
                                V2
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="space-y-2.5">
                <div className="text-xs font-medium text-slate-300">{copy.mediaPanel.sampleTitle}</div>
                <div className={isDrawer ? 'grid grid-cols-2 sm:grid-cols-3 gap-2' : 'grid grid-cols-2 gap-2'}>
                  {SAMPLE_MEDIA_ASSETS.map((asset) => (
                    <div
                      key={asset.id}
                      className="rounded-lg bg-[#161A23] border border-[#232938] overflow-hidden flex flex-col"
                    >
                      <div className="h-24 bg-[#0D1016] relative overflow-hidden">
                        <img
                          src={asset.src}
                          alt={asset.name}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                        <span className="absolute bottom-1 right-1 px-1.5 py-0.5 text-[10px] font-mono-tabular bg-black/75 text-slate-200 rounded">
                          {asset.aspectLabel} · {asset.duration}s
                        </span>
                      </div>
                      <div className="p-2 space-y-1.5">
                        <div className="text-[11px] font-medium text-slate-200 truncate">{asset.name}</div>
                        <div className="flex gap-1">
                          <button
                            type="button"
                            onClick={() => onAddMediaToTimeline(asset, 'v1')}
                            className="flex-1 py-1 text-[11px] font-medium bg-[#202636] hover:bg-indigo-600 text-slate-100 rounded transition-colors"
                          >
                            + V1
                          </button>
                          <button
                            type="button"
                            onClick={() => onAddMediaToTimeline(asset, 'v2')}
                            className="px-2 py-1 text-[11px] bg-[#202636] hover:bg-indigo-600 text-slate-200 rounded transition-colors"
                            title={copy.mediaPanel.pipOverlay}
                          >
                            + V2
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}

          {/* TAB 2: AI STUDIO */}
          {activeTab === 'ai' && (
            <div className="space-y-5">
              {aiMessage && (
                <div className="p-3 rounded-lg bg-indigo-950/40 border border-indigo-500/40 text-xs text-indigo-200 leading-relaxed">
                  {aiMessage}
                </div>
              )}

              {/* AI Auto-Color Correction */}
              <div className="space-y-2.5 pb-4 border-b border-[#1D2230]">
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-100">
                  <Palette className="w-3.5 h-3.5 text-indigo-400" />
                  <span>{copy.aiPanel.autoColorTitle}</span>
                </div>
                <p className="text-[11px] text-slate-400 leading-relaxed">{copy.aiPanel.autoColorDesc}</p>
                <select
                  value={colorMood}
                  onChange={(e) => setColorMood(e.target.value)}
                  className="w-full bg-[#171C26] border border-[#242B3B] rounded-md px-2.5 py-1.5 text-xs text-slate-200"
                >
                  <option value="Balanced Cinematic">Balanced Cinematic</option>
                  <option value="Warm Golden Film">Warm Golden Film</option>
                  <option value="Crisp High-Contrast Commercial">Crisp Commercial</option>
                  <option value="Moody Teal & Orange">Moody Teal & Orange</option>
                </select>
                <button
                  type="button"
                  disabled={Boolean(aiBusy)}
                  onClick={() => onRunAiAutoColor(colorMood)}
                  className="w-full py-2 px-3 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-xs font-medium text-white transition-colors"
                >
                  {aiBusy === 'color' ? copy.aiPanel.analyzing : copy.aiPanel.runAutoColor}
                </button>
              </div>

              {/* AI Auto-Edit Director */}
              <div className="space-y-2.5 pb-4 border-b border-[#1D2230]">
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-100">
                  <Wand2 className="w-3.5 h-3.5 text-indigo-400" />
                  <span>{copy.aiPanel.autoEditTitle}</span>
                </div>
                <p className="text-[11px] text-slate-400 leading-relaxed">{copy.aiPanel.autoEditDesc}</p>
                <select
                  value={editGoal}
                  onChange={(e) => setEditGoal(e.target.value)}
                  className="w-full bg-[#171C26] border border-[#242B3B] rounded-md px-2.5 py-1.5 text-xs text-slate-200"
                >
                  <option value="Viral Reels Beat-Sync">Viral Reels Beat-Sync</option>
                  <option value="Cinematic Documentary Story">Cinematic Story</option>
                  <option value="Fast Dynamic Vlog Montage">Fast Vlog Cut</option>
                  <option value="Clean Product Showcase">Product Showcase</option>
                </select>
                <button
                  type="button"
                  disabled={Boolean(aiBusy)}
                  onClick={() => onRunAiAutoEdit(editGoal)}
                  className="w-full py-2 px-3 rounded-lg bg-[#1C2230] hover:bg-indigo-600 border border-[#2C354A] disabled:opacity-50 text-xs font-medium text-slate-100 transition-colors"
                >
                  {aiBusy === 'edit' ? copy.aiPanel.analyzing : copy.aiPanel.runAutoEdit}
                </button>
              </div>

              {/* AI Auto-Captions */}
              <div className="space-y-2.5 pb-4 border-b border-[#1D2230]">
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-100">
                  <Captions className="w-3.5 h-3.5 text-indigo-400" />
                  <span>{copy.aiPanel.captionTitle}</span>
                </div>
                <input
                  type="text"
                  value={captionTopic}
                  onChange={(e) => setCaptionTopic(e.target.value)}
                  placeholder={copy.aiPanel.captionTopicPlaceholder}
                  className="w-full bg-[#171C26] border border-[#242B3B] rounded-md px-2.5 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-indigo-500"
                />
                <button
                  type="button"
                  disabled={Boolean(aiBusy)}
                  onClick={() => onRunAiCaptions(captionTopic, 'punchy')}
                  className="w-full py-2 px-3 rounded-lg bg-[#1C2230] hover:bg-indigo-600 border border-[#2C354A] disabled:opacity-50 text-xs font-medium text-slate-100 transition-colors"
                >
                  {aiBusy === 'captions' ? copy.aiPanel.analyzing : copy.aiPanel.generateCaptions}
                </button>
              </div>

              {/* AI Text-to-Voice Shortcut */}
              <div className="space-y-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-100">
                  <Volume2 className="w-3.5 h-3.5 text-indigo-400" />
                  <span>{copy.audioPanel.ttsTitle}</span>
                </div>
                <p className="text-[11px] text-slate-400 leading-relaxed">{copy.audioPanel.ttsSubtitle}</p>
                <button
                  type="button"
                  onClick={() => onSelectTab('audio')}
                  className="w-full py-2 px-3 rounded-lg bg-[#1C2230] hover:bg-indigo-600 border border-[#2C354A] text-xs font-medium text-slate-100 transition-colors"
                >
                  {lang === 'bn' ? 'এআই ভয়েস স্টুডিও খুলুন (১২টি কণ্ঠ)' : 'Open AI Voice Studio (12 Voices)'}
                </button>
              </div>
            </div>
          )}

          {/* TAB 3: FILTERS (GLSL 3D COLOR LUTs) */}
          {activeTab === 'filters' && (() => {
            const isVisualClip = Boolean(
              selectedClip && (selectedClip.mediaType === 'video' || selectedClip.mediaType === 'image')
            );
            const activeLutId = activeColor.glslLutId ?? 'none';
            const activeLutIntensity = activeColor.glslLutIntensity ?? 100;
            const previewSrc =
              selectedClip?.mediaType === 'image' && selectedClip.src
                ? selectedClip.src
                : SAMPLE_MEDIA_ASSETS[0].src;

            return (
              <div className="space-y-4">
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-200">{copy.filtersPanel.title}</span>
                    {isVisualClip && activeLutId !== 'none' && (
                      <button
                        type="button"
                        onClick={() => updateColorField({ glslLutId: 'none', glslLutIntensity: 100 })}
                        className="flex items-center gap-1 text-[11px] text-slate-400 hover:text-white"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>{copy.filtersPanel.resetLut}</span>
                      </button>
                    )}
                  </div>
                  <p className="text-[11px] text-slate-400 leading-relaxed">{copy.filtersPanel.subtitle}</p>
                  <div className="text-[11px] font-mono-tabular text-slate-500">
                    {copy.filtersPanel.shaderSpec}
                  </div>
                </div>

                {!isVisualClip && (
                  <div className="p-3 rounded-lg bg-[#161A23] border border-[#232938] text-xs text-slate-300 leading-relaxed">
                    {copy.filtersPanel.selectClipHint}
                  </div>
                )}

                {isVisualClip && (
                  <label className="block space-y-1.5 pb-3 border-b border-[#1D2230]">
                    <div className="flex justify-between text-xs text-slate-400">
                      <span>{copy.filtersPanel.intensity}</span>
                      <span className="font-mono-tabular text-slate-200">{activeLutIntensity}%</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={1}
                      value={activeLutIntensity}
                      onChange={(e) => updateColorField({ glslLutIntensity: Number(e.target.value) })}
                      className="w-full studio-slider"
                    />
                  </label>
                )}

                <div className={isDrawer ? 'grid grid-cols-2 sm:grid-cols-3 gap-2' : 'grid grid-cols-2 gap-2'}>
                  {GLSL_LUTS.map((lut) => {
                    const isSelected = activeLutId === lut.id;
                    return (
                      <button
                        key={lut.id}
                        type="button"
                        disabled={!isVisualClip}
                        onClick={() =>
                          updateColorField({
                            glslLutId: lut.id,
                            glslLutIntensity: lut.id === 'none' ? 100 : activeLutIntensity || 100,
                          })
                        }
                        className={`p-2 rounded-lg border text-left transition-colors disabled:opacity-40 ${
                          isSelected
                            ? 'bg-indigo-600/20 border-indigo-500 text-white'
                            : 'bg-[#161A23] border-[#232938] text-slate-300 hover:border-slate-600'
                        }`}
                      >
                        <GlslLutPreviewThumb
                          lutId={lut.id}
                          previewSrc={previewSrc}
                          fallbackGradient={lut.swatch}
                        />
                        <div className="mt-1.5 text-[11px] font-medium truncate">
                          {lang === 'bn' ? lut.labelBn : lut.label}
                        </div>
                        <div className="text-[10px] text-slate-500 truncate">{lut.category}</div>
                      </button>
                    );
                  })}
                </div>

                {isVisualClip && (
                  <button
                    type="button"
                    onClick={() => onApplyGlslLutToAll(activeLutId, activeLutIntensity)}
                    className="w-full py-2 px-3 rounded-lg bg-[#1A1F2C] hover:bg-[#242B3C] border border-[#283044] text-xs font-medium text-slate-200 transition-colors"
                  >
                    {copy.filtersPanel.applyAll}
                  </button>
                )}
              </div>
            );
          })()}

          {/* TAB 4: COLOR & LUTS */}
          {activeTab === 'color' && (
            <div className="space-y-5">
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-200">{copy.colorPanel.presetsTitle}</span>
                  {selectedClip && (
                    <button
                      type="button"
                      onClick={() => updateColorField({ ...DEFAULT_COLOR })}
                      className="flex items-center gap-1 text-[11px] text-slate-400 hover:text-white"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>{copy.colorPanel.resetColor}</span>
                    </button>
                  )}
                </div>
                <div className={isDrawer ? 'grid grid-cols-2 sm:grid-cols-3 gap-2' : 'grid grid-cols-2 gap-2'}>
                  {COLOR_PRESETS.map((preset) => {
                    const isSelected = activeColor.presetId === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        disabled={!selectedClip}
                        onClick={() => updateColorField({ ...preset.values })}
                        className={`p-2 rounded-lg border text-left transition-colors disabled:opacity-40 ${
                          isSelected
                            ? 'bg-indigo-600/20 border-indigo-500 text-white'
                            : 'bg-[#161A23] border-[#232938] text-slate-300 hover:border-slate-600'
                        }`}
                      >
                        <div className={`h-6 w-full rounded bg-gradient-to-r ${preset.swatch} mb-1.5`} />
                        <div className="text-[11px] font-medium truncate">
                          {lang === 'bn' ? preset.labelBn : preset.label}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-3 pt-4 border-t border-[#1D2230]">
                <div className="text-xs font-semibold text-slate-200">{copy.colorPanel.adjustmentsTitle}</div>
                {(
                  [
                    { key: 'brightness', label: copy.colorPanel.brightness, min: 50, max: 150, unit: '%' },
                    { key: 'contrast', label: copy.colorPanel.contrast, min: 50, max: 150, unit: '%' },
                    { key: 'saturation', label: copy.colorPanel.saturation, min: 0, max: 200, unit: '%' },
                    { key: 'temperature', label: copy.colorPanel.temperature, min: -50, max: 50, unit: '' },
                    { key: 'vignette', label: copy.colorPanel.vignette, min: 0, max: 100, unit: '%' },
                    { key: 'fade', label: copy.colorPanel.fade, min: 0, max: 40, unit: '%' },
                    { key: 'blur', label: copy.colorPanel.blur, min: 0, max: 10, unit: 'px' },
                  ] as const
                ).map((slider) => (
                  <label key={slider.key} className="block space-y-1">
                    <div className="flex justify-between text-xs text-slate-400">
                      <span>{slider.label}</span>
                      <span className="font-mono-tabular text-slate-200">
                        {activeColor[slider.key]}
                        {slider.unit}
                      </span>
                    </div>
                    <input
                      type="range"
                      disabled={!selectedClip}
                      min={slider.min}
                      max={slider.max}
                      step={slider.key === 'blur' ? 0.5 : 1}
                      value={activeColor[slider.key]}
                      onChange={(e) => updateColorField({ [slider.key]: Number(e.target.value) })}
                      className="w-full studio-slider disabled:opacity-40"
                    />
                  </label>
                ))}

                {selectedClip && (
                  <button
                    type="button"
                    onClick={() => onApplyColorToAll(activeColor)}
                    className="w-full py-2 px-3 rounded-lg bg-[#1A1F2C] hover:bg-[#242B3C] border border-[#283044] text-xs font-medium text-slate-200 transition-colors"
                  >
                    {copy.colorPanel.applyAll}
                  </button>
                )}
              </div>
            </div>
          )}

          {/* TAB 4: TRANSITIONS */}
          {activeTab === 'transitions' && (
            <div className="space-y-4">
              <p className="text-xs text-slate-400 leading-relaxed">{copy.transitionsPanel.hint}</p>

              <div className="grid grid-cols-2 gap-2">
                {TRANSITION_PRESETS.map((tr) => {
                  const isActive = selectedClip?.transitionIn === tr.id;
                  return (
                    <button
                      key={tr.id}
                      type="button"
                      disabled={!selectedClip || (selectedClip.mediaType !== 'video' && selectedClip.mediaType !== 'image')}
                      onClick={() =>
                        selectedClip &&
                        onUpdateClip(selectedClip.id, { transitionIn: tr.id as TransitionType })
                      }
                      className={`p-3 rounded-lg border text-left transition-colors disabled:opacity-40 ${
                        isActive
                          ? 'bg-indigo-600/20 border-indigo-500 text-white'
                          : 'bg-[#161A23] border-[#232938] text-slate-300 hover:border-slate-600'
                      }`}
                    >
                      <div className="text-xs font-medium">{lang === 'bn' ? tr.labelBn : tr.label}</div>
                    </button>
                  );
                })}
              </div>

              {selectedClip && (selectedClip.mediaType === 'video' || selectedClip.mediaType === 'image') && (
                <label className="block space-y-1.5 pt-3 border-t border-[#1D2230]">
                  <div className="flex justify-between text-xs text-slate-400">
                    <span>{copy.transitionsPanel.duration}</span>
                    <span className="font-mono-tabular text-slate-200">
                      {selectedClip.transitionDuration.toFixed(1)}s
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.2}
                    max={2.0}
                    step={0.1}
                    value={selectedClip.transitionDuration}
                    onChange={(e) =>
                      onUpdateClip(selectedClip.id, { transitionDuration: Number(e.target.value) })
                    }
                    className="w-full studio-slider"
                  />
                </label>
              )}
            </div>
          )}

          {/* TAB 6: AUDIO & VOICE */}
          {activeTab === 'audio' && (
            <div className="space-y-5">
              {/* AI Text-to-Voice Studio (Any Language + 12 Voice Artists) */}
              <div className="space-y-3 pb-4 border-b border-[#1D2230]">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 text-xs font-semibold text-slate-100">
                    <Sparkles className="w-3.5 h-3.5 text-indigo-400" />
                    <span>{copy.audioPanel.ttsTitle}</span>
                  </div>
                  <p className="text-[11px] text-slate-400 leading-relaxed">
                    {copy.audioPanel.ttsSubtitle}
                  </p>
                </div>

                <textarea
                  rows={3}
                  maxLength={1500}
                  value={ttsScript}
                  onChange={(e) => setTtsScript(e.target.value)}
                  placeholder={copy.audioPanel.ttsTextPlaceholder}
                  className="w-full bg-[#171C26] border border-[#242B3B] rounded-lg px-2.5 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-indigo-500"
                />

                {/* Language Selection */}
                <div className="space-y-1.5">
                  <label className="block space-y-1">
                    <span className="text-[11px] text-slate-400">{copy.audioPanel.ttsLanguageLabel}</span>
                    <select
                      value={ttsLang}
                      onChange={(e) => setTtsLang(e.target.value)}
                      className="w-full bg-[#171C26] border border-[#242B3B] rounded-md px-2.5 py-1.5 text-xs text-slate-200 focus:outline-none focus:border-indigo-500"
                    >
                      {TTS_LANGUAGES.map((l) => (
                        <option key={l.id} value={l.id}>
                          {lang === 'bn' ? l.labelBn : l.label}
                        </option>
                      ))}
                    </select>
                  </label>

                  {ttsLang === 'custom' && (
                    <input
                      type="text"
                      value={ttsCustomLang}
                      onChange={(e) => setTtsCustomLang(e.target.value)}
                      placeholder={copy.audioPanel.ttsCustomLangPlaceholder}
                      className="w-full bg-[#171C26] border border-[#242B3B] rounded-md px-2.5 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-indigo-500"
                    />
                  )}

                  {ttsLang !== 'auto' && (
                    <label className="flex items-center gap-2 pt-0.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={ttsTranslate}
                        onChange={(e) => setTtsTranslate(e.target.checked)}
                        className="rounded border-[#2D3548] bg-[#161A23] text-indigo-600"
                      />
                      <span className="text-[11px] text-slate-300 leading-tight">
                        {copy.audioPanel.ttsTranslateToggle}
                      </span>
                    </label>
                  )}
                </div>

                {/* 12 Voice Artists Picker */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-slate-400">{copy.audioPanel.ttsArtistLabel}</span>
                    <span className="font-mono-tabular text-indigo-300">
                      {AI_VOICE_ARTISTS.length} {lang === 'bn' ? 'আর্টিস্ট' : 'Artists'}
                    </span>
                  </div>
                  <div
                    className={
                      isDrawer
                        ? 'grid grid-cols-2 sm:grid-cols-3 gap-1.5 max-h-48 overflow-y-auto pr-0.5'
                        : 'grid grid-cols-2 gap-1.5 max-h-48 overflow-y-auto pr-0.5'
                    }
                  >
                    {AI_VOICE_ARTISTS.map((artist) => {
                      const active = ttsArtistId === artist.id;
                      return (
                        <button
                          key={artist.id}
                          type="button"
                          onClick={() => setTtsArtistId(artist.id)}
                          className={`p-2 rounded-lg border text-left transition-colors ${
                            active
                              ? 'bg-indigo-600/20 border-indigo-500 text-white'
                              : 'bg-[#161A23] border-[#232938] text-slate-300 hover:border-slate-600'
                          }`}
                        >
                          <div className="flex items-center gap-1.5">
                            <span
                              className="w-2 h-2 rounded-full shrink-0"
                              style={{ backgroundColor: artist.accentHex }}
                            />
                            <span className="text-[11px] font-semibold truncate">
                              {lang === 'bn' ? artist.nameBn : artist.name}
                            </span>
                          </div>
                          <div className="text-[10px] text-slate-400 truncate mt-0.5">
                            {lang === 'bn' ? artist.roleBn : artist.role}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Delivery Style & Caption Sync */}
                <div className="space-y-2">
                  <label className="block space-y-1">
                    <span className="text-[11px] text-slate-400">{copy.audioPanel.ttsStyleLabel}</span>
                    <select
                      value={ttsStyle}
                      onChange={(e) => setTtsStyle(e.target.value)}
                      className="w-full bg-[#171C26] border border-[#242B3B] rounded-md px-2.5 py-1.5 text-xs text-slate-200 focus:outline-none focus:border-indigo-500"
                    >
                      <option value="Natural">Natural / স্বাভাবিক</option>
                      <option value="Energetic Viral Reels">Energetic Reels / রিলস হাইপ</option>
                      <option value="Dramatic Cinematic Narration">Cinematic Drama / সিনেম্যাটিক</option>
                      <option value="Calm & Soothing">Calm & Soothing / শান্ত</option>
                      <option value="Broadcast News Anchor">News Anchor / সংবাদ উপস্থাপনা</option>
                    </select>
                  </label>

                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={ttsAddCaption}
                      onChange={(e) => setTtsAddCaption(e.target.checked)}
                      className="rounded border-[#2D3548] bg-[#161A23] text-indigo-600"
                    />
                    <span className="text-[11px] text-slate-300">{copy.audioPanel.ttsAddCaptionToggle}</span>
                  </label>
                </div>

                {ttsError && (
                  <div className="p-2.5 rounded-lg bg-red-950/50 border border-red-800/60 text-[11px] text-red-200">
                    {ttsError}
                  </div>
                )}

                <button
                  type="button"
                  disabled={ttsBusy || !ttsScript.trim()}
                  onClick={handleGenerateAiVoice}
                  className="w-full py-2.5 px-3 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-xs font-semibold text-white flex items-center justify-center gap-2 transition-colors"
                >
                  <Volume2 className="w-4 h-4" />
                  <span>{ttsBusy ? copy.audioPanel.ttsGenerating : copy.audioPanel.ttsGenerateBtn}</span>
                </button>

                {ttsPreview && (
                  <div className="p-2.5 rounded-lg bg-[#151923] border border-[#242C3D] space-y-2">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-medium text-indigo-300">{copy.audioPanel.ttsPreviewLabel}</span>
                      <span className="text-slate-400 truncate max-w-[120px]">{ttsPreview.title}</span>
                    </div>
                    <audio controls src={ttsPreview.url} className="w-full h-8" />
                    <p className="text-[10px] text-slate-400 line-clamp-2 leading-relaxed">
                      {ttsPreview.spokenText}
                    </p>
                    <button
                      type="button"
                      onClick={() =>
                        onAddAiVoiceToTimeline(
                          ttsPreview.blob,
                          ttsPreview.title,
                          ttsPreview.spokenText,
                          ttsAddCaption
                        )
                      }
                      className="w-full py-1.5 px-2.5 rounded bg-[#202636] hover:bg-indigo-600 text-[11px] font-medium text-slate-100 transition-colors"
                    >
                      + {copy.audioPanel.ttsAddAgainBtn}
                    </button>
                  </div>
                )}
              </div>

              {/* Free Royalty-Free Background Music Library */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-200">
                    <Music className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                    <span>{copy.audioPanel.builtInTitle}</span>
                  </div>
                  <span className="text-[11px] font-mono-tabular text-slate-400 shrink-0">
                    {BUILTIN_AUDIO_TRACKS.length}
                  </span>
                </div>

                <input
                  type="text"
                  value={musicQuery}
                  onChange={(e) => setMusicQuery(e.target.value)}
                  placeholder={copy.audioPanel.musicSearchPlaceholder}
                  className="w-full bg-[#171C26] border border-[#242B3B] rounded-md px-2.5 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-indigo-500"
                />

                <div className="flex items-center gap-1 overflow-x-auto no-scrollbar pb-0.5">
                  {(
                    [
                      { id: 'all', label: lang === 'bn' ? 'সব' : 'All' },
                      { id: 'reels', label: lang === 'bn' ? 'রিলস' : 'Reels' },
                      { id: 'cinematic', label: lang === 'bn' ? 'সিনেমা' : 'Cinema' },
                      { id: 'vlog', label: lang === 'bn' ? 'ভ্লগ' : 'Vlog' },
                      { id: 'chill', label: lang === 'bn' ? 'চিল' : 'Chill' },
                      { id: 'action', label: lang === 'bn' ? 'অ্যাকশন' : 'Action' },
                    ] as const
                  ).map((cat) => (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setMusicCategory(cat.id)}
                      className={`px-2 py-1 rounded text-[11px] font-medium whitespace-nowrap shrink-0 transition-colors ${
                        musicCategory === cat.id
                          ? 'bg-indigo-600 text-white'
                          : 'bg-[#161A23] text-slate-400 hover:text-slate-200 border border-[#232938]'
                      }`}
                    >
                      {cat.label}
                    </button>
                  ))}
                </div>

                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={replaceBgm}
                    onChange={(e) => setReplaceBgm(e.target.checked)}
                    className="rounded border-[#2D3548] bg-[#161A23] text-indigo-600"
                  />
                  <span className="text-[11px] text-slate-300">
                    {lang === 'bn'
                      ? 'বর্তমান ব্যাকগ্রাউন্ড মিউজিক বদলে ০ সেকেন্ডে সেট করুন'
                      : 'Replace current A1 background music from 0s'}
                  </span>
                </label>

                <div className="space-y-1.5 max-h-64 overflow-y-auto pr-0.5">
                  {BUILTIN_AUDIO_TRACKS.filter((track) => {
                    const catMatch = musicCategory === 'all' || track.category === musicCategory;
                    const q = musicQuery.trim().toLowerCase();
                    const textMatch =
                      !q ||
                      track.name.toLowerCase().includes(q) ||
                      track.nameBn.toLowerCase().includes(q) ||
                      track.mood.toLowerCase().includes(q);
                    return catMatch && textMatch;
                  }).map((track) => {
                    const isPreviewing = previewingAudioSrc === track.src;
                    return (
                      <div
                        key={track.id}
                        className="p-2 rounded-lg bg-[#161A23] border border-[#232938] flex items-center justify-between gap-2"
                      >
                        {onTogglePreviewAudio && (
                          <button
                            type="button"
                            onClick={() => onTogglePreviewAudio(track.src)}
                            className={`w-7 h-7 rounded-md flex items-center justify-center shrink-0 transition-colors ${
                              isPreviewing
                                ? 'bg-emerald-500 text-white'
                                : 'bg-[#202636] hover:bg-[#2A3246] text-slate-200'
                            }`}
                            title={isPreviewing ? 'Stop Preview' : 'Preview Track'}
                          >
                            {isPreviewing ? (
                              <Square className="w-3 h-3 fill-current" />
                            ) : (
                              <Play className="w-3 h-3 fill-current ml-0.5" />
                            )}
                          </button>
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-medium text-slate-200 truncate">
                            {lang === 'bn' ? track.nameBn : track.name}
                          </div>
                          <div className="text-[10px] font-mono-tabular text-slate-400 truncate">
                            {track.bpm} BPM · {track.duration}s · {lang === 'bn' ? track.moodBn : track.mood}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            onAddBuiltinAudio(
                              track.id,
                              lang === 'bn' ? track.nameBn : track.name,
                              track.src,
                              track.duration,
                              replaceBgm
                            )
                          }
                          className="px-2 py-1.5 rounded-md bg-indigo-600 hover:bg-indigo-500 text-[11px] font-medium text-white shrink-0 flex items-center gap-1"
                          title="Add to A1"
                        >
                          <Plus className="w-3 h-3" />
                          <span>A1</span>
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Voiceover Recorder */}
              <div className="space-y-2 pt-4 border-t border-[#1D2230]">
                <div className="text-xs font-semibold text-slate-200">{copy.audioPanel.voiceoverTitle}</div>
                {!isRecording ? (
                  <button
                    type="button"
                    onClick={startVoiceRecording}
                    className="w-full py-2.5 px-3 rounded-lg bg-[#1A1F2C] hover:bg-[#232A3C] border border-[#2B3347] text-xs font-medium text-slate-100 flex items-center justify-center gap-2 transition-colors"
                  >
                    <Mic className="w-4 h-4 text-rose-400" />
                    <span>{copy.audioPanel.startRec}</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={stopVoiceRecording}
                    className="w-full py-2.5 px-3 rounded-lg bg-rose-600 hover:bg-rose-500 text-xs font-medium text-white flex items-center justify-center gap-2 transition-colors"
                  >
                    <Square className="w-3.5 h-3.5 fill-current" />
                    <span>
                      {copy.audioPanel.stopRec} ({recSeconds}s)
                    </span>
                  </button>
                )}
              </div>

              {/* 3-Band EQ for Selected Audio/Video Clip */}
              {selectedClip && (selectedClip.mediaType === 'audio' || selectedClip.mediaType === 'video') && (
                <div className="space-y-3 pt-4 border-t border-[#1D2230]">
                  <div className="text-xs font-semibold text-slate-200">{copy.audioPanel.eqTitle}</div>

                  {(
                    [
                      { key: 'bass', label: copy.audioPanel.bass },
                      { key: 'mid', label: copy.audioPanel.mid },
                      { key: 'treble', label: copy.audioPanel.treble },
                    ] as const
                  ).map((band) => (
                    <label key={band.key} className="block space-y-1">
                      <div className="flex justify-between text-xs text-slate-400">
                        <span>{band.label}</span>
                        <span className="font-mono-tabular text-slate-200">
                          {selectedClip.audio[band.key] > 0 ? '+' : ''}
                          {selectedClip.audio[band.key]} dB
                        </span>
                      </div>
                      <input
                        type="range"
                        min={-12}
                        max={12}
                        step={1}
                        value={selectedClip.audio[band.key]}
                        onChange={(e) => updateAudioField({ [band.key]: Number(e.target.value) })}
                        className="w-full studio-slider"
                      />
                    </label>
                  ))}

                  <label className="flex items-center justify-between pt-1 cursor-pointer">
                    <span className="text-xs text-slate-300">{copy.audioPanel.normalize}</span>
                    <input
                      type="checkbox"
                      checked={selectedClip.audio.normalize}
                      onChange={(e) => updateAudioField({ normalize: e.target.checked })}
                      className="rounded border-[#2D3548] bg-[#161A23] text-indigo-600"
                    />
                  </label>
                </div>
              )}
            </div>
          )}

          {/* TAB 6: TEXT */}
          {activeTab === 'text' && (
            <div className="space-y-4">
              <div className="text-xs font-semibold text-slate-200">{copy.textPanel.addTitle}</div>
              <textarea
                rows={3}
                value={newText}
                onChange={(e) => setNewText(e.target.value)}
                placeholder={copy.textPanel.placeholder}
                className="w-full bg-[#171C26] border border-[#242B3B] rounded-lg px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-indigo-500"
              />

              <div className="space-y-1.5">
                <span className="text-xs text-slate-400">{copy.textPanel.animation}</span>
                <div className="grid grid-cols-2 gap-1.5">
                  {(['none', 'fade', 'pop', 'slide-up'] as const).map((anim) => (
                    <button
                      key={anim}
                      type="button"
                      onClick={() => setNewTextAnim(anim)}
                      className={`py-1.5 px-2 text-xs rounded-md border ${
                        newTextAnim === anim
                          ? 'bg-indigo-600/20 border-indigo-500 text-indigo-200'
                          : 'bg-[#161A23] border-[#232938] text-slate-400'
                      }`}
                    >
                      {anim}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <span className="text-xs text-slate-400">{lang === 'bn' ? 'রং' : 'Color'}</span>
                <div className="flex items-center gap-2">
                  {['#F8FAFC', '#FDE047', '#38BDF8', '#FB7185', '#34D399'].map((col) => (
                    <button
                      key={col}
                      type="button"
                      onClick={() => setNewTextColor(col)}
                      className={`w-6 h-6 rounded-full border-2 ${
                        newTextColor === col ? 'border-white scale-110' : 'border-transparent'
                      }`}
                      style={{ backgroundColor: col }}
                      aria-label={col}
                    />
                  ))}
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  if (newText.trim()) {
                    onAddTextOverlay(newText.trim(), newTextAnim, newTextColor);
                  }
                }}
                className="w-full py-2.5 px-3 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-xs font-medium text-white transition-colors"
              >
                + {copy.textPanel.addBtn}
              </button>
            </div>
          )}
        </div>
      </div>
    </aside>
  );
};
