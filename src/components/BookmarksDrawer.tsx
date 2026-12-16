import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowUpRight,
  Bookmark,
  Check,
  CheckCircle2,
  Copy,
  Loader2,
  Search,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import type { ChatThread, TagColorId, TagItem } from '../types';
import {
  extractBookmarkedMessages,
  filterBookmarkedMessages,
  getTagColorStyle,
  removeTagFromList,
  sanitizeTags,
  TAG_COLOR_LIST,
  type BookmarkedMessageEntry,
} from '../utils/tags';
import { ConfirmDialog } from './ConfirmDialog';
import { TagBadge } from './TagBadge';
import { TagPickerPopover } from './TagPickerPopover';

export interface BookmarksContentProps {
  chats: ChatThread[];
  remoteBookmarks?: BookmarkedMessageEntry[];
  hasMoreBookmarks?: boolean;
  loadingBookmarks?: boolean;
  onLoadMoreBookmarks?: () => void;
  onJumpToMessage: (chatId: string, messageId: string) => void;
  onToggleMessageBookmark: (chatId: string, messageId: string) => Promise<void> | void;
  onUpdateMessageTags: (chatId: string, messageId: string, tags: TagItem[]) => Promise<void> | void;
  onNotifyStatus?: (state: 'loading' | 'confirmed' | 'error', message: string) => void;
  onAfterJump?: () => void;
}

export function BookmarksContent({
  chats,
  remoteBookmarks = [],
  hasMoreBookmarks = false,
  loadingBookmarks = false,
  onLoadMoreBookmarks,
  onJumpToMessage,
  onToggleMessageBookmark,
  onUpdateMessageTags,
  onNotifyStatus,
  onAfterJump,
}: BookmarksContentProps) {
  const [query, setQuery] = useState('');
  const [selectedTag, setSelectedTag] = useState<string | 'all'>('all');
  const [selectedColor, setSelectedColor] = useState<TagColorId | 'all'>('all');
  const [openPickerKey, setOpenPickerKey] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [pendingRemoveBookmark, setPendingRemoveBookmark] =
    useState<BookmarkedMessageEntry | null>(null);
  const [removingBookmark, setRemovingBookmark] = useState(false);
  const [bookmarkStatus, setBookmarkStatus] = useState<string | null>(null);

  const bookmarks = useMemo(() => {
    const localEntries = extractBookmarkedMessages(chats);
    const byKey = new Map<string, BookmarkedMessageEntry>();
    for (const entry of remoteBookmarks) {
      byKey.set(`${entry.chatId}:${entry.message.id}`, entry);
    }
    for (const entry of localEntries) {
      byKey.set(`${entry.chatId}:${entry.message.id}`, entry);
    }
    return Array.from(byKey.values()).sort(
      (a, b) => (b.message.createdAt || 0) - (a.message.createdAt || 0)
    );
  }, [chats, remoteBookmarks]);

  const availableTags = useMemo(() => {
    const all: TagItem[] = [];
    for (const entry of bookmarks) {
      all.push(...entry.effectiveTags);
    }
    return sanitizeTags(all, 24);
  }, [bookmarks]);

  const filteredBookmarks = useMemo(
    () => filterBookmarkedMessages(bookmarks, query, selectedTag, selectedColor),
    [bookmarks, query, selectedTag, selectedColor]
  );

  const handleCopy = async (messageId: string, content: string) => {
    try {
      await navigator.clipboard.writeText(content);
      setCopiedId(messageId);
      setTimeout(() => setCopiedId(null), 1600);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleConfirmRemoveBookmark = async () => {
    if (!pendingRemoveBookmark || removingBookmark) return;
    setRemovingBookmark(true);
    onNotifyStatus?.('loading', 'Removing bookmark...');
    try {
      await onToggleMessageBookmark(
        pendingRemoveBookmark.chatId,
        pendingRemoveBookmark.message.id
      );
      setBookmarkStatus('Bookmark removed.');
      onNotifyStatus?.('confirmed', 'Bookmark removed');
      setTimeout(() => setBookmarkStatus(null), 2600);
    } catch {
      onNotifyStatus?.('error', 'Failed to remove bookmark.');
    } finally {
      setRemovingBookmark(false);
      setPendingRemoveBookmark(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-semibold text-slate-100">
            Bookmarks &amp; Saved Tags
          </span>
          <span className="text-[11px] font-mono text-slate-400 tabular-nums">
            {bookmarks.length} saved
          </span>
        </div>

        {bookmarkStatus && (
          <div
            role="status"
            className="flex items-center gap-1.5 text-xs text-emerald-300 px-3 py-2 rounded-2xl border border-emerald-500/30 bg-emerald-500/10"
          >
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
            <span>{bookmarkStatus}</span>
          </div>
        )}

        <div className="relative">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search bookmarks by text, chat, or tag..."
            aria-label="Search bookmarks"
            className="w-full pl-8 pr-3 py-2 text-xs bg-black/30 border border-white/[0.14] rounded-full text-white placeholder:text-slate-500 focus:outline-none focus:border-white/35"
          />
        </div>

        {/* Color Filter Swatches */}
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <span className="text-[11px] font-medium text-slate-400">Color:</span>
          <div className="flex items-center gap-1.5 flex-wrap">
            <button
              type="button"
              aria-pressed={selectedColor === 'all'}
              onClick={() => setSelectedColor('all')}
              className={`px-2.5 py-0.5 rounded-full text-[11px] font-medium transition-all ${
                selectedColor === 'all'
                  ? 'liquid-glass-pill-active text-white'
                  : 'liquid-glass-pill text-slate-300 hover:text-white'
              }`}
            >
              All
            </button>
            {TAG_COLOR_LIST.map((swatch) => {
              const active = selectedColor === swatch.id;
              return (
                <button
                  key={swatch.id}
                  type="button"
                  aria-pressed={active}
                  aria-label={`Filter bookmarks by ${swatch.label}`}
                  onClick={() =>
                    setSelectedColor((prev) => (prev === swatch.id ? 'all' : swatch.id))
                  }
                  className={`w-5 h-5 rounded-full border transition-all flex items-center justify-center ${
                    active
                      ? 'border-white scale-110'
                      : 'border-white/25 opacity-75 hover:opacity-100'
                  }`}
                  style={{
                    backgroundColor: swatch.dotHex,
                    boxShadow: active ? `0 0 10px ${swatch.dotHex}` : 'none',
                  }}
                >
                  {active && <Check className="w-3 h-3 text-slate-950 stroke-[3]" />}
                </button>
              );
            })}
          </div>
        </div>

        {/* Tag Filter Pills */}
        {availableTags.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              aria-pressed={selectedTag === 'all'}
              onClick={() => setSelectedTag('all')}
              className={`px-2.5 py-0.5 rounded-full text-[10px] font-medium transition-all ${
                selectedTag === 'all'
                  ? 'liquid-glass-pill-active text-white'
                  : 'liquid-glass-pill text-slate-300 hover:text-white'
              }`}
            >
              All Tags
            </button>
            {availableTags.map((tag) => (
              <TagBadge
                key={tag.id}
                tag={tag}
                active={selectedTag.toLowerCase() === tag.label.toLowerCase()}
                onClick={() =>
                  setSelectedTag((prev) =>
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

      {/* Bookmark Cards List */}
      <div className="space-y-3">
        {filteredBookmarks.length === 0 ? (
          <div className="py-10 text-center space-y-2.5 rounded-2xl liquid-glass">
            <Bookmark className="w-7 h-7 text-slate-600 mx-auto" />
            <p className="text-xs text-slate-400 max-w-xs mx-auto leading-relaxed">
              {bookmarks.length === 0
                ? 'Bookmark any message in a conversation to save it here with color-coded tags.'
                : 'No bookmarks match your current tag, color, or search filter.'}
            </p>
          </div>
        ) : (
          filteredBookmarks.map((entry) => {
            const pickerKey = `${entry.chatId}:${entry.message.id}`;
            const primaryColor = entry.effectiveTags[0]
              ? getTagColorStyle(entry.effectiveTags[0].color)
              : null;

            return (
              <article
                key={pickerKey}
                className="relative rounded-2xl liquid-glass p-3.5 space-y-2.5"
                style={
                  primaryColor
                    ? {
                        borderLeftWidth: '3px',
                        borderLeftColor: primaryColor.dotHex,
                      }
                    : undefined
                }
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-full bg-white/[0.08] text-slate-200">
                        {entry.message.role === 'user'
                          ? 'Prompt'
                          : entry.message.modelLabel || 'AI Reply'}
                      </span>
                      <span className="text-xs font-medium text-white truncate max-w-[230px]">
                        {entry.chatTitle}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        handleCopy(entry.message.id, entry.message.content || '')
                      }
                      aria-label="Copy bookmarked message"
                      className="p-1.5 rounded-full text-slate-400 hover:text-white hover:bg-white/10 transition-colors"
                    >
                      {copiedId === entry.message.id ? (
                        <Check className="w-3.5 h-3.5 text-emerald-400" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => setPendingRemoveBookmark(entry)}
                      aria-label="Remove bookmark"
                      className="p-1.5 rounded-full text-slate-400 hover:text-rose-400 hover:bg-white/10 transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <p className="text-xs text-slate-200 leading-relaxed line-clamp-3 whitespace-pre-wrap break-words">
                  {entry.message.content ||
                    (entry.message.imageUrl ? 'Generated AI Image' : 'Saved message')}
                </p>

                {/* Color-coded Tags + Add Tag + Jump to Chat */}
                <div className="flex items-center justify-between gap-2 pt-1 flex-wrap">
                  <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                    {entry.effectiveTags.map((tag) => (
                      <TagBadge
                        key={tag.id}
                        tag={tag}
                        onRemove={() =>
                          onUpdateMessageTags(
                            entry.chatId,
                            entry.message.id,
                            removeTagFromList(entry.effectiveTags, tag.label)
                          )
                        }
                      />
                    ))}

                    <div className="relative">
                      <button
                        type="button"
                        onClick={() =>
                          setOpenPickerKey((prev) =>
                            prev === pickerKey ? null : pickerKey
                          )
                        }
                        aria-label="Tag bookmarked message"
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full liquid-glass-pill text-[10px] font-medium text-slate-200 hover:text-white whitespace-nowrap"
                      >
                        <Tag className="w-2.5 h-2.5" style={{ color: 'var(--glass-accent)' }} />
                        <span>{entry.effectiveTags.length > 0 ? 'Edit Tags' : 'Add Tag'}</span>
                      </button>

                      {openPickerKey === pickerKey && (
                        <TagPickerPopover
                          tags={entry.effectiveTags}
                          align="left"
                          placement="bottom"
                          title="Bookmark Tags"
                          onChange={(nextTags) =>
                            onUpdateMessageTags(entry.chatId, entry.message.id, nextTags)
                          }
                          onClose={() => setOpenPickerKey(null)}
                        />
                      )}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      onJumpToMessage(entry.chatId, entry.message.id);
                      onAfterJump?.();
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full liquid-glass-pill text-[11px] font-medium text-white whitespace-nowrap shrink-0"
                  >
                    <span>Open</span>
                    <ArrowUpRight className="w-3 h-3" style={{ color: 'var(--glass-accent)' }} />
                  </button>
                </div>
              </article>
            );
          })
        )}
        {hasMoreBookmarks && onLoadMoreBookmarks && (
          <button
            type="button"
            disabled={loadingBookmarks}
            onClick={onLoadMoreBookmarks}
            className="w-full inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-full liquid-glass-pill text-xs font-medium text-slate-300 hover:text-white disabled:opacity-50"
          >
            {loadingBookmarks && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            <span>{loadingBookmarks ? 'Loading bookmarks...' : 'Load more bookmarks'}</span>
          </button>
        )}
      </div>

      <ConfirmDialog
        isOpen={pendingRemoveBookmark !== null}
        title="Remove Bookmark?"
        description="This removes the bookmark highlight from the message (the chat message itself remains untouched)."
        details={
          pendingRemoveBookmark
            ? [
                `${pendingRemoveBookmark.chatTitle}: "${
                  (pendingRemoveBookmark.message.content || 'Saved message').slice(0, 120)
                }"`,
              ]
            : undefined
        }
        variant="danger"
        confirmLabel="Remove Bookmark"
        loadingLabel="Removing..."
        loading={removingBookmark}
        onConfirm={handleConfirmRemoveBookmark}
        onCancel={() => setPendingRemoveBookmark(null)}
      />
    </div>
  );
}

interface BookmarksDrawerProps extends Omit<BookmarksContentProps, 'onAfterJump'> {
  isOpen: boolean;
  onClose: () => void;
}

export function BookmarksDrawer({
  isOpen,
  onClose,
  ...contentProps
}: BookmarksDrawerProps) {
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
        className="fixed inset-0 bg-black/65 backdrop-blur-xs"
        onClick={onClose}
        aria-hidden="true"
      />
      <aside
        role="dialog"
        aria-modal="true"
        aria-label="Bookmarked Messages and Tags"
        className="relative z-10 w-full max-w-lg h-dvh flex flex-col liquid-glass-surface border-l border-white/[0.14]"
      >
        <div className="shrink-0 flex items-center justify-between px-5 py-4 border-b border-white/[0.12] bg-white/[0.03]">
          <div className="flex items-center gap-2.5">
            <Bookmark className="w-5 h-5" style={{ color: 'var(--glass-accent)' }} />
            <div>
              <h2 className="text-base font-semibold font-display text-white">
                Bookmarks & Saved Messages
              </h2>
              <p className="text-[11px] text-slate-400">
                Color-coded saved prompts and AI responses
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Bookmarks"
            className="p-1.5 rounded-full liquid-glass-pill text-slate-300 hover:text-white"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4">
          <BookmarksContent {...contentProps} onAfterJump={onClose} />
        </div>
      </aside>
    </div>
  );
}
