import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Brain, Code2, Globe, Image as ImageIcon, Layers } from 'lucide-react';
import { MotionConfig } from 'motion/react';
import {
  buildFollowUpSuggestions,
  deriveChatTitle,
  detectPromptIntent,
  MODEL_CATALOG,
} from '../api/_lib/routing.js';
import { AmbientBackground } from './components/AmbientBackground';
import { AppLogo } from './components/AppLogo';
import { ArtifactDrawer } from './components/ArtifactDrawer';
import { BookmarksDrawer } from './components/BookmarksDrawer';
import { ChatAnalyticsModal } from './components/ChatAnalyticsModal';
import { ChatSettingsModal } from './components/ChatSettingsModal';
import { Composer } from './components/Composer';
import { Header } from './components/Header';
import { HealthModal } from './components/HealthModal';
import { MemoryDrawer } from './components/MemoryDrawer';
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
  createChatRecord,
  createId,
  deleteChatRecord,
  deleteMemoryRecord,
  deleteTemplateRecord,
  importBackupData,
  loadInitialCachedChats,
  LOCAL_USER_ID,
  migrateGuestChatsToUser,
  saveCustomInstructionsRecord,
  saveLastSignedInUid,
  subscribeChats,
  subscribeCustomInstructions,
  subscribeMemories,
  subscribeTemplates,
  updateChatRecord,
  updateMemoryRecord,
  updateTemplateRecord,
} from './services/storageService';
import type {
  Attachment,
  ChatMessage,
  ChatThread,
  CustomInstructionsSettings,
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
import { extractBookmarkedMessages, sanitizeTags } from './utils/tags';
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
    title: 'Architecture & Code Review',
    prompt: 'Write a clean TypeScript rate limiter using the token bucket algorithm with unit tests.',
    icon: Code2,
  },
  {
    title: 'Live Web Briefing',
    prompt: 'What are the latest major AI model releases and benchmarks this week?',
    icon: Globe,
  },
  {
    title: 'Multi-Model Council',
    prompt: 'Compare PostgreSQL vs Firestore for a multi-tenant SaaS analytics product.',
    icon: Layers,
  },
  {
    title: 'Generate Concept Art',
    prompt: 'Create an image of a minimalist architectural brutalist studio at night with warm interior tungsten light',
    icon: ImageIcon,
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
  const [memoryDrawerOpen, setMemoryDrawerOpen] = useState(false);
  const [bookmarksDrawerOpen, setBookmarksDrawerOpen] = useState(false);
  const [chatSettingsOpen, setChatSettingsOpen] = useState(false);
  const [chatAnalyticsOpen, setChatAnalyticsOpen] = useState(false);
  const [healthModalOpen, setHealthModalOpen] = useState(false);
  const [activeArtifact, setActiveArtifact] = useState<CodeArtifact | null>(null);
  const [draftInsert, setDraftInsert] = useState<{ text: string; nonce: number } | null>(null);

  const [healthStatus, setHealthStatus] = useState<HealthStatus | null>(null);
  const [healthLoading, setHealthLoading] = useState(false);
  const [healthError, setHealthError] = useState<string | null>(null);

  const [speakingMessageId, setSpeakingMessageId] = useState<string | null>(null);
  const [streamingMessageId, setStreamingMessageId] = useState<string | null>(null);
  const [highlightedMessageId, setHighlightedMessageId] = useState<string | null>(null);
  const [thinkingSteps, setThinkingSteps] = useState<string[]>([]);
  const [memoryToast, setMemoryToast] = useState<string | null>(null);
  const [showJumpToLatest, setShowJumpToLatest] = useState(false);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const scrollContainerRef = useRef<HTMLElement>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const abortReasonRef = useRef<'manual' | 'timeout' | null>(null);
  const migratedUidRef = useRef<string | null>(null);
  const preResearcherModeRef = useRef<IntelligenceMode | null>(null);
  const pendingScrollMessageIdRef = useRef<string | null>(null);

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

  // Subscribe to Chats, Memories & Templates (Firestore when signed in, localStorage fallback otherwise)
  useEffect(() => {
    if (!authReady) return;
    const uid = user?.uid || null;
    if (uid && migratedUidRef.current !== uid) {
      migratedUidRef.current = uid;
      void migrateGuestChatsToUser(uid);
    } else if (!uid) {
      migratedUidRef.current = null;
    }

    const unsubChats = subscribeChats(
      uid,
      (nextChats) => {
        setChats(nextChats);
      },
      () => {
        setAuthMessage((prev) => prev || 'Cloud sync paused. Showing locally cached chats.');
      }
    );
    const unsubMemories = subscribeMemories(uid, (nextMemories) => {
      setMemories(nextMemories);
    });
    const unsubTemplates = subscribeTemplates(uid, (nextTemplates) => {
      setTemplates(nextTemplates);
    });
    const unsubCustomInstructions = subscribeCustomInstructions(uid, (nextSettings) => {
      setCustomInstructions(nextSettings);
    });
    return () => {
      unsubChats();
      unsubMemories();
      unsubTemplates();
      unsubCustomInstructions();
    };
  }, [authReady, user?.uid]);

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
    () => extractBookmarkedMessages(chats).length,
    [chats]
  );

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

  const showMemorySavedToast = useCallback((count: number) => {
    setMemoryToast(count > 1 ? `${count} memories saved` : 'Memory saved');
    setTimeout(() => {
      setMemoryToast(null);
    }, 3200);
  }, []);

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
    await updateChatRecord(uid, chatId, { title });
  };

  const handleDeleteChat = async (chatId: string) => {
    const uid = user?.uid || null;
    setChats((prev) => prev.filter((c) => c.id !== chatId));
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
          if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
          return (b.updatedAt || 0) - (a.updatedAt || 0);
        })
    );
    await updateChatRecord(uid, chatId, { pinned: nextPinned });
  };

  const handleUpdateChatTags = async (chatId: string, nextTags: TagItem[]) => {
    const uid = user?.uid || null;
    const cleanTags = sanitizeTags(nextTags, 10);
    setChats((prev) =>
      prev.map((c) => (c.id === chatId ? { ...c, tags: cleanTags } : c))
    );
    await updateChatRecord(uid, chatId, { tags: cleanTags });
  };

  const handleToggleMessageBookmark = async (chatId: string, messageId: string) => {
    const uid = user?.uid || null;
    const targetChat = chats.find((c) => c.id === chatId);
    if (!targetChat) return;
    const nextMessages = targetChat.messages.map((m) =>
      m.id === messageId ? { ...m, bookmarked: !m.bookmarked } : m
    );
    setChats((prev) =>
      prev.map((c) => (c.id === chatId ? { ...c, messages: nextMessages } : c))
    );
    await updateChatRecord(uid, chatId, { messages: nextMessages });
  };

  const handleUpdateMessageTags = async (
    chatId: string,
    messageId: string,
    nextTags: TagItem[]
  ) => {
    const uid = user?.uid || null;
    const targetChat = chats.find((c) => c.id === chatId);
    if (!targetChat) return;
    const cleanTags = sanitizeTags(nextTags);
    const nextMessages = targetChat.messages.map((m) =>
      m.id === messageId
        ? { ...m, tags: cleanTags.length > 0 ? cleanTags : undefined }
        : m
    );
    setChats((prev) =>
      prev.map((c) => (c.id === chatId ? { ...c, messages: nextMessages } : c))
    );
    await updateChatRecord(uid, chatId, { messages: nextMessages });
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
          await updateChatRecord(uid, chatId, { messages: updatedMessagesForDb });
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
          setChats((prev) =>
            prev.map((c) =>
              c.id === targetChatId ? { ...c, messages: withImage, updatedAt: Date.now() } : c
            )
          );
          void updateChatRecord(uid, targetChatId, { messages: withImage }).catch(() => {});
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
          setChats((prev) =>
            prev.map((c) =>
              c.id === targetChatId ? { ...c, messages: withErr, updatedAt: Date.now() } : c
            )
          );
          void updateChatRecord(uid, targetChatId, { messages: withErr }).catch(() => {});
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
        setChats((prev) =>
          prev.map((c) =>
            c.id === targetChatId ? { ...c, messages: withErr, updatedAt: Date.now() } : c
          )
        );
        void updateChatRecord(uid, targetChatId, { messages: withErr }).catch(() => {});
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
    }, 32000);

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
      setChats((prev) =>
        prev
          .map((c) =>
            c.id === targetChatId
              ? { ...c, messages: updated, updatedAt: Date.now() }
              : c
          )
          .sort((a, b) => b.updatedAt - a.updatedAt)
      );
      if (res.ok && assistantMsg.content && !assistantMsg.compareResults?.length) {
        setStreamingMessageId(assistantMsg.id);
      }
      await updateChatRecord(uid, targetChatId, { messages: updated });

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
        setChats((prev) =>
          prev.map((c) =>
            c.id === targetChatId ? { ...c, messages: updated, updatedAt: Date.now() } : c
          )
        );
        await updateChatRecord(uid, targetChatId, { messages: updated });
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
        setChats((prev) =>
          prev.map((c) =>
            c.id === targetChatId ? { ...c, messages: updated, updatedAt: Date.now() } : c
          )
        );
        await updateChatRecord(uid, targetChatId, { messages: updated });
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

    if (!targetChatId) {
      targetChatId = createId('chat');
      const newChat: ChatThread = {
        id: targetChatId,
        userId: uid || LOCAL_USER_ID,
        title: initialTitle,
        messages: nextMessages,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };
      setChats((prev) => [newChat, ...prev]);
      setActiveChatId(targetChatId);
      void createChatRecord(uid, newChat).catch(() => {});
    } else {
      setChats((prev) =>
        prev
          .map((c) =>
            c.id === targetChatId
              ? { ...c, messages: nextMessages, updatedAt: Date.now() }
              : c
          )
          .sort((a, b) => b.updatedAt - a.updatedAt)
      );
      void updateChatRecord(uid, targetChatId, { messages: nextMessages }).catch(() => {});
    }

    if (intent.type !== 'image') {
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
    (msgId: string) => {
      if (activeChat?.id) {
        void handleToggleMessageBookmark(activeChat.id, msgId);
      }
    },
    [activeChat?.id, handleToggleMessageBookmark]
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

    setStreamingMessageId(null);
    setChats((prev) =>
      prev.map((c) =>
        c.id === activeChat.id ? { ...c, messages: baseMessages, updatedAt: Date.now() } : c
      )
    );
    void updateChatRecord(uid, activeChat.id, { messages: baseMessages }).catch(() => {});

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
    const lastUserMsg = activeChat.messages[userIdx];

    setStreamingMessageId(null);
    setChats((prev) =>
      prev.map((c) =>
        c.id === activeChat.id ? { ...c, messages: baseMessages, updatedAt: Date.now() } : c
      )
    );
    void updateChatRecord(uid, activeChat.id, { messages: baseMessages }).catch(() => {});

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
    if (!uid) {
      setTemplates((prev) => [saved, ...prev]);
    }
  };

  const handleUpdateTemplate = async (
    id: string,
    data: { title: string; content: string; category: TemplateCategory; tags?: TagItem[] }
  ) => {
    const uid = user?.uid || null;
    if (!uid) {
      setTemplates((prev) =>
        prev.map((t) => (t.id === id ? { ...t, ...data, updatedAt: Date.now() } : t))
      );
    }
    await updateTemplateRecord(uid, id, data);
  };

  const handleDeleteTemplate = async (id: string) => {
    const uid = user?.uid || null;
    if (!uid) {
      setTemplates((prev) => prev.filter((t) => t.id !== id));
    }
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
      subscribeChats(null, setChats);
      subscribeMemories(null, setMemories);
      subscribeTemplates(null, setTemplates);
      subscribeCustomInstructions(null, setCustomInstructions);
    }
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
        templates={templates}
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
        customInstructions={customInstructions}
        memoryCount={memories.length}
        bookmarkCount={bookmarkCount}
        onOpenBookmarks={() => setBookmarksDrawerOpen(true)}
        onOpenMemoryBank={() => setMemoryDrawerOpen(true)}
        onOpenChatSettings={() => setChatSettingsOpen(true)}
        onOpenChatAnalytics={() => setChatAnalyticsOpen(true)}
        onOpenHealthModal={() => {
          setHealthModalOpen(true);
          fetchHealth();
        }}
        healthStatus={healthStatus}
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
          onOpenChatSettings={() => setChatSettingsOpen(true)}
          onOpenChatAnalytics={() => setChatAnalyticsOpen(true)}
        />

        {/* Subtle Memory Saved Toast */}
        {memoryToast && (
          <div
            role="status"
            aria-live="polite"
            className="pointer-events-none fixed top-14 right-4 sm:right-6 z-30 flex items-center gap-2 px-3.5 py-2 rounded-full liquid-glass-pill text-xs font-medium text-zinc-100"
          >
            <Brain className="w-3.5 h-3.5" style={{ color: 'var(--glass-accent)' }} />
            <span>{memoryToast}</span>
          </div>
        )}

        {/* Main Chat Scroll Area */}
        <main
          ref={scrollContainerRef as React.RefObject<HTMLDivElement>}
          onScroll={handleMainScroll}
          className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-4 sm:px-6 lg:px-8 py-6 relative"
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
          {!activeChat || activeChat.messages.length === 0 ? (
            <div className="min-h-full max-w-2xl mx-auto flex flex-col justify-center items-center text-center py-6 space-y-8">
              <div className="space-y-4 flex flex-col items-center">
                <AppLogo
                  size="hero"
                  rounded="2xl"
                  animateLook={!isSending && !hasComposerDraft && (!activeChat || activeChat.messages.length === 0)}
                />
                <h2 className="text-3xl sm:text-4xl font-semibold tracking-tight font-display text-white text-balance">
                  What can we build or research today?
                </h2>
                <p className="text-sm sm:text-base text-zinc-400 max-w-lg leading-relaxed">
                  Multi-model routing across Gemini, Groq, OpenRouter, and Cloudflare with live web search and persistent memory.
                </p>
              </div>

              <div className="w-full grid grid-cols-1 sm:grid-cols-2 gap-3 text-left">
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
                      className="group rounded-2xl liquid-glass-pill px-4 py-3.5 space-y-1.5 text-left"
                    >
                      <div className="flex items-center gap-2 text-xs font-semibold text-zinc-100 group-hover:text-white">
                        <Icon
                          className="w-4 h-4 shrink-0 transition-transform duration-300 group-hover:scale-110"
                          style={{ color: 'var(--glass-accent)' }}
                        />
                        <span>{item.title}</span>
                      </div>
                      <p className="text-xs text-zinc-400 line-clamp-2 leading-relaxed">
                        {item.prompt}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
            <div
              className={`${
                hasCompareMessages ? 'max-w-6xl' : 'max-w-3xl'
              } mx-auto space-y-7 pb-4`}
            >
              {activeChat.messages.map((msg, idx) => (
                <MessageBubble
                  key={msg.id}
                  message={msg}
                  isLatestAssistant={
                    msg.role === 'assistant' && idx === activeChat.messages.length - 1
                  }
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
          onOpenChatSettings={() => setChatSettingsOpen(true)}
          draftInsert={draftInsert}
          onDraftChange={setHasComposerDraft}
        />
      </div>

      <ArtifactDrawer
        artifact={activeArtifact}
        onClose={() => setActiveArtifact(null)}
      />

      <BookmarksDrawer
        isOpen={bookmarksDrawerOpen}
        onClose={() => setBookmarksDrawerOpen(false)}
        chats={chats}
        onJumpToMessage={handleJumpToMessage}
        onToggleMessageBookmark={handleToggleMessageBookmark}
        onUpdateMessageTags={handleUpdateMessageTags}
      />

      <MemoryDrawer
        isOpen={memoryDrawerOpen}
        onClose={() => setMemoryDrawerOpen(false)}
        memories={memories}
        onAddMemory={handleAddMemory}
        onUpdateMemory={handleUpdateMemory}
        onDeleteMemory={handleDeleteMemory}
        onExportMemories={handleExportMemories}
        onImportMemoriesFile={handleImportMemoriesFile}
      />

      <ChatSettingsModal
        isOpen={chatSettingsOpen}
        onClose={() => setChatSettingsOpen(false)}
        chatCount={chats.length}
        memoryCount={memories.length}
        templateCount={templates.length}
        intelligenceMode={intelligenceMode}
        onChangeIntelligenceMode={handleManualModeChange}
        selectedModel={selectedModel}
        onChangeSelectedModel={setSelectedModel}
        compareModels={compareModels}
        onToggleCompareModel={handleToggleCompareModel}
        customInstructions={customInstructions}
        onSaveCustomInstructions={handleSaveCustomInstructions}
        glassAccent={glassAccent}
        onChangeGlassAccent={setGlassAccent}
        onExportFullBackup={handleExportFullBackup}
        onExportChatsOnly={handleExportChatsOnly}
        onImportBackupFile={handleImportBackupFile}
      />

      <HealthModal
        isOpen={healthModalOpen}
        onClose={() => setHealthModalOpen(false)}
        health={healthStatus}
        loading={healthLoading}
        error={healthError}
        onRefresh={fetchHealth}
      />

      <ChatAnalyticsModal
        isOpen={chatAnalyticsOpen}
        onClose={() => setChatAnalyticsOpen(false)}
        chats={chats}
        activeChatId={activeChatId}
      />
      </div>
    </MotionConfig>
  );
}
