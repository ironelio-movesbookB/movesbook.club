import { sanitizeUserHtml } from '@/utils/sanitizeUserHtml';

const BLOCKED_TAGS = 'script|style|iframe|object|embed|frame|frameset|meta|link|base|form';
const URL_ATTRIBUTES = new Set(['href', 'src', 'xlink:href', 'action', 'formaction', 'background', 'poster']);

function decodeAttributeValue(value: string): string {
  return value
    .replace(/&#x([0-9a-f]+);?/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/&#(\d+);?/g, (_, dec) => String.fromCharCode(Number(dec)))
    .replace(/&colon;/gi, ':')
    .replace(/&tab;|&newline;/gi, '')
    .replace(/[\u0000-\u0020]/g, '');
}

function isUnsafeUrl(value: string): boolean {
  return /^(javascript|vbscript|data:text\/html)/i.test(decodeAttributeValue(value));
}

function sanitizeTag(tag: string): string {
  return tag.replace(
    /([\s\/]+|(?<=["']))([^\s"'>\/=]+)(\s*=\s*("[^"]*"|'[^']*'|[^\s>]+))?/g,
    (attr, _space: string, rawName: string, _assign?: string, rawValue?: string) => {
      const name = rawName.toLowerCase();
      if (name.startsWith('on')) return '';
      if (name === 'style' && rawValue && /expression\s*\(|url\s*\(\s*['"]?\s*javascript/i.test(decodeAttributeValue(rawValue))) {
        return '';
      }
      if (URL_ATTRIBUTES.has(name) && rawValue) {
        const unquoted = rawValue.replace(/^["']|["']$/g, '');
        if (isUnsafeUrl(unquoted)) return '';
      }
      return attr;
    },
  );
}

/** Removes scripts, embedded frames, inline event handlers and `javascript:` URLs from editor HTML. */
export function sanitizeRichHtml(value: unknown): string {
  if (typeof value !== 'string') return '';
  const result = value
    .replace(new RegExp(`<\\s*(${BLOCKED_TAGS})\\b[\\s\\S]*?<\\s*\\/\\s*\\1\\s*>`, 'gi'), '')
    .replace(new RegExp(`<\\s*\\/?\\s*(${BLOCKED_TAGS})\\b[^>]*>`, 'gi'), '')
    .replace(/<!--[\s\S]*?-->/g, '')
    // ">" may appear inside a quoted attribute: do not end the tag there.
    .replace(/<[a-z](?:"[^"]*"|'[^']*'|[^'">])*>|<[a-z][^>]*>/gi, sanitizeTag)
    .trim();
  // In the browser (where it is rendered) a real HTML parser has the last word.
  return typeof window === 'undefined' ? result : sanitizeUserHtml(result).trim();
}

const BARE_URL_RE = /(https?:\/\/[^\s<>"']+)/gi;

function escapeHtmlText(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** Turn bare http(s) URLs in plain text into safe anchor tags. "<" is escaped: plain text holds no tags. */
export function linkifyBareUrlsInText(text: string): string {
  if (!text) return '';
  return text.replace(/https?:\/\/[^\s<>"']+|</gi, (url) => {
    if (url === '<') return '&lt;';
    const cleaned = url.replace(/[),.;!?]+$/u, '');
    const trailing = url.slice(cleaned.length);
    if (isUnsafeUrl(cleaned)) return escapeHtmlText(url);
    return `<a href="${escapeHtmlText(cleaned)}" target="_blank" rel="noopener noreferrer">${escapeHtmlText(cleaned)}</a>${escapeHtmlText(trailing)}`;
  });
}

/**
 * Linkify bare http(s) URLs that appear as text nodes inside HTML (not already in href/src).
 * Safe for login/logout alert bodies where editors often paste a raw URL.
 */
export function linkifyBareUrlsInHtml(html: string): string {
  if (!html) return '';
  return html.replace(/(^|>)([^<]+)(?=<|$)/g, (_m, prefix: string, text: string) => {
    if (!/https?:\/\//i.test(text)) return `${prefix}${text}`;
    // text segment is already HTML-escaped or raw; linkify then re-escape non-URL parts via helper
    const linked = text.replace(BARE_URL_RE, (url) => {
      const cleaned = url.replace(/[),.;!?]+$/u, '');
      const trailing = url.slice(cleaned.length);
      if (isUnsafeUrl(cleaned)) return url;
      // Avoid double-encoding if already escaped entities are present in the URL text.
      const href = cleaned
        .replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"');
      if (isUnsafeUrl(href)) return url;
      return `<a href="${escapeHtmlText(href)}" target="_blank" rel="noopener noreferrer">${cleaned}</a>${trailing}`;
    });
    return `${prefix}${linked}`;
  });
}

/** Prepare alert/popup body for HTML display: sanitize + linkify bare URLs. */
export function prepareRichHtmlForDisplay(value: unknown): string {
  const raw = typeof value === 'string' ? value : '';
  if (!raw.trim()) return '';
  const looksHtml = /<\/?[a-z][\s\S]*>/i.test(raw);
  if (looksHtml) {
    // Clean again after adding links: a URL inside an attribute value could otherwise break out of it.
    return sanitizeRichHtml(linkifyBareUrlsInHtml(sanitizeRichHtml(raw)));
  }
  return linkifyBareUrlsInText(raw).replace(/\n/g, '<br>');
}
