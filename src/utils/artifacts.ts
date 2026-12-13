export type ArtifactKind = 'html' | 'react';

export interface CodeArtifact {
  id: string;
  title: string;
  kind: ArtifactKind;
  language: string;
  code: string;
}

const FENCED_BLOCK_RE = /```([a-zA-Z0-9_-]*)[ \t]*\n([\s\S]*?)```/g;

function extractHtmlTitle(code: string): string | null {
  const match = code.match(/<title[^>]*>([^<\n]{1,80})<\/title>/i);
  return match ? match[1].trim() : null;
}

function extractReactComponentName(code: string): string | null {
  const fnMatch =
    code.match(/export\s+default\s+function\s+([A-Z][A-Za-z0-9_]*)/) ||
    code.match(/function\s+([A-Z][A-Za-z0-9_]*)\s*\(/) ||
    code.match(/const\s+([A-Z][A-Za-z0-9_]*)\s*=\s*(?:\([^)]*\)|[a-zA-Z0-9_]+)\s*=>/);
  return fnMatch ? fnMatch[1] : null;
}

function isCompleteHtmlSnippet(lang: string, code: string): boolean {
  const trimmed = code.trim();
  if (trimmed.length < 40) return false;

  const isHtmlLang = lang === 'html' || lang === 'htm';
  const looksLikeHtmlDoc = /^<!doctype\s+html/i.test(trimmed) || /<html[\s>]/i.test(trimmed);

  if (looksLikeHtmlDoc) return true;
  if (!isHtmlLang) return false;

  // Require recognizable UI container tags so single-tag snippets don't trigger false positives
  const hasUiStructure = /<(?:body|main|section|div|form|table|header|nav|article|card|canvas|svg|button|ul|ol)[\s>]/i.test(
    trimmed
  );
  const tagCount = (trimmed.match(/<[a-zA-Z][a-zA-Z0-9-]*/g) || []).length;
  return hasUiStructure && tagCount >= 3;
}

function isCompleteReactSnippet(lang: string, code: string): boolean {
  const trimmed = code.trim();
  if (trimmed.length < 50) return false;

  const isReactLang = ['jsx', 'tsx', 'react'].includes(lang);
  const isJsOrTs = ['js', 'javascript', 'ts', 'typescript'].includes(lang);
  if (!isReactLang && !isJsOrTs) return false;

  const hasJsxTag = /<[A-Za-z][A-Za-z0-9.]*(?:\s[^>]*)?(?:\/?>|>[\s\S]*<\/[A-Za-z][A-Za-z0-9.]*>)/.test(
    trimmed
  );
  if (!hasJsxTag) return false;

  const hasComponentShape =
    /(?:export\s+default\s+|function\s+[A-Z]|const\s+[A-Z][A-Za-z0-9_]*\s*=|return\s*\(\s*<)/.test(
      trimmed
    );
  return hasComponentShape;
}

/**
 * Extracts the primary previewable HTML or React UI artifact from an assistant Markdown message.
 */
export function extractArtifactFromMarkdown(
  markdown: string,
  messageId = 'msg'
): CodeArtifact | null {
  if (!markdown || typeof markdown !== 'string') return null;

  const candidates: Array<CodeArtifact & { score: number }> = [];
  let match: RegExpExecArray | null;
  const regex = new RegExp(FENCED_BLOCK_RE.source, 'g');
  let blockIndex = 0;

  while ((match = regex.exec(markdown)) !== null) {
    const lang = (match[1] || '').toLowerCase().trim();
    const code = (match[2] || '').trim();
    blockIndex += 1;

    if (isCompleteHtmlSnippet(lang, code)) {
      const isFullDoc = /^<!doctype\s+html/i.test(code) || /<html[\s>]/i.test(code);
      const title = extractHtmlTitle(code) || 'Interactive HTML Preview';
      candidates.push({
        id: `${messageId}-art-${blockIndex}`,
        title,
        kind: 'html',
        language: lang || 'html',
        code,
        score: (isFullDoc ? 1000 : 500) + Math.min(code.length, 400),
      });
      continue;
    }

    if (isCompleteReactSnippet(lang, code)) {
      const compName = extractReactComponentName(code);
      const title = compName ? `${compName} (React UI)` : 'React UI Preview';
      candidates.push({
        id: `${messageId}-art-${blockIndex}`,
        title,
        kind: 'react',
        language: lang || 'tsx',
        code,
        score: (compName ? 850 : 600) + Math.min(code.length, 400),
      });
    }
  }

  if (candidates.length === 0) return null;
  candidates.sort((a, b) => b.score - a.score);
  const best = candidates[0];
  return {
    id: best.id,
    title: best.title,
    kind: best.kind,
    language: best.language,
    code: best.code,
  };
}

/**
 * Strips ESM import/export syntax cleanly so React JSX/TSX snippets can execute inside a sandboxed iframe.
 */
function transformReactSnippetForSandbox(rawCode: string): {
  bodyCode: string;
  mountTargetExpression: string;
} {
  let code = rawCode.trim();

  // Remove import statements (single and multi-line)
  code = code.replace(/^\s*import\s+[\s\S]*?from\s+['"][^'"]+['"];?\s*$/gm, '');
  code = code.replace(/^\s*import\s+['"][^'"]+['"];?\s*$/gm, '');

  // Handle `export default function Name(...)` -> `function Name(...)`
  let explicitDefaultName: string | null = null;
  code = code.replace(
    /export\s+default\s+function\s+([A-Za-z0-9_]+)?/,
    (_full, name) => {
      if (name) {
        explicitDefaultName = name;
        return `function ${name}`;
      }
      explicitDefaultName = '__SplendidDefaultComponent';
      return 'function __SplendidDefaultComponent';
    }
  );

  // Handle `export default Name;` or `export default () => ...`
  if (!explicitDefaultName) {
    const trailingDefault = code.match(/export\s+default\s+([A-Za-z0-9_]+)\s*;?/);
    if (trailingDefault) {
      explicitDefaultName = trailingDefault[1];
      code = code.replace(/export\s+default\s+[A-Za-z0-9_]+\s*;?/g, '');
    } else if (/export\s+default\s+/.test(code)) {
      explicitDefaultName = '__SplendidDefaultComponent';
      code = code.replace(/export\s+default\s+/, 'const __SplendidDefaultComponent = ');
    }
  }

  // Strip named `export ` modifiers
  code = code.replace(/^\s*export\s+(?=(?:const|let|var|function|class|type|interface)\b)/gm, '');

  const fallbackName = explicitDefaultName || extractReactComponentName(code) || 'App';
  return {
    bodyCode: code.trim(),
    mountTargetExpression: fallbackName,
  };
}

function escapeClosingScriptTag(source: string): string {
  return source.replace(/<\/script/gi, '<\\/script');
}

function escapeHtmlAttr(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Builds a complete, standalone HTML document safe to render in a sandboxed iframe (`sandbox="allow-scripts"`)
 * or download directly as an `.html` file.
 */
export function buildArtifactPreviewDocument(artifact: CodeArtifact): string {
  const code = artifact.code.trim();

  if (artifact.kind === 'html') {
    const isFullDocument = /^<!doctype\s+html/i.test(code) || /<html[\s>]/i.test(code);
    if (isFullDocument) {
      return code;
    }

    return `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtmlAttr(artifact.title)}</title>
  <script src="https://cdn.tailwindcss.com"></script>
  <style>
    body { margin: 0; font-family: system-ui, -apple-system, sans-serif; background: #09090b; color: #f4f4f5; padding: 20px; }
  </style>
</head>
<body>
${code}
</body>
</html>`;
  }

  const { bodyCode, mountTargetExpression } = transformReactSnippetForSandbox(code);
  const safeCode = escapeClosingScriptTag(bodyCode);

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtmlAttr(artifact.title)}</title>
  <script src="https://cdn.tailwindcss.com"></script>
  <script crossorigin src="https://unpkg.com/react@18/umd/react.production.min.js"></script>
  <script crossorigin src="https://unpkg.com/react-dom@18/umd/react-dom.production.min.js"></script>
  <script src="https://unpkg.com/@babel/standalone/babel.min.js"></script>
  <style>
    body { margin: 0; font-family: system-ui, -apple-system, sans-serif; background: #09090b; color: #f4f4f5; min-height: 100vh; }
    #artifact-error { display: none; margin: 20px; padding: 14px 16px; border-radius: 12px; border: 1px solid rgba(239,68,68,.4); background: rgba(127,29,29,.25); color: #fecaca; font-family: ui-monospace, monospace; font-size: 13px; white-space: pre-wrap; }
  </style>
</head>
<body>
  <div id="root"></div>
  <pre id="artifact-error"></pre>
  <script type="text/babel" data-presets="react,typescript">
    const {
      useState, useEffect, useMemo, useRef, useCallback,
      useReducer, useContext, createContext, Fragment
    } = React;

    // Minimal resilient Lucide icon proxy so imported Lucide icons never throw ReferenceError
    const __LucideFallback = (props) => React.createElement('svg', {
      width: props.size || 16,
      height: props.size || 16,
      viewBox: '0 0 24 24',
      fill: 'none',
      stroke: 'currentColor',
      strokeWidth: 2,
      strokeLinecap: 'round',
      strokeLinejoin: 'round',
      className: props.className || 'inline-block shrink-0',
    }, React.createElement('circle', { cx: 12, cy: 12, r: 8 }));

    try {
${safeCode}

      const __Target = typeof ${mountTargetExpression} !== 'undefined' ? ${mountTargetExpression} : null;
      if (!__Target) {
        throw new Error('Could not locate default React component to mount.');
      }
      const root = ReactDOM.createRoot(document.getElementById('root'));
      root.render(React.createElement(__Target));
    } catch (err) {
      const box = document.getElementById('artifact-error');
      box.style.display = 'block';
      box.textContent = 'Preview Error: ' + (err && err.message ? err.message : String(err));
    }
  </script>
  <script>
    window.addEventListener('load', function () {
      if (!window.React || !window.ReactDOM || !window.Babel) {
        var box = document.getElementById('artifact-error');
        if (box) {
          box.style.display = 'block';
          box.textContent = 'React live runtime CDNs could not be reached in this offline sandbox. View Source Code or Download HTML.';
        }
      }
    });
  </script>
</body>
</html>`;
}

export function getArtifactDownloadFilename(artifact: CodeArtifact): string {
  const slug = (artifact.title || 'artifact')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 48);
  return `splendid-${slug || 'artifact'}.html`;
}

export function downloadArtifactHtml(artifact: CodeArtifact): void {
  const html = buildArtifactPreviewDocument(artifact);
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = getArtifactDownloadFilename(artifact);
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
