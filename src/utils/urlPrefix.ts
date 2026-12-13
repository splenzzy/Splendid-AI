/**
 * Normalizes a configured URL prefix (base path) so it always starts and ends with `/`.
 * Examples:
 *  - undefined / "" / "/" -> "/"
 *  - "splendid" -> "/splendid/"
 *  - "/ai/workspace/" -> "/ai/workspace/"
 */
export function normalizeUrlPrefix(raw?: string | null): string {
  if (!raw || typeof raw !== 'string') return '/';
  const trimmed = raw.trim();
  if (!trimmed || trimmed === '/') return '/';
  const stripped = trimmed.replace(/^\/+|\/+$/g, '');
  if (!stripped) return '/';
  return `/${stripped}/`;
}

/**
 * Joins an application-relative path (like `/api/chat` or `c/chat_123`)
 * onto a normalized URL prefix.
 */
export function joinUrlPrefix(prefix: string, targetPath: string): string {
  const base = normalizeUrlPrefix(prefix);
  const cleanTarget = String(targetPath || '').replace(/^\/+/, '');
  if (!cleanTarget) return base;
  return `${base}${cleanTarget}`;
}

/**
 * Extracts a chat ID from a pathname given a normalized URL prefix.
 * Recognizes `<prefix>c/<chatId>` and `<prefix>chat/<chatId>`.
 */
export function parseChatIdFromPathname(
  pathname: string,
  prefix = '/'
): string | null {
  if (!pathname || typeof pathname !== 'string') return null;
  const base = normalizeUrlPrefix(prefix);
  const relative =
    base === '/'
      ? pathname.replace(/^\/+/, '')
      : pathname.startsWith(base)
      ? pathname.slice(base.length)
      : pathname.startsWith(base.slice(0, -1))
      ? pathname.slice(base.length - 1).replace(/^\/+/, '')
      : pathname.replace(/^\/+/, '');

  const match = relative.match(/^(?:c|chat)\/([A-Za-z0-9_-]{3,120})\/?$/);
  return match ? decodeURIComponent(match[1]) : null;
}

/**
 * Builds the browser URL path for a given chat ID (or root when null).
 */
export function buildChatUrlPath(chatId: string | null, prefix = '/'): string {
  const base = normalizeUrlPrefix(prefix);
  if (!chatId) return base;
  return `${base}c/${encodeURIComponent(chatId)}`;
}

/**
 * Resolves the active client URL prefix from Vite's BASE_URL (or explicit override).
 */
export function getClientUrlPrefix(): string {
  try {
    const viteBase = (import.meta as { env?: { BASE_URL?: string } })?.env?.BASE_URL;
    return normalizeUrlPrefix(viteBase);
  } catch {
    return '/';
  }
}

export function apiUrl(apiPath: string): string {
  return joinUrlPrefix(getClientUrlPrefix(), apiPath);
}
