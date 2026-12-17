import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  Bookmark,
  Building2,
  Check,
  CheckCircle2,
  Clock,
  CreditCard,
  Landmark,
  LayoutGrid,
  Loader2,
  LogIn,
  LogOut,
  MessageSquare,
  Pencil,
  Pin,
  Plus,
  RotateCcw,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Tag,
  Trash2,
  Wrench,
  X,
} from 'lucide-react';
import { MODEL_CATALOG } from '../../api/_lib/routing.js';
import type {
  ChatThread,
  CustomInstructionsSettings,
  FinancialToolAction,
  IntelligenceMode,
  PromptTemplate,
  TagColorId,
  TagItem,
  TemplateCategory,
} from '../types';
import {
  collectWorkspaceTags,
  filterChatsByTagAndQuery,
  getCombinedChatTags,
  getTagColorStyle,
  removeTagFromList,
  sanitizeTags,
  TAG_COLOR_LIST,
} from '../utils/tags';
import { filterTemplates } from '../utils/workspaceBackup';
import { AppLogo } from './AppLogo';
import { ConfirmDialog } from './ConfirmDialog';
import { TagBadge } from './TagBadge';
import { TagPickerPopover } from './TagPickerPopover';

interface SidebarProps {
  isOpen: boolean;
  desktopOpen: boolean;
  onClose: () => void;
  chats: ChatThread[];
  activeChatId: string | null;
  onSelectChat: (chatId: string) => void;
  onNewChat: () => void;
  onRenameChat: (chatId: string, title: string) => Promise<void> | void;
  onDeleteChat: (chatId: string) => Promise<void> | void;
  onTogglePinChat: (chatId: string) => Promise<void> | void;
  onUpdateChatTags: (chatId: string, tags: TagItem[]) => Promise<void> | void;
  hasMoreChats?: boolean;
  loadingMoreChats?: boolean;
  onLoadMoreChats?: () => void;
  templates: PromptTemplate[];
  hasMoreTemplates?: boolean;
  loadingMoreTemplates?: boolean;
  onLoadMoreTemplates?: () => void;
  onAddTemplate: (data: {
    title: string;
    content: string;
    category: TemplateCategory;
    tags?: TagItem[];
  }) => Promise<void>;
  onUpdateTemplate: (
    id: string,
    data: { title: string; content: string; category: TemplateCategory; tags?: TagItem[] }
  ) => Promise<void>;
  onDeleteTemplate: (id: string) => Promise<void>;
  onInsertTemplate: (content: string) => void;
  intelligenceMode: IntelligenceMode;
  onChangeIntelligenceMode: (mode: IntelligenceMode) => void;
  selectedModel: string;
  onChangeSelectedModel: (modelId: string) => void;
  compareModels: string[];
  onToggleCompareModel: (modelId: string) => void;
  onChangeCompareModels?: (modelIds: string[]) => void;
  onNotifyStatus?: (state: 'loading' | 'confirmed' | 'error', message: string) => void;
  onRunFinancialCommand?: (command: string) => void;
  financialRateLimit?: {
    freeTierDailyLimit: number;
    usedToday: number | null;
    remainingEstimated: number | null;
    resetsAt: string;
  } | null;
  customInstructions: CustomInstructionsSettings;
  onOpenChatSettings: () => void;
  user: {
    uid: string;
    displayName: string | null;
    email: string | null;
    photoURL: string | null;
  } | null;
  firebaseReady: boolean;
  onGoogleSignIn: () => void;
  onSignOut: () => void;
  authMessage: string | null;
}

const TEMPLATE_CATEGORIES: { value: TemplateCategory | 'all'; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'coding', label: 'Coding' },
  { value: 'research', label: 'Research' },
  { value: 'writing', label: 'Writing' },
  { value: 'general', label: 'General' },
];

const INTELLIGENCE_MODES: {
  value: IntelligenceMode;
  label: string;
  desc: string;
}[] = [
  { value: 'auto', label: 'Smart Auto', desc: 'Routes by task complexity' },
  { value: 'council', label: 'Council', desc: 'Parallel models + judge' },
  { value: 'compare', label: 'Compare', desc: '2–3 columns side-by-side' },
  { value: 'manual', label: 'Manual', desc: 'Lock one specific model' },
];

export function Sidebar({
  isOpen,
  desktopOpen,
  onClose,
  chats,
  activeChatId,
  onSelectChat,
  onNewChat,
  onRenameChat,
  onDeleteChat,
  onTogglePinChat,
  onUpdateChatTags,
  hasMoreChats = false,
  loadingMoreChats = false,
  onLoadMoreChats,
  templates,
  hasMoreTemplates = false,
  loadingMoreTemplates = false,
  onLoadMoreTemplates,
  onAddTemplate,
  onUpdateTemplate,
  onDeleteTemplate,
  onInsertTemplate,
  intelligenceMode,
  onChangeIntelligenceMode,
  selectedModel,
  onChangeSelectedModel,
  compareModels,
  onToggleCompareModel,
  onChangeCompareModels,
  onNotifyStatus,
  onRunFinancialCommand,
  financialRateLimit,
  customInstructions,
  onOpenChatSettings,
  user,
  firebaseReady,
  onGoogleSignIn,
  onSignOut,
  authMessage,
}: SidebarProps) {
  const [sidebarTab, setSidebarTab] = useState<'chats' | 'templates' | 'controls'>('chats');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedChatTag, setSelectedChatTag] = useState<string | 'all'>('all');
  const [selectedChatColor, setSelectedChatColor] = useState<TagColorId | 'all'>('all');
  const [chatTagPickerId, setChatTagPickerId] = useState<string | null>(null);
  const [editingChatId, setEditingChatId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState('');

  // Confirmation & loading states for destructive / persistent actions
  const [pendingDeleteChat, setPendingDeleteChat] = useState<ChatThread | null>(null);
  const [deletingChat, setDeletingChat] = useState(false);

  // Prompt Templates state
  const [templateQuery, setTemplateQuery] = useState('');
  const [templateCategory, setTemplateCategory] = useState<TemplateCategory | 'all'>('all');
  const [tplTagFilter, setTplTagFilter] = useState<string | 'all'>('all');
  const [showTemplateForm, setShowTemplateForm] = useState(false);
  const [editingTemplateId, setEditingTemplateId] = useState<string | null>(null);
  const [tplTitle, setTplTitle] = useState('');
  const [tplCategory, setTplCategory] = useState<TemplateCategory>('general');
  const [tplContent, setTplContent] = useState('');
  const [tplTags, setTplTags] = useState<TagItem[]>([]);
  const [tplTagPickerOpen, setTplTagPickerOpen] = useState(false);
  const [savingTpl, setSavingTpl] = useState(false);
  const [tplStatus, setTplStatus] = useState<string | null>(null);
  const [pendingDeleteTemplate, setPendingDeleteTemplate] = useState<PromptTemplate | null>(null);
  const [deletingTemplate, setDeletingTemplate] = useState(false);

  // Controls tab draft state (confirm before applying)
  const [draftMode, setDraftMode] = useState<IntelligenceMode>(intelligenceMode);
  const [draftModel, setDraftModel] = useState<string>(selectedModel);
  const [draftCompare, setDraftCompare] = useState<string[]>(compareModels);
  const [confirmControlsOpen, setConfirmControlsOpen] = useState(false);
  const [applyingControls, setApplyingControls] = useState(false);
  const [controlsStatus, setControlsStatus] = useState<string | null>(null);

  // Developer & Financial Tools quick runner state
  const [finAction, setFinAction] = useState<FinancialToolAction>('generate');
  const [finCount, setFinCount] = useState<number>(5);
  const [finFormat, setFinFormat] = useState<'json' | 'csv' | 'xml'>('json');
  const [finInput, setFinInput] = useState<string>('');

  const { builtFinancialCommand, finValidationError } = useMemo(() => {
    if (finAction === 'generate') {
      return {
        builtFinancialCommand: `/ccgen ${finCount} ${finFormat}`,
        finValidationError: null as string | null,
      };
    }
    const raw = finInput.trim();
    if (finAction === 'validate-card') {
      const cleaned = raw.replace(/[\s-]+/g, '');
      if (!raw) return { builtFinancialCommand: '', finValidationError: null };
      if (!/^\d+$/.test(cleaned)) {
        return {
          builtFinancialCommand: '',
          finValidationError: '400: Card number must contain only digits (12–19 digits).',
        };
      }
      if (cleaned.length < 12 || cleaned.length > 19) {
        return {
          builtFinancialCommand: '',
          finValidationError: `400: Enter 12–19 digits (${cleaned.length} entered).`,
        };
      }
      return { builtFinancialCommand: `/validatecc ${cleaned}`, finValidationError: null };
    }
    if (finAction === 'bin') {
      const cleaned = raw.replace(/[\s-]+/g, '');
      if (!raw) return { builtFinancialCommand: '', finValidationError: null };
      if (!/^\d+$/.test(cleaned)) {
        return {
          builtFinancialCommand: '',
          finValidationError: '400: BIN prefix must contain numeric digits (e.g. 411111).',
        };
      }
      if (cleaned.length < 6) {
        return {
          builtFinancialCommand: '',
          finValidationError: `400: BIN requires at least 6 digits (${cleaned.length}/6).`,
        };
      }
      return { builtFinancialCommand: `/bin ${cleaned.slice(0, 6)}`, finValidationError: null };
    }
    const cleanedIban = raw.replace(/\s+/g, '').toUpperCase();
    if (!raw) return { builtFinancialCommand: '', finValidationError: null };
    if (!/^[A-Z]{2}[0-9A-Z]{10,32}$/.test(cleanedIban)) {
      return {
        builtFinancialCommand: '',
        finValidationError:
          '400: IBAN must start with a 2-letter country code + 10–32 alphanumeric characters.',
      };
    }
    return { builtFinancialCommand: `/iban ${cleanedIban}`, finValidationError: null };
  }, [finAction, finCount, finFormat, finInput]);

  useEffect(() => {
    setDraftMode(intelligenceMode);
    setDraftModel(selectedModel);
    setDraftCompare(compareModels);
  }, [intelligenceMode, selectedModel, compareModels]);

  const workspaceTags = useMemo(() => collectWorkspaceTags(chats), [chats]);

  const filteredChats = useMemo(
    () =>
      filterChatsByTagAndQuery(
        chats,
        searchQuery,
        selectedChatTag,
        selectedChatColor
      ),
    [chats, searchQuery, selectedChatTag, selectedChatColor]
  );

  const templateTagsInUse = useMemo(() => {
    const all: TagItem[] = [];
    for (const tpl of templates) {
      if (tpl.tags?.length) all.push(...tpl.tags);
    }
    return sanitizeTags(all, 16);
  }, [templates]);

  const filteredTemplates = useMemo(() => {
    const base = filterTemplates(templates, templateQuery, templateCategory);
    if (tplTagFilter === 'all') return base;
    const key = tplTagFilter.toLowerCase();
    return base.filter((t) =>
      (t.tags || []).some((tag) => tag.label.toLowerCase() === key)
    );
  }, [templates, templateQuery, templateCategory, tplTagFilter]);



  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  const startRename = (chat: ChatThread) => {
    setEditingChatId(chat.id);
    setEditingTitle(chat.title);
  };

  const commitRename = (chatId: string) => {
    const trimmed = editingTitle.trim();
    if (trimmed) {
      onRenameChat(chatId, trimmed);
    }
    setEditingChatId(null);
  };

  const openNewTemplateForm = () => {
    setEditingTemplateId(null);
    setTplTitle('');
    setTplCategory('general');
    setTplContent('');
    setTplTags([]);
    setTplTagPickerOpen(false);
    setShowTemplateForm(true);
  };

  const openEditTemplateForm = (tpl: PromptTemplate) => {
    setEditingTemplateId(tpl.id);
    setTplTitle(tpl.title);
    setTplCategory(tpl.category);
    setTplContent(tpl.content);
    setTplTags(sanitizeTags(tpl.tags));
    setTplTagPickerOpen(false);
    setShowTemplateForm(true);
  };

  const handleSaveTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tplTitle.trim() || !tplContent.trim() || savingTpl) return;
    setSavingTpl(true);
    setTplStatus(null);
    onNotifyStatus?.('loading', editingTemplateId ? 'Updating template...' : 'Saving template...');
    try {
      if (editingTemplateId) {
        await onUpdateTemplate(editingTemplateId, {
          title: tplTitle.trim(),
          content: tplContent.trim(),
          category: tplCategory,
          tags: sanitizeTags(tplTags),
        });
        setTplStatus('Template updated & confirmed.');
        onNotifyStatus?.('confirmed', 'Template updated');
      } else {
        await onAddTemplate({
          title: tplTitle.trim(),
          content: tplContent.trim(),
          category: tplCategory,
          tags: sanitizeTags(tplTags),
        });
        setTplStatus('Template saved & confirmed.');
        onNotifyStatus?.('confirmed', 'Template saved');
      }
      setShowTemplateForm(false);
      setEditingTemplateId(null);
      setTplTitle('');
      setTplContent('');
      setTplTags([]);
      setTplTagPickerOpen(false);
      setTimeout(() => setTplStatus(null), 2600);
    } catch {
      onNotifyStatus?.('error', 'Failed to save template.');
    } finally {
      setSavingTpl(false);
    }
  };

  const handleConfirmDeleteChat = async () => {
    if (!pendingDeleteChat || deletingChat) return;
    setDeletingChat(true);
    onNotifyStatus?.('loading', 'Deleting chat...');
    try {
      await onDeleteChat(pendingDeleteChat.id);
      onNotifyStatus?.('confirmed', 'Chat deleted');
    } catch {
      onNotifyStatus?.('error', 'Failed to delete chat.');
    } finally {
      setDeletingChat(false);
      setPendingDeleteChat(null);
    }
  };

  const handleConfirmDeleteTemplate = async () => {
    if (!pendingDeleteTemplate || deletingTemplate) return;
    setDeletingTemplate(true);
    onNotifyStatus?.('loading', 'Deleting template...');
    try {
      await onDeleteTemplate(pendingDeleteTemplate.id);
      setTplStatus('Template deleted.');
      onNotifyStatus?.('confirmed', 'Template deleted');
      setTimeout(() => setTplStatus(null), 2600);
    } catch {
      onNotifyStatus?.('error', 'Failed to delete template.');
    } finally {
      setDeletingTemplate(false);
      setPendingDeleteTemplate(null);
    }
  };

  const controlsCompareDirty =
    draftCompare.length !== compareModels.length ||
    draftCompare.some((id, idx) => id !== compareModels[idx]);

  const controlsPendingList = useMemo(() => {
    const diffs: string[] = [];
    if (draftMode !== intelligenceMode) {
      const from = INTELLIGENCE_MODES.find((m) => m.value === intelligenceMode)?.label || intelligenceMode;
      const to = INTELLIGENCE_MODES.find((m) => m.value === draftMode)?.label || draftMode;
      diffs.push(`Intelligence Mode: ${from} → ${to}`);
    }
    if (draftModel !== selectedModel) {
      const from = MODEL_CATALOG.find((m) => m.id === selectedModel)?.label || selectedModel;
      const to = MODEL_CATALOG.find((m) => m.id === draftModel)?.label || draftModel;
      diffs.push(`Locked Model: ${from} → ${to}`);
    }
    if (controlsCompareDirty) {
      const labels = draftCompare.map((id) => MODEL_CATALOG.find((m) => m.id === id)?.label || id);
      diffs.push(`Compare Models: ${labels.join(', ')}`);
    }
    return diffs;
  }, [draftMode, intelligenceMode, draftModel, selectedModel, controlsCompareDirty, draftCompare]);

  const handleToggleDraftCompare = (modelId: string) => {
    setControlsStatus(null);
    setDraftCompare((prev) => {
      if (prev.includes(modelId)) {
        if (prev.length <= 2) return prev;
        return prev.filter((id) => id !== modelId);
      }
      if (prev.length >= 3) {
        return [...prev.slice(1), modelId];
      }
      return [...prev, modelId];
    });
  };

  const handleApplyConfirmedControls = async () => {
    setApplyingControls(true);
    onNotifyStatus?.('loading', 'Applying control changes...');
    try {
      if (draftMode !== intelligenceMode) {
        onChangeIntelligenceMode(draftMode);
      }
      if (draftModel !== selectedModel) {
        onChangeSelectedModel(draftModel);
      }
      if (controlsCompareDirty) {
        if (onChangeCompareModels) {
          onChangeCompareModels(draftCompare);
        } else {
          draftCompare
            .filter((id) => !compareModels.includes(id))
            .forEach((id) => onToggleCompareModel(id));
        }
      }
      setControlsStatus('Changes confirmed & active.');
      onNotifyStatus?.('confirmed', 'Routing controls confirmed');
      setTimeout(() => setControlsStatus(null), 2600);
    } finally {
      setApplyingControls(false);
      setConfirmControlsOpen(false);
    }
  };

  const sidebarBody = (
    <aside
      aria-label="Workspace navigation"
      className="w-[284px] max-w-[calc(100vw-3rem)] lg:max-w-full h-full max-h-dvh flex flex-col min-h-0 overflow-y-auto bg-gradient-to-b from-white/[0.05] to-white/[0.02] bg-[#080A10]/65 backdrop-blur-2xl backdrop-saturate-150 border-r border-white/[0.12] shadow-[inset_0_1px_1px_rgba(255,255,255,0.2),0_20px_50px_rgba(0,0,0,0.6)] select-none"
    >
      {/* Top Brand + New Chat + Section Tabs */}
      <div className="shrink-0 px-3.5 pt-4 pb-3 space-y-3 border-b border-white/[0.08]">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <AppLogo size="sm" rounded="xl" />
            <span className="text-[15px] font-bold tracking-tight font-display text-white whitespace-nowrap shrink-0">
              SPLENDID AI
            </span>
            <span className="px-2 py-0.5 rounded-full bg-white/[0.06] border border-white/[0.12] text-[10px] font-medium text-slate-300 whitespace-nowrap shrink-0">
              v2.5
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close navigation sidebar"
            className="lg:hidden w-8 h-8 rounded-full liquid-glass-pill flex items-center justify-center text-slate-300 hover:text-white shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <button
          type="button"
          onClick={() => {
            onNewChat();
            setSidebarTab('chats');
            onClose();
          }}
          style={{
            background:
              'linear-gradient(110deg, #8b5cf6 0%, #6366f1 48%, #22d3ee 100%)',
            boxShadow:
              'inset 0 1.5px 1px rgba(255,255,255,0.52), inset 0 -1px 3px rgba(0,0,0,0.22), 0 8px 26px -4px rgba(99,102,241,0.5)',
          }}
          className="relative w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-full border border-white/30 border-t-white/60 text-white text-sm font-semibold whitespace-nowrap overflow-hidden transition-all duration-200 hover:brightness-110 active:scale-[0.98]"
        >
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-4 top-0.5 h-2 rounded-full bg-gradient-to-b from-white/45 to-transparent"
          />
          <Sparkles className="w-4 h-4 shrink-0 relative z-10" />
          <span className="relative z-10">New Chat</span>
        </button>

        <div
          role="group"
          aria-label="Sidebar sections"
          className="grid grid-cols-3 gap-1 p-1 rounded-full bg-white/[0.04] border border-white/[0.12]"
        >
          <button
            type="button"
            aria-pressed={sidebarTab === 'chats'}
            onClick={() => setSidebarTab('chats')}
            className={`inline-flex items-center justify-center gap-1.5 px-2 py-1.5 text-[11px] font-medium rounded-full transition-all duration-300 whitespace-nowrap ${
              sidebarTab === 'chats'
                ? 'liquid-glass-pill-active text-white'
                : 'text-slate-400 hover:text-white hover:bg-white/[0.06]'
            }`}
          >
            <MessageSquare className="w-3.5 h-3.5 shrink-0" />
            <span>Chats</span>
          </button>
          <button
            type="button"
            aria-pressed={sidebarTab === 'templates'}
            onClick={() => setSidebarTab('templates')}
            className={`inline-flex items-center justify-center gap-1.5 px-2 py-1.5 text-[11px] font-medium rounded-full transition-all duration-300 whitespace-nowrap ${
              sidebarTab === 'templates'
                ? 'liquid-glass-pill-active text-white'
                : 'text-slate-400 hover:text-white hover:bg-white/[0.06]'
            }`}
          >
            <LayoutGrid className="w-3.5 h-3.5 shrink-0" />
            <span>Templates</span>
          </button>
          <button
            type="button"
            aria-pressed={sidebarTab === 'controls'}
            onClick={() => setSidebarTab('controls')}
            className={`inline-flex items-center justify-center gap-1.5 px-2 py-1.5 text-[11px] font-medium rounded-full transition-all duration-300 whitespace-nowrap ${
              sidebarTab === 'controls'
                ? 'liquid-glass-pill-active text-white'
                : 'text-slate-400 hover:text-white hover:bg-white/[0.06]'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
            <span>Controls</span>
          </button>
        </div>
      </div>

      {/* Middle Scrollable Region */}
      <div className="flex-1 min-h-[180px] overflow-y-auto overscroll-contain p-3 space-y-2.5">
        {sidebarTab === 'chats' && (
          <>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search chats..."
                aria-label="Search recent chats"
                className="w-full pl-8 pr-3 py-1.5 text-xs bg-white/[0.04] border border-white/[0.12] rounded-full text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-white/30 focus:bg-white/[0.07] transition-all"
              />
            </div>

            {(workspaceTags.length > 0 ||
              selectedChatTag !== 'all' ||
              selectedChatColor !== 'all') && (
              <div className="space-y-1.5 pt-0.5">
                <div className="flex items-center justify-between gap-1.5">
                  <span className="text-[10px] font-medium uppercase tracking-wider text-slate-400">
                    Filter by Tag & Color
                  </span>
                  {(selectedChatTag !== 'all' || selectedChatColor !== 'all') && (
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedChatTag('all');
                        setSelectedChatColor('all');
                      }}
                      className="text-[10px] text-slate-300 hover:text-white underline underline-offset-2"
                    >
                      Clear
                    </button>
                  )}
                </div>

                {/* Color filter dots */}
                <div className="flex items-center gap-1.5 flex-wrap">
                  <button
                    type="button"
                    aria-pressed={selectedChatColor === 'all' && selectedChatTag === 'all'}
                    onClick={() => {
                      setSelectedChatColor('all');
                      setSelectedChatTag('all');
                    }}
                    className={`px-2 py-0.5 rounded-full text-[10px] font-medium transition-all ${
                      selectedChatColor === 'all' && selectedChatTag === 'all'
                        ? 'liquid-glass-pill-active text-white'
                        : 'liquid-glass-pill text-slate-300 hover:text-white'
                    }`}
                  >
                    All
                  </button>
                  {TAG_COLOR_LIST.map((swatch) => {
                    const active = selectedChatColor === swatch.id;
                    return (
                      <button
                        key={swatch.id}
                        type="button"
                        aria-pressed={active}
                        aria-label={`Filter chats by ${swatch.label} color`}
                        onClick={() =>
                          setSelectedChatColor((prev) =>
                            prev === swatch.id ? 'all' : swatch.id
                          )
                        }
                        className={`w-4 h-4 rounded-full border transition-all flex items-center justify-center ${
                          active
                            ? 'border-white scale-115'
                            : 'border-white/25 opacity-75 hover:opacity-100'
                        }`}
                        style={{
                          backgroundColor: swatch.dotHex,
                          boxShadow: active ? `0 0 8px ${swatch.dotHex}` : 'none',
                        }}
                      >
                        {active && <Check className="w-2.5 h-2.5 text-slate-950 stroke-[3]" />}
                      </button>
                    );
                  })}
                </div>

                {/* Active Workspace Tag Pills */}
                {workspaceTags.length > 0 && (
                  <div className="flex flex-wrap gap-1">
                    {workspaceTags.map((tag) => (
                      <TagBadge
                        key={tag.id}
                        tag={tag}
                        active={
                          selectedChatTag !== 'all' &&
                          selectedChatTag.toLowerCase() === tag.label.toLowerCase()
                        }
                        onClick={() =>
                          setSelectedChatTag((prev) =>
                            prev !== 'all' && prev.toLowerCase() === tag.label.toLowerCase()
                              ? 'all'
                              : tag.label
                          )
                        }
                      />
                    ))}
                  </div>
                )}
              </div>
            )}

            <div className="px-1 pt-1 flex items-center justify-between text-xs text-slate-300">
              <div className="flex items-center gap-2">
                <span className="font-medium text-slate-300">Recent Chats</span>
                <span
                  aria-hidden="true"
                  className="w-1.5 h-1.5 rounded-full bg-slate-300/80"
                />
              </div>
              <span className="w-6 h-6 rounded-full liquid-glass-pill flex items-center justify-center text-[11px] font-mono tabular-nums text-slate-300">
                {filteredChats.length}
              </span>
            </div>

            {filteredChats.length === 0 ? (
              <p className="px-2 py-6 text-xs text-slate-500 text-center">
                {searchQuery || selectedChatTag !== 'all' || selectedChatColor !== 'all'
                  ? 'No matching chats found.'
                  : 'Start a conversation to save it here.'}
              </p>
            ) : (
              <div className="space-y-3">
                {(() => {
                  const pinnedList = filteredChats.filter((c) => c.pinned);
                  const unpinnedList = filteredChats.filter((c) => !c.pinned);

                  const renderChatRow = (chat: ChatThread) => {
                    const isActive = chat.id === activeChatId;
                    const isEditing = editingChatId === chat.id;
                    const isTagPickerOpen = chatTagPickerId === chat.id;
                    const combinedTags = getCombinedChatTags(chat);
                    const primaryColor = combinedTags[0]
                      ? getTagColorStyle(combinedTags[0].color)
                      : null;
                    const chatBookmarkCount =
                      typeof chat.bookmarkCount === 'number'
                        ? chat.bookmarkCount
                        : (chat.messages || []).filter((m) => m.bookmarked).length;

                    return (
                      <div key={chat.id} className="space-y-1">
                        <div
                          style={
                            primaryColor
                              ? {
                                  borderLeftWidth: '3px',
                                  borderLeftColor: primaryColor.dotHex,
                                }
                              : undefined
                          }
                          className={`group transition-all duration-200 border ${
                            isActive
                              ? 'rounded-2xl px-3 py-2.5 bg-white/[0.08] border-white/[0.2] border-t-white/30 text-white shadow-[inset_0_1px_1px_rgba(255,255,255,0.18),0_8px_24px_rgba(0,0,0,0.32)]'
                              : 'rounded-xl px-3 py-2 border-transparent text-slate-200 hover:bg-white/[0.06] hover:border-white/[0.1] hover:text-white'
                          }`}
                        >
                          {isEditing ? (
                            <form
                              className="flex items-center gap-1"
                              onSubmit={(e) => {
                                e.preventDefault();
                                commitRename(chat.id);
                              }}
                            >
                              <input
                                type="text"
                                value={editingTitle}
                                onChange={(e) => setEditingTitle(e.target.value)}
                                autoFocus
                                aria-label={`Rename chat ${chat.title}`}
                                onKeyDown={(e) => {
                                  if (e.key === 'Escape') setEditingChatId(null);
                                }}
                                className="flex-1 min-w-0 px-2 py-1 text-xs rounded bg-[#0B0D11] border border-blue-500 text-white focus:outline-none"
                              />
                              <button
                                type="submit"
                                aria-label={`Save title for ${chat.title}`}
                                className="p-1 text-emerald-400 hover:text-emerald-300"
                              >
                                <Check className="w-3.5 h-3.5" />
                              </button>
                            </form>
                          ) : (
                            <div className="space-y-1">
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => {
                                    onSelectChat(chat.id);
                                    onClose();
                                  }}
                                  className="flex-1 min-w-0 flex items-center gap-2.5 text-left py-0.5 text-[13px]"
                                >
                                  <MessageSquare
                                    className={`w-3.5 h-3.5 shrink-0 ${
                                      isActive ? 'text-slate-200' : 'text-slate-400'
                                    }`}
                                  />
                                  <span
                                    className={
                                      isActive
                                        ? 'line-clamp-2 font-medium leading-snug text-white'
                                        : 'truncate leading-snug text-slate-200'
                                    }
                                  >
                                    {chat.title}
                                  </span>
                                  {chatBookmarkCount > 0 && (
                                    <span
                                      title={`${chatBookmarkCount} bookmarked message${chatBookmarkCount === 1 ? '' : 's'}`}
                                      className="inline-flex items-center gap-0.5 text-[10px] font-mono text-slate-300 shrink-0"
                                    >
                                      <Bookmark
                                        className="w-2.5 h-2.5 fill-current"
                                        style={{ color: 'var(--glass-accent)' }}
                                      />
                                      <span>{chatBookmarkCount}</span>
                                    </span>
                                  )}
                                </button>
                                {!isActive && !isTagPickerOpen && (chat.pinned || chatBookmarkCount > 0) && (
                                  <span
                                    aria-hidden="true"
                                    className="w-1.5 h-1.5 rounded-full bg-slate-300/80 shrink-0 lg:group-hover:hidden"
                                  />
                                )}
                                <div
                                  className={`flex items-center gap-0.5 transition-opacity shrink-0 ${
                                    isActive || isTagPickerOpen
                                      ? 'opacity-100'
                                      : 'opacity-80 lg:opacity-0 lg:group-hover:opacity-100 focus-within:opacity-100'
                                  }`}
                                >
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setChatTagPickerId((prev) =>
                                        prev === chat.id ? null : chat.id
                                      )
                                    }
                                    aria-expanded={isTagPickerOpen}
                                    aria-label={`Tag '${chat.title}'`}
                                    className={`p-1 rounded transition-colors ${
                                      (chat.tags?.length || 0) > 0 || isTagPickerOpen
                                        ? 'text-white bg-white/10'
                                        : 'text-slate-400 hover:text-white hover:bg-white/10'
                                    }`}
                                  >
                                    <Tag
                                      className="w-3 h-3"
                                      style={
                                        (chat.tags?.length || 0) > 0
                                          ? { color: 'var(--glass-accent)' }
                                          : undefined
                                      }
                                    />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => onTogglePinChat(chat.id)}
                                    aria-label={
                                      chat.pinned ? `Unpin '${chat.title}'` : `Pin '${chat.title}'`
                                    }
                                    className={`p-1 rounded transition-colors ${
                                      chat.pinned
                                        ? 'text-blue-400 bg-blue-500/10'
                                        : 'text-slate-400 hover:text-white hover:bg-white/10'
                                    }`}
                                  >
                                    <Pin className="w-3 h-3" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => startRename(chat)}
                                    aria-label={`Rename '${chat.title}'`}
                                    className="p-1 rounded text-slate-400 hover:text-white hover:bg-white/10"
                                  >
                                    <Pencil className="w-3 h-3" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setPendingDeleteChat(chat)}
                                    aria-label={`Delete '${chat.title}'`}
                                    className="p-1 rounded text-slate-400 hover:text-red-400 hover:bg-white/10"
                                  >
                                    <Trash2 className="w-3 h-3" />
                                  </button>
                                </div>
                              </div>

                              {combinedTags.length > 0 && (
                                <div className="flex flex-wrap items-center gap-1 pl-5 pb-0.5">
                                  {combinedTags.slice(0, 3).map((tag) => (
                                    <TagBadge key={tag.id} tag={tag} />
                                  ))}
                                  {combinedTags.length > 3 && (
                                    <span className="text-[10px] font-mono text-slate-400 px-1">
                                      +{combinedTags.length - 3}
                                    </span>
                                  )}
                                </div>
                              )}
                            </div>
                          )}
                        </div>

                        {isTagPickerOpen && (
                          <TagPickerPopover
                            inline
                            tags={chat.tags || []}
                            maxTags={10}
                            title="Chat Tags"
                            onChange={(nextTags) => onUpdateChatTags(chat.id, nextTags)}
                            onClose={() => setChatTagPickerId(null)}
                          />
                        )}
                      </div>
                    );
                  };

                  return (
                    <>
                      {pinnedList.length > 0 && (
                        <div className="space-y-1">
                          <p className="px-1 text-[11px] font-semibold tracking-wider text-blue-400 uppercase">
                            Pinned
                          </p>
                          <div className="space-y-1">{pinnedList.map(renderChatRow)}</div>
                        </div>
                      )}
                      {unpinnedList.length > 0 && (
                        <div className="space-y-1">
                          {pinnedList.length > 0 && (
                            <p className="px-1 pt-2 text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
                              Recent
                            </p>
                          )}
                          <div className="space-y-1">{unpinnedList.map(renderChatRow)}</div>
                        </div>
                      )}
                      {hasMoreChats && onLoadMoreChats && (
                        <button
                          type="button"
                          disabled={loadingMoreChats}
                          onClick={onLoadMoreChats}
                          className="w-full inline-flex items-center justify-center gap-1.5 py-1.5 px-3 rounded-full liquid-glass-pill text-[11px] font-medium text-slate-300 hover:text-white disabled:opacity-50"
                        >
                          {loadingMoreChats && <Loader2 className="w-3 h-3 animate-spin" />}
                          <span>{loadingMoreChats ? 'Loading chats...' : 'Load older chats'}</span>
                        </button>
                      )}
                    </>
                  );
                })()}
              </div>
            )}
          </>
        )}

        {sidebarTab === 'templates' && (
          <>
            <div className="flex items-center gap-1.5">
              <div className="relative flex-1">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  value={templateQuery}
                  onChange={(e) => setTemplateQuery(e.target.value)}
                  placeholder="Filter templates..."
                  aria-label="Search prompt templates"
                  className="w-full pl-8 pr-2.5 py-1.5 text-xs bg-white/[0.04] border border-white/[0.12] rounded-full text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-white/30"
                />
              </div>
              <button
                type="button"
                onClick={openNewTemplateForm}
                aria-label="Create prompt template"
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full liquid-glass-pill text-xs font-medium text-white whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" style={{ color: 'var(--glass-accent)' }} />
                <span>Add</span>
              </button>
            </div>

            {tplStatus && (
              <div
                role="status"
                className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 text-[11px] text-emerald-300"
              >
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                <span>{tplStatus}</span>
              </div>
            )}

            <div className="flex flex-wrap gap-1">
              {TEMPLATE_CATEGORIES.map((cat) => {
                const active = templateCategory === cat.value;
                return (
                  <button
                    key={cat.value}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setTemplateCategory(cat.value)}
                    className={`px-2.5 py-1 text-[11px] font-medium rounded-full transition-all duration-300 whitespace-nowrap ${
                      active
                        ? 'liquid-glass-pill-active text-white'
                        : 'liquid-glass-pill text-slate-300 hover:text-white'
                    }`}
                  >
                    {cat.label}
                  </button>
                );
              })}
            </div>

            {templateTagsInUse.length > 0 && (
              <div className="flex flex-wrap gap-1 pt-0.5">
                <button
                  type="button"
                  aria-pressed={tplTagFilter === 'all'}
                  onClick={() => setTplTagFilter('all')}
                  className={`px-2 py-0.5 text-[10px] font-medium rounded-full transition-all ${
                    tplTagFilter === 'all'
                      ? 'liquid-glass-pill-active text-white'
                      : 'liquid-glass-pill text-slate-300 hover:text-white'
                  }`}
                >
                  All Tags
                </button>
                {templateTagsInUse.map((tag) => (
                  <TagBadge
                    key={tag.id}
                    tag={tag}
                    active={
                      tplTagFilter !== 'all' &&
                      tplTagFilter.toLowerCase() === tag.label.toLowerCase()
                    }
                    onClick={() =>
                      setTplTagFilter((prev) =>
                        prev !== 'all' && prev.toLowerCase() === tag.label.toLowerCase()
                          ? 'all'
                          : tag.label
                      )
                    }
                  />
                ))}
              </div>
            )}

            {showTemplateForm && (
              <form
                onSubmit={handleSaveTemplate}
                className="rounded-2xl liquid-glass p-3 space-y-2"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-white">
                    {editingTemplateId ? 'Edit Template' : 'New Prompt Template'}
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowTemplateForm(false)}
                    aria-label="Cancel template form"
                    className="p-1 text-slate-400 hover:text-white"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
                <input
                  type="text"
                  required
                  maxLength={120}
                  value={tplTitle}
                  onChange={(e) => setTplTitle(e.target.value)}
                  placeholder="Template title"
                  aria-label="Template title"
                  className="w-full px-2.5 py-1.5 text-xs rounded-xl bg-black/30 border border-white/[0.12] text-white placeholder:text-slate-500 focus:outline-none focus:border-white/30"
                />
                <select
                  value={tplCategory}
                  onChange={(e) => setTplCategory(e.target.value as TemplateCategory)}
                  aria-label="Template category"
                  className="w-full px-2.5 py-1.5 text-xs rounded-xl bg-[#0D1017] border border-white/[0.12] text-slate-200 focus:outline-none focus:border-white/30"
                >
                  <option value="coding">Coding</option>
                  <option value="research">Research</option>
                  <option value="writing">Writing</option>
                  <option value="general">General</option>
                </select>
                <textarea
                  rows={3}
                  required
                  maxLength={4000}
                  value={tplContent}
                  onChange={(e) => setTplContent(e.target.value)}
                  placeholder="Write reusable prompt snippet..."
                  aria-label="Template prompt snippet"
                  className="w-full px-2.5 py-1.5 text-xs rounded-xl bg-black/30 border border-white/[0.12] text-white placeholder:text-slate-500 focus:outline-none focus:border-white/30 resize-none"
                />
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] text-slate-400">Color Tags</span>
                    <button
                      type="button"
                      onClick={() => setTplTagPickerOpen((prev) => !prev)}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full liquid-glass-pill text-[10px] font-medium text-white"
                    >
                      <Tag className="w-2.5 h-2.5" style={{ color: 'var(--glass-accent)' }} />
                      <span>{tplTagPickerOpen ? 'Done' : 'Add Tags'}</span>
                    </button>
                  </div>
                  {tplTags.length > 0 && (
                    <div className="flex flex-wrap gap-1">
                      {tplTags.map((tag) => (
                        <TagBadge
                          key={tag.id}
                          tag={tag}
                          onRemove={() => setTplTags((prev) => removeTagFromList(prev, tag.label))}
                        />
                      ))}
                    </div>
                  )}
                  {tplTagPickerOpen && (
                    <TagPickerPopover
                      inline
                      tags={tplTags}
                      title="Template Tags"
                      onChange={setTplTags}
                      onClose={() => setTplTagPickerOpen(false)}
                    />
                  )}
                </div>
                <button
                  type="submit"
                  disabled={!tplTitle.trim() || !tplContent.trim() || savingTpl}
                  className="w-full inline-flex items-center justify-center gap-1.5 py-1.5 rounded-xl liquid-drop-btn disabled:opacity-40 text-xs font-medium text-white"
                >
                  {savingTpl && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>
                    {savingTpl ? 'Saving...' : editingTemplateId ? 'Update Template' : 'Save Template'}
                  </span>
                </button>
              </form>
            )}

            {filteredTemplates.length === 0 ? (
              <div className="px-2 py-8 text-center space-y-2">
                <Bookmark className="w-6 h-6 text-slate-600 mx-auto" />
                <p className="text-xs text-slate-400">
                  {templateQuery || templateCategory !== 'all' || tplTagFilter !== 'all'
                    ? 'No templates match your filter.'
                    : 'Save reusable prompts to insert them in one click.'}
                </p>
              </div>
            ) : (
              <div className="space-y-2">
                {filteredTemplates.map((tpl) => {
                  const tplPrimary = tpl.tags?.[0]
                    ? getTagColorStyle(tpl.tags[0].color)
                    : null;
                  return (
                    <div
                      key={tpl.id}
                      style={
                        tplPrimary
                          ? {
                              borderLeftWidth: '3px',
                              borderLeftColor: tplPrimary.dotHex,
                            }
                          : undefined
                      }
                      className="rounded-2xl liquid-glass p-3 space-y-2"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-white truncate">{tpl.title}</p>
                          <p className="text-[11px] text-slate-400 capitalize">{tpl.category}</p>
                        </div>
                        <div className="flex items-center gap-0.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => openEditTemplateForm(tpl)}
                            aria-label={`Edit template '${tpl.title}'`}
                            className="p-1 rounded text-slate-400 hover:text-white hover:bg-white/10"
                          >
                            <Pencil className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setPendingDeleteTemplate(tpl)}
                            aria-label={`Delete template '${tpl.title}'`}
                            className="p-1 rounded text-slate-400 hover:text-red-400 hover:bg-white/10"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                      {tpl.tags && tpl.tags.length > 0 && (
                        <div className="flex flex-wrap gap-1">
                          {tpl.tags.map((tag) => (
                            <TagBadge key={tag.id} tag={tag} />
                          ))}
                        </div>
                      )}
                      <p className="text-xs text-slate-300 line-clamp-2 leading-relaxed">
                        {tpl.content}
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          onInsertTemplate(tpl.content);
                          onClose();
                        }}
                        aria-label={`Insert template '${tpl.title}'`}
                        className="w-full inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-full liquid-glass-pill text-xs font-medium text-white whitespace-nowrap"
                      >
                        <ArrowUpRight className="w-3.5 h-3.5" style={{ color: 'var(--glass-accent)' }} />
                        <span>Insert into Prompt</span>
                      </button>
                    </div>
                  );
                })}
                {hasMoreTemplates && onLoadMoreTemplates && (
                  <button
                    type="button"
                    disabled={loadingMoreTemplates}
                    onClick={onLoadMoreTemplates}
                    className="w-full inline-flex items-center justify-center gap-1.5 py-1.5 px-3 rounded-full liquid-glass-pill text-[11px] font-medium text-slate-300 hover:text-white disabled:opacity-50"
                  >
                    {loadingMoreTemplates && <Loader2 className="w-3 h-3 animate-spin" />}
                    <span>
                      {loadingMoreTemplates ? 'Loading templates...' : 'Load more templates'}
                    </span>
                  </button>
                )}
              </div>
            )}
          </>
        )}

        {sidebarTab === 'controls' && (
          <div className="space-y-4 py-1">
            {/* Intelligence Mode */}
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-medium text-slate-300">
                  <SlidersHorizontal className="w-3.5 h-3.5" style={{ color: 'var(--glass-accent)' }} />
                  <span>Intelligence Mode</span>
                </div>
                {controlsPendingList.length > 0 && (
                  <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-amber-500/15 border border-amber-400/30 text-amber-200">
                    Pending
                  </span>
                )}
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {INTELLIGENCE_MODES.map((m) => {
                  const active = draftMode === m.value;
                  return (
                    <button
                      key={m.value}
                      type="button"
                      aria-pressed={active}
                      onClick={() => {
                        setDraftMode(m.value);
                        setControlsStatus(null);
                      }}
                      className={`text-left p-2.5 rounded-2xl transition-all duration-300 ${
                        active
                          ? 'liquid-glass-pill-active text-white'
                          : 'liquid-glass-pill text-slate-200'
                      }`}
                    >
                      <p className="text-xs font-medium">{m.label}</p>
                      <p className="text-[11px] text-slate-400 leading-snug mt-0.5">{m.desc}</p>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Manual Model Picker */}
            {draftMode === 'manual' && (
              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-slate-300">Locked Model</span>
                <select
                  value={draftModel}
                  onChange={(e) => {
                    setDraftModel(e.target.value);
                    setControlsStatus(null);
                  }}
                  aria-label="Sidebar model selector"
                  className="w-full px-2.5 py-2 text-xs rounded-xl bg-[#0D1017] border border-white/[0.12] text-slate-100 focus:outline-none focus:border-white/30"
                >
                  {MODEL_CATALOG.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </label>
            )}

            {/* Compare Models Selector */}
            {draftMode === 'compare' && (
              <div className="space-y-1.5">
                <span className="text-xs font-medium text-slate-300">
                  Compare Models ({draftCompare.length}/3)
                </span>
                <div className="space-y-1.5">
                  {MODEL_CATALOG.map((m) => {
                    const selected = draftCompare.includes(m.id);
                    return (
                      <button
                        key={m.id}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => handleToggleDraftCompare(m.id)}
                        className={`w-full flex items-center justify-between gap-2 px-3 py-1.5 text-xs rounded-full transition-all duration-300 ${
                          selected
                            ? 'liquid-glass-pill-active text-white'
                            : 'liquid-glass-pill text-slate-300 hover:text-white'
                        }`}
                      >
                        <span className="truncate">{m.label}</span>
                        {selected && (
                          <Check className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--glass-accent)' }} />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Pending Changes Confirmation Bar & Status inside Controls */}
            {controlsPendingList.length > 0 && (
              <div className="rounded-2xl border border-amber-400/25 bg-amber-500/[0.08] p-2.5 space-y-2">
                <div className="flex items-center gap-1.5 text-[11px] font-medium text-amber-200">
                  <Clock className="w-3.5 h-3.5 shrink-0" />
                  <span>Confirm changes before applying</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={applyingControls}
                    onClick={() => {
                      setDraftMode(intelligenceMode);
                      setDraftModel(selectedModel);
                      setDraftCompare(compareModels);
                    }}
                    className="flex-1 inline-flex items-center justify-center gap-1 py-1.5 px-2.5 rounded-full liquid-glass-pill text-[11px] font-medium text-slate-200 hover:text-white disabled:opacity-40"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>Discard</span>
                  </button>
                  <button
                    type="button"
                    disabled={applyingControls}
                    onClick={() => setConfirmControlsOpen(true)}
                    className="flex-1 inline-flex items-center justify-center gap-1 py-1.5 px-2.5 rounded-full liquid-drop-btn text-[11px] font-semibold text-white disabled:opacity-50"
                  >
                    {applyingControls ? (
                      <Loader2 className="w-3 h-3 animate-spin" />
                    ) : (
                      <CheckCircle2 className="w-3 h-3" />
                    )}
                    <span>Confirm</span>
                  </button>
                </div>
              </div>
            )}

            {controlsStatus && (
              <div
                role="status"
                className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 text-[11px] text-emerald-300"
              >
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                <span>{controlsStatus}</span>
              </div>
            )}

            {/* Global Custom Instructions Shortcut */}
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2 text-xs font-medium text-slate-300">
                <span className="inline-flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5" style={{ color: 'var(--glass-accent)' }} />
                  <span>Custom Instructions</span>
                </span>
                <span className="text-[11px] text-slate-400">
                  {customInstructions.content
                    ? customInstructions.enabled
                      ? 'Active'
                      : 'Paused'
                    : 'Not set'}
                </span>
              </div>
              {customInstructions.content && (
                <p className="px-2.5 py-2 rounded-xl bg-white/[0.04] border border-white/[0.1] text-[11px] text-slate-300 line-clamp-2 leading-relaxed">
                  {customInstructions.content}
                </p>
              )}
              <button
                type="button"
                onClick={() => {
                  onOpenChatSettings();
                  onClose();
                }}
                className="w-full py-2 px-3 rounded-full liquid-glass-pill text-xs font-medium text-slate-100"
              >
                {customInstructions.content
                  ? 'Edit Custom Instructions'
                  : 'Set Custom Instructions'}
              </button>
            </div>

            {/* Developer & Financial Tools */}
            <div className="rounded-2xl liquid-glass p-3 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-white">
                  <Wrench className="w-3.5 h-3.5" style={{ color: 'var(--glass-accent-soft)' }} />
                  <span>Developer & Financial Tools</span>
                </span>
                <span className="text-[10px] font-mono text-slate-400">Proxy</span>
              </div>

              <div className="grid grid-cols-2 gap-1.5">
                {[
                  { id: 'generate' as const, label: 'Card Gen', icon: CreditCard },
                  { id: 'validate-card' as const, label: 'Luhn Check', icon: ShieldCheck },
                  { id: 'bin' as const, label: 'BIN Lookup', icon: Building2 },
                  { id: 'validate-iban' as const, label: 'IBAN Check', icon: Landmark },
                ].map((tool) => {
                  const ToolIcon = tool.icon;
                  const active = finAction === tool.id;
                  return (
                    <button
                      key={tool.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => {
                        setFinAction(tool.id);
                        setFinInput('');
                      }}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-[11px] font-medium transition-all ${
                        active
                          ? 'liquid-glass-pill-active text-white'
                          : 'liquid-glass-pill text-slate-300 hover:text-white'
                      }`}
                    >
                      <ToolIcon
                        className="w-3 h-3 shrink-0"
                        style={active ? { color: 'var(--glass-accent-soft)' } : undefined}
                      />
                      <span className="truncate">{tool.label}</span>
                    </button>
                  );
                })}
              </div>

              {finAction === 'generate' ? (
                <div className="grid grid-cols-2 gap-1.5">
                  <label className="space-y-1">
                    <span className="text-[10px] text-slate-400">Count (1–10)</span>
                    <select
                      value={finCount}
                      onChange={(e) => setFinCount(Number(e.target.value))}
                      aria-label="Test card count"
                      className="w-full px-2.5 py-1.5 text-xs rounded-xl bg-[#0D1017] border border-white/[0.12] text-slate-100 focus:outline-none focus:border-white/30"
                    >
                      {[1, 2, 3, 5, 8, 10].map((n) => (
                        <option key={n} value={n}>
                          {n} {n === 1 ? 'card' : 'cards'}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="space-y-1">
                    <span className="text-[10px] text-slate-400">Format</span>
                    <select
                      value={finFormat}
                      onChange={(e) => setFinFormat(e.target.value as 'json' | 'csv' | 'xml')}
                      aria-label="Output format"
                      className="w-full px-2.5 py-1.5 text-xs rounded-xl bg-[#0D1017] border border-white/[0.12] text-slate-100 focus:outline-none focus:border-white/30"
                    >
                      <option value="json">JSON</option>
                      <option value="csv">CSV</option>
                      <option value="xml">XML</option>
                    </select>
                  </label>
                </div>
              ) : (
                <div className="space-y-1.5">
                  <input
                    type="text"
                    value={finInput}
                    onChange={(e) => setFinInput(e.target.value)}
                    placeholder={
                      finAction === 'validate-card'
                        ? 'Card number (e.g. 4111111111111111)'
                        : finAction === 'bin'
                        ? '6-digit BIN (e.g. 411111)'
                        : 'IBAN (e.g. GB82WEST12345698765432)'
                    }
                    aria-label="Financial tool input"
                    aria-invalid={Boolean(finValidationError)}
                    className={`w-full px-2.5 py-1.5 text-xs font-mono rounded-xl bg-black/30 border text-slate-100 placeholder:text-slate-500 focus:outline-none ${
                      finValidationError
                        ? 'border-amber-400/50 focus:border-amber-400'
                        : 'border-white/[0.12] focus:border-white/30'
                    }`}
                  />
                  {finValidationError && (
                    <p
                      role="alert"
                      className="flex items-start gap-1.5 text-[10px] text-amber-300 leading-snug px-1"
                    >
                      <AlertTriangle className="w-3 h-3 shrink-0 mt-0.5" />
                      <span>{finValidationError}</span>
                    </p>
                  )}
                </div>
              )}

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={!builtFinancialCommand || !onRunFinancialCommand}
                  onClick={() => {
                    if (!builtFinancialCommand || !onRunFinancialCommand) return;
                    onRunFinancialCommand(builtFinancialCommand);
                    onClose();
                  }}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 py-1.5 px-3 rounded-full liquid-drop-btn text-[11px] font-semibold text-white disabled:opacity-40"
                >
                  <ArrowUpRight className="w-3.5 h-3.5" />
                  <span>Run in Chat</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const snippet =
                      builtFinancialCommand ||
                      (finAction === 'validate-card'
                        ? '/validatecc 4111111111111111'
                        : finAction === 'bin'
                        ? '/bin 411111'
                        : finAction === 'validate-iban'
                        ? '/iban GB82WEST12345698765432'
                        : '/ccgen 5 json');
                    onInsertTemplate(snippet);
                    onClose();
                  }}
                  className="px-2.5 py-1.5 rounded-full liquid-glass-pill text-[11px] font-medium text-slate-200 hover:text-white"
                  title="Insert command into prompt"
                >
                  Insert
                </button>
              </div>
              <div className="space-y-1 pt-0.5 border-t border-white/[0.08]">
                <p className="text-[10px] text-slate-400 leading-relaxed">
                  Commands: <code className="text-slate-300 font-mono">/ccgen</code>,{' '}
                  <code className="text-slate-300 font-mono">/validatecc</code>,{' '}
                  <code className="text-slate-300 font-mono">/bin</code>,{' '}
                  <code className="text-slate-300 font-mono">/iban</code>
                </p>
                <p className="text-[10px] text-slate-400 flex items-center justify-between gap-2">
                  <span>
                    {financialRateLimit && financialRateLimit.remainingEstimated !== null
                      ? `Remaining today: ${financialRateLimit.remainingEstimated}/${financialRateLimit.freeTierDailyLimit}`
                      : 'Free Tier: 50 queries/day'}
                  </span>
                  <span className="text-slate-500">Resets midnight</span>
                </p>
              </div>
            </div>

            {/* Automatic Intent Routing Note */}
            <p className="px-1 text-[11px] text-slate-400 leading-relaxed">
              Live web search and image generation are detected automatically by AI from your prompt—no manual toggles required.
            </p>
          </div>
        )}
      </div>

      {/* Bottom User Profile & Storage Status Footer */}
      <div className="shrink-0 p-3 border-t border-white/[0.1] bg-white/[0.02]">
        {user ? (
          <div className="flex items-center justify-between gap-2 px-1.5 py-0.5">
            <div className="flex items-center gap-2.5 min-w-0">
              {user.photoURL ? (
                <img
                  src={user.photoURL}
                  alt={user.displayName || 'User avatar'}
                  referrerPolicy="no-referrer"
                  className="w-7 h-7 rounded-full border border-white/20 shrink-0"
                />
              ) : (
                <div className="w-7 h-7 rounded-full liquid-sparkle-emblem flex items-center justify-center text-xs font-semibold text-white shrink-0">
                  {(user.displayName || user.email || 'U')[0].toUpperCase()}
                </div>
              )}
              <div className="min-w-0">
                <p className="text-xs font-medium text-white truncate">
                  {user.displayName || 'Google User'}
                </p>
                <p className="text-[11px] text-slate-400 truncate">
                  Firestore Synced
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onSignOut}
              aria-label="Sign out"
              className="p-1.5 rounded-xl text-slate-400 hover:text-white hover:bg-white/[0.1] shrink-0 transition-colors"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        ) : (
          <div className="space-y-1.5">
            <div className="px-2 flex items-center justify-between text-[11px] text-slate-400">
              <span>Storage Mode</span>
              <span className="text-slate-300">Local Fallback</span>
            </div>
            <button
              type="button"
              onClick={onGoogleSignIn}
              className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-full liquid-glass-pill text-xs font-medium text-slate-100 whitespace-nowrap"
            >
              <LogIn className="w-3.5 h-3.5" style={{ color: 'var(--glass-accent)' }} />
              <span>
                {firebaseReady ? 'Sign in with Google' : 'Connect Google Auth'}
              </span>
            </button>
            {authMessage && (
              <p className="px-2 text-[11px] text-amber-300 leading-snug">
                {authMessage}
              </p>
            )}
          </div>
        )}
      </div>
    </aside>
  );

  return (
    <>
      {/* Desktop Collapsible Sidebar with smooth cubic-bezier slide */}
      <div
        data-open={desktopOpen ? 'true' : 'false'}
        aria-hidden={!desktopOpen}
        className={`hidden lg:block h-dvh shrink-0 overflow-hidden sidebar-desktop-shell ${
          desktopOpen
            ? 'lg:w-[284px] visible pointer-events-auto'
            : 'lg:w-0 invisible pointer-events-none'
        }`}
      >
        <div
          className={`w-[284px] h-full sidebar-slide-panel ${
            desktopOpen
              ? 'translate-x-0 opacity-100'
              : '-translate-x-full opacity-0'
          }`}
        >
          {sidebarBody}
        </div>
      </div>

      {/* Mobile Slide-Over Drawer with smooth cubic-bezier slide & backdrop fade */}
      <div
        data-open={isOpen ? 'true' : 'false'}
        aria-hidden={!isOpen}
        className={`fixed inset-0 z-50 lg:hidden flex sidebar-mobile-shell ${
          isOpen
            ? 'visible pointer-events-auto'
            : 'invisible pointer-events-none'
        }`}
      >
        <div
          className={`fixed inset-0 bg-black/65 backdrop-blur-xs sidebar-mobile-backdrop ${
            isOpen ? 'opacity-100' : 'opacity-0'
          }`}
          onClick={onClose}
          aria-hidden="true"
        />
        <div
          className={`relative z-10 h-dvh max-h-dvh sidebar-slide-panel ${
            isOpen
              ? 'translate-x-0 opacity-100'
              : '-translate-x-full opacity-0'
          }`}
        >
          {sidebarBody}
        </div>
      </div>
      <ConfirmDialog
        isOpen={pendingDeleteChat !== null}
        title="Delete Conversation?"
        description="This chat thread and all of its messages will be permanently deleted."
        details={pendingDeleteChat ? [pendingDeleteChat.title] : undefined}
        variant="danger"
        confirmLabel="Delete Chat"
        loadingLabel="Deleting..."
        loading={deletingChat}
        onConfirm={handleConfirmDeleteChat}
        onCancel={() => setPendingDeleteChat(null)}
      />

      <ConfirmDialog
        isOpen={pendingDeleteTemplate !== null}
        title="Delete Prompt Template?"
        description="This saved prompt template will be permanently removed."
        details={
          pendingDeleteTemplate
            ? [
                `${pendingDeleteTemplate.title} (${pendingDeleteTemplate.category})`,
              ]
            : undefined
        }
        variant="danger"
        confirmLabel="Delete Template"
        loadingLabel="Deleting..."
        loading={deletingTemplate}
        onConfirm={handleConfirmDeleteTemplate}
        onCancel={() => setPendingDeleteTemplate(null)}
      />

      <ConfirmDialog
        isOpen={confirmControlsOpen}
        title="Confirm Routing Changes"
        description="Apply the following model routing changes to your active workspace?"
        details={controlsPendingList}
        confirmLabel="Confirm & Apply"
        loadingLabel="Applying..."
        loading={applyingControls}
        onConfirm={handleApplyConfirmedControls}
        onCancel={() => setConfirmControlsOpen(false)}
      />
    </>
  );
}
