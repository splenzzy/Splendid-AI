import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Download,
  FileJson,
  Globe,
  Link2,
  Palette,
  Save,
  Settings,
  SlidersHorizontal,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import { MODEL_CATALOG } from '../../api/_lib/routing.js';
import type {
  CustomInstructionsSettings,
  GlassAccentId,
  IntelligenceMode,
} from '../types';
import { GLASS_ACCENT_LIST } from '../utils/themeAccent';
import { getClientUrlPrefix } from '../utils/urlPrefix';
import { PWAInstallButton } from './PWAInstallButton';

interface ChatSettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  chatCount: number;
  memoryCount: number;
  templateCount: number;
  intelligenceMode: IntelligenceMode;
  onChangeIntelligenceMode: (mode: IntelligenceMode) => void;
  selectedModel: string;
  onChangeSelectedModel: (modelId: string) => void;
  compareModels: string[];
  onToggleCompareModel: (modelId: string) => void;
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
  chatCount,
  memoryCount,
  templateCount,
  intelligenceMode,
  onChangeIntelligenceMode,
  selectedModel,
  onChangeSelectedModel,
  compareModels,
  onToggleCompareModel,
  customInstructions,
  onSaveCustomInstructions,
  glassAccent,
  onChangeGlassAccent,
  onExportFullBackup,
  onExportChatsOnly,
  onImportBackupFile,
}: ChatSettingsModalProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [importing, setImporting] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [draftInstructions, setDraftInstructions] = useState(customInstructions.content);
  const [draftEnabled, setDraftEnabled] = useState(customInstructions.enabled);
  const [savingInstructions, setSavingInstructions] = useState(false);
  const [instructionsSavedNotice, setInstructionsSavedNotice] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setDraftInstructions(customInstructions.content);
      setDraftEnabled(customInstructions.enabled);
      setInstructionsSavedNotice(false);
    }
  }, [isOpen, customInstructions.content, customInstructions.enabled]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const isInstructionsDirty =
    draftInstructions.trim() !== customInstructions.content.trim() ||
    draftEnabled !== customInstructions.enabled;

  const handleSaveInstructions = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingInstructions) return;
    setSavingInstructions(true);
    setInstructionsSavedNotice(false);
    try {
      await onSaveCustomInstructions({
        content: draftInstructions.trim(),
        enabled: draftEnabled,
      });
      setInstructionsSavedNotice(true);
      setTimeout(() => setInstructionsSavedNotice(false), 2600);
    } finally {
      setSavingInstructions(false);
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setImporting(true);
    setStatusMsg(null);
    setErrorMsg(null);
    try {
      const text = await file.text();
      const result = await onImportBackupFile(text);
      setStatusMsg(
        `Restored ${result.importedChats} chats, ${result.importedMemories} memories, and ${result.importedTemplates} templates.`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to import backup.');
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5">
      <div
        className="fixed inset-0 bg-black/70 backdrop-blur-xs"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Chat Settings and Backup"
        className="relative z-10 w-full max-w-xl max-h-[calc(100dvh-1.5rem)] sm:max-h-[calc(100dvh-2.5rem)] flex flex-col rounded-2xl liquid-glass-surface overflow-hidden"
      >
        {/* Pinned Header */}
        <div className="shrink-0 flex items-center justify-between px-5 py-4 border-b border-white/[0.12] bg-white/[0.03]">
          <div className="flex items-center gap-2.5">
            <Settings className="w-5 h-5" style={{ color: 'var(--glass-accent)' }} />
            <h2 className="text-base font-semibold font-display text-white">
              Chat Settings & Backup
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Chat Settings"
            className="p-1.5 rounded-full liquid-glass-pill text-slate-300 hover:text-white"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Settings Body */}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-5 space-y-6">
          {/* Liquid Glass Color Accent Customizer */}
          <section className="space-y-3" aria-label="Liquid Glass Theme">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Palette className="w-4 h-4" style={{ color: 'var(--glass-accent)' }} />
                <h3 className="text-xs font-semibold text-slate-100">
                  Liquid Glass Accent
                </h3>
              </div>
              <span
                className="text-[11px] font-medium capitalize px-2.5 py-0.5 rounded-full liquid-glass-pill-active text-white"
              >
                {glassAccent}
              </span>
            </div>

            <p className="text-[11px] text-slate-400 leading-relaxed">
              Customize the ambient refractive orbs, glossy specular buttons, and glass highlights across your workspace.
            </p>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {GLASS_ACCENT_LIST.map((theme) => {
                const active = glassAccent === theme.id;
                return (
                  <button
                    key={theme.id}
                    type="button"
                    aria-pressed={active}
                    aria-label={`Select ${theme.label} glass accent`}
                    onClick={() => onChangeGlassAccent(theme.id)}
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
                        <span>Saved</span>
                      </span>
                    )}
                    <button
                      type="submit"
                      disabled={savingInstructions || (!isInstructionsDirty && !savingInstructions)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full liquid-drop-btn disabled:opacity-40 text-xs font-medium text-white"
                    >
                      <Save className="w-3.5 h-3.5" />
                      <span>{savingInstructions ? 'Saving...' : 'Save Instructions'}</span>
                    </button>
                  </div>
                </div>
              </div>
            </form>
          </section>

          {/* Intelligence Mode */}
          <section className="border-t border-white/[0.1] pt-5 space-y-3">
            <div className="flex items-center gap-2">
              <SlidersHorizontal className="w-4 h-4" style={{ color: 'var(--glass-accent)' }} />
              <h3 className="text-xs font-semibold text-slate-100">
                Intelligence & Model Routing
              </h3>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {INTELLIGENCE_MODES.map((m) => {
                const active = intelligenceMode === m.value;
                return (
                  <button
                    key={m.value}
                    type="button"
                    aria-pressed={active}
                    onClick={() => onChangeIntelligenceMode(m.value)}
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

            {intelligenceMode === 'manual' && (
              <label className="block space-y-1.5 pt-1">
                <span className="text-xs text-slate-400">Locked Model</span>
                <select
                  value={selectedModel}
                  onChange={(e) => onChangeSelectedModel(e.target.value)}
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

            {intelligenceMode === 'compare' && (
              <div className="space-y-2 pt-1">
                <p className="text-xs text-slate-400">
                  Select 2–3 models to compare ({compareModels.length} selected)
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                  {MODEL_CATALOG.map((m) => {
                    const selected = compareModels.includes(m.id);
                    return (
                      <button
                        key={m.id}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => onToggleCompareModel(m.id)}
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
              <Upload className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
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
        </div>
      </div>
    </div>
  );
}
