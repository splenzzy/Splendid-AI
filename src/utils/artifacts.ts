export type ArtifactKind = 'html' | 'react';

export interface CodeArtifact {
  id: string;
  title: string;
  kind: ArtifactKind;
  language: string;
  code: string;
}

interface ParsedBlock {
  index: number;
  lang: string;
  code: string;
}

const FENCED_BLOCK_RE = /```([a-zA-Z0-9_-]*)[ \t]*\n([\s\S]*?)```/g;

const REACT_BUILTIN_IDENTIFIERS = new Set([
  'React',
  'ReactDOM',
  'useState',
  'useEffect',
  'useMemo',
  'useRef',
  'useCallback',
  'useReducer',
  'useContext',
  'createContext',
  'Fragment',
  'memo',
  'forwardRef',
  'Component',
]);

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

function isCompleteHtmlSnippet(lang: string, code: string, hasCompanionAssets = false): boolean {
  const trimmed = code.trim();
  if (trimmed.length < (hasCompanionAssets ? 12 : 30)) return false;

  const isHtmlLang = lang === 'html' || lang === 'htm' || lang === 'svg';
  const looksLikeHtmlDoc = /^<!doctype\s+html/i.test(trimmed) || /<html[\s>]/i.test(trimmed);

  if (looksLikeHtmlDoc) return true;
  if (lang === 'svg' && /<svg[\s>]/i.test(trimmed)) return true;
  if (!isHtmlLang) return false;

  const hasUiStructure = /<(?:body|main|section|div|form|table|header|nav|article|card|canvas|svg|button|ul|ol|h1|h2|p)[\s>]/i.test(
    trimmed
  );
  const tagCount = (trimmed.match(/<[a-zA-Z][a-zA-Z0-9-]*/g) || []).length;
  return hasUiStructure && tagCount >= (hasCompanionAssets ? 1 : 2);
}

function isCompleteReactSnippet(lang: string, code: string): boolean {
  const trimmed = code.trim();
  if (trimmed.length < 40) return false;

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

function mergeHtmlWithCompanions(
  htmlCode: string,
  cssBlocks: string[],
  jsBlocks: string[]
): string {
  let result = htmlCode.trim();
  const combinedCss = cssBlocks.filter(Boolean).join('\n\n').trim();
  const combinedJs = jsBlocks.filter(Boolean).join('\n\n').trim();

  if (!combinedCss && !combinedJs) return result;

  const isFullDoc = /^<!doctype\s+html/i.test(result) || /<html[\s>]/i.test(result);
  if (!isFullDoc) {
    const parts = [result];
    if (combinedCss) parts.unshift(`<style>\n${combinedCss}\n</style>`);
    if (combinedJs) parts.push(`<script>\n${combinedJs}\n</script>`);
    return parts.join('\n\n');
  }

  if (combinedCss) {
    const styleTag = `<style>\n${combinedCss}\n</style>`;
    if (/<\/head>/i.test(result)) {
      result = result.replace(/<\/head>/i, `${styleTag}\n</head>`);
    } else {
      result = `${styleTag}\n${result}`;
    }
  }

  if (combinedJs) {
    const scriptTag = `<script>\n${combinedJs}\n</script>`;
    if (/<\/body>/i.test(result)) {
      result = result.replace(/<\/body>/i, `${scriptTag}\n</body>`);
    } else {
      result = `${result}\n${scriptTag}`;
    }
  }

  return result;
}

/**
 * Extracts the primary previewable HTML or React UI artifact from an assistant Markdown message.
 * Combines split HTML + CSS + JS companion blocks automatically when present.
 */
export function extractArtifactFromMarkdown(
  markdown: string,
  messageId = 'msg'
): CodeArtifact | null {
  if (!markdown || typeof markdown !== 'string') return null;

  const blocks: ParsedBlock[] = [];
  let match: RegExpExecArray | null;
  const regex = new RegExp(FENCED_BLOCK_RE.source, 'g');
  let blockIndex = 0;

  while ((match = regex.exec(markdown)) !== null) {
    blockIndex += 1;
    blocks.push({
      index: blockIndex,
      lang: (match[1] || '').toLowerCase().trim(),
      code: (match[2] || '').trim(),
    });
  }

  if (blocks.length === 0) return null;

  const cssBlocks = blocks
    .filter((b) => b.lang === 'css' && b.code.length > 0)
    .map((b) => b.code);
  const plainJsBlocks = blocks
    .filter(
      (b) =>
        (b.lang === 'js' || b.lang === 'javascript') &&
        b.code.length > 0 &&
        !isCompleteReactSnippet(b.lang, b.code)
    )
    .map((b) => b.code);

  const hasCompanionAssets = cssBlocks.length > 0 || plainJsBlocks.length > 0;
  const candidates: Array<CodeArtifact & { score: number }> = [];

  for (const block of blocks) {
    if (isCompleteHtmlSnippet(block.lang, block.code, hasCompanionAssets)) {
      const isFullDoc = /^<!doctype\s+html/i.test(block.code) || /<html[\s>]/i.test(block.code);
      const mergedCode = isFullDoc
        ? mergeHtmlWithCompanions(
            block.code,
            /<style[\s>]/i.test(block.code) ? [] : cssBlocks,
            /<script[\s>]/i.test(block.code) ? [] : plainJsBlocks
          )
        : mergeHtmlWithCompanions(block.code, cssBlocks, plainJsBlocks);
      const title =
        extractHtmlTitle(mergedCode) ||
        (block.lang === 'svg' ? 'Interactive SVG Graphic' : 'Interactive HTML Preview');
      candidates.push({
        id: `${messageId}-art-${block.index}`,
        title,
        kind: 'html',
        language: block.lang === 'svg' ? 'html' : block.lang || 'html',
        code: mergedCode,
        score: (isFullDoc ? 1000 : 550) + (hasCompanionAssets ? 120 : 0) + Math.min(mergedCode.length, 400),
      });
      continue;
    }

    if (isCompleteReactSnippet(block.lang, block.code)) {
      const compName = extractReactComponentName(block.code);
      const title = compName ? `${compName} (React UI)` : 'React UI Preview';
      candidates.push({
        id: `${messageId}-art-${block.index}`,
        title,
        kind: 'react',
        language: block.lang || 'tsx',
        code: block.code,
        score: (compName ? 850 : 600) + Math.min(block.code.length, 400),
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

function parseNamedImports(clause: string): string[] {
  const names: string[] = [];
  const namedBlock = clause.match(/\{([\s\S]*?)\}/);
  if (namedBlock) {
    for (const part of namedBlock[1].split(',')) {
      const cleaned = part.replace(/^type\s+/, '').trim();
      if (!cleaned) continue;
      const aliasMatch = cleaned.match(/^[A-Za-z0-9_$]+\s+as\s+([A-Za-z0-9_$]+)$/);
      const ident = aliasMatch ? aliasMatch[1] : cleaned;
      if (/^[A-Za-z_$][A-Za-z0-9_$]*$/.test(ident)) {
        names.push(ident);
      }
    }
  }
  const beforeBrace = clause.replace(/\{[\s\S]*?\}/g, '').replace(/,/g, '').trim();
  if (beforeBrace && !beforeBrace.startsWith('*') && /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(beforeBrace)) {
    names.push(beforeBrace);
  }
  return names;
}

/**
 * Strips ESM import/export syntax cleanly and binds icon/animation shims so React JSX/TSX
 * snippets execute inside a sandboxed iframe without ReferenceError.
 */
export function transformReactSnippetForSandbox(rawCode: string): {
  bodyCode: string;
  mountTargetExpression: string;
  shimDeclarations: string;
} {
  let code = rawCode.trim();

  const iconIdentifiers = new Set<string>();
  const motionIdentifiers = new Set<string>();
  let needsAnimatePresence = false;
  const clsxIdentifiers = new Set<string>();

  // Inspect imports before stripping so external icons/motion components resolve cleanly
  const importRe = /^\s*import\s+([\s\S]*?)\s+from\s+['"]([^'"]+)['"];?\s*$/gm;
  let impMatch: RegExpExecArray | null;
  while ((impMatch = importRe.exec(code)) !== null) {
    const clause = impMatch[1] || '';
    const pkg = (impMatch[2] || '').toLowerCase();
    const isTypeOnly = /^\s*type\b/.test(clause);
    if (isTypeOnly) continue;

    const names = parseNamedImports(clause).filter((n) => !REACT_BUILTIN_IDENTIFIERS.has(n));
    if (pkg.includes('lucide') || pkg.includes('heroicons') || pkg.includes('tabler') || pkg.includes('react-icons')) {
      for (const name of names) iconIdentifiers.add(name);
    } else if (pkg === 'framer-motion' || pkg === 'motion/react' || pkg === 'motion') {
      for (const name of names) {
        if (name === 'AnimatePresence') needsAnimatePresence = true;
        else if (name === 'motion') motionIdentifiers.add('motion');
        else if (name[0] && name[0] === name[0].toUpperCase()) iconIdentifiers.add(name);
      }
    } else if (pkg === 'clsx' || pkg === 'classnames') {
      for (const name of names) clsxIdentifiers.add(name);
    }
  }

  // Remove import statements (single and multi-line)
  code = code.replace(/^\s*import\s+[\s\S]*?from\s+['"][^'"]+['"];?\s*$/gm, '');
  code = code.replace(/^\s*import\s+['"][^'"]+['"];?\s*$/gm, '');

  // Handle `export default function Name(...)` -> `function Name(...)`
  let explicitDefaultName: string | null = null;
  code = code.replace(
    /export\s+default\s+function\s*([A-Za-z0-9_]+)?/,
    (_full, name) => {
      if (name) {
        explicitDefaultName = name;
        return `function ${name}`;
      }
      explicitDefaultName = '__SplendidDefaultComponent';
      return 'function __SplendidDefaultComponent';
    }
  );

  // Handle `export default Name;` or `export default () => ...` or `export default memo(...)`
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

  // Strip named `export ` modifiers and `export { ... }`
  code = code.replace(/^\s*export\s+(?=(?:const|let|var|function|class|type|interface|enum)\b)/gm, '');
  code = code.replace(/^\s*export\s*\{[^}]*\};?\s*$/gm, '');

  // Build non-colliding shim declarations
  const shimLines: string[] = [];
  for (const name of iconIdentifiers) {
    const declRe = new RegExp(`\\b(?:function|const|let|var|class)\\s+${name}\\b`);
    if (!declRe.test(code)) {
      shimLines.push(`const ${name} = __LucideFallback;`);
    }
  }
  for (const name of motionIdentifiers) {
    if (!/\b(?:function|const|let|var|class)\s+motion\b/.test(code)) {
      shimLines.push(`const ${name} = __MotionProxy;`);
    }
  }
  if (needsAnimatePresence && !/\b(?:function|const|let|var|class)\s+AnimatePresence\b/.test(code)) {
    shimLines.push('const AnimatePresence = __AnimatePresence;');
  }
  for (const name of clsxIdentifiers) {
    const declRe = new RegExp(`\\b(?:function|const|let|var|class)\\s+${name}\\b`);
    if (!declRe.test(code)) {
      shimLines.push(`const ${name} = (...args) => args.flat().filter(Boolean).join(' ');`);
    }
  }

  const fallbackName = explicitDefaultName || extractReactComponentName(code) || 'App';
  return {
    bodyCode: code.trim(),
    mountTargetExpression: fallbackName,
    shimDeclarations: shimLines.join('\n'),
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
 * Builds a complete, standalone HTML document safe to render in a sandboxed iframe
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
    body { margin: 0; font-family: system-ui, -apple-system, sans-serif; background: #09090b; color: #f4f4f5; padding: 20px; min-height: 100vh; }
  </style>
</head>
<body>
${code}
</body>
</html>`;
  }

  const { bodyCode, mountTargetExpression, shimDeclarations } = transformReactSnippetForSandbox(code);
  const userSource = [
    shimDeclarations,
    bodyCode,
    `const __MountTarget = typeof ${mountTargetExpression} !== 'undefined' ? ${mountTargetExpression} : null;`,
    `if (!__MountTarget) { throw new Error('Could not locate default React component to mount.'); }`,
    `const __rootEl = document.getElementById('root');`,
    `ReactDOM.createRoot(__rootEl).render(React.createElement(__ArtifactErrorBoundary, null, React.createElement(__MountTarget)));`,
  ]
    .filter(Boolean)
    .join('\n\n');

  const safeJsonSource = escapeClosingScriptTag(JSON.stringify(userSource));

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtmlAttr(artifact.title)}</title>
  <script src="https://cdn.tailwindcss.com"></script>
  <script crossorigin src="https://unpkg.com/react@18/umd/react.production.min.js"></script>
  <script crossorigin src="https://unpkg.com/react-dom@18/umd/react-dom.production.min.js"></script>
  <script src="https://unpkg.com/@babel/standalone@7.26.10/babel.min.js"></script>
  <style>
    body { margin: 0; font-family: system-ui, -apple-system, sans-serif; background: #09090b; color: #f4f4f5; min-height: 100vh; }
    #artifact-error { display: none; margin: 20px; padding: 14px 16px; border-radius: 12px; border: 1px solid rgba(239,68,68,.4); background: rgba(127,29,29,.25); color: #fecaca; font-family: ui-monospace, monospace; font-size: 13px; white-space: pre-wrap; }
  </style>
</head>
<body>
  <div id="root"></div>
  <pre id="artifact-error"></pre>
  <script>
    (function () {
      function showError(msg) {
        var box = document.getElementById('artifact-error');
        if (box) {
          box.style.display = 'block';
          box.textContent = 'Preview Error: ' + msg;
        }
      }

      window.addEventListener('error', function (event) {
        if (event && event.message) showError(event.message);
      });

      window.addEventListener('unhandledrejection', function (event) {
        var reason = event && event.reason;
        showError(reason && reason.message ? reason.message : String(reason || 'Unhandled error'));
      });

      window.addEventListener('load', function () {
        if (!window.React || !window.ReactDOM || !window.Babel) {
          showError('React live runtime CDNs could not be reached in this offline sandbox. View Source Code or Download HTML.');
          return;
        }

        var React = window.React;
        var ReactDOM = window.ReactDOM;
        var useState = React.useState,
          useEffect = React.useEffect,
          useMemo = React.useMemo,
          useRef = React.useRef,
          useCallback = React.useCallback,
          useReducer = React.useReducer,
          useContext = React.useContext,
          createContext = React.createContext,
          Fragment = React.Fragment,
          memo = React.memo,
          forwardRef = React.forwardRef;

        var __LucideFallback = function (props) {
          var p = props || {};
          return React.createElement('svg', {
            width: p.size || 16,
            height: p.size || 16,
            viewBox: '0 0 24 24',
            fill: 'none',
            stroke: p.color || 'currentColor',
            strokeWidth: p.strokeWidth || 2,
            strokeLinecap: 'round',
            strokeLinejoin: 'round',
            className: p.className || 'inline-block shrink-0',
            'aria-hidden': 'true',
          }, React.createElement('circle', { cx: 12, cy: 12, r: 8 }));
        };

        var __MOTION_OMIT = {
          initial: 1, animate: 1, exit: 1, transition: 1, variants: 1,
          whileHover: 1, whileTap: 1, whileInView: 1, viewport: 1, layout: 1, layoutId: 1
        };
        var __MotionProxy = new Proxy({}, {
          get: function (_target, tag) {
            return function (props) {
              var clean = {};
              if (props) {
                Object.keys(props).forEach(function (k) {
                  if (!__MOTION_OMIT[k]) clean[k] = props[k];
                });
              }
              return React.createElement(tag, clean);
            };
          }
        });
        var __AnimatePresence = function (props) {
          return React.createElement(React.Fragment, null, props ? props.children : null);
        };

        class __ArtifactErrorBoundary extends React.Component {
          constructor(props) {
            super(props);
            this.state = { error: null };
          }
          static getDerivedStateFromError(error) {
            return { error: error };
          }
          render() {
            if (this.state.error) {
              showError(this.state.error.message || String(this.state.error));
              return null;
            }
            return this.props.children;
          }
        }

        try {
          var rawSource = ${safeJsonSource};
          var compiled = window.Babel.transform(rawSource, {
            presets: [['react', { runtime: 'classic' }], 'typescript'],
            filename: 'Artifact.tsx',
          }).code;

          var runner = new Function(
            'React', 'ReactDOM', 'useState', 'useEffect', 'useMemo', 'useRef',
            'useCallback', 'useReducer', 'useContext', 'createContext', 'Fragment',
            'memo', 'forwardRef', '__LucideFallback', '__MotionProxy',
            '__AnimatePresence', '__ArtifactErrorBoundary',
            compiled
          );

          runner(
            React, ReactDOM, useState, useEffect, useMemo, useRef,
            useCallback, useReducer, useContext, createContext, Fragment,
            memo, forwardRef, __LucideFallback, __MotionProxy,
            __AnimatePresence, __ArtifactErrorBoundary
          );
        } catch (err) {
          showError(err && err.message ? err.message : String(err));
        }
      });
    })();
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
