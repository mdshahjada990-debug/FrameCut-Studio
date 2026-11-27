import React, { useState } from 'react';
import { Download, MoreVertical, Share, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import type { Language } from '../types/editor';

interface PWAInstallButtonProps {
  lang: Language;
  variant?: 'nav' | 'icon' | 'card';
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  lang,
  variant = 'nav',
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  const label = lang === 'bn' ? 'অ্যাপ ইনস্টল' : 'Install App';

  const handleClick = async () => {
    if (isInstallable) {
      const accepted = await install();
      if (accepted) return;
    }
    setShowGuide(true);
  };

  return (
    <>
      {variant === 'icon' ? (
        <button
          type="button"
          onClick={handleClick}
          className="p-2 rounded-lg hover:bg-[#171B24] min-w-[38px] min-h-[38px] flex items-center justify-center text-indigo-300"
          title={label}
          aria-label={label}
        >
          <Smartphone className="w-4 h-4" />
        </button>
      ) : variant === 'card' ? (
        <button
          type="button"
          onClick={handleClick}
          className="w-full p-3.5 rounded-xl bg-indigo-950/35 hover:bg-indigo-950/55 border border-indigo-500/40 flex items-center justify-between gap-3 text-left transition-colors"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-indigo-600/25 border border-indigo-500/40 flex items-center justify-center text-indigo-300 shrink-0">
              <Smartphone className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="text-xs font-semibold text-white truncate">
                {lang === 'bn' ? 'মোবাইল বা ডেস্কটপে ইনস্টল করুন' : 'Install FrameCut App'}
              </div>
              <div className="text-[11px] text-slate-400 truncate">
                {lang === 'bn'
                  ? 'হোম স্ক্রিন থেকে অফলাইনেই অ্যাপের মতো ব্যবহার করুন'
                  : 'Launch from home screen & edit offline'}
              </div>
            </div>
          </div>
          <span className="px-3 py-1.5 rounded-lg bg-indigo-600 text-xs font-semibold text-white shrink-0">
            {lang === 'bn' ? 'ইনস্টল' : 'Install'}
          </span>
        </button>
      ) : (
        <button
          type="button"
          onClick={handleClick}
          className="flex items-center gap-1.5 hover:text-white hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 text-indigo-300"
        >
          <Smartphone className="w-3.5 h-3.5" />
          <span>{label}</span>
        </button>
      )}

      {showGuide && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4"
          onClick={() => setShowGuide(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm bg-[#11141B] border border-[#242B3B] rounded-xl overflow-hidden shadow-2xl"
          >
            <div className="px-5 py-3.5 border-b border-[#1D2230] flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Smartphone className="w-4 h-4 text-indigo-400" />
                <h3 className="text-sm font-semibold text-white">
                  {lang === 'bn' ? 'মোবাইলে অ্যাপ ইনস্টল করুন' : 'Install FrameCut on Mobile'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-[#1A1F2C]"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs text-slate-300 leading-relaxed">
              {isInstallable && (
                <button
                  type="button"
                  onClick={async () => {
                    const ok = await install();
                    if (ok) setShowGuide(false);
                  }}
                  className="w-full py-2.5 px-4 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-xs font-semibold text-white flex items-center justify-center gap-2"
                >
                  <Download className="w-4 h-4" />
                  <span>{lang === 'bn' ? 'এখনই ইনস্টল করুন' : 'Install Now'}</span>
                </button>
              )}

              {isIOS ? (
                <div className="p-3.5 rounded-lg bg-[#161A23] border border-[#232938] space-y-2">
                  <div className="font-semibold text-white">
                    {lang === 'bn' ? 'iPhone / iPad (Safari):' : 'iPhone / iPad (Safari):'}
                  </div>
                  <p className="flex items-start gap-2">
                    <Share className="w-4 h-4 text-indigo-400 shrink-0 mt-0.5" />
                    <span>
                      {lang === 'bn'
                        ? '১. Safari ব্রাউজারের নিচের Share বাটনে ট্যাপ করুন।'
                        : '1. Tap the Share button in the Safari toolbar.'}
                    </span>
                  </p>
                  <p>
                    {lang === 'bn'
                      ? '২. নিচে স্ক্রল করে "Add to Home Screen" সিলেক্ট করে Add চাপুন।'
                      : '2. Scroll down and tap "Add to Home Screen", then tap Add.'}
                  </p>
                </div>
              ) : (
                <div className="p-3.5 rounded-lg bg-[#161A23] border border-[#232938] space-y-2">
                  <div className="font-semibold text-white">
                    {lang === 'bn' ? 'Android (Chrome / Edge):' : 'Android (Chrome / Edge):'}
                  </div>
                  <p className="flex items-start gap-2">
                    <MoreVertical className="w-4 h-4 text-indigo-400 shrink-0 mt-0.5" />
                    <span>
                      {lang === 'bn'
                        ? '১. ব্রাউজারের উপরের ডানদিকে থ্রি-ডট (⋮) মেনুতে ট্যাপ করুন।'
                        : '1. Tap the three-dot (⋮) menu in the top-right corner of Chrome.'}
                    </span>
                  </p>
                  <p>
                    {lang === 'bn'
                      ? '২. "Install app" অথবা "Add to Home screen" অপশনে ট্যাপ করে ইনস্টল করুন।'
                      : '2. Tap "Install app" or "Add to Home screen" to install.'}
                  </p>
                  <p className="text-[11px] text-slate-400 pt-1">
                    {lang === 'bn'
                      ? 'নোট: সরাসরি ব্রাউজার ট্যাবে অ্যাপটি খুললে ১-ট্যাপ ইনস্টল পপআপ দেখা যাবে।'
                      : 'Tip: Open the app directly in a standalone browser tab for 1-tap native install.'}
                  </p>
                </div>
              )}

              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="w-full py-2 rounded-lg bg-[#1A1F2C] hover:bg-[#242B3C] border border-[#2A3246] text-xs font-medium text-slate-200"
              >
                {lang === 'bn' ? 'বন্ধ করুন' : 'Close'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
