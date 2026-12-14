import assert from 'node:assert/strict';
import test from 'node:test';
import type { ChatThread } from '../types';
import {
  collectWorkspaceTags,
  createTagItem,
  extractBookmarkedMessages,
  filterBookmarkedMessages,
  filterChatsByTagAndQuery,
  getCombinedChatTags,
  getTagColorStyle,
  PRESET_TAGS,
  removeTagFromList,
  sanitizeTags,
  TAG_COLOR_LIST,
  toggleTagOnList,
  upsertTagOnList,
} from './tags.ts';

test('tag utilities', async (t) => {
  await t.test('provides 6 distinct color palettes and safe fallback', () => {
    assert.equal(TAG_COLOR_LIST.length, 6);
    assert.equal(PRESET_TAGS.length, 6);
    assert.equal(getTagColorStyle('emerald').id, 'emerald');
    assert.equal(getTagColorStyle('unknown-color').id, 'indigo');
  });

  await t.test('createTagItem trims, truncates to 24 chars, and deduplicates in sanitizeTags', () => {
    const tag = createTagItem('   Very   Long Custom Category Label Exceeding Limit  ', 'rose');
    assert.ok(tag);
    assert.equal(tag.label.length, 24);
    assert.equal(tag.color, 'rose');

    const cleaned = sanitizeTags([
      { id: 'a', label: 'Code', color: 'cyan' },
      { id: 'b', label: 'code', color: 'amber' },
      { id: 'c', label: '  ', color: 'rose' },
      { id: 'd', label: 'Research', color: 'bad-color' },
    ]);
    assert.equal(cleaned.length, 2);
    assert.equal(cleaned[0].label, 'Code');
    assert.equal(cleaned[0].color, 'cyan');
    assert.equal(cleaned[1].color, 'indigo');
  });

  await t.test('toggleTagOnList adds, updates color, removes, and respects max limit', () => {
    const code = { id: 'preset_code', label: 'Code', color: 'cyan' as const };
    const codeRose = { id: 'preset_code', label: 'Code', color: 'rose' as const };

    const added = toggleTagOnList([], code);
    assert.equal(added.length, 1);
    assert.equal(added[0].color, 'cyan');

    const recolored = toggleTagOnList(added, codeRose);
    assert.equal(recolored.length, 1);
    assert.equal(recolored[0].color, 'rose');

    const removed = toggleTagOnList(recolored, codeRose);
    assert.equal(removed.length, 0);

    const upserted = upsertTagOnList(added, { id: 'x', label: 'Work', color: 'indigo' });
    assert.equal(upserted.length, 2);
    assert.equal(removeTagFromList(upserted, 'Code').length, 1);
  });

  await t.test('extractBookmarkedMessages and filters handle chat + message tags', () => {
    const chats: ChatThread[] = [
      {
        id: 'chat_1',
        userId: 'u1',
        title: 'Rate Limiter Architecture',
        tags: [{ id: 'preset_work', label: 'Work', color: 'indigo' }],
        createdAt: 100,
        updatedAt: 200,
        messages: [
          {
            id: 'm1',
            role: 'user',
            content: 'How does token bucket work?',
            createdAt: 110,
            bookmarked: true,
            tags: [{ id: 'preset_code', label: 'Code', color: 'cyan' }],
          },
          {
            id: 'm2',
            role: 'assistant',
            content: 'Use lazy refill calculations.',
            createdAt: 120,
            bookmarked: false,
          },
        ],
      },
      {
        id: 'chat_2',
        userId: 'u1',
        title: 'Vacation Itinerary',
        createdAt: 50,
        updatedAt: 150,
        messages: [
          {
            id: 'm3',
            role: 'assistant',
            content: 'Day 1: Kyoto temples.',
            createdAt: 130,
            bookmarked: true,
            tags: [{ id: 'preset_personal', label: 'Personal', color: 'violet' }],
          },
        ],
      },
    ];

    assert.equal(getCombinedChatTags(chats[0]).length, 2);
    assert.equal(collectWorkspaceTags(chats).length, 3);

    const byTag = filterChatsByTagAndQuery(chats, '', 'Code');
    assert.equal(byTag.length, 1);
    assert.equal(byTag[0].id, 'chat_1');

    const byColor = filterChatsByTagAndQuery(chats, '', 'all', 'violet');
    assert.equal(byColor.length, 1);
    assert.equal(byColor[0].id, 'chat_2');

    const bookmarks = extractBookmarkedMessages(chats);
    assert.equal(bookmarks.length, 2);
    assert.equal(bookmarks[0].message.id, 'm3'); // newest first

    const filteredBookmarks = filterBookmarkedMessages(bookmarks, 'kyoto', 'Personal', 'violet');
    assert.equal(filteredBookmarks.length, 1);
    assert.equal(filteredBookmarks[0].chatId, 'chat_2');
  });
});
