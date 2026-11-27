import React, { useEffect, useRef } from 'react';
import {
  Eye,
  Grid3X3,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  Redo2,
  Scissors,
  SkipBack,
  StepBack,
  StepForward,
  Undo2,
} from 'lucide-react';
import { getAspectDimensions, renderTimelineFrame, type StudioMediaCache } from '../engine/compositor';
import { t } from '../lib/i18n';
import type { AspectRatio, Language, VideoProject } from '../types/editor';

interface PreviewMonitorProps {
  project: VideoProject;
  currentTime: number;
  totalDuration: number;
  isPlaying: boolean;
  bypassColor: boolean;
  showSafeZone: boolean;
  meterLevel: number;
  lang: Language;
  canUndo: boolean;
  canRedo: boolean;
  mediaCache: StudioMediaCache;
  onTogglePlay: () => void;
  onSeek: (time: number) => void;
  onAspectChange: (ratio: AspectRatio) => void;
  onToggleBypassColor: (active: boolean) => void;
  onToggleSafeZone: () => void;
  onSplitAtPlayhead: () => void;
  onUndo: () => void;
  onRedo: () => void;
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
}

function formatTimecode(sec: number): string {
  const safe = Math.max(0, sec);
  const mins = Math.floor(safe / 60);
  const secs = Math.floor(safe % 60);
  const cs = Math.floor((safe % 1) * 100);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(cs).padStart(2, '0')}`;
}

export const PreviewMonitor: React.FC<PreviewMonitorProps> = ({
  project,
  currentTime,
  totalDuration,
  isPlaying,
  bypassColor,
  showSafeZone,
  meterLevel,
  lang,
  canUndo,
  canRedo,
  mediaCache,
  onTogglePlay,
  onSeek,
  onAspectChange,
  onToggleBypassColor,
  onToggleSafeZone,
  onSplitAtPlayhead,
  onUndo,
  onRedo,
  canvasRef,
}) => {
  const copy = t(lang);
  const stageRef = useRef<HTMLDivElement>(null);
  const [isExpanded, setIsExpanded] = React.useState(false);
  const dims = getAspectDimensions(project.aspectRatio, 'preview');

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    if (canvas.width !== dims.width || canvas.height !== dims.height) {
      canvas.width = dims.width;
      canvas.height = dims.height;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    renderTimelineFrame(ctx, dims.width, dims.height, project, currentTime, mediaCache, {
      isPlaying,
      bypassColor,
      showSafeZone,
    });
  }, [project, currentTime, isPlaying, bypassColor, showSafeZone, dims.width, dims.height, mediaCache, canvasRef]);

  const ratios: AspectRatio[] = ['9:16', '16:9', '1:1', '4:5'];

  return (
    <section className="flex-1 min-w-0 min-h-0 flex flex-col bg-[#090B0F]">
      {/* Monitor Top Utility Bar */}
      <div className="h-10 sm:h-11 px-2.5 sm:px-4 border-b border-[#1D2230] flex items-center justify-between gap-2 sm:gap-4 shrink-0 bg-[#0D1016] overflow-x-auto no-scrollbar">
        <div className="flex items-center gap-0.5 sm:gap-1 bg-[#141822] p-0.5 rounded-lg border border-[#222836] shrink-0">
          {ratios.map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => onAspectChange(r)}
              className={`px-2 sm:px-2.5 py-1 text-[11px] sm:text-xs font-mono-tabular rounded-md transition-colors whitespace-nowrap shrink-0 ${
                project.aspectRatio === r
                  ? 'bg-indigo-600 text-white font-medium'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {r}
            </button>
          ))}
        </div>

        <div className="hidden lg:flex items-center gap-2 text-xs text-slate-400 font-mono-tabular">
          <span>
            {dims.width}×{dims.height}
          </span>
          <span aria-hidden="true">·</span>
          <span>{project.fps}fps</span>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <button
            type="button"
            onClick={onToggleSafeZone}
            className={`flex items-center gap-1.5 px-2 sm:px-2.5 py-1 text-[11px] sm:text-xs rounded-md border transition-colors whitespace-nowrap shrink-0 ${
              showSafeZone
                ? 'bg-indigo-600/20 border-indigo-500/60 text-indigo-300'
                : 'bg-[#141822] border-[#222836] text-slate-400 hover:text-slate-200'
            }`}
            title={copy.timeline.safeZone}
          >
            <Grid3X3 className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{copy.timeline.safeZone}</span>
          </button>

          <button
            type="button"
            onMouseDown={() => onToggleBypassColor(true)}
            onMouseUp={() => onToggleBypassColor(false)}
            onMouseLeave={() => onToggleBypassColor(false)}
            onTouchStart={() => onToggleBypassColor(true)}
            onTouchEnd={() => onToggleBypassColor(false)}
            className={`flex items-center gap-1.5 px-2 sm:px-2.5 py-1 text-[11px] sm:text-xs rounded-md border transition-colors whitespace-nowrap shrink-0 ${
              bypassColor
                ? 'bg-amber-500/20 border-amber-500/60 text-amber-300'
                : 'bg-[#141822] border-[#222836] text-slate-400 hover:text-slate-200'
            }`}
            title={copy.colorPanel.compareBefore}
          >
            <Eye className="w-3.5 h-3.5" />
            <span className="hidden md:inline">{copy.colorPanel.compareBefore}</span>
          </button>

          <button
            type="button"
            onClick={() => setIsExpanded((e) => !e)}
            className="flex items-center justify-center p-1.5 rounded-md border bg-[#141822] border-[#222836] text-slate-400 hover:text-white shrink-0"
            title={isExpanded ? 'Exit Full Preview' : 'Full Preview'}
            aria-label={isExpanded ? 'Exit Full Preview' : 'Full Preview'}
          >
            {isExpanded ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      {/* Canvas Viewport Stage */}
      <div
        ref={stageRef}
        className={
          isExpanded
            ? 'fixed inset-0 z-50 bg-black flex flex-col items-center justify-center p-3 pt-safe pb-safe'
            : 'flex-1 min-h-0 p-2 sm:p-4 flex items-center justify-center relative overflow-hidden bg-[#06070A]'
        }
      >
        {isExpanded && (
          <button
            type="button"
            onClick={() => setIsExpanded(false)}
            className="absolute top-3 right-3 z-20 p-2.5 rounded-full bg-black/70 border border-white/20 text-white"
            aria-label="Exit Full Preview"
          >
            <Minimize2 className="w-4 h-4" />
          </button>
        )}
        <div
          className="relative flex items-center justify-center rounded-lg overflow-hidden border border-[#232836] shadow-2xl bg-black"
          style={{
            aspectRatio: `${dims.width} / ${dims.height}`,
            maxHeight: '100%',
            maxWidth: '100%',
            height: project.aspectRatio === '9:16' || project.aspectRatio === '4:5' ? '100%' : 'auto',
            width: project.aspectRatio === '16:9' ? '100%' : 'auto',
          }}
        >
          <canvas
            ref={canvasRef}
            onClick={onTogglePlay}
            className="w-full h-full object-contain cursor-pointer block"
          />
          {bypassColor && (
            <div className="absolute top-3 left-3 px-2 py-0.5 text-[11px] font-medium bg-black/75 text-amber-300 rounded border border-amber-500/40 pointer-events-none">
              Original (Unfiltered)
            </div>
          )}
        </div>
        {isExpanded && (
          <div className="mt-3 flex items-center gap-4 px-4 py-2 rounded-full bg-[#11141B]/90 border border-[#242B3B]">
            <button
              type="button"
              onClick={onTogglePlay}
              className="w-10 h-10 rounded-full bg-indigo-600 text-white flex items-center justify-center"
            >
              {isPlaying ? <Pause className="w-4 h-4 fill-current" /> : <Play className="w-4 h-4 fill-current ml-0.5" />}
            </button>
            <span className="font-mono-tabular text-xs text-slate-200">
              {formatTimecode(currentTime)} / {formatTimecode(totalDuration)}
            </span>
          </div>
        )}
      </div>

      {/* Transport & Meter Bar */}
      <div className="h-11 sm:h-12 px-2.5 sm:px-4 border-t border-[#1D2230] bg-[#0D1016] flex items-center justify-between gap-2 sm:gap-4 shrink-0">
        {/* Timecode */}
        <div className="flex items-center gap-1 sm:gap-2 font-mono-tabular text-[11px] sm:text-xs min-w-[96px] sm:min-w-[135px]">
          <span className="text-slate-100 font-medium">{formatTimecode(currentTime)}</span>
          <span className="text-slate-600">/</span>
          <span className="text-slate-400">{formatTimecode(totalDuration)}</span>
        </div>

        {/* Playback Controls */}
        <div className="flex items-center gap-1 sm:gap-1.5">
          <button
            type="button"
            onClick={onUndo}
            disabled={!canUndo}
            className="p-1.5 rounded-md text-slate-400 hover:text-white hover:bg-[#1A1F2B] disabled:opacity-30 disabled:pointer-events-none transition-colors"
            title={copy.timeline.undo}
          >
            <Undo2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onRedo}
            disabled={!canRedo}
            className="p-1.5 rounded-md text-slate-400 hover:text-white hover:bg-[#1A1F2B] disabled:opacity-30 disabled:pointer-events-none transition-colors"
            title={copy.timeline.redo}
          >
            <Redo2 className="w-4 h-4" />
          </button>

          <div className="w-px h-4 bg-[#232836] mx-0.5 sm:mx-1" />

          <button
            type="button"
            onClick={() => onSeek(0)}
            className="hidden sm:inline-flex p-1.5 rounded-md text-slate-300 hover:text-white hover:bg-[#1A1F2B] transition-colors"
            title="Start"
          >
            <SkipBack className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => onSeek(Math.max(0, currentTime - 1 / project.fps))}
            className="hidden sm:inline-flex p-1.5 rounded-md text-slate-300 hover:text-white hover:bg-[#1A1F2B] transition-colors"
            title="-1 Frame"
          >
            <StepBack className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onTogglePlay}
            className="w-8 h-8 sm:w-9 sm:h-9 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white flex items-center justify-center transition-colors shrink-0"
            title={isPlaying ? 'Pause' : 'Play'}
          >
            {isPlaying ? <Pause className="w-4 h-4 fill-current" /> : <Play className="w-4 h-4 fill-current ml-0.5" />}
          </button>
          <button
            type="button"
            onClick={() => onSeek(Math.min(totalDuration, currentTime + 1 / project.fps))}
            className="hidden sm:inline-flex p-1.5 rounded-md text-slate-300 hover:text-white hover:bg-[#1A1F2B] transition-colors"
            title="+1 Frame"
          >
            <StepForward className="w-4 h-4" />
          </button>

          <div className="hidden sm:block w-px h-4 bg-[#232836] mx-1" />

          <button
            type="button"
            onClick={onSplitAtPlayhead}
            className="hidden md:flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium text-slate-200 bg-[#171C26] hover:bg-[#222938] border border-[#262D3E] transition-colors whitespace-nowrap shrink-0"
            title={copy.inspector.split}
          >
            <Scissors className="w-3.5 h-3.5 text-indigo-400" />
            <span>{copy.inspector.split}</span>
          </button>
        </div>

        {/* Real-time Audio VU Meter */}
        <div className="hidden md:flex items-center gap-2 min-w-[115px] justify-end">
          <span className="text-[11px] font-mono-tabular text-slate-500">dB</span>
          <div className="w-20 h-2 bg-[#141822] rounded-sm overflow-hidden border border-[#232836] flex items-center">
            <div
              className="h-full transition-all duration-75"
              style={{
                width: `${Math.round(Math.min(100, meterLevel * 100))}%`,
                background:
                  meterLevel > 0.85
                    ? '#EF4444'
                    : meterLevel > 0.65
                    ? '#F59E0B'
                    : '#10B981',
              }}
            />
          </div>
        </div>
      </div>
    </section>
  );
};
