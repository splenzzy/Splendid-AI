import type { ChatMessage, ChatThread, TagColorId, TagItem } from '../types';

export interface TagColorStyle {
  id: TagColorId;
  label: string;
  dotHex: string;
  bgRgba: string;
  borderRgba: string;
  textHex: string;
  glowRgba: string;
}

export const TAG_COLOR_STYLES: Record<TagColorId, TagColorStyle> = {
  indigo: {
    id: 'indigo',
    label: 'Indigo',
    dotHex: '#818cf8',
    bgRgba: 'rgba(99, 102, 241, 0.16)',
    borderRgba: 'rgba(129, 140, 248, 0.42)',
    textHex: '#c7d2fe',
    glowRgba: 'rgba(99, 102, 241, 0.35)',
  },
  cyan: {
    id: 'cyan',
    label: 'Cyan',
    dotHex: '#22d3ee',
    bgRgba: 'rgba(6, 182, 212, 0.16)',
    borderRgba: 'rgba(34, 211, 238, 0.42)',
    textHex: '#a5f3fc',
    glowRgba: 'rgba(34, 211, 238, 0.35)',
  },
  emerald: {
    id: 'emerald',
    label: 'Emerald',
    dotHex: '#34d399',
    bgRgba: 'rgba(16, 185, 129, 0.16)',
    borderRgba: 'rgba(52, 211, 153, 0.42)',
    textHex: '#a7f3d0',
    glowRgba: 'rgba(16, 185, 129, 0.35)',
  },
  amber: {
    id: 'amber',
    label: 'Amber',
    dotHex: '#fbbf24',
    bgRgba: 'rgba(245, 158, 11, 0.16)',
    borderRgba: 'rgba(251, 191, 36, 0.42)',
    textHex: '#fde68a',
    glowRgba: 'rgba(245, 158, 11, 0.35)',
  },
  rose: {
    id: 'rose',
    label: 'Rose',
    dotHex: '#fb7185',
    bgRgba: 'rgba(244, 63, 94, 0.16)',
    borderRgba: 'rgba(251, 113, 133, 0.42)',
    textHex: '#fecdd3',
    glowRgba: 'rgba(244, 63, 94, 0.35)',
  },
  violet: {
    id: 'violet',
    label: 'Violet',
    dotHex: '#a78bfa',
    bgRgba: 'rgba(139, 92, 246, 0.16)',
    borderRgba: 'rgba(167, 139, 250, 0.42)',
    textHex: '#ddd6fe',
    glowRgba: 'rgba(139, 92, 246, 0.35)',
  },
};

export const TAG_COLOR_LIST: TagColorStyle[] = [
  TAG_COLOR_STYLES.indigo,
  TAG_COLOR_STYLES.cyan,
  TAG_COLOR_STYLES.emerald,
  TAG_COLOR_STYLES.amber,
  TAG_COLOR_STYLES.rose,
  TAG_COLOR_STYLES.violet,
];

export const PRESET_TAGS: TagItem[] = [
  { id: 'preset_work', label: 'Work', color: 'indigo' },
  { id: 'preset_code', label: 'Code', color: 'cyan' },
  { id: 'preset_research', label: 'Research', color: 'emerald' },
  { id: 'preset_ideas', label: 'Ideas', color: 'amber' },
  { id: 'preset_important', label: 'Important', color: 'rose' },
  { id: 'preset_personal', label: 'Personal', color: 'violet' },
];

export const MAX_TAGS_PER_ITEM = 6;
export const MAX_TAG_LABEL_LENGTH = 24;

export function isValidTagColor(value: unknown): value is TagColorId {
  return (
    value === 'indigo' ||
    value === 'cyan' ||
    value === 'emerald' ||
    value === 'amber' ||
    value === 'rose' ||
    value === 'violet'
  );
}

export function getTagColorStyle(color: unknown): TagColorStyle {
  return isValidTagColor(color) ? TAG_COLOR_STYLES[color] : TAG_COLOR_STYLES.indigo;
}

export function makeTagId(label: string): string {
  const slug = label
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 24);
  return `tag_${slug || 'custom'}`;
}

export function createTagItem(label: string, color: TagColorId = 'indigo'): TagItem | null {
  const cleanLabel = label.trim().replace(/\s+/g, ' ').slice(0, MAX_TAG_LABEL_LENGTH);
  if (!cleanLabel) return null;
  return {
    id: makeTagId(cleanLabel),
    label: cleanLabel,
    color: isValidTagColor(color) ? color : 'indigo',
  };
}

export function sanitizeTags(raw: unknown, maxTags = MAX_TAGS_PER_ITEM): TagItem[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: TagItem[] = [];

  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const rawLabel = typeof obj.label === 'string' ? obj.label : '';
    const clean = createTagItem(rawLabel, obj.color as TagColorId);
    if (!clean) continue;
    const key = clean.label.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      id:
        typeof obj.id === 'string' && /^[a-zA-Z0-9_-]{1,64}$/.test(obj.id)
          ? obj.id
          : clean.id,
      label: clean.label,
      color: clean.color,
    });
    if (out.length >= maxTags) break;
  }

  return out;
}

export function toggleTagOnList(existing: TagItem[] | undefined, nextTag: TagItem): TagItem[] {
  const current = sanitizeTags(existing);
  const targetKey = nextTag.label.trim().toLowerCase();
  const idx = current.findIndex((t) => t.label.toLowerCase() === targetKey);
  if (idx >= 0) {
    // If color changed, update color; if exact match, remove (toggle off)
    if (current[idx].color !== nextTag.color) {
      const updated = [...current];
      updated[idx] = { ...current[idx], color: nextTag.color };
      return updated;
    }
    return current.filter((_, i) => i !== idx);
  }
  return sanitizeTags([...current, nextTag]);
}

export function upsertTagOnList(existing: TagItem[] | undefined, nextTag: TagItem): TagItem[] {
  const current = sanitizeTags(existing);
  const targetKey = nextTag.label.trim().toLowerCase();
  const filtered = current.filter((t) => t.label.toLowerCase() !== targetKey);
  return sanitizeTags([...filtered, nextTag]);
}

export function removeTagFromList(existing: TagItem[] | undefined, labelOrId: string): TagItem[] {
  const current = sanitizeTags(existing);
  const key = labelOrId.trim().toLowerCase();
  return current.filter(
    (t) => t.label.toLowerCase() !== key && t.id.toLowerCase() !== key
  );
}

/**
 * Collects unique tags attached to a chat thread plus any tags on its messages.
 */
export function getCombinedChatTags(chat: ChatThread): TagItem[] {
  const combined: TagItem[] = [...(chat.tags || [])];
  for (const msg of chat.messages || []) {
    if (msg.tags?.length) {
      combined.push(...msg.tags);
    }
  }
  return sanitizeTags(combined, 12);
}

/**
 * Collects unique tags in use across all chats (thread tags + message tags).
 */
export function collectWorkspaceTags(chats: ChatThread[]): TagItem[] {
  const all: TagItem[] = [];
  for (const chat of chats) {
    all.push(...getCombinedChatTags(chat));
  }
  return sanitizeTags(all, 24);
}

export interface BookmarkedMessageEntry {
  chatId: string;
  chatTitle: string;
  message: ChatMessage;
  effectiveTags: TagItem[];
}

export function extractBookmarkedMessages(chats: ChatThread[]): BookmarkedMessageEntry[] {
  const entries: BookmarkedMessageEntry[] = [];
  for (const chat of chats) {
    for (const msg of chat.messages || []) {
      if (msg.bookmarked) {
        entries.push({
          chatId: chat.id,
          chatTitle: chat.title || 'Untitled Chat',
          message: msg,
          effectiveTags: sanitizeTags(msg.tags),
        });
      }
    }
  }
  return entries.sort((a, b) => (b.message.createdAt || 0) - (a.message.createdAt || 0));
}

export function filterChatsByTagAndQuery(
  chats: ChatThread[],
  query: string,
  tagLabelFilter: string | 'all',
  colorFilter: TagColorId | 'all' = 'all'
): ChatThread[] {
  const q = query.trim().toLowerCase();
  const tagKey = tagLabelFilter === 'all' ? null : tagLabelFilter.trim().toLowerCase();

  return chats.filter((chat) => {
    const chatAllTags = getCombinedChatTags(chat);
    if (tagKey && !chatAllTags.some((t) => t.label.toLowerCase() === tagKey)) {
      return false;
    }
    if (colorFilter !== 'all' && !chatAllTags.some((t) => t.color === colorFilter)) {
      return false;
    }
    if (!q) return true;
    return (
      chat.title.toLowerCase().includes(q) ||
      (chat.lastMessagePreview || '').toLowerCase().includes(q) ||
      chatAllTags.some((t) => t.label.toLowerCase().includes(q)) ||
      (chat.messages || []).some(
        (m) =>
          m.content?.toLowerCase().includes(q) ||
          m.tags?.some((t) => t.label.toLowerCase().includes(q))
      )
    );
  });
}

export function filterBookmarkedMessages(
  entries: BookmarkedMessageEntry[],
  query: string,
  tagLabelFilter: string | 'all',
  colorFilter: TagColorId | 'all' = 'all'
): BookmarkedMessageEntry[] {
  const q = query.trim().toLowerCase();
  const tagKey = tagLabelFilter === 'all' ? null : tagLabelFilter.trim().toLowerCase();

  return entries.filter((entry) => {
    const tags = entry.effectiveTags;
    if (tagKey && !tags.some((t) => t.label.toLowerCase() === tagKey)) {
      return false;
    }
    if (colorFilter !== 'all' && !tags.some((t) => t.color === colorFilter)) {
      return false;
    }
    if (!q) return true;
    return (
      entry.chatTitle.toLowerCase().includes(q) ||
      (entry.message.content || '').toLowerCase().includes(q) ||
      tags.some((t) => t.label.toLowerCase().includes(q))
    );
  });
}
