import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import hljs from 'highlight.js';
import { Check, Copy, Download, Maximize2, Minimize2, WrapText } from 'lucide-react';
import { isPromptOrPlainTextBlock } from '../utils/codeBlockClassifier';

interface CodeBlockProps {
  className?: string;
  children?: React.ReactNode;
}

const CodeBlock = React.memo(function CodeBlock({ className, children }: CodeBlockProps) {
  const [copied, setCopied] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const rawCode = String(children ?? '').replace(/\n$/, '');
  const match = /language-([\w-]+)/.exec(className || '');
  const language = match?.[1] || '';

  const isPromptOrText = useMemo(
    () => isPromptOrPlainTextBlock(rawCode, language),
    [rawCode, language]
  );
  const [wrapLines, setWrapLines] = useState(isPromptOrText);

  useEffect(() => {
    setWrapLines(isPromptOrText);
  }, [isPromptOrText]);

  useEffect(() => {
    if (!isFullscreen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsFullscreen(false);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isFullscreen]);

  const highlightedHtml = useMemo(() => {
    if (isPromptOrText) return '';
    try {
      if (language && hljs.getLanguage(language)) {
        return hljs.highlight(rawCode, { language }).value;
      }
      return hljs.highlightAuto(rawCode).value;
    } catch {
      return '';
    }
  }, [rawCode, language, isPromptOrText]);

  const lineCount = useMemo(() => (rawCode ? rawCode.split('\n').length : 0), [rawCode]);
  const wordCount = useMemo(() => {
    const trimmed = rawCode.trim();
    return trimmed ? trimmed.split(/\s+/).length : 0;
  }, [rawCode]);

  const displayLabel = isPromptOrText
    ? language
      ? language.toLowerCase()
      : 'prompt'
    : language || 'code';

  const statsLabel = isPromptOrText
    ? lineCount > 1
      ? `${lineCount} lines • ${wordCount} words`
      : `${wordCount} ${wordCount === 1 ? 'word' : 'words'}`
    : `${lineCount} ${lineCount === 1 ? 'line' : 'lines'}`;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(rawCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleDownload = () => {
    const extMap: Record<string, string> = {
      tsx: 'tsx',
      ts: 'ts',
      jsx: 'jsx',
      js: 'js',
      python: 'py',
      py: 'py',
      bash: 'sh',
      sh: 'sh',
      css: 'css',
      html: 'html',
      json: 'json',
      sql: 'sql',
    };
    const ext = extMap[language.toLowerCase()] || 'txt';
    const filename = `code-snippet-${Date.now()}.${ext}`;
    const blob = new Blob([rawCode], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const fullscreenOverlay =
    isFullscreen && typeof document !== 'undefined'
      ? createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`${displayLabel} reading mode`}
            className="fixed inset-0 z-[100] bg-zinc-950/98 backdrop-blur-2xl flex flex-col p-3 sm:p-8 overflow-hidden"
          >
            <div className="flex flex-wrap items-center justify-between gap-2.5 pb-3.5 sm:pb-4 border-b border-white/15 shrink-0 max-w-5xl mx-auto w-full">
              <div className="flex flex-wrap items-center gap-2 min-w-0 flex-1">
                <span
                  className="text-xs sm:text-sm font-mono font-semibold px-3 py-1 rounded-full liquid-glass-pill truncate max-w-full"
                  style={{ color: 'var(--glass-accent-soft)' }}
                >
                  {displayLabel} • Reading Mode
                </span>
                <span className="text-[11px] sm:text-xs font-mono text-zinc-400 whitespace-nowrap">
                  {statsLabel} • {rawCode.length} chars
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {!isPromptOrText && (
                  <button
                    type="button"
                    onClick={() => setWrapLines((prev) => !prev)}
                    aria-pressed={wrapLines}
                    className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 text-xs font-medium rounded-full transition-colors ${
                      wrapLines
                        ? 'text-white liquid-glass-pill-active'
                        : 'text-zinc-300 hover:text-white liquid-glass-pill'
                    }`}
                  >
                    <WrapText className="w-3.5 h-3.5" />
                    <span>Wrap</span>
                  </button>
                )}
                {!isPromptOrText && (
                  <button
                    type="button"
                    onClick={handleDownload}
                    className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 text-xs font-medium text-zinc-200 hover:text-white liquid-glass-pill rounded-full"
                  >
                    <Download className="w-3.5 h-3.5" style={{ color: 'var(--glass-accent)' }} />
                    <span>Download</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleCopy}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white liquid-drop-btn rounded-full"
                >
                  {copied ? (
                    <Check className="w-3.5 h-3.5 text-emerald-300" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  <span>{copied ? 'Copied' : 'Copy'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setIsFullscreen(false)}
                  aria-label="Exit full screen"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-zinc-200 hover:text-white liquid-glass-pill rounded-full"
                >
                  <Minimize2 className="w-3.5 h-3.5" style={{ color: 'var(--glass-accent)' }} />
                  <span className="sm:hidden">Exit</span>
                  <span className="hidden sm:inline">Exit (Esc)</span>
                </button>
              </div>
            </div>

            <div className="flex-1 min-h-0 overflow-auto my-3 sm:my-5 rounded-2xl liquid-glass p-4 sm:p-7 bg-black/65 max-w-5xl mx-auto w-full">
              <pre
                className={`text-sm sm:text-base leading-[1.75] text-slate-100 ${
                  isPromptOrText
                    ? 'font-sans whitespace-pre-wrap break-words'
                    : wrapLines
                    ? 'font-mono whitespace-pre-wrap break-words'
                    : 'font-mono whitespace-pre'
                }`}
              >
                {highlightedHtml ? (
                  <code
                    className={`hljs ${className || ''}`}
                    dangerouslySetInnerHTML={{ __html: highlightedHtml }}
                  />
                ) : (
                  <code className={isPromptOrText ? 'font-sans' : className}>{rawCode}</code>
                )}
              </pre>
            </div>

            <div className="text-center text-[11px] sm:text-xs text-zinc-500 font-mono shrink-0">
              Press Esc or click Exit to return to chat.
            </div>
          </div>,
          document.body
        )
      : null;

  return (
    <>
      <div className="my-3.5 w-full max-w-full rounded-2xl liquid-glass overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 px-3 sm:px-3.5 py-2.5 border-b border-white/[0.12] bg-white/[0.04]">
          <div className="flex items-center gap-2 min-w-0">
            <span
              className="text-xs font-mono font-medium truncate"
              style={{ color: 'var(--glass-accent-soft)' }}
            >
              {displayLabel}
            </span>
            <span className="text-[11px] text-zinc-400 font-mono whitespace-nowrap">
              ({statsLabel})
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setIsFullscreen(true)}
              aria-label={`Expand ${displayLabel} to full screen reading mode`}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-200 hover:text-white liquid-glass-pill rounded-full whitespace-nowrap shrink-0"
            >
              <Maximize2 className="w-3.5 h-3.5" style={{ color: 'var(--glass-accent)' }} />
              <span>Full Screen</span>
            </button>
            <button
              type="button"
              onClick={handleCopy}
              aria-label={copied ? `Copied ${displayLabel}` : `Copy ${displayLabel}`}
              className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-full whitespace-nowrap shrink-0 ${
                isPromptOrText
                  ? 'text-white liquid-drop-btn'
                  : 'text-slate-200 hover:text-white liquid-glass-pill'
              }`}
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? 'Copied' : 'Copy'}</span>
            </button>
            {!isPromptOrText && (
              <button
                type="button"
                onClick={handleDownload}
                aria-label="Download code snippet"
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-200 hover:text-white liquid-glass-pill rounded-full whitespace-nowrap shrink-0"
              >
                <Download className="w-3.5 h-3.5" style={{ color: 'var(--glass-accent)' }} />
                <span>Download</span>
              </button>
            )}
          </div>
        </div>
        <pre
          className={`p-3.5 sm:p-4 text-[13.5px] leading-[1.6] text-slate-100 bg-black/25 ${
            isPromptOrText
              ? 'font-sans whitespace-pre-wrap break-words overflow-x-hidden'
              : 'font-mono overflow-x-auto whitespace-pre'
          }`}
        >
          {highlightedHtml ? (
            <code
              className={`hljs ${className || ''}`}
              dangerouslySetInnerHTML={{ __html: highlightedHtml }}
            />
          ) : (
            <code className={isPromptOrText ? 'font-sans' : className}>{rawCode}</code>
          )}
        </pre>
      </div>

      {fullscreenOverlay}
    </>
  );
});

function isSafeUrl(href?: string): boolean {
  if (!href) return false;
  try {
    const parsed = new URL(href, window.location.origin);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:' || parsed.protocol === 'mailto:';
  } catch {
    return false;
  }
}

export const MarkdownRenderer = React.memo(function MarkdownRenderer({
  content,
}: {
  content: string;
}) {
  return (
    <div className="prose prose-invert max-w-none w-full min-w-0 text-[15px] leading-[1.65] text-slate-200 break-words">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          h1: ({ children }) => (
            <h1 className="text-xl font-semibold font-display text-white mt-5 mb-2.5 first:mt-0">
              {children}
            </h1>
          ),
          h2: ({ children }) => (
            <h2 className="text-lg font-semibold font-display text-white mt-4 mb-2 first:mt-0">
              {children}
            </h2>
          ),
          h3: ({ children }) => (
            <h3 className="text-base font-semibold font-display text-slate-100 mt-3.5 mb-1.5 first:mt-0">
              {children}
            </h3>
          ),
          p: ({ children }) => <p className="mb-3 last:mb-0 text-slate-200">{children}</p>,
          ul: ({ children }) => <ul className="list-disc pl-5 mb-3 space-y-1.5">{children}</ul>,
          ol: ({ children }) => <ol className="list-decimal pl-5 mb-3 space-y-1.5">{children}</ol>,
          li: ({ children }) => <li className="text-slate-200">{children}</li>,
          blockquote: ({ children }) => (
            <blockquote className="my-3 px-4 py-2.5 rounded-2xl liquid-glass text-slate-200 italic">
              {children}
            </blockquote>
          ),
          table: ({ children }) => (
            <div className="my-3 overflow-x-auto rounded-2xl liquid-glass">
              <table className="w-full text-left text-sm border-collapse">{children}</table>
            </div>
          ),
          thead: ({ children }) => <thead className="bg-white/[0.04] text-slate-100">{children}</thead>,
          th: ({ children }) => (
            <th className="px-3 py-2 font-medium border-b border-white/[0.1]">{children}</th>
          ),
          td: ({ children }) => (
            <td className="px-3 py-2 border-b border-white/[0.06] text-slate-300">{children}</td>
          ),
          a: ({ href, children }) =>
            isSafeUrl(href) ? (
              <a
                href={href}
                target="_blank"
                rel="noopener noreferrer"
                style={{ color: 'var(--glass-accent-soft)' }}
                className="hover:underline underline-offset-2"
              >
                {children}
              </a>
            ) : (
              <span>{children}</span>
            ),
          code: ({ className, children, ...props }) => {
            const isBlock = Boolean(className) || String(children ?? '').includes('\n');
            if (isBlock) {
              return <CodeBlock className={className}>{children}</CodeBlock>;
            }
            return (
              <code
                className="px-1.5 py-0.5 rounded-md bg-white/[0.08] border border-white/[0.1] text-zinc-100 font-mono text-[13px]"
                {...props}
              >
                {children}
              </code>
            );
          },
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
});
