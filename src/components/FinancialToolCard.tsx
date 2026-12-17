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
  Download,
  KeyRound,
  Landmark,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import type { ChatMessage, FinancialToolAction, FinancialToolResultPayload } from '../types';
import {
  cardsToCsv,
  formatCardNumberGroups,
  formatFinancialToolSummary,
  formatIbanGroups,
  formatKeyLabel,
  normalizeCardItem,
  parseFinancialToolError,
  readBoolField,
  readStringField,
} from '../utils/financialFormat';

export { formatFinancialToolSummary, parseFinancialToolError };
export type { ParsedFinancialToolError } from '../utils/financialFormat';

interface FinancialToolCardProps {
  result: FinancialToolResultPayload;
}

const ACTION_META: Record<
  FinancialToolAction,
  {
    title: string;
    subtitlePill: string;
    icon: React.ComponentType<{ className?: string; style?: React.CSSProperties }>;
  }
> = {
  generate: {
    title: 'Test Credit Card Generator',
    subtitlePill: 'Synthetic QA / Sandbox Test Card',
    icon: CreditCard,
  },
  'validate-card': {
    title: 'Card Luhn Validator',
    subtitlePill: 'Luhn Checksum & Pattern Check',
    icon: ShieldCheck,
  },
  bin: {
    title: 'BIN / IIN Lookup',
    subtitlePill: 'Issuer & Network Metadata',
    icon: Building2,
  },
  'validate-iban': {
    title: 'IBAN Validator',
    subtitlePill: 'International Bank Account Check',
    icon: Landmark,
  },
};

function NetworkBadge({ network }: { network: string }) {
  const normalized = network.trim().toLowerCase();
  let badgeBg = 'bg-white/10 border-white/20 text-zinc-100';
  let mark = network.slice(0, 4).toUpperCase();

  if (normalized.includes('visa')) {
    badgeBg = 'bg-blue-500/20 border-blue-400/40 text-blue-200';
    mark = 'VISA';
  } else if (normalized.includes('master')) {
    badgeBg = 'bg-amber-500/20 border-amber-400/40 text-amber-200';
    mark = 'MC';
  } else if (normalized.includes('discover')) {
    badgeBg = 'bg-orange-500/20 border-orange-400/40 text-orange-200';
    mark = 'DISC';
  } else if (normalized.includes('amex') || normalized.includes('american')) {
    badgeBg = 'bg-cyan-500/20 border-cyan-400/40 text-cyan-200';
    mark = 'AMEX';
  } else if (normalized.includes('jcb')) {
    badgeBg = 'bg-emerald-500/20 border-emerald-400/40 text-emerald-200';
    mark = 'JCB';
  } else if (normalized.includes('diners')) {
    badgeBg = 'bg-indigo-500/20 border-indigo-400/40 text-indigo-200';
    mark = 'DC';
  }

  return (
    <span className="inline-flex items-center gap-2">
      <span
        className={`inline-flex items-center justify-center px-1.5 py-0.5 rounded-md border text-[9px] font-bold tracking-wider uppercase ${badgeBg}`}
      >
        {mark}
      </span>
      <span className="text-white font-medium">{network}</span>
    </span>
  );
}

function StatusPill({
  passed,
  passText = 'Passed',
  failText = 'Failed',
  neutralText = 'Not provided',
}: {
  passed: boolean | null;
  passText?: string;
  failText?: string;
  neutralText?: string;
}) {
  if (passed === null) {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/[0.06] border border-white/[0.1] text-[11px] text-zinc-400">
        {neutralText}
      </span>
    );
  }
  return (
    <span
      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[11px] font-semibold ${
        passed
          ? 'bg-emerald-500/15 border-emerald-400/35 text-emerald-300'
          : 'bg-rose-500/15 border-rose-400/35 text-rose-300'
      }`}
    >
      {passed ? <CheckCircle2 className="w-3 h-3" /> : <XCircle className="w-3 h-3" />}
      <span>{passed ? passText : failText}</span>
    </span>
  );
}

interface TableRowItem {
  key: string;
  label: string;
  value: React.ReactNode;
  copyValue?: string;
  mono?: boolean;
}

function GlassKeyValueTable({
  rows,
  copiedKey,
  onCopyField,
}: {
  rows: TableRowItem[];
  copiedKey: string | null;
  onCopyField: (value: string, key: string) => void;
}) {
  return (
    <div className="rounded-2xl bg-white/[0.03] border border-white/[0.12] px-4 py-1 divide-y divide-white/[0.06] shadow-[inset_0_1px_1px_rgba(255,255,255,0.08)]">
      {rows.map((row) => {
        const isCopied = copiedKey === row.key;
        return (
          <div
            key={row.key}
            className="flex items-center justify-between gap-3 py-2.5 min-w-0"
          >
            <span className="text-xs sm:text-[13px] text-zinc-400 shrink-0">{row.label}</span>
            <div className="flex items-center justify-end gap-2 min-w-0 text-right">
              <div
                className={`text-xs sm:text-[13px] text-white font-medium break-all ${
                  row.mono ? 'font-mono tracking-wide' : ''
                }`}
              >
                {row.value}
              </div>
              {row.copyValue && (
                <button
                  type="button"
                  onClick={() => onCopyField(row.copyValue!, row.key)}
                  aria-label={`Copy ${row.label}`}
                  title={`Copy ${row.label}`}
                  className="p-1 rounded-lg text-zinc-400 hover:text-white hover:bg-white/[0.08] transition-colors shrink-0"
                >
                  {isCopied ? (
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                </button>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function triggerTextDownload(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

export function FinancialToolCard({ result }: FinancialToolCardProps) {
  const [copiedAll, setCopiedAll] = useState(false);
  const [copiedFieldKey, setCopiedFieldKey] = useState<string | null>(null);
  const [showRawExport, setShowRawExport] = useState(false);

  const meta = ACTION_META[result.action];
  const HeaderIcon = meta.icon;
  const data = (result.data || {}) as Record<string, unknown>;

  const cardsList = useMemo(() => {
    if (result.action !== 'generate') return [];
    const raw = Array.isArray(data.cards) ? data.cards : [];
    return raw.map(normalizeCardItem);
  }, [result.action, data]);

  const validity = useMemo(() => {
    if (result.action === 'validate-card') {
      return readBoolField(data, ['overall_valid', 'is_valid', 'valid', 'luhn_check', 'status']);
    }
    if (result.action === 'validate-iban') {
      return readBoolField(data, ['is_valid', 'valid', 'iban_valid', 'status']);
    }
    if (result.action === 'bin') {
      return readBoolField(data, ['database_match', 'valid', 'is_valid']);
    }
    return null;
  }, [result.action, data]);

  const copyText = useMemo(() => formatFinancialToolSummary(result), [result]);

  const handleCopyField = async (value: string, key: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedFieldKey(key);
      setTimeout(() => setCopiedFieldKey((prev) => (prev === key ? null : prev)), 1500);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleCopyAll = async () => {
    try {
      await navigator.clipboard.writeText(copyText);
      setCopiedAll(true);
      setTimeout(() => setCopiedAll(false), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleDownloadExport = () => {
    const stamp = new Date().toISOString().slice(0, 10);
    if (result.action === 'generate') {
      if (result.format === 'xml' && result.rawText) {
        triggerTextDownload(`splendid-cards-${stamp}.xml`, result.rawText, 'application/xml');
        return;
      }
      const csvText =
        result.format === 'csv' && result.rawText ? result.rawText : cardsToCsv(cardsList);
      triggerTextDownload(`splendid-cards-${stamp}.csv`, csvText, 'text/csv;charset=utf-8');
      return;
    }

    const jsonText = JSON.stringify(data, null, 2);
    triggerTextDownload(`splendid-${result.action}-${stamp}.json`, jsonText, 'application/json');
  };

  // Build structured rows for validate-card, bin, and validate-iban
  const inspectorRows = useMemo<TableRowItem[]>(() => {
    if (result.action === 'validate-card') {
      const cardNumber =
        readStringField(data, ['card_number', 'cardNumber']) ||
        String(result.query?.card_number || '');
      const cardType = readStringField(data, ['card_type', 'card_brand', 'brand']);
      const lengthVal = readStringField(data, ['length']);
      const luhnCheck = readBoolField(data, ['luhn_check', 'is_valid', 'valid']);
      const lengthCheck = readBoolField(data, ['length_check']);
      const expObj =
        data.expiry_validation && typeof data.expiry_validation === 'object'
          ? (data.expiry_validation as Record<string, unknown>)
          : null;
      const cvvObj =
        data.cvv_validation && typeof data.cvv_validation === 'object'
          ? (data.cvv_validation as Record<string, unknown>)
          : null;

      const rows: TableRowItem[] = [
        {
          key: 'val-status',
          label: 'Validation Status',
          value: <StatusPill passed={validity} passText="Valid Card" failText="Invalid Card" />,
        },
      ];
      if (cardType) {
        rows.push({
          key: 'val-network',
          label: 'Network',
          value: <NetworkBadge network={cardType} />,
        });
      }
      if (cardNumber) {
        rows.push({
          key: 'val-number',
          label: 'Card Number',
          value: formatCardNumberGroups(cardNumber),
          copyValue: cardNumber,
          mono: true,
        });
      }
      rows.push({
        key: 'val-luhn',
        label: 'Luhn Checksum',
        value: <StatusPill passed={luhnCheck} passText="Passed" failText="Failed" />,
      });
      if (lengthVal || lengthCheck !== null) {
        rows.push({
          key: 'val-length',
          label: 'Card Length',
          value: (
            <span className="inline-flex items-center gap-2">
              {lengthVal && <span className="font-mono text-zinc-200">{lengthVal} digits</span>}
              {lengthCheck !== null && <StatusPill passed={lengthCheck} />}
            </span>
          ),
        });
      }
      if (expObj && typeof expObj.valid === 'boolean') {
        rows.push({
          key: 'val-exp',
          label: 'Expiry Check',
          value: (
            <StatusPill
              passed={expObj.valid}
              passText={String(expObj.message || 'Valid')}
              failText={String(expObj.message || 'Invalid')}
            />
          ),
        });
      }
      if (cvvObj && typeof cvvObj.valid === 'boolean') {
        rows.push({
          key: 'val-cvv',
          label: 'CVV Check',
          value: (
            <StatusPill
              passed={cvvObj.valid}
              passText={String(cvvObj.message || 'Valid')}
              failText={String(cvvObj.message || 'Invalid')}
            />
          ),
        });
      }
      return rows;
    }

    if (result.action === 'bin') {
      const binVal = readStringField(data, ['bin']) || String(result.query?.bin || '');
      const brand = readStringField(data, ['card_brand', 'brand', 'scheme']);
      const cardType = readStringField(data, ['card_type', 'type']);
      const category = readStringField(data, ['card_category', 'category', 'level']);
      const issuer = readStringField(data, ['issuer_name', 'bank', 'issuer']);
      const country = readStringField(data, ['issuer_country', 'country']);
      const countryCode = readStringField(data, ['issuer_country_code', 'country_code']);
      const match = readBoolField(data, ['database_match', 'valid']);

      const rows: TableRowItem[] = [];
      if (brand) {
        rows.push({
          key: 'bin-brand',
          label: 'Network',
          value: <NetworkBadge network={brand} />,
        });
      }
      if (binVal) {
        rows.push({
          key: 'bin-prefix',
          label: 'BIN / IIN Prefix',
          value: binVal,
          copyValue: binVal,
          mono: true,
        });
      }
      if (cardType || category) {
        rows.push({
          key: 'bin-type',
          label: 'Card Type',
          value: [cardType, category].filter(Boolean).join(' · '),
        });
      }
      if (issuer) {
        rows.push({
          key: 'bin-issuer',
          label: 'Issuing Bank',
          value: issuer,
          copyValue: issuer,
        });
      }
      if (country) {
        rows.push({
          key: 'bin-country',
          label: 'Country',
          value: countryCode ? `${country} (${countryCode})` : country,
        });
      }
      if (match !== null) {
        rows.push({
          key: 'bin-match',
          label: 'Database Match',
          value: <StatusPill passed={match} passText="Verified Match" failText="No Match" />,
        });
      }
      return rows;
    }

    if (result.action === 'validate-iban') {
      const iban =
        readStringField(data, ['iban']) || String(result.query?.iban || '');
      const countryName = readStringField(data, ['country_name', 'country']);
      const countryCode = readStringField(data, ['country_code']);
      const checkDigits = readStringField(data, ['check_digits']);
      const accountNumber = readStringField(data, ['account_number', 'bban']);
      const lengthVal = readStringField(data, ['length']);

      const rows: TableRowItem[] = [
        {
          key: 'iban-status',
          label: 'Validation Status',
          value: <StatusPill passed={validity} passText="Valid IBAN" failText="Invalid IBAN" />,
        },
      ];
      if (iban) {
        rows.push({
          key: 'iban-code',
          label: 'IBAN',
          value: formatIbanGroups(iban),
          copyValue: iban,
          mono: true,
        });
      }
      if (countryName || countryCode) {
        rows.push({
          key: 'iban-country',
          label: 'Country',
          value:
            countryName && countryCode
              ? `${countryName} (${countryCode})`
              : countryName || countryCode,
        });
      }
      if (checkDigits) {
        rows.push({
          key: 'iban-check',
          label: 'Check Digits',
          value: checkDigits,
          mono: true,
        });
      }
      if (accountNumber) {
        rows.push({
          key: 'iban-acct',
          label: 'BBAN / Account',
          value: accountNumber,
          copyValue: accountNumber,
          mono: true,
        });
      }
      if (lengthVal) {
        rows.push({
          key: 'iban-len',
          label: 'Length',
          value: `${lengthVal} characters`,
        });
      }
      return rows;
    }

    // Generic fallback
    return Object.entries(data)
      .filter(([, v]) => v !== null && v !== undefined && v !== '')
      .map(([k, v]) => ({
        key: k,
        label: formatKeyLabel(k),
        value: typeof v === 'object' ? JSON.stringify(v) : String(v),
      }));
  }, [result.action, result.query, data, validity]);

  const cardCountDisplay = cardsList.length || Number(result.query?.count) || 1;
  const isXmlOrCsvRaw =
    result.action === 'generate' &&
    Boolean(result.rawText) &&
    (result.format === 'csv' || result.format === 'xml');

  return (
    <div className="rounded-3xl liquid-glass p-4 sm:p-5 space-y-4 max-w-xl">
      {/* Liquid Glass Header */}
      <div className="flex items-start gap-3">
        <div
          className="w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 border border-white/20 bg-white/[0.06] shadow-[inset_0_1px_1px_rgba(255,255,255,0.2)]"
          style={{ backgroundColor: 'var(--glass-accent-tint)' }}
        >
          <HeaderIcon className="w-5 h-5" style={{ color: 'var(--glass-accent-soft)' }} />
        </div>
        <div className="min-w-0 flex-1 space-y-2">
          <h3 className="text-base font-semibold text-white tracking-tight font-display leading-snug">
            {meta.title}
          </h3>
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="px-2.5 py-0.5 rounded-full bg-white/[0.06] border border-white/[0.12] text-[11px] text-zinc-300">
              {meta.subtitlePill}
            </span>

            {result.action === 'generate' ? (
              <span className="px-2.5 py-0.5 rounded-full bg-white/[0.06] border border-white/[0.12] text-[11px] font-medium text-zinc-200">
                {cardCountDisplay} Generated {cardCountDisplay === 1 ? 'Card' : 'Cards'}
              </span>
            ) : validity !== null ? (
              <StatusPill
                passed={validity}
                passText={
                  result.action === 'bin'
                    ? 'Matched'
                    : result.action === 'validate-iban'
                    ? 'Valid IBAN'
                    : 'Valid'
                }
                failText={result.action === 'bin' ? 'Not Found' : 'Invalid'}
              />
            ) : null}

            <button
              type="button"
              onClick={() => setShowRawExport((prev) => !prev)}
              aria-pressed={showRawExport}
              className={`px-2.5 py-0.5 rounded-full border text-[11px] font-medium transition-colors ${
                showRawExport
                  ? 'liquid-glass-pill-active text-white'
                  : 'bg-white/[0.06] border-white/[0.12] text-zinc-200 hover:bg-white/[0.1]'
              }`}
            >
              {showRawExport ? 'Card View' : 'Export'}
            </button>
          </div>
        </div>
      </div>

      {/* Body: Raw Export Preview OR Structured Glass Key-Value Table(s) */}
      {showRawExport || isXmlOrCsvRaw ? (
        <pre className="rounded-2xl bg-black/45 border border-white/[0.1] p-3.5 text-xs font-mono text-zinc-200 overflow-x-auto max-h-72 leading-relaxed">
          {result.action === 'generate' && !isXmlOrCsvRaw
            ? cardsToCsv(cardsList)
            : result.rawText || JSON.stringify(data, null, 2)}
        </pre>
      ) : result.action === 'generate' && cardsList.length > 0 ? (
        <div className="space-y-3 max-h-[28rem] overflow-y-auto overscroll-contain pr-0.5">
          {cardsList.map((card, idx) => {
            const cardRows: TableRowItem[] = [];
            if (card.brand) {
              cardRows.push({
                key: `card-${idx}-brand`,
                label: 'Network',
                value: <NetworkBadge network={card.brand} />,
              });
            }
            cardRows.push({
              key: `card-${idx}-num`,
              label: 'Card Number',
              value: card.formattedNumber || card.number,
              copyValue: card.number,
              mono: true,
            });
            if (card.holder) {
              cardRows.push({
                key: `card-${idx}-holder`,
                label: 'Cardholder Name',
                value: card.holder,
              });
            }
            if (card.expiry) {
              cardRows.push({
                key: `card-${idx}-exp`,
                label: 'Expiration Date',
                value: card.expiry,
                mono: true,
              });
            }
            if (card.cvv) {
              cardRows.push({
                key: `card-${idx}-cvv`,
                label: 'CVV',
                value: card.cvv,
                copyValue: card.cvv,
                mono: true,
              });
            }
            const fullAddress = [card.address, card.country].filter(Boolean).join(', ');
            if (fullAddress) {
              cardRows.push({
                key: `card-${idx}-addr`,
                label: 'Address',
                value: fullAddress,
              });
            }

            return (
              <div key={`${card.number}-${idx}`} className="space-y-1.5">
                {cardsList.length > 1 && (
                  <div className="flex items-center justify-between px-1 text-[11px] text-zinc-400">
                    <span>
                      Card {idx + 1} of {cardsList.length}
                    </span>
                    {card.brand && <span className="uppercase font-mono">{card.brand}</span>}
                  </div>
                )}
                <GlassKeyValueTable
                  rows={cardRows}
                  copiedKey={copiedFieldKey}
                  onCopyField={handleCopyField}
                />
              </div>
            );
          })}
        </div>
      ) : (
        <GlassKeyValueTable
          rows={inspectorRows}
          copiedKey={copiedFieldKey}
          onCopyField={handleCopyField}
        />
      )}

      {/* Bottom Pill Action Bar matching Liquid Glass Card */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-0.5">
        <button
          type="button"
          onClick={handleCopyAll}
          aria-label="Copy all tool info"
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-full liquid-glass-pill text-xs font-medium text-white hover:brightness-110 transition-all"
        >
          {copiedAll ? (
            <Check className="w-4 h-4 text-emerald-400" />
          ) : (
            <Copy className="w-4 h-4 text-zinc-300" />
          )}
          <span>{copiedAll ? 'Copied All Info' : 'Copy All Info'}</span>
        </button>

        <button
          type="button"
          onClick={handleDownloadExport}
          aria-label={result.action === 'generate' ? 'Download CSV' : 'Download JSON'}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-full liquid-glass-pill text-xs font-medium text-white hover:brightness-110 transition-all"
        >
          <Download className="w-4 h-4 text-zinc-300" />
          <span>
            {result.action === 'generate'
              ? result.format === 'xml'
                ? 'Download XML'
                : 'Download CSV'
              : 'Download JSON'}
          </span>
        </button>
      </div>
    </div>
  );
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
      className={`rounded-3xl liquid-glass border ${tone.border} ${tone.bg} overflow-hidden max-w-xl`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3.5 border-b border-white/[0.1] bg-black/20">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0 bg-white/[0.06] border border-white/15">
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
