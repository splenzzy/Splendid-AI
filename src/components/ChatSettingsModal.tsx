import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  BarChart3,
  Bookmark,
  Brain,
  Check,
  CheckCircle2,
  Clock,
  Download,
  FileJson,
  Globe,
  Link2,
  Loader2,
  Palette,
  RotateCcw,
  Save,
  Settings,
  SlidersHorizontal,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import { MODEL_CATALOG } from '../../api/_lib/routing.js';
import type {
  ChatThread,
  CustomInstructionsSettings,
  GlassAccentId,
  HealthStatus,
  IntelligenceMode,
  MemoryCategory,
  MemoryItem,
  TagItem,
} from '../types';
import type { BookmarkedMessageEntry } from '../utils/tags';
import { GLASS_ACCENT_LIST } from '../utils/themeAccent';
import { getClientUrlPrefix } from '../utils/urlPrefix';
import { parseAndValidateBackup, type ParsedBackupResult } from '../utils/workspaceBackup';
import { BookmarksContent } from './BookmarksDrawer';
import { ChatAnalyticsContent } from './ChatAnalyticsModal';
import { ConfirmDialog } from './ConfirmDialog';
import { HealthStatusContent } from './HealthModal';
import { MemoryBankContent } from './MemoryDrawer';
import { PWAInstallButton } from './PWAInstallButton';

export type SettingsTabId = 'general' | 'bookmarks' | 'memories' | 'analytics' | 'health';
export type StatusNotificationFn = (
  state: 'loading' | 'confirmed' | 'error',
  message: string
) => void;

interface ChatSettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  activeTab?: SettingsTabId;
  onTabChange?: (tab: SettingsTabId) => void;
  chats: ChatThread[];
  activeChatId: string | null;
  chatCount: number;
  memoryCount: number;
  bookmarkCount: number;
  templateCount: number;
  intelligenceMode: IntelligenceMode;
  onChangeIntelligenceMode: (mode: IntelligenceMode) => void;
  selectedModel: string;
  onChangeSelectedModel: (modelId: string) => void;
  compareModels: string[];
  onToggleCompareModel: (modelId: string) => void;
  onChangeCompareModels?: (modelIds: string[]) => void;
  customInstructions: CustomInstructionsSettings;
  onSaveCustomInstructions: (settings: {
    content: string;
    enabled: boolean;
  }) => Promise<void>;
  glassAccent: GlassAccentId;
  onChangeGlassAccent: (accent: GlassAccentId) => void;
  onExportFullBackup: () => void;
  onExportChatsOnly: () => void;
  onImportBackupFile: (
    rawJson: string
  ) => Promise<{ importedChats: number; importedMemories: number; importedTemplates: number }>;
  onNotifyStatus?: StatusNotificationFn;
  // Bookmarks props
  remoteBookmarks?: BookmarkedMessageEntry[];
  hasMoreBookmarks?: boolean;
  loadingBookmarks?: boolean;
  onLoadMoreBookmarks?: () => void;
  onJumpToMessage: (chatId: string, messageId: string) => void;
  onToggleMessageBookmark: (chatId: string, messageId: string) => Promise<void> | void;
  onUpdateMessageTags: (chatId: string, messageId: string, tags: TagItem[]) => Promise<void> | void;
  // Memory Bank props
  memories: MemoryItem[];
  hasMoreMemories?: boolean;
  loadingMoreMemories?: boolean;
  onLoadMoreMemories?: () => void;
  onAddMemory: (content: string, category: MemoryCategory) => Promise<void>;
  onUpdateMemory: (id: string, content: string, category: MemoryCategory) => Promise<void>;
  onDeleteMemory: (id: string) => Promise<void>;
  onExportMemories: () => void;
  onImportMemoriesFile: (rawJson: string) => Promise<{ importedMemories: number }>;
  // System Health props
  health: HealthStatus | null;
  healthLoading: boolean;
  healthError: string | null;
  onRefreshHealth: () => void;
}

const INTELLIGENCE_MODES: {
  value: IntelligenceMode;
  label: string;
  desc: string;
}[] = [
  {
    value: 'auto',
    label: 'Smart Auto-Router',
    desc: 'Routes images, deep coding, and fast queries automatically.',
  },
  {
    value: 'council',
    label: 'Council / Best-Answer',
    desc: 'Queries all providers and synthesizes one verified response.',
  },
  {
    value: 'compare',
    label: 'Compare Side-by-Side',
    desc: 'Displays 2–3 chosen models in parallel columns.',
  },
  {
    value: 'manual',
    label: 'Manual Model Picker',
    desc: 'Locks conversations to a single chosen model.',
  },
];

const CUSTOM_INSTRUCTION_PRESETS: { label: string; text: string }[] = [
  {
    label: 'Senior Engineer',
    text: 'Act as a pragmatic staff software engineer. Prioritize production-ready edge cases, clean architecture, and concise code examples without unnecessary preamble.',
  },
  {
    label: 'Concise & Direct',
    text: 'Keep answers brief, direct, and structured with bullet points. Skip greetings and filler, and highlight key trade-offs clearly.',
  },
  {
    label: 'Patient Tutor',
    text: 'Explain concepts step by step from first principles using clear analogies, followed by a brief check-for-understanding question.',
  },
];

export function ChatSettingsModal({
  isOpen,
  onClose,
  activeTab: controlledTab,
  onTabChange,
  chats,
  activeChatId,
  chatCount,
  memoryCount,
  bookmarkCount,
  templateCount,
  intelligenceMode,
  onChangeIntelligenceMode,
  selectedModel,
  onChangeSelectedModel,
  compareModels,
  onToggleCompareModel,
  onChangeCompareModels,
  customInstructions,
  onSaveCustomInstructions,
  glassAccent,
  onChangeGlassAccent,
  onExportFullBackup,
  onExportChatsOnly,
  onImportBackupFile,
  onNotifyStatus,
  remoteBookmarks = [],
  hasMoreBookmarks = false,
  loadingBookmarks = false,
  onLoadMoreBookmarks,
  onJumpToMessage,
  onToggleMessageBookmark,
  onUpdateMessageTags,
  memories,
  hasMoreMemories = false,
  loadingMoreMemories = false,
  onLoadMoreMemories,
  onAddMemory,
  onUpdateMemory,
  onDeleteMemory,
  onExportMemories,
  onImportMemoriesFile,
  health,
  healthLoading,
  healthError,
  onRefreshHealth,
}: ChatSettingsModalProps) {
  const [internalTab, setInternalTab] = useState<SettingsTabId>('general');
  const currentTab = controlledTab ?? internalTab;
  const setTab = (next: SettingsTabId) => {
    setInternalTab(next);
    onTabChange?.(next);
  };

  const fileInputRef = useRef<HTMLInputElement>(null);
  const [importing, setImporting] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Draft state for General Settings — requires explicit confirmation before implementation
  const [draftGlassAccent, setDraftGlassAccent] = useState<GlassAccentId>(glassAccent);
  const [draftIntelligenceMode, setDraftIntelligenceMode] =
    useState<IntelligenceMode>(intelligenceMode);
  const [draftSelectedModel, setDraftSelectedModel] = useState<string>(selectedModel);
  const [draftCompareModels, setDraftCompareModels] = useState<string[]>(compareModels);
  const [draftInstructions, setDraftInstructions] = useState(customInstructions.content);
  const [draftEnabled, setDraftEnabled] = useState(customInstructions.enabled);

  const [applyingSettings, setApplyingSettings] = useState(false);
  const [confirmedBanner, setConfirmedBanner] = useState<string | null>(null);
  const [instructionsSavedNotice, setInstructionsSavedNotice] = useState(false);

  const [confirmKind, setConfirmKind] = useState<
    null | 'all_general' | 'instructions' | 'backup'
  >(null);
  const [pendingBackup, setPendingBackup] = useState<{
    fileName: string;
    rawJson: string;
    parsed: ParsedBackupResult;
  } | null>(null);

  useEffect(() => {
    if (isOpen) {
      setDraftGlassAccent(glassAccent);
      setDraftIntelligenceMode(intelligenceMode);
      setDraftSelectedModel(selectedModel);
      setDraftCompareModels(compareModels);
      setDraftInstructions(customInstructions.content);
      setDraftEnabled(customInstructions.enabled);
      setInstructionsSavedNotice(false);
      setConfirmedBanner(null);
      setConfirmKind(null);
      setPendingBackup(null);
      setErrorMsg(null);
    }
  }, [
    isOpen,
    glassAccent,
    intelligenceMode,
    selectedModel,
    compareModels,
    customInstructions.content,
    customInstructions.enabled,
  ]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !confirmKind && !applyingSettings && !importing) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose, confirmKind, applyingSettings, importing]);

  const isInstructionsDirty =
    draftInstructions.trim() !== customInstructions.content.trim() ||
    draftEnabled !== customInstructions.enabled;

  const isCompareDirty = useMemo(() => {
    if (draftCompareModels.length !== compareModels.length) return true;
    return draftCompareModels.some((id, idx) => id !== compareModels[idx]);
  }, [draftCompareModels, compareModels]);

  const pendingChanges = useMemo(() => {
    const items: string[] = [];
    if (draftGlassAccent !== glassAccent) {
      const fromLabel =
        GLASS_ACCENT_LIST.find((t) => t.id === glassAccent)?.label || glassAccent;
      const toLabel =
        GLASS_ACCENT_LIST.find((t) => t.id === draftGlassAccent)?.label || draftGlassAccent;
      items.push(`Liquid Glass Accent: ${fromLabel} → ${toLabel}`);
    }
    if (isInstructionsDirty) {
      items.push(
        `Custom Instructions: ${draftInstructions.trim() ? 'Updated' : 'Cleared'} (${
          draftEnabled ? 'Active' : 'Paused'
        })`
      );
    }
    if (draftIntelligenceMode !== intelligenceMode) {
      const fromLabel =
        INTELLIGENCE_MODES.find((m) => m.value === intelligenceMode)?.label ||
        intelligenceMode;
      const toLabel =
        INTELLIGENCE_MODES.find((m) => m.value === draftIntelligenceMode)?.label ||
        draftIntelligenceMode;
      items.push(`Intelligence Routing: ${fromLabel} → ${toLabel}`);
    }
    if (draftSelectedModel !== selectedModel) {
      const fromModel =
        MODEL_CATALOG.find((m) => m.id === selectedModel)?.label || selectedModel;
      const toModel =
        MODEL_CATALOG.find((m) => m.id === draftSelectedModel)?.label || draftSelectedModel;
      items.push(`Locked Model: ${fromModel} → ${toModel}`);
    }
    if (isCompareDirty) {
      const labels = draftCompareModels.map(
        (id) => MODEL_CATALOG.find((m) => m.id === id)?.label || id
      );
      items.push(`Compare Models: ${labels.join(', ')}`);
    }
    return items;
  }, [
    draftGlassAccent,
    glassAccent,
    isInstructionsDirty,
    draftInstructions,
    draftEnabled,
    draftIntelligenceMode,
    intelligenceMode,
    draftSelectedModel,
    selectedModel,
    isCompareDirty,
    draftCompareModels,
  ]);

  if (!isOpen) return null;

  const configuredKeysCount = health
    ? Object.values(health.keys).filter(Boolean).length
    : null;

  const handleToggleDraftCompareModel = (modelId: string) => {
    setConfirmedBanner(null);
    setDraftCompareModels((prev) => {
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

  const handleDiscardGeneralDrafts = () => {
    setDraftGlassAccent(glassAccent);
    setDraftIntelligenceMode(intelligenceMode);
    setDraftSelectedModel(selectedModel);
    setDraftCompareModels(compareModels);
    setDraftInstructions(customInstructions.content);
    setDraftEnabled(customInstructions.enabled);
    setConfirmedBanner(null);
    setErrorMsg(null);
  };

  const applyConfirmedGeneralChanges = async (onlyInstructions = false) => {
    setApplyingSettings(true);
    setErrorMsg(null);
    onNotifyStatus?.('loading', 'Applying & saving settings...');
    try {
      if (onlyInstructions) {
        await onSaveCustomInstructions({
          content: draftInstructions.trim(),
          enabled: draftEnabled,
        });
        setInstructionsSavedNotice(true);
        setConfirmedBanner('Custom instructions confirmed and saved.');
        onNotifyStatus?.('confirmed', 'Custom instructions confirmed and saved');
        setTimeout(() => setInstructionsSavedNotice(false), 3000);
        return;
      }

      if (draftGlassAccent !== glassAccent) {
        onChangeGlassAccent(draftGlassAccent);
      }
      if (draftIntelligenceMode !== intelligenceMode) {
        onChangeIntelligenceMode(draftIntelligenceMode);
      }
      if (draftSelectedModel !== selectedModel) {
        onChangeSelectedModel(draftSelectedModel);
      }
      if (isCompareDirty) {
        if (onChangeCompareModels) {
          onChangeCompareModels(draftCompareModels);
        } else {
          const toAdd = draftCompareModels.filter((id) => !compareModels.includes(id));
          toAdd.forEach((id) => onToggleCompareModel(id));
        }
      }
      if (isInstructionsDirty) {
        await onSaveCustomInstructions({
          content: draftInstructions.trim(),
          enabled: draftEnabled,
        });
        setInstructionsSavedNotice(true);
        setTimeout(() => setInstructionsSavedNotice(false), 3000);
      }
      setConfirmedBanner('Settings confirmed and applied to workspace.');
      onNotifyStatus?.('confirmed', 'Settings confirmed and applied');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to apply settings.';
      setErrorMsg(msg);
      onNotifyStatus?.('error', msg);
    } finally {
      setApplyingSettings(false);
      setConfirmKind(null);
    }
  };

  const handleSaveInstructions = (e: React.FormEvent) => {
    e.preventDefault();
    if (applyingSettings || !isInstructionsDirty) return;
    setConfirmKind('instructions');
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setStatusMsg(null);
    setErrorMsg(null);
    try {
      const text = await file.text();
      const parsed = parseAndValidateBackup(text);
      setPendingBackup({
        fileName: file.name,
        rawJson: text,
        parsed,
      });
      setConfirmKind('backup');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to read backup file.';
      setErrorMsg(msg);
      onNotifyStatus?.('error', msg);
    }
  };

  const executeConfirmedBackupRestore = async () => {
    if (!pendingBackup || importing) return;
    setImporting(true);
    setStatusMsg(null);
    setErrorMsg(null);
    onNotifyStatus?.('loading', 'Restoring JSON backup...');
    try {
      const result = await onImportBackupFile(pendingBackup.rawJson);
      const summaryText = `Confirmed & restored ${result.importedChats} chats, ${result.importedMemories} memories, and ${result.importedTemplates} templates.`;
      setStatusMsg(summaryText);
      onNotifyStatus?.('confirmed', 'Backup confirmed & restored');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to import backup.';
      setErrorMsg(msg);
      onNotifyStatus?.('error', msg);
    } finally {
      setImporting(false);
      setPendingBackup(null);
      setConfirmKind(null);
    }
  };

  const tabs: {
    id: SettingsTabId;
    label: string;
    icon: React.ComponentType<{ className?: string; style?: React.CSSProperties }>;
    badge?: string | number | null;
  }[] = [
    { id: 'general', label: 'General', icon: Settings },
    { id: 'bookmarks', label: 'Bookmarks & Tags', icon: Bookmark, badge: bookmarkCount },
    { id: 'memories', label: 'Memory Bank', icon: Brain, badge: memoryCount },
    { id: 'analytics', label: 'Analytics', icon: BarChart3 },
    {
      id: 'health',
      label: 'API Health',
      icon: Activity,
      badge: configuredKeysCount !== null ? `${configuredKeysCount}/6` : null,
    },
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2.5 sm:p-5">
      <div
        className="fixed inset-0 bg-black/75 backdrop-blur-sm"
        onClick={() => {
          if (!confirmKind && !applyingSettings && !importing) onClose();
        }}
        aria-hidden="true"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Workspace Settings"
        className="relative z-10 w-full max-w-3xl max-h-[calc(100dvh-1.25rem)] sm:max-h-[calc(100dvh-2.5rem)] flex flex-col rounded-3xl liquid-glass-surface overflow-hidden"
      >
        {/* Pinned Header + Navigation Tabs */}
        <div className="shrink-0 border-b border-white/[0.12] bg-white/[0.03]">
          <div className="flex items-center justify-between px-4 sm:px-5 pt-4 pb-3">
            <div className="flex items-center gap-2.5">
              <div
                className="w-8 h-8 rounded-xl border border-white/20 flex items-center justify-center"
                style={{
                  backgroundColor: 'var(--glass-accent-tint)',
                  color: 'var(--glass-accent)',
                }}
              >
                <Settings className="w-4 h-4" />
              </div>
              <div>
                <h2 className="text-base font-semibold font-display text-white">
                  Settings & Workspace Tools
                </h2>
                <p className="text-[11px] text-slate-400">
                  Preferences, saved bookmarks, memory bank, analytics, and API health
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Settings"
              className="p-2 rounded-full liquid-glass-pill text-slate-300 hover:text-white"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div
            role="tablist"
            aria-label="Settings sections"
            className="flex items-center gap-1.5 px-4 sm:px-5 pb-3 overflow-x-auto no-scrollbar"
          >
            {tabs.map((tab) => {
              const Icon = tab.icon;
              const active = currentTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => {
                    setTab(tab.id);
                    if (tab.id === 'health') onRefreshHealth();
                  }}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium whitespace-nowrap shrink-0 transition-all duration-200 ${
                    active
                      ? 'liquid-glass-pill-active text-white'
                      : 'liquid-glass-pill text-slate-300 hover:text-white'
                  }`}
                >
                  <Icon
                    className="w-3.5 h-3.5 shrink-0"
                    style={active ? { color: 'var(--glass-accent-soft)' } : undefined}
                  />
                  <span>{tab.label}</span>
                  {tab.badge !== undefined && tab.badge !== null && (
                    <span
                      className={`px-1.5 py-0.5 rounded-full text-[10px] font-mono tabular-nums ${
                        active
                          ? 'bg-white/15 text-white'
                          : 'bg-white/[0.06] text-slate-400'
                      }`}
                    >
                      {tab.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Scrollable Active Tab Body */}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 sm:p-5 space-y-6">
          {currentTab === 'general' && (
            <>
              {/* Liquid Glass Color Accent Customizer */}
              <section className="space-y-3" aria-label="Liquid Glass Theme">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Palette className="w-4 h-4" style={{ color: 'var(--glass-accent)' }} />
                    <h3 className="text-xs font-semibold text-slate-100">
                      Liquid Glass Accent
                    </h3>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {draftGlassAccent !== glassAccent && (
                      <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-amber-500/15 border border-amber-400/30 text-amber-200">
                        Pending
                      </span>
                    )}
                    <span className="text-[11px] font-medium capitalize px-2.5 py-0.5 rounded-full liquid-glass-pill-active text-white">
                      {draftGlassAccent}
                    </span>
                  </div>
                </div>

                <p className="text-[11px] text-slate-400 leading-relaxed">
                  Customize the ambient refractive orbs, glossy specular buttons, and glass highlights across your workspace.
                </p>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {GLASS_ACCENT_LIST.map((theme) => {
                    const active = draftGlassAccent === theme.id;
                    return (
                      <button
                        key={theme.id}
                        type="button"
                        aria-pressed={active}
                        aria-label={`Select ${theme.label} glass accent`}
                        onClick={() => {
                          setDraftGlassAccent(theme.id);
                          setConfirmedBanner(null);
                        }}
                        className={`group text-left p-2.5 rounded-2xl transition-all duration-300 ${
                          active
                            ? 'liquid-glass-pill-active text-white'
                            : 'liquid-glass-pill text-slate-200 hover:text-white'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 mb-2">
                          <span
                            aria-hidden="true"
                            className="w-6 h-6 rounded-full border border-white/40 shadow-[inset_0_1.5px_1.5px_rgba(255,255,255,0.6)] transition-transform duration-300 group-hover:scale-110"
                            style={{
                              background: theme.swatchGradient,
                              boxShadow: `inset 0 1.5px 1.5px rgba(255,255,255,0.55), 0 4px 14px ${theme.glowRgba}`,
                            }}
                          />
                          {active && (
                            <Check
                              className="w-3.5 h-3.5 shrink-0"
                              style={{ color: theme.accentSoftHex }}
                            />
                          )}
                        </div>
                        <p className="text-xs font-semibold">{theme.label}</p>
                        <p className="text-[11px] text-slate-400 leading-snug mt-0.5">
                          {theme.tagline}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </section>

              {/* Global Custom Instructions */}
              <section className="border-t border-white/[0.1] pt-5 space-y-3" aria-label="Custom Instructions">
                <form onSubmit={handleSaveInstructions} className="space-y-3">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <Sparkles className="w-4 h-4" style={{ color: 'var(--glass-accent)' }} />
                      <h3 className="text-xs font-semibold text-slate-100">
                        Custom Instructions
                      </h3>
                    </div>

                    <button
                      type="button"
                      role="switch"
                      aria-checked={draftEnabled}
                      aria-label="Enable global custom instructions"
                      onClick={() => setDraftEnabled((prev) => !prev)}
                      className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-medium ${
                        draftEnabled
                          ? 'liquid-glass-pill-active text-white'
                          : 'liquid-glass-pill text-slate-400'
                      }`}
                    >
                      <span
                        className="w-1.5 h-1.5 rounded-full"
                        style={{ backgroundColor: draftEnabled ? 'var(--glass-accent)' : '#71717a' }}
                      />
                      <span>{draftEnabled ? 'Active' : 'Paused'}</span>
                    </button>
                  </div>

                  <p className="text-[11px] text-slate-400 leading-relaxed">
                    Define persistent global rules, response style, or a persona that is appended to every chat prompt automatically.
                  </p>

                  <div className="flex flex-wrap gap-1.5">
                    {CUSTOM_INSTRUCTION_PRESETS.map((preset) => (
                      <button
                        key={preset.label}
                        type="button"
                        onClick={() => {
                          setDraftInstructions(preset.text);
                          setDraftEnabled(true);
                        }}
                        className="px-3 py-1 rounded-full liquid-glass-pill text-[11px] text-slate-200 hover:text-white"
                      >
                        {preset.label}
                      </button>
                    ))}
                    {draftInstructions && (
                      <button
                        type="button"
                        onClick={() => setDraftInstructions('')}
                        className="px-3 py-1 rounded-full liquid-glass-pill text-[11px] text-slate-300 hover:text-red-300"
                      >
                        Clear
                      </button>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <textarea
                      rows={4}
                      maxLength={4000}
                      value={draftInstructions}
                      onChange={(e) => setDraftInstructions(e.target.value)}
                      aria-label="Global custom instructions and persona"
                      placeholder="e.g. Always respond like a principal architect. Prefer concise TypeScript examples, highlight security trade-offs, and avoid unnecessary filler."
                      className="w-full px-3 py-2.5 text-xs leading-relaxed rounded-2xl bg-black/30 border border-white/[0.12] text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-white/30 resize-y"
                    />
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-mono text-slate-500 tabular-nums">
                        {draftInstructions.length} / 4000
                      </span>

                      <div className="flex items-center gap-2">
                        {instructionsSavedNotice && (
                          <span
                            role="status"
                            className="inline-flex items-center gap-1 text-[11px] text-emerald-300"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>Confirmed & Saved</span>
                          </span>
                        )}
                        <button
                          type="submit"
                          disabled={applyingSettings || !isInstructionsDirty}
                          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full liquid-drop-btn disabled:opacity-40 text-xs font-medium text-white"
                        >
                          {applyingSettings ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Save className="w-3.5 h-3.5" />
                          )}
                          <span>
                            {applyingSettings ? 'Saving...' : 'Confirm & Save Instructions'}
                          </span>
                        </button>
                      </div>
                    </div>
                  </div>
                </form>
              </section>

              {/* Intelligence Mode */}
              <section className="border-t border-white/[0.1] pt-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <SlidersHorizontal className="w-4 h-4" style={{ color: 'var(--glass-accent)' }} />
                    <h3 className="text-xs font-semibold text-slate-100">
                      Intelligence & Model Routing
                    </h3>
                  </div>
                  {(draftIntelligenceMode !== intelligenceMode ||
                    draftSelectedModel !== selectedModel ||
                    isCompareDirty) && (
                    <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-amber-500/15 border border-amber-400/30 text-amber-200">
                      Pending
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {INTELLIGENCE_MODES.map((m) => {
                    const active = draftIntelligenceMode === m.value;
                    return (
                      <button
                        key={m.value}
                        type="button"
                        aria-pressed={active}
                        onClick={() => {
                          setDraftIntelligenceMode(m.value);
                          setConfirmedBanner(null);
                        }}
                        className={`text-left p-3 rounded-2xl transition-all duration-300 ${
                          active
                            ? 'liquid-glass-pill-active text-white'
                            : 'liquid-glass-pill text-slate-200'
                        }`}
                      >
                        <p className="text-xs font-semibold">{m.label}</p>
                        <p className="text-[11px] text-slate-400 mt-1 leading-relaxed">
                          {m.desc}
                        </p>
                      </button>
                    );
                  })}
                </div>

                {draftIntelligenceMode === 'manual' && (
                  <label className="block space-y-1.5 pt-1">
                    <span className="text-xs text-slate-400">Locked Model</span>
                    <select
                      value={draftSelectedModel}
                      onChange={(e) => {
                        setDraftSelectedModel(e.target.value);
                        setConfirmedBanner(null);
                      }}
                      aria-label="Select model"
                      className="w-full px-3 py-2 text-xs rounded-xl bg-[#0D1017] border border-white/[0.12] text-slate-100 focus:outline-none focus:border-white/30"
                    >
                      {MODEL_CATALOG.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.label}
                        </option>
                      ))}
                    </select>
                  </label>
                )}

                {draftIntelligenceMode === 'compare' && (
                  <div className="space-y-2 pt-1">
                    <p className="text-xs text-slate-400">
                      Select 2–3 models to compare ({draftCompareModels.length} selected)
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                      {MODEL_CATALOG.map((m) => {
                        const selected = draftCompareModels.includes(m.id);
                        return (
                          <button
                            key={m.id}
                            type="button"
                            aria-pressed={selected}
                            onClick={() => handleToggleDraftCompareModel(m.id)}
                            className={`flex items-center justify-between gap-2 px-3 py-2 text-xs rounded-full transition-all duration-300 ${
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
              </section>

              {/* Automatic AI Web Search & Image Routing */}
              <section className="border-t border-white/[0.1] pt-5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-2 text-xs font-semibold text-slate-100">
                    <Globe className="w-4 h-4 text-emerald-400" />
                    <span>Automatic AI Web Search &amp; Image Routing</span>
                  </span>
                  <span className="text-[11px] text-emerald-300 font-medium">Always Automatic</span>
                </div>
                <p className="text-[11px] text-slate-400 leading-relaxed">
                  The AI automatically analyzes each prompt to detect when live web search (Tavily + Search Grounding) or image generation is needed—no manual toggle required.
                </p>
              </section>

              {/* JSON Backup & Restore */}
              <section className="border-t border-white/[0.1] pt-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-xs font-semibold text-slate-100">
                    JSON Backup & Restore
                  </h3>
                  <span className="text-[11px] font-mono text-slate-400 tabular-nums">
                    {chatCount} chats · {memoryCount} memories · {templateCount} templates
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={onExportFullBackup}
                    className="inline-flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-full liquid-drop-btn text-white text-xs font-medium whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5 shrink-0" />
                    <span>Export Full Backup (JSON)</span>
                  </button>

                  <button
                    type="button"
                    onClick={onExportChatsOnly}
                    className="inline-flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-full liquid-glass-pill text-slate-100 text-xs font-medium whitespace-nowrap"
                  >
                    <FileJson className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--glass-accent)' }} />
                    <span>Export Chat History</span>
                  </button>
                </div>

                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".json,application/json"
                  onChange={handleFileChange}
                  aria-label="Import JSON backup file"
                  className="hidden"
                />

                <button
                  type="button"
                  disabled={importing}
                  onClick={() => fileInputRef.current?.click()}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-full liquid-glass-pill text-slate-100 text-xs font-medium disabled:opacity-50"
                >
                  {importing ? (
                    <Loader2 className="w-3.5 h-3.5 text-emerald-400 animate-spin shrink-0" />
                  ) : (
                    <Upload className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  )}
                  <span>{importing ? 'Restoring Backup...' : 'Import / Restore JSON Backup'}</span>
                </button>

                {statusMsg && (
                  <div
                    role="status"
                    className="flex items-center gap-2 p-3 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 text-xs text-emerald-200"
                  >
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                    <span>{statusMsg}</span>
                  </div>
                )}

                {errorMsg && (
                  <div
                    role="alert"
                    className="p-3 rounded-2xl border border-red-500/30 bg-red-500/10 text-xs text-red-200"
                  >
                    {errorMsg}
                  </div>
                )}
              </section>

              {/* App Install (PWA) & URL Prefix */}
              <section className="border-t border-white/[0.1] pt-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-2 text-xs font-semibold text-slate-100">
                    <Link2 className="w-4 h-4" style={{ color: 'var(--glass-accent)' }} />
                    <span>PWA & URL Prefix</span>
                  </span>
                  <code className="px-2.5 py-0.5 rounded-full liquid-glass-pill text-[11px] font-mono text-slate-200">
                    {getClientUrlPrefix()}
                  </code>
                </div>
                <p className="text-[11px] text-slate-400 leading-relaxed">
                  Chats map cleanly to{' '}
                  <code className="font-mono text-slate-200">
                    {getClientUrlPrefix()}c/&lt;chatId&gt;
                  </code>{' '}
                  under the configured base prefix.
                </p>
                <PWAInstallButton variant="settings" />
              </section>
            </>
          )}

          {currentTab === 'bookmarks' && (
            <BookmarksContent
              chats={chats}
              remoteBookmarks={remoteBookmarks}
              hasMoreBookmarks={hasMoreBookmarks}
              loadingBookmarks={loadingBookmarks}
              onLoadMoreBookmarks={onLoadMoreBookmarks}
              onJumpToMessage={onJumpToMessage}
              onToggleMessageBookmark={onToggleMessageBookmark}
              onUpdateMessageTags={onUpdateMessageTags}
              onNotifyStatus={onNotifyStatus}
              onAfterJump={onClose}
            />
          )}

          {currentTab === 'memories' && (
            <MemoryBankContent
              memories={memories}
              hasMoreMemories={hasMoreMemories}
              loadingMoreMemories={loadingMoreMemories}
              onLoadMoreMemories={onLoadMoreMemories}
              onAddMemory={onAddMemory}
              onUpdateMemory={onUpdateMemory}
              onDeleteMemory={onDeleteMemory}
              onExportMemories={onExportMemories}
              onImportMemoriesFile={onImportMemoriesFile}
              onNotifyStatus={onNotifyStatus}
            />
          )}

          {currentTab === 'analytics' && (
            <ChatAnalyticsContent chats={chats} activeChatId={activeChatId} />
          )}

          {currentTab === 'health' && (
            <HealthStatusContent
              health={health}
              loading={healthLoading}
              error={healthError}
              onRefresh={onRefreshHealth}
            />
          )}
        </div>

        {/* Sticky Confirmation & Status Footer Bar for General Settings */}
        {currentTab === 'general' && (
          <div className="shrink-0 border-t border-white/[0.12] bg-white/[0.04] px-4 sm:px-5 py-3 flex flex-wrap items-center justify-between gap-2.5">
            <div role="status" aria-live="polite" className="flex items-center gap-2 min-w-0">
              {applyingSettings ? (
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-200">
                  <Loader2
                    className="w-3.5 h-3.5 animate-spin shrink-0"
                    style={{ color: 'var(--glass-accent)' }}
                  />
                  <span>Applying settings...</span>
                </span>
              ) : pendingChanges.length > 0 ? (
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-200">
                  <Clock className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                  <span>
                    {pendingChanges.length} pending{' '}
                    {pendingChanges.length === 1 ? 'change' : 'changes'} — confirm to apply
                  </span>
                </span>
              ) : confirmedBanner ? (
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-300">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  <span>{confirmedBanner}</span>
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 text-xs text-slate-400">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400/75 shrink-0" />
                  <span>All settings saved &amp; confirmed</span>
                </span>
              )}
            </div>

            {pendingChanges.length > 0 && (
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={applyingSettings}
                  onClick={handleDiscardGeneralDrafts}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full liquid-glass-pill text-xs font-medium text-slate-300 hover:text-white disabled:opacity-40 whitespace-nowrap"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Discard</span>
                </button>
                <button
                  type="button"
                  disabled={applyingSettings}
                  onClick={() => setConfirmKind('all_general')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full liquid-drop-btn text-xs font-semibold text-white disabled:opacity-50 whitespace-nowrap"
                >
                  {applyingSettings ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <CheckCircle2 className="w-3.5 h-3.5" />
                  )}
                  <span>Review &amp; Apply</span>
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Confirm Before Implementing Settings or Backup Restore */}
      <ConfirmDialog
        isOpen={confirmKind !== null}
        title={
          confirmKind === 'backup'
            ? 'Confirm JSON Backup Restore'
            : confirmKind === 'instructions'
            ? 'Confirm Custom Instructions Update'
            : 'Confirm Workspace Settings Changes'
        }
        description={
          confirmKind === 'backup'
            ? `Review the contents of "${pendingBackup?.fileName || 'backup.json'}" before merging into your workspace:`
            : confirmKind === 'instructions'
            ? 'Confirm updating your persistent global Custom Instructions before applying them to future conversations:'
            : 'Please confirm these pending settings changes before they are applied:'
        }
        details={
          confirmKind === 'backup' && pendingBackup
            ? [
                `${pendingBackup.parsed.chats.length} chat ${
                  pendingBackup.parsed.chats.length === 1 ? 'thread' : 'threads'
                }`,
                `${pendingBackup.parsed.memories.length} long-term ${
                  pendingBackup.parsed.memories.length === 1 ? 'memory' : 'memories'
                }`,
                `${pendingBackup.parsed.templates.length} prompt ${
                  pendingBackup.parsed.templates.length === 1 ? 'template' : 'templates'
                }`,
                ...(pendingBackup.parsed.customInstructions
                  ? ['Global Custom Instructions included']
                  : []),
              ]
            : confirmKind === 'instructions'
            ? [
                `Status: ${draftEnabled ? 'Active' : 'Paused'}`,
                `Prompt length: ${draftInstructions.trim().length} characters`,
              ]
            : pendingChanges
        }
        confirmLabel={
          confirmKind === 'backup' ? 'Confirm & Restore' : 'Confirm & Apply'
        }
        loadingLabel={
          confirmKind === 'backup' ? 'Restoring backup...' : 'Applying changes...'
        }
        loading={confirmKind === 'backup' ? importing : applyingSettings}
        onConfirm={() => {
          if (confirmKind === 'backup') {
            return executeConfirmedBackupRestore();
          }
          return applyConfirmedGeneralChanges(confirmKind === 'instructions');
        }}
        onCancel={() => {
          setConfirmKind(null);
          setPendingBackup(null);
        }}
      />
    </div>
  );
}
