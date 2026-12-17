import {
  collection,
  collectionGroup,
  deleteDoc,
  deleteField,
  doc,
  documentId,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  QueryConstraint,
  QueryDocumentSnapshot,
  serverTimestamp,
  setDoc,
  startAfter,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type DocumentData,
  type WriteBatch,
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

export const CHATS_PAGE_SIZE = 20;
export const MESSAGES_PAGE_SIZE = 40;
export const MEMORIES_PAGE_SIZE = 25;
export const TEMPLATES_PAGE_SIZE = 25;
export const BOOKMARKS_PAGE_SIZE = 25;
const MAX_BATCH_OPS = 420;

const LOCAL_CHATS_KEY = 'splendid_ai_chats_v1';
const LOCAL_MEMORIES_KEY = 'splendid_ai_memories_v1';
const LOCAL_TEMPLATES_KEY = 'splendid_ai_templates_v1';
const LOCAL_TEMPLATES_SEEDED_KEY = 'splendid_ai_templates_seeded_v1';
const LOCAL_CUSTOM_INSTRUCTIONS_KEY = 'splendid_ai_custom_instructions_v1';
export const LOCAL_USER_ID = 'local-workspace';

export type PageCursor = QueryDocumentSnapshot<DocumentData> | null;

export interface PagedChatsResult {
  chats: ChatThread[];
  hasMore: boolean;
  cursor: PageCursor;
}

export interface PagedMessagesResult {
  messages: ChatMessage[];
  hasMore: boolean;
  cursor: PageCursor;
}

export interface PagedMemoriesResult {
  memories: MemoryItem[];
  hasMore: boolean;
  cursor: PageCursor;
}

export interface PagedTemplatesResult {
  templates: PromptTemplate[];
  hasMore: boolean;
  cursor: PageCursor;
}

export interface RemoteBookmarkItem {
  chatId: string;
  message: ChatMessage;
}

export interface PagedBookmarksResult {
  items: RemoteBookmarkItem[];
  hasMore: boolean;
  cursor: PageCursor;
}

export function createId(prefix = 'id'): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now()}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '');
}

function createIndexedBatchId(prefix: string, baseTs: number, index: number): string {
  const seq = String(index).padStart(4, '0');
  const rand = Math.random().toString(36).slice(2, 7);
  return `${prefix}_${baseTs}_${seq}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '');
}

function toMillis(val: unknown): number {
  if (typeof val === 'number') return val;
  if (val instanceof Timestamp) return val.toMillis();
  if (
    val &&
    typeof val === 'object' &&
    'toMillis' in val &&
    typeof (val as { toMillis: () => number }).toMillis === 'function'
  ) {
    return (val as { toMillis: () => number }).toMillis();
  }
  return Date.now();
}

function sanitizeFirestoreId(id: string, prefix = 'chat'): string {
  const cleaned = String(id || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
  return cleaned || createId(prefix);
}

function isMissingIndexError(err: unknown): boolean {
  const code = (err as { code?: string })?.code || '';
  const msg = err instanceof Error ? err.message.toLowerCase() : String(err).toLowerCase();
  return code === 'failed-precondition' || msg.includes('requires an index');
}

function isNotFoundError(err: unknown): boolean {
  const code = (err as { code?: string })?.code || '';
  const msg = err instanceof Error ? err.message : '';
  return code === 'not-found' || msg.includes('No document to update');
}

async function commitBatchChunks(
  ops: Array<(batch: WriteBatch) => void>,
  operationType: string,
  path: string
): Promise<void> {
  if (!db || ops.length === 0) return;
  for (let i = 0; i < ops.length; i += MAX_BATCH_OPS) {
    const chunk = ops.slice(i, i + MAX_BATCH_OPS);
    const batch = writeBatch(db);
    for (const fn of chunk) {
      fn(batch);
    }
    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, operationType, path);
    }
  }
}

export function buildLastMessagePreview(messages: ChatMessage[]): string {
  for (let i = messages.length - 1; i >= 0; i--) {
    const msg = messages[i];
    const text = (msg.content || msg.imagePrompt || '').replace(/\s+/g, ' ').trim();
    if (text) return text.slice(0, 220);
  }
  return '';
}

export function computeChatSummaryFields(messages: ChatMessage[]): {
  messageCount: number;
  bookmarkCount: number;
  lastMessagePreview: string;
} {
  return {
    messageCount: Math.max(0, messages.length),
    bookmarkCount: messages.reduce((sum, m) => sum + (m.bookmarked ? 1 : 0), 0),
    lastMessagePreview: buildLastMessagePreview(messages),
  };
}

function sanitizeSingleMessageForFirestore(
  uid: string,
  chatId: string,
  msg: ChatMessage,
  safeMessageId?: string
): Record<string, unknown> {
  const cleanId = safeMessageId || sanitizeFirestoreId(msg.id, 'msg');
  const clean: Record<string, unknown> = {
    id: cleanId,
    chatId,
    userId: uid,
    role: msg.role === 'user' ? 'user' : 'assistant',
    content: (msg.content || '').slice(0, 60000),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (msg.attachments?.length) {
    clean.attachments = msg.attachments.slice(0, 4).map((att) => ({
      id: att.id,
      name: String(att.name || '').slice(0, 200),
      mimeType: String(att.mimeType || 'application/octet-stream').slice(0, 120),
      type: att.type === 'image' ? 'image' : 'document',
      size: Number(att.size) || 0,
    }));
  }
  if (msg.modelId) clean.modelId = String(msg.modelId).slice(0, 128);
  if (msg.modelLabel) clean.modelLabel = String(msg.modelLabel).slice(0, 160);
  if (msg.provider) clean.provider = String(msg.provider).slice(0, 64);
  if (msg.routeReason) clean.routeReason = String(msg.routeReason).slice(0, 300);
  if (typeof msg.fallbackUsed === 'boolean') clean.fallbackUsed = msg.fallbackUsed;
  if (msg.citations?.length) clean.citations = msg.citations.slice(0, 10);
  if (msg.searchProvider) clean.searchProvider = String(msg.searchProvider).slice(0, 64);
  if (typeof msg.tavilyUsed === 'boolean') clean.tavilyUsed = msg.tavilyUsed;
  if (typeof msg.latencyMs === 'number' && Number.isFinite(msg.latencyMs)) {
    clean.latencyMs = Math.max(0, Math.min(600000, msg.latencyMs));
  }
  if (msg.councilDrafts?.length) {
    clean.councilDrafts = msg.councilDrafts.slice(0, 6).map((d) => ({
      modelId: String(d.modelId || '').slice(0, 128),
      modelLabel: String(d.modelLabel || '').slice(0, 160),
      provider: String(d.provider || '').slice(0, 64),
      text: (d.text || '').slice(0, 20000),
      latencyMs: Number(d.latencyMs) || 0,
      status: d.status,
      ...(d.error ? { error: String(d.error).slice(0, 1000) } : {}),
    }));
  }
  if (msg.compareResults?.length) {
    clean.compareResults = msg.compareResults.slice(0, 4).map((r) => ({
      modelId: String(r.modelId || '').slice(0, 128),
      modelLabel: String(r.modelLabel || '').slice(0, 160),
      provider: String(r.provider || '').slice(0, 64),
      text: (r.text || '').slice(0, 20000),
      latencyMs: Number(r.latencyMs) || 0,
      ...(r.error ? { error: String(r.error).slice(0, 1000) } : {}),
    }));
  }
  if (msg.imageUrl && msg.imageUrl.length <= 750000) {
    clean.imageUrl = msg.imageUrl;
  }
  if (msg.imagePrompt) clean.imagePrompt = String(msg.imagePrompt).slice(0, 2000);
  if (msg.financialToolResult && typeof msg.financialToolResult === 'object') {
    clean.financialToolResult = {
      action: msg.financialToolResult.action,
      data: msg.financialToolResult.data || {},
      ...(msg.financialToolResult.format ? { format: msg.financialToolResult.format } : {}),
      ...(msg.financialToolResult.query ? { query: msg.financialToolResult.query } : {}),
      ...(msg.financialToolResult.rawText
        ? { rawText: String(msg.financialToolResult.rawText).slice(0, 20000) }
        : {}),
    };
  }
  if (msg.followUps?.length) {
    clean.followUps = msg.followUps
      .filter((f) => typeof f === 'string' && f.trim().length > 0)
      .slice(0, 3)
      .map((f) => f.trim().slice(0, 160));
  }
  if (msg.error) clean.error = String(msg.error).slice(0, 2000);
  if (typeof msg.bookmarked === 'boolean') clean.bookmarked = msg.bookmarked;
  if (msg.tags?.length) clean.tags = sanitizeTags(msg.tags, 10);

  return clean;
}

function mapDocToMessage(
  docSnap: QueryDocumentSnapshot<DocumentData>,
  fallbackUid: string
): ChatMessage {
  const data = docSnap.data();
  const chatIdFromPath = docSnap.ref.parent.parent?.id;
  return {
    id: data.id || docSnap.id,
    chatId: data.chatId || chatIdFromPath,
    userId: data.userId || fallbackUid,
    role: data.role === 'user' ? 'user' : 'assistant',
    content: data.content || '',
    attachments: Array.isArray(data.attachments) ? data.attachments : undefined,
    modelId: data.modelId,
    modelLabel: data.modelLabel,
    provider: data.provider,
    routeReason: data.routeReason,
    fallbackUsed: typeof data.fallbackUsed === 'boolean' ? data.fallbackUsed : undefined,
    citations: Array.isArray(data.citations) ? data.citations : undefined,
    searchProvider: data.searchProvider,
    tavilyUsed: typeof data.tavilyUsed === 'boolean' ? data.tavilyUsed : undefined,
    latencyMs: typeof data.latencyMs === 'number' ? data.latencyMs : undefined,
    councilDrafts: Array.isArray(data.councilDrafts) ? data.councilDrafts : undefined,
    compareResults: Array.isArray(data.compareResults) ? data.compareResults : undefined,
    imageUrl: data.imageUrl,
    imagePrompt: data.imagePrompt,
    financialToolResult:
      data.financialToolResult && typeof data.financialToolResult === 'object'
        ? data.financialToolResult
        : undefined,
    followUps: Array.isArray(data.followUps) ? data.followUps : undefined,
    error: data.error,
    bookmarked: Boolean(data.bookmarked),
    tags: Array.isArray(data.tags) ? sanitizeTags(data.tags, 10) : undefined,
    createdAt: toMillis(data.createdAt),
    updatedAt: toMillis(data.updatedAt),
  };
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
    // Keep only compact cached messages for the most recent 12 chats so localStorage never overflows
    const compact = sortChatsList(chats)
      .slice(0, 60)
      .map((c, idx) => ({
        ...c,
        messages: idx < 12 ? (c.messages || []).slice(-60) : [],
      }));
    localStorage.setItem(userChatsMirrorKey(uid), JSON.stringify(compact));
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

// ---------- Paginated Chats & Messages Subscriptions ----------
function mapDocToChatHeader(
  d: QueryDocumentSnapshot<DocumentData>,
  uid: string,
  cachedMessagesById: Map<string, ChatMessage[]>
): ChatThread {
  const data = d.data();
  const chatId = data.id || d.id;
  const legacyMessages = Array.isArray(data.messages) ? (data.messages as ChatMessage[]) : [];
  const cachedMessages = cachedMessagesById.get(chatId) || [];
  const messages = legacyMessages.length > 0 ? legacyMessages : cachedMessages;

  return {
    id: chatId,
    userId: data.userId || uid,
    title: data.title || 'Untitled Chat',
    messages,
    messageCount:
      typeof data.messageCount === 'number'
        ? data.messageCount
        : legacyMessages.length > 0
        ? legacyMessages.length
        : cachedMessages.length,
    bookmarkCount:
      typeof data.bookmarkCount === 'number'
        ? data.bookmarkCount
        : messages.reduce((sum, m) => sum + (m.bookmarked ? 1 : 0), 0),
    lastMessagePreview:
      typeof data.lastMessagePreview === 'string'
        ? data.lastMessagePreview
        : buildLastMessagePreview(messages),
    messagesLoaded: legacyMessages.length > 0 || cachedMessages.length > 0,
    pinned: Boolean(data.pinned),
    tags: sanitizeTags(data.tags, 10),
    createdAt: toMillis(data.createdAt),
    updatedAt: toMillis(data.updatedAt),
  };
}

export function subscribeChatsPage(
  uid: string | null,
  onPage: (result: PagedChatsResult) => void,
  onSyncError?: (err: unknown) => void,
  pageSize = CHATS_PAGE_SIZE
): () => void {
  if (!uid || !db) {
    onPage({ chats: loadLocalChats(), hasMore: false, cursor: null });
    return () => {};
  }

  const mirror = loadUserChatsMirror(uid);
  if (mirror.length > 0) {
    onPage({ chats: mirror, hasMore: false, cursor: null });
  }

  const path = `users/${uid}/chats`;
  let activeUnsub: (() => void) | null = null;
  let cancelled = false;

  const startSubscription = (useOrderedQuery: boolean) => {
    const constraints: QueryConstraint[] = [where('userId', '==', uid)];
    if (useOrderedQuery) {
      constraints.push(
        orderBy('pinned', 'desc'),
        orderBy('updatedAt', 'desc'),
        orderBy(documentId(), 'desc')
      );
    }
    constraints.push(limit(pageSize));
    const q = query(collection(db!, path), ...constraints);

    activeUnsub = onSnapshot(
      q,
      (snapshot) => {
        if (cancelled) return;
        const latestMirror = loadUserChatsMirror(uid);
        const cachedMessagesById = new Map(
          latestMirror.map((c) => [c.id, Array.isArray(c.messages) ? c.messages : []])
        );

        const chats = sortChatsList(
          snapshot.docs.map((d) => mapDocToChatHeader(d, uid, cachedMessagesById))
        );

        if (snapshot.metadata.fromCache && chats.length === 0 && latestMirror.length > 0) {
          return;
        }
        saveUserChatsMirror(uid, chats);
        const lastDoc = snapshot.docs.length > 0 ? snapshot.docs[snapshot.docs.length - 1] : null;
        onPage({
          chats,
          hasMore: useOrderedQuery && snapshot.docs.length === pageSize,
          cursor: lastDoc,
        });
      },
      (err) => {
        if (cancelled) return;
        if (useOrderedQuery && isMissingIndexError(err)) {
          activeUnsub?.();
          startSubscription(false);
          return;
        }
        onSyncError?.(err);
        handleFirestoreError(err, OperationType.LIST, path);
      }
    );
  };

  startSubscription(true);
  return () => {
    cancelled = true;
    activeUnsub?.();
  };
}

export async function loadMoreChats(
  uid: string,
  cursor: PageCursor,
  pageSize = CHATS_PAGE_SIZE
): Promise<PagedChatsResult> {
  if (!uid || !db || !cursor) {
    return { chats: [], hasMore: false, cursor: null };
  }

  const path = `users/${uid}/chats`;
  try {
    const q = query(
      collection(db, path),
      where('userId', '==', uid),
      orderBy('pinned', 'desc'),
      orderBy('updatedAt', 'desc'),
      orderBy(documentId(), 'desc'),
      startAfter(cursor),
      limit(pageSize)
    );
    const snap = await getDocs(q);
    const mirror = loadUserChatsMirror(uid);
    const cachedById = new Map(mirror.map((c) => [c.id, c.messages || []]));
    const chats = sortChatsList(snap.docs.map((d) => mapDocToChatHeader(d, uid, cachedById)));
    const nextCursor = snap.docs.length > 0 ? snap.docs[snap.docs.length - 1] : null;
    return {
      chats,
      hasMore: snap.docs.length === pageSize,
      cursor: nextCursor,
    };
  } catch (err) {
    if (isMissingIndexError(err)) {
      return { chats: [], hasMore: false, cursor: null };
    }
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export function subscribeChatMessages(
  uid: string | null,
  chatId: string | null,
  onPage: (result: PagedMessagesResult) => void,
  onSyncError?: (err: unknown) => void,
  pageSize = MESSAGES_PAGE_SIZE
): () => void {
  if (!uid || !db || !chatId) {
    return () => {};
  }

  const safeChatId = sanitizeFirestoreId(chatId, 'chat');
  const path = `users/${uid}/chats/${safeChatId}/messages`;
  let activeUnsub: (() => void) | null = null;
  let cancelled = false;

  const startSubscription = (useOrderedQuery: boolean) => {
    const constraints: QueryConstraint[] = [where('userId', '==', uid)];
    if (useOrderedQuery) {
      constraints.push(orderBy('createdAt', 'desc'), orderBy(documentId(), 'desc'));
    }
    constraints.push(limit(pageSize));
    const q = query(collection(db!, path), ...constraints);

    activeUnsub = onSnapshot(
      q,
      (snapshot) => {
        if (cancelled) return;
        const mapped = snapshot.docs.map((d) => mapDocToMessage(d, uid));
        const chronological = useOrderedQuery
          ? mapped.reverse()
          : [...mapped].sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
        const oldestCursor =
          snapshot.docs.length > 0 ? snapshot.docs[snapshot.docs.length - 1] : null;

        onPage({
          messages: chronological,
          hasMore: useOrderedQuery && snapshot.docs.length === pageSize,
          cursor: oldestCursor,
        });
      },
      (err) => {
        if (cancelled) return;
        if (useOrderedQuery && isMissingIndexError(err)) {
          activeUnsub?.();
          startSubscription(false);
          return;
        }
        onSyncError?.(err);
        handleFirestoreError(err, OperationType.LIST, path);
      }
    );
  };

  startSubscription(true);
  return () => {
    cancelled = true;
    activeUnsub?.();
  };
}

export async function loadOlderChatMessages(
  uid: string,
  chatId: string,
  cursor: PageCursor,
  pageSize = MESSAGES_PAGE_SIZE
): Promise<PagedMessagesResult> {
  if (!uid || !db || !chatId || !cursor) {
    return { messages: [], hasMore: false, cursor: null };
  }

  const safeChatId = sanitizeFirestoreId(chatId, 'chat');
  const path = `users/${uid}/chats/${safeChatId}/messages`;
  try {
    const q = query(
      collection(db, path),
      where('userId', '==', uid),
      orderBy('createdAt', 'desc'),
      orderBy(documentId(), 'desc'),
      startAfter(cursor),
      limit(pageSize)
    );
    const snap = await getDocs(q);
    const chronological = snap.docs.map((d) => mapDocToMessage(d, uid)).reverse();
    const oldestCursor = snap.docs.length > 0 ? snap.docs[snap.docs.length - 1] : null;
    return {
      messages: chronological,
      hasMore: snap.docs.length === pageSize,
      cursor: oldestCursor,
    };
  } catch (err) {
    if (isMissingIndexError(err)) {
      return { messages: [], hasMore: false, cursor: null };
    }
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

// ---------- Batched Chat & Message Writes ----------
export async function createChatWithMessages(
  uid: string | null,
  chat: ChatThread
): Promise<void> {
  if (!uid || !db) {
    const existing = loadLocalChats().filter((c) => c.id !== chat.id);
    saveLocalChats([chat, ...existing]);
    return;
  }

  const safeId = sanitizeFirestoreId(chat.id, 'chat');
  const summary = computeChatSummaryFields(chat.messages);
  const existingMirror = loadUserChatsMirror(uid).filter((c) => c.id !== safeId);
  saveUserChatsMirror(uid, [
    { ...chat, ...summary, id: safeId, userId: uid, messagesLoaded: true },
    ...existingMirror,
  ]);

  const chatPath = `users/${uid}/chats/${safeId}`;
  const cleanTags = sanitizeTags(chat.tags, 10);
  const ops: Array<(batch: WriteBatch) => void> = [
    (batch) => {
      batch.set(doc(db!, chatPath), {
        id: safeId,
        userId: uid,
        title: (chat.title?.trim() || 'New Chat').slice(0, 200),
        messageCount: summary.messageCount,
        bookmarkCount: summary.bookmarkCount,
        lastMessagePreview: summary.lastMessagePreview,
        ...(typeof chat.pinned === 'boolean' ? { pinned: chat.pinned } : {}),
        ...(cleanTags.length > 0 ? { tags: cleanTags } : {}),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    },
  ];

  const baseTs = Date.now();
  chat.messages.slice(-150).forEach((msg, idx) => {
    const safeMsgId = sanitizeFirestoreId(msg.id || createIndexedBatchId('msg', baseTs, idx), 'msg');
    const msgPath = `users/${uid}/chats/${safeId}/messages/${safeMsgId}`;
    const payload = sanitizeSingleMessageForFirestore(uid, safeId, msg, safeMsgId);
    ops.push((batch) => {
      batch.set(doc(db!, msgPath), payload);
    });
  });

  await commitBatchChunks(ops, OperationType.CREATE, chatPath);
}

export async function appendChatMessagesBatch(
  uid: string | null,
  chatId: string,
  newMessages: ChatMessage[],
  fullMessages: ChatMessage[],
  fallbackChat?: Partial<ChatThread>
): Promise<void> {
  if (!uid || !db) {
    const chats = loadLocalChats();
    const updated = chats.map((c) =>
      c.id === chatId ? { ...c, messages: fullMessages, updatedAt: Date.now() } : c
    );
    saveLocalChats(updated);
    return;
  }

  const safeId = sanitizeFirestoreId(chatId, 'chat');
  const summary = computeChatSummaryFields(fullMessages);
  const mirror = loadUserChatsMirror(uid);
  saveUserChatsMirror(
    uid,
    mirror.map((c) =>
      c.id === safeId
        ? { ...c, messages: fullMessages, ...summary, messagesLoaded: true, updatedAt: Date.now() }
        : c
    )
  );

  const chatPath = `users/${uid}/chats/${safeId}`;
  const ops: Array<(batch: WriteBatch) => void> = [];

  for (const msg of newMessages) {
    const safeMsgId = sanitizeFirestoreId(msg.id, 'msg');
    const msgPath = `users/${uid}/chats/${safeId}/messages/${safeMsgId}`;
    const payload = sanitizeSingleMessageForFirestore(uid, safeId, msg, safeMsgId);
    ops.push((batch) => {
      batch.set(doc(db!, msgPath), payload);
    });
  }

  ops.push((batch) => {
    batch.update(doc(db!, chatPath), {
      messageCount: summary.messageCount,
      bookmarkCount: summary.bookmarkCount,
      lastMessagePreview: summary.lastMessagePreview,
      messages: deleteField(),
      updatedAt: serverTimestamp(),
    });
  });

  try {
    await commitBatchChunks(ops, OperationType.UPDATE, chatPath);
  } catch (err) {
    if (isNotFoundError(err)) {
      await createChatWithMessages(uid, {
        id: safeId,
        userId: uid,
        title: fallbackChat?.title || 'New Chat',
        messages: fullMessages,
        pinned: fallbackChat?.pinned,
        tags: fallbackChat?.tags,
        createdAt: fallbackChat?.createdAt || Date.now(),
        updatedAt: Date.now(),
      });
      return;
    }
    throw err;
  }
}

export async function replaceMessagesTailBatch(
  uid: string | null,
  chatId: string,
  deletedMessageIds: string[],
  writtenMessages: ChatMessage[],
  fullMessages: ChatMessage[]
): Promise<void> {
  if (!uid || !db) {
    const chats = loadLocalChats();
    const updated = chats.map((c) =>
      c.id === chatId ? { ...c, messages: fullMessages, updatedAt: Date.now() } : c
    );
    saveLocalChats(updated);
    return;
  }

  const safeId = sanitizeFirestoreId(chatId, 'chat');
  const summary = computeChatSummaryFields(fullMessages);
  const mirror = loadUserChatsMirror(uid);
  saveUserChatsMirror(
    uid,
    mirror.map((c) =>
      c.id === safeId
        ? { ...c, messages: fullMessages, ...summary, messagesLoaded: true, updatedAt: Date.now() }
        : c
    )
  );

  const chatPath = `users/${uid}/chats/${safeId}`;
  const ops: Array<(batch: WriteBatch) => void> = [];

  for (const delId of deletedMessageIds) {
    const safeDelId = sanitizeFirestoreId(delId, 'msg');
    ops.push((batch) => {
      batch.delete(doc(db!, `users/${uid}/chats/${safeId}/messages/${safeDelId}`));
    });
  }

  for (const msg of writtenMessages) {
    const safeMsgId = sanitizeFirestoreId(msg.id, 'msg');
    const payload = sanitizeSingleMessageForFirestore(uid, safeId, msg, safeMsgId);
    ops.push((batch) => {
      batch.set(doc(db!, `users/${uid}/chats/${safeId}/messages/${safeMsgId}`), payload);
    });
  }

  ops.push((batch) => {
    batch.update(doc(db!, chatPath), {
      messageCount: summary.messageCount,
      bookmarkCount: summary.bookmarkCount,
      lastMessagePreview: summary.lastMessagePreview,
      messages: deleteField(),
      updatedAt: serverTimestamp(),
    });
  });

  await commitBatchChunks(ops, OperationType.UPDATE, chatPath);
}

export async function updateChatMetadata(
  uid: string | null,
  chatId: string,
  updates: { title?: string; pinned?: boolean; tags?: TagItem[] }
): Promise<void> {
  if (!uid || !db) {
    const chats = loadLocalChats();
    const updated = chats.map((c) =>
      c.id === chatId
        ? {
            ...c,
            ...(updates.title !== undefined ? { title: updates.title.slice(0, 200) } : {}),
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
  saveUserChatsMirror(
    uid,
    mirror.map((c) =>
      c.id === safeId
        ? {
            ...c,
            ...(updates.title !== undefined ? { title: updates.title.slice(0, 200) } : {}),
            ...(updates.pinned !== undefined ? { pinned: Boolean(updates.pinned) } : {}),
            ...(updates.tags !== undefined ? { tags: sanitizeTags(updates.tags, 10) } : {}),
            updatedAt: Date.now(),
          }
        : c
    )
  );

  const path = `users/${uid}/chats/${safeId}`;
  const payload: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  if (updates.title !== undefined) {
    payload.title = (updates.title.trim() || 'Untitled Chat').slice(0, 200);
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
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function updateMessageBookmarkBatch(
  uid: string | null,
  chatId: string,
  messageId: string,
  bookmarked: boolean,
  nextBookmarkCount: number,
  updatedMessagesForLocal: ChatMessage[]
): Promise<void> {
  if (!uid || !db) {
    const updated = loadLocalChats().map((c) =>
      c.id === chatId
        ? { ...c, messages: updatedMessagesForLocal, bookmarkCount: nextBookmarkCount, updatedAt: Date.now() }
        : c
    );
    saveLocalChats(updated);
    return;
  }

  const safeChatId = sanitizeFirestoreId(chatId, 'chat');
  const safeMsgId = sanitizeFirestoreId(messageId, 'msg');
  const mirror = loadUserChatsMirror(uid);
  saveUserChatsMirror(
    uid,
    mirror.map((c) =>
      c.id === safeChatId
        ? {
            ...c,
            messages: updatedMessagesForLocal,
            bookmarkCount: Math.max(0, nextBookmarkCount),
            updatedAt: Date.now(),
          }
        : c
    )
  );

  const msgPath = `users/${uid}/chats/${safeChatId}/messages/${safeMsgId}`;
  const chatPath = `users/${uid}/chats/${safeChatId}`;

  try {
    const batch = writeBatch(db);
    batch.update(doc(db, msgPath), {
      bookmarked: Boolean(bookmarked),
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, chatPath), {
      bookmarkCount: Math.max(0, nextBookmarkCount),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (err) {
    if (isNotFoundError(err)) {
      // Legacy chat whose messages weren't migrated to subcollection yet: migrate now cleanly
      await appendChatMessagesBatch(uid, safeChatId, updatedMessagesForLocal, updatedMessagesForLocal);
      return;
    }
    handleFirestoreError(err, OperationType.UPDATE, msgPath);
  }
}

export async function updateMessageTagsRecord(
  uid: string | null,
  chatId: string,
  messageId: string,
  nextTags: TagItem[],
  updatedMessagesForLocal: ChatMessage[]
): Promise<void> {
  const cleanTags = sanitizeTags(nextTags, 10);
  if (!uid || !db) {
    const updated = loadLocalChats().map((c) =>
      c.id === chatId ? { ...c, messages: updatedMessagesForLocal, updatedAt: Date.now() } : c
    );
    saveLocalChats(updated);
    return;
  }

  const safeChatId = sanitizeFirestoreId(chatId, 'chat');
  const safeMsgId = sanitizeFirestoreId(messageId, 'msg');
  const mirror = loadUserChatsMirror(uid);
  saveUserChatsMirror(
    uid,
    mirror.map((c) =>
      c.id === safeChatId
        ? { ...c, messages: updatedMessagesForLocal, updatedAt: Date.now() }
        : c
    )
  );

  const msgPath = `users/${uid}/chats/${safeChatId}/messages/${safeMsgId}`;
  try {
    await updateDoc(doc(db, msgPath), {
      tags: cleanTags,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    if (isNotFoundError(err)) {
      await appendChatMessagesBatch(uid, safeChatId, updatedMessagesForLocal, updatedMessagesForLocal);
      return;
    }
    handleFirestoreError(err, OperationType.UPDATE, msgPath);
  }
}

export async function updateMessageFollowUpsRecord(
  uid: string | null,
  chatId: string,
  messageId: string,
  followUps: string[],
  updatedMessagesForLocal: ChatMessage[]
): Promise<void> {
  const cleanFollowUps = followUps
    .filter((f) => typeof f === 'string' && f.trim().length > 0)
    .slice(0, 3)
    .map((f) => f.trim().slice(0, 160));

  if (!uid || !db) {
    const updated = loadLocalChats().map((c) =>
      c.id === chatId ? { ...c, messages: updatedMessagesForLocal } : c
    );
    saveLocalChats(updated);
    return;
  }

  const safeChatId = sanitizeFirestoreId(chatId, 'chat');
  const safeMsgId = sanitizeFirestoreId(messageId, 'msg');
  const msgPath = `users/${uid}/chats/${safeChatId}/messages/${safeMsgId}`;
  try {
    await updateDoc(doc(db, msgPath), {
      followUps: cleanFollowUps,
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Silent failure for background follow-up refinement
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

  const safeChatId = sanitizeFirestoreId(chatId, 'chat');
  saveUserChatsMirror(
    uid,
    loadUserChatsMirror(uid).filter((c) => c.id !== safeChatId)
  );

  const chatPath = `users/${uid}/chats/${safeChatId}`;
  const messagesPath = `${chatPath}/messages`;
  try {
    const ops: Array<(batch: WriteBatch) => void> = [];
    const msgSnap = await getDocs(
      query(collection(db, messagesPath), where('userId', '==', uid), limit(500))
    );
    for (const d of msgSnap.docs) {
      ops.push((batch) => batch.delete(d.ref));
    }
    ops.push((batch) => batch.delete(doc(db!, chatPath)));
    await commitBatchChunks(ops, OperationType.DELETE, chatPath);
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, chatPath);
  }
}

// ---------- Bookmarks Collection-Group Paginated Query ----------
export async function fetchBookmarkedMessagesPage(
  uid: string,
  cursor: PageCursor = null,
  pageSize = BOOKMARKS_PAGE_SIZE
): Promise<PagedBookmarksResult> {
  if (!uid || !db) {
    return { items: [], hasMore: false, cursor: null };
  }

  const constraints: QueryConstraint[] = [
    where('userId', '==', uid),
    where('bookmarked', '==', true),
    orderBy('createdAt', 'desc'),
    orderBy(documentId(), 'desc'),
  ];
  if (cursor) {
    constraints.push(startAfter(cursor));
  }
  constraints.push(limit(pageSize));

  try {
    const snap = await getDocs(query(collectionGroup(db, 'messages'), ...constraints));
    const items: RemoteBookmarkItem[] = snap.docs
      .map((d) => {
        const message = mapDocToMessage(d, uid);
        const chatId = message.chatId || d.ref.parent.parent?.id || '';
        return { chatId, message };
      })
      .filter((entry) => Boolean(entry.chatId));

    const nextCursor = snap.docs.length > 0 ? snap.docs[snap.docs.length - 1] : null;
    return {
      items,
      hasMore: snap.docs.length === pageSize,
      cursor: nextCursor,
    };
  } catch (err) {
    if (isMissingIndexError(err)) {
      return { items: [], hasMore: false, cursor: null };
    }
    handleFirestoreError(err, OperationType.LIST, 'collectionGroup/messages');
  }
}

/**
 * Merges guest localStorage chats into the signed-in user's Firestore workspace using batched writes.
 */
export async function migrateGuestChatsToUser(uid: string): Promise<number> {
  if (!uid || !db) return 0;
  const localChats = loadLocalChats().filter(
    (c) => Array.isArray(c.messages) && c.messages.length > 0
  );
  if (localChats.length === 0) return 0;

  try {
    const q = query(
      collection(db, `users/${uid}/chats`),
      where('userId', '==', uid),
      limit(CHATS_PAGE_SIZE)
    );
    const snap = await getDocs(q);
    const existingIds = new Set(snap.docs.map((d) => d.id));
    const toUpload = localChats
      .filter((c) => !existingIds.has(sanitizeFirestoreId(c.id, 'chat')))
      .slice(0, 20);
    if (toUpload.length === 0) {
      saveLocalChats([]);
      return 0;
    }

    const ops: Array<(batch: WriteBatch) => void> = [];
    const baseTs = Date.now();

    for (const chat of toUpload) {
      const safeChatId = sanitizeFirestoreId(chat.id, 'chat');
      const summary = computeChatSummaryFields(chat.messages);
      const cleanTags = sanitizeTags(chat.tags, 10);
      ops.push((batch) => {
        batch.set(doc(db!, `users/${uid}/chats/${safeChatId}`), {
          id: safeChatId,
          userId: uid,
          title: (chat.title?.trim() || 'New Chat').slice(0, 200),
          messageCount: summary.messageCount,
          bookmarkCount: summary.bookmarkCount,
          lastMessagePreview: summary.lastMessagePreview,
          ...(typeof chat.pinned === 'boolean' ? { pinned: chat.pinned } : {}),
          ...(cleanTags.length > 0 ? { tags: cleanTags } : {}),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      });

      chat.messages.slice(-150).forEach((msg, idx) => {
        const safeMsgId = createIndexedBatchId('msg', baseTs, idx);
        const payload = sanitizeSingleMessageForFirestore(uid, safeChatId, msg, safeMsgId);
        ops.push((batch) => {
          batch.set(doc(db!, `users/${uid}/chats/${safeChatId}/messages/${safeMsgId}`), payload);
        });
      });
    }

    await commitBatchChunks(ops, OperationType.WRITE, `users/${uid}/chats`);
    saveLocalChats([]);
    return toUpload.length;
  } catch {
    return 0;
  }
}

// ---------- Memories (Paginated) ----------
export function subscribeMemoriesPage(
  uid: string | null,
  onPage: (result: PagedMemoriesResult) => void,
  pageSize = MEMORIES_PAGE_SIZE
): () => void {
  if (!uid || !db) {
    onPage({ memories: loadLocalMemories(), hasMore: false, cursor: null });
    return () => {};
  }

  const path = `users/${uid}/memories`;
  let activeUnsub: (() => void) | null = null;
  let cancelled = false;

  const startSubscription = (useOrderedQuery: boolean) => {
    const constraints: QueryConstraint[] = [where('userId', '==', uid)];
    if (useOrderedQuery) {
      constraints.push(orderBy('updatedAt', 'desc'), orderBy(documentId(), 'desc'));
    }
    constraints.push(limit(pageSize));
    const q = query(collection(db!, path), ...constraints);

    activeUnsub = onSnapshot(
      q,
      (snapshot) => {
        if (cancelled) return;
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

        const lastDoc = snapshot.docs.length > 0 ? snapshot.docs[snapshot.docs.length - 1] : null;
        onPage({
          memories: items,
          hasMore: useOrderedQuery && snapshot.docs.length === pageSize,
          cursor: lastDoc,
        });
      },
      (err) => {
        if (cancelled) return;
        if (useOrderedQuery && isMissingIndexError(err)) {
          activeUnsub?.();
          startSubscription(false);
          return;
        }
        handleFirestoreError(err, OperationType.LIST, path);
      }
    );
  };

  startSubscription(true);
  return () => {
    cancelled = true;
    activeUnsub?.();
  };
}

export async function loadMoreMemories(
  uid: string,
  cursor: PageCursor,
  pageSize = MEMORIES_PAGE_SIZE
): Promise<PagedMemoriesResult> {
  if (!uid || !db || !cursor) {
    return { memories: [], hasMore: false, cursor: null };
  }

  const path = `users/${uid}/memories`;
  try {
    const q = query(
      collection(db, path),
      where('userId', '==', uid),
      orderBy('updatedAt', 'desc'),
      orderBy(documentId(), 'desc'),
      startAfter(cursor),
      limit(pageSize)
    );
    const snap = await getDocs(q);
    const memories: MemoryItem[] = snap.docs.map((d) => {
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
    });
    const lastDoc = snap.docs.length > 0 ? snap.docs[snap.docs.length - 1] : null;
    return {
      memories,
      hasMore: snap.docs.length === pageSize,
      cursor: lastDoc,
    };
  } catch (err) {
    if (isMissingIndexError(err)) {
      return { memories: [], hasMore: false, cursor: null };
    }
    handleFirestoreError(err, OperationType.LIST, path);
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

// ---------- Prompt Templates Storage (On-Demand Paginated Reads) ----------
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

function mapDocToTemplate(
  d: QueryDocumentSnapshot<DocumentData>,
  uid: string
): PromptTemplate {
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
}

export async function loadTemplatesPage(
  uid: string | null,
  cursor: PageCursor = null,
  pageSize = TEMPLATES_PAGE_SIZE
): Promise<PagedTemplatesResult> {
  if (!uid || !db) {
    return { templates: loadLocalTemplates(), hasMore: false, cursor: null };
  }

  const path = `users/${uid}/templates`;
  try {
    const constraints: QueryConstraint[] = [
      where('userId', '==', uid),
      orderBy('updatedAt', 'desc'),
      orderBy(documentId(), 'desc'),
    ];
    if (cursor) {
      constraints.push(startAfter(cursor));
    }
    constraints.push(limit(pageSize));
    const snap = await getDocs(query(collection(db, path), ...constraints));
    const templates = snap.docs.map((d) => mapDocToTemplate(d, uid));
    const lastDoc = snap.docs.length > 0 ? snap.docs[snap.docs.length - 1] : null;
    return {
      templates,
      hasMore: snap.docs.length === pageSize,
      cursor: lastDoc,
    };
  } catch (err) {
    if (isMissingIndexError(err) && !cursor) {
      const snap = await getDocs(
        query(collection(db, path), where('userId', '==', uid), limit(pageSize))
      );
      const templates = snap.docs
        .map((d) => mapDocToTemplate(d, uid))
        .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
      return { templates, hasMore: false, cursor: null };
    }
    handleFirestoreError(err, OperationType.LIST, path);
  }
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
    await updateDoc(ref, {
      content: cleanContent,
      enabled,
      updatedAt: serverTimestamp(),
    });
    return localSaved;
  } catch (err) {
    if (isNotFoundError(err)) {
      try {
        await setDoc(ref, {
          id: 'custom_instructions',
          userId: uid,
          content: cleanContent,
          enabled,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        return localSaved;
      } catch (createErr) {
        handleFirestoreError(createErr, OperationType.CREATE, path);
      }
    }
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

  if (!uid || !db) {
    for (const chat of newChats) {
      await createChatWithMessages(null, {
        ...chat,
        id: createId('chat'),
        userId: LOCAL_USER_ID,
      });
    }
    for (const mem of newMemories) {
      await addMemoryRecord(null, {
        content: mem.content,
        category: mem.category,
        source: mem.source,
      });
    }
    for (const tpl of newTemplates) {
      await addTemplateRecord(null, {
        title: tpl.title,
        content: tpl.content,
        category: tpl.category,
        ...(tpl.tags?.length ? { tags: tpl.tags } : {}),
      });
    }
    if (incoming.customInstructions && incoming.customInstructions.content) {
      await saveCustomInstructionsRecord(null, incoming.customInstructions);
    }
    return {
      importedChats: newChats.length,
      importedMemories: newMemories.length,
      importedTemplates: newTemplates.length,
    };
  }

  const ops: Array<(batch: WriteBatch) => void> = [];
  const baseTs = Date.now();

  newChats.forEach((chat, chatIdx) => {
    const safeChatId = createIndexedBatchId('chat', baseTs, chatIdx);
    const msgs = Array.isArray(chat.messages) ? chat.messages.slice(-150) : [];
    const summary = computeChatSummaryFields(msgs);
    const cleanTags = sanitizeTags(chat.tags, 10);

    ops.push((batch) => {
      batch.set(doc(db!, `users/${uid}/chats/${safeChatId}`), {
        id: safeChatId,
        userId: uid,
        title: (chat.title?.trim() || 'New Chat').slice(0, 200),
        messageCount: summary.messageCount,
        bookmarkCount: summary.bookmarkCount,
        lastMessagePreview: summary.lastMessagePreview,
        ...(typeof chat.pinned === 'boolean' ? { pinned: chat.pinned } : {}),
        ...(cleanTags.length > 0 ? { tags: cleanTags } : {}),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });

    msgs.forEach((msg, msgIdx) => {
      const safeMsgId = createIndexedBatchId('msg', baseTs, msgIdx);
      const payload = sanitizeSingleMessageForFirestore(uid, safeChatId, msg, safeMsgId);
      ops.push((batch) => {
        batch.set(doc(db!, `users/${uid}/chats/${safeChatId}/messages/${safeMsgId}`), payload);
      });
    });
  });

  newMemories.forEach((mem, idx) => {
    const id = createIndexedBatchId('mem', baseTs, idx);
    const cleanContent = mem.content.trim().slice(0, 500);
    ops.push((batch) => {
      batch.set(doc(db!, `users/${uid}/memories/${id}`), {
        id,
        userId: uid,
        content: cleanContent,
        category: mem.category,
        source: mem.source,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });
  });

  newTemplates.forEach((tpl, idx) => {
    const id = createIndexedBatchId('tpl', baseTs, idx);
    const cleanTitle = tpl.title.trim().slice(0, 120);
    const cleanContent = tpl.content.trim().slice(0, 4000);
    const cleanTags = sanitizeTags(tpl.tags, 10);
    ops.push((batch) => {
      batch.set(doc(db!, `users/${uid}/templates/${id}`), {
        id,
        userId: uid,
        title: cleanTitle,
        content: cleanContent,
        category: tpl.category,
        ...(cleanTags.length > 0 ? { tags: cleanTags } : {}),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });
  });

  await commitBatchChunks(ops, OperationType.WRITE, `users/${uid}/import`);

  if (incoming.customInstructions && incoming.customInstructions.content) {
    await saveCustomInstructionsRecord(uid, incoming.customInstructions);
  }

  return {
    importedChats: newChats.length,
    importedMemories: newMemories.length,
    importedTemplates: newTemplates.length,
  };
}
