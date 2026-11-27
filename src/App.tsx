import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  AudioLines,
  Blend,
  Cloud,
  Download,
  Film,
  FolderOpen,
  Globe,
  Palette,
  Sliders,
  SlidersHorizontal,
  Type as TypeIcon,
  Wand2,
} from 'lucide-react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ExportModal } from './components/ExportModal';
import { InspectorPanel } from './components/InspectorPanel';
import { LeftToolPanel, type LeftTab } from './components/LeftToolPanel';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PreviewMonitor } from './components/PreviewMonitor';
import { ProjectsModal } from './components/ProjectsModal';
import { PWAInstallButton } from './components/PWAInstallButton';
import { TimelineEditor } from './components/TimelineEditor';
import { extractPeaksFromBuffer, StudioAudioEngine } from './engine/audioEngine';
import { getProjectDuration, StudioMediaCache } from './engine/compositor';
import {
  deleteCloudProject,
  ensureCloudUserProfile,
  loadCloudProject,
  subscribeToCloudProjects,
  syncProjectToCloud,
} from './lib/cloudSync';
import { auth, signInWithGoogle, signOutUser, testConnection } from './lib/firebase';
import { t } from './lib/i18n';
import {
  deleteLocalProject,
  listLocalProjects,
  loadLocalProject,
  loadMediaBlob,
  saveLocalProject,
  saveMediaBlob,
} from './lib/localStore';
import { COLOR_PRESETS, createNewProject, DEFAULT_COLOR, generatePseudoWaveform } from './lib/presets';
import type {
  AspectRatio,
  CloudProjectSummary,
  ColorGrading,
  ExportSettings,
  Language,
  MediaAsset,
  TextAnimation,
  TimelineClip,
  TransitionType,
  VideoProject,
} from './types/editor';

function makeId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

async function readFileDuration(file: File, type: 'video' | 'audio' | 'image'): Promise<number> {
  if (type === 'image') return 4.0;
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const el = document.createElement(type);
    el.preload = 'metadata';
    el.onloadedmetadata = () => {
      const dur = Number.isFinite(el.duration) && el.duration > 0 ? el.duration : 5.0;
      URL.revokeObjectURL(url);
      resolve(Number(dur.toFixed(2)));
    };
    el.onerror = () => {
      URL.revokeObjectURL(url);
      resolve(5.0);
    };
    el.src = url;
  });
}

function StudioApp() {
  const [lang, setLang] = useState<Language>('bn');
  const copy = t(lang);

  const [project, setProject] = useState<VideoProject>(() => createNewProject('proj_starter_01', 'Dhaka Dusk Reel'));
  const [undoStack, setUndoStack] = useState<VideoProject[]>([]);
  const [redoStack, setRedoStack] = useState<VideoProject[]>([]);

  const [activeTab, setActiveTab] = useState<LeftTab>('media');
  const [selectedClipId, setSelectedClipId] = useState<string | null>('clip-1');
  const [mediaLibrary, setMediaLibrary] = useState<MediaAsset[]>([]);

  const [currentTime, setCurrentTime] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [bypassColor, setBypassColor] = useState(false);
  const [showSafeZone, setShowSafeZone] = useState(false);
  const [meterLevel, setMeterLevel] = useState(0);

  const [aiBusy, setAiBusy] = useState<string | null>(null);
  const [aiMessage, setAiMessage] = useState<string | null>(null);

  const [showExportModal, setShowExportModal] = useState(false);
  const [showProjectsModal, setShowProjectsModal] = useState(false);
  const [mobileSheet, setMobileSheet] = useState<'none' | 'tool' | 'inspector'>('none');
  const [previewingAudioSrc, setPreviewingAudioSrc] = useState<string | null>(null);

  // Cloud Sync & Auth State
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [localProjects, setLocalProjects] = useState<VideoProject[]>([]);
  const [cloudProjects, setCloudProjects] = useState<CloudProjectSummary[]>([]);
  const [syncStatus, setSyncStatus] = useState<'idle' | 'syncing' | 'synced' | 'error'>('idle');

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const mediaCacheRef = useRef<StudioMediaCache | null>(null);
  if (!mediaCacheRef.current) {
    mediaCacheRef.current = new StudioMediaCache();
  }
  const audioEngineRef = useRef<StudioAudioEngine | null>(null);
  if (!audioEngineRef.current) {
    audioEngineRef.current = new StudioAudioEngine();
  }

  const totalDuration = useMemo(() => getProjectDuration(project), [project]);
  const selectedClip = useMemo(
    () => project.clips.find((c) => c.id === selectedClipId) ?? null,
    [project.clips, selectedClipId]
  );

  // Rehydrate local media object URLs from IndexedDB when loading saved projects
  const hydrateProjectBlobs = useCallback(async (proj: VideoProject): Promise<VideoProject> => {
    const hydratedClips = await Promise.all(
      proj.clips.map(async (clip) => {
        if (clip.localAssetKey && (!clip.src || clip.src.startsWith('blob:'))) {
          const blob = await loadMediaBlob(clip.localAssetKey);
          if (blob) {
            return { ...clip, src: URL.createObjectURL(blob) };
          }
        }
        return clip;
      })
    );
    return { ...proj, clips: hydratedClips };
  }, []);

  // Startup: test Firestore connectivity + load last local project
  useEffect(() => {
    testConnection();
    (async () => {
      const savedList = await listLocalProjects();
      setLocalProjects(savedList);
      if (savedList.length > 0) {
        const latest = await hydrateProjectBlobs(savedList[0]);
        setProject(latest);
        setSelectedClipId(latest.clips[0]?.id ?? null);
      }
    })();

    return () => {
      mediaCacheRef.current?.dispose();
      audioEngineRef.current?.dispose();
    };
  }, [hydrateProjectBlobs]);

  // Firebase Auth & Cloud Projects Subscription
  useEffect(() => {
    let unsubCloud: (() => void) | null = null;
    const unsubAuth = onAuthStateChanged(auth, async (u) => {
      setUser(u);
      setAuthReady(true);
      if (unsubCloud) {
        unsubCloud();
        unsubCloud = null;
      }
      if (u) {
        try {
          await ensureCloudUserProfile(u, lang);
          unsubCloud = subscribeToCloudProjects(u, (list) => {
            setCloudProjects(list);
          });
        } catch (err) {
          console.error('Cloud profile/subscription error:', err);
        }
      } else {
        setCloudProjects([]);
      }
    });
    return () => {
      unsubAuth();
      if (unsubCloud) unsubCloud();
    };
  }, [lang]);

  // Automatic Local Save + Debounced Cloud Auto-Save
  useEffect(() => {
    const localTimer = window.setTimeout(async () => {
      await saveLocalProject(project);
      const updatedList = await listLocalProjects();
      setLocalProjects(updatedList);
    }, 300);

    let cloudTimer: number | undefined;
    if (authReady && user && project.autoSaveEnabled) {
      setSyncStatus('syncing');
      cloudTimer = window.setTimeout(async () => {
        try {
          await syncProjectToCloud(user, project);
          setSyncStatus('synced');
        } catch {
          setSyncStatus('error');
        }
      }, 1600);
    }

    return () => {
      clearTimeout(localTimer);
      if (cloudTimer) clearTimeout(cloudTimer);
    };
  }, [project, authReady, user]);

  // Mutate project with Undo/Redo support
  const commitProject = useCallback(
    (updater: (prev: VideoProject) => VideoProject, recordHistory = true) => {
      setProject((prev) => {
        const next = updater(prev);
        const stamped: VideoProject = { ...next, updatedAtMs: Date.now() };
        if (recordHistory) {
          setUndoStack((u) => [...u.slice(-24), prev]);
          setRedoStack([]);
        }
        return stamped;
      });
    },
    []
  );

  const handleUndo = useCallback(() => {
    setUndoStack((prev) => {
      if (prev.length === 0) return prev;
      const target = prev[prev.length - 1];
      setProject((curr) => {
        setRedoStack((r) => [...r, curr]);
        return target;
      });
      return prev.slice(0, -1);
    });
  }, []);

  const handleRedo = useCallback(() => {
    setRedoStack((prev) => {
      if (prev.length === 0) return prev;
      const target = prev[prev.length - 1];
      setProject((curr) => {
        setUndoStack((u) => [...u, curr]);
        return target;
      });
      return prev.slice(0, -1);
    });
  }, []);

  // 60FPS Playback Loop
  useEffect(() => {
    if (!isPlaying) {
      audioEngineRef.current?.stopAll();
      mediaCacheRef.current?.pauseAllVideos();
      setMeterLevel(0);
      return;
    }

    audioEngineRef.current?.startPlayback(project, currentTime);
    let rafId = 0;
    let lastTs = performance.now();

    const tick = (now: number) => {
      const dt = (now - lastTs) / 1000;
      lastTs = now;
      setMeterLevel(audioEngineRef.current?.getMeterLevel() ?? 0);

      setCurrentTime((prev) => {
        const next = prev + dt;
        if (next >= totalDuration) {
          setIsPlaying(false);
          return 0;
        }
        return next;
      });
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafId);
      audioEngineRef.current?.stopAll();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isPlaying, totalDuration]);

  const handleTogglePlay = useCallback(() => {
    audioEngineRef.current?.stopPreview();
    setPreviewingAudioSrc(null);
    setIsPlaying((p) => !p);
  }, []);

  const handleSeek = useCallback(
    (time: number) => {
      const clamped = Math.max(0, Math.min(totalDuration, time));
      setCurrentTime(clamped);
      if (isPlaying) {
        audioEngineRef.current?.startPlayback(project, clamped);
      }
    },
    [totalDuration, isPlaying, project]
  );

  const handleUpdateClip = useCallback(
    (clipId: string, patch: Partial<TimelineClip>, recordHistory = true) => {
      commitProject(
        (prev) => ({
          ...prev,
          clips: prev.clips.map((c) => (c.id === clipId ? { ...c, ...patch } : c)),
        }),
        recordHistory
      );
    },
    [commitProject]
  );

  const handleSplitClip = useCallback(
    (targetId?: string) => {
      const clip = project.clips.find((c) => c.id === (targetId ?? selectedClipId));
      if (!clip) return;
      if (currentTime <= clip.startTime + 0.2 || currentTime >= clip.startTime + clip.duration - 0.2) {
        return;
      }
      const splitOffset = Number((currentTime - clip.startTime).toFixed(2));
      const rightClip: TimelineClip = {
        ...clip,
        id: makeId('clip'),
        startTime: Number(currentTime.toFixed(2)),
        duration: Number((clip.duration - splitOffset).toFixed(2)),
        sourceStart: Number((clip.sourceStart + splitOffset * clip.speed).toFixed(2)),
        transitionIn: 'none',
      };
      commitProject((prev) => ({
        ...prev,
        clips: prev.clips
          .map((c) => (c.id === clip.id ? { ...c, duration: splitOffset } : c))
          .concat(rightClip),
      }));
      setSelectedClipId(rightClip.id);
    },
    [project.clips, selectedClipId, currentTime, commitProject]
  );

  const handleDuplicateClip = useCallback(
    (clipId: string) => {
      const clip = project.clips.find((c) => c.id === clipId);
      if (!clip) return;
      const clone: TimelineClip = {
        ...clip,
        id: makeId('clip'),
        startTime: Number((clip.startTime + clip.duration).toFixed(2)),
      };
      commitProject((prev) => ({
        ...prev,
        clips: [...prev.clips, clone],
      }));
      setSelectedClipId(clone.id);
    },
    [project.clips, commitProject]
  );

  const handleDeleteClip = useCallback(
    (clipId?: string) => {
      const target = clipId ?? selectedClipId;
      if (!target) return;
      commitProject((prev) => ({
        ...prev,
        clips: prev.clips.filter((c) => c.id !== target),
      }));
      if (selectedClipId === target) {
        setSelectedClipId(null);
      }
    },
    [selectedClipId, commitProject]
  );

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      if (e.code === 'Space') {
        e.preventDefault();
        handleTogglePlay();
      } else if (e.key.toLowerCase() === 's' && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        handleSplitClip();
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        if (selectedClipId) {
          e.preventDefault();
          handleDeleteClip();
        }
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        handleRedo();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleTogglePlay, handleSplitClip, handleDeleteClip, handleUndo, handleRedo, selectedClipId]);

  // Upload local video/audio/image files into IndexedDB & Media Library
  const handleUploadFiles = async (files: FileList) => {
    const added: MediaAsset[] = [];
    for (const file of Array.from(files)) {
      const mediaType: 'video' | 'audio' | 'image' = file.type.startsWith('video/')
        ? 'video'
        : file.type.startsWith('audio/')
        ? 'audio'
        : 'image';

      const key = makeId('media');
      await saveMediaBlob(key, file);
      const url = URL.createObjectURL(file);
      const duration = await readFileDuration(file, mediaType);
      let waveformPeaks: number[] | undefined;
      if (mediaType === 'audio') {
        waveformPeaks = await audioEngineRef.current?.getWaveformForSrc(url);
      }
      added.push({
        id: makeId('asset'),
        name: file.name.replace(/\.[^/.]+$/, '').slice(0, 60),
        mediaType,
        src: url,
        duration,
        aspectLabel: mediaType.toUpperCase(),
        localAssetKey: key,
        waveformPeaks,
      });
    }
    setMediaLibrary((prev) => [...added, ...prev]);
  };

  const handleAddMediaToTimeline = (asset: MediaAsset, targetTrack: 'v1' | 'v2' | 'a1' | 'a2' = 'v1') => {
    const trackClips = project.clips.filter((c) => c.trackId === targetTrack);
    const endPos = trackClips.reduce((acc, c) => Math.max(acc, c.startTime + c.duration), 0);

    const newClip: TimelineClip = {
      id: makeId('clip'),
      trackId: targetTrack,
      mediaType: asset.mediaType,
      name: asset.name,
      src: asset.src,
      localAssetKey: asset.localAssetKey,
      startTime: Number(endPos.toFixed(2)),
      duration: Math.min(12, Math.max(2, asset.duration)),
      sourceStart: 0,
      sourceDuration: asset.duration,
      speed: 1,
      opacity: 100,
      scale: 1,
      offsetX: 0,
      offsetY: 0,
      kenBurns: asset.mediaType === 'image' ? 'zoom-in' : 'none',
      transitionIn: targetTrack === 'v1' && trackClips.length > 0 ? 'dissolve' : 'none',
      transitionDuration: 0.6,
      color: { ...DEFAULT_COLOR },
      audio: {
        volume: asset.mediaType === 'audio' || asset.mediaType === 'video' ? 90 : 0,
        fadeIn: 0.4,
        fadeOut: 0.6,
        bass: 0,
        mid: 0,
        treble: 0,
        normalize: true,
        muted: false,
      },
      waveformPeaks: asset.waveformPeaks,
    };

    commitProject((prev) => ({
      ...prev,
      clips: [...prev.clips, newClip],
    }));
    setSelectedClipId(newClip.id);
  };

  const handleTogglePreviewAudio = useCallback(
    async (src: string) => {
      if (previewingAudioSrc === src) {
        audioEngineRef.current?.stopPreview();
        setPreviewingAudioSrc(null);
        return;
      }
      setIsPlaying(false);
      setPreviewingAudioSrc(src);
      await audioEngineRef.current?.previewBuiltinTrack(src, () => {
        setPreviewingAudioSrc((curr) => (curr === src ? null : curr));
      });
    },
    [previewingAudioSrc]
  );

  const handleAddBuiltinAudio = async (
    _trackId: string,
    name: string,
    src: string,
    duration: number,
    replaceExisting = false
  ) => {
    const a1Clips = project.clips.filter((c) => c.trackId === 'a1');
    const endPos = replaceExisting
      ? 0
      : a1Clips.reduce((acc, c) => Math.max(acc, c.startTime + c.duration), 0);
    const clipDuration = replaceExisting
      ? Math.min(duration, Math.max(8, totalDuration))
      : Math.min(duration, Math.max(8, totalDuration - endPos || 12));

    const newClip: TimelineClip = {
      id: makeId('audio'),
      trackId: 'a1',
      mediaType: 'audio',
      name,
      src,
      startTime: Number(endPos.toFixed(2)),
      duration: Number(clipDuration.toFixed(2)),
      sourceStart: 0,
      sourceDuration: duration,
      speed: 1,
      opacity: 100,
      scale: 1,
      offsetX: 0,
      offsetY: 0,
      kenBurns: 'none',
      transitionIn: 'none',
      transitionDuration: 0,
      color: { ...DEFAULT_COLOR },
      audio: {
        volume: 85,
        fadeIn: 0.6,
        fadeOut: 1.0,
        bass: 1,
        mid: 0,
        treble: 1,
        normalize: true,
        muted: false,
      },
      waveformPeaks: generatePseudoWaveform(src, 72),
    };
    commitProject((prev) => ({
      ...prev,
      clips: replaceExisting
        ? [...prev.clips.filter((c) => c.trackId !== 'a1'), newClip]
        : [...prev.clips, newClip],
    }));
    setSelectedClipId(newClip.id);
  };

  const handleRecordVoiceoverComplete = async (blob: Blob, durationSec: number) => {
    const key = makeId('vo');
    await saveMediaBlob(key, blob);
    const url = URL.createObjectURL(blob);
    const peaks = await audioEngineRef.current?.getWaveformForSrc(url);
    const newClip: TimelineClip = {
      id: makeId('voice'),
      trackId: 'a2',
      mediaType: 'audio',
      name: lang === 'bn' ? 'ভয়েসওভার রেকর্ড' : 'Voiceover Recording',
      src: url,
      localAssetKey: key,
      startTime: Number(currentTime.toFixed(2)),
      duration: Number(durationSec.toFixed(2)),
      sourceStart: 0,
      sourceDuration: durationSec,
      speed: 1,
      opacity: 100,
      scale: 1,
      offsetX: 0,
      offsetY: 0,
      kenBurns: 'none',
      transitionIn: 'none',
      transitionDuration: 0,
      color: { ...DEFAULT_COLOR },
      audio: {
        volume: 100,
        fadeIn: 0.15,
        fadeOut: 0.25,
        bass: 2,
        mid: 2,
        treble: 1,
        normalize: true,
        muted: false,
      },
      waveformPeaks: peaks && peaks.length > 0 ? peaks : generatePseudoWaveform(key, 64),
    };
    commitProject((prev) => ({
      ...prev,
      clips: [...prev.clips, newClip],
    }));
    setSelectedClipId(newClip.id);
  };

  const handleAddAiVoiceToTimeline = async (
    blob: Blob,
    title: string,
    spokenText: string,
    addCaption: boolean
  ) => {
    const key = makeId('tts');
    await saveMediaBlob(key, blob);
    const url = URL.createObjectURL(blob);

    // Measure exact decoded audio duration & extract real waveform peaks
    const buf = await audioEngineRef.current?.loadAudioBuffer(url);
    const exactDur = buf && Number.isFinite(buf.duration) && buf.duration > 0.2 ? buf.duration : 4.0;
    const peaks = buf
      ? extractPeaksFromBuffer(buf, 72)
      : generatePseudoWaveform(key, 64);

    const startAt = Number(currentTime.toFixed(2));
    const durFixed = Number(exactDur.toFixed(2));

    const voiceClip: TimelineClip = {
      id: makeId('aivoice'),
      trackId: 'a2',
      mediaType: 'audio',
      name: title,
      src: url,
      localAssetKey: key,
      startTime: startAt,
      duration: durFixed,
      sourceStart: 0,
      sourceDuration: durFixed,
      speed: 1,
      opacity: 100,
      scale: 1,
      offsetX: 0,
      offsetY: 0,
      kenBurns: 'none',
      transitionIn: 'none',
      transitionDuration: 0,
      color: { ...DEFAULT_COLOR },
      audio: {
        volume: 110,
        fadeIn: 0.08,
        fadeOut: 0.15,
        bass: 1,
        mid: 2,
        treble: 2,
        normalize: true,
        muted: false,
      },
      waveformPeaks: peaks,
    };

    const clipsToAdd: TimelineClip[] = [voiceClip];
    if (addCaption && spokenText.trim()) {
      clipsToAdd.push({
        id: makeId('ttscap'),
        trackId: 't1',
        mediaType: 'text',
        name: spokenText.trim().slice(0, 32),
        src: '',
        startTime: startAt,
        duration: durFixed,
        sourceStart: 0,
        sourceDuration: durFixed,
        speed: 1,
        opacity: 100,
        scale: 1,
        offsetX: 0,
        offsetY: 0,
        kenBurns: 'none',
        transitionIn: 'none',
        transitionDuration: 0,
        color: { ...DEFAULT_COLOR },
        audio: {
          volume: 0,
          fadeIn: 0,
          fadeOut: 0,
          bass: 0,
          mid: 0,
          treble: 0,
          normalize: false,
          muted: false,
        },
        textStyle: {
          text: spokenText.trim().slice(0, 90),
          fontSize: 48,
          color: '#F8FAFC',
          bgColor: '#090B0F',
          bgOpacity: 0.72,
          yPercent: 78,
          animation: 'fade',
          fontWeight: 'bold',
        },
      });
    }

    commitProject((prev) => ({
      ...prev,
      clips: [...prev.clips, ...clipsToAdd],
    }));
    setSelectedClipId(voiceClip.id);
  };

  const handleAddTextOverlay = (text: string, animation: TextAnimation, color: string) => {
    const newClip: TimelineClip = {
      id: makeId('text'),
      trackId: 't1',
      mediaType: 'text',
      name: text.slice(0, 32),
      src: '',
      startTime: Number(currentTime.toFixed(2)),
      duration: 3.5,
      sourceStart: 0,
      sourceDuration: 3.5,
      speed: 1,
      opacity: 100,
      scale: 1,
      offsetX: 0,
      offsetY: 0,
      kenBurns: 'none',
      transitionIn: 'none',
      transitionDuration: 0,
      color: { ...DEFAULT_COLOR },
      audio: {
        volume: 0,
        fadeIn: 0,
        fadeOut: 0,
        bass: 0,
        mid: 0,
        treble: 0,
        normalize: false,
        muted: false,
      },
      textStyle: {
        text,
        fontSize: 54,
        color,
        bgColor: '#090B0F',
        bgOpacity: 0.65,
        yPercent: 76,
        animation,
        fontWeight: 'bold',
      },
    };
    commitProject((prev) => ({
      ...prev,
      clips: [...prev.clips, newClip],
    }));
    setSelectedClipId(newClip.id);
  };

  // AI Tool 1: Auto-Color Correction
  const handleRunAiAutoColor = async (mood: string) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const targetClip =
      selectedClip && (selectedClip.mediaType === 'video' || selectedClip.mediaType === 'image')
        ? selectedClip
        : project.clips.find(
            (c) =>
              (c.mediaType === 'video' || c.mediaType === 'image') &&
              currentTime >= c.startTime &&
              currentTime < c.startTime + c.duration
          ) ?? project.clips.find((c) => c.mediaType === 'video' || c.mediaType === 'image');

    if (!targetClip) return;

    setAiBusy('color');
    setAiMessage(null);
    try {
      const dataUrl = canvas.toDataURL('image/jpeg', 0.8);
      const base64 = dataUrl.split(',')[1];
      const res = await fetch('/api/ai/auto-color', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageBase64: base64,
          mimeType: 'image/jpeg',
          clipTitle: targetClip.name,
          targetMood: mood,
          lang,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Auto-color request failed.');

      const graded: ColorGrading = {
        presetId: data.presetId || 'teal-orange',
        brightness: Math.min(150, Math.max(50, Number(data.brightness) || 102)),
        contrast: Math.min(150, Math.max(50, Number(data.contrast) || 112)),
        saturation: Math.min(200, Math.max(0, Number(data.saturation) || 110)),
        temperature: Math.min(50, Math.max(-50, Number(data.temperature) || 0)),
        vignette: Math.min(100, Math.max(0, Number(data.vignette) || 18)),
        fade: Math.min(40, Math.max(0, Number(data.fade) || 4)),
        sharpness: Math.min(50, Math.max(0, Number(data.sharpness) || 10)),
        blur: 0,
      };
      handleUpdateClip(targetClip.id, { color: graded });
      setSelectedClipId(targetClip.id);
      setAiMessage(data.summary || (lang === 'bn' ? 'অটো-কালার কারেকশন সম্পন্ন!' : 'Auto-color applied!'));
    } catch (err) {
      setAiMessage((err as Error).message);
    } finally {
      setAiBusy(null);
    }
  };

  // AI Tool 2: AI Auto-Edit Director
  const handleRunAiAutoEdit = async (goal: string) => {
    const visualClips = project.clips.filter(
      (c) => c.trackId === 'v1' && (c.mediaType === 'video' || c.mediaType === 'image')
    );
    if (visualClips.length === 0) return;

    setActiveTab('ai');
    setAiBusy('edit');
    setAiMessage(null);
    try {
      const res = await fetch('/api/ai/auto-edit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          clips: visualClips.map((c) => ({
            id: c.id,
            name: c.name,
            type: c.mediaType,
            duration: c.duration,
          })),
          aspectRatio: project.aspectRatio,
          goal,
          lang,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Auto-edit failed.');

      const preset = COLOR_PRESETS.find((p) => p.id === data.colorPreset) ?? COLOR_PRESETS[1];
      const clipMap = new Map(visualClips.map((c) => [c.id, c]));
      const sequence: Array<{
        clipId: string;
        duration: number;
        transitionIn: TransitionType;
        transitionDuration: number;
        speed: number;
      }> = Array.isArray(data.sequence) ? data.sequence : [];

      let cursor = 0;
      const updatedVisuals: TimelineClip[] = [];
      const seenIds = new Set<string>();

      for (const item of sequence) {
        const orig = clipMap.get(item.clipId);
        if (!orig || seenIds.has(orig.id)) continue;
        seenIds.add(orig.id);
        const dur = Math.min(8, Math.max(1.5, Number(item.duration) || orig.duration));
        updatedVisuals.push({
          ...orig,
          startTime: Number(cursor.toFixed(2)),
          duration: Number(dur.toFixed(2)),
          transitionIn: (item.transitionIn as TransitionType) || 'dissolve',
          transitionDuration: Math.min(1.5, Math.max(0.3, Number(item.transitionDuration) || 0.6)),
          speed: Math.min(2, Math.max(0.5, Number(item.speed) || 1)),
          color: { ...preset.values },
        });
        cursor += dur;
      }

      // Append any remaining V1 clips not explicitly listed
      for (const orig of visualClips) {
        if (!seenIds.has(orig.id)) {
          updatedVisuals.push({
            ...orig,
            startTime: Number(cursor.toFixed(2)),
            color: { ...preset.values },
          });
          cursor += orig.duration;
        }
      }

      const aiCaptions: TimelineClip[] = Array.isArray(data.captions)
        ? data.captions.map((cap: { text: string; startTime: number; duration: number; animation: string }) => ({
            id: makeId('aicap'),
            trackId: 't1',
            mediaType: 'text' as const,
            name: String(cap.text || 'Caption').slice(0, 32),
            src: '',
            startTime: Math.max(0, Number(cap.startTime) || 0),
            duration: Math.max(1.2, Number(cap.duration) || 2.5),
            sourceStart: 0,
            sourceDuration: 3,
            speed: 1,
            opacity: 100,
            scale: 1,
            offsetX: 0,
            offsetY: 0,
            kenBurns: 'none' as const,
            transitionIn: 'none' as const,
            transitionDuration: 0,
            color: { ...DEFAULT_COLOR },
            audio: {
              volume: 0,
              fadeIn: 0,
              fadeOut: 0,
              bass: 0,
              mid: 0,
              treble: 0,
              normalize: false,
              muted: false,
            },
            textStyle: {
              text: String(cap.text || ''),
              fontSize: 52,
              color: '#F8FAFC',
              bgColor: '#090B0F',
              bgOpacity: 0.68,
              yPercent: 76,
              animation: (['none', 'fade', 'pop', 'slide-up'].includes(cap.animation)
                ? cap.animation
                : 'slide-up') as TextAnimation,
              fontWeight: 'bold' as const,
            },
          }))
        : [];

      commitProject((prev) => {
        const others = prev.clips.filter((c) => c.trackId !== 'v1' && c.trackId !== 't1');
        // Adjust existing A1 duration to match new edit length
        const adjustedOthers = others.map((c) =>
          c.trackId === 'a1' && c.startTime === 0
            ? { ...c, duration: Number(Math.max(4, cursor).toFixed(2)) }
            : c
        );
        return {
          ...prev,
          clips: [...updatedVisuals, ...aiCaptions, ...adjustedOthers],
        };
      });
      setCurrentTime(0);
      setAiMessage(data.summary || (lang === 'bn' ? 'এআই অটো-এডিট সম্পন্ন হয়েছে!' : 'AI Auto-Edit applied!'));
    } catch (err) {
      setAiMessage((err as Error).message);
    } finally {
      setAiBusy(null);
    }
  };

  // AI Tool 3: AI Captions
  const handleRunAiCaptions = async (topic: string, style: string) => {
    setAiBusy('captions');
    setAiMessage(null);
    try {
      const res = await fetch('/api/ai/captions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          topic: topic || project.title,
          durationSec: totalDuration,
          style,
          lang,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Caption generation failed.');

      const caps: TimelineClip[] = (data.captions || []).map(
        (cap: { text: string; startTime: number; duration: number; animation: string }) => ({
          id: makeId('cap'),
          trackId: 't1',
          mediaType: 'text' as const,
          name: String(cap.text).slice(0, 30),
          src: '',
          startTime: Math.max(0, Number(cap.startTime) || 0),
          duration: Math.max(1.2, Number(cap.duration) || 2.5),
          sourceStart: 0,
          sourceDuration: 3,
          speed: 1,
          opacity: 100,
          scale: 1,
          offsetX: 0,
          offsetY: 0,
          kenBurns: 'none' as const,
          transitionIn: 'none' as const,
          transitionDuration: 0,
          color: { ...DEFAULT_COLOR },
          audio: {
            volume: 0,
            fadeIn: 0,
            fadeOut: 0,
            bass: 0,
            mid: 0,
            treble: 0,
            normalize: false,
            muted: false,
          },
          textStyle: {
            text: String(cap.text),
            fontSize: 52,
            color: '#F8FAFC',
            bgColor: '#090B0F',
            bgOpacity: 0.7,
            yPercent: 77,
            animation: (['none', 'fade', 'pop', 'slide-up'].includes(cap.animation)
              ? cap.animation
              : 'pop') as TextAnimation,
            fontWeight: 'bold' as const,
          },
        })
      );

      commitProject((prev) => ({
        ...prev,
        clips: prev.clips.filter((c) => c.trackId !== 't1').concat(caps),
      }));
      setAiMessage(
        lang === 'bn'
          ? `${caps.length}টি টাইমড ক্যাপশন T1 ট্র্যাকে যোগ করা হয়েছে।`
          : `Added ${caps.length} timed captions to track T1.`
      );
    } catch (err) {
      setAiMessage((err as Error).message);
    } finally {
      setAiBusy(null);
    }
  };

  const handleLoadProject = async (projectId: string, source: 'cloud' | 'local') => {
    let loaded: VideoProject | null = null;
    if (source === 'cloud' && user) {
      loaded = await loadCloudProject(user, projectId);
    }
    if (!loaded) {
      loaded = await loadLocalProject(projectId);
    }
    if (loaded) {
      const hydrated = await hydrateProjectBlobs(loaded);
      setProject(hydrated);
      setUndoStack([]);
      setRedoStack([]);
      setCurrentTime(0);
      setSelectedClipId(hydrated.clips[0]?.id ?? null);
      setShowProjectsModal(false);
    }
  };

  const handleCreateNewProject = () => {
    const newProj = createNewProject(
      makeId('proj'),
      lang === 'bn' ? 'নতুন ভিডিও প্রজেক্ট' : 'New Studio Project'
    );
    setProject(newProj);
    setUndoStack([]);
    setRedoStack([]);
    setCurrentTime(0);
    setSelectedClipId(newProj.clips[0]?.id ?? null);
    setShowProjectsModal(false);
  };

  const handleDeleteProject = async (projectId: string) => {
    await deleteLocalProject(projectId);
    if (user) {
      await deleteCloudProject(user, projectId);
    }
    const list = await listLocalProjects();
    setLocalProjects(list);
  };

  const mobileToolTabs: { id: LeftTab; icon: React.ReactNode; label: string }[] = [
    { id: 'media', icon: <Film className="w-[18px] h-[18px]" />, label: copy.tabs.media },
    { id: 'ai', icon: <Wand2 className="w-[18px] h-[18px]" />, label: copy.tabs.ai },
    { id: 'filters', icon: <SlidersHorizontal className="w-[18px] h-[18px]" />, label: copy.tabs.filters },
    { id: 'color', icon: <Palette className="w-[18px] h-[18px]" />, label: copy.tabs.color },
    { id: 'transitions', icon: <Blend className="w-[18px] h-[18px]" />, label: copy.tabs.transitions },
    { id: 'audio', icon: <AudioLines className="w-[18px] h-[18px]" />, label: copy.tabs.audio },
    { id: 'text', icon: <TypeIcon className="w-[18px] h-[18px]" />, label: copy.tabs.text },
  ];

  const leftToolPanelProps = {
    activeTab,
    lang,
    mediaLibrary,
    selectedClip,
    aiBusy,
    aiMessage,
    onSelectTab: setActiveTab,
    onUploadFiles: handleUploadFiles,
    onAddMediaToTimeline: handleAddMediaToTimeline,
    onAddBuiltinAudio: handleAddBuiltinAudio,
    previewingAudioSrc,
    onTogglePreviewAudio: handleTogglePreviewAudio,
    onRecordVoiceoverComplete: handleRecordVoiceoverComplete,
    onAddAiVoiceToTimeline: handleAddAiVoiceToTimeline,
    onAddTextOverlay: handleAddTextOverlay,
    onUpdateClip: handleUpdateClip,
    onApplyColorToAll: (color: ColorGrading) =>
      commitProject((prev) => ({
        ...prev,
        clips: prev.clips.map((c) =>
          c.mediaType === 'video' || c.mediaType === 'image' ? { ...c, color: { ...color } } : c
        ),
      })),
    onApplyGlslLutToAll: (glslLutId: string, glslLutIntensity: number) =>
      commitProject((prev) => ({
        ...prev,
        clips: prev.clips.map((c) =>
          c.mediaType === 'video' || c.mediaType === 'image'
            ? { ...c, color: { ...c.color, glslLutId, glslLutIntensity } }
            : c
        ),
      })),
    onRunAiAutoColor: handleRunAiAutoColor,
    onRunAiAutoEdit: handleRunAiAutoEdit,
    onRunAiCaptions: handleRunAiCaptions,
  };

  return (
    <div className="h-[100dvh] w-screen bg-[#090B0F] text-[#F1F5F9] flex flex-col overflow-hidden pt-safe">
      {/* Top Bar: Strict 3-Zone Contract */}
      <header className="h-11 sm:h-14 px-3 sm:px-6 border-b border-[#1D2230] bg-[#0D1016] flex items-center justify-between gap-2 sm:gap-6 shrink-0">
        {/* Zone 1: Single-line brand wordmark */}
        <a
          href="#studio"
          onClick={(e) => e.preventDefault()}
          className="text-base sm:text-lg font-display font-bold tracking-tight text-white whitespace-nowrap shrink-0"
        >
          {copy.brand}
        </a>

        {/* Zone 2: Clean single-line workspace navigation links (tablet/desktop) */}
        <nav className="hidden md:flex items-center gap-5 lg:gap-6 text-xs font-medium text-slate-300">
          <button
            type="button"
            onClick={() => setShowProjectsModal(true)}
            className="flex items-center gap-1.5 hover:text-white hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
          >
            <FolderOpen className="w-3.5 h-3.5 text-slate-400" />
            <span>{copy.projects}</span>
          </button>

          <button
            type="button"
            onClick={() => handleRunAiAutoEdit('Viral Reels Beat-Sync')}
            disabled={Boolean(aiBusy)}
            className="flex items-center gap-1.5 hover:text-white hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
          >
            <Wand2 className="w-3.5 h-3.5 text-indigo-400" />
            <span>{aiBusy === 'edit' ? copy.aiPanel.analyzing : copy.autoEdit}</span>
          </button>

          <button
            type="button"
            onClick={() => setShowProjectsModal(true)}
            className="flex items-center gap-1.5 hover:text-white hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
          >
            <Cloud className={`w-3.5 h-3.5 ${user ? 'text-emerald-400' : 'text-slate-400'}`} />
            <span>
              {user
                ? syncStatus === 'syncing'
                  ? copy.syncing
                  : copy.signedIn
                : copy.cloudSync}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setLang((l) => (l === 'bn' ? 'en' : 'bn'))}
            className="flex items-center gap-1.5 hover:text-white hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
          >
            <Globe className="w-3.5 h-3.5 text-slate-400" />
            <span>{lang === 'bn' ? 'English' : 'বাংলা'}</span>
          </button>

          <PWAInstallButton lang={lang} variant="nav" />
        </nav>

        {/* Zone 2 (Mobile compact actions) */}
        <nav className="flex md:hidden items-center gap-0.5 text-slate-300">
          <button
            type="button"
            onClick={() => setShowProjectsModal(true)}
            className="p-2 rounded-lg hover:bg-[#171B24] min-w-[38px] min-h-[38px] flex items-center justify-center"
            title={copy.projects}
            aria-label={copy.projects}
          >
            <FolderOpen className="w-4 h-4 text-slate-300" />
          </button>
          <button
            type="button"
            onClick={() => handleRunAiAutoEdit('Viral Reels Beat-Sync')}
            disabled={Boolean(aiBusy)}
            className="p-2 rounded-lg hover:bg-[#171B24] disabled:opacity-50 min-w-[38px] min-h-[38px] flex items-center justify-center"
            title={copy.autoEdit}
            aria-label={copy.autoEdit}
          >
            <Wand2 className="w-4 h-4 text-indigo-400" />
          </button>
          <button
            type="button"
            onClick={() => setShowProjectsModal(true)}
            className="p-2 rounded-lg hover:bg-[#171B24] min-w-[38px] min-h-[38px] flex items-center justify-center"
            title={copy.cloudSync}
            aria-label={copy.cloudSync}
          >
            <Cloud className={`w-4 h-4 ${user ? 'text-emerald-400' : 'text-slate-300'}`} />
          </button>
          <PWAInstallButton lang={lang} variant="icon" />

          <button
            type="button"
            onClick={() => setLang((l) => (l === 'bn' ? 'en' : 'bn'))}
            className="px-2 py-1.5 rounded-lg hover:bg-[#171B24] text-[11px] font-semibold text-slate-200 min-h-[38px] flex items-center justify-center"
            aria-label="Switch language"
          >
            {lang === 'bn' ? 'EN' : 'বাং'}
          </button>
        </nav>

        {/* Zone 3: Single Primary Action CTA */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setShowExportModal(true)}
            className="flex items-center gap-1.5 sm:gap-2 px-3 py-1.5 sm:px-4 sm:py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-xs font-semibold text-white transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{copy.export}</span>
          </button>
        </div>
      </header>

      {/* Main Studio Workspace */}
      <main className="flex-1 min-h-0 flex overflow-hidden relative">
        <div className="hidden lg:flex h-full shrink-0">
          <LeftToolPanel {...leftToolPanelProps} variant="desktop" />
        </div>

        <PreviewMonitor
          project={project}
          currentTime={currentTime}
          totalDuration={totalDuration}
          isPlaying={isPlaying}
          bypassColor={bypassColor}
          showSafeZone={showSafeZone}
          meterLevel={meterLevel}
          lang={lang}
          canUndo={undoStack.length > 0}
          canRedo={redoStack.length > 0}
          mediaCache={mediaCacheRef.current}
          onTogglePlay={handleTogglePlay}
          onSeek={handleSeek}
          onAspectChange={(aspectRatio: AspectRatio) =>
            commitProject((prev) => ({ ...prev, aspectRatio }))
          }
          onToggleBypassColor={setBypassColor}
          onToggleSafeZone={() => setShowSafeZone((s) => !s)}
          onSplitAtPlayhead={() => handleSplitClip()}
          onUndo={handleUndo}
          onRedo={handleRedo}
          canvasRef={canvasRef}
        />

        <div className="hidden lg:flex h-full shrink-0">
          <InspectorPanel
            clip={selectedClip}
            lang={lang}
            onUpdateClip={handleUpdateClip}
            onSplitClip={handleSplitClip}
            onDuplicateClip={handleDuplicateClip}
            onDeleteClip={handleDeleteClip}
            variant="desktop"
          />
        </div>
      </main>

      {/* Multi-Track Timeline */}
      <TimelineEditor
        tracks={project.tracks}
        clips={project.clips}
        selectedClipId={selectedClipId}
        currentTime={currentTime}
        totalDuration={totalDuration}
        lang={lang}
        onSeek={handleSeek}
        onSelectClip={(id, openTab) => {
          setSelectedClipId(id);
          if (openTab) {
            setActiveTab(openTab);
            if (window.innerWidth < 1024) {
              setMobileSheet('tool');
            }
          }
        }}
        onUpdateClip={handleUpdateClip}
        onToggleTrackFlag={(trackId, flag) =>
          commitProject((prev) => ({
            ...prev,
            tracks: prev.tracks.map((tr) => (tr.id === trackId ? { ...tr, [flag]: !tr[flag] } : tr)),
          }))
        }
        onSplitAtPlayhead={() => handleSplitClip()}
        onDeleteSelected={() => handleDeleteClip()}
      />

      {/* Mobile & Tablet Native-Style Bottom Tool Dock */}
      <nav
        aria-label="Studio tools"
        className="lg:hidden bg-[#0D1016] border-t border-[#1D2230] pb-safe shrink-0"
      >
        <div className="h-14 flex items-center overflow-x-auto no-scrollbar px-1.5 gap-1">
          {mobileToolTabs.map((tab) => {
            const isActive = mobileSheet === 'tool' && activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  if (mobileSheet === 'tool' && activeTab === tab.id) {
                    setMobileSheet('none');
                  } else {
                    setActiveTab(tab.id);
                    setMobileSheet('tool');
                  }
                }}
                className={`min-w-[56px] min-h-[44px] px-2 py-1 shrink-0 flex flex-col items-center justify-center gap-0.5 rounded-xl whitespace-nowrap transition-colors ${
                  isActive
                    ? 'bg-indigo-600/20 text-indigo-300 border border-indigo-500/40'
                    : 'text-slate-400 hover:text-slate-200 hover:bg-[#171B24] border border-transparent'
                }`}
              >
                {tab.icon}
                <span className="text-[10px] leading-none font-medium">{tab.label}</span>
              </button>
            );
          })}

          <button
            type="button"
            onClick={() => setMobileSheet((s) => (s === 'inspector' ? 'none' : 'inspector'))}
            className={`min-w-[56px] min-h-[44px] px-2 py-1 shrink-0 flex flex-col items-center justify-center gap-0.5 rounded-xl whitespace-nowrap transition-colors ${
              mobileSheet === 'inspector'
                ? 'bg-indigo-600/20 text-indigo-300 border border-indigo-500/40'
                : 'text-slate-400 hover:text-slate-200 hover:bg-[#171B24] border border-transparent'
            }`}
          >
            <Sliders className="w-[18px] h-[18px]" />
            <span className="text-[10px] leading-none font-medium">{copy.inspector.title}</span>
          </button>
        </div>
      </nav>

      {/* Mobile & Tablet Slide-Over / Bottom Sheet */}
      {mobileSheet !== 'none' && (
        <div
          className={`lg:hidden fixed inset-0 z-40 bg-black/65 backdrop-blur-sm flex items-end md:items-stretch ${
            mobileSheet === 'inspector' ? 'md:justify-end' : 'md:justify-start'
          }`}
          onClick={() => setMobileSheet('none')}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className={`w-full h-[68dvh] md:h-full bg-[#11141B] border-t md:border-t-0 border-[#242B3B] rounded-t-3xl md:rounded-none pb-safe shadow-2xl flex flex-col overflow-hidden ${
              mobileSheet === 'inspector'
                ? 'md:w-[340px] md:border-l'
                : 'md:w-[380px] md:border-r'
            }`}
          >
            <div className="md:hidden w-10 h-1 rounded-full bg-[#333C52] mx-auto mt-2.5 mb-0.5 shrink-0" />
            {mobileSheet === 'tool' ? (
              <LeftToolPanel
                {...leftToolPanelProps}
                variant="drawer"
                onCloseDrawer={() => setMobileSheet('none')}
              />
            ) : (
              <InspectorPanel
                clip={selectedClip}
                lang={lang}
                onUpdateClip={handleUpdateClip}
                onSplitClip={handleSplitClip}
                onDuplicateClip={handleDuplicateClip}
                onDeleteClip={handleDeleteClip}
                variant="drawer"
                onCloseDrawer={() => setMobileSheet('none')}
              />
            )}
          </div>
        </div>
      )}

      {/* Offline Export & Social Share Modal */}
      {showExportModal && (
        <ExportModal
          project={project}
          lang={lang}
          onClose={() => setShowExportModal(false)}
          onUpdateSettings={(exportPreset: ExportSettings, aspectRatio?: AspectRatio) =>
            commitProject((prev) => ({
              ...prev,
              exportPreset,
              aspectRatio: aspectRatio ?? prev.aspectRatio,
            }))
          }
        />
      )}

      {/* Multi-Device Cloud Sync & Projects Modal */}
      {showProjectsModal && (
        <ProjectsModal
          user={user}
          currentProject={project}
          localProjects={localProjects}
          cloudProjects={cloudProjects}
          syncStatus={syncStatus}
          lang={lang}
          onClose={() => setShowProjectsModal(false)}
          onSignIn={async () => {
            try {
              await signInWithGoogle();
            } catch (err) {
              console.error('Google sign-in failed:', err);
            }
          }}
          onSignOut={async () => {
            await signOutUser();
          }}
          onToggleAutoSave={(enabled) =>
            commitProject((prev) => ({ ...prev, autoSaveEnabled: enabled }), false)
          }
          onManualSync={async () => {
            if (!user) return;
            setSyncStatus('syncing');
            try {
              await syncProjectToCloud(user, project);
              setSyncStatus('synced');
            } catch {
              setSyncStatus('error');
            }
          }}
          onCreateNew={handleCreateNewProject}
          onRenameProject={(title) =>
            commitProject((prev) => ({ ...prev, title }), false)
          }
          onLoadProject={handleLoadProject}
          onDeleteProject={handleDeleteProject}
        />
      )}

      <OfflineIndicator lang={lang} />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <StudioApp />
    </ErrorBoundary>
  );
}
