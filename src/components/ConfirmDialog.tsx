import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, CheckCircle2, Loader2, X } from 'lucide-react';

export interface ConfirmDialogProps {
  isOpen: boolean;
  title: string;
  description: string;
  details?: string[];
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: 'primary' | 'danger';
  loading?: boolean;
  loadingLabel?: string;
  onConfirm: () => void | Promise<void>;
  onCancel: () => void;
}

export function ConfirmDialog({
  isOpen,
  title,
  description,
  details,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  variant = 'primary',
  loading = false,
  loadingLabel = 'Applying...',
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !loading) {
        e.stopPropagation();
        onCancel();
      }
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [isOpen, loading, onCancel]);

  if (!isOpen || typeof document === 'undefined') return null;

  const isDanger = variant === 'danger';

  return createPortal(
    <div className="fixed inset-0 z-[110] flex items-center justify-center p-4">
      <div
        className="fixed inset-0 bg-black/75 backdrop-blur-sm"
        onClick={() => {
          if (!loading) onCancel();
        }}
        aria-hidden="true"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-busy={loading}
        aria-labelledby="confirm-dialog-title"
        aria-describedby="confirm-dialog-description"
        className="relative z-10 w-full max-w-md rounded-3xl liquid-glass-surface p-5 space-y-4 shadow-[0_24px_64px_rgba(0,0,0,0.65)]"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <div
              className={`w-9 h-9 rounded-2xl border flex items-center justify-center shrink-0 ${
                isDanger
                  ? 'border-rose-400/35 bg-rose-500/15 text-rose-300'
                  : 'border-white/20 text-white'
              }`}
              style={
                !isDanger
                  ? {
                      backgroundColor: 'var(--glass-accent-tint)',
                      color: 'var(--glass-accent)',
                    }
                  : undefined
              }
            >
              {isDanger ? (
                <AlertTriangle className="w-4 h-4" />
              ) : (
                <CheckCircle2 className="w-4 h-4" />
              )}
            </div>
            <div className="min-w-0">
              <h3
                id="confirm-dialog-title"
                className="text-sm font-semibold font-display text-white leading-snug"
              >
                {title}
              </h3>
              <p
                id="confirm-dialog-description"
                className="text-xs text-slate-300 mt-1 leading-relaxed"
              >
                {description}
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={loading}
            onClick={onCancel}
            aria-label="Close confirmation dialog"
            className="p-1.5 rounded-full liquid-glass-pill text-slate-400 hover:text-white disabled:opacity-40 shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        {details && details.length > 0 && (
          <ul className="rounded-2xl bg-black/35 border border-white/[0.1] px-3.5 py-2.5 space-y-1.5 max-h-44 overflow-y-auto">
            {details.map((item, idx) => (
              <li
                key={`${idx}-${item}`}
                className="flex items-start gap-2 text-xs text-slate-200 leading-relaxed"
              >
                <span
                  aria-hidden="true"
                  className="mt-1.5 w-1.5 h-1.5 rounded-full shrink-0"
                  style={{
                    backgroundColor: isDanger ? '#fb7185' : 'var(--glass-accent)',
                  }}
                />
                <span className="break-words">{item}</span>
              </li>
            ))}
          </ul>
        )}

        <div className="flex items-center justify-end gap-2 pt-1">
          <button
            type="button"
            disabled={loading}
            onClick={onCancel}
            className="px-4 py-2 rounded-full liquid-glass-pill text-xs font-medium text-slate-200 hover:text-white disabled:opacity-40 whitespace-nowrap shrink-0"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={() => void onConfirm()}
            className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-semibold text-white whitespace-nowrap shrink-0 disabled:opacity-60 transition-all ${
              isDanger
                ? 'bg-gradient-to-b from-rose-500 to-rose-600 border border-rose-300/40 shadow-[0_6px_20px_rgba(244,63,94,0.4)] hover:brightness-110'
                : 'liquid-drop-btn'
            }`}
          >
            {loading && <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />}
            <span>{loading ? loadingLabel : confirmLabel}</span>
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
