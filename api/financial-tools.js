import { withAbortTimeout } from './_lib/routing.js';
import {
  buildRateLimitMeta,
  buildStructuredFinancialError,
  classifyUpstreamError,
  redactSensitiveText,
  validateFinancialToolParams,
} from './_lib/financialTools.js';

const ENDPOINT_MAP = {
  generate: 'https://ccardgenerator.com/api-endpoints/cc-generator.php',
  'validate-card': 'https://ccardgenerator.com/api-endpoints/cc-validator.php',
  bin: 'https://ccardgenerator.com/api-endpoints/bin-checker.php',
  'validate-iban': 'https://ccardgenerator.com/api-endpoints/iban-validator.php',
};

const dailyUsageState = {
  dateKey: '',
  count: 0,
};

function getTodayKey() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate()
  ).padStart(2, '0')}`;
}

function recordServerQueryCount(hitRateLimit = false) {
  const today = getTodayKey();
  if (dailyUsageState.dateKey !== today) {
    dailyUsageState.dateKey = today;
    dailyUsageState.count = 0;
  }
  if (hitRateLimit) {
    dailyUsageState.count = Math.max(dailyUsageState.count, 50);
  } else {
    dailyUsageState.count += 1;
  }
  return dailyUsageState.count;
}

function getCurrentServerQueryCount() {
  const today = getTodayKey();
  if (dailyUsageState.dateKey !== today) {
    dailyUsageState.dateKey = today;
    dailyUsageState.count = 0;
  }
  return dailyUsageState.count;
}

function getMergedParams(req) {
  const query = req.query && typeof req.query === 'object' ? req.query : {};
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  return { ...query, ...body };
}

function normalizeJsonResult(action, rawPayload) {
  if (Array.isArray(rawPayload)) {
    return {
      cards: rawPayload,
      count: rawPayload.length,
    };
  }
  if (!rawPayload || typeof rawPayload !== 'object') {
    return { value: String(rawPayload ?? '') };
  }

  if (action === 'generate') {
    const cards = Array.isArray(rawPayload.cards)
      ? rawPayload.cards
      : Array.isArray(rawPayload.data)
      ? rawPayload.data
      : Array.isArray(rawPayload.results)
      ? rawPayload.results
      : null;
    if (cards) {
      return {
        ...rawPayload,
        cards,
        count: cards.length,
      };
    }
    if (rawPayload.card_number || rawPayload.number) {
      return {
        ...rawPayload,
        cards: [rawPayload],
        count: 1,
      };
    }
  }

  return rawPayload;
}

function parseUpstreamHeadersRateLimit(headers, fallbackUsedToday) {
  const remainingHeader = headers?.get?.('x-ratelimit-remaining');
  const limitHeader = headers?.get?.('x-ratelimit-limit');
  const parsedRemaining =
    remainingHeader !== null && remainingHeader !== undefined && remainingHeader !== ''
      ? Number(remainingHeader)
      : null;
  const parsedLimit =
    limitHeader !== null && limitHeader !== undefined && limitHeader !== ''
      ? Number(limitHeader)
      : null;

  const meta = buildRateLimitMeta({
    usedToday: fallbackUsedToday,
    remaining: Number.isFinite(parsedRemaining) ? parsedRemaining : null,
  });
  if (Number.isFinite(parsedLimit) && parsedLimit > 0) {
    meta.freeTierDailyLimit = parsedLimit;
  }
  return meta;
}

export default async function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'POST') {
    const methodErr = buildStructuredFinancialError({
      statusCode: 400,
      message: 'Method not allowed. Use GET or POST.',
    });
    return res.status(405).json(methodErr);
  }

  const token = process.env.CCARD_API_TOKEN?.trim() || '';
  if (!token) {
    const unauthorizedPayload = buildStructuredFinancialError({
      statusCode: 401,
      message:
        'Unauthorized — Missing API token. Configure CCARD_API_TOKEN on the server and verify in Settings → API Health.',
      rateLimit: buildRateLimitMeta({ usedToday: getCurrentServerQueryCount() }),
    });
    return res.status(401).json(unauthorizedPayload);
  }

  const params = getMergedParams(req);
  const action = String(params.action || '').trim().toLowerCase();

  if (!Object.prototype.hasOwnProperty.call(ENDPOINT_MAP, action)) {
    const invalidActionPayload = buildStructuredFinancialError({
      statusCode: 400,
      message:
        'Bad Request — Invalid action parameter. Supported actions: generate, validate-card, bin, validate-iban.',
      rateLimit: buildRateLimitMeta({ usedToday: getCurrentServerQueryCount() }),
    });
    return res.status(400).json(invalidActionPayload);
  }

  const validation = validateFinancialToolParams(action, params);
  if (!validation.ok) {
    return res.status(validation.errorPayload.statusCode).json({
      ...validation.errorPayload,
      rateLimit: buildRateLimitMeta({ usedToday: getCurrentServerQueryCount() }),
    });
  }

  const { responseFormat, endpointParams, queryEcho } = validation;
  const targetUrl = new URL(ENDPOINT_MAP[action]);
  targetUrl.searchParams.set('token', token);
  for (const [k, v] of Object.entries(endpointParams)) {
    targetUrl.searchParams.set(k, v);
  }

  const startedAt = Date.now();
  try {
    const upstream = await withAbortTimeout(
      (signal) =>
        fetch(targetUrl.toString(), {
          method: 'GET',
          headers: {
            Accept:
              responseFormat === 'json'
                ? 'application/json, text/plain, */*'
                : 'text/plain, application/xml, text/csv, */*',
            'User-Agent': 'SPLENDID-AI-Proxy/1.0',
          },
          signal,
        }),
      12000,
      'FinancialTools'
    );

    const bodyText = await upstream.text();
    const latencyMs = Date.now() - startedAt;

    if (!upstream.ok) {
      let rawErrMsg = '';
      try {
        const parsedErr = JSON.parse(bodyText);
        rawErrMsg = parsedErr?.error || parsedErr?.message || '';
      } catch {
        rawErrMsg = '';
      }

      const usedToday = recordServerQueryCount(upstream.status === 429);
      const classified = classifyUpstreamError({
        httpStatus: upstream.status,
        message: rawErrMsg,
        bodyText,
        secretToken: token,
      });
      classified.rateLimit = parseUpstreamHeadersRateLimit(upstream.headers, usedToday);
      return res.status(classified.statusCode).json({ ...classified, latencyMs });
    }

    const trimmedBody = bodyText.trim();

    // Even for XML/CSV requests, upstream APIs may return JSON error payloads (e.g. 429/401) with HTTP 200
    if (responseFormat === 'xml' || responseFormat === 'csv') {
      if (trimmedBody.startsWith('{')) {
        try {
          const maybeJson = JSON.parse(trimmedBody);
          if (maybeJson && typeof maybeJson === 'object' && (maybeJson.error || maybeJson.message)) {
            const errStr = String(maybeJson.error || maybeJson.message);
            const isLimit = /limit|rate|quota|tomorrow|upgrade/i.test(errStr);
            const usedToday = recordServerQueryCount(isLimit);
            const classified = classifyUpstreamError({
              httpStatus: 200,
              message: errStr,
              bodyText: trimmedBody,
              secretToken: token,
            });
            classified.rateLimit = parseUpstreamHeadersRateLimit(upstream.headers, usedToday);
            return res.status(classified.statusCode).json({ ...classified, latencyMs });
          }
        } catch {
          // Not valid JSON; proceed as text
        }
      }

      if (!trimmedBody) {
        const emptyErr = buildStructuredFinancialError({
          statusCode: 500,
          message: 'Internal Server Error — Upstream service returned an empty response.',
          secretToken: token,
          rateLimit: parseUpstreamHeadersRateLimit(upstream.headers, getCurrentServerQueryCount()),
        });
        return res.status(500).json({ ...emptyErr, latencyMs });
      }

      const usedToday = recordServerQueryCount(false);
      return res.status(200).json({
        ok: true,
        statusCode: 200,
        action,
        format: responseFormat,
        query: queryEcho,
        data: {
          rawText: redactSensitiveText(trimmedBody, token),
          format: responseFormat,
          count: queryEcho.count,
        },
        rawText: redactSensitiveText(trimmedBody, token),
        rateLimit: parseUpstreamHeadersRateLimit(upstream.headers, usedToday),
        latencyMs,
      });
    }

    let parsedJson;
    try {
      parsedJson = JSON.parse(trimmedBody);
    } catch {
      const usedToday = recordServerQueryCount(false);
      const classified = classifyUpstreamError({
        httpStatus: 500,
        message: 'Internal Server Error — Upstream service returned an unexpected non-JSON response.',
        bodyText: trimmedBody,
        secretToken: token,
      });
      classified.rateLimit = parseUpstreamHeadersRateLimit(upstream.headers, usedToday);
      return res.status(classified.statusCode).json({ ...classified, latencyMs });
    }

    if (
      parsedJson &&
      typeof parsedJson === 'object' &&
      !Array.isArray(parsedJson) &&
      (parsedJson.error || (parsedJson.status === 'error' && parsedJson.message)) &&
      !parsedJson.valid &&
      parsedJson.status !== 'success'
    ) {
      const rawErrMsg = String(parsedJson.error || parsedJson.message || '');
      const isLimit = /limit|rate|quota|tomorrow|upgrade/i.test(rawErrMsg);
      const usedToday = recordServerQueryCount(isLimit);
      const classified = classifyUpstreamError({
        httpStatus: 200,
        message: rawErrMsg,
        bodyText: trimmedBody,
        secretToken: token,
      });
      classified.rateLimit = parseUpstreamHeadersRateLimit(upstream.headers, usedToday);
      return res.status(classified.statusCode).json({ ...classified, latencyMs });
    }

    const usedToday = recordServerQueryCount(false);
    const normalized = normalizeJsonResult(action, parsedJson);
    return res.status(200).json({
      ok: true,
      statusCode: 200,
      action,
      format: responseFormat,
      query: queryEcho,
      data: normalized,
      rawText: JSON.stringify(normalized, null, 2),
      rateLimit: parseUpstreamHeadersRateLimit(upstream.headers, usedToday),
      latencyMs,
    });
  } catch (err) {
    const isTimeout =
      err?.name === 'TimeoutError' ||
      err?.status === 504 ||
      String(err?.message || '').toLowerCase().includes('timed out');
    const structured = buildStructuredFinancialError({
      statusCode: isTimeout ? 504 : 500,
      message: isTimeout
        ? 'Financial tool request timed out after 12 seconds.'
        : err instanceof Error
        ? err.message
        : 'Internal Server Error — Unable to reach financial tools service.',
      secretToken: token,
      rateLimit: buildRateLimitMeta({ usedToday: getCurrentServerQueryCount() }),
    });
    return res.status(structured.statusCode).json({
      ...structured,
      latencyMs: Date.now() - startedAt,
    });
  }
}
