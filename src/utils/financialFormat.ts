import type { ChatMessage, FinancialToolResultPayload } from '../types';

export interface NormalizedGeneratedCard {
  number: string;
  formattedNumber: string;
  brand: string | null;
  expiry: string | null;
  cvv: string | null;
  holder: string | null;
  address: string | null;
  country: string | null;
}

export function readBoolField(data: Record<string, unknown>, keys: string[]): boolean | null {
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

export function readStringField(data: Record<string, unknown>, keys: string[]): string | null {
  for (const k of keys) {
    const val = data[k];
    if (typeof val === 'string' && val.trim()) return val.trim();
    if (typeof val === 'number' && Number.isFinite(val)) return String(val);
  }
  return null;
}

export function formatCardNumberGroups(rawNumber: string): string {
  const digits = String(rawNumber || '').replace(/\s+/g, '');
  if (!digits) return '';
  // Amex 15-digit grouping (4-6-5), standard 4-digit grouping otherwise
  if (/^3[47]\d{13}$/.test(digits)) {
    return `${digits.slice(0, 4)} ${digits.slice(4, 10)} ${digits.slice(10)}`;
  }
  return digits.replace(/(.{4})/g, '$1 ').trim();
}

export function formatIbanGroups(rawIban: string): string {
  const cleaned = String(rawIban || '').replace(/\s+/g, '').toUpperCase();
  return cleaned.replace(/(.{4})/g, '$1 ').trim();
}

export function formatKeyLabel(key: string): string {
  return key
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

export function normalizeCardItem(item: unknown): NormalizedGeneratedCard {
  if (typeof item === 'string' || typeof item === 'number') {
    const num = String(item).trim();
    return {
      number: num,
      formattedNumber: formatCardNumberGroups(num),
      brand: null,
      expiry: null,
      cvv: null,
      holder: null,
      address: null,
      country: null,
    };
  }
  const obj = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
  const number =
    readStringField(obj, [
      'CardNumber',
      'card_number',
      'cardNumber',
      'number',
      'card',
      'pan',
      'PAN',
    ]) || JSON.stringify(obj);
  const brand = readStringField(obj, [
    'IssuingNetwork',
    'issuing_network',
    'issuingNetwork',
    'type',
    'brand',
    'scheme',
    'network',
    'card_type',
    'card_brand',
    'issuer',
  ]);
  const expiry = readStringField(obj, [
    'Exp',
    'exp',
    'expiry',
    'expiration',
    'expiry_date',
    'exp_date',
    'ExpirationDate',
  ]);
  const cvv = readStringField(obj, ['CVV', 'cvv', 'CVC', 'cvc', 'security_code', 'code']);
  const holder = readStringField(obj, [
    'Name',
    'name',
    'cardholder',
    'CardholderName',
    'holder',
    'full_name',
  ]);
  const address = readStringField(obj, ['Address', 'address', 'street', 'billing_address']);
  const country = readStringField(obj, ['Country', 'country', 'country_name']);

  return {
    number,
    formattedNumber: formatCardNumberGroups(number),
    brand,
    expiry,
    cvv,
    holder,
    address,
    country,
  };
}

function parseCsvLine(line: string): string[] {
  const cells: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      cells.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  cells.push(current.trim());
  return cells;
}

export function parseCsvToCards(csvText: string): NormalizedGeneratedCard[] {
  const lines = String(csvText || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) return [];

  const headers = parseCsvLine(lines[0]);
  const cards: NormalizedGeneratedCard[] = [];

  for (let i = 1; i < lines.length; i++) {
    const cols = parseCsvLine(lines[i]);
    if (cols.every((c) => !c)) continue;
    const record: Record<string, string> = {};
    headers.forEach((h, idx) => {
      if (h) record[h] = cols[idx] ?? '';
    });
    cards.push(normalizeCardItem(record));
  }
  return cards;
}

export function parseXmlToCards(xmlText: string): NormalizedGeneratedCard[] {
  const text = String(xmlText || '').trim();
  if (!text || !text.includes('<')) return [];

  const cardBlocks = text.match(/<card\b[^>]*>[\s\S]*?<\/card>/gi) || [];
  const blocks = cardBlocks.length > 0 ? cardBlocks : [text];
  const cards: NormalizedGeneratedCard[] = [];

  for (const block of blocks) {
    const record: Record<string, string> = {};
    const tagRegex = /<([a-zA-Z0-9_]+)>([^<]*)<\/\1>/g;
    let match: RegExpExecArray | null;
    while ((match = tagRegex.exec(block)) !== null) {
      const key = match[1];
      const val = match[2].trim();
      if (val && !['cards', 'card', 'root', 'response'].includes(key.toLowerCase())) {
        record[key] = val;
      }
    }
    if (Object.keys(record).length > 0) {
      cards.push(normalizeCardItem(record));
    }
  }
  return cards;
}

export function extractCardsForDisplay(
  result: FinancialToolResultPayload
): NormalizedGeneratedCard[] {
  if (result.action !== 'generate') return [];
  const data = (result.data || {}) as Record<string, unknown>;

  if (Array.isArray(data.cards) && data.cards.length > 0) {
    return data.cards.map(normalizeCardItem);
  }
  if (data.CardNumber || data.card_number || data.cardNumber || data.number) {
    return [normalizeCardItem(data)];
  }

  const raw =
    typeof result.rawText === 'string' && result.rawText.trim()
      ? result.rawText.trim()
      : typeof data.rawText === 'string' && data.rawText.trim()
      ? data.rawText.trim()
      : '';

  if (!raw) return [];

  if (raw.startsWith('{') || raw.startsWith('[')) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed.map(normalizeCardItem);
      if (parsed && typeof parsed === 'object') {
        const obj = parsed as Record<string, unknown>;
        if (Array.isArray(obj.cards)) return obj.cards.map(normalizeCardItem);
        if (obj.CardNumber || obj.card_number || obj.cardNumber || obj.number) {
          return [normalizeCardItem(obj)];
        }
      }
    } catch {
      // Fall through to XML/CSV parsers
    }
  }

  if (raw.startsWith('<')) {
    const xmlCards = parseXmlToCards(raw);
    if (xmlCards.length > 0) return xmlCards;
  }

  const csvCards = parseCsvToCards(raw);
  if (csvCards.length > 0) return csvCards;

  return [];
}

function escapeCsvCell(value: string): string {
  const safe = String(value ?? '');
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function cardsToCsv(cards: NormalizedGeneratedCard[]): string {
  const headers = ['Network', 'Card Number', 'Cardholder Name', 'Expiration Date', 'CVV', 'Address', 'Country'];
  const rows = cards.map((c) =>
    [
      c.brand || '',
      c.number,
      c.holder || '',
      c.expiry || '',
      c.cvv || '',
      c.address || '',
      c.country || '',
    ]
      .map(escapeCsvCell)
      .join(',')
  );
  return [headers.join(','), ...rows].join('\n');
}

export function formatFinancialToolSummary(result: FinancialToolResultPayload): string {
  const { action, data } = result;
  if (action === 'generate') {
    const cards = extractCardsForDisplay(result);
    if (cards.length > 0) {
      return cards
        .map((c) => {
          const lines = [
            c.brand ? `Network: ${c.brand}` : null,
            `Card Number: ${c.formattedNumber || c.number}`,
            c.holder ? `Cardholder: ${c.holder}` : null,
            c.expiry ? `Expiration: ${c.expiry}` : null,
            c.cvv ? `CVV: ${c.cvv}` : null,
            c.address || c.country
              ? `Address: ${[c.address, c.country].filter(Boolean).join(', ')}`
              : null,
          ].filter(Boolean);
          return lines.join('\n');
        })
        .join('\n\n');
    }
  }
  if (action === 'validate-card') {
    const num = readStringField(data, ['card_number', 'cardNumber']) || String(result.query?.card_number || '');
    const valid = readBoolField(data, ['overall_valid', 'is_valid', 'valid', 'luhn_check']);
    const brand = readStringField(data, ['card_type', 'card_brand', 'brand']);
    const len = readStringField(data, ['length']);
    return [
      `Status: ${valid ? 'Valid' : 'Invalid'}`,
      brand ? `Network: ${brand}` : null,
      num ? `Card Number: ${formatCardNumberGroups(num)}` : null,
      len ? `Length: ${len} digits` : null,
    ]
      .filter(Boolean)
      .join('\n');
  }
  if (action === 'bin') {
    const bin = readStringField(data, ['bin']) || String(result.query?.bin || '');
    const brand = readStringField(data, ['card_brand', 'brand', 'card_type']);
    const type = readStringField(data, ['card_type']);
    const cat = readStringField(data, ['card_category']);
    const bank = readStringField(data, ['issuer_name', 'bank']);
    const country = readStringField(data, ['issuer_country', 'country']);
    return [
      `BIN: ${bin}`,
      brand ? `Brand: ${brand}` : null,
      type || cat ? `Type: ${[type, cat].filter(Boolean).join(' · ')}` : null,
      bank ? `Issuer: ${bank}` : null,
      country ? `Country: ${country}` : null,
    ]
      .filter(Boolean)
      .join('\n');
  }
  if (action === 'validate-iban') {
    const iban = readStringField(data, ['iban']) || String(result.query?.iban || '');
    const valid = readBoolField(data, ['is_valid', 'valid']);
    const country = readStringField(data, ['country_name', 'country']);
    const code = readStringField(data, ['country_code']);
    return [
      `Status: ${valid ? 'Valid IBAN' : 'Invalid IBAN'}`,
      iban ? `IBAN: ${formatIbanGroups(iban)}` : null,
      country ? `Country: ${country}${code ? ` (${code})` : ''}` : null,
    ]
      .filter(Boolean)
      .join('\n');
  }
  return JSON.stringify(data, null, 2);
}

export interface ParsedFinancialToolError {
  statusCode: 400 | 401 | 429 | 500 | 504;
  title: string;
  message: string;
  hint: string;
  retryable: boolean;
}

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
      hint: 'Check format: /ccgen [1–10], /validatecc <12–19 digits>, /bin <6 digits>, /iban <country+10–32 chars>.',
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
