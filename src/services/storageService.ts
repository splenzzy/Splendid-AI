import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase.js';
import type {
  ChatMessage,
  ChatThread,
  CustomInstructionsSettings,
  MemoryCategory,
  MemoryItem,
  PromptTemplate,
  TagItem,
  TemplateCategory,
} from '../types';
import { sanitizeTags } from '../utils/tags';

const LOCAL_CHATS_KEY = 'splendid_ai_chats_v1';
const LOCAL_MEMORIES_KEY = 'splendid_ai_memories_v1';
const LOCAL_TEMPLATES_KEY = 'splendid_ai_templates_v1';
const LOCAL_TEMPLATES_SEEDED_KEY = 'splendid_ai_templates_seeded_v1';
const LOCAL_CUSTOM_INSTRUCTIONS_KEY = 'splendid_ai_custom_instructions_v1';
export const LOCAL_USER_ID = 'local-workspace';

export function createId(prefix = 'id'): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now()}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '');
}

function toMillis(val: unknown): number {
  if (typeof val === 'number') return val;
  if (val instanceof Timestamp) return val.toMillis();
  if (val && typeof val === 'object' && 'toMillis' in val && typeof (val as { toMillis: () => number }).toMillis === 'function') {
    return (val as { toMillis: () => number }).toMillis();
  }
  return Date.now();
}

/**
 * Strips oversized inline base64 dataUrls before writing to Firestore to stay well within 1MB document limits.
 */
function sanitizeMessagesForFirestore(messages: ChatMessage[]): Record<string, unknown>[] {
  return messages.slice(-150).map((msg) => {
    const clean: Record<string, unknown> = {
      id: msg.id,
      role: msg.role,
      content: (msg.content || '').slice(0, 60000),
      createdAt: msg.createdAt || Date.now(),
    };

    if (msg.attachments?.length) {
      clean.attachments = msg.attachments.map((att) => ({
        id: att.id,
        name: att.name,
        mimeType: att.mimeType,
        type: att.type,
        size: att.size,
      }));
    }
    if (msg.modelId) clean.modelId = msg.modelId;
    if (msg.modelLabel) clean.modelLabel = msg.modelLabel;
    if (msg.provider) clean.provider = msg.provider;
    if (msg.routeReason) clean.routeReason = msg.routeReason;
    if (typeof msg.fallbackUsed === 'boolean') clean.fallbackUsed = msg.fallbackUsed;
    if (msg.citations?.length) clean.citations = msg.citations.slice(0, 10);
    if (msg.searchProvider) clean.searchProvider = msg.searchProvider;
    if (typeof msg.tavilyUsed === 'boolean') clean.tavilyUsed = msg.tavilyUsed;
    if (typeof msg.latencyMs === 'number') clean.latencyMs = msg.latencyMs;
    if (msg.councilDrafts?.length) {
      clean.councilDrafts = msg.councilDrafts.map((d) => ({
        modelId: d.modelId,
        modelLabel: d.modelLabel,
        provider: d.provider,
        text: (d.text || '').slice(0, 20000),
        latencyMs: d.latencyMs || 0,
        status: d.status,
        ...(d.error ? { error: d.error } : {}),
      }));
    }
    if (msg.compareResults?.length) {
      clean.compareResults = msg.compareResults.map((r) => ({
        modelId: r.modelId,
        modelLabel: r.modelLabel,
        provider: r.provider,
        text: (r.text || '').slice(0, 20000),
        latencyMs: r.latencyMs || 0,
        ...(r.error ? { error: r.error } : {}),
      }));
    }
    if (msg.imageUrl) clean.imageUrl = msg.imageUrl;
    if (msg.imagePrompt) clean.imagePrompt = msg.imagePrompt;
    if (msg.followUps?.length) {
      clean.followUps = msg.followUps
        .filter((f) => typeof f === 'string' && f.trim().length > 0)
        .slice(0, 3)
        .map((f) => f.trim().slice(0, 140));
    }
    if (msg.error) clean.error = msg.error;
    if (typeof msg.bookmarked === 'boolean') clean.bookmarked = msg.bookmarked;
    if (msg.tags?.length) clean.tags = sanitizeTags(msg.tags);
    return clean;
  });
}

function sortChatsList(list: ChatThread[]): ChatThread[] {
  return [...list].sort((a, b) => {
    if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1;
    return (b.updatedAt || 0) - (a.updatedAt || 0);
  });
}

const LAST_UID_KEY = 'splendid_ai_last_uid_v1';

export function saveLastSignedInUid(uid: string | null): void {
  try {
    if (uid) {
      localStorage.setItem(LAST_UID_KEY, uid);
    } else {
      localStorage.removeItem(LAST_UID_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}

export function loadLastSignedInUid(): string | null {
  try {
    return localStorage.getItem(LAST_UID_KEY) || null;
  } catch {
    return null;
  }
}

function userChatsMirrorKey(uid: string): string {
  return `${LOCAL_CHATS_KEY}_user_${uid}`;
}

function loadUserChatsMirror(uid: string): ChatThread[] {
  try {
    const raw = localStorage.getItem(userChatsMirrorKey(uid));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? sortChatsList(parsed) : [];
  } catch {
    return [];
  }
}

function saveUserChatsMirror(uid: string, chats: ChatThread[]): void {
  try {
    localStorage.setItem(userChatsMirrorKey(uid), JSON.stringify(sortChatsList(chats).slice(0, 100)));
  } catch {
    // Ignore storage quota overflow
  }
}

export function loadInitialCachedChats(): ChatThread[] {
  const lastUid = loadLastSignedInUid();
  if (lastUid) {
    const mirror = loadUserChatsMirror(lastUid);
    if (mirror.length > 0) return mirror;
  }
  return loadLocalChats();
}

function sanitizeFirestoreId(id: string, prefix = 'chat'): string {
  const cleaned = String(id || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
  return cleaned || createId(prefix);
}

// ---------- LocalStorage Helpers ----------
export function loadLocalChats(): ChatThread[] {
  try {
    const raw = localStorage.getItem(LOCAL_CHATS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? sortChatsList(parsed) : [];
  } catch {
    return [];
  }
}

export function saveLocalChats(chats: ChatThread[]): void {
  try {
    const trimmed = sortChatsList(chats).slice(0, 100);
    localStorage.setItem(LOCAL_CHATS_KEY, JSON.stringify(trimmed));
  } catch {
    // Ignore storage quota overflow
  }
}

export function loadLocalMemories(): MemoryItem[] {
  try {
    const raw = localStorage.getItem(LOCAL_MEMORIES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))
      : [];
  } catch {
    return [];
  }
}

export function saveLocalMemories(memories: MemoryItem[]): void {
  try {
    localStorage.setItem(LOCAL_MEMORIES_KEY, JSON.stringify(memories.slice(0, 100)));
  } catch {
    // Ignore storage quota overflow
  }
}

// ---------- Firestore Subscriptions & CRUD ----------
export function subscribeChats(
  uid: string | null,
  onData: (chats: ChatThread[]) => void,
  onSyncError?: (err: unknown) => void
): () => void {
  if (!uid || !db) {
    onData(loadLocalChats());
    return () => {};
  }

  const mirror = loadUserChatsMirror(uid);
  if (mirror.length > 0) {
    onData(mirror);
  }

  const path = `users/${uid}/chats`;
  // Equality filter on userId matches firestore.rules `allow list` without requiring a composite index
  const q = query(collection(db, path), where('userId', '==', uid), limit(100));

  return onSnapshot(
    q,
    (snapshot) => {
      const chats: ChatThread[] = sortChatsList(
        snapshot.docs.map((d) => {
          const data = d.data();
          return {
            id: data.id || d.id,
            userId: data.userId || uid,
            title: data.title || 'Untitled Chat',
            messages: Array.isArray(data.messages) ? data.messages : [],
            pinned: Boolean(data.pinned),
            tags: sanitizeTags(data.tags, 10),
            createdAt: toMillis(data.createdAt),
            updatedAt: toMillis(data.updatedAt),
          };
        })
      );

      // Avoid wiping cached mirror with an empty cache-only snapshot while offline
      if (snapshot.metadata.fromCache && chats.length === 0 && mirror.length > 0) {
        return;
      }
      saveUserChatsMirror(uid, chats);
      onData(chats);
    },
    (err) => {
      onSyncError?.(err);
      handleFirestoreError(err, OperationType.LIST, path);
    }
  );
}

export function subscribeMemories(
  uid: string | null,
  onData: (memories: MemoryItem[]) => void
): () => void {
  if (!uid || !db) {
    onData(loadLocalMemories());
    return () => {};
  }

  const path = `users/${uid}/memories`;
  const q = query(collection(db, path), where('userId', '==', uid), limit(100));

  return onSnapshot(
    q,
    (snapshot) => {
      const items: MemoryItem[] = snapshot.docs
        .map((d) => {
          const data = d.data();
          return {
            id: data.id || d.id,
            userId: data.userId || uid,
            content: data.content || '',
            category: (data.category || 'fact') as MemoryCategory,
            source: (data.source || 'auto') as 'auto' | 'manual',
            createdAt: toMillis(data.createdAt),
            updatedAt: toMillis(data.updatedAt),
          };
        })
        .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
      onData(items);
    },
    (err) => {
      handleFirestoreError(err, OperationType.LIST, path);
    }
  );
}

export async function createChatRecord(
  uid: string | null,
  chat: ChatThread
): Promise<void> {
  if (!uid || !db) {
    const existing = loadLocalChats().filter((c) => c.id !== chat.id);
    saveLocalChats([chat, ...existing]);
    return;
  }

  const safeId = sanitizeFirestoreId(chat.id, 'chat');
  const existingMirror = loadUserChatsMirror(uid).filter((c) => c.id !== safeId);
  saveUserChatsMirror(uid, [{ ...chat, id: safeId, userId: uid }, ...existingMirror]);

  const path = `users/${uid}/chats/${safeId}`;
  try {
    const cleanTags = sanitizeTags(chat.tags, 10);
    await setDoc(doc(db, path), {
      id: safeId,
      userId: uid,
      title: (chat.title?.trim() || 'New Chat').slice(0, 200),
      messages: sanitizeMessagesForFirestore(chat.messages),
      ...(typeof chat.pinned === 'boolean' ? { pinned: chat.pinned } : {}),
      ...(cleanTags.length > 0 ? { tags: cleanTags } : {}),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateChatRecord(
  uid: string | null,
  chatId: string,
  updates: { title?: string; messages?: ChatMessage[]; pinned?: boolean; tags?: TagItem[] }
): Promise<void> {
  if (!uid || !db) {
    const chats = loadLocalChats();
    const updated = chats
      .map((c) =>
        c.id === chatId
          ? {
              ...c,
              ...(updates.title !== undefined ? { title: updates.title.slice(0, 200) } : {}),
              ...(updates.messages !== undefined ? { messages: updates.messages } : {}),
              ...(updates.pinned !== undefined ? { pinned: Boolean(updates.pinned) } : {}),
              ...(updates.tags !== undefined ? { tags: sanitizeTags(updates.tags, 10) } : {}),
              updatedAt: Date.now(),
            }
          : c
      );
    saveLocalChats(updated);
    return;
  }

  const safeId = sanitizeFirestoreId(chatId, 'chat');
  const mirror = loadUserChatsMirror(uid);
  const updatedMirror = mirror.map((c) =>
    c.id === safeId
      ? {
          ...c,
          ...(updates.title !== undefined ? { title: updates.title.slice(0, 200) } : {}),
          ...(updates.messages !== undefined ? { messages: updates.messages } : {}),
          ...(updates.pinned !== undefined ? { pinned: Boolean(updates.pinned) } : {}),
          ...(updates.tags !== undefined ? { tags: sanitizeTags(updates.tags, 10) } : {}),
          updatedAt: Date.now(),
        }
      : c
  );
  saveUserChatsMirror(uid, updatedMirror);

  const path = `users/${uid}/chats/${safeId}`;
  const payload: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  if (updates.title !== undefined) {
    payload.title = (updates.title.trim() || 'Untitled Chat').slice(0, 200);
  }
  if (updates.messages !== undefined) {
    payload.messages = sanitizeMessagesForFirestore(updates.messages);
  }
  if (updates.pinned !== undefined) {
    payload.pinned = Boolean(updates.pinned);
  }
  if (updates.tags !== undefined) {
    payload.tags = sanitizeTags(updates.tags, 10);
  }

  try {
    await updateDoc(doc(db, path), payload);
  } catch (err) {
    const code = (err as { code?: string })?.code || '';
    const msg = err instanceof Error ? err.message : '';
    if (code === 'not-found' || msg.includes('No document to update')) {
      const mirrorDoc = updatedMirror.find((c) => c.id === safeId);
      const fallbackTags = sanitizeTags(updates.tags ?? mirrorDoc?.tags, 10);
      try {
        await setDoc(doc(db, path), {
          id: safeId,
          userId: uid,
          title: (updates.title?.trim() || mirrorDoc?.title?.trim() || 'New Chat').slice(0, 200),
          messages: sanitizeMessagesForFirestore(updates.messages ?? mirrorDoc?.messages ?? []),
          ...(typeof (updates.pinned ?? mirrorDoc?.pinned) === 'boolean'
            ? { pinned: Boolean(updates.pinned ?? mirrorDoc?.pinned) }
            : {}),
          ...(fallbackTags.length > 0 ? { tags: fallbackTags } : {}),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        return;
      } catch (createErr) {
        handleFirestoreError(createErr, OperationType.WRITE, path);
      }
    }
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteChatRecord(
  uid: string | null,
  chatId: string
): Promise<void> {
  if (!uid || !db) {
    const remaining = loadLocalChats().filter((c) => c.id !== chatId);
    saveLocalChats(remaining);
    return;
  }

  saveUserChatsMirror(
    uid,
    loadUserChatsMirror(uid).filter((c) => c.id !== chatId)
  );

  const path = `users/${uid}/chats/${chatId}`;
  try {
    await deleteDoc(doc(db, path));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

/**
 * Merges any guest localStorage chats into the signed-in user's Firestore workspace once
 * so chats started prior to login or during offline fallback are preserved across restarts.
 */
export async function migrateGuestChatsToUser(uid: string): Promise<number> {
  if (!uid || !db) return 0;
  const localChats = loadLocalChats().filter((c) => Array.isArray(c.messages) && c.messages.length > 0);
  if (localChats.length === 0) return 0;

  try {
    const q = query(collection(db, `users/${uid}/chats`), where('userId', '==', uid), limit(100));
    const snap = await getDocs(q);
    const existingIds = new Set(snap.docs.map((d) => d.id));
    const toUpload = localChats.filter((c) => !existingIds.has(sanitizeFirestoreId(c.id, 'chat')));
    if (toUpload.length === 0) {
      saveLocalChats([]);
      return 0;
    }

    let uploaded = 0;
    for (const chat of toUpload.slice(0, 25)) {
      await createChatRecord(uid, chat);
      uploaded += 1;
    }
    saveLocalChats([]);
    return uploaded;
  } catch {
    return 0;
  }
}

export async function addMemoryRecord(
  uid: string | null,
  item: { content: string; category: MemoryCategory; source: 'auto' | 'manual' }
): Promise<MemoryItem> {
  const id = createId('mem');
  const now = Date.now();
  const cleanContent = item.content.trim().slice(0, 500);

  const record: MemoryItem = {
    id,
    userId: uid || LOCAL_USER_ID,
    content: cleanContent,
    category: item.category,
    source: item.source,
    createdAt: now,
    updatedAt: now,
  };

  if (!uid || !db) {
    const existing = loadLocalMemories();
    saveLocalMemories([record, ...existing]);
    return record;
  }

  const path = `users/${uid}/memories/${id}`;
  try {
    await setDoc(doc(db, path), {
      id,
      userId: uid,
      content: cleanContent,
      category: item.category,
      source: item.source,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return record;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateMemoryRecord(
  uid: string | null,
  memoryId: string,
  updates: { content: string; category?: MemoryCategory }
): Promise<void> {
  const cleanContent = updates.content.trim().slice(0, 500);
  if (!uid || !db) {
    const updated = loadLocalMemories().map((m) =>
      m.id === memoryId
        ? {
            ...m,
            content: cleanContent,
            ...(updates.category ? { category: updates.category } : {}),
            updatedAt: Date.now(),
          }
        : m
    );
    saveLocalMemories(updated);
    return;
  }

  const path = `users/${uid}/memories/${memoryId}`;
  const payload: Record<string, unknown> = {
    content: cleanContent,
    updatedAt: serverTimestamp(),
  };
  if (updates.category) {
    payload.category = updates.category;
  }

  try {
    await updateDoc(doc(db, path), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteMemoryRecord(
  uid: string | null,
  memoryId: string
): Promise<void> {
  if (!uid || !db) {
    const remaining = loadLocalMemories().filter((m) => m.id !== memoryId);
    saveLocalMemories(remaining);
    return;
  }

  const path = `users/${uid}/memories/${memoryId}`;
  try {
    await deleteDoc(doc(db, path));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// ---------- Prompt Templates Storage ----------
const STARTER_TEMPLATES: Omit<PromptTemplate, 'createdAt' | 'updatedAt'>[] = [
  {
    id: 'tpl_code_review',
    userId: LOCAL_USER_ID,
    title: 'Senior Code Review',
    category: 'coding',
    content:
      'Review the following code for correctness, edge cases, security vulnerabilities, and performance improvements. Provide concise fixes:',
  },
  {
    id: 'tpl_deep_brief',
    userId: LOCAL_USER_ID,
    title: 'Research Briefing',
    category: 'research',
    content:
      'Provide a structured executive briefing on this topic with key facts, trade-offs, and verified sources:',
  },
  {
    id: 'tpl_concise_rewrite',
    userId: LOCAL_USER_ID,
    title: 'Tighten & Clarify',
    category: 'writing',
    content:
      'Rewrite the following draft to be sharper, clearer, and more direct while preserving all technical details:',
  },
];

export function loadLocalTemplates(): PromptTemplate[] {
  try {
    const raw = localStorage.getItem(LOCAL_TEMPLATES_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed)
        ? parsed.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))
        : [];
    }
    const alreadySeeded = localStorage.getItem(LOCAL_TEMPLATES_SEEDED_KEY);
    if (!alreadySeeded) {
      const now = Date.now();
      const seeded: PromptTemplate[] = STARTER_TEMPLATES.map((t, i) => ({
        ...t,
        createdAt: now - i * 1000,
        updatedAt: now - i * 1000,
      }));
      localStorage.setItem(LOCAL_TEMPLATES_SEEDED_KEY, '1');
      localStorage.setItem(LOCAL_TEMPLATES_KEY, JSON.stringify(seeded));
      return seeded;
    }
    return [];
  } catch {
    return [];
  }
}

export function saveLocalTemplates(templates: PromptTemplate[]): void {
  try {
    localStorage.setItem(LOCAL_TEMPLATES_KEY, JSON.stringify(templates.slice(0, 100)));
  } catch {
    // Ignore quota errors
  }
}

export function subscribeTemplates(
  uid: string | null,
  onData: (templates: PromptTemplate[]) => void
): () => void {
  if (!uid || !db) {
    onData(loadLocalTemplates());
    return () => {};
  }

  const path = `users/${uid}/templates`;
  const q = query(collection(db, path), where('userId', '==', uid), limit(100));

  return onSnapshot(
    q,
    (snapshot) => {
      const items: PromptTemplate[] = snapshot.docs
        .map((d) => {
          const data = d.data();
          return {
            id: data.id || d.id,
            userId: data.userId || uid,
            title: data.title || 'Untitled Template',
            content: data.content || '',
            category: (data.category || 'general') as TemplateCategory,
            tags: sanitizeTags(data.tags, 10),
            createdAt: toMillis(data.createdAt),
            updatedAt: toMillis(data.updatedAt),
          };
        })
        .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
      onData(items);
    },
    (err) => {
      handleFirestoreError(err, OperationType.LIST, path);
    }
  );
}

export async function addTemplateRecord(
  uid: string | null,
  item: { title: string; content: string; category: TemplateCategory; tags?: TagItem[] }
): Promise<PromptTemplate> {
  const id = createId('tpl');
  const now = Date.now();
  const cleanTitle = item.title.trim().slice(0, 120);
  const cleanContent = item.content.trim().slice(0, 4000);
  const cleanTags = sanitizeTags(item.tags, 10);

  const record: PromptTemplate = {
    id,
    userId: uid || LOCAL_USER_ID,
    title: cleanTitle,
    content: cleanContent,
    category: item.category,
    ...(cleanTags.length > 0 ? { tags: cleanTags } : {}),
    createdAt: now,
    updatedAt: now,
  };

  if (!uid || !db) {
    const existing = loadLocalTemplates();
    saveLocalTemplates([record, ...existing]);
    return record;
  }

  const path = `users/${uid}/templates/${id}`;
  try {
    await setDoc(doc(db, path), {
      id,
      userId: uid,
      title: cleanTitle,
      content: cleanContent,
      category: item.category,
      ...(cleanTags.length > 0 ? { tags: cleanTags } : {}),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return record;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateTemplateRecord(
  uid: string | null,
  templateId: string,
  updates: { title: string; content: string; category: TemplateCategory; tags?: TagItem[] }
): Promise<void> {
  const cleanTitle = updates.title.trim().slice(0, 120);
  const cleanContent = updates.content.trim().slice(0, 4000);
  const cleanTags = updates.tags !== undefined ? sanitizeTags(updates.tags, 10) : undefined;

  if (!uid || !db) {
    const updated = loadLocalTemplates().map((t) =>
      t.id === templateId
        ? {
            ...t,
            title: cleanTitle,
            content: cleanContent,
            category: updates.category,
            ...(cleanTags !== undefined ? { tags: cleanTags } : {}),
            updatedAt: Date.now(),
          }
        : t
    );
    saveLocalTemplates(updated);
    return;
  }

  const path = `users/${uid}/templates/${templateId}`;
  try {
    await updateDoc(doc(db, path), {
      title: cleanTitle,
      content: cleanContent,
      category: updates.category,
      ...(cleanTags !== undefined ? { tags: cleanTags } : {}),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteTemplateRecord(
  uid: string | null,
  templateId: string
): Promise<void> {
  if (!uid || !db) {
    const remaining = loadLocalTemplates().filter((t) => t.id !== templateId);
    saveLocalTemplates(remaining);
    return;
  }

  const path = `users/${uid}/templates/${templateId}`;
  try {
    await deleteDoc(doc(db, path));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// ---------- Global Custom Instructions Storage ----------
export function loadLocalCustomInstructions(): CustomInstructionsSettings {
  try {
    const raw = localStorage.getItem(LOCAL_CUSTOM_INSTRUCTIONS_KEY);
    if (!raw) return { content: '', enabled: true, updatedAt: 0 };
    const parsed = JSON.parse(raw);
    return {
      content: typeof parsed?.content === 'string' ? parsed.content.slice(0, 4000) : '',
      enabled: typeof parsed?.enabled === 'boolean' ? parsed.enabled : true,
      updatedAt: typeof parsed?.updatedAt === 'number' ? parsed.updatedAt : Date.now(),
    };
  } catch {
    return { content: '', enabled: true, updatedAt: 0 };
  }
}

export function saveLocalCustomInstructions(
  settings: Pick<CustomInstructionsSettings, 'content' | 'enabled'>
): CustomInstructionsSettings {
  const clean: CustomInstructionsSettings = {
    content: (settings.content || '').trim().slice(0, 4000),
    enabled: Boolean(settings.enabled),
    updatedAt: Date.now(),
  };
  try {
    localStorage.setItem(LOCAL_CUSTOM_INSTRUCTIONS_KEY, JSON.stringify(clean));
  } catch {
    // Ignore quota errors
  }
  return clean;
}

export function subscribeCustomInstructions(
  uid: string | null,
  onData: (settings: CustomInstructionsSettings) => void
): () => void {
  const local = loadLocalCustomInstructions();
  if (!uid || !db) {
    onData(local);
    return () => {};
  }

  const path = `users/${uid}/settings/custom_instructions`;
  return onSnapshot(
    doc(db, path),
    (snap) => {
      if (!snap.exists()) {
        onData(local);
        return;
      }
      const data = snap.data();
      const remote = {
        content: typeof data?.content === 'string' ? data.content : local.content,
        enabled: typeof data?.enabled === 'boolean' ? data.enabled : local.enabled,
        updatedAt: toMillis(data?.updatedAt) || local.updatedAt,
      };
      onData(remote);
    },
    (err) => {
      handleFirestoreError(err, OperationType.GET, path);
    }
  );
}

export async function saveCustomInstructionsRecord(
  uid: string | null,
  settings: { content: string; enabled: boolean }
): Promise<CustomInstructionsSettings> {
  const cleanContent = (settings.content || '').trim().slice(0, 4000);
  const enabled = Boolean(settings.enabled);
  const localSaved = saveLocalCustomInstructions({ content: cleanContent, enabled });

  if (!uid || !db) {
    return localSaved;
  }

  const path = `users/${uid}/settings/custom_instructions`;
  const ref = doc(db, path);
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        id: 'custom_instructions',
        userId: uid,
        content: cleanContent,
        enabled,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        content: cleanContent,
        enabled,
        updatedAt: serverTimestamp(),
      });
    }
    return localSaved;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
    return localSaved;
  }
}

// ---------- Batch Import Helpers ----------
export async function importBackupData(
  uid: string | null,
  incoming: {
    chats: ChatThread[];
    memories: MemoryItem[];
    templates: PromptTemplate[];
    customInstructions?: { content: string; enabled: boolean };
  },
  existing: {
    chats: ChatThread[];
    memories: MemoryItem[];
    templates: PromptTemplate[];
  }
): Promise<{ importedChats: number; importedMemories: number; importedTemplates: number }> {
  const existingChatIds = new Set(existing.chats.map((c) => c.id));
  const newChats = incoming.chats.filter((c) => !existingChatIds.has(c.id));

  const seenMemContent = new Set(
    existing.memories.map((m) => m.content.toLowerCase().replace(/\s+/g, ' ').trim())
  );
  const newMemories = incoming.memories.filter((m) => {
    const key = m.content.toLowerCase().replace(/\s+/g, ' ').trim();
    if (!key || seenMemContent.has(key)) return false;
    seenMemContent.add(key);
    return true;
  });

  const existingTplIds = new Set(existing.templates.map((t) => t.id));
  const newTemplates = incoming.templates.filter((t) => !existingTplIds.has(t.id));

  for (const chat of newChats) {
    const cleanChat: ChatThread = {
      ...chat,
      id: createId('chat'),
      userId: uid || LOCAL_USER_ID,
    };
    await createChatRecord(uid, cleanChat);
  }

  for (const mem of newMemories) {
    await addMemoryRecord(uid, {
      content: mem.content,
      category: mem.category,
      source: mem.source,
    });
  }

  for (const tpl of newTemplates) {
    await addTemplateRecord(uid, {
      title: tpl.title,
      content: tpl.content,
      category: tpl.category,
      ...(tpl.tags?.length ? { tags: tpl.tags } : {}),
    });
  }

  if (incoming.customInstructions && incoming.customInstructions.content) {
    await saveCustomInstructionsRecord(uid, incoming.customInstructions);
  }

  return {
    importedChats: newChats.length,
    importedMemories: newMemories.length,
    importedTemplates: newTemplates.length,
  };
}
