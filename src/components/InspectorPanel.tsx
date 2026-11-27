import React from 'react';
import { Copy, Scissors, Sliders, Trash2, X } from 'lucide-react';
import { t } from '../lib/i18n';
import { TRANSITION_PRESETS } from '../lib/presets';
import type { Language, TextAnimation, TimelineClip, TransitionType } from '../types/editor';

interface InspectorPanelProps {
  clip: TimelineClip | null;
  lang: Language;
  onUpdateClip: (clipId: string, patch: Partial<TimelineClip>) => void;
  onSplitClip: (clipId: string) => void;
  onDuplicateClip: (clipId: string) => void;
  onDeleteClip: (clipId: string) => void;
  variant?: 'desktop' | 'drawer';
  onCloseDrawer?: () => void;
}

export const InspectorPanel: React.FC<InspectorPanelProps> = ({
  clip,
  lang,
  onUpdateClip,
  onSplitClip,
  onDuplicateClip,
  onDeleteClip,
  variant = 'desktop',
  onCloseDrawer,
}) => {
  const copy = t(lang);
  const isDrawer = variant === 'drawer';

  if (!clip) {
    return (
      <aside
        className={
          isDrawer
            ? 'w-full flex-1 min-h-0 bg-[#11141B] flex flex-col'
            : 'w-72 border-l border-[#1D2230] bg-[#11141B] flex flex-col shrink-0'
        }
      >
        <div className="h-11 px-4 border-b border-[#1D2230] flex items-center justify-between shrink-0">
          <h2 className="text-xs font-semibold text-slate-200 tracking-wide">{copy.inspector.title}</h2>
          {isDrawer && onCloseDrawer && (
            <button
              type="button"
              onClick={onCloseDrawer}
              className="p-2 -mr-2 rounded-lg text-slate-400 hover:text-white hover:bg-[#1A1F2C] min-w-[40px] min-h-[40px] flex items-center justify-center"
              aria-label="Close"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
        <div className="flex-1 flex flex-col items-center justify-center p-6 text-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-[#171C26] border border-[#232836] flex items-center justify-center text-slate-400">
            <Sliders className="w-4 h-4" />
          </div>
          <p className="text-xs text-slate-400 leading-relaxed">{copy.inspector.noSelection}</p>
        </div>
      </aside>
    );
  }

  return (
    <aside
      className={
        isDrawer
          ? 'w-full flex-1 min-h-0 bg-[#11141B] flex flex-col overflow-hidden'
          : 'w-72 border-l border-[#1D2230] bg-[#11141B] flex flex-col shrink-0 overflow-hidden'
      }
    >
      <div className="h-11 px-4 border-b border-[#1D2230] flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <h2 className="text-xs font-semibold text-slate-200 truncate">{clip.name}</h2>
          <span className="text-[11px] font-mono-tabular text-slate-400 shrink-0">
            {clip.trackId.toUpperCase()} · {clip.duration.toFixed(1)}s
          </span>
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

      {/* Quick Clip Actions */}
      <div className="px-4 py-2.5 border-b border-[#1D2230] grid grid-cols-3 gap-1.5 shrink-0">
        <button
          type="button"
          onClick={() => onSplitClip(clip.id)}
          className="flex items-center justify-center gap-1 py-1.5 px-2 rounded-md text-xs font-medium bg-[#171C26] hover:bg-[#222938] text-slate-200 border border-[#242B3B] transition-colors whitespace-nowrap"
        >
          <Scissors className="w-3.5 h-3.5 text-indigo-400" />
          <span>{lang === 'bn' ? 'কাট' : 'Split'}</span>
        </button>
        <button
          type="button"
          onClick={() => onDuplicateClip(clip.id)}
          className="flex items-center justify-center gap-1 py-1.5 px-2 rounded-md text-xs font-medium bg-[#171C26] hover:bg-[#222938] text-slate-200 border border-[#242B3B] transition-colors whitespace-nowrap"
        >
          <Copy className="w-3.5 h-3.5 text-slate-300" />
          <span>{lang === 'bn' ? 'কপি' : 'Clone'}</span>
        </button>
        <button
          type="button"
          onClick={() => onDeleteClip(clip.id)}
          className="flex items-center justify-center gap-1 py-1.5 px-2 rounded-md text-xs font-medium bg-red-950/40 hover:bg-red-900/50 text-red-300 border border-red-900/50 transition-colors whitespace-nowrap"
        >
          <Trash2 className="w-3.5 h-3.5" />
          <span>{copy.inspector.delete}</span>
        </button>
      </div>

      {/* Scrollable Inspector Controls */}
      <div className="flex-1 overflow-y-auto p-4 space-y-5">
        {/* Timing & Duration */}
        <div className="space-y-3">
          <div className="text-xs font-semibold text-slate-300">{copy.inspector.timing}</div>

          <label className="block space-y-1">
            <div className="flex justify-between text-xs text-slate-400">
              <span>{copy.inspector.duration}</span>
              <span className="font-mono-tabular text-slate-200">{clip.duration.toFixed(2)}s</span>
            </div>
            <input
              type="range"
              min={0.5}
              max={Math.max(20, clip.sourceDuration)}
              step={0.1}
              value={clip.duration}
              onChange={(e) => onUpdateClip(clip.id, { duration: Number(e.target.value) })}
              className="w-full studio-slider"
            />
          </label>

          {clip.mediaType !== 'text' && (
            <label className="block space-y-1">
              <div className="flex justify-between text-xs text-slate-400">
                <span>{copy.inspector.speed}</span>
                <span className="font-mono-tabular text-slate-200">{clip.speed.toFixed(2)}x</span>
              </div>
              <input
                type="range"
                min={0.25}
                max={3.0}
                step={0.05}
                value={clip.speed}
                onChange={(e) => onUpdateClip(clip.id, { speed: Number(e.target.value) })}
                className="w-full studio-slider"
              />
            </label>
          )}

          <label className="block space-y-1">
            <div className="flex justify-between text-xs text-slate-400">
              <span>{copy.inspector.opacity}</span>
              <span className="font-mono-tabular text-slate-200">{Math.round(clip.opacity)}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              step={1}
              value={clip.opacity}
              onChange={(e) => onUpdateClip(clip.id, { opacity: Number(e.target.value) })}
              className="w-full studio-slider"
            />
          </label>
        </div>

        {/* Visual Transform & Transition */}
        {(clip.mediaType === 'video' || clip.mediaType === 'image') && (
          <div className="space-y-3 pt-4 border-t border-[#1D2230]">
            <label className="block space-y-1">
              <div className="flex justify-between text-xs text-slate-400">
                <span>{copy.inspector.scale}</span>
                <span className="font-mono-tabular text-slate-200">{clip.scale.toFixed(2)}x</span>
              </div>
              <input
                type="range"
                min={0.5}
                max={2.0}
                step={0.02}
                value={clip.scale}
                onChange={(e) => onUpdateClip(clip.id, { scale: Number(e.target.value) })}
                className="w-full studio-slider"
              />
            </label>

            {clip.mediaType === 'image' && (
              <div className="space-y-1.5">
                <div className="text-xs text-slate-400">{copy.inspector.motion}</div>
                <div className="grid grid-cols-2 gap-1.5">
                  {(['none', 'zoom-in', 'zoom-out', 'pan-right'] as const).map((kb) => (
                    <button
                      key={kb}
                      type="button"
                      onClick={() => onUpdateClip(clip.id, { kenBurns: kb })}
                      className={`px-2 py-1.5 text-xs rounded-md border transition-colors ${
                        clip.kenBurns === kb
                          ? 'bg-indigo-600/25 border-indigo-500 text-indigo-200 font-medium'
                          : 'bg-[#171C26] border-[#232836] text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {kb}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="space-y-1.5 pt-2">
              <div className="text-xs text-slate-400">{copy.tabs.transitions}</div>
              <select
                value={clip.transitionIn}
                onChange={(e) => onUpdateClip(clip.id, { transitionIn: e.target.value as TransitionType })}
                className="w-full bg-[#171C26] border border-[#242B3B] rounded-md px-2.5 py-1.5 text-xs text-slate-200 focus:outline-none focus:border-indigo-500"
              >
                {TRANSITION_PRESETS.map((tr) => (
                  <option key={tr.id} value={tr.id}>
                    {lang === 'bn' ? tr.labelBn : tr.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
        )}

        {/* Text Overlay Inspector */}
        {clip.mediaType === 'text' && clip.textStyle && (
          <div className="space-y-3 pt-4 border-t border-[#1D2230]">
            <label className="block space-y-1">
              <span className="text-xs text-slate-400">{copy.tabs.text}</span>
              <textarea
                rows={2}
                value={clip.textStyle.text}
                onChange={(e) =>
                  onUpdateClip(clip.id, {
                    name: e.target.value.slice(0, 40) || 'Text',
                    textStyle: { ...clip.textStyle!, text: e.target.value },
                  })
                }
                className="w-full bg-[#171C26] border border-[#242B3B] rounded-md px-2.5 py-2 text-xs text-slate-100 focus:outline-none focus:border-indigo-500"
              />
            </label>

            <label className="block space-y-1">
              <div className="flex justify-between text-xs text-slate-400">
                <span>{copy.textPanel.size}</span>
                <span className="font-mono-tabular text-slate-200">{clip.textStyle.fontSize}px</span>
              </div>
              <input
                type="range"
                min={28}
                max={96}
                step={2}
                value={clip.textStyle.fontSize}
                onChange={(e) =>
                  onUpdateClip(clip.id, {
                    textStyle: { ...clip.textStyle!, fontSize: Number(e.target.value) },
                  })
                }
                className="w-full studio-slider"
              />
            </label>

            <label className="block space-y-1">
              <div className="flex justify-between text-xs text-slate-400">
                <span>{copy.textPanel.posY}</span>
                <span className="font-mono-tabular text-slate-200">{clip.textStyle.yPercent}%</span>
              </div>
              <input
                type="range"
                min={12}
                max={88}
                step={1}
                value={clip.textStyle.yPercent}
                onChange={(e) =>
                  onUpdateClip(clip.id, {
                    textStyle: { ...clip.textStyle!, yPercent: Number(e.target.value) },
                  })
                }
                className="w-full studio-slider"
              />
            </label>

            <label className="block space-y-1">
              <div className="flex justify-between text-xs text-slate-400">
                <span>{copy.textPanel.bgOpacity}</span>
                <span className="font-mono-tabular text-slate-200">{Math.round(clip.textStyle.bgOpacity * 100)}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={clip.textStyle.bgOpacity}
                onChange={(e) =>
                  onUpdateClip(clip.id, {
                    textStyle: { ...clip.textStyle!, bgOpacity: Number(e.target.value) },
                  })
                }
                className="w-full studio-slider"
              />
            </label>

            <div className="space-y-1">
              <span className="text-xs text-slate-400">{copy.textPanel.animation}</span>
              <select
                value={clip.textStyle.animation}
                onChange={(e) =>
                  onUpdateClip(clip.id, {
                    textStyle: { ...clip.textStyle!, animation: e.target.value as TextAnimation },
                  })
                }
                className="w-full bg-[#171C26] border border-[#242B3B] rounded-md px-2.5 py-1.5 text-xs text-slate-200 focus:outline-none focus:border-indigo-500"
              >
                <option value="none">None</option>
                <option value="fade">Fade In</option>
                <option value="pop">Pop Bounce</option>
                <option value="slide-up">Slide Up</option>
              </select>
            </div>
          </div>
        )}

        {/* Audio Volume & Fade Quick Controls */}
        {(clip.mediaType === 'audio' || clip.mediaType === 'video') && (
          <div className="space-y-3 pt-4 border-t border-[#1D2230]">
            <div className="text-xs font-semibold text-slate-300">{copy.audioPanel.eqTitle}</div>
            <label className="block space-y-1">
              <div className="flex justify-between text-xs text-slate-400">
                <span>{copy.audioPanel.volume}</span>
                <span className="font-mono-tabular text-slate-200">{clip.audio.volume}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={150}
                step={1}
                value={clip.audio.volume}
                onChange={(e) =>
                  onUpdateClip(clip.id, {
                    audio: { ...clip.audio, volume: Number(e.target.value) },
                  })
                }
                className="w-full studio-slider"
              />
            </label>
            <div className="grid grid-cols-2 gap-2">
              <label className="block space-y-1">
                <div className="flex justify-between text-[11px] text-slate-400">
                  <span>{copy.audioPanel.fadeIn}</span>
                  <span className="font-mono-tabular">{clip.audio.fadeIn.toFixed(1)}s</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={3}
                  step={0.1}
                  value={clip.audio.fadeIn}
                  onChange={(e) =>
                    onUpdateClip(clip.id, {
                      audio: { ...clip.audio, fadeIn: Number(e.target.value) },
                    })
                  }
                  className="w-full studio-slider"
                />
              </label>
              <label className="block space-y-1">
                <div className="flex justify-between text-[11px] text-slate-400">
                  <span>{copy.audioPanel.fadeOut}</span>
                  <span className="font-mono-tabular">{clip.audio.fadeOut.toFixed(1)}s</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={3}
                  step={0.1}
                  value={clip.audio.fadeOut}
                  onChange={(e) =>
                    onUpdateClip(clip.id, {
                      audio: { ...clip.audio, fadeOut: Number(e.target.value) },
                    })
                  }
                  className="w-full studio-slider"
                />
              </label>
            </div>
          </div>
        )}
      </div>
    </aside>
  );
};
