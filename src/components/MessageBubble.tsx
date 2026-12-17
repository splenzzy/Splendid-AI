import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowRight,
  Bookmark,
  BookOpen,
  Check,
  ChevronDown,
  ChevronUp,
  Code2,
  Copy,
  Download,
  ExternalLink,
  Eye,
  FileText,
  Globe,
  Image as ImageIcon,
  Loader2,
  Maximize2,
  Minimize2,
  Pencil,
  RotateCcw,
  Tag,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { motion } from 'motion/react';
import { buildFollowUpSuggestions } from '../../api/_lib/routing.js';
import type { ChatMessage, TagItem } from '../types';
import { extractArtifactFromMarkdown, type CodeArtifact } from '../utils/artifacts';
import { getNextStreamIndex } from '../utils/streamText';
import { getTagColorStyle, removeTagFromList } from '../utils/tags';
import { AppLogo } from './AppLogo';
import { ConfirmDialog } from './ConfirmDialog';
import { FinancialToolCard, FinancialToolErrorCard } from './FinancialToolCard';
import { MarkdownRenderer } from './MarkdownRenderer';
import { TagBadge } from './TagBadge';
import { TagPickerPopover } from './TagPickerPopover';

const MESSAGE_INITIAL = {
  opacity: 0,
  y: 18,
  scale: 0.985,
};

const MESSAGE_ANIMATE = {
  opacity: 1,
  y: 0,
  scale: 1,
};

const MESSAGE_TRANSITION = {
  type: 'spring' as const,
  stiffness: 360,
  damping: 28,
  mass: 0.82,
  opacity: {
    duration: 0.22,
    ease: [0.16, 1, 0.3, 1] as const,
  },
};

interface MessageBubbleProps {
  message: ChatMessage;
  isLatestAssistant?: boolean;
  hasSubsequentMessages?: boolean;
  isHighlighted?: boolean;
  isSpeaking: boolean;
  isStreaming?: boolean;
  onStreamComplete?: (messageId: string) => void;
  onToggleSpeak: (messageId: string, text: string) => void;
  onRegenerate?: (messageId: string) => void;
  onEditMessage?: (messageId: string, newContent: string) => Promise<void> | void;
  onToggleBookmark?: (messageId: string) => Promise<void> | void;
  onUpdateTags?: (messageId: string, tags: TagItem[]) => void;
  onOpenArtifact?: (artifact: CodeArtifact) => void;
  onSelectFollowUp?: (prompt: string) => void;
  disableActions?: boolean;
}

function getHostname(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return 'Source';
  }
}

export const MessageBubble = React.memo(function MessageBubble({
  message,
  isLatestAssistant = false,
  hasSubsequentMessages = false,
  isHighlighted = false,
  isSpeaking,
  isStreaming = false,
  onStreamComplete,
  onToggleSpeak,
  onRegenerate,
  onEditMessage,
  onToggleBookmark,
  onUpdateTags,
  onOpenArtifact,
  onSelectFollowUp,
  disableActions = false,
}: MessageBubbleProps) {
  const [copied, setCopied] = useState(false);
  const [councilOpen, setCouncilOpen] = useState(false);
  const [imgStatus, setImgStatus] = useState<'loading' | 'loaded' | 'error'>(() =>
    message.imageUrl?.startsWith('data:') ? 'loaded' : 'loading'
  );
  const [downloading, setDownloading] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [editDraft, setEditDraft] = useState(message.content || '');
  const [pendingEditText, setPendingEditText] = useState<string | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);
  const [bookmarkPending, setBookmarkPending] = useState(false);
  const [tagPickerOpen, setTagPickerOpen] = useState(false);
  const [isReadingMode, setIsReadingMode] = useState(false);
  const [readingFontSize, setReadingFontSize] = useState<'normal' | 'large' | 'xlarge'>('normal');

  useEffect(() => {
    setImgStatus(message.imageUrl?.startsWith('data:') ? 'loaded' : 'loading');
  }, [message.imageUrl]);

  useEffect(() => {
    if (!isReadingMode) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsReadingMode(false);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isReadingMode]);

  const messageTags = message.tags || [];
  const primaryTagColor = messageTags[0] ? getTagColorStyle(messageTags[0].color) : null;

  const fullText = message.content || '';
  const [streamCursor, setStreamCursor] = useState<number>(() =>
    isStreaming ? 0 : fullText.length
  );

  const onStreamCompleteRef = React.useRef(onStreamComplete);
  onStreamCompleteRef.current = onStreamComplete;

  // Smooth ~30fps throttled writing animation so ReactMarkdown/hljs never stutters on long blocks
  useEffect(() => {
    if (!isStreaming || !fullText) {
      setStreamCursor(fullText.length);
      return;
    }

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) {
      setStreamCursor(fullText.length);
      onStreamCompleteRef.current?.(message.id);
      return;
    }

    setStreamCursor(0);
    let animationFrameId: number;
    const startTime = performance.now();
    let lastCommit = 0;
    const targetDuration = Math.min(Math.max(fullText.length * 3, 280), 850);

    const updateStream = (now: number) => {
      const elapsed = now - startTime;
      const progress = Math.min(1, elapsed / targetDuration);
      const eased = 1 - Math.pow(1 - progress, 3);
      const targetIndex = Math.floor(eased * fullText.length);

      if (progress >= 1) {
        setStreamCursor(fullText.length);
        onStreamCompleteRef.current?.(message.id);
        return;
      }

      if (now - lastCommit >= 34) {
        lastCommit = now;
        setStreamCursor(targetIndex);
      }
      animationFrameId = requestAnimationFrame(updateStream);
    };

    animationFrameId = requestAnimationFrame(updateStream);

    return () => {
      cancelAnimationFrame(animationFrameId);
    };
  }, [isStreaming, fullText, message.id]);

  const activelyStreaming = isStreaming && streamCursor < fullText.length;
  const visibleContent = activelyStreaming
    ? fullText.slice(0, streamCursor)
    : fullText;

  const handleCopyMessage = async () => {
    try {
      const textToCopy = message.compareResults?.length
        ? message.compareResults
            .map((r) => `## ${r.modelLabel}\n${r.text || r.error || ''}`)
            .join('\n\n')
        : message.content;
      await navigator.clipboard.writeText(textToCopy);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleDownloadImage = async () => {
    if (!message.imageUrl) return;
    setDownloading(true);
    try {
      const res = await fetch(message.imageUrl);
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `splendid-ai-${Date.now()}.png`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch {
      const link = document.createElement('a');
      link.href = message.imageUrl;
      link.download = `splendid-ai-${Date.now()}.png`;
      document.body.appendChild(link);
      link.click();
      link.remove();
    } finally {
      setDownloading(false);
    }
  };

  useEffect(() => {
    setEditDraft(message.content || '');
    setIsEditing(false);
  }, [message.id, message.content]);

  const detectedArtifact = useMemo(() => {
    if (message.role !== 'assistant' || message.error || message.imageUrl) return null;
    return extractArtifactFromMarkdown(fullText, message.id);
  }, [message.role, message.error, message.imageUrl, message.id, fullText]);

  const followUpSuggestions = useMemo(() => {
    if (!isLatestAssistant || message.role !== 'assistant' || message.error) return [];
    if (Array.isArray(message.followUps) && message.followUps.length > 0) {
      return message.followUps.slice(0, 3);
    }
    return buildFollowUpSuggestions({
      prompt: message.imagePrompt || '',
      responseText: fullText,
      isImage: Boolean(message.imageUrl),
      hasArtifact: Boolean(detectedArtifact),
      hasCitations: Boolean(message.citations?.length),
    });
  }, [
    isLatestAssistant,
    message.role,
    message.error,
    message.followUps,
    message.imagePrompt,
    message.imageUrl,
    message.citations?.length,
    fullText,
    detectedArtifact,
  ]);

  const handleSaveEdit = () => {
    const trimmed = editDraft.trim();
    if (!trimmed || !onEditMessage || savingEdit) return;
    setPendingEditText(trimmed);
  };

  const handleConfirmSaveEdit = async () => {
    if (!pendingEditText || !onEditMessage || savingEdit) return;
    const textToSubmit = pendingEditText;
    setSavingEdit(true);
    try {
      setIsEditing(false);
      setPendingEditText(null);
      await onEditMessage(message.id, textToSubmit);
    } finally {
      setSavingEdit(false);
    }
  };

  const handleBookmarkClick = async () => {
    if (!onToggleBookmark || bookmarkPending) return;
    setBookmarkPending(true);
    try {
      await onToggleBookmark(message.id);
    } finally {
      setBookmarkPending(false);
    }
  };

  if (message.role === 'user') {
    return (
      <motion.div
        id={`msg-${message.id}`}
        initial={MESSAGE_INITIAL}
        animate={MESSAGE_ANIMATE}
        transition={MESSAGE_TRANSITION}
        style={{ transformOrigin: 'bottom right' }}
        className={`chat-message-item group flex flex-col items-end gap-1.5 rounded-2xl transition-colors duration-300 ${
          isHighlighted ? 'ring-2 ring-white/40 bg-white/[0.04] p-2 -m-2' : ''
        }`}
      >
        <div
          style={
            primaryTagColor
              ? {
                  borderRightWidth: '3px',
                  borderRightColor: primaryTagColor.dotHex,
                  boxShadow: `0 14px 36px -14px ${primaryTagColor.glowRgba}`,
                }
              : undefined
          }
          className={`${
            isEditing ? 'w-full max-w-2xl' : 'max-w-2xl'
          } rounded-2xl liquid-glass px-4 py-2.5 space-y-2.5`}
        >
          {message.attachments && message.attachments.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {message.attachments.map((att) =>
                att.type === 'image' && att.dataUrl ? (
                  <img
                    key={att.id}
                    src={att.dataUrl}
                    alt={att.name}
                    referrerPolicy="no-referrer"
                    className="h-24 w-24 object-cover rounded-xl border border-white/15"
                  />
                ) : (
                  <div
                    key={att.id}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full liquid-glass-pill text-xs text-zinc-200"
                  >
                    <FileText className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--glass-accent)' }} />
                    <span className="truncate max-w-[180px]">{att.name}</span>
                  </div>
                )
              )}
            </div>
          )}

          {isEditing ? (
            <div className="space-y-2.5">
              <textarea
                value={editDraft}
                onChange={(e) => setEditDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    handleSaveEdit();
                  } else if (e.key === 'Escape') {
                    setIsEditing(false);
                    setEditDraft(message.content || '');
                  }
                }}
                aria-label="Edit prompt text"
                rows={3}
                autoFocus
                className="w-full rounded-xl bg-black/40 border border-white/15 px-3 py-2 text-[15px] leading-relaxed text-zinc-100 focus:outline-none focus:border-white/35 resize-y"
              />
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setIsEditing(false);
                    setEditDraft(message.content || '');
                  }}
                  className="px-3 py-1.5 rounded-full text-xs font-medium text-zinc-300 hover:text-white hover:bg-white/[0.1] transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={!editDraft.trim() || disableActions}
                  onClick={handleSaveEdit}
                  className="px-3.5 py-1.5 rounded-full liquid-drop-btn disabled:opacity-40 text-xs font-medium text-white"
                >
                  Save & Resend
                </button>
              </div>
            </div>
          ) : (
            <p className="text-[15px] leading-[1.6] text-zinc-100 whitespace-pre-wrap break-words">
              {message.content}
            </p>
          )}
        </div>

        {!isEditing && (messageTags.length > 0 || message.bookmarked) && (
          <div className="flex flex-wrap items-center justify-end gap-1.5 max-w-2xl">
            {message.bookmarked && (
              <span
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium border border-white/20 bg-white/[0.08] text-white"
              >
                <Bookmark
                  className="w-2.5 h-2.5 fill-current"
                  style={{ color: 'var(--glass-accent)' }}
                />
                <span>Bookmarked</span>
              </span>
            )}
            {messageTags.map((tag) => (
              <TagBadge
                key={tag.id}
                tag={tag}
                onRemove={
                  onUpdateTags
                    ? () => onUpdateTags(message.id, removeTagFromList(messageTags, tag.label))
                    : undefined
                }
              />
            ))}
          </div>
        )}

        {!isEditing && (onEditMessage || onToggleBookmark || onUpdateTags) && (
          <div
            className={`flex items-center gap-1 transition-opacity ${
              tagPickerOpen || message.bookmarked
                ? 'opacity-100'
                : 'opacity-80 sm:opacity-0 sm:group-hover:opacity-100 focus-within:opacity-100'
            }`}
          >
            {onToggleBookmark && (
              <button
                type="button"
                disabled={bookmarkPending}
                onClick={handleBookmarkClick}
                aria-pressed={Boolean(message.bookmarked)}
                aria-label={message.bookmarked ? 'Remove message bookmark' : 'Bookmark message'}
                className={`inline-flex items-center gap-1 px-2 py-1 rounded-full text-[11px] transition-colors whitespace-nowrap disabled:opacity-60 ${
                  message.bookmarked
                    ? 'text-white bg-white/[0.1] border border-white/20'
                    : 'text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.06]'
                }`}
              >
                {bookmarkPending ? (
                  <Loader2 className="w-3 h-3 animate-spin" />
                ) : (
                  <Bookmark
                    className={`w-3 h-3 ${message.bookmarked ? 'fill-current' : ''}`}
                    style={message.bookmarked ? { color: 'var(--glass-accent)' } : undefined}
                  />
                )}
                <span>{bookmarkPending ? 'Saving...' : message.bookmarked ? 'Saved' : 'Bookmark'}</span>
              </button>
            )}

            {onUpdateTags && (
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setTagPickerOpen((prev) => !prev)}
                  aria-expanded={tagPickerOpen}
                  aria-label="Tag prompt message"
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-full text-[11px] text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.06] transition-colors whitespace-nowrap"
                >
                  <Tag
                    className="w-3 h-3"
                    style={messageTags.length > 0 ? { color: 'var(--glass-accent)' } : undefined}
                  />
                  <span>{messageTags.length > 0 ? `Tags (${messageTags.length})` : 'Tag'}</span>
                </button>
                {tagPickerOpen && (
                  <TagPickerPopover
                    tags={messageTags}
                    align="right"
                    placement="bottom"
                    title="Message Tags"
                    onChange={(nextTags) => onUpdateTags(message.id, nextTags)}
                    onClose={() => setTagPickerOpen(false)}
                  />
                )}
              </div>
            )}

            {onEditMessage && (
              <button
                type="button"
                disabled={disableActions}
                onClick={() => {
                  setEditDraft(message.content || '');
                  setIsEditing(true);
                }}
                aria-label="Edit prompt"
                className="inline-flex items-center gap-1 px-2 py-1 rounded-full text-[11px] text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.06] transition-colors disabled:opacity-40 whitespace-nowrap"
              >
                <Pencil className="w-3 h-3" />
                <span>Edit</span>
              </button>
            )}
          </div>
        )}
        <ConfirmDialog
          isOpen={pendingEditText !== null}
          title="Confirm Prompt Edit & Resend"
          description={
            hasSubsequentMessages
              ? 'Applying this edit will replace following messages in this thread and generate a fresh response.'
              : 'Confirm sending this updated prompt?'
          }
          details={pendingEditText ? [pendingEditText.slice(0, 180)] : undefined}
          confirmLabel="Confirm & Resend"
          loadingLabel="Updating..."
          loading={savingEdit}
          onConfirm={handleConfirmSaveEdit}
          onCancel={() => setPendingEditText(null)}
        />
      </motion.div>
    );
  }

  const isCompare = Boolean(message.compareResults && message.compareResults.length > 0);
  const speakableText = isCompare
    ? (message.compareResults || []).map((r) => `${r.modelLabel}: ${r.text}`).join('. ')
    : message.content;

  return (
    <motion.div
      id={`msg-${message.id}`}
      initial={MESSAGE_INITIAL}
      animate={MESSAGE_ANIMATE}
      transition={MESSAGE_TRANSITION}
      style={{ transformOrigin: 'bottom left' }}
      className={`chat-message-item group w-full flex items-start gap-3.5 rounded-2xl transition-colors duration-300 ${
        isHighlighted ? 'ring-2 ring-white/40 bg-white/[0.04] p-2.5 -m-2.5' : ''
      }`}
    >
      {/* Exact Application Logo Avatar on Left */}
      <div className="relative mt-0.5 shrink-0 hidden sm:block">
        <AppLogo size="sm" rounded="full" />
      </div>

      {/* Borderless Canvas Content */}
      <div
        className="flex-1 min-w-0 space-y-3"
        style={
          primaryTagColor
            ? {
                borderLeft: `2px solid ${primaryTagColor.dotHex}`,
                paddingLeft: '0.85rem',
              }
            : undefined
        }
      >
        {/* Source Citation Pills above AI Response */}
        {message.citations && message.citations.length > 0 && (
          <div className="space-y-1.5">
            <div className="flex items-center gap-1.5 text-xs text-zinc-400">
              <Globe className="w-3.5 h-3.5" style={{ color: 'var(--glass-accent)' }} />
              <span>Sources</span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {message.citations.map((cit, idx) => (
                <a
                  key={`${cit.url}-${idx}`}
                  href={cit.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full liquid-glass-pill text-xs text-zinc-200 hover:text-white max-w-[260px]"
                >
                  <span
                    className="font-mono text-[11px] tabular-nums shrink-0"
                    style={{ color: 'var(--glass-accent-soft)' }}
                  >
                    {idx + 1}
                  </span>
                  <span className="truncate">{cit.title || getHostname(cit.url)}</span>
                  <ExternalLink className="w-3 h-3 text-zinc-400 shrink-0" />
                </a>
              ))}
            </div>
          </div>
        )}

        {/* Error State */}
        {message.error ? (
          message.provider === 'ccardgenerator' ||
          message.modelId === 'financial-tools' ||
          /^HTTP\s+(400|401|429|500|504)\b/i.test(message.routeReason || '') ? (
            <FinancialToolErrorCard
              message={message}
              onRetry={onRegenerate ? () => onRegenerate(message.id) : undefined}
              disableActions={disableActions}
            />
          ) : (
            <div className="rounded-2xl border border-red-500/35 bg-red-500/10 backdrop-blur-xl px-4 py-3 text-sm text-red-200">
              {message.error}
            </div>
          )
        ) : message.financialToolResult ? (
          <FinancialToolCard result={message.financialToolResult} />
        ) : message.imageUrl ? (
          /* Generated Image Inline Preview + 1-Click Download */
          <div className="max-w-lg rounded-2xl liquid-glass overflow-hidden">
            <div className="relative bg-black/50 min-h-[240px] flex items-center justify-center">
              {imgStatus === 'loading' && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-xs text-zinc-400 bg-black/40">
                  <ImageIcon className="w-6 h-6 animate-pulse" style={{ color: 'var(--glass-accent)' }} />
                  <span>Generating image via {message.modelLabel || 'AI Studio'}...</span>
                </div>
              )}
              {imgStatus === 'error' ? (
                <div className="p-8 text-center space-y-3">
                  <ImageIcon className="w-8 h-8 text-zinc-500 mx-auto" />
                  <p className="text-sm text-zinc-400">
                    Image preview could not be loaded (provider rate limit or network block).
                  </p>
                  {onRegenerate && (
                    <button
                      type="button"
                      disabled={disableActions}
                      onClick={() => onRegenerate(message.id)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full liquid-drop-btn text-xs font-medium text-white disabled:opacity-40"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Retry Image</span>
                    </button>
                  )}
                </div>
              ) : (
                <img
                  src={message.imageUrl}
                  alt={message.imagePrompt || 'Generated AI image'}
                  referrerPolicy="no-referrer"
                  onLoad={() => setImgStatus('loaded')}
                  onError={() => setImgStatus('error')}
                  className="w-full h-auto max-h-[480px] object-contain"
                />
              )}
            </div>
            <div className="flex items-center justify-between gap-3 px-4 py-3 border-t border-white/[0.12] bg-white/[0.02]">
              <p className="text-xs text-zinc-300 truncate">{message.imagePrompt}</p>
              <button
                type="button"
                onClick={handleDownloadImage}
                disabled={downloading}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-full liquid-drop-btn text-white whitespace-nowrap shrink-0 disabled:opacity-50"
              >
                <Download className="w-3.5 h-3.5" />
                <span>{downloading ? 'Saving...' : 'Download'}</span>
              </button>
            </div>
          </div>
        ) : isCompare ? (
          /* Compare Side-by-Side Columns */
          <div
            className={`grid gap-3 ${
              (message.compareResults?.length || 2) >= 3
                ? 'grid-cols-1 lg:grid-cols-3'
                : 'grid-cols-1 md:grid-cols-2'
            }`}
          >
            {message.compareResults!.map((col) => {
              const colArtifact =
                !col.error && col.text
                  ? extractArtifactFromMarkdown(col.text, `${message.id}-${col.modelId}`)
                  : null;
              return (
                <div
                  key={col.modelId}
                  className="min-w-0 flex flex-col rounded-2xl liquid-glass overflow-hidden"
                >
                  <div className="flex items-center justify-between gap-2 px-4 py-2.5 border-b border-white/[0.12] bg-white/[0.03]">
                    <span className="text-xs font-semibold text-white truncate">
                      {col.modelLabel}
                    </span>
                    <div className="flex items-center gap-2 shrink-0">
                      {col.latencyMs > 0 && (
                        <span className="text-[11px] font-mono text-zinc-400 tabular-nums">
                          {col.latencyMs}ms
                        </span>
                      )}
                      {colArtifact && onOpenArtifact && (
                        <button
                          type="button"
                          onClick={() => onOpenArtifact(colArtifact)}
                          aria-label={`Open live preview for ${col.modelLabel}`}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full liquid-drop-btn text-[11px] font-medium text-white"
                        >
                          <Eye className="w-3 h-3" />
                          <span>Preview</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onToggleSpeak(`${message.id}-${col.modelId}`, col.text)}
                        aria-label={`Read ${col.modelLabel} response aloud`}
                        className="p-1 rounded text-zinc-400 hover:text-white hover:bg-white/10"
                      >
                        <Volume2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                  <div className="p-4 flex-1 min-w-0 overflow-x-auto">
                    {col.error ? (
                      <p className="text-sm text-red-300">{col.error}</p>
                    ) : (
                      <MarkdownRenderer content={col.text} />
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          /* Borderless Standard / Council Synthesized Response */
          <div className="py-0.5 text-zinc-100 leading-[1.65] min-w-0">
            <MarkdownRenderer content={visibleContent} />
            {activelyStreaming && (
              <span
                aria-hidden="true"
                className="inline-block w-1.5 h-4 align-middle rounded-[1px] ml-1 animate-pulse"
                style={{ backgroundColor: 'var(--glass-accent)' }}
              />
            )}

            {/* Council Expandable Accordion */}
            {message.councilDrafts && message.councilDrafts.length > 0 && !activelyStreaming && (
              <div className="mt-4 pt-3 border-t border-white/10">
                <button
                  type="button"
                  aria-expanded={councilOpen}
                  onClick={() => setCouncilOpen((prev) => !prev)}
                  className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full liquid-glass-pill text-xs font-medium text-zinc-100"
                >
                  {councilOpen ? (
                    <ChevronUp className="w-4 h-4" style={{ color: 'var(--glass-accent)' }} />
                  ) : (
                    <ChevronDown className="w-4 h-4" style={{ color: 'var(--glass-accent)' }} />
                  )}
                  <span>
                    Inspect Individual Council Drafts ({message.councilDrafts.length})
                  </span>
                </button>

                {councilOpen && (
                  <div className="mt-3 grid grid-cols-1 md:grid-cols-2 gap-3">
                    {message.councilDrafts.map((draft) => (
                      <div
                        key={draft.modelId}
                        className="rounded-2xl liquid-glass p-3.5 space-y-2"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-zinc-100 truncate">
                            {draft.modelLabel}
                          </span>
                          <span className="text-[11px] font-mono text-zinc-400 tabular-nums shrink-0">
                            {draft.status === 'fulfilled' ? `${draft.latencyMs}ms` : 'Unavailable'}
                          </span>
                        </div>
                        {draft.status === 'fulfilled' ? (
                          <div className="text-xs text-zinc-300 max-h-60 overflow-y-auto pr-1">
                            <MarkdownRenderer content={draft.text} />
                          </div>
                        ) : (
                          <p className="text-xs text-zinc-500">{draft.error || 'Model unavailable'}</p>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
            {/* Live Artifact Preview Card Button */}
            {detectedArtifact && !activelyStreaming && onOpenArtifact && (
              <div className="mt-4">
                <button
                  type="button"
                  onClick={() => onOpenArtifact(detectedArtifact)}
                  className="w-full sm:w-auto min-w-0 sm:min-w-[280px] text-left rounded-2xl liquid-glass-pill px-4 py-3 flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 sm:gap-4"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0 border border-white/20"
                      style={{ backgroundColor: 'var(--glass-accent-tint)' }}
                    >
                      <Code2 className="w-4 h-4" style={{ color: 'var(--glass-accent)' }} />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-white truncate">
                        {detectedArtifact.title}
                      </p>
                      <p className="text-[11px] text-zinc-400">
                        {detectedArtifact.kind === 'html'
                          ? 'Interactive HTML Artifact'
                          : 'React UI Artifact'}
                      </p>
                    </div>
                  </div>
                  <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full liquid-drop-btn text-xs font-medium text-white whitespace-nowrap shrink-0">
                    <Eye className="w-3.5 h-3.5" />
                    <span>Open Live Preview</span>
                  </span>
                </button>
              </div>
            )}
          </div>
        )}

        {/* Sleek Model Pill Tag + Color Tags + Compact Actions Underneath */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full liquid-glass-pill text-[11px] text-zinc-400">
              <span className="text-zinc-200 font-medium">
                {message.modelLabel || 'SPLENDID AI'}
              </span>
              {typeof message.latencyMs === 'number' && message.latencyMs > 0 && (
                <>
                  <span aria-hidden="true">•</span>
                  <span className="font-mono tabular-nums">{message.latencyMs}ms</span>
                </>
              )}
              {message.searchProvider && (
                <>
                  <span aria-hidden="true">•</span>
                  <span style={{ color: 'var(--glass-accent-soft)' }}>
                    {message.searchProvider === 'tavily'
                      ? 'Tavily Search'
                      : message.searchProvider === 'gemini_grounding'
                      ? 'Google Search'
                      : 'Browser Search'}
                  </span>
                </>
              )}
            </span>

            {message.bookmarked && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium border border-white/20 bg-white/[0.08] text-white">
                <Bookmark
                  className="w-2.5 h-2.5 fill-current"
                  style={{ color: 'var(--glass-accent)' }}
                />
                <span>Bookmarked</span>
              </span>
            )}

            {messageTags.map((tag) => (
              <TagBadge
                key={tag.id}
                tag={tag}
                onRemove={
                  onUpdateTags
                    ? () => onUpdateTags(message.id, removeTagFromList(messageTags, tag.label))
                    : undefined
                }
              />
            ))}
          </div>

          <div
            className={`flex flex-wrap items-center gap-1 transition-opacity ${
              tagPickerOpen || message.bookmarked
                ? 'opacity-100'
                : 'opacity-85 sm:opacity-65 sm:group-hover:opacity-100 focus-within:opacity-100'
            }`}
          >
            <button
              type="button"
              onClick={handleCopyMessage}
              aria-label={copied ? 'Copied response' : 'Copy response'}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.1] transition-colors whitespace-nowrap shrink-0"
            >
              {copied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
              <span>{copied ? 'Copied' : 'Copy'}</span>
            </button>

            {!message.error && !message.imageUrl && !isCompare && (
              <button
                type="button"
                onClick={() => setIsReadingMode(true)}
                aria-label="Open distraction-free reading mode"
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.1] transition-colors whitespace-nowrap shrink-0"
              >
                <BookOpen className="w-3 h-3" style={{ color: 'var(--glass-accent)' }} />
                <span>Read Mode</span>
              </button>
            )}

            {speakableText && (
              <button
                type="button"
                onClick={() => onToggleSpeak(message.id, speakableText)}
                aria-label={isSpeaking ? 'Stop read aloud' : 'Read response aloud'}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.1] transition-colors whitespace-nowrap shrink-0"
              >
                {isSpeaking ? (
                  <>
                    <VolumeX className="w-3 h-3" style={{ color: 'var(--glass-accent)' }} />
                    <span style={{ color: 'var(--glass-accent-soft)' }}>Stop</span>
                  </>
                ) : (
                  <>
                    <Volume2 className="w-3 h-3" />
                    <span>Read Aloud</span>
                  </>
                )}
              </button>
            )}

            {onToggleBookmark && (
              <button
                type="button"
                disabled={bookmarkPending}
                onClick={handleBookmarkClick}
                aria-pressed={Boolean(message.bookmarked)}
                aria-label={message.bookmarked ? 'Remove message bookmark' : 'Bookmark message'}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] transition-colors whitespace-nowrap shrink-0 disabled:opacity-60 ${
                  message.bookmarked
                    ? 'text-white bg-white/[0.1] border border-white/20'
                    : 'text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.1]'
                }`}
              >
                {bookmarkPending ? (
                  <Loader2 className="w-3 h-3 animate-spin" />
                ) : (
                  <Bookmark
                    className={`w-3 h-3 ${message.bookmarked ? 'fill-current' : ''}`}
                    style={message.bookmarked ? { color: 'var(--glass-accent)' } : undefined}
                  />
                )}
                <span>{bookmarkPending ? 'Saving...' : message.bookmarked ? 'Saved' : 'Bookmark'}</span>
              </button>
            )}

            {onUpdateTags && (
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setTagPickerOpen((prev) => !prev)}
                  aria-expanded={tagPickerOpen}
                  aria-label="Tag response message"
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.1] transition-colors whitespace-nowrap shrink-0"
                >
                  <Tag
                    className="w-3 h-3"
                    style={messageTags.length > 0 ? { color: 'var(--glass-accent)' } : undefined}
                  />
                  <span>{messageTags.length > 0 ? `Tags (${messageTags.length})` : 'Tag'}</span>
                </button>
                {tagPickerOpen && (
                  <TagPickerPopover
                    tags={messageTags}
                    align="right"
                    placement="bottom"
                    title="Message Tags"
                    onChange={(nextTags) => onUpdateTags(message.id, nextTags)}
                    onClose={() => setTagPickerOpen(false)}
                  />
                )}
              </div>
            )}

            {onRegenerate && (
              <button
                type="button"
                disabled={disableActions}
                onClick={() => onRegenerate(message.id)}
                aria-label="Regenerate response"
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.1] transition-colors whitespace-nowrap shrink-0 disabled:opacity-40"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Regenerate</span>
              </button>
            )}
          </div>
        </div>

        {/* 3 Clickable Follow-Up Suggestion Chips below latest AI reply */}
        {isLatestAssistant &&
          !activelyStreaming &&
          !message.error &&
          onSelectFollowUp &&
          followUpSuggestions.length > 0 && (
            <div
              aria-label="Suggested follow-ups"
              className="pt-2 flex flex-wrap gap-2"
            >
              {followUpSuggestions.slice(0, 3).map((chip) => (
                <button
                  key={chip}
                  type="button"
                  disabled={disableActions}
                  onClick={() => onSelectFollowUp(chip)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full liquid-glass-pill text-xs text-zinc-200 hover:text-white text-left disabled:opacity-40"
                >
                  <span>{chip}</span>
                  <ArrowRight className="w-3 h-3 text-zinc-400 shrink-0" />
                </button>
              ))}
            </div>
          )}

        {/* Distraction-Free Full-Screen Reading Mode Overlay */}
        {isReadingMode &&
          typeof document !== 'undefined' &&
          createPortal(
            <div
              role="dialog"
              aria-modal="true"
              aria-label="Distraction-Free Reading Mode"
              className="fixed inset-0 z-[100] bg-zinc-950/98 backdrop-blur-3xl flex flex-col p-3 sm:p-10 overflow-hidden"
            >
              <div className="flex flex-wrap items-center justify-between gap-2.5 pb-3.5 sm:pb-4 border-b border-white/15 shrink-0 max-w-4xl mx-auto w-full">
                <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1">
                  <AppLogo size="sm" rounded="full" />
                  <div className="min-w-0">
                    <h2 className="text-xs sm:text-sm font-semibold text-white truncate">
                      {message.modelLabel || 'Splendid AI'} • Reading Mode
                    </h2>
                    <p className="text-[11px] text-zinc-400 font-mono truncate">
                      {fullText.trim() ? fullText.trim().split(/\s+/).length : 0} words • {fullText.length} chars
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <div className="flex items-center gap-0.5 bg-white/[0.06] p-0.5 sm:p-1 rounded-full border border-white/10">
                    <button
                      type="button"
                      onClick={() => setReadingFontSize('normal')}
                      className={`px-2 sm:px-2.5 py-1 text-[11px] sm:text-xs rounded-full transition-colors ${
                        readingFontSize === 'normal' ? 'bg-white/20 text-white font-medium' : 'text-zinc-400 hover:text-white'
                      }`}
                    >
                      S
                    </button>
                    <button
                      type="button"
                      onClick={() => setReadingFontSize('large')}
                      className={`px-2 sm:px-2.5 py-1 text-[11px] sm:text-xs rounded-full transition-colors ${
                        readingFontSize === 'large' ? 'bg-white/20 text-white font-medium' : 'text-zinc-400 hover:text-white'
                      }`}
                    >
                      L
                    </button>
                    <button
                      type="button"
                      onClick={() => setReadingFontSize('xlarge')}
                      className={`px-2 sm:px-2.5 py-1 text-[11px] sm:text-xs rounded-full transition-colors ${
                        readingFontSize === 'xlarge' ? 'bg-white/20 text-white font-medium' : 'text-zinc-400 hover:text-white'
                      }`}
                    >
                      XL
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={handleCopyMessage}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white liquid-drop-btn rounded-full"
                  >
                    {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copied ? 'Copied' : 'Copy'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsReadingMode(false)}
                    aria-label="Exit reading mode"
                    className="inline-flex items-center gap-1.5 px-3 sm:px-3.5 py-1.5 text-xs font-medium text-zinc-200 hover:text-white liquid-glass-pill rounded-full"
                  >
                    <Minimize2 className="w-3.5 h-3.5 sm:w-4 sm:h-4" style={{ color: 'var(--glass-accent)' }} />
                    <span className="sm:hidden">Exit</span>
                    <span className="hidden sm:inline">Exit (Esc)</span>
                  </button>
                </div>
              </div>

              <div className="flex-1 min-h-0 overflow-y-auto my-4 sm:my-6 px-1 sm:px-6 max-w-3xl mx-auto w-full">
                <div
                  className={`prose prose-invert max-w-none ${
                    readingFontSize === 'xlarge'
                      ? 'text-xl leading-[1.85]'
                      : readingFontSize === 'large'
                      ? 'text-lg leading-[1.8]'
                      : 'text-base leading-[1.75]'
                  } text-zinc-100 break-words`}
                >
                  <MarkdownRenderer content={fullText} />
                </div>

                {detectedArtifact && onOpenArtifact && (
                  <div className="mt-8 pt-6 border-t border-white/10">
                    <button
                      type="button"
                      onClick={() => {
                        setIsReadingMode(false);
                        onOpenArtifact(detectedArtifact);
                      }}
                      className="w-full rounded-2xl liquid-glass-pill px-4 sm:px-5 py-4 flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 sm:gap-4 text-left hover:bg-white/[0.08] transition-colors"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border border-white/20"
                          style={{ backgroundColor: 'var(--glass-accent-tint)' }}
                        >
                          <Code2 className="w-5 h-5" style={{ color: 'var(--glass-accent)' }} />
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-white truncate">
                            {detectedArtifact.title}
                          </p>
                          <p className="text-xs text-zinc-400">
                            {detectedArtifact.kind === 'html' ? 'Interactive HTML Artifact' : 'React UI Artifact'} • Click to Open Live Preview
                          </p>
                        </div>
                      </div>
                      <span className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full liquid-drop-btn text-xs font-medium text-white shrink-0">
                        <Eye className="w-4 h-4" />
                        <span>Open Preview</span>
                      </span>
                    </button>
                  </div>
                )}
              </div>

              <div className="text-center text-[11px] sm:text-xs text-zinc-500 font-mono shrink-0 pt-2 border-t border-white/10">
                Distraction-Free Reading Mode • Press Esc to exit
              </div>
            </div>,
            document.body
          )}
      </div>
    </motion.div>
  );
});
