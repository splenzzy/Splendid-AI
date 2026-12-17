import React, { useEffect } from 'react';
import { Activity, RefreshCw, ShieldCheck, X } from 'lucide-react';
import type { HealthStatus } from '../types';

export interface HealthStatusContentProps {
  health: HealthStatus | null;
  loading: boolean;
  error: string | null;
  onRefresh: () => void;
}

interface HealthModalProps extends HealthStatusContentProps {
  isOpen: boolean;
  onClose: () => void;
}

const ENV_VAR_DETAILS: {
  key: keyof HealthStatus['keys'];
  role: string;
}[] = [
  {
    key: 'GEMINI_API_KEY',
    role: 'Gemini Flash, Council Judge, Memory Extraction & Search Grounding',
  },
  {
    key: 'GROQ_API_KEY',
    role: 'Groq GPT-OSS 120B Fast Chat & Whisper Audio Transcription',
  },
  {
    key: 'OPENROUTER_API_KEY',
    role: 'Nemotron Ultra 550B, Muse Ember, Gemma 4 31B & Free Router',
  },
  {
    key: 'CLOUDFLARE_API_KEY',
    role: 'Cloudflare Workers AI Llama 3.3 70B & Automatic Failsafe',
  },
  {
    key: 'CLOUDFLARE_ACCOUNT_ID',
    role: 'Cloudflare Workers AI Account Identifier',
  },
  {
    key: 'TAVILY_API_KEY',
    role: 'Live Tavily Web Search Snippets & Source Citations',
  },
  {
    key: 'CCARD_API_TOKEN',
    role: 'Financial & Developer Tools Proxy (Test Card Gen, Luhn, BIN, IBAN)',
  },
];

export function HealthStatusContent({
  health,
  loading,
  error,
  onRefresh,
}: HealthStatusContentProps) {
  return (
    <div className="space-y-4">
      <div className="flex items-start gap-2.5 p-3 rounded-2xl liquid-glass text-xs text-slate-200 leading-relaxed">
        <ShieldCheck
          className="w-4 h-4 shrink-0 mt-0.5"
          style={{ color: 'var(--glass-accent)' }}
        />
        <span>
          All API keys are read strictly on the server via{' '}
          <code className="font-mono" style={{ color: 'var(--glass-accent-soft)' }}>
            process.env
          </code>{' '}
          and never exposed to the browser.
        </span>
      </div>

      {error && (
        <div className="p-3 rounded-2xl border border-red-500/35 bg-red-500/10 text-xs text-red-200">
          {error}
        </div>
      )}

      <div className="divide-y divide-white/[0.1] rounded-2xl liquid-glass overflow-hidden">
        {ENV_VAR_DETAILS.map((item) => {
          const configured = health ? Boolean(health.keys[item.key]) : false;
          return (
            <div
              key={item.key}
              className="flex items-center justify-between gap-3 px-4 py-3"
            >
              <div className="min-w-0">
                <p className="text-xs font-mono font-medium text-slate-100 break-all">
                  {item.key}
                </p>
                <p className="text-[11px] text-slate-400 mt-0.5">{item.role}</p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <span
                  aria-hidden="true"
                  className={`w-2.5 h-2.5 rounded-full ${
                    loading
                      ? 'bg-slate-500'
                      : configured
                      ? 'bg-emerald-500'
                      : 'bg-red-500'
                  }`}
                />
                <span
                  className={`text-xs font-medium whitespace-nowrap ${
                    loading
                      ? 'text-slate-400'
                      : configured
                      ? 'text-emerald-400'
                      : 'text-red-400'
                  }`}
                >
                  {loading ? 'Checking' : configured ? 'Configured' : 'Missing'}
                </span>
              </div>
            </div>
          );
        })}
      </div>

      <div className="flex items-center justify-between gap-3 pt-1">
        <span className="text-[11px] font-mono text-slate-400 tabular-nums truncate">
          {health?.timestamp
            ? `Checked ${new Date(health.timestamp).toLocaleTimeString()}`
            : 'Live /api/health check'}
        </span>
        <button
          type="button"
          onClick={onRefresh}
          disabled={loading}
          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-full liquid-glass-pill text-slate-100 disabled:opacity-50 whitespace-nowrap shrink-0"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh Status</span>
        </button>
      </div>
    </div>
  );
}

export function HealthModal({
  isOpen,
  onClose,
  health,
  loading,
  error,
  onRefresh,
}: HealthModalProps) {
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5">
      <div
        className="fixed inset-0 bg-black/70 backdrop-blur-xs"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="System Status and API Health"
        className="relative z-10 w-full max-w-lg max-h-[calc(100dvh-1.5rem)] sm:max-h-[calc(100dvh-2.5rem)] flex flex-col rounded-2xl liquid-glass-surface overflow-hidden"
      >
        <div className="shrink-0 flex items-center justify-between px-5 py-4 border-b border-white/[0.12] bg-white/[0.03]">
          <div className="flex items-center gap-2.5">
            <Activity className="w-5 h-5 text-emerald-400" />
            <h2 className="text-base font-semibold font-display text-white">
              System Status / API Health
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close System Status modal"
            className="p-1.5 rounded-full liquid-glass-pill text-slate-300 hover:text-white"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-5">
          <HealthStatusContent
            health={health}
            loading={loading}
            error={error}
            onRefresh={onRefresh}
          />
        </div>
      </div>
    </div>
  );
}
