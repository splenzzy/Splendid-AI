import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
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
  Pencil,
  RotateCcw,
  Sparkles,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { motion } from 'motion/react';
import { buildFollowUpSuggestions } from '../../api/_lib/routing.js';
import type { ChatMessage } from '../types';
import { extractArtifactFromMarkdown, type CodeArtifact } from '../utils/artifacts';
import { getNextStreamIndex } from '../utils/streamText';
import { MarkdownRenderer } from './MarkdownRenderer';

const MESSAGE_TRANSITION = {
  duration: 0.24,
  ease: [0.16, 1, 0.3, 1] as const,
};

interface MessageBubbleProps {
  message: ChatMessage;
  isLatestAssistant?: boolean;
  isSpeaking: boolean;
  isStreaming?: boolean;
  onStreamComplete?: (messageId: string) => void;
  onToggleSpeak: (messageId: string, text: string) => void;
  onRegenerate?: (messageId: string) => void;
  onEditMessage?: (messageId: string, newContent: string) => void;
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

export function MessageBubble({
  message,
  isLatestAssistant = false,
  isSpeaking,
  isStreaming = false,
  onStreamComplete,
  onToggleSpeak,
  onRegenerate,
  onEditMessage,
  onOpenArtifact,
  onSelectFollowUp,
  disableActions = false,
}: MessageBubbleProps) {
  const [copied, setCopied] = useState(false);
  const [councilOpen, setCouncilOpen] = useState(false);
  const [imgStatus, setImgStatus] = useState<'loading' | 'loaded' | 'error'>('loading');
  const [downloading, setDownloading] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [editDraft, setEditDraft] = useState(message.content || '');

  const fullText = message.content || '';
  const [streamCursor, setStreamCursor] = useState<number>(() =>
    isStreaming ? 0 : fullText.length
  );

  // Silky smooth 60fps writing animation using requestAnimationFrame with cubic ease-out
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
      onStreamComplete?.(message.id);
      return;
    }

    setStreamCursor(0);
    let animationFrameId: number;
    const startTime = performance.now();
    const targetDuration = Math.min(Math.max(fullText.length * 6, 350), 1600);

    const updateStream = (now: number) => {
      const elapsed = now - startTime;
      const progress = Math.min(1, elapsed / targetDuration);
      // Cubic ease-out for a smooth, fast start that gracefully settles
      const eased = 1 - Math.pow(1 - progress, 3);
      const targetIndex = Math.floor(eased * fullText.length);

      setStreamCursor(targetIndex);

      if (progress < 1) {
        animationFrameId = requestAnimationFrame(updateStream);
      } else {
        setStreamCursor(fullText.length);
        onStreamComplete?.(message.id);
      }
    };

    animationFrameId = requestAnimationFrame(updateStream);

    return () => {
      cancelAnimationFrame(animationFrameId);
    };
  }, [isStreaming, fullText, message.id, onStreamComplete]);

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
    if (!trimmed || !onEditMessage) return;
    setIsEditing(false);
    onEditMessage(message.id, trimmed);
  };

  if (message.role === 'user') {
    return (
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={MESSAGE_TRANSITION}
        className="group flex flex-col items-end gap-1.5"
      >
        <div
          className={`${
            isEditing ? 'w-full max-w-2xl' : 'max-w-2xl'
          } rounded-2xl bg-white/[0.07] backdrop-blur-md border border-white/10 px-4 py-2.5 space-y-2.5 shadow-sm`}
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
                    className="h-24 w-24 object-cover rounded-xl border border-white/10"
                  />
                ) : (
                  <div
                    key={att.id}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-black/30 border border-white/10 text-xs text-zinc-300"
                  >
                    <FileText className="w-3.5 h-3.5 text-blue-400 shrink-0" />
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
                className="w-full rounded-xl bg-black/40 border border-white/15 px-3 py-2 text-[15px] leading-relaxed text-zinc-100 focus:outline-none focus:border-blue-500/60 resize-y"
              />
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setIsEditing(false);
                    setEditDraft(message.content || '');
                  }}
                  className="px-3 py-1.5 rounded-lg text-xs font-medium text-zinc-300 hover:text-white hover:bg-white/[0.08] transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={!editDraft.trim() || disableActions}
                  onClick={handleSaveEdit}
                  className="px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-40 text-xs font-medium text-white transition-colors"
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

        {!isEditing && onEditMessage && (
          <div className="opacity-80 sm:opacity-0 sm:group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
            <button
              type="button"
              disabled={disableActions}
              onClick={() => {
                setEditDraft(message.content || '');
                setIsEditing(true);
              }}
              aria-label="Edit prompt"
              className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.06] transition-colors disabled:opacity-40 whitespace-nowrap"
            >
              <Pencil className="w-3 h-3" />
              <span>Edit</span>
            </button>
          </div>
        )}
      </motion.div>
    );
  }

  const isCompare = Boolean(message.compareResults && message.compareResults.length > 0);
  const speakableText = isCompare
    ? (message.compareResults || []).map((r) => `${r.modelLabel}: ${r.text}`).join('. ')
    : message.content;

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={MESSAGE_TRANSITION}
      className="group w-full flex items-start gap-3.5"
    >
      {/* Glowing AI Avatar Icon on Left */}
      <div className="relative mt-0.5 shrink-0 hidden sm:block">
        <span
          aria-hidden="true"
          className="absolute inset-0 rounded-full bg-gradient-to-tr from-blue-500/40 via-indigo-400/40 to-cyan-400/40 blur-sm"
        />
        <div className="relative w-7 h-7 rounded-full bg-gradient-to-tr from-blue-600/90 via-indigo-500/90 to-cyan-400/90 flex items-center justify-center border border-white/20 shadow-[0_0_14px_rgba(59,130,246,0.3)]">
          <Sparkles className="w-3.5 h-3.5 text-white" />
        </div>
      </div>

      {/* Borderless Canvas Content */}
      <div className="flex-1 min-w-0 space-y-3">
        {/* Source Citation Pills above AI Response */}
        {message.citations && message.citations.length > 0 && (
          <div className="space-y-1.5">
            <div className="flex items-center gap-1.5 text-xs text-zinc-400">
              <Globe className="w-3.5 h-3.5 text-blue-400" />
              <span>Sources</span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {message.citations.map((cit, idx) => (
                <a
                  key={`${cit.url}-${idx}`}
                  href={cit.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/[0.04] hover:bg-white/[0.08] border border-white/10 text-xs text-zinc-300 hover:text-white transition-colors max-w-[260px]"
                >
                  <span className="font-mono text-[11px] text-blue-400 tabular-nums shrink-0">
                    {idx + 1}
                  </span>
                  <span className="truncate">{cit.title || getHostname(cit.url)}</span>
                  <ExternalLink className="w-3 h-3 text-zinc-500 shrink-0" />
                </a>
              ))}
            </div>
          </div>
        )}

        {/* Error State */}
        {message.error ? (
          <div className="rounded-2xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-200">
            {message.error}
          </div>
        ) : message.imageUrl ? (
          /* Generated Image Inline Preview + 1-Click Download */
          <div className="max-w-lg rounded-2xl border border-white/10 bg-zinc-900/70 backdrop-blur-md overflow-hidden shadow-xl">
            <div className="relative bg-black/50 min-h-[240px] flex items-center justify-center">
              {imgStatus === 'loading' && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-xs text-zinc-400 bg-black/40">
                  <ImageIcon className="w-6 h-6 text-blue-400 animate-pulse" />
                  <span>Generating image via Pollinations.ai...</span>
                </div>
              )}
              {imgStatus === 'error' ? (
                <div className="p-8 text-center space-y-2">
                  <ImageIcon className="w-8 h-8 text-zinc-500 mx-auto" />
                  <p className="text-sm text-zinc-400">
                    Image preview could not be loaded. Use the download button or try regenerating.
                  </p>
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
            <div className="flex items-center justify-between gap-3 px-4 py-3 border-t border-white/10">
              <p className="text-xs text-zinc-300 truncate">{message.imagePrompt}</p>
              <button
                type="button"
                onClick={handleDownloadImage}
                disabled={downloading}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-full bg-white text-zinc-950 hover:bg-zinc-200 transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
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
            {message.compareResults!.map((col) => (
              <div
                key={col.modelId}
                className="min-w-0 flex flex-col rounded-2xl border border-white/10 bg-white/[0.03] backdrop-blur-md overflow-hidden"
              >
                <div className="flex items-center justify-between gap-2 px-4 py-2.5 border-b border-white/10 bg-white/[0.03]">
                  <span className="text-xs font-semibold text-white truncate">
                    {col.modelLabel}
                  </span>
                  <div className="flex items-center gap-2 shrink-0">
                    {col.latencyMs > 0 && (
                      <span className="text-[11px] font-mono text-zinc-400 tabular-nums">
                        {col.latencyMs}ms
                      </span>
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
            ))}
          </div>
        ) : (
          /* Borderless Standard / Council Synthesized Response */
          <div className="py-0.5 text-zinc-100 leading-[1.65]">
            <MarkdownRenderer content={visibleContent} />
            {activelyStreaming && (
              <span
                aria-hidden="true"
                className="inline-block w-1.5 h-4 align-middle bg-blue-400 rounded-[1px] ml-1 animate-pulse"
              />
            )}

            {/* Council Expandable Accordion */}
            {message.councilDrafts && message.councilDrafts.length > 0 && !activelyStreaming && (
              <div className="mt-4 pt-3 border-t border-white/10">
                <button
                  type="button"
                  aria-expanded={councilOpen}
                  onClick={() => setCouncilOpen((prev) => !prev)}
                  className="inline-flex items-center gap-2 text-xs font-medium text-blue-400 hover:text-blue-300 transition-colors"
                >
                  {councilOpen ? (
                    <ChevronUp className="w-4 h-4" />
                  ) : (
                    <ChevronDown className="w-4 h-4" />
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
                        className="rounded-xl border border-white/10 bg-white/[0.03] p-3.5 space-y-2"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-zinc-200 truncate">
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
                  className="w-full sm:w-auto min-w-0 sm:min-w-[280px] text-left rounded-2xl border border-white/10 hover:border-blue-500/40 bg-white/[0.04] hover:bg-white/[0.08] px-4 py-3 transition-all flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 sm:gap-4 shadow-sm"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-8 h-8 rounded-lg bg-blue-500/15 border border-blue-500/30 flex items-center justify-center shrink-0">
                      <Code2 className="w-4 h-4 text-blue-400" />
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
                  <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 text-xs font-medium text-white whitespace-nowrap shrink-0">
                    <Eye className="w-3.5 h-3.5" />
                    <span>Open Live Preview</span>
                  </span>
                </button>
              </div>
            )}
          </div>
        )}

        {/* Sleek Model Pill Tag + Compact Actions Underneath */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/[0.05] border border-white/10 text-[11px] text-zinc-400">
              <span className="text-zinc-300 font-medium">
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
                  <span className="text-blue-400">
                    {message.searchProvider === 'tavily'
                      ? 'Tavily Search'
                      : message.searchProvider === 'gemini_grounding'
                      ? 'Google Search'
                      : 'Browser Search'}
                  </span>
                </>
              )}
            </span>
          </div>

          <div className="flex items-center gap-1 opacity-85 sm:opacity-65 sm:group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
            <button
              type="button"
              onClick={handleCopyMessage}
              aria-label={copied ? 'Copied response' : 'Copy response'}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.06] transition-colors whitespace-nowrap shrink-0"
            >
              {copied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
              <span>{copied ? 'Copied' : 'Copy'}</span>
            </button>

            {speakableText && (
              <button
                type="button"
                onClick={() => onToggleSpeak(message.id, speakableText)}
                aria-label={isSpeaking ? 'Stop read aloud' : 'Read response aloud'}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.06] transition-colors whitespace-nowrap shrink-0"
              >
                {isSpeaking ? (
                  <>
                    <VolumeX className="w-3 h-3 text-blue-400" />
                    <span className="text-blue-400">Stop</span>
                  </>
                ) : (
                  <>
                    <Volume2 className="w-3 h-3" />
                    <span>Read Aloud</span>
                  </>
                )}
              </button>
            )}

            {onRegenerate && (
              <button
                type="button"
                disabled={disableActions}
                onClick={() => onRegenerate(message.id)}
                aria-label="Regenerate response"
                className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.06] transition-colors whitespace-nowrap shrink-0 disabled:opacity-40"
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
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/10 hover:border-blue-400/40 text-xs text-zinc-300 hover:text-white transition-all text-left disabled:opacity-40"
                >
                  <span>{chip}</span>
                  <ArrowRight className="w-3 h-3 text-zinc-500 shrink-0" />
                </button>
              ))}
            </div>
          )}
      </div>
    </motion.div>
  );
}
