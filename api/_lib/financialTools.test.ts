import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildStructuredFinancialError,
  classifyUpstreamError,
  redactSensitiveText,
  validateFinancialToolParams,
} from './financialTools.js';

test('redactSensitiveText strips token query strings and secret token literals', () => {
  const input = 'GET https://ccardgenerator.com/api-endpoints/bin-checker.php?token=secret_abc_123&bin=411111 failed for secret_abc_123';
  const cleaned = redactSensitiveText(input, 'secret_abc_123');
  assert.ok(!cleaned.includes('secret_abc_123'));
  assert.ok(cleaned.includes('token=REDACTED'));
});

test('validateFinancialToolParams accepts valid inputs and flags 400 Bad Request errors', () => {
  const validGen = validateFinancialToolParams('generate', { count: 5, format: 'csv' });
  assert.equal(validGen.ok, true);
  assert.deepEqual(validGen.queryEcho, { count: 5, format: 'csv' });

  const badCount = validateFinancialToolParams('generate', { count: 15, format: 'json' });
  assert.equal(badCount.ok, false);
  assert.equal(badCount.errorPayload?.statusCode, 400);

  const badFormat = validateFinancialToolParams('generate', { count: 5, format: 'yaml' });
  assert.equal(badFormat.ok, false);
  assert.equal(badFormat.errorPayload?.statusCode, 400);

  const missingCard = validateFinancialToolParams('validate-card', {});
  assert.equal(missingCard.ok, false);
  assert.equal(missingCard.errorPayload?.statusCode, 400);

  const badBin = validateFinancialToolParams('bin', { bin: '411' });
  assert.equal(badBin.ok, false);
  assert.equal(badBin.errorPayload?.statusCode, 400);

  const validIban = validateFinancialToolParams('validate-iban', {
    iban: 'GB82 WEST 1234 5698 7654 32',
  });
  assert.equal(validIban.ok, true);
  assert.equal(validIban.queryEcho?.iban, 'GB82WEST12345698765432');
});

test('classifyUpstreamError maps 400, 401, 429, and 500 responses including PHP HTTP-200 error payloads', () => {
  const rateLimitErr = classifyUpstreamError({
    httpStatus: 200,
    message: 'Daily API query limit reached. Please upgrade your plan or try again tomorrow.',
  });
  assert.equal(rateLimitErr.statusCode, 429);
  assert.equal(rateLimitErr.errorCode, 'RATE_LIMIT_EXCEEDED');
  assert.equal(rateLimitErr.rateLimit.freeTierDailyLimit, 50);

  const authErr = classifyUpstreamError({
    httpStatus: 200,
    message: 'Invalid API token provided.',
    secretToken: 'tok_live_999',
  });
  assert.equal(authErr.statusCode, 401);
  assert.equal(authErr.errorCode, 'UNAUTHORIZED');

  const http401 = classifyUpstreamError({ httpStatus: 401 });
  assert.equal(http401.statusCode, 401);

  const http500 = classifyUpstreamError({ httpStatus: 500, bodyText: 'Internal Server Error' });
  assert.equal(http500.statusCode, 500);
  assert.equal(http500.retryable, true);

  const timeoutErr = buildStructuredFinancialError({
    statusCode: 504,
    message: 'Timed out',
  });
  assert.equal(timeoutErr.statusCode, 504);
  assert.equal(timeoutErr.retryable, true);
});
