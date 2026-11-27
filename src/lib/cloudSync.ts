import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Timestamp,
} from 'firebase/firestore';
import type { CloudProjectSummary, Language, VideoProject } from '../types/editor';
import { db, handleFirestoreError, OperationType } from './firebase';

function sanitizeId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, 128);
  return cleaned || 'project_default';
}

function sanitizeClipForCloud(clip: VideoProject['clips'][number]) {
  // Never store giant blob/data URIs inside Firestore 1MB doc; keep builtin/relative URLs & localAssetKey
  const safeSrc = clip.src.startsWith('blob:') || clip.src.startsWith('data:') ? '' : clip.src.slice(0, 300);
  return {
    id: sanitizeId(clip.id),
    trackId: String(clip.trackId).slice(0, 16),
    mediaType: clip.mediaType,
    name: String(clip.name || 'Clip').slice(0, 100),
    src: safeSrc,
    localAssetKey: clip.localAssetKey ? String(clip.localAssetKey).slice(0, 128) : '',
    startTime: Number(clip.startTime.toFixed(3)),
    duration: Number(clip.duration.toFixed(3)),
    sourceStart: Number(clip.sourceStart.toFixed(3)),
    sourceDuration: Number(clip.sourceDuration.toFixed(3)),
    speed: Number(clip.speed.toFixed(2)),
    opacity: Math.round(clip.opacity),
    scale: Number(clip.scale.toFixed(2)),
    offsetX: Math.round(clip.offsetX),
    offsetY: Math.round(clip.offsetY),
    kenBurns: clip.kenBurns,
    transitionIn: clip.transitionIn,
    transitionDuration: Number(clip.transitionDuration.toFixed(2)),
    color: {
      ...clip.color,
      glslLutId: String(clip.color.glslLutId ?? 'none').slice(0, 40),
      glslLutIntensity: Math.min(100, Math.max(0, Number(clip.color.glslLutIntensity ?? 100))),
    },
    audio: { ...clip.audio },
    textStyle: clip.textStyle ? { ...clip.textStyle, text: clip.textStyle.text.slice(0, 240) } : null,
    waveformPeaks: Array.isArray(clip.waveformPeaks) ? clip.waveformPeaks.slice(0, 72) : [],
  };
}

export async function ensureCloudUserProfile(user: User, preferredLang: Language): Promise<void> {
  const path = `users/${user.uid}/private/profile`;
  const profileRef = doc(db, 'users', user.uid, 'private', 'profile');
  try {
    const snap = await getDoc(profileRef);
    const displayName = (user.displayName || user.email?.split('@')[0] || 'Creator').slice(0, 100);
    const email = (user.email || 'user@framecut.local').slice(0, 254);

    if (!snap.exists()) {
      await setDoc(profileRef, {
        uid: user.uid,
        displayName,
        email,
        autoSyncEnabled: true,
        preferredLang,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(profileRef, {
        displayName,
        email,
        preferredLang,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function syncProjectToCloud(user: User, project: VideoProject): Promise<void> {
  const projectId = sanitizeId(project.id);
  const path = `users/${user.uid}/projects/${projectId}`;
  const ref = doc(db, 'users', user.uid, 'projects', projectId);

  const validFps = project.fps === 24 || project.fps === 60 ? project.fps : 30;
  const payload = {
    id: projectId,
    ownerId: user.uid,
    title: (project.title || 'Untitled Edit').trim().slice(0, 120) || 'Untitled Edit',
    aspectRatio: project.aspectRatio,
    fps: validFps,
    autoSaveEnabled: Boolean(project.autoSaveEnabled),
    lastDevice: (project.lastDevice || 'Web Studio').slice(0, 80),
    tracks: project.tracks.slice(0, 10).map((tr) => ({ ...tr })),
    clips: project.clips.slice(0, 60).map(sanitizeClipForCloud),
    exportPreset: {
      resolution: project.exportPreset.resolution,
      fps: project.exportPreset.fps,
      format: project.exportPreset.format,
      bitrateMbps: Math.min(50, Math.max(2, Number(project.exportPreset.bitrateMbps) || 14)),
    },
  };

  try {
    const existing = await getDoc(ref);
    if (!existing.exists()) {
      await setDoc(ref, {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        ...payload,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function loadCloudProject(user: User, projectId: string): Promise<VideoProject | null> {
  const safeId = sanitizeId(projectId);
  const path = `users/${user.uid}/projects/${safeId}`;
  const ref = doc(db, 'users', user.uid, 'projects', safeId);
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) return null;
    const data = snap.data();
    const ts = data.updatedAt as Timestamp | undefined;
    return {
      id: data.id,
      title: data.title,
      aspectRatio: data.aspectRatio,
      fps: data.fps,
      autoSaveEnabled: data.autoSaveEnabled,
      lastDevice: data.lastDevice,
      tracks: data.tracks || [],
      clips: (data.clips || []).map((c: Record<string, unknown>) => ({
        ...c,
        textStyle: c.textStyle ?? undefined,
      })),
      exportPreset: data.exportPreset,
      updatedAtMs: ts ? ts.toMillis() : Date.now(),
    } as VideoProject;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function deleteCloudProject(user: User, projectId: string): Promise<void> {
  const safeId = sanitizeId(projectId);
  const path = `users/${user.uid}/projects/${safeId}`;
  try {
    await deleteDoc(doc(db, 'users', user.uid, 'projects', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function subscribeToCloudProjects(
  user: User,
  onProjects: (projects: CloudProjectSummary[]) => void
): () => void {
  const path = `users/${user.uid}/projects`;
  const q = query(collection(db, 'users', user.uid, 'projects'), where('ownerId', '==', user.uid));

  return onSnapshot(
    q,
    (snapshot) => {
      const list: CloudProjectSummary[] = snapshot.docs.map((d) => {
        const data = d.data();
        const ts = data.updatedAt as Timestamp | undefined;
        return {
          id: data.id,
          title: data.title || 'Untitled',
          aspectRatio: data.aspectRatio || '9:16',
          fps: data.fps || 30,
          clipsCount: Array.isArray(data.clips) ? data.clips.length : 0,
          lastDevice: data.lastDevice || 'Cloud Device',
          updatedAtMs: ts ? ts.toMillis() : Date.now(),
        };
      });
      list.sort((a, b) => b.updatedAtMs - a.updatedAtMs);
      onProjects(list);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}
