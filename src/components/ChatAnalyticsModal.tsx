import React, { useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  Clock,
  Coins,
  Cpu,
  Layers,
  MessageSquare,
  Sparkles,
  TrendingUp,
  X,
  Zap,
} from 'lucide-react';
import type { ChatThread } from '../types';
import {
  computeChatAnalytics,
  formatLatency,
  formatTokenCount,
  type ChatAnalyticsData,
} from '../utils/chatAnalytics';

interface ChatAnalyticsModalProps {
  isOpen: boolean;
  onClose: () => void;
  chats: ChatThread[];
  activeChatId: string | null;
}

export function ChatAnalyticsModal({
  isOpen,
  onClose,
  chats,
  activeChatId,
}: ChatAnalyticsModalProps) {
  const [scope, setScope] = useState<'all' | 'current'>('all');

  const activeChat = useMemo(
    () => chats.find((c) => c.id === activeChatId) || null,
    [chats, activeChatId]
  );

  // Close on Escape key
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  const analytics: ChatAnalyticsData = useMemo(() => {
    return computeChatAnalytics(
      chats,
      scope === 'current' && activeChatId ? activeChatId : 'all'
    );
  }, [chats, scope, activeChatId]);

  if (!isOpen) return null;

  const maxProviderLatency =
    analytics.providerStats.length > 0
      ? Math.max(...analytics.providerStats.map((p) => p.avgLatencyMs), 1)
      : 1;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5">
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-black/80 backdrop-blur-md transition-opacity duration-300"
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Modal Dialog with Liquid Glass Material */}
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Chat and Model Analytics"
        className="relative z-10 w-full max-w-2xl max-h-[calc(100dvh-2rem)] flex flex-col rounded-2xl liquid-glass-surface overflow-hidden"
      >
        {/* Header Bar */}
        <div className="shrink-0 flex items-center justify-between px-5 py-4 border-b border-white/[0.12] bg-white/[0.03]">
          <div className="flex items-center gap-2.5">
            <div
              className="w-8 h-8 rounded-xl border border-white/20 flex items-center justify-center"
              style={{ backgroundColor: 'var(--glass-accent-tint)', color: 'var(--glass-accent)' }}
            >
              <BarChart3 className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-base font-semibold font-display text-white tracking-tight">
                Chat & Model Analytics
              </h2>
              <p className="text-[11px] text-zinc-400">
                Message counts, token estimates, and provider latency benchmarks
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Chat Analytics modal"
            className="p-1.5 rounded-full liquid-glass-pill text-zinc-300 hover:text-white"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scope Filter Switcher */}
        {activeChat && (
          <div className="shrink-0 px-5 pt-3.5 pb-1 flex items-center gap-2">
            <span className="text-xs font-medium text-zinc-400">Scope:</span>
            <div className="inline-flex p-1 gap-1 rounded-full bg-white/[0.04] border border-white/[0.12] text-xs">
              <button
                type="button"
                onClick={() => setScope('all')}
                className={`px-3 py-1 rounded-full transition-all duration-300 font-medium ${
                  scope === 'all'
                    ? 'liquid-drop-btn text-white'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                All Conversations ({chats.length})
              </button>
              <button
                type="button"
                onClick={() => setScope('current')}
                className={`px-3 py-1 rounded-full transition-all duration-300 font-medium truncate max-w-[200px] ${
                  scope === 'current'
                    ? 'liquid-drop-btn text-white'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                Current: {activeChat.title}
              </button>
            </div>
          </div>
        )}

        {/* Scrollable Body */}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-5 space-y-6">
          {/* Key Metric Overview Cards */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {/* Total Messages */}
            <div className="rounded-2xl liquid-glass p-3.5 space-y-1">
              <div className="flex items-center justify-between text-zinc-400">
                <span className="text-[11px] font-medium uppercase tracking-wider">
                  Messages
                </span>
                <MessageSquare className="w-3.5 h-3.5" style={{ color: 'var(--glass-accent)' }} />
              </div>
              <p className="text-xl font-bold font-display text-white tabular-nums">
                {analytics.totalMessages.toLocaleString()}
              </p>
              <p className="text-[11px] text-zinc-400 leading-snug">
                {analytics.userMessages} user · {analytics.assistantMessages} AI
              </p>
            </div>

            {/* Estimated Tokens */}
            <div className="rounded-2xl liquid-glass p-3.5 space-y-1">
              <div className="flex items-center justify-between text-zinc-400">
                <span className="text-[11px] font-medium uppercase tracking-wider">
                  Tokens Est.
                </span>
                <Coins className="w-3.5 h-3.5 text-indigo-400" />
              </div>
              <p className="text-xl font-bold font-display text-white tabular-nums">
                {formatTokenCount(analytics.estimatedTokens)}
              </p>
              <p className="text-[11px] text-zinc-400 leading-snug">
                ~{formatTokenCount(analytics.userTokens)} in · ~{formatTokenCount(analytics.assistantTokens)} out
              </p>
            </div>

            {/* Avg Response Latency */}
            <div className="rounded-2xl liquid-glass p-3.5 space-y-1">
              <div className="flex items-center justify-between text-zinc-400">
                <span className="text-[11px] font-medium uppercase tracking-wider">
                  Avg Latency
                </span>
                <Clock className="w-3.5 h-3.5 text-amber-400" />
              </div>
              <p className="text-xl font-bold font-display text-white tabular-nums">
                {formatLatency(analytics.overallAvgLatencyMs)}
              </p>
              <p className="text-[11px] text-zinc-400 leading-snug">
                {analytics.modelStats.reduce((sum, m) => sum + m.count, 0)} recorded
              </p>
            </div>

            {/* Fastest Provider */}
            <div className="rounded-2xl liquid-glass p-3.5 space-y-1">
              <div className="flex items-center justify-between text-zinc-400">
                <span className="text-[11px] font-medium uppercase tracking-wider">
                  Fastest AI
                </span>
                <Zap className="w-3.5 h-3.5 text-emerald-400" />
              </div>
              <p className="text-base font-bold font-display text-emerald-300 truncate">
                {analytics.fastestProvider?.label || 'Awaiting'}
              </p>
              <p className="text-[11px] text-zinc-400 leading-snug">
                {analytics.fastestProvider
                  ? `${formatLatency(analytics.fastestProvider.avgLatencyMs)} avg`
                  : 'No calls yet'}
              </p>
            </div>
          </div>

          {/* Provider Latency Visual Bar Chart */}
          <div className="rounded-2xl liquid-glass p-4 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <TrendingUp className="w-4 h-4" style={{ color: 'var(--glass-accent)' }} />
                <h3 className="text-xs font-semibold text-white tracking-tight uppercase">
                  Provider Latency Comparison
                </h3>
              </div>
              <span className="text-[11px] font-mono text-zinc-400">
                Lower is faster
              </span>
            </div>

            {analytics.providerStats.length === 0 ? (
              <div className="py-8 text-center space-y-1.5">
                <Sparkles className="w-6 h-6 text-zinc-600 mx-auto" />
                <p className="text-xs text-zinc-400">
                  No provider latency responses measured yet in this workspace.
                </p>
                <p className="text-[11px] text-zinc-500">
                  Send a prompt using Smart Auto or Council mode to record real-time benchmarks.
                </p>
              </div>
            ) : (
              <div className="space-y-3.5 pt-1">
                {analytics.providerStats.map((prov, index) => {
                  const percentage = Math.min(
                    100,
                    Math.max(12, Math.round((prov.avgLatencyMs / maxProviderLatency) * 100))
                  );
                  const isFastest = index === 0;

                  return (
                    <div key={prov.provider} className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="font-medium text-zinc-200 truncate">
                            {prov.label}
                          </span>
                          {isFastest && (
                            <span className="px-1.5 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                              Fastest
                            </span>
                          )}
                          <span className="text-[11px] text-zinc-500 font-mono">
                            ({prov.count} {prov.count === 1 ? 'call' : 'calls'})
                          </span>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="text-[11px] text-zinc-400 font-mono">
                            range: {formatLatency(prov.minLatencyMs)} – {formatLatency(prov.maxLatencyMs)}
                          </span>
                          <span className="font-mono font-bold text-white tabular-nums">
                            {formatLatency(prov.avgLatencyMs)}
                          </span>
                        </div>
                      </div>

                      {/* Visual Liquid Gradient Bar */}
                      <div className="w-full h-3 rounded-full bg-white/[0.05] border border-white/5 overflow-hidden p-[1px]">
                        <div
                          className={`h-full rounded-full bg-gradient-to-r ${prov.gradient} shadow-[inset_0_1px_1px_rgba(255,255,255,0.4)] transition-all duration-700 ease-out`}
                          style={{ width: `${percentage}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Individual Model Latency Breakdown */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2 px-0.5">
              <div className="flex items-center gap-2">
                <Cpu className="w-4 h-4 text-indigo-400" />
                <h3 className="text-xs font-semibold text-white tracking-tight uppercase">
                  Average Latency per Model
                </h3>
              </div>
              <span className="text-[11px] text-zinc-400 font-mono tabular-nums">
                {analytics.modelStats.length} models tested
              </span>
            </div>

            {analytics.modelStats.length === 0 ? (
              <p className="px-3 py-4 text-center rounded-2xl liquid-glass text-xs text-zinc-400">
                No individual model latency data recorded yet.
              </p>
            ) : (
              <div className="rounded-2xl liquid-glass divide-y divide-white/[0.08] overflow-hidden">
                {analytics.modelStats.map((m) => (
                  <div
                    key={m.modelId}
                    className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 p-3 hover:bg-white/[0.04] transition-colors"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <p className="text-xs font-semibold text-white truncate">
                          {m.modelLabel}
                        </p>
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-mono uppercase bg-white/[0.06] text-zinc-300 border border-white/12">
                          {m.provider}
                        </span>
                      </div>
                      <p className="text-[11px] font-mono text-zinc-500 mt-0.5 truncate">
                        {m.modelId}
                      </p>
                    </div>

                    <div className="flex items-center gap-4 text-xs shrink-0 ml-auto">
                      <div className="text-right">
                        <span className="text-[11px] text-zinc-400">Calls</span>
                        <p className="font-mono text-zinc-200 tabular-nums">
                          {m.count}
                        </p>
                      </div>
                      <div className="text-right">
                        <span className="text-[11px] text-zinc-400">Min / Max</span>
                        <p className="font-mono text-zinc-400 tabular-nums text-[11px]">
                          {formatLatency(m.minLatencyMs)} / {formatLatency(m.maxLatencyMs)}
                        </p>
                      </div>
                      <div className="text-right min-w-[70px]">
                        <span className="text-[11px] text-zinc-400">Avg Latency</span>
                        <p
                          className="font-mono font-bold tabular-nums"
                          style={{ color: 'var(--glass-accent-soft)' }}
                        >
                          {formatLatency(m.avgLatencyMs)}
                        </p>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Token Estimation Context Note */}
          <div className="flex items-start gap-2.5 p-3 rounded-2xl liquid-glass text-[11px] text-zinc-400 leading-relaxed">
            <Layers
              className="w-4 h-4 shrink-0 mt-0.5"
              style={{ color: 'var(--glass-accent)' }}
            />
            <span>
              Token counts are estimated using the standard LLM heuristic of ~4 characters per token (or ~0.75 words per token) across all prompt and AI completion streams. Latency is measured from request dispatch through serverless synthesis.
            </span>
          </div>
        </div>

        {/* Footer */}
        <div className="shrink-0 flex items-center justify-between px-5 py-3 border-t border-white/[0.12] bg-white/[0.02]">
          <span className="text-[11px] text-zinc-400 font-mono">
            {analytics.totalWords.toLocaleString()} words · {analytics.totalCharacters.toLocaleString()} characters
          </span>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-full text-xs font-medium text-white liquid-drop-btn"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
