import React, { useEffect, useRef, useState } from 'react';
import { Check, Copy, Download, Share2, Sparkles, Video, X } from 'lucide-react';
import { getAspectDimensions } from '../engine/compositor';
import { renderProjectOffline, type ExportResult, type RenderProgress } from '../engine/offlineExporter';
import { t } from '../lib/i18n';
import type { AspectRatio, ExportSettings, Language, VideoProject } from '../types/editor';

interface ExportModalProps {
  project: VideoProject;
  lang: Language;
  onClose: () => void;
  onUpdateSettings: (settings: ExportSettings, aspectRatio?: AspectRatio) => void;
}

const SOCIAL_PRESETS: {
  id: string;
  label: string;
  aspect: AspectRatio;
  resolution: ExportSettings['resolution'];
  fps: ExportSettings['fps'];
}[] = [
  { id: 'reels', label: 'Instagram Reels', aspect: '9:16', resolution: '1080p', fps: 30 },
  { id: 'tiktok', label: 'TikTok', aspect: '9:16', resolution: '1080p', fps: 60 },
  { id: 'shorts', label: 'YouTube Shorts', aspect: '9:16', resolution: '1080p', fps: 30 },
  { id: 'youtube', label: 'YouTube 16:9', aspect: '16:9', resolution: '1080p', fps: 30 },
  { id: 'facebook', label: 'Facebook 4:5', aspect: '4:5', resolution: '1080p', fps: 30 },
];

export const ExportModal: React.FC<ExportModalProps> = ({
  project,
  lang,
  onClose,
  onUpdateSettings,
}) => {
  const copy = t(lang);
  const [settings, setSettings] = useState<ExportSettings>(project.exportPreset);
  const [selectedPlatform, setSelectedPlatform] = useState<string>('reels');
  const [rendering, setRendering] = useState(false);
  const [progress, setProgress] = useState<RenderProgress | null>(null);
  const [result, setResult] = useState<ExportResult | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [aiCopyBusy, setAiCopyBusy] = useState(false);
  const [socialCaption, setSocialCaption] = useState('');
  const [copiedCaption, setCopiedCaption] = useState(false);
  const [shareStatus, setShareStatus] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      if (result?.url) {
        URL.revokeObjectURL(result.url);
      }
    };
  }, [result]);

  const dims = getAspectDimensions(
    project.aspectRatio,
    settings.resolution === '2160p' ? 2160 : settings.resolution === '1080p' ? 1080 : 720
  );

  const applyPlatformPreset = (preset: (typeof SOCIAL_PRESETS)[number]) => {
    setSelectedPlatform(preset.id);
    const next: ExportSettings = {
      ...settings,
      resolution: preset.resolution,
      fps: preset.fps,
    };
    setSettings(next);
    onUpdateSettings(next, preset.aspect);
  };

  const handleStartRender = async () => {
    setErrorMsg(null);
    setShareStatus(null);
    if (result?.url) URL.revokeObjectURL(result.url);
    setResult(null);
    setRendering(true);
    setProgress({ percent: 2, frame: 0, totalFrames: 1, phase: 'audio' });

    const ctrl = new AbortController();
    abortRef.current = ctrl;

    try {
      onUpdateSettings(settings);
      const out = await renderProjectOffline(project, settings, setProgress, ctrl.signal);
      setResult(out);
    } catch (err) {
      if ((err as Error).message !== 'Render cancelled') {
        setErrorMsg((err as Error).message || 'Offline render failed.');
      }
    } finally {
      setRendering(false);
    }
  };

  const handleGenerateSocialCopy = async () => {
    setAiCopyBusy(true);
    try {
      const platformName = SOCIAL_PRESETS.find((p) => p.id === selectedPlatform)?.label || 'Instagram Reels';
      const clipsSummary = project.clips
        .filter((c) => c.mediaType !== 'audio')
        .map((c) => c.name)
        .slice(0, 6)
        .join(', ');
      const res = await fetch('/api/ai/social-copy', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectTitle: project.title,
          platform: platformName,
          clipsSummary,
          lang,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to generate caption.');
      const tags = Array.isArray(data.hashtags) ? data.hashtags.join(' ') : '';
      setSocialCaption(`${data.hook}\n\n${data.caption}\n\n${tags}`.trim());
    } catch (err) {
      setErrorMsg((err as Error).message);
    } finally {
      setAiCopyBusy(false);
    }
  };

  const handleDirectShare = async () => {
    if (!result) return;
    setShareStatus(null);
    try {
      if (navigator.share && navigator.canShare && navigator.canShare({ files: [result.file] })) {
        await navigator.share({
          title: project.title,
          text: socialCaption || project.title,
          files: [result.file],
        });
        setShareStatus(lang === 'bn' ? 'শেয়ার সম্পন্ন হয়েছে!' : 'Shared successfully!');
      } else {
        // Trigger download + copy caption so user can post immediately
        const a = document.createElement('a');
        a.href = result.url;
        a.download = result.fileName;
        a.click();
        if (socialCaption && navigator.clipboard) {
          await navigator.clipboard.writeText(socialCaption);
        }
        setShareStatus(
          lang === 'bn'
            ? 'ভিডিও সেভ হয়েছে ও ক্যাপশন কপি করা হয়েছে — এখন আপনার সোশ্যাল অ্যাপে আপলোড করুন।'
            : 'Video saved & caption copied — ready to upload to your social platform.'
        );
      }
    } catch (err) {
      if ((err as Error).name !== 'AbortError') {
        setShareStatus((err as Error).message);
      }
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4">
      <div className="w-full max-w-2xl bg-[#11141B] border border-[#242B3B] rounded-xl overflow-hidden shadow-2xl flex flex-col max-h-[92dvh]">
        {/* Header */}
        <div className="px-4 sm:px-6 py-3 sm:py-4 border-b border-[#1D2230] flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-semibold text-white truncate">{copy.exportModal.title}</h2>
            <p className="text-xs text-slate-400 mt-0.5 line-clamp-1">{copy.exportModal.subtitle}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 -mr-1 rounded-lg text-slate-400 hover:text-white hover:bg-[#1A1F2C] shrink-0"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-4 sm:p-6 overflow-y-auto space-y-5">
          {/* Social Platform Presets */}
          <div className="space-y-2">
            <div className="text-xs font-medium text-slate-300">{copy.exportModal.platformPreset}</div>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
              {SOCIAL_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  disabled={rendering}
                  onClick={() => applyPlatformPreset(preset)}
                  className={`py-2 px-2.5 rounded-lg border text-left transition-colors ${
                    selectedPlatform === preset.id
                      ? 'bg-indigo-600/20 border-indigo-500 text-white'
                      : 'bg-[#161A23] border-[#232938] text-slate-300 hover:border-slate-600'
                  }`}
                >
                  <div className="text-[11px] font-medium truncate">{preset.label}</div>
                  <div className="text-[10px] font-mono-tabular text-slate-400">
                    {preset.aspect} · {preset.fps}fps
                  </div>
                </button>
              ))}
            </div>
          </div>

          {/* Custom Export Options */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <label className="space-y-1">
              <span className="text-xs text-slate-400">{copy.exportModal.resolution}</span>
              <select
                disabled={rendering}
                value={settings.resolution}
                onChange={(e) =>
                  setSettings({ ...settings, resolution: e.target.value as ExportSettings['resolution'] })
                }
                className="w-full bg-[#161A23] border border-[#242B3B] rounded-lg px-2.5 py-2 text-xs text-slate-100"
              >
                <option value="720p">720p HD</option>
                <option value="1080p">1080p Full HD</option>
                <option value="2160p">4K UHD (2160p)</option>
              </select>
            </label>

            <label className="space-y-1">
              <span className="text-xs text-slate-400">{copy.exportModal.fps}</span>
              <select
                disabled={rendering}
                value={settings.fps}
                onChange={(e) =>
                  setSettings({ ...settings, fps: Number(e.target.value) as ExportSettings['fps'] })
                }
                className="w-full bg-[#161A23] border border-[#242B3B] rounded-lg px-2.5 py-2 text-xs text-slate-100"
              >
                <option value={24}>24 fps (Cinema)</option>
                <option value={30}>30 fps (Standard)</option>
                <option value={60}>60 fps (Smooth)</option>
              </select>
            </label>

            <label className="space-y-1">
              <span className="text-xs text-slate-400">{copy.exportModal.format}</span>
              <select
                disabled={rendering}
                value={settings.format}
                onChange={(e) =>
                  setSettings({ ...settings, format: e.target.value as ExportSettings['format'] })
                }
                className="w-full bg-[#161A23] border border-[#242B3B] rounded-lg px-2.5 py-2 text-xs text-slate-100"
              >
                <option value="webm">WebM (VP9 + Opus)</option>
                <option value="mp4">MP4 (H.264 Compat)</option>
              </select>
            </label>

            <label className="space-y-1">
              <span className="text-xs text-slate-400">{copy.exportModal.bitrate}</span>
              <select
                disabled={rendering}
                value={settings.bitrateMbps}
                onChange={(e) => setSettings({ ...settings, bitrateMbps: Number(e.target.value) })}
                className="w-full bg-[#161A23] border border-[#242B3B] rounded-lg px-2.5 py-2 text-xs text-slate-100"
              >
                <option value={6}>6 Mbps (Fast)</option>
                <option value={14}>14 Mbps (High)</option>
                <option value={28}>28 Mbps (Master)</option>
              </select>
            </label>
          </div>

          <div className="flex items-center justify-between text-xs text-slate-400 font-mono-tabular py-2 px-3 rounded-lg bg-[#0D1016] border border-[#1E2432]">
            <span>
              Output: {dims.width}×{dims.height} · {settings.fps}fps · {settings.bitrateMbps} Mbps
            </span>
            <span>{copy.offlineReady}</span>
          </div>

          {/* AI Social Caption Helper */}
          <div className="space-y-2 pt-2 border-t border-[#1D2230]">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-300">
                {lang === 'bn' ? 'সোশ্যাল ক্যাপশন ও হ্যাশট্যাগ' : 'Social Caption & Hashtags'}
              </span>
              <button
                type="button"
                disabled={aiCopyBusy}
                onClick={handleGenerateSocialCopy}
                className="flex items-center gap-1.5 text-xs text-indigo-300 hover:text-indigo-200 disabled:opacity-50"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>{aiCopyBusy ? copy.aiPanel.analyzing : copy.exportModal.aiCopyBtn}</span>
              </button>
            </div>
            <div className="relative">
              <textarea
                rows={3}
                value={socialCaption}
                onChange={(e) => setSocialCaption(e.target.value)}
                placeholder={
                  lang === 'bn'
                    ? 'এআই দিয়ে ক্যাপশন তৈরি করুন বা নিজে লিখুন...'
                    : 'Generate an AI caption or write your own...'
                }
                className="w-full bg-[#161A23] border border-[#242B3B] rounded-lg px-3 py-2 text-xs text-slate-100 pr-9 focus:outline-none focus:border-indigo-500"
              />
              {socialCaption && (
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(socialCaption);
                    setCopiedCaption(true);
                    setTimeout(() => setCopiedCaption(false), 1800);
                  }}
                  className="absolute top-2 right-2 p-1 rounded bg-[#222938] text-slate-300 hover:text-white"
                  title="Copy"
                >
                  {copiedCaption ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                </button>
              )}
            </div>
          </div>

          {/* Render Progress & Result */}
          {errorMsg && (
            <div className="p-3 rounded-lg bg-red-950/50 border border-red-800/60 text-xs text-red-200">
              {errorMsg}
            </div>
          )}

          {rendering && progress && (
            <div className="space-y-2 p-4 rounded-lg bg-[#0D1016] border border-[#232938]">
              <div className="flex justify-between text-xs">
                <span className="text-slate-200 font-medium">{copy.exportModal.rendering}</span>
                <span className="font-mono-tabular text-indigo-300">
                  {progress.percent}% ({progress.frame}/{progress.totalFrames})
                </span>
              </div>
              <div className="h-2 w-full bg-[#181D28] rounded-full overflow-hidden">
                <div
                  className="h-full bg-indigo-500 transition-all duration-150"
                  style={{ width: `${progress.percent}%` }}
                />
              </div>
            </div>
          )}

          {result && (
            <div className="p-4 rounded-lg bg-emerald-950/30 border border-emerald-700/50 space-y-3">
              <div className="flex items-center justify-between text-xs">
                <span className="text-emerald-200 font-medium">{copy.exportModal.readyMsg}</span>
                <span className="font-mono-tabular text-emerald-300">
                  {(result.blob.size / (1024 * 1024)).toFixed(2)} MB
                </span>
              </div>
              <video src={result.url} controls className="w-full max-h-52 rounded-lg bg-black" />
              {shareStatus && <p className="text-xs text-indigo-200">{shareStatus}</p>}
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="px-6 py-4 border-t border-[#1D2230] bg-[#0D1016] flex flex-wrap items-center justify-end gap-3">
          {!result ? (
            <button
              type="button"
              disabled={rendering}
              onClick={handleStartRender}
              className="flex items-center gap-2 px-5 py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-xs font-semibold text-white transition-colors"
            >
              <Video className="w-4 h-4" />
              <span>{rendering ? copy.exportModal.rendering : copy.exportModal.renderBtn}</span>
            </button>
          ) : (
            <>
              <a
                href={result.url}
                download={result.fileName}
                className="flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#1A1F2C] hover:bg-[#242B3C] border border-[#2D3548] text-xs font-medium text-slate-100 transition-colors"
              >
                <Download className="w-4 h-4" />
                <span>{copy.exportModal.downloadBtn}</span>
              </a>
              <button
                type="button"
                onClick={handleDirectShare}
                className="flex items-center gap-2 px-5 py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-xs font-semibold text-white transition-colors"
              >
                <Share2 className="w-4 h-4" />
                <span>{copy.exportModal.shareBtn}</span>
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
