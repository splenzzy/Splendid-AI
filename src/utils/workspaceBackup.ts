import type {
  ChatMessage,
  ChatThread,
  MemoryCategory,
  MemoryItem,
  PromptTemplate,
  TemplateCategory,
  WorkspaceBackup,
} from '../types';
import { sanitizeTags } from './tags';

const VALID_MEMORY_CATEGORIES: MemoryCategory[] = [
  'preference',
  'project',
  'fact',
  'instruction',
];

const VALID_TEMPLATE_CATEGORIES: TemplateCategory[] = [
  'general',
  'coding',
  'research',
  'writing',
];

export function sanitizeId(raw: unknown, fallbackPrefix = 'imp'): string {
  if (typeof raw === 'string') {
    const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
    if (cleaned.length > 0) return cleaned;
  }
  return `${fallbackPrefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

export function buildBackupPayload({
  chats = [],
  memories = [],
  templates = [],
  customInstructions,
}: {
  chats?: ChatThread[];
  memories?: MemoryItem[];
  templates?: PromptTemplate[];
  customInstructions?: { content: string; enabled: boolean };
}): WorkspaceBackup {
  return {
    version: 1,
    exportedAt: new Date().toISOString(),
    app: 'SPLENDID AI',
    chats,
    memories,
    templates,
    ...(customInstructions && customInstructions.content
      ? { customInstructions }
      : {}),
  };
}

export interface ParsedBackupResult {
  chats: ChatThread[];
  memories: MemoryItem[];
  templates: PromptTemplate[];
  customInstructions?: { content: string; enabled: boolean };
}

export function parseAndValidateBackup(rawJson: string): ParsedBackupResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    throw new Error('Invalid JSON file. Please select a valid SPLENDID AI backup file.');
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Backup file must contain a JSON object.');
  }

  const obj = parsed as Record<string, unknown>;
  const hasAnyCollection =
    Array.isArray(obj.chats) ||
    Array.isArray(obj.memories) ||
    Array.isArray(obj.templates) ||
    Boolean(obj.customInstructions && typeof obj.customInstructions === 'object');

  if (!hasAnyCollection) {
    throw new Error('No chats, memories, or templates array found in this JSON file.');
  }

  const now = Date.now();

  const chats: ChatThread[] = Array.isArray(obj.chats)
    ? obj.chats
        .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
        .map((c) => {
          const rawMessages = Array.isArray(c.messages) ? c.messages : [];
          const messages: ChatMessage[] = rawMessages
            .filter((m): m is Record<string, unknown> => Boolean(m && typeof m === 'object'))
            .slice(-150)
            .map((m) => ({
              id: sanitizeId(m.id, 'msg'),
              role: m.role === 'assistant' ? 'assistant' : 'user',
              content: typeof m.content === 'string' ? m.content.slice(0, 60000) : '',
              createdAt: typeof m.createdAt === 'number' ? m.createdAt : now,
              ...(typeof m.modelId === 'string' ? { modelId: m.modelId } : {}),
              ...(typeof m.modelLabel === 'string' ? { modelLabel: m.modelLabel } : {}),
              ...(typeof m.provider === 'string' ? { provider: m.provider } : {}),
              ...(typeof m.latencyMs === 'number' ? { latencyMs: m.latencyMs } : {}),
              ...(typeof m.imageUrl === 'string' ? { imageUrl: m.imageUrl } : {}),
              ...(typeof m.imagePrompt === 'string' ? { imagePrompt: m.imagePrompt } : {}),
              ...(typeof m.bookmarked === 'boolean' ? { bookmarked: m.bookmarked } : {}),
              ...(Array.isArray(m.tags) && m.tags.length > 0 ? { tags: sanitizeTags(m.tags) } : {}),
            }));

          const titleRaw = typeof c.title === 'string' ? c.title.trim() : '';
          const chatTags = sanitizeTags(c.tags, 10);
          return {
            id: sanitizeId(c.id, 'chat'),
            userId: typeof c.userId === 'string' ? c.userId : 'imported',
            title: (titleRaw || 'Imported Chat').slice(0, 200),
            messages,
            ...(typeof c.pinned === 'boolean' ? { pinned: c.pinned } : {}),
            ...(chatTags.length > 0 ? { tags: chatTags } : {}),
            createdAt: typeof c.createdAt === 'number' ? c.createdAt : now,
            updatedAt: typeof c.updatedAt === 'number' ? c.updatedAt : now,
          };
        })
    : [];

  const memories: MemoryItem[] = Array.isArray(obj.memories)
    ? obj.memories
        .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
        .map((m) => {
          const content = typeof m.content === 'string' ? m.content.trim().slice(0, 500) : '';
          if (!content) return null;
          const cat = VALID_MEMORY_CATEGORIES.includes(m.category as MemoryCategory)
            ? (m.category as MemoryCategory)
            : 'fact';
          return {
            id: sanitizeId(m.id, 'mem'),
            userId: typeof m.userId === 'string' ? m.userId : 'imported',
            content,
            category: cat,
            source: m.source === 'auto' ? 'auto' : 'manual',
            createdAt: typeof m.createdAt === 'number' ? m.createdAt : now,
            updatedAt: typeof m.updatedAt === 'number' ? m.updatedAt : now,
          };
        })
        .filter((m): m is MemoryItem => m !== null)
    : [];

  const templates: PromptTemplate[] = Array.isArray(obj.templates)
    ? obj.templates
        .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
        .map((t) => {
          const title = typeof t.title === 'string' ? t.title.trim().slice(0, 120) : '';
          const content = typeof t.content === 'string' ? t.content.trim().slice(0, 4000) : '';
          if (!title || !content) return null;
          const cat = VALID_TEMPLATE_CATEGORIES.includes(t.category as TemplateCategory)
            ? (t.category as TemplateCategory)
            : 'general';
          const tplTags = sanitizeTags(t.tags, 10);
          return {
            id: sanitizeId(t.id, 'tpl'),
            userId: typeof t.userId === 'string' ? t.userId : 'imported',
            title,
            content,
            category: cat,
            ...(tplTags.length > 0 ? { tags: tplTags } : {}),
            createdAt: typeof t.createdAt === 'number' ? t.createdAt : now,
            updatedAt: typeof t.updatedAt === 'number' ? t.updatedAt : now,
          };
        })
        .filter((t): t is PromptTemplate => t !== null)
    : [];

  let customInstructions: { content: string; enabled: boolean } | undefined;
  if (obj.customInstructions && typeof obj.customInstructions === 'object') {
    const ci = obj.customInstructions as Record<string, unknown>;
    const content = typeof ci.content === 'string' ? ci.content.trim().slice(0, 4000) : '';
    if (content) {
      customInstructions = {
        content,
        enabled: typeof ci.enabled === 'boolean' ? ci.enabled : true,
      };
    }
  }

  return { chats, memories, templates, ...(customInstructions ? { customInstructions } : {}) };
}

export function filterTemplates(
  templates: PromptTemplate[],
  query: string,
  category: TemplateCategory | 'all'
): PromptTemplate[] {
  const q = query.trim().toLowerCase();
  return templates.filter((tpl) => {
    if (category !== 'all' && tpl.category !== category) return false;
    if (!q) return true;
    return (
      tpl.title.toLowerCase().includes(q) ||
      tpl.content.toLowerCase().includes(q) ||
      tpl.category.toLowerCase().includes(q)
    );
  });
}

export function downloadJsonFile(filename: string, data: unknown): void {
  const json = JSON.stringify(data, null, 2);
  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}
