import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildChatUrlPath,
  joinUrlPrefix,
  normalizeUrlPrefix,
  parseChatIdFromPathname,
} from './urlPrefix';

test('normalizeUrlPrefix guarantees leading and trailing slashes', () => {
  assert.equal(normalizeUrlPrefix(undefined), '/');
  assert.equal(normalizeUrlPrefix(''), '/');
  assert.equal(normalizeUrlPrefix('/'), '/');
  assert.equal(normalizeUrlPrefix('splendid'), '/splendid/');
  assert.equal(normalizeUrlPrefix('/ai/app'), '/ai/app/');
  assert.equal(normalizeUrlPrefix('///ai///'), '/ai/');
});

test('joinUrlPrefix combines prefix and api/resource paths cleanly', () => {
  assert.equal(joinUrlPrefix('/', '/api/chat'), '/api/chat');
  assert.equal(joinUrlPrefix('/splendid', '/api/chat'), '/splendid/api/chat');
  assert.equal(joinUrlPrefix('/splendid/', 'pwa-192x192.png'), '/splendid/pwa-192x192.png');
});

test('buildChatUrlPath and parseChatIdFromPathname round-trip chat deep links', () => {
  assert.equal(buildChatUrlPath(null, '/'), '/');
  assert.equal(buildChatUrlPath('chat_abc123', '/'), '/c/chat_abc123');
  assert.equal(buildChatUrlPath('chat_abc123', '/ai'), '/ai/c/chat_abc123');

  assert.equal(parseChatIdFromPathname('/c/chat_abc123', '/'), 'chat_abc123');
  assert.equal(parseChatIdFromPathname('/ai/c/chat_abc123', '/ai/'), 'chat_abc123');
  assert.equal(parseChatIdFromPathname('/ai/chat/chat_abc123', '/ai/'), 'chat_abc123');
  assert.equal(parseChatIdFromPathname('/ai/', '/ai/'), null);
});
