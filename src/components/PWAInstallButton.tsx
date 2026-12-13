import React, { useState } from 'react';
import { Download, Share, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'sidebar' | 'settings';
}

export function PWAInstallButton({ variant = 'sidebar' }: PWAInstallButtonProps) {
  const { canInstallNative, isIOS, isInstalled, promptInstall } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    if (variant === 'settings') {
      return (
        <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-200">
          <Smartphone className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
          <span>Installed as standalone app</span>
        </div>
      );
    }
    return null;
  }

  if (!canInstallNative && !isIOS) {
    if (variant === 'settings') {
      return (
        <p className="text-[11px] text-slate-400">
          Installable as a standalone desktop or mobile app via your browser&apos;s address-bar install button.
        </p>
      );
    }
    return null;
  }

  return (
    <>
      <button
        type="button"
        onClick={() => {
          if (canInstallNative) {
            void promptInstall();
          } else if (isIOS) {
            setShowIOSGuide(true);
          }
        }}
        className={
          variant === 'settings'
            ? 'w-full inline-flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-lg bg-blue-600/20 hover:bg-blue-600/30 border border-blue-500/40 text-xs font-medium text-blue-200 transition-colors whitespace-nowrap'
            : 'w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs font-medium text-blue-200 hover:text-white bg-blue-600/15 hover:bg-blue-600/25 border border-blue-500/30 transition-colors'
        }
      >
        <span className="flex items-center gap-2">
          <Download className="w-3.5 h-3.5 text-blue-400 shrink-0" />
          <span>Install App</span>
        </span>
        {variant === 'sidebar' && (
          <span className="text-[10px] font-mono uppercase tracking-wider text-blue-300">
            PWA
          </span>
        )}
      </button>

      {showIOSGuide && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-black/70 backdrop-blur-xs"
            onClick={() => setShowIOSGuide(false)}
            aria-hidden="true"
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Install SPLENDID AI on iOS"
            className="relative z-10 w-full max-w-sm rounded-xl border border-white/10 bg-[#12161F] p-5 shadow-2xl space-y-3"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold font-display text-white">
                Install SPLENDID AI
              </h3>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                aria-label="Close install instructions"
                className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-white/5"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <ol className="space-y-2 text-xs text-slate-300 leading-relaxed list-decimal list-inside">
              <li>
                Tap the{' '}
                <Share className="inline w-3.5 h-3.5 text-blue-400 mx-0.5 align-text-bottom" />{' '}
                Share button in Safari&apos;s toolbar.
              </li>
              <li>
                Scroll down and select{' '}
                <span className="font-semibold text-white">Add to Home Screen</span>.
              </li>
              <li>
                Tap <span className="font-semibold text-white">Add</span> to launch SPLENDID AI in full-screen standalone mode.
              </li>
            </ol>
          </div>
        </div>
      )}
    </>
  );
}
