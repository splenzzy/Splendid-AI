import React from 'react';
import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div className="shrink-0 px-4 pt-1 flex justify-center">
      <div
        role="status"
        aria-live="polite"
        className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full liquid-glass-pill border-amber-400/40 text-xs font-medium text-amber-200"
      >
        <WifiOff className="w-3.5 h-3.5 text-amber-400 shrink-0" />
        <span>Offline mode — cached workspace ready; live AI &amp; search pause until reconnected</span>
      </div>
    </div>
  );
}
