import React from 'react';
import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/usePWAInstall';
import type { Language } from '../types/editor';

export const OfflineIndicator: React.FC<{ lang: Language }> = ({ lang }) => {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div className="fixed bottom-14 lg:bottom-4 left-3 z-50 flex items-center gap-2 rounded-lg bg-amber-600/95 border border-amber-400/50 px-3 py-1.5 text-xs font-medium text-white shadow-lg">
      <WifiOff className="w-3.5 h-3.5 shrink-0" />
      <span>
        {lang === 'bn'
          ? 'অফলাইন মোড — লোকাল এডিটিং ও রেন্ডারিং চালু আছে'
          : 'Offline Mode — Local editing & rendering active'}
      </span>
    </div>
  );
};
