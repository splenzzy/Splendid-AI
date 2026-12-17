export const FREE_TIER_DAILY_LIMIT = 50;

export const FINANCIAL_API_ERROR_SPEC = Object.freeze({
  200: {
    statusCode: 200,
    errorCode: 'OK',
    title: 'Success',
    description: 'Request completed successfully.',
  },
  400: {
    statusCode: 400,
    errorCode: 'BAD_REQUEST',
    title: 'Bad Request',
    description: 'Missing or invalid parameters.',
  },
  401: {
    statusCode: 401,
    errorCode: 'UNAUTHORIZED',
    title: 'Unauthorized',
    description: 'Invalid or missing API token.',
  },
  429: {
    statusCode: 429,
    errorCode: 'RATE_LIMIT_EXCEEDED',
    title: 'Too Many Requests',
    description: 'Daily limit exceeded (Free Tier: 50 queries per day, resets at midnight).',
  },
  500: {
    statusCode: 500,
    errorCode: 'INTERNAL_SERVER_ERROR',
    title: 'Internal Server Error',
    description: 'Upstream financial service encountered an internal error.',
  },
  504: {
    statusCode: 504,
    errorCode: 'GATEWAY_TIMEOUT',
    title: 'Request Timeout',
    description: 'The financial tools service did not respond in time.',
  },
});

export function redactSensitiveText(text, secretToken = '') {
  let cleaned = String(text || '').replace(/token=[^&\s"']+/gi, 'token=REDACTED');
  const trimmedSecret = String(secretToken || '').trim();
  if (trimmedSecret.length >= 6) {
    cleaned = cleaned.split(trimmedSecret).join('REDACTED');
  }
  return cleaned.slice(0, 1000);
}

export function buildRateLimitMeta({ usedToday = null, remaining = null, reset = 'Daily at midnight' } = {}) {
  const limit = FREE_TIER_DAILY_LIMIT;
  const computedRemaining =
    typeof remaining === 'number' && Number.isFinite(remaining)
      ? Math.max(0, remaining)
      : typeof usedToday === 'number' && Number.isFinite(usedToday)
      ? Math.max(0, limit - usedToday)
      : null;

  return {
    freeTierDailyLimit: limit,
    usedToday: typeof usedToday === 'number' && Number.isFinite(usedToday) ? usedToday : null,
    remainingEstimated: computedRemaining,
    resetsAt: reset,
  };
}

export function buildStructuredFinancialError({
  statusCode,
  message = '',
  hint = '',
  retryable = undefined,
  rateLimit = undefined,
  secretToken = '',
}) {
  const code = [400, 401, 429, 500, 504].includes(statusCode)
    ? statusCode
    : statusCode >= 400 && statusCode < 500
    ? 400
    : 500;
  const spec = FINANCIAL_API_ERROR_SPEC[code] || FINANCIAL_API_ERROR_SPEC[500];
  const safeError = redactSensitiveText(message || spec.description, secretToken);

  const defaultHints = {
    400: 'Verify your parameters (card: 12–19 digits, BIN: 6 digits, IBAN: country code + 10–32 chars, count: 1–10).',
    401: 'Verify CCARD_API_TOKEN is set correctly on the server and active in Settings → API Health.',
    429: 'Free Tier allows 50 queries per day and resets daily at midnight. Upgrade your plan or try again tomorrow.',
    500: 'The upstream financial API returned an internal server error. Wait a moment and retry.',
    504: 'The request timed out after 12 seconds. Click Retry / Regenerate to try again.',
  };

  return {
    ok: false,
    statusCode: code,
    errorCode: spec.errorCode,
    errorTitle: spec.title,
    error: safeError,
    hint: hint ? redactSensitiveText(hint, secretToken) : defaultHints[code],
    retryable: typeof retryable === 'boolean' ? retryable : code === 500 || code === 504,
    rateLimit: rateLimit || buildRateLimitMeta(),
  };
}

/**
 * Classifies an upstream HTTP status + raw error message into canonical API error codes (400 / 401 / 429 / 500).
 */
export function classifyUpstreamError({ httpStatus = 200, message = '', bodyText = '', secretToken = '' }) {
  const rawMessage = redactSensitiveText(message || '', secretToken).trim();
  const combined = `${rawMessage} ${redactSensitiveText(bodyText || '', secretToken)}`.toLowerCase();

  // Detect rate-limit errors even when an upstream PHP API sends them inside HTTP 200/400/403
  if (
    httpStatus === 429 ||
    /\b(daily\s*(api\s*)?(query\s*)?limit|rate\s*limit|too\s*many\s*requests|quota\s*exceeded|try\s*again\s*tomorrow|upgrade\s*your\s*plan)\b/i.test(
      combined
    )
  ) {
    return buildStructuredFinancialError({
      statusCode: 429,
      message:
        rawMessage ||
        'Daily API query limit reached. Please upgrade your plan or try again tomorrow.',
      secretToken,
    });
  }

  // Detect invalid or missing API token
  if (
    httpStatus === 401 ||
    httpStatus === 403 ||
    /\b(unauthorized|invalid\s*(api\s*)?token|missing\s*(api\s*)?token|expired\s*token|authentication\s*failed|access\s*denied)\b/i.test(
      combined
    )
  ) {
    return buildStructuredFinancialError({
      statusCode: 401,
      message: rawMessage || 'Unauthorized — Invalid or missing API token.',
      secretToken,
    });
  }

  // Detect internal server errors
  if (
    httpStatus >= 500 ||
    /\b(internal\s*server\s*error|fatal\s*error|uncaught\s*exception|database\s*connection\s*failed|service\s*unavailable)\b/i.test(
      combined
    )
  ) {
    return buildStructuredFinancialError({
      statusCode: 500,
      message: rawMessage || 'Internal Server Error from financial tools API.',
      secretToken,
    });
  }

  // Default 4xx bad request
  return buildStructuredFinancialError({
    statusCode: 400,
    message: rawMessage || 'Bad Request — Missing or invalid parameters.',
    secretToken,
  });
}

const ALLOWED_FORMATS = new Set(['json', 'xml', 'csv']);

/**
 * Validates and normalizes request parameters for all 4 Financial & Developer Tools endpoints.
 * Returns `{ ok: true, endpointParams, queryEcho, responseFormat }` or `{ ok: false, errorPayload }`.
 */
export function validateFinancialToolParams(action, params = {}) {
  if (action === 'generate') {
    const requestedFormatRaw =
      params.format !== undefined && params.format !== '' ? String(params.format).trim().toLowerCase() : 'json';
    if (!ALLOWED_FORMATS.has(requestedFormatRaw)) {
      return {
        ok: false,
        errorPayload: buildStructuredFinancialError({
          statusCode: 400,
          message: `Invalid format "${requestedFormatRaw}". Supported formats: json, xml, csv.`,
        }),
      };
    }

    const rawCount =
      params.count !== undefined && params.count !== '' ? Number(params.count) : 5;
    if (!Number.isFinite(rawCount) || !Number.isInteger(rawCount) || rawCount < 1 || rawCount > 10) {
      return {
        ok: false,
        errorPayload: buildStructuredFinancialError({
          statusCode: 400,
          message: 'Count must be a whole number between 1 and 10.',
        }),
      };
    }

    return {
      ok: true,
      responseFormat: requestedFormatRaw,
      endpointParams: {
        format: requestedFormatRaw,
        count: String(rawCount),
      },
      queryEcho: {
        count: rawCount,
        format: requestedFormatRaw,
      },
    };
  }

  if (action === 'validate-card') {
    const rawCard = String(params.card_number || params.cardNumber || params.number || '').trim();
    if (!rawCard) {
      return {
        ok: false,
        errorPayload: buildStructuredFinancialError({
          statusCode: 400,
          message: 'Missing required parameter: card_number (12 to 19 digits).',
        }),
      };
    }
    const digits = rawCard.replace(/[\s-]+/g, '');
    if (!/^\d{12,19}$/.test(digits)) {
      return {
        ok: false,
        errorPayload: buildStructuredFinancialError({
          statusCode: 400,
          message: 'Invalid card_number parameter. Provide 12 to 19 numeric digits.',
        }),
      };
    }

    return {
      ok: true,
      responseFormat: 'json',
      endpointParams: {
        format: 'json',
        card_number: digits,
      },
      queryEcho: {
        card_number: digits,
      },
    };
  }

  if (action === 'bin') {
    const rawBin = String(params.bin || '').trim();
    if (!rawBin) {
      return {
        ok: false,
        errorPayload: buildStructuredFinancialError({
          statusCode: 400,
          message: 'Missing required parameter: bin (6-digit prefix, e.g. 411111).',
        }),
      };
    }
    const digits = rawBin.replace(/[\s-]+/g, '');
    if (!/^\d{6,19}$/.test(digits)) {
      return {
        ok: false,
        errorPayload: buildStructuredFinancialError({
          statusCode: 400,
          message: 'Invalid bin parameter. Provide at least 6 numeric digits (e.g. 411111).',
        }),
      };
    }
    const binPrefix = digits.slice(0, 6);

    return {
      ok: true,
      responseFormat: 'json',
      endpointParams: {
        format: 'json',
        bin: binPrefix,
      },
      queryEcho: {
        bin: binPrefix,
      },
    };
  }

  if (action === 'validate-iban') {
    const rawIban = String(params.iban || '').trim();
    if (!rawIban) {
      return {
        ok: false,
        errorPayload: buildStructuredFinancialError({
          statusCode: 400,
          message: 'Missing required parameter: iban (e.g. GB82WEST12345698765432).',
        }),
      };
    }
    const cleanedIban = rawIban.replace(/\s+/g, '').toUpperCase();
    if (!/^[A-Z]{2}[0-9A-Z]{10,32}$/.test(cleanedIban)) {
      return {
        ok: false,
        errorPayload: buildStructuredFinancialError({
          statusCode: 400,
          message:
            'Invalid iban parameter. Provide a 2-letter country code followed by 10–32 alphanumeric characters (e.g. GB82WEST12345698765432).',
        }),
      };
    }

    return {
      ok: true,
      responseFormat: 'json',
      endpointParams: {
        format: 'json',
        iban: cleanedIban,
      },
      queryEcho: {
        iban: cleanedIban,
      },
    };
  }

  return {
    ok: false,
    errorPayload: buildStructuredFinancialError({
      statusCode: 400,
      message: 'Invalid action parameter. Supported actions: generate, validate-card, bin, validate-iban.',
    }),
  };
}
