import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildBackupPayload,
  filterTemplates,
  parseAndValidateBackup,
} from './workspaceBackup';
import type { ChatThread, MemoryItem, PromptTemplate } from '../types';

test('buildBackupPayload produces versioned JSON structure', () => {
  const chats: ChatThread[] = [
    {
      id: 'chat_1',
      userId: 'u1',
      title: 'Test Chat',
      messages: [{ id: 'm1', role: 'user', content: 'Hello', createdAt: 1000 }],
      createdAt: 1000,
      updatedAt: 2000,
    },
  ];
  const memories: MemoryItem[] = [
    {
      id: 'mem_1',
      userId: 'u1',
      content: 'Prefers TypeScript',
      category: 'preference',
      source: 'manual',
      createdAt: 1000,
      updatedAt: 1000,
    },
  ];
  const payload = buildBackupPayload({ chats, memories });
  assert.equal(payload.version, 1);
  assert.equal(payload.app, 'SPLENDID AI');
  assert.equal(payload.chats.length, 1);
  assert.equal(payload.memories.length, 1);
});

test('parseAndValidateBackup parses valid backup and sanitizes invalid categories', () => {
  const raw = JSON.stringify({
    version: 1,
    chats: [
      {
        id: 'chat!@#_abc',
        title: 'Restored Thread',
        tags: [{ id: 'work', label: 'Work', color: 'indigo' }],
        messages: [
          {
            id: 'm1',
            role: 'assistant',
            content: 'Hi there!',
            bookmarked: true,
            tags: [{ id: 'important', label: 'Important', color: 'amber' }],
          },
        ],
      },
    ],
    memories: [
      { content: 'Uses dark mode', category: 'preference' },
      { content: 'Invalid cat item', category: 'unknown_cat' },
      { content: '   ', category: 'fact' },
    ],
    templates: [
      {
        title: 'Code Review',
        content: 'Review this code for bugs.',
        category: 'coding',
        tags: [{ id: 'code', label: 'Code', color: 'cyan' }],
      },
    ],
    customInstructions: {
      content: 'Reply in concise technical bullet points.',
      enabled: true,
    },
  });

  const parsed = parseAndValidateBackup(raw);
  assert.equal(parsed.chats.length, 1);
  assert.equal(parsed.chats[0].id, 'chat_abc');
  assert.equal(parsed.chats[0].tags?.[0]?.label, 'Work');
  assert.equal(parsed.chats[0].messages[0].bookmarked, true);
  assert.equal(parsed.chats[0].messages[0].tags?.[0]?.color, 'amber');
  assert.equal(parsed.memories.length, 2);
  assert.equal(parsed.memories[1].category, 'fact');
  assert.equal(parsed.templates.length, 1);
  assert.equal(parsed.templates[0].category, 'coding');
  assert.equal(parsed.templates[0].tags?.[0]?.color, 'cyan');
  assert.equal(parsed.customInstructions?.content, 'Reply in concise technical bullet points.');
  assert.equal(parsed.customInstructions?.enabled, true);
});

test('parseAndValidateBackup throws clear errors on invalid JSON or missing arrays', () => {
  assert.throws(() => parseAndValidateBackup('{not json'), /Invalid JSON file/);
  assert.throws(() => parseAndValidateBackup('{"foo":"bar"}'), /No chats, memories, or templates/);
});

test('filterTemplates filters by category and search query', () => {
  const templates: PromptTemplate[] = [
    {
      id: 't1',
      userId: 'u1',
      title: 'SQL Optimizer',
      content: 'Optimize this query',
      category: 'coding',
      createdAt: 1,
      updatedAt: 1,
    },
    {
      id: 't2',
      userId: 'u1',
      title: 'Executive Summary',
      content: 'Summarize the memo in 3 bullets',
      category: 'writing',
      createdAt: 2,
      updatedAt: 2,
    },
  ];
  assert.equal(filterTemplates(templates, '', 'coding').length, 1);
  assert.equal(filterTemplates(templates, 'memo', 'all').length, 1);
  assert.equal(filterTemplates(templates, 'memo', 'coding').length, 0);
});
