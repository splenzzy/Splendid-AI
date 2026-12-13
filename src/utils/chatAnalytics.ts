import { MODEL_CATALOG, getModelMeta } from '../../api/_lib/routing.js';
import type { ChatMessage, ChatThread } from '../types';

export interface ModelLatencyStat {
  modelId: string;
  modelLabel: string;
  provider: string;
  avgLatencyMs: number;
  minLatencyMs: number;
  maxLatencyMs: number;
  count: number;
}

export interface ProviderLatencyStat {
  provider: string;
  label: string;
  avgLatencyMs: number;
  minLatencyMs: number;
  maxLatencyMs: number;
  count: number;
  gradient: string;
  badgeColor: string;
}

export interface ChatAnalyticsData {
  totalChats: number;
  totalMessages: number;
  userMessages: number;
  assistantMessages: number;
  totalCharacters: number;
  totalWords: number;
  estimatedTokens: number;
  userTokens: number;
  assistantTokens: number;
  overallAvgLatencyMs: number;
  modelStats: ModelLatencyStat[];
  providerStats: ProviderLatencyStat[];
  fastestModel?: ModelLatencyStat;
  fastestProvider?: ProviderLatencyStat;
}

export const PROVIDER_METAS: Record<
  string,
  { label: string; gradient: string; badgeColor: string }
> = {
  gemini: {
    label: 'Google Gemini',
    gradient: 'from-blue-500 via-indigo-500 to-cyan-400',
    badgeColor: 'text-cyan-300 border-cyan-500/30 bg-cyan-500/10',
  },
  groq: {
    label: 'Groq Cloud',
    gradient: 'from-amber-500 via-orange-500 to-yellow-400',
    badgeColor: 'text-amber-300 border-amber-500/30 bg-amber-500/10',
  },
  openrouter: {
    label: 'OpenRouter',
    gradient: 'from-purple-500 via-violet-500 to-indigo-400',
    badgeColor: 'text-indigo-300 border-indigo-500/30 bg-indigo-500/10',
  },
  cloudflare: {
    label: 'Cloudflare Workers AI',
    gradient: 'from-emerald-500 via-teal-500 to-cyan-400',
    badgeColor: 'text-emerald-300 border-emerald-500/30 bg-emerald-500/10',
  },
  pollinations: {
    label: 'Pollinations AI',
    gradient: 'from-fuchsia-500 via-pink-500 to-rose-400',
    badgeColor: 'text-fuchsia-300 border-fuchsia-500/30 bg-fuchsia-500/10',
  },
};

/**
 * Standard heuristic for token estimation (1 token ~= 4 characters in English/code text).
 */
export function estimateTokens(text: string): number {
  if (!text || typeof text !== 'string') return 0;
  const len = text.length;
  if (len === 0) return 0;
  return Math.max(1, Math.round(len / 4));
}

/**
 * Formats token count into clean human-readable notation (e.g. 1.2k, 45.8k).
 */
export function formatTokenCount(tokens: number): string {
  if (tokens >= 1_000_000) {
    return `${(tokens / 1_000_000).toFixed(1)}M`;
  }
  if (tokens >= 1_000) {
    return `${(tokens / 1_000).toFixed(1)}k`;
  }
  return tokens.toLocaleString();
}

/**
 * Formats latency in ms into human-readable notation (e.g. 420ms, 1.84s).
 */
export function formatLatency(latencyMs: number): string {
  if (latencyMs <= 0) return '0ms';
  if (latencyMs >= 1000) {
    return `${(latencyMs / 1000).toFixed(2)}s`;
  }
  return `${Math.round(latencyMs)}ms`;
}

/**
 * Computes analytics from the given chat threads, optionally scoped to a single chat ID.
 */
export function computeChatAnalytics(
  chats: ChatThread[],
  scopeChatId?: string | null
): ChatAnalyticsData {
  const targetChats =
    scopeChatId && scopeChatId !== 'all'
      ? chats.filter((c) => c.id === scopeChatId)
      : chats;

  let totalMessages = 0;
  let userMessages = 0;
  let assistantMessages = 0;
  let userCharacters = 0;
  let assistantCharacters = 0;
  let totalWords = 0;

  const modelMap = new Map<
    string,
    { modelLabel: string; provider: string; latencies: number[] }
  >();
  const providerMap = new Map<string, number[]>();
  const allRecordedLatencies: number[] = [];

  const recordLatency = (
    modelId: string | undefined,
    modelLabel: string | undefined,
    provider: string | undefined,
    latencyMs: number | undefined
  ) => {
    if (typeof latencyMs !== 'number' || latencyMs <= 0) return;

    const meta = modelId ? getModelMeta(modelId) : null;
    const finalId = modelId || meta?.id || modelLabel || 'unknown';
    const finalLabel = modelLabel || meta?.label || finalId;
    const finalProvider = provider || meta?.provider || 'gemini';

    allRecordedLatencies.push(latencyMs);

    // Track by Model
    if (!modelMap.has(finalId)) {
      modelMap.set(finalId, {
        modelLabel: finalLabel,
        provider: finalProvider,
        latencies: [],
      });
    }
    modelMap.get(finalId)!.latencies.push(latencyMs);

    // Track by Provider
    if (!providerMap.has(finalProvider)) {
      providerMap.set(finalProvider, []);
    }
    providerMap.get(finalProvider)!.push(latencyMs);
  };

  for (const chat of targetChats) {
    if (!Array.isArray(chat.messages)) continue;

    for (const msg of chat.messages) {
      totalMessages++;
      const text = msg.content || '';
      const charCount = text.length;
      const wordCount = text.trim() ? text.trim().split(/\s+/).length : 0;
      totalWords += wordCount;

      if (msg.role === 'user') {
        userMessages++;
        userCharacters += charCount;
      } else {
        assistantMessages++;
        assistantCharacters += charCount;

        // Record main message latency
        if (msg.latencyMs && msg.latencyMs > 0) {
          recordLatency(msg.modelId, msg.modelLabel, msg.provider, msg.latencyMs);
        }

        // Record council drafts if present
        if (Array.isArray(msg.councilDrafts)) {
          for (const draft of msg.councilDrafts) {
            if (draft.latencyMs && draft.latencyMs > 0) {
              recordLatency(
                draft.modelId,
                draft.modelLabel,
                draft.provider,
                draft.latencyMs
              );
            }
          }
        }

        // Record compare column results if present
        if (Array.isArray(msg.compareResults)) {
          for (const res of msg.compareResults) {
            if (res.latencyMs && res.latencyMs > 0) {
              recordLatency(res.modelId, res.modelLabel, res.provider, res.latencyMs);
            }
          }
        }
      }
    }
  }

  const userTokens = estimateTokens(
    // Multiply by average ratio if empty string fallback
    userCharacters > 0 ? ' '.repeat(userCharacters) : ''
  );
  const assistantTokens = estimateTokens(
    assistantCharacters > 0 ? ' '.repeat(assistantCharacters) : ''
  );
  const estimatedTokens = userTokens + assistantTokens;

  // Compute Model Latency Stats
  const modelStats: ModelLatencyStat[] = Array.from(modelMap.entries())
    .map(([id, info]) => {
      const sum = info.latencies.reduce((a, b) => a + b, 0);
      const avg = Math.round(sum / info.latencies.length);
      const min = Math.min(...info.latencies);
      const max = Math.max(...info.latencies);
      return {
        modelId: id,
        modelLabel: info.modelLabel,
        provider: info.provider,
        avgLatencyMs: avg,
        minLatencyMs: min,
        maxLatencyMs: max,
        count: info.latencies.length,
      };
    })
    .sort((a, b) => b.count - a.count || a.avgLatencyMs - b.avgLatencyMs);

  // Compute Provider Latency Stats
  const providerStats: ProviderLatencyStat[] = Array.from(providerMap.entries())
    .map(([provider, latencies]) => {
      const sum = latencies.reduce((a, b) => a + b, 0);
      const avg = Math.round(sum / latencies.length);
      const min = Math.min(...latencies);
      const max = Math.max(...latencies);
      const meta = PROVIDER_METAS[provider] || {
        label: provider.toUpperCase(),
        gradient: 'from-slate-500 to-slate-400',
        badgeColor: 'text-slate-300 border-slate-500/30 bg-slate-500/10',
      };
      return {
        provider,
        label: meta.label,
        avgLatencyMs: avg,
        minLatencyMs: min,
        maxLatencyMs: max,
        count: latencies.length,
        gradient: meta.gradient,
        badgeColor: meta.badgeColor,
      };
    })
    .sort((a, b) => a.avgLatencyMs - b.avgLatencyMs);

  const overallAvgLatencyMs =
    allRecordedLatencies.length > 0
      ? Math.round(
          allRecordedLatencies.reduce((a, b) => a + b, 0) /
            allRecordedLatencies.length
        )
      : 0;

  const fastestModel =
    modelStats.length > 0
      ? [...modelStats].sort((a, b) => a.avgLatencyMs - b.avgLatencyMs)[0]
      : undefined;

  const fastestProvider =
    providerStats.length > 0
      ? [...providerStats].sort((a, b) => a.avgLatencyMs - b.avgLatencyMs)[0]
      : undefined;

  return {
    totalChats: targetChats.length,
    totalMessages,
    userMessages,
    assistantMessages,
    totalCharacters: userCharacters + assistantCharacters,
    totalWords,
    estimatedTokens,
    userTokens,
    assistantTokens,
    overallAvgLatencyMs,
    modelStats,
    providerStats,
    fastestModel,
    fastestProvider,
  };
}
