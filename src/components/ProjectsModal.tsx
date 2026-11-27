import React from 'react';
import type { User } from 'firebase/auth';
import { Cloud, Laptop, LogIn, LogOut, Plus, RefreshCw, Trash2, X } from 'lucide-react';
import { t } from '../lib/i18n';
import type { CloudProjectSummary, Language, VideoProject } from '../types/editor';
import { PWAInstallButton } from './PWAInstallButton';

interface ProjectsModalProps {
  user: User | null;
  currentProject: VideoProject;
  localProjects: VideoProject[];
  cloudProjects: CloudProjectSummary[];
  syncStatus: 'idle' | 'syncing' | 'synced' | 'error';
  lang: Language;
  onClose: () => void;
  onSignIn: () => void;
  onSignOut: () => void;
  onToggleAutoSave: (enabled: boolean) => void;
  onManualSync: () => void;
  onCreateNew: () => void;
  onRenameProject: (title: string) => void;
  onLoadProject: (projectId: string, source: 'cloud' | 'local') => void;
  onDeleteProject: (projectId: string) => void;
}

export const ProjectsModal: React.FC<ProjectsModalProps> = ({
  user,
  currentProject,
  localProjects,
  cloudProjects,
  syncStatus,
  lang,
  onClose,
  onSignIn,
  onSignOut,
  onToggleAutoSave,
  onManualSync,
  onCreateNew,
  onRenameProject,
  onLoadProject,
  onDeleteProject,
}) => {
  const copy = t(lang);

  // Merge cloud & local project lists by ID (cloud takes precedence when signed in)
  const merged = new Map<
    string,
    {
      id: string;
      title: string;
      aspectRatio: string;
      fps: number;
      clipsCount: number;
      lastDevice: string;
      updatedAtMs: number;
      source: 'cloud' | 'local';
    }
  >();

  localProjects.forEach((p) => {
    merged.set(p.id, {
      id: p.id,
      title: p.title,
      aspectRatio: p.aspectRatio,
      fps: p.fps,
      clipsCount: p.clips.length,
      lastDevice: p.lastDevice,
      updatedAtMs: p.updatedAtMs,
      source: 'local',
    });
  });

  cloudProjects.forEach((p) => {
    merged.set(p.id, {
      ...p,
      source: 'cloud',
    });
  });

  const sortedList = Array.from(merged.values()).sort((a, b) => b.updatedAtMs - a.updatedAtMs);

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4">
      <div className="w-full max-w-2xl bg-[#11141B] border border-[#242B3B] rounded-xl overflow-hidden shadow-2xl flex flex-col max-h-[90dvh]">
        <div className="px-4 sm:px-6 py-3 sm:py-4 border-b border-[#1D2230] flex items-center justify-between gap-3">
          <h2 className="text-sm sm:text-base font-semibold text-white truncate">{copy.projectsModal.title}</h2>
          <button
            type="button"
            onClick={onClose}
            className="p-2 -mr-1 rounded-lg text-slate-400 hover:text-white hover:bg-[#1A1F2C] shrink-0"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 sm:p-6 overflow-y-auto space-y-5">
          {/* Active Project Rename */}
          <label className="block space-y-1.5">
            <span className="text-xs font-medium text-slate-400">
              {lang === 'bn' ? 'বর্তমান প্রজেক্টের নাম' : 'Active Project Title'}
            </span>
            <input
              type="text"
              maxLength={120}
              value={currentProject.title}
              onChange={(e) => onRenameProject(e.target.value)}
              className="w-full bg-[#161A23] border border-[#242B3B] rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-indigo-500"
            />
          </label>

          {/* Cloud Sync Auth Card */}
          <div className="p-4 rounded-xl bg-[#161A23] border border-[#242B3B] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            {user ? (
              <>
                <div className="space-y-1">
                  <div className="flex items-center gap-2 text-sm font-medium text-white">
                    <Cloud className="w-4 h-4 text-emerald-400" />
                    <span>{user.displayName || user.email}</span>
                  </div>
                  <div className="text-xs text-slate-400">{user.email}</div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={onManualSync}
                    disabled={syncStatus === 'syncing'}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-xs font-medium text-white transition-colors"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${syncStatus === 'syncing' ? 'animate-spin' : ''}`} />
                    <span>{copy.projectsModal.syncNow}</span>
                  </button>
                  <button
                    type="button"
                    onClick={onSignOut}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#202636] hover:bg-[#2A3246] text-xs font-medium text-slate-200 transition-colors"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>{lang === 'bn' ? 'লগআউট' : 'Sign Out'}</span>
                  </button>
                </div>
              </>
            ) : (
              <>
                <div className="space-y-1">
                  <div className="text-sm font-medium text-white">{copy.cloudSync}</div>
                  <p className="text-xs text-slate-400">{copy.projectsModal.signInPrompt}</p>
                </div>
                <button
                  type="button"
                  onClick={onSignIn}
                  className="flex items-center gap-2 px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-xs font-semibold text-white transition-colors shrink-0"
                >
                  <LogIn className="w-4 h-4" />
                  <span>{copy.signIn}</span>
                </button>
              </>
            )}
          </div>

          <PWAInstallButton lang={lang} variant="card" />

          {/* Auto-Save Toggle & New Project */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="flex items-center gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={currentProject.autoSaveEnabled}
                onChange={(e) => onToggleAutoSave(e.target.checked)}
                className="rounded border-[#2D3548] bg-[#161A23] text-indigo-600"
              />
              <span className="text-xs font-medium text-slate-200">{copy.projectsModal.autoSaveLabel}</span>
            </label>

            <button
              type="button"
              onClick={onCreateNew}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#1A1F2C] hover:bg-indigo-600 border border-[#2A3246] text-xs font-medium text-white transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{copy.projectsModal.newProject}</span>
            </button>
          </div>

          {/* Synced & Local Projects Table */}
          <div className="space-y-2">
            {sortedList.map((item) => {
              const isCurrent = item.id === currentProject.id;
              return (
                <div
                  key={item.id}
                  className={`p-3.5 rounded-lg border flex items-center justify-between gap-3 ${
                    isCurrent
                      ? 'bg-indigo-950/30 border-indigo-500/60'
                      : 'bg-[#151923] border-[#222836]'
                  }`}
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-medium text-white truncate">{item.title}</span>
                      {isCurrent && (
                        <span className="text-[11px] font-medium text-indigo-300">
                          · {copy.projectsModal.currentBadge}
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-400 font-mono-tabular">
                      <span className="inline-flex items-center gap-1">
                        {item.source === 'cloud' ? (
                          <Cloud className="w-3 h-3 text-emerald-400" />
                        ) : (
                          <Laptop className="w-3 h-3 text-slate-400" />
                        )}
                        {item.source === 'cloud' ? 'Cloud' : 'Local'}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{item.aspectRatio}</span>
                      <span aria-hidden="true">·</span>
                      <span>{item.clipsCount} clips</span>
                      <span aria-hidden="true">·</span>
                      <span className="truncate max-w-[140px]">{item.lastDevice}</span>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {!isCurrent && (
                      <button
                        type="button"
                        onClick={() => onLoadProject(item.id, item.source)}
                        className="px-3 py-1.5 rounded-md bg-indigo-600 hover:bg-indigo-500 text-xs font-medium text-white transition-colors"
                      >
                        {copy.projectsModal.openBtn}
                      </button>
                    )}
                    {sortedList.length > 1 && (
                      <button
                        type="button"
                        onClick={() => onDeleteProject(item.id)}
                        className="p-1.5 rounded-md bg-[#1D2230] hover:bg-red-950/70 text-slate-400 hover:text-red-300 transition-colors"
                        title="Delete Project"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
