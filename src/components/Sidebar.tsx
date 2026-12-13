import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  ArrowUpRight,
  Bookmark,
  Brain,
  Check,
  LogIn,
  LogOut,
  MessageSquare,
  Pencil,
  Pin,
  Plus,
  Search,
  Settings,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { MODEL_CATALOG } from '../../api/_lib/routing.js';
import type {
  ChatThread,
  CustomInstructionsSettings,
  HealthStatus,
  IntelligenceMode,
  PromptTemplate,
  TemplateCategory,
} from '../types';
import { filterTemplates } from '../utils/workspaceBackup';
import { PWAInstallButton } from './PWAInstallButton';

interface SidebarProps {
  isOpen: boolean;
  desktopOpen: boolean;
  onClose: () => void;
  chats: ChatThread[];
  activeChatId: string | null;
  onSelectChat: (chatId: string) => void;
  onNewChat: () => void;
  onRenameChat: (chatId: string, title: string) => void;
  onDeleteChat: (chatId: string) => void;
  onTogglePinChat: (chatId: string) => void;
  templates: PromptTemplate[];
  onAddTemplate: (data: {
    title: string;
    content: string;
    category: TemplateCategory;
  }) => Promise<void>;
  onUpdateTemplate: (
    id: string,
    data: { title: string; content: string; category: TemplateCategory }
  ) => Promise<void>;
  onDeleteTemplate: (id: string) => Promise<void>;
  onInsertTemplate: (content: string) => void;
  intelligenceMode: IntelligenceMode;
  onChangeIntelligenceMode: (mode: IntelligenceMode) => void;
  selectedModel: string;
  onChangeSelectedModel: (modelId: string) => void;
  compareModels: string[];
  onToggleCompareModel: (modelId: string) => void;
  customInstructions: CustomInstructionsSettings;
  memoryCount: number;
  onOpenMemoryBank: () => void;
  onOpenChatSettings: () => void;
  onOpenHealthModal: () => void;
  healthStatus: HealthStatus | null;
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
  templates,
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
  customInstructions,
  memoryCount,
  onOpenMemoryBank,
  onOpenChatSettings,
  onOpenHealthModal,
  healthStatus,
  user,
  firebaseReady,
  onGoogleSignIn,
  onSignOut,
  authMessage,
}: SidebarProps) {
  const [sidebarTab, setSidebarTab] = useState<'chats' | 'templates' | 'controls'>('chats');
  const [searchQuery, setSearchQuery] = useState('');
  const [editingChatId, setEditingChatId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState('');

  // Prompt Templates state
  const [templateQuery, setTemplateQuery] = useState('');
  const [templateCategory, setTemplateCategory] = useState<TemplateCategory | 'all'>('all');
  const [showTemplateForm, setShowTemplateForm] = useState(false);
  const [editingTemplateId, setEditingTemplateId] = useState<string | null>(null);
  const [tplTitle, setTplTitle] = useState('');
  const [tplCategory, setTplCategory] = useState<TemplateCategory>('general');
  const [tplContent, setTplContent] = useState('');
  const [savingTpl, setSavingTpl] = useState(false);

  const filteredChats = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return chats;
    return chats.filter(
      (c) =>
        c.title.toLowerCase().includes(q) ||
        c.messages.some((m) => m.content?.toLowerCase().includes(q))
    );
  }, [chats, searchQuery]);

  const filteredTemplates = useMemo(
    () => filterTemplates(templates, templateQuery, templateCategory),
    [templates, templateQuery, templateCategory]
  );

  const configuredKeysCount = healthStatus
    ? Object.values(healthStatus.keys).filter(Boolean).length
    : null;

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
    setShowTemplateForm(true);
  };

  const openEditTemplateForm = (tpl: PromptTemplate) => {
    setEditingTemplateId(tpl.id);
    setTplTitle(tpl.title);
    setTplCategory(tpl.category);
    setTplContent(tpl.content);
    setShowTemplateForm(true);
  };

  const handleSaveTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tplTitle.trim() || !tplContent.trim() || savingTpl) return;
    setSavingTpl(true);
    try {
      if (editingTemplateId) {
        await onUpdateTemplate(editingTemplateId, {
          title: tplTitle.trim(),
          content: tplContent.trim(),
          category: tplCategory,
        });
      } else {
        await onAddTemplate({
          title: tplTitle.trim(),
          content: tplContent.trim(),
          category: tplCategory,
        });
      }
      setShowTemplateForm(false);
      setEditingTemplateId(null);
      setTplTitle('');
      setTplContent('');
    } finally {
      setSavingTpl(false);
    }
  };

  const sidebarBody = (
    <aside
      aria-label="Workspace navigation"
      className="w-[284px] max-w-[calc(100vw-3rem)] lg:max-w-full h-full max-h-dvh flex flex-col min-h-0 overflow-y-auto bg-[#0F1219] border-r border-white/10 select-none"
    >
      {/* Top Brand + New Chat + Section Tabs */}
      <div className="shrink-0 p-3.5 space-y-2.5 border-b border-white/10">
        <div className="flex items-center justify-between gap-2">
          <span className="text-base font-bold tracking-tight font-display text-white whitespace-nowrap shrink-0">
            SPLENDID AI
          </span>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close navigation sidebar"
            className="lg:hidden p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/5"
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
          className="w-full flex items-center justify-center gap-2 px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-sm font-medium transition-colors whitespace-nowrap"
        >
          <Plus className="w-4 h-4 shrink-0" />
          <span>New Chat</span>
        </button>

        <div
          role="group"
          aria-label="Sidebar sections"
          className="grid grid-cols-3 p-0.5 rounded-lg bg-[#171C27] border border-white/10"
        >
          <button
            type="button"
            aria-pressed={sidebarTab === 'chats'}
            onClick={() => setSidebarTab('chats')}
            className={`px-2 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              sidebarTab === 'chats'
                ? 'bg-[#0B0D11] text-white'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Chats
          </button>
          <button
            type="button"
            aria-pressed={sidebarTab === 'templates'}
            onClick={() => setSidebarTab('templates')}
            className={`px-2 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              sidebarTab === 'templates'
                ? 'bg-[#0B0D11] text-white'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Templates
          </button>
          <button
            type="button"
            aria-pressed={sidebarTab === 'controls'}
            onClick={() => setSidebarTab('controls')}
            className={`px-2 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              sidebarTab === 'controls'
                ? 'bg-[#0B0D11] text-white'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Controls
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
                className="w-full pl-8 pr-3 py-1.5 text-xs bg-[#171C27] border border-white/10 rounded-lg text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
              />
            </div>

            <div className="px-1 pt-1 flex items-center justify-between text-xs text-slate-400">
              <span>Recent Chats</span>
              <span className="font-mono tabular-nums">{filteredChats.length}</span>
            </div>

                        {filteredChats.length === 0 ? (
              <p className="px-2 py-6 text-xs text-slate-500 text-center">
                {searchQuery ? 'No matching chats found.' : 'Start a conversation to save it here.'}
              </p>
            ) : (
              <div className="space-y-3">
                {(() => {
                  const pinnedList = filteredChats.filter((c) => c.pinned);
                  const unpinnedList = filteredChats.filter((c) => !c.pinned);

                  const renderChatRow = (chat: ChatThread) => {
                    const isActive = chat.id === activeChatId;
                    const isEditing = editingChatId === chat.id;

                    return (
                      <div
                        key={chat.id}
                        className={`group flex items-center gap-1.5 rounded-lg px-2 py-1.5 transition-colors ${
                          isActive
                            ? 'bg-[#1A2130] text-white'
                            : 'text-slate-300 hover:bg-white/5 hover:text-white'
                        }`}
                      >
                        {isEditing ? (
                          <form
                            className="flex-1 flex items-center gap-1"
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
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                onSelectChat(chat.id);
                                onClose();
                              }}
                              className="flex-1 min-w-0 flex items-center gap-2 text-left py-1 text-xs"
                            >
                              <MessageSquare className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                              <span className="truncate">{chat.title}</span>
                            </button>
                            <div className="flex items-center gap-0.5 opacity-90 lg:opacity-0 lg:group-hover:opacity-100 focus-within:opacity-100 transition-opacity shrink-0">
                              <button
                                type="button"
                                onClick={() => onTogglePinChat(chat.id)}
                                aria-label={chat.pinned ? `Unpin '${chat.title}'` : `Pin '${chat.title}'`}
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
                                onClick={() => onDeleteChat(chat.id)}
                                aria-label={`Delete '${chat.title}'`}
                                className="p-1 rounded text-slate-400 hover:text-red-400 hover:bg-white/10"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            </div>
                          </>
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
                  className="w-full pl-8 pr-2.5 py-1.5 text-xs bg-[#171C27] border border-white/10 rounded-lg text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
                />
              </div>
              <button
                type="button"
                onClick={openNewTemplateForm}
                aria-label="Create prompt template"
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#171C27] hover:bg-[#1E2534] border border-white/10 text-xs font-medium text-blue-300 transition-colors whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add</span>
              </button>
            </div>

            <div className="flex flex-wrap gap-1">
              {TEMPLATE_CATEGORIES.map((cat) => {
                const active = templateCategory === cat.value;
                return (
                  <button
                    key={cat.value}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setTemplateCategory(cat.value)}
                    className={`px-2 py-1 text-[11px] font-medium rounded transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-blue-600 text-white'
                        : 'bg-[#171C27] text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {cat.label}
                  </button>
                );
              })}
            </div>

            {showTemplateForm && (
              <form
                onSubmit={handleSaveTemplate}
                className="rounded-lg border border-blue-500/40 bg-[#141923] p-3 space-y-2"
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
                  className="w-full px-2.5 py-1.5 text-xs rounded bg-[#0B0D11] border border-white/10 text-white placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
                />
                <select
                  value={tplCategory}
                  onChange={(e) => setTplCategory(e.target.value as TemplateCategory)}
                  aria-label="Template category"
                  className="w-full px-2.5 py-1.5 text-xs rounded bg-[#0B0D11] border border-white/10 text-slate-200 focus:outline-none focus:border-blue-500"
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
                  className="w-full px-2.5 py-1.5 text-xs rounded bg-[#0B0D11] border border-white/10 text-white placeholder:text-slate-500 focus:outline-none focus:border-blue-500 resize-none"
                />
                <button
                  type="submit"
                  disabled={!tplTitle.trim() || !tplContent.trim() || savingTpl}
                  className="w-full py-1.5 rounded bg-blue-600 hover:bg-blue-500 disabled:opacity-40 text-xs font-medium text-white transition-colors"
                >
                  {savingTpl ? 'Saving...' : editingTemplateId ? 'Update Template' : 'Save Template'}
                </button>
              </form>
            )}

            {filteredTemplates.length === 0 ? (
              <div className="px-2 py-8 text-center space-y-2">
                <Bookmark className="w-6 h-6 text-slate-600 mx-auto" />
                <p className="text-xs text-slate-400">
                  {templateQuery || templateCategory !== 'all'
                    ? 'No templates match your filter.'
                    : 'Save reusable prompts to insert them in one click.'}
                </p>
              </div>
            ) : (
              <div className="space-y-2">
                {filteredTemplates.map((tpl) => (
                  <div
                    key={tpl.id}
                    className="rounded-lg border border-white/10 bg-[#141923] p-2.5 space-y-1.5"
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
                          onClick={() => onDeleteTemplate(tpl.id)}
                          aria-label={`Delete template '${tpl.title}'`}
                          className="p-1 rounded text-slate-400 hover:text-red-400 hover:bg-white/10"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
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
                      className="w-full inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded bg-[#1A2232] hover:bg-blue-600 text-xs font-medium text-blue-200 hover:text-white transition-colors whitespace-nowrap"
                    >
                      <ArrowUpRight className="w-3.5 h-3.5" />
                      <span>Insert into Prompt</span>
                    </button>
                  </div>
                ))}
              </div>
            )}
          </>
        )}

        {sidebarTab === 'controls' && (
          <div className="space-y-4 py-1">
            {/* Intelligence Mode */}
            <div className="space-y-2">
              <div className="flex items-center gap-1.5 text-xs font-medium text-slate-300">
                <SlidersHorizontal className="w-3.5 h-3.5 text-blue-400" />
                <span>Intelligence Mode</span>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {INTELLIGENCE_MODES.map((m) => {
                  const active = intelligenceMode === m.value;
                  return (
                    <button
                      key={m.value}
                      type="button"
                      aria-pressed={active}
                      onClick={() => onChangeIntelligenceMode(m.value)}
                      className={`text-left p-2 rounded-lg border transition-colors ${
                        active
                          ? 'bg-blue-600/20 border-blue-500/60 text-white'
                          : 'bg-[#141923] border-white/10 text-slate-300 hover:border-white/20'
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
            {intelligenceMode === 'manual' && (
              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-slate-300">Locked Model</span>
                <select
                  value={selectedModel}
                  onChange={(e) => onChangeSelectedModel(e.target.value)}
                  aria-label="Sidebar model selector"
                  className="w-full px-2.5 py-2 text-xs rounded-lg bg-[#141923] border border-white/10 text-slate-100 focus:outline-none focus:border-blue-500"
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
            {intelligenceMode === 'compare' && (
              <div className="space-y-1.5">
                <span className="text-xs font-medium text-slate-300">
                  Compare Models ({compareModels.length}/3)
                </span>
                <div className="space-y-1">
                  {MODEL_CATALOG.map((m) => {
                    const selected = compareModels.includes(m.id);
                    return (
                      <button
                        key={m.id}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => onToggleCompareModel(m.id)}
                        className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 text-xs rounded-lg border transition-colors ${
                          selected
                            ? 'bg-blue-600/20 border-blue-500/50 text-blue-100'
                            : 'bg-[#141923] border-white/10 text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        <span className="truncate">{m.label}</span>
                        {selected && <Check className="w-3.5 h-3.5 text-blue-400 shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Global Custom Instructions Shortcut */}
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2 text-xs font-medium text-slate-300">
                <span className="inline-flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-blue-400" />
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
                <p className="px-2.5 py-2 rounded-lg bg-[#141923] border border-white/10 text-[11px] text-slate-300 line-clamp-2 leading-relaxed">
                  {customInstructions.content}
                </p>
              )}
              <button
                type="button"
                onClick={() => {
                  onOpenChatSettings();
                  onClose();
                }}
                className="w-full py-2 px-3 rounded-lg bg-[#171C27] hover:bg-[#1E2534] border border-white/10 text-xs font-medium text-slate-200 transition-colors"
              >
                {customInstructions.content
                  ? 'Edit Custom Instructions'
                  : 'Set Custom Instructions'}
              </button>
            </div>

            {/* Automatic Intent Routing Note */}
            <p className="px-1 text-[11px] text-slate-400 leading-relaxed">
              Live web search and image generation are detected automatically by AI from your prompt—no manual toggles required.
            </p>
          </div>
        )}
      </div>

      {/* Bottom Workspace Utilities & Account */}
      <div className="shrink-0 p-3 border-t border-white/10 space-y-1 bg-[#0D1017]">
        <button
          type="button"
          onClick={() => {
            onOpenMemoryBank();
            onClose();
          }}
          className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs font-medium text-slate-200 hover:text-white hover:bg-white/5 transition-colors"
        >
          <span className="flex items-center gap-2">
            <Brain className="w-4 h-4 text-blue-400" />
            <span>Memory Bank</span>
          </span>
          <span className="font-mono tabular-nums text-slate-400">{memoryCount}</span>
        </button>

        <button
          type="button"
          onClick={() => {
            onOpenChatSettings();
            onClose();
          }}
          className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs font-medium text-slate-200 hover:text-white hover:bg-white/5 transition-colors"
        >
          <span className="flex items-center gap-2">
            <Settings className="w-4 h-4 text-slate-300" />
            <span>Chat Settings & Backup</span>
          </span>
        </button>

        <button
          type="button"
          onClick={() => {
            onOpenHealthModal();
            onClose();
          }}
          className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs font-medium text-slate-200 hover:text-white hover:bg-white/5 transition-colors"
        >
          <span className="flex items-center gap-2">
            <Activity className="w-4 h-4 text-emerald-400" />
            <span>System Status / API Health</span>
          </span>
          {configuredKeysCount !== null && (
            <span className="font-mono tabular-nums text-slate-400">
              {configuredKeysCount}/6
            </span>
          )}
        </button>

        <PWAInstallButton variant="sidebar" />

        <div className="pt-2 mt-1 border-t border-white/10">
          {user ? (
            <div className="flex items-center justify-between gap-2 px-2 py-1">
              <div className="flex items-center gap-2.5 min-w-0">
                {user.photoURL ? (
                  <img
                    src={user.photoURL}
                    alt={user.displayName || 'User avatar'}
                    referrerPolicy="no-referrer"
                    className="w-7 h-7 rounded-full border border-white/10 shrink-0"
                  />
                ) : (
                  <div className="w-7 h-7 rounded-full bg-blue-600/30 border border-blue-500/30 flex items-center justify-center text-xs font-semibold text-blue-200 shrink-0">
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
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/5 shrink-0"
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
                className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-[#171C27] hover:bg-[#1E2534] border border-white/10 text-xs font-medium text-slate-100 transition-colors whitespace-nowrap"
              >
                <LogIn className="w-3.5 h-3.5 text-blue-400" />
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
    </>
  );
}
