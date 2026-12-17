import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  CreditCard,
  KeyRound,
  Landmark,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import type { ChatMessage, FinancialToolAction, FinancialToolResultPayload } from '../types';

interface FinancialToolCardProps {
  result: FinancialToolResultPayload;
}

const ACTION_META: Record<
  FinancialToolAction,
  {
    title: string;
    subtitle: string;
    icon: React.ComponentType<{ className?: string; style?: React.CSSProperties }>;
  }
> = {
  generate: {
    title: 'Test Credit Card Generator',
    subtitle: 'Synthetic QA / sandbox test cards',
    icon: CreditCard,
  },
  'validate-card': {
    title: 'Card Luhn Validator',
    subtitle: 'Checksum & card pattern check',
    icon: ShieldCheck,
  },
  bin: {
    title: 'BIN / IIN Lookup',
    subtitle: 'Issuer, brand, type & country metadata',
    icon: Building2,
  },
  'validate-iban': {
    title: 'IBAN Validator',
    subtitle: 'International bank account structure check',
    icon: Landmark,
  },
};

function readBoolField(data: Record<string, unknown>, keys: string[]): boolean | null {
  for (const k of keys) {
    if (k in data) {
      const v = data[k];
      if (typeof v === 'boolean') return v;
      if (typeof v === 'number') return v === 1;
      if (typeof v === 'string') {
        const lower = v.trim().toLowerCase();
        if (['true', 'valid', 'yes', '1', 'pass', 'passed', 'ok'].includes(lower)) return true;
        if (['false', 'invalid', 'no', '0', 'fail', 'failed', 'error'].includes(lower)) return false;
      }
    }
  }
  return null;
}

function readStringField(data: Record<string, unknown>, keys: string[]): string | null {
  for (const k of keys) {
    const val = data[k];
    if (typeof val === 'string' && val.trim()) return val.trim();
    if (typeof val === 'number') return String(val);
  }
  return null;
}

function formatKeyLabel(key: string): string {
  return key
    .replace(/[_-]+/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function normalizeCardItem(item: unknown): {
  number: string;
  brand: string | null;
  expiry: string | null;
  cvv: string | null;
  holder: string | null;
} {
  if (typeof item === 'string' || typeof item === 'number') {
    return {
      number: String(item).trim(),
      brand: null,
      expiry: null,
      cvv: null,
      holder: null,
    };
  }
  const obj = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
  const number =
    readStringField(obj, ['card_number', 'cardNumber', 'number', 'card', 'pan']) ||
    JSON.stringify(obj);
  const brand = readStringField(obj, ['type', 'brand', 'scheme', 'network', 'card_type', 'issuer']);
  const expiry = readStringField(obj, ['expiry', 'expiration', 'exp', 'expiry_date', 'exp_date']);
  const cvv = readStringField(obj, ['cvv', 'cvc', 'security_code', 'code']);
  const holder = readStringField(obj, ['name', 'cardholder', 'holder']);
  return { number, brand, expiry, cvv, holder };
}

export function formatFinancialToolSummary(result: FinancialToolResultPayload): string {
  const { action, format, data, rawText } = result;
  if (rawText && (format === 'csv' || format === 'xml')) {
    return rawText;
  }
  if (action === 'generate') {
    const cards = Array.isArray(data.cards) ? data.cards.map(normalizeCardItem) : [];
    if (cards.length > 0) {
      return cards
        .map((c) => {
          const extras = [c.brand, c.expiry ? `Exp ${c.expiry}` : null, c.cvv ? `CVV ${c.cvv}` : null]
            .filter(Boolean)
            .join(' · ');
          return extras ? `${c.number} (${extras})` : c.number;
        })
        .join('\n');
    }
  }
  return JSON.stringify(data, null, 2);
}

export function FinancialToolCard({ result }: FinancialToolCardProps) {
  const [copiedAll, setCopiedAll] = useState(false);
  const [copiedRowIdx, setCopiedRowIdx] = useState<number | null>(null);

  const meta = ACTION_META[result.action];
  const HeaderIcon = meta.icon;
  const data = (result.data || {}) as Record<string, unknown>;

  const validity = useMemo(() => {
    if (result.action === 'validate-card') {
      return readBoolField(data, ['valid', 'is_valid', 'luhn_valid', 'luhn', 'status']);
    }
    if (result.action === 'validate-iban') {
      return readBoolField(data, ['valid', 'is_valid', 'iban_valid', 'status']);
    }
    return null;
  }, [result.action, data]);

  const cardsList = useMemo(() => {
    if (result.action !== 'generate') return [];
    const raw = Array.isArray(data.cards) ? data.cards : [];
    return raw.map(normalizeCardItem);
  }, [result.action, data]);

  const keyValueEntries = useMemo(() => {
    const skip = new Set(['cards', 'rawText', 'count', 'status']);
    const entries: { label: string; value: string; mono?: boolean }[] = [];

    if (result.query) {
      for (const [qk, qv] of Object.entries(result.query)) {
        if (qk === 'format' || qk === 'count') continue;
        entries.push({
          label: formatKeyLabel(qk),
          value: String(qv),
          mono: true,
        });
      }
    }

    for (const [k, v] of Object.entries(data)) {
      if (skip.has(k) || v === null || v === undefined || v === '') continue;
      if (typeof v === 'object') {
        const flat = Object.entries(v as Record<string, unknown>)
          .filter(([, subVal]) => subVal !== null && subVal !== undefined && subVal !== '')
          .map(([sk, sv]) => `${formatKeyLabel(sk)}: ${String(sv)}`)
          .join(' · ');
        if (flat) entries.push({ label: formatKeyLabel(k), value: flat });
        continue;
      }
      const alreadyHas = entries.some(
        (e) => e.label.toLowerCase() === formatKeyLabel(k).toLowerCase()
      );
      if (alreadyHas) continue;
      entries.push({
        label: formatKeyLabel(k),
        value: typeof v === 'boolean' ? (v ? 'Valid / Yes' : 'Invalid / No') : String(v),
        mono: /bin|iban|number|code|luhn/i.test(k),
      });
    }
    return entries;
  }, [data, result.query]);

  const copyText = useMemo(() => formatFinancialToolSummary(result), [result]);

  const handleCopyAll = async () => {
    try {
      await navigator.clipboard.writeText(copyText);
      setCopiedAll(true);
      setTimeout(() => setCopiedAll(false), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleCopyRow = async (text: string, idx: number) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedRowIdx(idx);
      setTimeout(() => setCopiedRowIdx(null), 1500);
    } catch {
      // Ignore clipboard failure
    }
  };

  return (
    <div className="rounded-2xl liquid-glass overflow-hidden max-w-2xl">
      {/* Liquid Glass Header */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 px-4 py-3 border-b border-white/[0.12] bg-white/[0.03]">
        <div className="flex items-center gap-2.5 min-w-0">
          <div
            className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0 border border-white/20"
            style={{ backgroundColor: 'var(--glass-accent-tint)' }}
          >
            <HeaderIcon className="w-4 h-4" style={{ color: 'var(--glass-accent-soft)' }} />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-xs font-semibold text-white truncate font-display">
                {meta.title}
              </span>
              {result.action === 'generate' && (
                <span className="px-2 py-0.5 rounded-full bg-white/[0.07] border border-white/[0.12] text-[10px] font-mono uppercase text-zinc-200">
                  {result.format || 'json'} · {cardsList.length || result.query?.count || 5}
                </span>
              )}
              {validity !== null && (
                <span
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                    validity
                      ? 'bg-emerald-500/15 border-emerald-400/35 text-emerald-300'
                      : 'bg-rose-500/15 border-rose-400/35 text-rose-300'
                  }`}
                >
                  {validity ? (
                    <CheckCircle2 className="w-3 h-3" />
                  ) : (
                    <ShieldAlert className="w-3 h-3" />
                  )}
                  <span>{validity ? 'VALID' : 'INVALID'}</span>
                </span>
              )}
            </div>
            <p className="text-[11px] text-zinc-400 truncate">{meta.subtitle}</p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleCopyAll}
          aria-label="Copy structured result"
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full liquid-glass-pill text-xs font-medium text-zinc-100 hover:text-white shrink-0"
        >
          {copiedAll ? (
            <Check className="w-3.5 h-3.5 text-emerald-400" />
          ) : (
            <Copy className="w-3.5 h-3.5" style={{ color: 'var(--glass-accent-soft)' }} />
          )}
          <span>{copiedAll ? 'Copied' : 'Copy'}</span>
        </button>
      </div>

      {/* Body */}
      <div className="p-4 space-y-3">
        {result.action === 'generate' &&
        result.rawText &&
        (result.format === 'csv' || result.format === 'xml') ? (
          <pre className="rounded-xl bg-black/40 border border-white/[0.1] p-3 text-xs font-mono text-zinc-200 overflow-x-auto max-h-72 leading-relaxed">
            {result.rawText}
          </pre>
        ) : result.action === 'generate' && cardsList.length > 0 ? (
          <div className="space-y-2">
            {cardsList.map((card, idx) => {
              const rowSummary = [
                card.number,
                card.brand,
                card.expiry ? `Exp ${card.expiry}` : null,
                card.cvv ? `CVV ${card.cvv}` : null,
              ]
                .filter(Boolean)
                .join(' | ');
              return (
                <div
                  key={`${card.number}-${idx}`}
                  className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 rounded-xl bg-white/[0.04] border border-white/[0.1] hover:border-white/[0.2] transition-colors"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono text-xs sm:text-[13px] font-medium text-white tracking-wide">
                        {card.number}
                      </span>
                      {card.brand && (
                        <span className="px-2 py-0.5 rounded-full bg-white/[0.06] border border-white/[0.1] text-[10px] font-medium text-zinc-300 uppercase">
                          {card.brand}
                        </span>
                      )}
                    </div>
                    {(card.expiry || card.cvv || card.holder) && (
                      <div className="flex flex-wrap items-center gap-2.5 text-[11px] text-zinc-400 font-mono">
                        {card.expiry && <span>Exp: {card.expiry}</span>}
                        {card.cvv && <span>CVV: {card.cvv}</span>}
                        {card.holder && <span className="font-sans">{card.holder}</span>}
                      </div>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => handleCopyRow(card.number || rowSummary, idx)}
                    aria-label={`Copy card ${idx + 1}`}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full liquid-glass-pill text-[11px] text-zinc-300 hover:text-white shrink-0"
                  >
                    {copiedRowIdx === idx ? (
                      <Check className="w-3 h-3 text-emerald-400" />
                    ) : (
                      <Copy className="w-3 h-3" />
                    )}
                    <span>{copiedRowIdx === idx ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>
              );
            })}
          </div>
        ) : keyValueEntries.length > 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {keyValueEntries.map((entry) => (
              <div
                key={entry.label}
                className="px-3 py-2 rounded-xl bg-white/[0.04] border border-white/[0.1] space-y-0.5 min-w-0"
              >
                <p className="text-[10px] font-medium uppercase tracking-wider text-zinc-400">
                  {entry.label}
                </p>
                <p
                  className={`text-xs text-zinc-100 break-all ${
                    entry.mono ? 'font-mono' : 'font-medium'
                  }`}
                >
                  {entry.value}
                </p>
              </div>
            ))}
          </div>
        ) : (
          <pre className="rounded-xl bg-black/40 border border-white/[0.1] p-3 text-xs font-mono text-zinc-200 overflow-x-auto max-h-72">
            {copyText}
          </pre>
        )}
      </div>
    </div>
  );
}

export interface ParsedFinancialToolError {
  statusCode: 400 | 401 | 429 | 500 | 504;
  title: string;
  message: string;
  hint: string;
  retryable: boolean;
}

const FINANCIAL_ERROR_STATUS_TABLE: Array<{
  code: string;
  title: string;
  desc: string;
}> = [
  { code: '200', title: 'Success', desc: 'Request completed successfully' },
  { code: '400', title: 'Bad Request', desc: 'Missing or invalid parameters' },
  { code: '401', title: 'Unauthorized', desc: 'Invalid or missing API token' },
  { code: '429', title: 'Too Many Requests', desc: 'Daily limit exceeded (50/day Free Tier)' },
  { code: '500', title: 'Internal Server Error', desc: 'Upstream service error' },
];

export function parseFinancialToolError(
  message: Pick<ChatMessage, 'error' | 'routeReason'>
): ParsedFinancialToolError {
  const rawError = String(message.error || 'Financial tool request failed.').trim();
  const routeReason = String(message.routeReason || '').trim();
  const combined = `${routeReason} ${rawError}`.toLowerCase();

  let statusCode: 400 | 401 | 429 | 500 | 504 = 500;
  const codeMatch = routeReason.match(/\bHTTP\s*(400|401|429|500|504)\b/i);
  if (codeMatch) {
    statusCode = Number(codeMatch[1]) as 400 | 401 | 429 | 500 | 504;
  } else if (
    /\b(429|daily\s*(api\s*)?(query\s*)?limit|rate\s*limit|too\s*many\s*requests|tomorrow|quota)\b/i.test(
      combined
    )
  ) {
    statusCode = 429;
  } else if (
    /\b(401|unauthorized|ccard_api_token|invalid.*token|missing.*token|api\s*token)\b/i.test(
      combined
    )
  ) {
    statusCode = 401;
  } else if (
    /\b(400|bad\s*request|missing\s*required|invalid\s*(action|format|count|card_number|bin|iban)|provide\s+a)\b/i.test(
      combined
    )
  ) {
    statusCode = 400;
  } else if (/\b(504|timed\s*out|timeout)\b/i.test(combined)) {
    statusCode = 504;
  }

  const parts = rawError.split(/\n\s*\n/);
  const primaryMsg = parts[0]?.trim() || rawError;
  const embeddedHint = parts.length > 1 ? parts.slice(1).join(' ').trim() : '';

  const defaults: Record<
    400 | 401 | 429 | 500 | 504,
    { title: string; hint: string; retryable: boolean }
  > = {
    400: {
      title: 'Bad Request — Invalid Parameters',
      hint: 'Check format: /ccgen [1–10] [json|xml|csv], /validatecc <12–19 digits>, /bin <6 digits>, /iban <country+10–32 chars>.',
      retryable: false,
    },
    401: {
      title: 'Unauthorized — Invalid or Missing Token',
      hint: 'Configure a valid CCARD_API_TOKEN in your server environment variables and verify in Settings → API Health.',
      retryable: false,
    },
    429: {
      title: 'Too Many Requests — Daily Limit Exceeded',
      hint: 'Free Tier allows 50 queries per day and resets daily at midnight. Upgrade your plan or try again tomorrow.',
      retryable: false,
    },
    500: {
      title: 'Internal Server Error',
      hint: 'The upstream financial API encountered a temporary server error. Try again shortly.',
      retryable: true,
    },
    504: {
      title: 'Gateway Timeout',
      hint: 'The financial tool proxy timed out waiting for an upstream response. Click Retry to try again.',
      retryable: true,
    },
  };

  const meta = defaults[statusCode];
  return {
    statusCode,
    title: meta.title,
    message: primaryMsg,
    hint: embeddedHint || meta.hint,
    retryable: meta.retryable,
  };
}

interface FinancialToolErrorCardProps {
  message: ChatMessage;
  onRetry?: () => void;
  disableActions?: boolean;
}

export function FinancialToolErrorCard({
  message,
  onRetry,
  disableActions = false,
}: FinancialToolErrorCardProps) {
  const [copied, setCopied] = useState(false);
  const [showRef, setShowRef] = useState(false);
  const parsed = useMemo(() => parseFinancialToolError(message), [message]);

  const tone =
    parsed.statusCode === 401
      ? {
          border: 'border-rose-400/35',
          bg: 'bg-rose-500/[0.08]',
          badge: 'bg-rose-500/20 border-rose-400/40 text-rose-200',
          iconColor: 'text-rose-300',
          Icon: KeyRound,
        }
      : parsed.statusCode === 429
      ? {
          border: 'border-amber-400/35',
          bg: 'bg-amber-500/[0.08]',
          badge: 'bg-amber-500/20 border-amber-400/40 text-amber-200',
          iconColor: 'text-amber-300',
          Icon: Clock,
        }
      : parsed.statusCode === 400
      ? {
          border: 'border-amber-400/30',
          bg: 'bg-amber-500/[0.07]',
          badge: 'bg-amber-500/20 border-amber-400/35 text-amber-200',
          iconColor: 'text-amber-300',
          Icon: AlertTriangle,
        }
      : {
          border: 'border-red-400/35',
          bg: 'bg-red-500/[0.09]',
          badge: 'bg-red-500/20 border-red-400/40 text-red-200',
          iconColor: 'text-red-300',
          Icon: ShieldAlert,
        };

  const StatusIcon = tone.Icon;

  const handleCopyError = async () => {
    try {
      await navigator.clipboard.writeText(
        `HTTP ${parsed.statusCode} ${parsed.title}\n${parsed.message}\n${parsed.hint}`
      );
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      // Ignore clipboard failure
    }
  };

  return (
    <div
      role="alert"
      className={`rounded-2xl liquid-glass border ${tone.border} ${tone.bg} overflow-hidden max-w-2xl`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-white/[0.1] bg-black/20">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0 bg-white/[0.06] border border-white/15">
            <StatusIcon className={`w-4 h-4 ${tone.iconColor}`} />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span
                className={`px-2 py-0.5 rounded-full border text-[10px] font-mono font-semibold ${tone.badge}`}
              >
                HTTP {parsed.statusCode}
              </span>
              <span className="text-xs font-semibold text-white truncate">{parsed.title}</span>
            </div>
            {parsed.statusCode === 429 && (
              <p className="text-[11px] text-amber-200/80 mt-0.5">
                Free Tier: 50 queries/day · Resets daily at midnight
              </p>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={handleCopyError}
            aria-label="Copy error details"
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full liquid-glass-pill text-[11px] text-zinc-200 hover:text-white"
          >
            {copied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
            <span>{copied ? 'Copied' : 'Copy'}</span>
          </button>
          {parsed.retryable && onRetry && (
            <button
              type="button"
              disabled={disableActions}
              onClick={onRetry}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full liquid-drop-btn text-[11px] font-medium text-white disabled:opacity-40"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Retry</span>
            </button>
          )}
        </div>
      </div>

      <div className="p-4 space-y-2.5">
        <p className="text-sm text-zinc-100 leading-relaxed">{parsed.message}</p>
        <p className="text-xs text-zinc-300/90 leading-relaxed px-3 py-2 rounded-xl bg-black/25 border border-white/[0.08]">
          {parsed.hint}
        </p>

        <div>
          <button
            type="button"
            aria-expanded={showRef}
            onClick={() => setShowRef((prev) => !prev)}
            className="inline-flex items-center gap-1.5 text-[11px] text-zinc-300 hover:text-white transition-colors"
          >
            {showRef ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            <span>API Status Codes & Rate Limits</span>
          </button>

          {showRef && (
            <div className="mt-2 rounded-xl bg-black/35 border border-white/[0.1] overflow-hidden">
              <div className="divide-y divide-white/[0.08]">
                {FINANCIAL_ERROR_STATUS_TABLE.map((row) => (
                  <div
                    key={row.code}
                    className={`flex items-center justify-between gap-3 px-3 py-1.5 text-[11px] ${
                      Number(row.code) === parsed.statusCode ? 'bg-white/[0.07]' : ''
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="font-mono font-semibold text-zinc-200 w-8 shrink-0">
                        {row.code}
                      </span>
                      <span className="font-medium text-white truncate">{row.title}</span>
                    </div>
                    <span className="text-zinc-400 text-right truncate">{row.desc}</span>
                  </div>
                ))}
              </div>
              <div className="px-3 py-2 bg-white/[0.03] border-t border-white/[0.08] text-[10px] text-zinc-400">
                Free Tier: 50 queries per day · Limit resets daily at midnight.
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

