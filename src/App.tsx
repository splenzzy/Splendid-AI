import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  BarChart3,
  CheckCircle2,
  Code2,
  Loader2,
  Search,
  Sparkles,
} from 'lucide-react';
import { MotionConfig } from 'motion/react';
import {
  buildFollowUpSuggestions,
  deriveChatTitle,
  detectFinancialToolIntent,
  detectPromptIntent,
  MODEL_CATALOG,
} from '../api/_lib/routing.js';
import { AmbientBackground } from './components/AmbientBackground';
import { AppLogo } from './components/AppLogo';
import { ArtifactDrawer } from './components/ArtifactDrawer';
import { ChatSettingsModal, type SettingsTabId } from './components/ChatSettingsModal';
import { Composer } from './components/Composer';
import { formatFinancialToolSummary } from './components/FinancialToolCard';
import { Header } from './components/Header';
import { MessageBubble } from './components/MessageBubble';
import { OfflineIndicator } from './components/OfflineIndicator';
import { Sidebar } from './components/Sidebar';
import { ThinkingIndicator } from './components/ThinkingIndicator';
import {
  firebaseReady,
  signInWithGoogle,
  signOutFirebase,
  subscribeToAuth,
} from './firebase.js';
import {
  addMemoryRecord,
  addTemplateRecord,
  appendChatMessagesBatch,
  computeChatSummaryFields,
  createChatWithMessages,
  createId,
  deleteChatRecord,
  deleteMemoryRecord,
  deleteTemplateRecord,
  fetchBookmarkedMessagesPage,
  importBackupData,
  loadInitialCachedChats,
  loadMoreChats,
  loadMoreMemories,
  loadOlderChatMessages,
  loadTemplatesPage,
  LOCAL_USER_ID,
  migrateGuestChatsToUser,
  replaceMessagesTailBatch,
  saveCustomInstructionsRecord,
  saveLastSignedInUid,
  subscribeChatMessages,
  subscribeChatsPage,
  subscribeCustomInstructions,
  subscribeMemoriesPage,
  updateChatMetadata,
  updateMemoryRecord,
  updateMessageBookmarkBatch,
  updateMessageFollowUpsRecord,
  updateMessageTagsRecord,
  updateTemplateRecord,
  type PageCursor,
} from './services/storageService';
import type {
  Attachment,
  ChatMessage,
  ChatThread,
  CustomInstructionsSettings,
  FinancialToolAction,
  FinancialToolResultPayload,
  GlassAccentId,
  HealthStatus,
  IntelligenceMode,
  MemoryCategory,
  MemoryItem,
  PersonaPresetId,
  PromptTemplate,
  TagItem,
  TemplateCategory,
} from './types';
import type { CodeArtifact } from './utils/artifacts';
import {
  extractBookmarkedMessages,
  sanitizeTags,
  type BookmarkedMessageEntry,
} from './utils/tags';
import {
  getAccentCssVars,
  loadSavedGlassAccent,
  saveGlassAccent,
} from './utils/themeAccent';
import {
  buildBackupPayload,
  downloadJsonFile,
  parseAndValidateBackup,
} from './utils/workspaceBackup';
import { buildThinkingSteps } from './utils/streamText';
import {
  apiUrl,
  buildChatUrlPath,
  getClientUrlPrefix,
  parseChatIdFromPathname,
} from './utils/urlPrefix';

interface AuthUser {
  uid: string;
  displayName: string | null;
  email: string | null;
  photoURL: string | null;
}

const STARTER_PROMPTS = [
  {
    title: 'Code Review',
    preview: 'Write a clean TypeScript rate limiter',
    prompt: 'Write a clean TypeScript rate limiter using the token bucket algorithm with unit tests.',
    icon: Code2,
    accent: '#22d3ee',
  },
  {
    title: 'Image Gen',
    preview: 'Create cinematic Liquid Glass artwork',
    prompt: 'Create cinematic Liquid Glass artwork featuring an architectural minimalist studio at dusk with warm interior tungsten light',
    icon: Sparkles,
    accent: '#67e8f9',
  },
  {
    title: 'Deep Research',
    preview: 'Analyze multi-model LLM latency',
    prompt: 'Analyze the latest multi-model LLM latency benchmarks and major AI releases this week.',
    icon: Search,
    accent: '#a78bfa',
  },
  {
    title: 'Data Analysis',
    preview: 'Process CSV and JSON data',
    prompt: 'Explain best practices to process CSV and JSON data structures in TypeScript with statistical summaries and insights.',
    icon: BarChart3,
    accent: '#818cf8',
  },
];

function stripMarkdownForSpeech(markdown: string): string {
  return markdown
    .replace(/```[\s\S]*?```/g, ' Code block omitted. ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/!\[.*?\]\(.*?\)/g, '')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/[#>*_~-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

async function compressImageDataUrl(dataUrl: string, maxDim = 960, quality = 0.82): Promise<string> {
  if (!dataUrl || !dataUrl.startsWith('data:image/') || dataUrl.length < 220000) {
    return dataUrl;
  }
  if (typeof document === 'undefined') return dataUrl;
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Image decode failed'));
      el.src = dataUrl;
    });
    const scale = Math.min(1, maxDim / Math.max(img.width || maxDim, img.height || maxDim));
    const width = Math.max(1, Math.round((img.width || maxDim) * scale));
    const height = Math.max(1, Math.round((img.height || maxDim) * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return dataUrl;
    ctx.drawImage(img, 0, 0, width, height);
    const compressed = canvas.toDataURL('image/jpeg', quality);
    return compressed.length < dataUrl.length ? compressed : dataUrl;
  } catch {
    return dataUrl;
  }
}

export default function App() {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authMessage, setAuthMessage] = useState<string | null>(null);

  const urlPrefix = useMemo(() => getClientUrlPrefix(), []);

  const [chats, setChats] = useState<ChatThread[]>(() => loadInitialCachedChats());
  const [activeChatId, setActiveChatId] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    return parseChatIdFromPathname(window.location.pathname, getClientUrlPrefix());
  });
  const [memories, setMemories] = useState<MemoryItem[]>([]);
  const [templates, setTemplates] = useState<PromptTemplate[]>([]);
  const [customInstructions, setCustomInstructions] = useState<CustomInstructionsSettings>({
    content: '',
    enabled: true,
    updatedAt: 0,
  });

  const [intelligenceMode, setIntelligenceMode] = useState<IntelligenceMode>(() => {
    try {
      const saved = localStorage.getItem('splendid_ai_intelligence_mode_v1');
      if (saved === 'auto' || saved === 'council' || saved === 'compare' || saved === 'manual') {
        return saved;
      }
    } catch {}
    return 'auto';
  });
  const [glassAccent, setGlassAccent] = useState<GlassAccentId>(() => loadSavedGlassAccent());
  const [persona, setPersona] = useState<PersonaPresetId>(() => {
    try {
      const saved = localStorage.getItem('splendid_ai_persona_v1');
      if (
        saved === 'general' ||
        saved === 'architect' ||
        saved === 'image_generation' ||
        saved === 'image_pro' ||
        saved === 'researcher'
      ) {
        return saved;
      }
    } catch {
      // Ignore storage error
    }
    return 'general';
  });
  const [selectedModel, setSelectedModel] = useState<string>(() => {
    try {
      const saved = localStorage.getItem('splendid_ai_selected_model_v1');
      if (saved) return saved;
    } catch {}
    return 'gemini-4-hydrogen';
  });
  const [compareModels, setCompareModels] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem('splendid_ai_compare_models_v1');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed;
        }
      }
    } catch {}
    return ['gemini-4-hydrogen', 'openai/gpt-oss-120b'];
  });

  const [isSending, setIsSending] = useState(false);
  const [hasComposerDraft, setHasComposerDraft] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [desktopSidebarOpen, setDesktopSidebarOpen] = useState(true);
  const [chatSettingsOpen, setChatSettingsOpen] = useState(false);
  const [settingsTab, setSettingsTab] = useState<SettingsTabId>('general');
  const [activeArtifact, setActiveArtifact] = useState<CodeArtifact | null>(null);
  const [draftInsert, setDraftInsert] = useState<{ text: string; nonce: number } | null>(null);

  const openSettingsTab = useCallback((tab: SettingsTabId = 'general') => {
    setSettingsTab(tab);
    setChatSettingsOpen(true);
  }, []);

  const [healthStatus, setHealthStatus] = useState<HealthStatus | null>(null);
  const [healthLoading, setHealthLoading] = useState(false);
  const [healthError, setHealthError] = useState<string | null>(null);
  const [financialRateLimit, setFinancialRateLimit] = useState<{
    freeTierDailyLimit: number;
    usedToday: number | null;
    remainingEstimated: number | null;
    resetsAt: string;
  } | null>(null);

  const [speakingMessageId, setSpeakingMessageId] = useState<string | null>(null);
  const [streamingMessageId, setStreamingMessageId] = useState<string | null>(null);
  const [highlightedMessageId, setHighlightedMessageId] = useState<string | null>(null);
  const [thinkingSteps, setThinkingSteps] = useState<string[]>([]);
  const [statusToast, setStatusToast] = useState<{
    id: number;
    state: 'loading' | 'confirmed' | 'error';
    message: string;
  } | null>(null);
  const [showJumpToLatest, setShowJumpToLatest] = useState(false);

  const [chatsCursor, setChatsCursor] = useState<PageCursor>(null);
  const [hasMoreChats, setHasMoreChats] = useState(false);
  const [loadingMoreChats, setLoadingMoreChats] = useState(false);

  const [messagesCursor, setMessagesCursor] = useState<PageCursor>(null);
  const [hasMoreMessages, setHasMoreMessages] = useState(false);
  const [loadingOlderMessages, setLoadingOlderMessages] = useState(false);

  const [memoriesCursor, setMemoriesCursor] = useState<PageCursor>(null);
  const [hasMoreMemories, setHasMoreMemories] = useState(false);
  const [loadingMoreMemories, setLoadingMoreMemories] = useState(false);

  const [templatesCursor, setTemplatesCursor] = useState<PageCursor>(null);
  const [hasMoreTemplates, setHasMoreTemplates] = useState(false);
  const [loadingMoreTemplates, setLoadingMoreTemplates] = useState(false);

  const [remoteBookmarks, setRemoteBookmarks] = useState<BookmarkedMessageEntry[]>([]);
  const [bookmarksCursor, setBookmarksCursor] = useState<PageCursor>(null);
  const [hasMoreBookmarks, setHasMoreBookmarks] = useState(false);
  const [loadingBookmarks, setLoadingBookmarks] = useState(false);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const scrollContainerRef = useRef<HTMLElement>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const abortReasonRef = useRef<'manual' | 'timeout' | null>(null);
  const migratedUidRef = useRef<string | null>(null);
  const preResearcherModeRef = useRef<IntelligenceMode | null>(null);
  const pendingScrollMessageIdRef = useRef<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const handleMainScroll = () => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const isNearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 140;
    if (isNearBottom) {
      setShowJumpToLatest(false);
    } else if (isSending || streamingMessageId) {
      setShowJumpToLatest(true);
    }
  };

  const accentCssVars = useMemo(() => getAccentCssVars(glassAccent), [glassAccent]);

  useEffect(() => {
    saveGlassAccent(glassAccent);
    if (typeof document !== 'undefined') {
      for (const [key, value] of Object.entries(accentCssVars)) {
        document.documentElement.style.setProperty(key, value);
      }
    }
  }, [glassAccent, accentCssVars]);

  useEffect(() => {
    try {
      localStorage.setItem('splendid_ai_persona_v1', persona);
    } catch {
      // Ignore storage error
    }
  }, [persona]);

  useEffect(() => {
    try {
      localStorage.setItem('splendid_ai_intelligence_mode_v1', intelligenceMode);
    } catch {}
  }, [intelligenceMode]);

  useEffect(() => {
    try {
      localStorage.setItem('splendid_ai_selected_model_v1', selectedModel);
    } catch {}
  }, [selectedModel]);

  useEffect(() => {
    try {
      localStorage.setItem('splendid_ai_compare_models_v1', JSON.stringify(compareModels));
    } catch {}
  }, [compareModels]);

  const handleChangePersona = useCallback(
    (nextPersona: PersonaPresetId) => {
      setPersona(nextPersona);
      if (nextPersona === 'researcher') {
        if (intelligenceMode !== 'council') {
          preResearcherModeRef.current = intelligenceMode;
          setIntelligenceMode('council');
        }
      } else if (preResearcherModeRef.current) {
        setIntelligenceMode(preResearcherModeRef.current);
        preResearcherModeRef.current = null;
      }
    },
    [intelligenceMode]
  );

  const handleManualModeChange = useCallback((nextMode: IntelligenceMode) => {
    preResearcherModeRef.current = null;
    setIntelligenceMode(nextMode);
  }, []);

  // Subscribe to Firebase Auth
  useEffect(() => {
    const unsub = subscribeToAuth((fbUser: AuthUser | null, ready: boolean) => {
      if (fbUser) {
        saveLastSignedInUid(fbUser.uid);
        setUser({
          uid: fbUser.uid,
          displayName: fbUser.displayName,
          email: fbUser.email,
          photoURL: fbUser.photoURL,
        });
      } else {
        if (ready) saveLastSignedInUid(null);
        setUser(null);
      }
      setAuthReady(ready);
    });
    return () => unsub();
  }, []);

  // Subscribe to Paginated Chats, Memories, Settings + On-Demand Paginated Templates
  useEffect(() => {
    if (!authReady) return;
    const uid = user?.uid || null;
    if (uid && migratedUidRef.current !== uid) {
      migratedUidRef.current = uid;
      void migrateGuestChatsToUser(uid);
    } else if (!uid) {
      migratedUidRef.current = null;
    }

    setRemoteBookmarks([]);
    setBookmarksCursor(null);
    setHasMoreBookmarks(false);

    const unsubChats = subscribeChatsPage(
      uid,
      (page) => {
        setChats((prev) => {
          const prevMap = new Map(prev.map((c) => [c.id, c]));
          const mergedHead = page.chats.map((incoming) => {
            const existing = prevMap.get(incoming.id);
            if (!existing) return incoming;
            const keepMessages =
              incoming.messages.length > 0 ? incoming.messages : existing.messages || [];
            return {
              ...incoming,
              messages: keepMessages,
              messagesLoaded: incoming.messagesLoaded || existing.messagesLoaded,
            };
          });
          const headIds = new Set(mergedHead.map((c) => c.id));
          const extraLoaded = prev.filter((c) => !headIds.has(c.id) && c.userId === (uid || LOCAL_USER_ID));
          return [...mergedHead, ...extraLoaded].sort((a, b) => {
            if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1;
            return (b.updatedAt || 0) - (a.updatedAt || 0);
          });
        });
        setChatsCursor(page.cursor);
        setHasMoreChats(page.hasMore);
      },
      () => {
        setAuthMessage((prev) => prev || 'Cloud sync paused. Showing locally cached chats.');
      }
    );

    const unsubMemories = subscribeMemoriesPage(uid, (page) => {
      setMemories((prev) => {
        const headIds = new Set(page.memories.map((m) => m.id));
        const extra = prev.filter((m) => !headIds.has(m.id) && m.userId === (uid || LOCAL_USER_ID));
        return [...page.memories, ...extra].sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
      });
      setMemoriesCursor(page.cursor);
      setHasMoreMemories(page.hasMore);
    });

    let activeTemplatesFetch = true;
    void loadTemplatesPage(uid)
      .then((page) => {
        if (!activeTemplatesFetch) return;
        setTemplates(page.templates);
        setTemplatesCursor(page.cursor);
        setHasMoreTemplates(page.hasMore);
      })
      .catch(() => {});

    const unsubCustomInstructions = subscribeCustomInstructions(uid, (nextSettings) => {
      setCustomInstructions(nextSettings);
    });

    return () => {
      activeTemplatesFetch = false;
      unsubChats();
      unsubMemories();
      unsubCustomInstructions();
    };
  }, [authReady, user?.uid]);

  // Subscribe ONLY to the active chat's messages subcollection (bounded & paginated)
  useEffect(() => {
    if (!authReady || !user?.uid || !activeChatId) {
      setMessagesCursor(null);
      setHasMoreMessages(false);
      return;
    }

    const uid = user.uid;
    setMessagesCursor(null);
    setHasMoreMessages(false);

    const unsubMessages = subscribeChatMessages(uid, activeChatId, (page) => {
      setChats((prev) =>
        prev.map((c) => {
          if (c.id !== activeChatId) return c;
          // Preserve legacy embedded messages if this un-migrated chat has no subcollection docs yet
          if (page.messages.length === 0 && c.messages.length > 0 && (c.messageCount || 0) > 0) {
            return { ...c, messagesLoaded: true };
          }
          const pageIds = new Set(page.messages.map((m) => m.id));
          const olderLoaded = (c.messages || []).filter(
            (m) =>
              !pageIds.has(m.id) &&
              page.messages.length > 0 &&
              (m.createdAt || 0) <= (page.messages[0].createdAt || 0)
          );
          const merged = [...olderLoaded, ...page.messages];
          return {
            ...c,
            messages: merged,
            messagesLoaded: true,
          };
        })
      );
      setMessagesCursor(page.cursor);
      setHasMoreMessages(page.hasMore);
    });

    return () => {
      unsubMessages();
    };
  }, [authReady, user?.uid, activeChatId]);

  // Fetch paginated bookmarks on-demand via collectionGroup only when Bookmarks tab opens in Settings
  useEffect(() => {
    if (!(chatSettingsOpen && settingsTab === 'bookmarks') || !authReady || !user?.uid) return;
    let cancelled = false;
    setLoadingBookmarks(true);
    void fetchBookmarkedMessagesPage(user.uid)
      .then((page) => {
        if (cancelled) return;
        const chatTitleMap = new Map(chats.map((c) => [c.id, c.title || 'Saved Chat']));
        setRemoteBookmarks(
          page.items.map((item) => ({
            chatId: item.chatId,
            chatTitle: chatTitleMap.get(item.chatId) || 'Saved Chat',
            message: item.message,
            effectiveTags: sanitizeTags(item.message.tags),
          }))
        );
        setBookmarksCursor(page.cursor);
        setHasMoreBookmarks(page.hasMore);
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoadingBookmarks(false);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chatSettingsOpen, settingsTab, authReady, user?.uid]);

  const fetchHealth = useCallback(async () => {
    setHealthLoading(true);
    setHealthError(null);
    try {
      const res = await fetch(apiUrl('/api/health'));
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Failed to check API health');
      setHealthStatus(data);
    } catch (err) {
      setHealthError(err instanceof Error ? err.message : 'Health check failed.');
    } finally {
      setHealthLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchHealth();
  }, [fetchHealth]);

  const activeChat = useMemo(
    () => chats.find((c) => c.id === activeChatId) || null,
    [chats, activeChatId]
  );

  const bookmarkCount = useMemo(
    () =>
      chats.reduce(
        (sum, c) =>
          sum +
          (typeof c.bookmarkCount === 'number'
            ? c.bookmarkCount
            : (c.messages || []).filter((m) => m.bookmarked).length),
        0
      ) || extractBookmarkedMessages(chats).length,
    [chats]
  );

  const handleLoadMoreChats = useCallback(async () => {
    if (!user?.uid || !chatsCursor || loadingMoreChats) return;
    setLoadingMoreChats(true);
    try {
      const page = await loadMoreChats(user.uid, chatsCursor);
      setChats((prev) => {
        const existingIds = new Set(prev.map((c) => c.id));
        const additions = page.chats.filter((c) => !existingIds.has(c.id));
        return [...prev, ...additions].sort((a, b) => {
          if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1;
          return (b.updatedAt || 0) - (a.updatedAt || 0);
        });
      });
      setChatsCursor(page.cursor);
      setHasMoreChats(page.hasMore);
    } finally {
      setLoadingMoreChats(false);
    }
  }, [user?.uid, chatsCursor, loadingMoreChats]);

  const handleLoadOlderMessages = useCallback(async () => {
    if (!user?.uid || !activeChatId || !messagesCursor || loadingOlderMessages) return;
    setLoadingOlderMessages(true);
    try {
      const page = await loadOlderChatMessages(user.uid, activeChatId, messagesCursor);
      setChats((prev) =>
        prev.map((c) => {
          if (c.id !== activeChatId) return c;
          const existingIds = new Set(c.messages.map((m) => m.id));
          const older = page.messages.filter((m) => !existingIds.has(m.id));
          return { ...c, messages: [...older, ...c.messages], messagesLoaded: true };
        })
      );
      setMessagesCursor(page.cursor);
      setHasMoreMessages(page.hasMore);
    } finally {
      setLoadingOlderMessages(false);
    }
  }, [user?.uid, activeChatId, messagesCursor, loadingOlderMessages]);

  const handleLoadMoreMemories = useCallback(async () => {
    if (!user?.uid || !memoriesCursor || loadingMoreMemories) return;
    setLoadingMoreMemories(true);
    try {
      const page = await loadMoreMemories(user.uid, memoriesCursor);
      setMemories((prev) => {
        const existingIds = new Set(prev.map((m) => m.id));
        return [...prev, ...page.memories.filter((m) => !existingIds.has(m.id))];
      });
      setMemoriesCursor(page.cursor);
      setHasMoreMemories(page.hasMore);
    } finally {
      setLoadingMoreMemories(false);
    }
  }, [user?.uid, memoriesCursor, loadingMoreMemories]);

  const handleLoadMoreTemplates = useCallback(async () => {
    if (!user?.uid || !templatesCursor || loadingMoreTemplates) return;
    setLoadingMoreTemplates(true);
    try {
      const page = await loadTemplatesPage(user.uid, templatesCursor);
      setTemplates((prev) => {
        const existingIds = new Set(prev.map((t) => t.id));
        return [...prev, ...page.templates.filter((t) => !existingIds.has(t.id))];
      });
      setTemplatesCursor(page.cursor);
      setHasMoreTemplates(page.hasMore);
    } finally {
      setLoadingMoreTemplates(false);
    }
  }, [user?.uid, templatesCursor, loadingMoreTemplates]);

  const handleLoadMoreBookmarks = useCallback(async () => {
    if (!user?.uid || !bookmarksCursor || loadingBookmarks) return;
    setLoadingBookmarks(true);
    try {
      const page = await fetchBookmarkedMessagesPage(user.uid, bookmarksCursor);
      const chatTitleMap = new Map(chats.map((c) => [c.id, c.title || 'Saved Chat']));
      setRemoteBookmarks((prev) => {
        const existingKeys = new Set(prev.map((b) => `${b.chatId}:${b.message.id}`));
        const nextItems = page.items
          .filter((item) => !existingKeys.has(`${item.chatId}:${item.message.id}`))
          .map((item) => ({
            chatId: item.chatId,
            chatTitle: chatTitleMap.get(item.chatId) || 'Saved Chat',
            message: item.message,
            effectiveTags: sanitizeTags(item.message.tags),
          }));
        return [...prev, ...nextItems];
      });
      setBookmarksCursor(page.cursor);
      setHasMoreBookmarks(page.hasMore);
    } finally {
      setLoadingBookmarks(false);
    }
  }, [user?.uid, bookmarksCursor, loadingBookmarks, chats]);

  useEffect(() => {
    const targetMsgId = pendingScrollMessageIdRef.current;
    if (!targetMsgId || !activeChat) return;
    if (!activeChat.messages.some((m) => m.id === targetMsgId)) return;

    const timer = window.setTimeout(() => {
      const el = document.getElementById(`msg-${targetMsgId}`);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        setHighlightedMessageId(targetMsgId);
        pendingScrollMessageIdRef.current = null;
        window.setTimeout(() => {
          setHighlightedMessageId((prev) => (prev === targetMsgId ? null : prev));
        }, 2400);
      }
    }, 80);

    return () => window.clearTimeout(timer);
  }, [activeChatId, activeChat]);



  // Sync active chat ID to browser URL path prefix (<prefix>c/<chatId>)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const targetPath = buildChatUrlPath(activeChatId, urlPrefix);
    if (window.location.pathname !== targetPath) {
      window.history.pushState(null, '', targetPath);
    }
  }, [activeChatId, urlPrefix]);

  // Support browser back/forward navigation between prefixed chat URLs
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handlePopState = () => {
      setStreamingMessageId(null);
      setActiveChatId(parseChatIdFromPathname(window.location.pathname, urlPrefix));
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [urlPrefix]);

  // Cleanup speechSynthesis on unmount
  useEffect(() => {
    return () => {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  const showStatusToast = useCallback(
    (state: 'loading' | 'confirmed' | 'error', message: string) => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
        toastTimerRef.current = null;
      }
      const id = Date.now();
      setStatusToast({ id, state, message });
      if (state !== 'loading') {
        toastTimerRef.current = window.setTimeout(() => {
          setStatusToast((prev) => (prev?.id === id ? null : prev));
          toastTimerRef.current = null;
        }, 3200);
      }
    },
    []
  );

  const showMemorySavedToast = useCallback(
    (count: number) => {
      showStatusToast('confirmed', count > 1 ? `${count} memories saved` : 'Memory saved');
    },
    [showStatusToast]
  );

  const handleGoogleSignIn = async () => {
    setAuthMessage(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      setAuthMessage(
        err instanceof Error
          ? err.message
          : 'Google Sign-In unavailable. Running in Local Workspace mode.'
      );
    }
  };

  const handleSignOut = async () => {
    setAuthMessage(null);
    await signOutFirebase();
    setActiveChatId(null);
  };

  const handleNewChat = () => {
    abortControllerRef.current?.abort();
    setIsSending(false);
    setStreamingMessageId(null);
    setActiveChatId(null);
  };

  const handleRenameChat = async (chatId: string, title: string) => {
    const uid = user?.uid || null;
    setChats((prev) =>
      prev.map((c) => (c.id === chatId ? { ...c, title } : c))
    );
    await updateChatMetadata(uid, chatId, { title });
  };

  const handleDeleteChat = async (chatId: string) => {
    const uid = user?.uid || null;
    setChats((prev) => prev.filter((c) => c.id !== chatId));
    setRemoteBookmarks((prev) => prev.filter((b) => b.chatId !== chatId));
    if (activeChatId === chatId) setActiveChatId(null);
    await deleteChatRecord(uid, chatId);
  };

  const handleTogglePinChat = async (chatId: string) => {
    const uid = user?.uid || null;
    const target = chats.find((c) => c.id === chatId);
    if (!target) return;
    const nextPinned = !target.pinned;
    setChats((prev) =>
      prev
        .map((c) => (c.id === chatId ? { ...c, pinned: nextPinned } : c))
        .sort((a, b) => {
          if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1;
          return (b.updatedAt || 0) - (a.updatedAt || 0);
        })
    );
    await updateChatMetadata(uid, chatId, { pinned: nextPinned });
  };

  const handleUpdateChatTags = async (chatId: string, nextTags: TagItem[]) => {
    const uid = user?.uid || null;
    const cleanTags = sanitizeTags(nextTags, 10);
    setChats((prev) =>
      prev.map((c) => (c.id === chatId ? { ...c, tags: cleanTags } : c))
    );
    await updateChatMetadata(uid, chatId, { tags: cleanTags });
  };

  const handleToggleMessageBookmark = async (chatId: string, messageId: string) => {
    const uid = user?.uid || null;
    const targetChat = chats.find((c) => c.id === chatId);
    const existingMsg =
      targetChat?.messages.find((m) => m.id === messageId) ||
      remoteBookmarks.find((b) => b.chatId === chatId && b.message.id === messageId)?.message;
    if (!existingMsg) return;

    const nextBookmarked = !existingMsg.bookmarked;
    const baseCount =
      typeof targetChat?.bookmarkCount === 'number'
        ? targetChat.bookmarkCount
        : (targetChat?.messages || []).filter((m) => m.bookmarked).length;
    const nextBookmarkCount = Math.max(0, baseCount + (nextBookmarked ? 1 : -1));

    const nextMessages = (targetChat?.messages || []).map((m) =>
      m.id === messageId ? { ...m, bookmarked: nextBookmarked } : m
    );

    setChats((prev) =>
      prev.map((c) =>
        c.id === chatId
          ? { ...c, messages: nextMessages, bookmarkCount: nextBookmarkCount }
          : c
      )
    );
    if (!nextBookmarked) {
      setRemoteBookmarks((prev) =>
        prev.filter((b) => !(b.chatId === chatId && b.message.id === messageId))
      );
    }

    await updateMessageBookmarkBatch(
      uid,
      chatId,
      messageId,
      nextBookmarked,
      nextBookmarkCount,
      nextMessages
    );
  };

  const handleUpdateMessageTags = async (
    chatId: string,
    messageId: string,
    nextTags: TagItem[]
  ) => {
    const uid = user?.uid || null;
    const targetChat = chats.find((c) => c.id === chatId);
    const cleanTags = sanitizeTags(nextTags);
    const nextMessages = (targetChat?.messages || []).map((m) =>
      m.id === messageId
        ? { ...m, tags: cleanTags.length > 0 ? cleanTags : undefined }
        : m
    );
    setChats((prev) =>
      prev.map((c) => (c.id === chatId ? { ...c, messages: nextMessages } : c))
    );
    setRemoteBookmarks((prev) =>
      prev.map((b) =>
        b.chatId === chatId && b.message.id === messageId
          ? {
              ...b,
              message: { ...b.message, tags: cleanTags },
              effectiveTags: cleanTags,
            }
          : b
      )
    );
    await updateMessageTagsRecord(uid, chatId, messageId, cleanTags, nextMessages);
  };

  const handleJumpToMessage = (chatId: string, messageId: string) => {
    pendingScrollMessageIdRef.current = messageId;
    setStreamingMessageId(null);
    setActiveChatId(chatId);
  };

  const handleToggleCompareModel = (modelId: string) => {
    setCompareModels((prev) => {
      if (prev.includes(modelId)) {
        if (prev.length <= 2) return prev; // Keep at least 2 models selected
        return prev.filter((id) => id !== modelId);
      }
      if (prev.length >= 3) {
        return [...prev.slice(1), modelId];
      }
      return [...prev, modelId];
    });
  };

  const handleToggleSpeak = (messageId: string, text: string) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    const synth = window.speechSynthesis;

    if (speakingMessageId === messageId) {
      synth.cancel();
      setSpeakingMessageId(null);
      return;
    }

    synth.cancel();
    const cleanText = stripMarkdownForSpeech(text);
    if (!cleanText) return;

    const utterance = new SpeechSynthesisUtterance(cleanText);
    utterance.onend = () => setSpeakingMessageId(null);
    utterance.onerror = () => setSpeakingMessageId(null);
    setSpeakingMessageId(messageId);
    synth.speak(utterance);
  };

  const runBackgroundMemoryExtraction = async (
    uid: string | null,
    userMessage: string,
    currentMemories: MemoryItem[]
  ) => {
    const bgController = new AbortController();
    const bgTimer = window.setTimeout(() => bgController.abort(), 8000);
    try {
      const res = await fetch(apiUrl('/api/chat'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: bgController.signal,
        body: JSON.stringify({
          action: 'extract_memories',
          userMessage,
          existingMemories: currentMemories.map((m) => m.content),
        }),
      });
      if (!res.ok) return;
      const data = await res.json();
      const extracted = Array.isArray(data?.memories) ? data.memories : [];
      if (extracted.length === 0) return;

      const added: MemoryItem[] = [];
      for (const item of extracted) {
        const category: MemoryCategory = ['preference', 'project', 'fact', 'instruction'].includes(
          item.category
        )
          ? item.category
          : 'fact';
        const saved = await addMemoryRecord(uid, {
          content: item.content,
          category,
          source: 'auto',
        });
        added.push(saved);
      }
      if (!uid) {
        setMemories((prev) => [...added, ...prev]);
      }
      showMemorySavedToast(added.length);
    } catch {
      // Background extraction is silent on failure
    } finally {
      window.clearTimeout(bgTimer);
    }
  };

  const runBackgroundFollowUps = useCallback(
    async (
      uid: string | null,
      chatId: string,
      assistantMsgId: string,
      userMessage: string,
      assistantMessage: string,
      activePersona: PersonaPresetId
    ) => {
      if (!assistantMessage.trim()) return;
      const bgController = new AbortController();
      const bgTimer = window.setTimeout(() => bgController.abort(), 8000);
      try {
        const res = await fetch(apiUrl('/api/chat'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: bgController.signal,
          body: JSON.stringify({
            action: 'follow_ups',
            userMessage,
            assistantMessage,
            persona: activePersona,
          }),
        });
        if (!res.ok) return;
        const data = await res.json();
        const nextFollowUps: string[] = Array.isArray(data?.followUps)
          ? data.followUps.filter((s: unknown) => typeof s === 'string' && s.trim()).slice(0, 3)
          : [];
        if (nextFollowUps.length === 0) return;

        let updatedMessagesForDb: ChatMessage[] | null = null;
        setChats((prev) =>
          prev.map((c) => {
            if (c.id !== chatId) return c;
            const lastMsg = c.messages[c.messages.length - 1];
            if (!lastMsg || lastMsg.id !== assistantMsgId) return c;
            const patched = c.messages.map((m) =>
              m.id === assistantMsgId ? { ...m, followUps: nextFollowUps } : m
            );
            updatedMessagesForDb = patched;
            return { ...c, messages: patched };
          })
        );
        if (updatedMessagesForDb) {
          await updateMessageFollowUpsRecord(
            uid,
            chatId,
            assistantMsgId,
            nextFollowUps,
            updatedMessagesForDb
          );
        }
      } catch {
        // Ignore background follow-up refinement failure
      } finally {
        window.clearTimeout(bgTimer);
      }
    },
    []
  );

  const dispatchAssistantResponse = async ({
    uid,
    targetChatId,
    baseMessages,
    userPrompt,
    attachments,
  }: {
    uid: string | null;
    targetChatId: string;
    baseMessages: ChatMessage[];
    userPrompt: string;
    attachments: Attachment[];
  }) => {
    const financialIntent = detectFinancialToolIntent(userPrompt, attachments.length > 0);
    if (financialIntent) {
      const toolAction = financialIntent.action as FinancialToolAction;
      const actionLabels: Record<FinancialToolAction, string> = {
        generate: 'Financial Tools · Card Gen',
        'validate-card': 'Financial Tools · Luhn Check',
        bin: 'Financial Tools · BIN Lookup',
        'validate-iban': 'Financial Tools · IBAN Check',
      };

      if (financialIntent.missingInputHint) {
        const hintMsg: ChatMessage = {
          id: createId('msg'),
          role: 'assistant',
          content: '',
          createdAt: Date.now(),
          modelId: 'financial-tools',
          modelLabel: actionLabels[toolAction],
          provider: 'ccardgenerator',
          routeReason: 'HTTP 400 · Bad Request',
          error: financialIntent.missingInputHint,
        };
        const withHint = [...baseMessages, hintMsg];
        const summary = computeChatSummaryFields(withHint);
        setChats((prev) =>
          prev.map((c) =>
            c.id === targetChatId
              ? { ...c, messages: withHint, ...summary, updatedAt: Date.now() }
              : c
          )
        );
        void appendChatMessagesBatch(uid, targetChatId, [hintMsg], withHint).catch(() => {});
        return;
      }

      setThinkingSteps([
        'Running Financial & Developer Tools...',
        'Fetching structured result via secure proxy...',
      ]);
      setIsSending(true);

      const controller = new AbortController();
      abortControllerRef.current = controller;
      abortReasonRef.current = null;
      const timeoutId = window.setTimeout(() => {
        abortReasonRef.current = 'timeout';
        controller.abort();
      }, 15000);

      try {
        const res = await fetch(
          apiUrl(`/api/financial-tools?action=${encodeURIComponent(toolAction)}`),
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            signal: controller.signal,
            body: JSON.stringify(financialIntent.params),
          }
        );
        const data = await res.json().catch(() => ({}));

        if (data?.rateLimit && typeof data.rateLimit === 'object') {
          setFinancialRateLimit(data.rateLimit);
        }

        if (res.ok && data?.ok) {
          const parsedFormat: 'json' | 'xml' | 'csv' | undefined =
            data.format === 'json' || data.format === 'xml' || data.format === 'csv'
              ? data.format
              : undefined;
          const toolPayload: FinancialToolResultPayload = {
            action: toolAction,
            ...(parsedFormat ? { format: parsedFormat } : {}),
            query: data.query,
            data: (data.data && typeof data.data === 'object' ? data.data : {}) as Record<
              string,
              unknown
            >,
            ...(data.rawText ? { rawText: String(data.rawText) } : {}),
          };
          const toolMsg: ChatMessage = {
            id: createId('msg'),
            role: 'assistant',
            content: formatFinancialToolSummary(toolPayload),
            financialToolResult: toolPayload,
            modelId: 'financial-tools',
            modelLabel: actionLabels[toolAction],
            provider: 'ccardgenerator',
            latencyMs: typeof data.latencyMs === 'number' ? data.latencyMs : undefined,
            followUps: buildFollowUpSuggestions({
              prompt: userPrompt,
              isFinancialTool: true,
              persona,
            }),
            createdAt: Date.now(),
          };
          const withTool = [...baseMessages, toolMsg];
          const summary = computeChatSummaryFields(withTool);
          setChats((prev) =>
            prev.map((c) =>
              c.id === targetChatId
                ? { ...c, messages: withTool, ...summary, updatedAt: Date.now() }
                : c
            )
          );
          void appendChatMessagesBatch(uid, targetChatId, [toolMsg], withTool).catch(() => {});
        } else {
          const statusCode =
            typeof data?.statusCode === 'number' ? data.statusCode : res.status || 500;
          const errorTitle =
            typeof data?.errorTitle === 'string' && data.errorTitle
              ? data.errorTitle
              : statusCode === 400
              ? 'Bad Request'
              : statusCode === 401
              ? 'Unauthorized'
              : statusCode === 429
              ? 'Too Many Requests'
              : statusCode === 504
              ? 'Gateway Timeout'
              : 'Internal Server Error';
          const baseErrText =
            typeof data?.error === 'string' && data.error
              ? data.error
              : `Financial tool request failed (HTTP ${statusCode}).`;
          const hintText =
            typeof data?.hint === 'string' && data.hint && !baseErrText.includes(data.hint)
              ? `${baseErrText}\n\n${data.hint}`
              : baseErrText;
          const errMsg: ChatMessage = {
            id: createId('msg'),
            role: 'assistant',
            content: '',
            createdAt: Date.now(),
            modelId: 'financial-tools',
            modelLabel: actionLabels[toolAction],
            provider: 'ccardgenerator',
            routeReason: `HTTP ${statusCode} · ${errorTitle}`,
            latencyMs: typeof data?.latencyMs === 'number' ? data.latencyMs : undefined,
            error: hintText,
          };
          const withErr = [...baseMessages, errMsg];
          const summary = computeChatSummaryFields(withErr);
          setChats((prev) =>
            prev.map((c) =>
              c.id === targetChatId
                ? { ...c, messages: withErr, ...summary, updatedAt: Date.now() }
                : c
            )
          );
          void appendChatMessagesBatch(uid, targetChatId, [errMsg], withErr).catch(() => {});
        }
      } catch (err) {
        const wasTimeout = abortReasonRef.current === 'timeout';
        const isManualAbort =
          err instanceof DOMException && err.name === 'AbortError' && !wasTimeout;
        const errMsg: ChatMessage = isManualAbort
          ? {
              id: createId('msg'),
              role: 'assistant',
              content: 'Financial tool request stopped.',
              createdAt: Date.now(),
              modelId: 'financial-tools',
              modelLabel: actionLabels[toolAction],
              provider: 'ccardgenerator',
            }
          : {
              id: createId('msg'),
              role: 'assistant',
              content: '',
              createdAt: Date.now(),
              modelId: 'financial-tools',
              modelLabel: actionLabels[toolAction],
              provider: 'ccardgenerator',
              routeReason: wasTimeout
                ? 'HTTP 504 · Gateway Timeout'
                : 'HTTP 500 · Internal Server Error',
              error: wasTimeout
                ? 'Financial tool request timed out. Click Retry / Regenerate to try again.'
                : err instanceof Error
                ? err.message
                : 'Unable to reach /api/financial-tools.',
            };
        const withErr = [...baseMessages, errMsg];
        const summary = computeChatSummaryFields(withErr);
        setChats((prev) =>
          prev.map((c) =>
            c.id === targetChatId
              ? { ...c, messages: withErr, ...summary, updatedAt: Date.now() }
              : c
          )
        );
        void appendChatMessagesBatch(uid, targetChatId, [errMsg], withErr).catch(() => {});
      } finally {
        window.clearTimeout(timeoutId);
        abortReasonRef.current = null;
        if (abortControllerRef.current === controller) {
          abortControllerRef.current = null;
        }
        setIsSending(false);
      }
      return;
    }

    const intent = detectPromptIntent(userPrompt, attachments.length > 0);
    const isImageRequest = intent.type === 'image' || persona === 'image_generation';
    const cleanPrompt = isImageRequest ? (persona === 'image_generation' ? userPrompt : intent.prompt || userPrompt) : userPrompt;

    if (isImageRequest) {
      setThinkingSteps([
        'Generating AI image...',
        'Selecting fastest image model & caching preview...',
      ]);
      setIsSending(true);

      const controller = new AbortController();
      abortControllerRef.current = controller;
      abortReasonRef.current = null;
      const timeoutId = window.setTimeout(() => {
        abortReasonRef.current = 'timeout';
        controller.abort();
      }, 28000);

      try {
        const res = await fetch(apiUrl('/api/chat'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            action: 'generate_image',
            prompt: cleanPrompt,
          }),
        });
        const data = await res.json().catch(() => ({}));

        if (res.ok && data?.imageUrl) {
          const compactUrl = await compressImageDataUrl(data.imageUrl);
          const imgMsg: ChatMessage = {
            id: createId('msg'),
            role: 'assistant',
            content: `Generated image for: "${cleanPrompt}"`,
            imageUrl: compactUrl,
            imagePrompt: cleanPrompt,
            modelId: data.modelId || 'image-gen',
            modelLabel: data.modelLabel || 'AI Image',
            provider: data.provider || 'image',
            followUps: buildFollowUpSuggestions({
              prompt: cleanPrompt,
              isImage: true,
              persona,
            }),
            latencyMs: data.latencyMs,
            createdAt: Date.now(),
          };
          const withImage = [...baseMessages, imgMsg];
          const summary = computeChatSummaryFields(withImage);
          setChats((prev) =>
            prev.map((c) =>
              c.id === targetChatId
                ? { ...c, messages: withImage, ...summary, updatedAt: Date.now() }
                : c
            )
          );
          void appendChatMessagesBatch(uid, targetChatId, [imgMsg], withImage).catch(() => {});
        } else {
          const errMsg: ChatMessage = {
            id: createId('msg'),
            role: 'assistant',
            content: '',
            createdAt: Date.now(),
            modelLabel: 'Image Notice',
            error:
              data?.error ||
              'Image generation failed. Please wait a moment and click Regenerate.',
          };
          const withErr = [...baseMessages, errMsg];
          const summary = computeChatSummaryFields(withErr);
          setChats((prev) =>
            prev.map((c) =>
              c.id === targetChatId
                ? { ...c, messages: withErr, ...summary, updatedAt: Date.now() }
                : c
            )
          );
          void appendChatMessagesBatch(uid, targetChatId, [errMsg], withErr).catch(() => {});
        }
      } catch (err) {
        const wasTimeout = abortReasonRef.current === 'timeout';
        const isManualAbort = err instanceof DOMException && err.name === 'AbortError' && !wasTimeout;
        const errMsg: ChatMessage = isManualAbort
          ? {
              id: createId('msg'),
              role: 'assistant',
              content: 'Image generation stopped.',
              createdAt: Date.now(),
              modelLabel: 'SPLENDID AI',
            }
          : {
              id: createId('msg'),
              role: 'assistant',
              content: '',
              createdAt: Date.now(),
              modelLabel: 'Image Notice',
              error: wasTimeout
                ? 'Image generation timed out. Click Regenerate to try again.'
                : err instanceof Error
                ? err.message
                : 'Unable to generate image.',
            };
        const withErr = [...baseMessages, errMsg];
        const summary = computeChatSummaryFields(withErr);
        setChats((prev) =>
          prev.map((c) =>
            c.id === targetChatId
              ? { ...c, messages: withErr, ...summary, updatedAt: Date.now() }
              : c
          )
        );
        void appendChatMessagesBatch(uid, targetChatId, [errMsg], withErr).catch(() => {});
      } finally {
        window.clearTimeout(timeoutId);
        abortReasonRef.current = null;
        if (abortControllerRef.current === controller) {
          abortControllerRef.current = null;
        }
        setIsSending(false);
      }
      return;
    }

    setThinkingSteps(
      buildThinkingSteps({
        intelligenceMode,
        selectedModel,
        prompt: cleanPrompt,
        hasAttachments: attachments.length > 0,
        persona,
      })
    );
    setIsSending(true);

    const controller = new AbortController();
    abortControllerRef.current = controller;
    abortReasonRef.current = null;
    const timeoutId = window.setTimeout(() => {
      abortReasonRef.current = 'timeout';
      controller.abort();
    }, 50000);

    try {
      const res = await fetch(apiUrl('/api/chat'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          action: 'chat',
          messages: baseMessages.map((m) => ({ role: m.role, content: m.content })),
          memories: memories.map((m) => m.content),
          customInstructions: customInstructions.enabled ? customInstructions.content : '',
          persona,
          intelligenceMode,
          selectedModel,
          compareModels,
          attachments,
        }),
      });

      const data = await res.json().catch(() => ({}));
      const fallbackHttpError =
        res.status === 504
          ? 'The AI provider timed out due to network or serverless limits. Click Regenerate or switch to Smart Auto mode for faster failover.'
          : `Request failed with HTTP ${res.status}`;

      const assistantMsg: ChatMessage = res.ok
        ? {
            id: createId('msg'),
            role: 'assistant',
            content: data.text || '',
            createdAt: Date.now(),
            modelId: data.modelId,
            modelLabel: data.modelLabel,
            provider: data.provider,
            routeReason: data.routeReason,
            fallbackUsed: data.fallbackUsed,
            citations: data.citations,
            searchProvider: data.searchProvider,
            tavilyUsed: data.tavilyUsed,
            latencyMs: data.latencyMs,
            councilDrafts: data.councilDrafts,
            compareResults: data.compareResults,
            followUps: Array.isArray(data.followUps)
              ? data.followUps
              : buildFollowUpSuggestions({
                  prompt: cleanPrompt,
                  responseText: data.text || '',
                  hasCitations: Boolean(data.citations?.length),
                  persona,
                }),
          }
        : {
            id: createId('msg'),
            role: 'assistant',
            content: '',
            createdAt: Date.now(),
            modelLabel: res.status === 504 ? 'Timeout Notice' : 'System Notice',
            error: data?.error || fallbackHttpError,
          };

      const updated = [...baseMessages, assistantMsg];
      const summary = computeChatSummaryFields(updated);
      setChats((prev) =>
        prev
          .map((c) =>
            c.id === targetChatId
              ? { ...c, messages: updated, ...summary, updatedAt: Date.now() }
              : c
          )
          .sort((a, b) => {
            if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1;
            return (b.updatedAt || 0) - (a.updatedAt || 0);
          })
      );
      if (res.ok && assistantMsg.content && !assistantMsg.compareResults?.length) {
        setStreamingMessageId(assistantMsg.id);
      }
      await appendChatMessagesBatch(uid, targetChatId, [assistantMsg], updated);

      if (res.ok && assistantMsg.content) {
        runBackgroundFollowUps(
          uid,
          targetChatId,
          assistantMsg.id,
          cleanPrompt,
          assistantMsg.content,
          persona
        );
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        const wasTimeout = abortReasonRef.current === 'timeout';
        const abortMsg: ChatMessage = wasTimeout
          ? {
              id: createId('msg'),
              role: 'assistant',
              content: '',
              createdAt: Date.now(),
              modelLabel: 'Timeout Notice',
              error:
                'The AI request timed out due to network or provider latency. Click Regenerate or switch to Smart Auto mode for automatic failover.',
            }
          : {
              id: createId('msg'),
              role: 'assistant',
              content: 'Generation stopped.',
              createdAt: Date.now(),
              modelLabel:
                MODEL_CATALOG.find((m) => m.id === selectedModel)?.label || 'SPLENDID AI',
            };
        const updated = [...baseMessages, abortMsg];
        const summary = computeChatSummaryFields(updated);
        setChats((prev) =>
          prev.map((c) =>
            c.id === targetChatId
              ? { ...c, messages: updated, ...summary, updatedAt: Date.now() }
              : c
          )
        );
        await appendChatMessagesBatch(uid, targetChatId, [abortMsg], updated);
      } else {
        const rawErrMsg = err instanceof Error ? err.message : 'Unable to reach /api/chat.';
        const friendlyNetErr = /failed to fetch|networkerror|load failed/i.test(rawErrMsg)
          ? 'Network connection interrupted while waiting for the AI provider. Check your connection and click Regenerate.'
          : rawErrMsg;
        const errorMsg: ChatMessage = {
          id: createId('msg'),
          role: 'assistant',
          content: '',
          createdAt: Date.now(),
          modelLabel: 'Network Error',
          error: friendlyNetErr,
        };
        const updated = [...baseMessages, errorMsg];
        const summary = computeChatSummaryFields(updated);
        setChats((prev) =>
          prev.map((c) =>
            c.id === targetChatId
              ? { ...c, messages: updated, ...summary, updatedAt: Date.now() }
              : c
          )
        );
        await appendChatMessagesBatch(uid, targetChatId, [errorMsg], updated);
      }
    } finally {
      window.clearTimeout(timeoutId);
      abortReasonRef.current = null;
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null;
      }
      setIsSending(false);
    }
  };

  const handleSend = async ({
    prompt,
    attachments,
  }: {
    prompt: string;
    attachments: Attachment[];
  }) => {
    const uid = user?.uid || null;
    const intent = detectPromptIntent(prompt, attachments.length > 0);
    const isImageRequest = intent.type === 'image' || persona === 'image_generation';
    const cleanPrompt = isImageRequest ? (persona === 'image_generation' ? prompt : intent.prompt || prompt) : prompt;

    if (!cleanPrompt && attachments.length === 0) return;

    const userMsg: ChatMessage = {
      id: createId('msg'),
      role: 'user',
      content: prompt || 'Attached file(s)',
      createdAt: Date.now(),
      attachments: attachments.length > 0 ? attachments : undefined,
    };

    setTimeout(() => {
      scrollContainerRef.current?.scrollTo({
        top: scrollContainerRef.current.scrollHeight,
        behavior: 'smooth',
      });
      setShowJumpToLatest(false);
    }, 40);

    let targetChatId = activeChat?.id || null;
    const isFirstMessage = !activeChat || activeChat.messages.length === 0;
    const initialTitle = deriveChatTitle(prompt || attachments[0]?.name || 'New Chat');
    const nextMessages = [...(activeChat?.messages || []), userMsg];
    const summary = computeChatSummaryFields(nextMessages);

    if (!targetChatId) {
      targetChatId = createId('chat');
      const newChat: ChatThread = {
        id: targetChatId,
        userId: uid || LOCAL_USER_ID,
        title: initialTitle,
        messages: nextMessages,
        ...summary,
        messagesLoaded: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };
      setChats((prev) => [newChat, ...prev]);
      setActiveChatId(targetChatId);
      void createChatWithMessages(uid, newChat).catch(() => {});
    } else {
      setChats((prev) =>
        prev
          .map((c) =>
            c.id === targetChatId
              ? { ...c, messages: nextMessages, ...summary, updatedAt: Date.now() }
              : c
          )
          .sort((a, b) => {
            if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1;
            return (b.updatedAt || 0) - (a.updatedAt || 0);
          })
      );
      void appendChatMessagesBatch(uid, targetChatId, [userMsg], nextMessages, activeChat || undefined).catch(() => {});
    }

    const isFinancialCommand = Boolean(detectFinancialToolIntent(prompt, attachments.length > 0));
    if (intent.type !== 'image' && !isFinancialCommand) {
      runBackgroundMemoryExtraction(uid, cleanPrompt, memories);
      if (isFirstMessage && cleanPrompt) {
        fetch(apiUrl('/api/chat'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'auto_title', userMessage: cleanPrompt }),
        })
          .then((r) => (r.ok ? r.json() : null))
          .then((data) => {
            if (data?.title && targetChatId) {
              handleRenameChat(targetChatId, data.title);
            }
          })
          .catch(() => {});
      }
    }

    await dispatchAssistantResponse({
      uid,
      targetChatId,
      baseMessages: nextMessages,
      userPrompt: prompt,
      attachments,
    });
  };

  const handleStopGenerating = () => {
    abortReasonRef.current = 'manual';
    abortControllerRef.current?.abort();
  };

  const handleStreamComplete = useCallback((id: string) => {
    setStreamingMessageId((prev) => (prev === id ? null : prev));
  }, []);

  const handleActiveBookmarkToggle = useCallback(
    async (msgId: string) => {
      if (!activeChat?.id) return;
      const targetMsg = activeChat.messages.find((m) => m.id === msgId);
      const wasBookmarked = Boolean(targetMsg?.bookmarked);
      await handleToggleMessageBookmark(activeChat.id, msgId);
      showStatusToast(
        'confirmed',
        wasBookmarked ? 'Bookmark removed' : 'Message bookmarked'
      );
    },
    [activeChat?.id, activeChat?.messages, handleToggleMessageBookmark, showStatusToast]
  );

  const handleActiveTagsUpdate = useCallback(
    (msgId: string, nextTags: TagItem[]) => {
      if (activeChat?.id) {
        void handleUpdateMessageTags(activeChat.id, msgId, nextTags);
      }
    },
    [activeChat?.id, handleUpdateMessageTags]
  );

  const handleFollowUpSend = useCallback(
    (followUpPrompt: string) => {
      void handleSend({ prompt: followUpPrompt, attachments: [] });
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [activeChat?.id, user?.uid, persona, intelligenceMode, selectedModel, compareModels, memories, customInstructions]
  );

  const handleEditMessage = async (userMessageId: string, updatedContent: string) => {
    if (!activeChat || isSending) return;
    const userIdx = activeChat.messages.findIndex(
      (m) => m.id === userMessageId && m.role === 'user'
    );
    if (userIdx === -1) return;

    const trimmed = updatedContent.trim();
    if (!trimmed) return;

    const uid = user?.uid || null;
    const editedUserMsg: ChatMessage = {
      ...activeChat.messages[userIdx],
      content: trimmed,
    };
    const baseMessages = [...activeChat.messages.slice(0, userIdx), editedUserMsg];
    const deletedIds = activeChat.messages.slice(userIdx + 1).map((m) => m.id);
    const summary = computeChatSummaryFields(baseMessages);

    setStreamingMessageId(null);
    setChats((prev) =>
      prev.map((c) =>
        c.id === activeChat.id
          ? { ...c, messages: baseMessages, ...summary, updatedAt: Date.now() }
          : c
      )
    );
    void replaceMessagesTailBatch(
      uid,
      activeChat.id,
      deletedIds,
      [editedUserMsg],
      baseMessages
    ).catch(() => {});

    await dispatchAssistantResponse({
      uid,
      targetChatId: activeChat.id,
      baseMessages,
      userPrompt: trimmed,
      attachments: editedUserMsg.attachments || [],
    });
  };

  const handleRegenerate = async (assistantMessageId: string) => {
    if (!activeChat || isSending) return;
    const msgIdx = activeChat.messages.findIndex((m) => m.id === assistantMessageId);
    if (msgIdx <= 0) return;

    let userIdx = -1;
    for (let i = msgIdx - 1; i >= 0; i--) {
      if (activeChat.messages[i].role === 'user') {
        userIdx = i;
        break;
      }
    }
    if (userIdx === -1) return;

    const uid = user?.uid || null;
    const baseMessages = activeChat.messages.slice(0, userIdx + 1);
    const deletedIds = activeChat.messages.slice(userIdx + 1).map((m) => m.id);
    const lastUserMsg = activeChat.messages[userIdx];
    const summary = computeChatSummaryFields(baseMessages);

    setStreamingMessageId(null);
    setChats((prev) =>
      prev.map((c) =>
        c.id === activeChat.id
          ? { ...c, messages: baseMessages, ...summary, updatedAt: Date.now() }
          : c
      )
    );
    void replaceMessagesTailBatch(uid, activeChat.id, deletedIds, [], baseMessages).catch(
      () => {}
    );

    await dispatchAssistantResponse({
      uid,
      targetChatId: activeChat.id,
      baseMessages,
      userPrompt: lastUserMsg.content,
      attachments: lastUserMsg.attachments || [],
    });
  };

  const handleAddMemory = async (content: string, category: MemoryCategory) => {
    const uid = user?.uid || null;
    const saved = await addMemoryRecord(uid, { content, category, source: 'manual' });
    if (!uid) {
      setMemories((prev) => [saved, ...prev]);
    }
    showMemorySavedToast(1);
  };

  const handleUpdateMemory = async (
    id: string,
    content: string,
    category: MemoryCategory
  ) => {
    const uid = user?.uid || null;
    if (!uid) {
      setMemories((prev) =>
        prev.map((m) => (m.id === id ? { ...m, content, category, updatedAt: Date.now() } : m))
      );
    }
    await updateMemoryRecord(uid, id, { content, category });
  };

  const handleDeleteMemory = async (id: string) => {
    const uid = user?.uid || null;
    if (!uid) {
      setMemories((prev) => prev.filter((m) => m.id !== id));
    }
    await deleteMemoryRecord(uid, id);
  };

  const handleAddTemplate = async (data: {
    title: string;
    content: string;
    category: TemplateCategory;
    tags?: TagItem[];
  }) => {
    const uid = user?.uid || null;
    const saved = await addTemplateRecord(uid, data);
    setTemplates((prev) => [saved, ...prev]);
  };

  const handleUpdateTemplate = async (
    id: string,
    data: { title: string; content: string; category: TemplateCategory; tags?: TagItem[] }
  ) => {
    const uid = user?.uid || null;
    setTemplates((prev) =>
      prev.map((t) => (t.id === id ? { ...t, ...data, updatedAt: Date.now() } : t))
    );
    await updateTemplateRecord(uid, id, data);
  };

  const handleDeleteTemplate = async (id: string) => {
    const uid = user?.uid || null;
    setTemplates((prev) => prev.filter((t) => t.id !== id));
    await deleteTemplateRecord(uid, id);
  };

  const handleInsertTemplate = (content: string) => {
    setDraftInsert({ text: content, nonce: Date.now() });
  };

  const handleSaveCustomInstructions = async (settings: {
    content: string;
    enabled: boolean;
  }) => {
    const uid = user?.uid || null;
    const saved = await saveCustomInstructionsRecord(uid, settings);
    if (!uid) {
      setCustomInstructions(saved);
    }
  };

  const handleExportFullBackup = () => {
    const dateSlug = new Date().toISOString().split('T')[0];
    downloadJsonFile(
      `splendid-ai-backup-${dateSlug}.json`,
      buildBackupPayload({
        chats,
        memories,
        templates,
        customInstructions: {
          content: customInstructions.content,
          enabled: customInstructions.enabled,
        },
      })
    );
  };

  const handleExportChatsOnly = () => {
    const dateSlug = new Date().toISOString().split('T')[0];
    downloadJsonFile(
      `splendid-ai-chats-${dateSlug}.json`,
      buildBackupPayload({ chats })
    );
  };

  const handleExportMemories = () => {
    const dateSlug = new Date().toISOString().split('T')[0];
    downloadJsonFile(
      `splendid-ai-memories-${dateSlug}.json`,
      buildBackupPayload({ memories })
    );
  };

  const refreshLocalCollections = (uid: string | null) => {
    if (!uid) {
      subscribeChatsPage(null, (page) => setChats(page.chats));
      subscribeMemoriesPage(null, (page) => setMemories(page.memories));
      subscribeCustomInstructions(null, setCustomInstructions);
    }
    void loadTemplatesPage(uid)
      .then((page) => {
        setTemplates(page.templates);
        setTemplatesCursor(page.cursor);
        setHasMoreTemplates(page.hasMore);
      })
      .catch(() => {});
  };

  const handleImportBackupFile = async (rawJson: string) => {
    const uid = user?.uid || null;
    const parsed = parseAndValidateBackup(rawJson);
    const result = await importBackupData(uid, parsed, { chats, memories, templates });
    refreshLocalCollections(uid);
    return result;
  };

  const handleImportMemoriesFile = async (rawJson: string) => {
    const uid = user?.uid || null;
    const parsed = parseAndValidateBackup(rawJson);
    const result = await importBackupData(
      uid,
      { chats: [], memories: parsed.memories, templates: [] },
      { chats, memories, templates }
    );
    refreshLocalCollections(uid);
    return { importedMemories: result.importedMemories };
  };

  const hasCompareMessages = Boolean(
    activeChat?.messages.some((m) => m.compareResults && m.compareResults.length > 0)
  );

  return (
    <MotionConfig reducedMotion="user">
      <div
        data-glass-accent={glassAccent}
        style={accentCssVars as React.CSSProperties}
        className="h-dvh w-full overflow-hidden flex bg-[#06070A] text-zinc-100 relative"
      >
        <AmbientBackground />

      <Sidebar
        isOpen={sidebarOpen}
        desktopOpen={desktopSidebarOpen}
        onClose={() => setSidebarOpen(false)}
        chats={chats}
        activeChatId={activeChatId}
        onSelectChat={(id) => {
          setStreamingMessageId(null);
          setActiveChatId(id);
        }}
        onNewChat={handleNewChat}
        onRenameChat={handleRenameChat}
        onDeleteChat={handleDeleteChat}
        onTogglePinChat={handleTogglePinChat}
        onUpdateChatTags={handleUpdateChatTags}
        hasMoreChats={hasMoreChats}
        loadingMoreChats={loadingMoreChats}
        onLoadMoreChats={handleLoadMoreChats}
        templates={templates}
        hasMoreTemplates={hasMoreTemplates}
        loadingMoreTemplates={loadingMoreTemplates}
        onLoadMoreTemplates={handleLoadMoreTemplates}
        onAddTemplate={handleAddTemplate}
        onUpdateTemplate={handleUpdateTemplate}
        onDeleteTemplate={handleDeleteTemplate}
        onInsertTemplate={handleInsertTemplate}
        intelligenceMode={intelligenceMode}
        onChangeIntelligenceMode={handleManualModeChange}
        selectedModel={selectedModel}
        onChangeSelectedModel={setSelectedModel}
        compareModels={compareModels}
        onToggleCompareModel={handleToggleCompareModel}
        onChangeCompareModels={setCompareModels}
        onNotifyStatus={showStatusToast}
        onRunFinancialCommand={(command) => {
          void handleSend({ prompt: command, attachments: [] });
        }}
        financialRateLimit={financialRateLimit}
        customInstructions={customInstructions}
        onOpenChatSettings={() => openSettingsTab('general')}
        user={user}
        firebaseReady={firebaseReady}
        onGoogleSignIn={handleGoogleSignIn}
        onSignOut={handleSignOut}
        authMessage={authMessage}
      />

      <div className="relative z-10 flex-1 min-w-0 min-h-0 flex flex-col bg-transparent">
        <Header
          chatTitle={activeChat?.title || 'SPLENDID AI'}
          intelligenceMode={intelligenceMode}
          customInstructionsActive={Boolean(
            customInstructions.enabled && customInstructions.content.trim()
          )}
          desktopSidebarOpen={desktopSidebarOpen}
          onToggleDesktopSidebar={() => setDesktopSidebarOpen((prev) => !prev)}
          onOpenMobileSidebar={() => setSidebarOpen(true)}
          onOpenChatSettings={() => openSettingsTab('general')}
          onOpenChatAnalytics={() => openSettingsTab('analytics')}
        />

        {/* Workspace Status & Confirmation Toast */}
        {statusToast && (
          <div
            role="status"
            aria-live="polite"
            className={`pointer-events-none fixed top-14 right-4 sm:right-6 z-30 flex items-center gap-2 px-3.5 py-2 rounded-full liquid-glass-pill text-xs font-medium ${
              statusToast.state === 'error'
                ? 'border-rose-400/35 text-rose-200'
                : statusToast.state === 'confirmed'
                ? 'border-emerald-400/35 text-emerald-100'
                : 'text-zinc-100'
            }`}
          >
            {statusToast.state === 'loading' ? (
              <Loader2
                className="w-3.5 h-3.5 animate-spin shrink-0"
                style={{ color: 'var(--glass-accent)' }}
              />
            ) : statusToast.state === 'confirmed' ? (
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            ) : (
              <AlertCircle className="w-3.5 h-3.5 text-rose-400 shrink-0" />
            )}
            <span>{statusToast.message}</span>
          </div>
        )}

        {/* Main Chat Scroll Area */}
        <main
          ref={scrollContainerRef as React.RefObject<HTMLDivElement>}
          onScroll={handleMainScroll}
          className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-4 sm:px-6 lg:px-8 pt-5 pb-3 relative"
        >
          {showJumpToLatest && (
            <button
              type="button"
              onClick={() => {
                scrollContainerRef.current?.scrollTo({
                  top: scrollContainerRef.current.scrollHeight,
                  behavior: 'smooth',
                });
                setShowJumpToLatest(false);
              }}
              className="fixed bottom-28 right-6 sm:right-10 z-30 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full liquid-glass-pill text-xs font-medium text-zinc-100 animate-bounce"
            >
              <span>↓ Jump to latest</span>
            </button>
          )}
          {activeChat &&
          activeChat.messages.length === 0 &&
          (activeChat.messageCount || 0) > 0 &&
          !activeChat.messagesLoaded ? (
            <div className="max-w-3xl mx-auto py-12 space-y-4 animate-pulse">
              <div className="h-10 w-2/3 ml-auto rounded-2xl bg-white/[0.06]" />
              <div className="h-28 w-full rounded-2xl bg-white/[0.04]" />
            </div>
          ) : !activeChat || activeChat.messages.length === 0 ? (
            <div className="min-h-full max-w-3xl mx-auto flex flex-col justify-between items-center text-center pt-2 pb-1 relative">
              {/* Subtle Ambient Radial Violet / Cyan Glow Behind Hero */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute top-[18%] left-1/2 -translate-x-1/2 -translate-y-1/4 w-[360px] h-[360px] sm:w-[500px] sm:h-[440px] rounded-full blur-3xl opacity-85"
                style={{
                  background:
                    'radial-gradient(circle, rgba(139, 92, 246, 0.22) 0%, rgba(34, 211, 238, 0.14) 44%, transparent 72%)',
                }}
              />

              <div className="relative z-10 flex-1 flex flex-col justify-center items-center py-6 space-y-5">
                <AppLogo
                  size="hero"
                  rounded="2xl"
                  animateLook={!isSending && !hasComposerDraft && (!activeChat || activeChat.messages.length === 0)}
                />
                <div className="space-y-3 flex flex-col items-center">
                  <h2 className="text-3xl sm:text-4xl font-semibold tracking-tight font-display text-white text-balance leading-[1.15] max-w-md sm:max-w-xl">
                    What can we build or research today?
                  </h2>
                  <p className="text-sm sm:text-base text-zinc-400 max-w-md sm:max-w-lg leading-relaxed">
                    Multi-model routing across Gemini, Groq, OpenRouter, and Cloudflare with live web search and persistent memory.
                  </p>
                </div>
              </div>

              <div className="relative z-10 w-full pt-3 text-left">
                <div className="flex overflow-x-auto no-scrollbar gap-3 pb-1 snap-x">
                  {STARTER_PROMPTS.map((item) => {
                    const Icon = item.icon;
                    return (
                      <button
                        key={item.title}
                        type="button"
                        onClick={() =>
                          handleSend({
                            prompt: item.prompt,
                            attachments: [],
                          })
                        }
                        className="group min-w-[162px] w-[162px] sm:flex-1 sm:min-w-[172px] shrink-0 snap-start rounded-2xl liquid-glass hover:border-white/25 hover:bg-white/[0.08] transition-all duration-200 px-3.5 py-2.5 space-y-1 text-left"
                      >
                        <div className="flex items-center gap-2 text-xs font-semibold text-zinc-100 group-hover:text-white whitespace-nowrap">
                          <Icon
                            className="w-3.5 h-3.5 shrink-0 transition-transform duration-300 group-hover:scale-110"
                            style={{ color: item.accent }}
                          />
                          <span className="truncate">{item.title}</span>
                        </div>
                        <p className="text-[11px] text-zinc-400 line-clamp-2 leading-snug">
                          {item.preview}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          ) : (
            <div
              className={`${
                hasCompareMessages ? 'max-w-6xl' : 'max-w-3xl'
              } mx-auto space-y-7 pb-4`}
            >
              {hasMoreMessages && (
                <div className="flex justify-center">
                  <button
                    type="button"
                    disabled={loadingOlderMessages}
                    onClick={handleLoadOlderMessages}
                    className="px-4 py-1.5 rounded-full liquid-glass-pill text-xs font-medium text-zinc-300 hover:text-white disabled:opacity-50"
                  >
                    {loadingOlderMessages ? 'Loading earlier messages...' : 'Load earlier messages'}
                  </button>
                </div>
              )}
              {activeChat.messages.map((msg, idx) => (
                <MessageBubble
                  key={msg.id}
                  message={msg}
                  isLatestAssistant={
                    msg.role === 'assistant' && idx === activeChat.messages.length - 1
                  }
                  hasSubsequentMessages={idx < activeChat.messages.length - 1}
                  isHighlighted={highlightedMessageId === msg.id}
                  isSpeaking={speakingMessageId === msg.id}
                  isStreaming={streamingMessageId === msg.id}
                  onStreamComplete={handleStreamComplete}
                  onToggleSpeak={handleToggleSpeak}
                  onRegenerate={handleRegenerate}
                  onEditMessage={handleEditMessage}
                  onToggleBookmark={handleActiveBookmarkToggle}
                  onUpdateTags={handleActiveTagsUpdate}
                  onOpenArtifact={setActiveArtifact}
                  onSelectFollowUp={handleFollowUpSend}
                  disableActions={isSending}
                />
              ))}

              {isSending && <ThinkingIndicator steps={thinkingSteps} />}
              <div ref={messagesEndRef} />
            </div>
          )}
        </main>

        <OfflineIndicator />

        <Composer
          onSend={handleSend}
          onStopGenerating={handleStopGenerating}
          isSending={isSending}
          intelligenceMode={intelligenceMode}
          persona={persona}
          onChangePersona={handleChangePersona}
          customInstructionsActive={Boolean(
            customInstructions.enabled && customInstructions.content.trim()
          )}
          onOpenChatSettings={() => openSettingsTab('general')}
          draftInsert={draftInsert}
          onDraftChange={setHasComposerDraft}
        />
      </div>

      <ArtifactDrawer
        artifact={activeArtifact}
        onClose={() => setActiveArtifact(null)}
      />

      <ChatSettingsModal
        isOpen={chatSettingsOpen}
        onClose={() => setChatSettingsOpen(false)}
        activeTab={settingsTab}
        onTabChange={setSettingsTab}
        chats={chats}
        activeChatId={activeChatId}
        chatCount={chats.length}
        memoryCount={memories.length}
        bookmarkCount={bookmarkCount}
        templateCount={templates.length}
        intelligenceMode={intelligenceMode}
        onChangeIntelligenceMode={handleManualModeChange}
        selectedModel={selectedModel}
        onChangeSelectedModel={setSelectedModel}
        compareModels={compareModels}
        onToggleCompareModel={handleToggleCompareModel}
        onChangeCompareModels={setCompareModels}
        customInstructions={customInstructions}
        onSaveCustomInstructions={handleSaveCustomInstructions}
        glassAccent={glassAccent}
        onChangeGlassAccent={setGlassAccent}
        onExportFullBackup={handleExportFullBackup}
        onExportChatsOnly={handleExportChatsOnly}
        onImportBackupFile={handleImportBackupFile}
        onNotifyStatus={showStatusToast}
        remoteBookmarks={remoteBookmarks}
        hasMoreBookmarks={hasMoreBookmarks}
        loadingBookmarks={loadingBookmarks}
        onLoadMoreBookmarks={handleLoadMoreBookmarks}
        onJumpToMessage={handleJumpToMessage}
        onToggleMessageBookmark={handleToggleMessageBookmark}
        onUpdateMessageTags={handleUpdateMessageTags}
        memories={memories}
        hasMoreMemories={hasMoreMemories}
        loadingMoreMemories={loadingMoreMemories}
        onLoadMoreMemories={handleLoadMoreMemories}
        onAddMemory={handleAddMemory}
        onUpdateMemory={handleUpdateMemory}
        onDeleteMemory={handleDeleteMemory}
        onExportMemories={handleExportMemories}
        onImportMemoriesFile={handleImportMemoriesFile}
        health={healthStatus}
        healthLoading={healthLoading}
        healthError={healthError}
        onRefreshHealth={fetchHealth}
      />
      </div>
    </MotionConfig>
  );
}
