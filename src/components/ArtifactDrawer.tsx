import React, { useEffect, useMemo, useState } from 'react';
import hljs from 'highlight.js';
import {
  Check,
  Code2,
  Copy,
  Download,
  Eye,
  FileCode2,
  Monitor,
  RotateCw,
  Smartphone,
  X,
} from 'lucide-react';
import {
  buildArtifactPreviewDocument,
  downloadArtifactHtml,
  getArtifactDownloadFilename,
  type CodeArtifact,
} from '../utils/artifacts';

type ArtifactTab = 'preview' | 'source' | 'download';
type PreviewViewport = 'desktop' | 'mobile';

interface ArtifactDrawerProps {
  artifact: CodeArtifact | null;
  onClose: () => void;
}

export function ArtifactDrawer({ artifact, onClose }: ArtifactDrawerProps) {
  const [activeTab, setActiveTab] = useState<ArtifactTab>('preview');
  const [viewport, setViewport] = useState<PreviewViewport>('desktop');
  const [reloadNonce, setReloadNonce] = useState(0);
  const [copiedSource, setCopiedSource] = useState(false);
  const [copiedHtml, setCopiedHtml] = useState(false);

  useEffect(() => {
    if (!artifact) return;
    setActiveTab('preview');
    setViewport('desktop');
    setReloadNonce(0);
    setCopiedSource(false);
    setCopiedHtml(false);
  }, [artifact?.id]);

  useEffect(() => {
    if (!artifact) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [artifact, onClose]);

  const previewHtml = useMemo(
    () => (artifact ? buildArtifactPreviewDocument(artifact) : ''),
    [artifact]
  );

  const highlightedSource = useMemo(() => {
    if (!artifact) return '';
    try {
      const lang = artifact.language === 'react' ? 'tsx' : artifact.language;
      if (lang && hljs.getLanguage(lang)) {
        return hljs.highlight(artifact.code, { language: lang }).value;
      }
      return hljs.highlightAuto(artifact.code).value;
    } catch {
      return '';
    }
  }, [artifact]);

  if (!artifact) return null;

  const downloadFilename = getArtifactDownloadFilename(artifact);

  const handleCopySource = async () => {
    try {
      await navigator.clipboard.writeText(artifact.code);
      setCopiedSource(true);
      setTimeout(() => setCopiedSource(false), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleCopyStandaloneHtml = async () => {
    try {
      await navigator.clipboard.writeText(previewHtml);
      setCopiedHtml(true);
      setTimeout(() => setCopiedHtml(false), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div
        className="fixed inset-0 bg-black/65 backdrop-blur-sm"
        onClick={onClose}
        aria-hidden="true"
      />

      <aside
        role="dialog"
        aria-modal="true"
        aria-label={`Artifact Studio: ${artifact.title}`}
        className="relative z-10 w-full sm:w-[680px] lg:w-[820px] max-w-full h-full liquid-glass-surface border-y-0 border-r-0 flex flex-col overflow-hidden"
      >
        {/* Header */}
        <div className="shrink-0 px-5 py-3.5 border-b border-white/[0.12] bg-white/[0.03] flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div
              className="w-8 h-8 rounded-xl border border-white/20 flex items-center justify-center shrink-0"
              style={{ backgroundColor: 'var(--glass-accent-tint)' }}
            >
              <FileCode2 className="w-4 h-4" style={{ color: 'var(--glass-accent)' }} />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-semibold text-white truncate font-display">
                {artifact.title}
              </h2>
              <p className="text-xs text-zinc-400">
                {artifact.kind === 'html' ? 'HTML Document' : 'React UI Component'}
                <span aria-hidden="true"> · </span>
                <span className="font-mono">{artifact.language}</span>
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close Artifact Studio"
            className="p-2 rounded-full liquid-glass-pill text-zinc-300 hover:text-white min-h-[36px] min-w-[36px] flex items-center justify-center shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* 3-Tab Studio Bar + Viewport Controls */}
        <div className="shrink-0 px-5 py-2.5 border-b border-white/[0.1] bg-white/[0.02] flex flex-wrap items-center justify-between gap-3">
          <div
            role="tablist"
            aria-label="Artifact Studio views"
            className="inline-flex items-center gap-1 p-1 rounded-full bg-white/[0.04] border border-white/[0.12]"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'preview'}
              onClick={() => setActiveTab('preview')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium transition-all duration-300 whitespace-nowrap shrink-0 ${
                activeTab === 'preview'
                  ? 'liquid-drop-btn text-white'
                  : 'text-zinc-400 hover:text-white hover:bg-white/[0.08]'
              }`}
            >
              <Eye className="w-3.5 h-3.5" />
              <span>Live Preview</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'source'}
              onClick={() => setActiveTab('source')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium transition-all duration-300 whitespace-nowrap shrink-0 ${
                activeTab === 'source'
                  ? 'liquid-drop-btn text-white'
                  : 'text-zinc-400 hover:text-white hover:bg-white/[0.08]'
              }`}
            >
              <Code2 className="w-3.5 h-3.5" />
              <span>Source Code</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'download'}
              onClick={() => setActiveTab('download')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium transition-all duration-300 whitespace-nowrap shrink-0 ${
                activeTab === 'download'
                  ? 'liquid-drop-btn text-white'
                  : 'text-zinc-400 hover:text-white hover:bg-white/[0.08]'
              }`}
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download HTML</span>
            </button>
          </div>

          {activeTab === 'preview' && (
            <div className="flex items-center gap-1.5">
              <div
                role="group"
                aria-label="Preview viewport width"
                className="inline-flex items-center gap-1 p-1 rounded-full bg-white/[0.04] border border-white/[0.12]"
              >
                <button
                  type="button"
                  aria-pressed={viewport === 'desktop'}
                  onClick={() => setViewport('desktop')}
                  aria-label="Desktop preview width"
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium transition-all duration-300 whitespace-nowrap shrink-0 ${
                    viewport === 'desktop'
                      ? 'liquid-glass-pill-active text-white'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  <Monitor className="w-3.5 h-3.5" />
                  <span>Desktop</span>
                </button>
                <button
                  type="button"
                  aria-pressed={viewport === 'mobile'}
                  onClick={() => setViewport('mobile')}
                  aria-label="Mobile preview width"
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium transition-all duration-300 whitespace-nowrap shrink-0 ${
                    viewport === 'mobile'
                      ? 'liquid-glass-pill-active text-white'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  <Smartphone className="w-3.5 h-3.5" />
                  <span>Mobile</span>
                </button>
              </div>

              <button
                type="button"
                onClick={() => setReloadNonce((n) => n + 1)}
                aria-label="Reload preview"
                title="Reload preview"
                className="p-1.5 rounded-full liquid-glass-pill text-zinc-200 hover:text-white min-h-[34px] min-w-[34px] flex items-center justify-center shrink-0"
              >
                <RotateCw className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>

        {/* Body */}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain bg-transparent">
          {activeTab === 'preview' && (
            <div className="h-full min-h-[420px] p-3 sm:p-4 flex justify-center items-stretch bg-black/30">
              <div
                data-viewport={viewport}
                className={`h-full transition-all duration-200 overflow-hidden bg-white ${
                  viewport === 'mobile'
                    ? 'w-[390px] max-w-full rounded-2xl border border-white/15 shadow-2xl'
                    : 'w-full rounded-xl border border-white/10 shadow-xl'
                }`}
              >
                <iframe
                  key={`${artifact.id}-${reloadNonce}`}
                  title={`Live Preview: ${artifact.title}`}
                  srcDoc={previewHtml}
                  sandbox="allow-scripts allow-forms allow-modals"
                  referrerPolicy="no-referrer"
                  className="w-full h-full border-0 bg-white"
                />
              </div>
            </div>
          )}

          {activeTab === 'source' && (
            <div className="p-4 sm:p-5 space-y-3">
              <div className="flex items-center justify-between gap-3">
                <p className="text-xs font-mono text-zinc-400">
                  {artifact.language} · {artifact.code.split('\n').length} lines
                </p>
                <button
                  type="button"
                  onClick={handleCopySource}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full liquid-glass-pill text-xs font-medium text-zinc-200 hover:text-white whitespace-nowrap shrink-0"
                >
                  {copiedSource ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>Copy Code</span>
                    </>
                  )}
                </button>
              </div>

              <pre className="p-4 rounded-2xl liquid-glass overflow-x-auto text-[13px] leading-[1.55] font-mono">
                {highlightedSource ? (
                  <code
                    className={`hljs language-${artifact.language}`}
                    dangerouslySetInnerHTML={{ __html: highlightedSource }}
                  />
                ) : (
                  <code className="text-zinc-200">{artifact.code}</code>
                )}
              </pre>
            </div>
          )}

          {activeTab === 'download' && (
            <div className="p-6 max-w-lg mx-auto space-y-6">
              <div className="space-y-2">
                <h3 className="text-base font-semibold text-white font-display">
                  Export Standalone HTML
                </h3>
                <p className="text-sm text-zinc-400 leading-relaxed">
                  Download this artifact as a self-contained HTML file that runs directly in any browser without extra build tooling.
                </p>
              </div>

              <div className="rounded-2xl liquid-glass p-4 space-y-2 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-zinc-400">Filename</span>
                  <span className="font-mono text-zinc-200 truncate">{downloadFilename}</span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-zinc-400">Artifact Format</span>
                  <span className="text-zinc-200">
                    {artifact.kind === 'html' ? 'HTML5 Document' : 'React 18 + Tailwind Sandbox'}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-zinc-400">Bundle Size</span>
                  <span className="font-mono tabular-nums text-zinc-200">
                    {(new Blob([previewHtml]).size / 1024).toFixed(1)} KB
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => downloadArtifactHtml(artifact)}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-full liquid-drop-btn text-xs font-semibold text-white whitespace-nowrap shrink-0"
                >
                  <Download className="w-4 h-4" />
                  <span>Download HTML</span>
                </button>

                <button
                  type="button"
                  onClick={handleCopyStandaloneHtml}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-full liquid-glass-pill text-xs font-medium text-zinc-200 hover:text-white whitespace-nowrap shrink-0"
                >
                  {copiedHtml ? (
                    <>
                      <Check className="w-4 h-4 text-emerald-400" />
                      <span>Copied HTML</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-4 h-4" />
                      <span>Copy Standalone HTML</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          )}
        </div>
      </aside>
    </div>
  );
}
