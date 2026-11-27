import React, { useRef, useState } from 'react';
import {
  Eye,
  EyeOff,
  Lock,
  Magnet,
  Scissors,
  Trash2,
  Unlock,
  Volume2,
  VolumeX,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { t } from '../lib/i18n';
import type { Language, TimelineClip, TimelineTrack } from '../types/editor';

interface TimelineEditorProps {
  tracks: TimelineTrack[];
  clips: TimelineClip[];
  selectedClipId: string | null;
  currentTime: number;
  totalDuration: number;
  lang: Language;
  onSeek: (time: number) => void;
  onSelectClip: (clipId: string | null, openTab?: 'transitions' | 'audio' | 'text' | 'color') => void;
  onUpdateClip: (clipId: string, patch: Partial<TimelineClip>, recordHistory?: boolean) => void;
  onToggleTrackFlag: (trackId: string, flag: 'muted' | 'hidden' | 'locked') => void;
  onSplitAtPlayhead: () => void;
  onDeleteSelected: () => void;
}

export const TimelineEditor: React.FC<TimelineEditorProps> = ({
  tracks,
  clips,
  selectedClipId,
  currentTime,
  totalDuration,
  lang,
  onSeek,
  onSelectClip,
  onUpdateClip,
  onToggleTrackFlag,
  onSplitAtPlayhead,
  onDeleteSelected,
}) => {
  const copy = t(lang);
  const [pxPerSec, setPxPerSec] = useState(64);
  const [snapEnabled, setSnapEnabled] = useState(true);
  const scrollAreaRef = useRef<HTMLDivElement>(null);

  const timelineSeconds = Math.max(24, Math.ceil(totalDuration + 8));
  const timelineWidth = timelineSeconds * pxPerSec;

  const snapTime = (raw: number, ignoreClipId?: string): number => {
    const clamped = Math.max(0, raw);
    if (!snapEnabled) return Number(clamped.toFixed(2));
    const threshold = 10 / pxPerSec;
    const snapPoints = [0, currentTime];
    clips.forEach((c) => {
      if (c.id !== ignoreClipId) {
        snapPoints.push(c.startTime, c.startTime + c.duration);
      }
    });
    for (const pt of snapPoints) {
      if (Math.abs(clamped - pt) <= threshold) {
        return Number(pt.toFixed(2));
      }
    }
    return Number(clamped.toFixed(2));
  };

  // Ruler Scrubbing
  const handleRulerPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const updateFromClientX = (clientX: number) => {
      const x = Math.max(0, clientX - rect.left);
      onSeek(Number((x / pxPerSec).toFixed(2)));
    };
    updateFromClientX(e.clientX);

    const onMove = (ev: PointerEvent) => updateFromClientX(ev.clientX);
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  // Clip Drag / Trim
  const startClipDrag = (
    e: React.PointerEvent,
    clip: TimelineClip,
    mode: 'move' | 'trim-left' | 'trim-right'
  ) => {
    e.stopPropagation();
    const track = tracks.find((tr) => tr.id === clip.trackId);
    onSelectClip(clip.id);
    if (track?.locked) return;

    const startX = e.clientX;
    const origStart = clip.startTime;
    const origDur = clip.duration;
    const origSourceStart = clip.sourceStart;

    const onMove = (ev: PointerEvent) => {
      const dx = ev.clientX - startX;
      const dt = dx / pxPerSec;

      if (mode === 'move') {
        const nextStart = snapTime(origStart + dt, clip.id);
        onUpdateClip(clip.id, { startTime: nextStart }, false);
      } else if (mode === 'trim-right') {
        const nextDur = Math.max(0.4, Number((origDur + dt).toFixed(2)));
        onUpdateClip(clip.id, { duration: nextDur }, false);
      } else if (mode === 'trim-left') {
        const maxShift = origDur - 0.4;
        const delta = Math.min(maxShift, Math.max(-origStart, dt));
        const nextStart = Number((origStart + delta).toFixed(2));
        const nextDur = Number((origDur - delta).toFixed(2));
        const nextSource = Math.max(0, Number((origSourceStart + delta).toFixed(2)));
        onUpdateClip(clip.id, { startTime: nextStart, duration: nextDur, sourceStart: nextSource }, false);
      }
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  // Ruler tick marks
  const tickStep = pxPerSec >= 80 ? 1 : pxPerSec >= 45 ? 2 : 5;
  const ticks: number[] = [];
  for (let s = 0; s <= timelineSeconds; s += tickStep) {
    ticks.push(s);
  }

  return (
    <section className="h-[188px] sm:h-[224px] lg:h-[268px] border-t border-[#1D2230] bg-[#0D1016] flex flex-col shrink-0 select-none">
      {/* Timeline Toolbar */}
      <div className="h-9 sm:h-10 px-2.5 sm:px-4 border-b border-[#1D2230] flex items-center justify-between gap-2 sm:gap-4 bg-[#11141B] shrink-0">
        <div className="flex items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={onSplitAtPlayhead}
            className="flex items-center gap-1.5 px-2 sm:px-2.5 py-1 text-xs font-medium rounded bg-[#181D28] hover:bg-[#222938] text-slate-200 border border-[#262E40] transition-colors whitespace-nowrap"
          >
            <Scissors className="w-3.5 h-3.5 text-indigo-400" />
            <span className="hidden xs:inline sm:inline">{copy.inspector.split}</span>
          </button>

          <button
            type="button"
            disabled={!selectedClipId}
            onClick={onDeleteSelected}
            className="flex items-center gap-1.5 px-2 sm:px-2.5 py-1 text-xs font-medium rounded bg-[#181D28] hover:bg-red-950/60 text-slate-300 hover:text-red-200 border border-[#262E40] disabled:opacity-35 transition-colors whitespace-nowrap"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{copy.inspector.delete}</span>
          </button>

          <button
            type="button"
            onClick={() => setSnapEnabled((s) => !s)}
            className={`flex items-center gap-1.5 px-2 sm:px-2.5 py-1 text-xs rounded border transition-colors whitespace-nowrap ${
              snapEnabled
                ? 'bg-indigo-600/20 border-indigo-500/60 text-indigo-300'
                : 'bg-[#181D28] border-[#262E40] text-slate-400'
            }`}
          >
            <Magnet className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{copy.timeline.snap}</span>
          </button>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2.5">
          <ZoomOut className="w-3.5 h-3.5 text-slate-400" />
          <input
            type="range"
            min={30}
            max={140}
            step={2}
            value={pxPerSec}
            onChange={(e) => setPxPerSec(Number(e.target.value))}
            className="w-16 sm:w-24 studio-slider"
            aria-label={copy.timeline.zoom}
          />
          <ZoomIn className="w-3.5 h-3.5 text-slate-400" />
        </div>
      </div>

      {/* Tracks + Scrollable Timeline */}
      <div className="flex-1 min-h-0 flex overflow-hidden">
        {/* Track Headers */}
        <div className="w-16 sm:w-28 lg:w-40 border-r border-[#1D2230] bg-[#11141B] shrink-0 flex flex-col">
          <div className="h-6 border-b border-[#1D2230] bg-[#0D1016]" />
          <div className="flex-1 overflow-y-auto overflow-x-hidden">
            {tracks.map((track) => (
              <div
                key={track.id}
                className="h-8 sm:h-9 px-1.5 sm:px-2.5 border-b border-[#1A1F2B] flex items-center justify-between gap-1"
              >
                <span className="text-[10px] sm:text-[11px] font-medium text-slate-300 truncate">
                  <span className="sm:hidden font-mono-tabular uppercase">{track.id}</span>
                  <span className="hidden sm:inline">{lang === 'bn' ? track.nameBn : track.name}</span>
                </span>
                <div className="flex items-center gap-0.5 shrink-0">
                  {track.type === 'audio' || track.type === 'video' ? (
                    <button
                      type="button"
                      onClick={() => onToggleTrackFlag(track.id, 'muted')}
                      className={`p-1 rounded hover:bg-[#1D2332] ${
                        track.muted ? 'text-rose-400' : 'text-slate-500'
                      }`}
                      title="Mute Track"
                    >
                      {track.muted ? <VolumeX className="w-3 h-3" /> : <Volume2 className="w-3 h-3" />}
                    </button>
                  ) : null}
                  {track.type !== 'audio' ? (
                    <button
                      type="button"
                      onClick={() => onToggleTrackFlag(track.id, 'hidden')}
                      className={`hidden sm:inline-flex p-1 rounded hover:bg-[#1D2332] ${
                        track.hidden ? 'text-amber-400' : 'text-slate-500'
                      }`}
                      title="Toggle Visibility"
                    >
                      {track.hidden ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                    </button>
                  ) : null}
                  <button
                    type="button"
                    onClick={() => onToggleTrackFlag(track.id, 'locked')}
                    className={`hidden sm:inline-flex p-1 rounded hover:bg-[#1D2332] ${
                      track.locked ? 'text-indigo-400' : 'text-slate-500'
                    }`}
                    title="Lock Track"
                  >
                    {track.locked ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Timeline Canvas Grid */}
        <div
          ref={scrollAreaRef}
          className="flex-1 overflow-x-auto overflow-y-hidden relative bg-[#090B0F]"
          onClick={() => onSelectClip(null)}
        >
          <div style={{ width: `${timelineWidth}px` }} className="relative h-full">
            {/* Time Ruler */}
            <div
              onPointerDown={handleRulerPointerDown}
              className="h-6 border-b border-[#1D2230] bg-[#0D1016] relative cursor-ew-resize touch-none"
            >
              {ticks.map((sec) => (
                <div
                  key={sec}
                  style={{ left: `${sec * pxPerSec}px` }}
                  className="absolute top-0 bottom-0 border-l border-[#262D3E] pl-1 text-[10px] font-mono-tabular text-slate-500 flex items-center"
                >
                  {sec}s
                </div>
              ))}
            </div>

            {/* Track Lanes */}
            {tracks.map((track) => {
              const trackClips = clips
                .filter((c) => c.trackId === track.id)
                .sort((a, b) => a.startTime - b.startTime);

              return (
                <div
                  key={track.id}
                  className={`h-8 sm:h-9 border-b border-[#171C27] relative ${
                    track.locked ? 'opacity-65' : ''
                  }`}
                >
                  {trackClips.map((clip) => {
                    const isSelected = clip.id === selectedClipId;
                    const leftPx = clip.startTime * pxPerSec;
                    const widthPx = Math.max(24, clip.duration * pxPerSec);

                    const bgClass =
                      clip.mediaType === 'audio'
                        ? 'bg-emerald-950/75 border-emerald-600/60'
                        : clip.mediaType === 'text'
                        ? 'bg-amber-950/70 border-amber-500/60'
                        : clip.trackId === 'v2'
                        ? 'bg-sky-950/75 border-sky-500/60'
                        : 'bg-indigo-950/75 border-indigo-500/60';

                    return (
                      <div
                        key={clip.id}
                        onPointerDown={(e) => startClipDrag(e, clip, 'move')}
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelectClip(clip.id);
                        }}
                        style={{ left: `${leftPx}px`, width: `${widthPx}px` }}
                        className={`absolute top-1 bottom-1 rounded-md border overflow-hidden cursor-grab active:cursor-grabbing touch-none transition-shadow ${bgClass} ${
                          isSelected ? 'ring-2 ring-white/90 z-10' : 'hover:brightness-110'
                        }`}
                      >
                        {/* Audio Waveform */}
                        {clip.mediaType === 'audio' && clip.waveformPeaks && clip.waveformPeaks.length > 0 && (
                          <div className="absolute inset-0 flex items-center gap-[1px] px-1 opacity-55 pointer-events-none">
                            {clip.waveformPeaks.map((pk, idx) => (
                              <div
                                key={idx}
                                className="flex-1 bg-emerald-400 rounded-full"
                                style={{ height: `${Math.round(pk * 82)}%` }}
                              />
                            ))}
                          </div>
                        )}

                        {/* Clip Thumbnail + Label */}
                        <div className="relative z-10 h-full px-2 flex items-center gap-1.5 pointer-events-none">
                          {(clip.mediaType === 'image' || clip.mediaType === 'video') && clip.src && (
                            <div className="w-5 h-5 rounded-sm overflow-hidden bg-black/50 shrink-0">
                              {clip.mediaType === 'image' ? (
                                <img
                                  src={clip.src}
                                  alt=""
                                  referrerPolicy="no-referrer"
                                  className="w-full h-full object-cover"
                                />
                              ) : null}
                            </div>
                          )}
                          <span className="text-[11px] font-medium text-slate-100 truncate">
                            {clip.name}
                          </span>
                          <span className="text-[10px] font-mono-tabular text-slate-300/80 ml-auto shrink-0">
                            {clip.duration.toFixed(1)}s
                          </span>
                        </div>

                        {/* Transition Badge */}
                        {(clip.mediaType === 'video' || clip.mediaType === 'image') &&
                          clip.transitionIn !== 'none' && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onSelectClip(clip.id, 'transitions');
                              }}
                              className="absolute left-1 top-1/2 -translate-y-1/2 z-20 w-3.5 h-3.5 rotate-45 bg-indigo-400 border border-white/80 hover:scale-110 transition-transform"
                              title={`Transition: ${clip.transitionIn}`}
                            />
                          )}

                        {/* Left Trim Handle */}
                        <div
                          onPointerDown={(e) => startClipDrag(e, clip, 'trim-left')}
                          className="absolute left-0 top-0 bottom-0 w-3 sm:w-2 cursor-ew-resize hover:bg-white/40 touch-none z-20"
                        />
                        {/* Right Trim Handle */}
                        <div
                          onPointerDown={(e) => startClipDrag(e, clip, 'trim-right')}
                          className="absolute right-0 top-0 bottom-0 w-3 sm:w-2 cursor-ew-resize hover:bg-white/40 touch-none z-20"
                        />
                      </div>
                    );
                  })}
                </div>
              );
            })}

            {/* Playhead Line */}
            <div
              style={{ left: `${currentTime * pxPerSec}px` }}
              className="absolute top-0 bottom-0 w-[2px] bg-rose-500 pointer-events-none z-30"
            >
              <div className="w-3 h-3 -ml-[5px] bg-rose-500 rounded-b-sm" />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
