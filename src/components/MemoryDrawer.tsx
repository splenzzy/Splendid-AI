import React, { useEffect, useRef, useState } from 'react';
import {
  Brain,
  Check,
  CheckCircle2,
  Download,
  Loader2,
  Pencil,
  Plus,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { MemoryCategory, MemoryItem } from '../types';
import { parseAndValidateBackup } from '../utils/workspaceBackup';
import { ConfirmDialog } from './ConfirmDialog';

export interface MemoryBankContentProps {
  memories: MemoryItem[];
  hasMoreMemories?: boolean;
  loadingMoreMemories?: boolean;
  onLoadMoreMemories?: () => void;
  onAddMemory: (content: string, category: MemoryCategory) => Promise<void>;
  onUpdateMemory: (id: string, content: string, category: MemoryCategory) => Promise<void>;
  onDeleteMemory: (id: string) => Promise<void>;
  onExportMemories: () => void;
  onImportMemoriesFile: (rawJson: string) => Promise<{ importedMemories: number }>;
  onNotifyStatus?: (state: 'loading' | 'confirmed' | 'error', message: string) => void;
}

interface MemoryDrawerProps extends MemoryBankContentProps {
  isOpen: boolean;
  onClose: () => void;
}

const CATEGORIES: { value: MemoryCategory; label: string }[] = [
  { value: 'preference', label: 'Preference' },
  { value: 'project', label: 'Project' },
  { value: 'fact', label: 'Fact' },
  { value: 'instruction', label: 'Instruction' },
];

export function MemoryBankContent({
  memories,
  hasMoreMemories = false,
  loadingMoreMemories = false,
  onLoadMoreMemories,
  onAddMemory,
  onUpdateMemory,
  onDeleteMemory,
  onExportMemories,
  onImportMemoriesFile,
  onNotifyStatus,
}: MemoryBankContentProps) {
  const [newContent, setNewContent] = useState('');
  const [newCategory, setNewCategory] = useState<MemoryCategory>('preference');
  const [saving, setSaving] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingContent, setEditingContent] = useState('');
  const [editingCategory, setEditingCategory] = useState<MemoryCategory>('fact');
  const [savingEditId, setSavingEditId] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const [importing, setImporting] = useState(false);
  const [deletingMemory, setDeletingMemory] = useState(false);
  const [pendingDeleteMemory, setPendingDeleteMemory] = useState<MemoryItem | null>(null);
  const [pendingImport, setPendingImport] = useState<{
    fileName: string;
    rawJson: string;
    count: number;
  } | null>(null);

  const [transferMsg, setTransferMsg] = useState<string | null>(null);
  const [transferError, setTransferError] = useState<string | null>(null);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newContent.trim();
    if (!trimmed || saving) return;
    setSaving(true);
    setTransferError(null);
    onNotifyStatus?.('loading', 'Saving memory...');
    try {
      await onAddMemory(trimmed, newCategory);
      setNewContent('');
      setTransferMsg('Memory confirmed and saved.');
      onNotifyStatus?.('confirmed', 'Memory confirmed and saved');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to save memory.';
      setTransferError(msg);
      onNotifyStatus?.('error', msg);
    } finally {
      setSaving(false);
    }
  };

  const handleSaveEdit = async (id: string) => {
    const trimmed = editingContent.trim();
    if (!trimmed || savingEditId) return;
    setSavingEditId(id);
    setTransferError(null);
    onNotifyStatus?.('loading', 'Updating memory...');
    try {
      await onUpdateMemory(id, trimmed, editingCategory);
      setEditingId(null);
      setTransferMsg('Memory updated and confirmed.');
      onNotifyStatus?.('confirmed', 'Memory updated');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to update memory.';
      setTransferError(msg);
      onNotifyStatus?.('error', msg);
    } finally {
      setSavingEditId(null);
    }
  };

  const handleConfirmDeleteMemory = async () => {
    if (!pendingDeleteMemory || deletingMemory) return;
    setDeletingMemory(true);
    setTransferError(null);
    onNotifyStatus?.('loading', 'Deleting memory...');
    try {
      await onDeleteMemory(pendingDeleteMemory.id);
      setTransferMsg('Memory deleted.');
      onNotifyStatus?.('confirmed', 'Memory deleted');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to delete memory.';
      setTransferError(msg);
      onNotifyStatus?.('error', msg);
    } finally {
      setDeletingMemory(false);
      setPendingDeleteMemory(null);
    }
  };

  const handleImportChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setTransferMsg(null);
    setTransferError(null);
    try {
      const text = await file.text();
      const parsed = parseAndValidateBackup(text);
      if (parsed.memories.length === 0) {
        setTransferError('No valid memory entries were found in this JSON file.');
        return;
      }
      setPendingImport({
        fileName: file.name,
        rawJson: text,
        count: parsed.memories.length,
      });
    } catch (err) {
      setTransferError(err instanceof Error ? err.message : 'Failed to read memories file.');
    }
  };

  const handleConfirmImportMemories = async () => {
    if (!pendingImport || importing) return;
    setImporting(true);
    setTransferMsg(null);
    setTransferError(null);
    onNotifyStatus?.('loading', 'Importing memories...');
    try {
      const res = await onImportMemoriesFile(pendingImport.rawJson);
      const textMsg =
        res.importedMemories === 0
          ? 'All memories in this file were already saved.'
          : `Confirmed & imported ${res.importedMemories} ${
              res.importedMemories === 1 ? 'memory' : 'memories'
            }.`;
      setTransferMsg(textMsg);
      onNotifyStatus?.('confirmed', textMsg);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to import memories.';
      setTransferError(msg);
      onNotifyStatus?.('error', msg);
    } finally {
      setImporting(false);
      setPendingImport(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-xs font-semibold text-slate-100">Long-Term Memory Bank</h3>
          <p className="text-[11px] text-slate-400">
            Injected automatically across all chats ({memories.length} saved)
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onExportMemories}
            className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-full liquid-glass-pill text-slate-100 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--glass-accent)' }} />
            <span>Export JSON</span>
          </button>

          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            onChange={handleImportChange}
            aria-label="Import memories JSON file"
            className="hidden"
          />
          <button
            type="button"
            disabled={importing}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-full liquid-glass-pill text-slate-100 whitespace-nowrap disabled:opacity-50"
          >
            {importing ? (
              <Loader2 className="w-3.5 h-3.5 text-emerald-400 animate-spin shrink-0" />
            ) : (
              <Upload className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            )}
            <span>{importing ? 'Importing...' : 'Import JSON'}</span>
          </button>
        </div>
      </div>

      {transferMsg && (
        <div
          role="status"
          className="flex items-center gap-1.5 text-xs text-emerald-300 px-3 py-2 rounded-2xl border border-emerald-500/30 bg-emerald-500/10"
        >
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
          <span>{transferMsg}</span>
        </div>
      )}
      {transferError && (
        <p role="alert" className="text-xs text-red-300 px-3 py-2 rounded-2xl border border-red-500/30 bg-red-500/10">
          {transferError}
        </p>
      )}

      {/* Add Memory Form */}
      <form onSubmit={handleAdd} className="rounded-2xl liquid-glass p-3.5 space-y-2.5">
        <label htmlFor="new-memory-input" className="block text-xs font-medium text-slate-300">
          Add Long-Term Memory
        </label>
        <textarea
          id="new-memory-input"
          rows={2}
          maxLength={500}
          value={newContent}
          onChange={(e) => setNewContent(e.target.value)}
          placeholder="e.g., I prefer concise TypeScript code with Tailwind CSS"
          className="w-full px-3 py-2 text-sm rounded-2xl bg-black/30 border border-white/[0.12] text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-white/30 resize-none"
        />
        <div className="flex items-center justify-between gap-2">
          <select
            value={newCategory}
            onChange={(e) => setNewCategory(e.target.value as MemoryCategory)}
            aria-label="Memory category"
            className="px-3 py-1.5 text-xs rounded-full bg-[#0D1017] border border-white/[0.14] text-slate-200 focus:outline-none focus:border-white/30"
          >
            {CATEGORIES.map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </select>

          <button
            type="submit"
            disabled={!newContent.trim() || saving}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-full liquid-drop-btn disabled:opacity-40 text-white whitespace-nowrap"
          >
            {saving ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Plus className="w-3.5 h-3.5" />
            )}
            <span>{saving ? 'Saving...' : 'Add Memory'}</span>
          </button>
        </div>
      </form>

      {/* Memories List */}
      <div className="space-y-2.5">
        {memories.length === 0 ? (
          <div className="py-10 text-center space-y-2 rounded-2xl liquid-glass">
            <Brain className="w-8 h-8 text-slate-600 mx-auto" />
            <p className="text-sm text-slate-300 font-medium">No memories saved yet</p>
            <p className="text-xs text-slate-500 max-w-xs mx-auto leading-relaxed">
              SPLENDID AI automatically extracts lasting preferences and project details from your chats, or you can add or import them above.
            </p>
          </div>
        ) : (
          memories.map((mem) => {
            const isEditing = editingId === mem.id;
            const isSavingThisEdit = savingEditId === mem.id;
            return (
              <div
                key={mem.id}
                className="rounded-2xl liquid-glass p-3.5 space-y-2"
              >
                {isEditing ? (
                  <div className="space-y-2">
                    <textarea
                      rows={2}
                      maxLength={500}
                      value={editingContent}
                      onChange={(e) => setEditingContent(e.target.value)}
                      aria-label="Edit memory content"
                      className="w-full px-2.5 py-1.5 text-xs rounded-xl bg-black/40 border border-white/25 text-white focus:outline-none resize-none"
                    />
                    <div className="flex items-center justify-between gap-2">
                      <select
                        value={editingCategory}
                        onChange={(e) => setEditingCategory(e.target.value as MemoryCategory)}
                        aria-label="Edit memory category"
                        className="px-2.5 py-1 text-xs rounded-full bg-[#0D1017] border border-white/[0.14] text-slate-200"
                      >
                        {CATEGORIES.map((c) => (
                          <option key={c.value} value={c.value}>
                            {c.label}
                          </option>
                        ))}
                      </select>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={isSavingThisEdit}
                          onClick={() => setEditingId(null)}
                          className="px-2.5 py-1 text-xs rounded-full text-slate-400 hover:text-white disabled:opacity-40"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          disabled={!editingContent.trim() || isSavingThisEdit}
                          onClick={() => handleSaveEdit(mem.id)}
                          className="inline-flex items-center gap-1 px-3 py-1 text-xs font-medium rounded-full liquid-drop-btn text-white disabled:opacity-50"
                        >
                          {isSavingThisEdit ? (
                            <Loader2 className="w-3 h-3 animate-spin" />
                          ) : (
                            <Check className="w-3 h-3" />
                          )}
                          <span>{isSavingThisEdit ? 'Saving...' : 'Save'}</span>
                        </button>
                      </div>
                    </div>
                  </div>
                ) : (
                  <>
                    <p className="text-sm text-slate-200 leading-relaxed break-words">
                      {mem.content}
                    </p>
                    <div className="flex items-center justify-between gap-2 text-xs text-slate-400">
                      <div className="flex items-center gap-2 capitalize">
                        <span>{mem.category}</span>
                        <span aria-hidden="true">·</span>
                        <span>{mem.source}</span>
                      </div>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingId(mem.id);
                            setEditingContent(mem.content);
                            setEditingCategory(mem.category);
                          }}
                          aria-label={`Edit memory '${mem.content.slice(0, 24)}'`}
                          className="p-1.5 rounded text-slate-400 hover:text-white hover:bg-white/5"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setPendingDeleteMemory(mem)}
                          aria-label={`Delete memory '${mem.content.slice(0, 24)}'`}
                          className="p-1.5 rounded text-slate-400 hover:text-red-400 hover:bg-white/5"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </>
                )}
              </div>
            );
          })
        )}
        {hasMoreMemories && onLoadMoreMemories && (
          <button
            type="button"
            disabled={loadingMoreMemories}
            onClick={onLoadMoreMemories}
            className="w-full py-2 px-3 rounded-full liquid-glass-pill text-xs font-medium text-slate-300 hover:text-white disabled:opacity-50"
          >
            {loadingMoreMemories ? 'Loading memories...' : 'Load older memories'}
          </button>
        )}
      </div>

      <ConfirmDialog
        isOpen={pendingDeleteMemory !== null}
        title="Delete Long-Term Memory?"
        description="This memory will be permanently removed from future conversation context."
        details={pendingDeleteMemory ? [pendingDeleteMemory.content] : undefined}
        variant="danger"
        confirmLabel="Delete Memory"
        loadingLabel="Deleting..."
        loading={deletingMemory}
        onConfirm={handleConfirmDeleteMemory}
        onCancel={() => setPendingDeleteMemory(null)}
      />

      <ConfirmDialog
        isOpen={pendingImport !== null}
        title="Confirm Memory Import"
        description={`Review memories from "${pendingImport?.fileName || 'memories.json'}" before adding them to your Memory Bank:`}
        details={
          pendingImport
            ? [
                `${pendingImport.count} ${
                  pendingImport.count === 1 ? 'memory entry' : 'memory entries'
                } ready to import (duplicates are skipped automatically)`,
              ]
            : undefined
        }
        confirmLabel="Confirm & Import"
        loadingLabel="Importing..."
        loading={importing}
        onConfirm={handleConfirmImportMemories}
        onCancel={() => setPendingImport(null)}
      />
    </div>
  );
}

export function MemoryDrawer({
  isOpen,
  onClose,
  ...contentProps
}: MemoryDrawerProps) {
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div
        className="fixed inset-0 bg-black/60 backdrop-blur-xs"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Memory Bank"
        className="relative z-10 w-full max-w-md h-dvh max-h-dvh liquid-glass-surface border-y-0 border-r-0 flex flex-col overflow-hidden"
      >
        <div className="shrink-0 flex items-center justify-between px-5 py-4 border-b border-white/[0.12] bg-white/[0.03]">
          <div className="flex items-center gap-2.5">
            <Brain className="w-5 h-5" style={{ color: 'var(--glass-accent)' }} />
            <div>
              <h2 className="text-base font-semibold font-display text-white">
                Memory Bank
              </h2>
              <p className="text-xs text-slate-400">
                Injected automatically across all chats
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Memory Bank"
            className="p-2 rounded-full liquid-glass-pill text-slate-300 hover:text-white"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4">
          <MemoryBankContent {...contentProps} />
        </div>
      </div>
    </div>
  );
}
