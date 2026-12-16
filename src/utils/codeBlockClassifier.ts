const EXPLICIT_PROMPT_OR_TEXT_LANGUAGES = new Set([
  'prompt',
  'text',
  'txt',
  'plain',
  'plaintext',
  'markdown',
  'md',
  'prose',
  'story',
  'template',
]);

const CODE_SYNTAX_PATTERNS: RegExp[] = [
  /^\s*(?:import|export|from|const|let|var|function|class|interface|type|enum|def|async\s+def|fn|pub\s+fn|func|package|return|SELECT|INSERT|UPDATE|DELETE|CREATE\s+TABLE|#!\/)/m,
  /(?:=>|===|!==|\bconsole\.log\s*\(|\bdocument\.\w+|\bwindow\.\w+)/,
  /<[a-zA-Z][\w-]*(?:\s+[^>]*)?>[\s\S]*<\/[a-zA-Z][\w-]*>/,
  /^\s*[\[{][\s\S]*[\]}]\s*$/,
  /[{};]\s*$/m,
];

/**
 * Classifies whether a fenced Markdown block is a prompt / plain-text block
 * (which should wrap cleanly, avoid fake syntax highlighting, and prefer Copy
 * instead of file Download) vs actual source code / structured config.
 */
export function isPromptOrPlainTextBlock(rawCode: string, language: string): boolean {
  const lang = (language || '').trim().toLowerCase();
  if (lang) {
    return EXPLICIT_PROMPT_OR_TEXT_LANGUAGES.has(lang);
  }

  const trimmed = (rawCode || '').trim();
  if (!trimmed) return true;

  for (const pattern of CODE_SYNTAX_PATTERNS) {
    if (pattern.test(trimmed)) {
      return false;
    }
  }

  return true;
}
