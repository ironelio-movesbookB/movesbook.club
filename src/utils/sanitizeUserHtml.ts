import DOMPurify from 'dompurify';

/** Hosts whose players may be embedded in user content. */
const ALLOWED_IFRAME_HOSTS = [
  'www.youtube.com',
  'youtube.com',
  'www.youtube-nocookie.com',
  'youtube-nocookie.com',
  'player.vimeo.com',
  'www.dailymotion.com',
];

function isAllowedIframeSrc(src: string): boolean {
  try {
    const u = new URL(src, 'https://movesbook.local');
    return u.protocol === 'https:' && ALLOWED_IFRAME_HOSTS.includes(u.hostname.toLowerCase());
  } catch {
    return false;
  }
}

/** Tables render the same notes many times: keep the latest results. */
const CACHE_MAX = 500;
const CACHE_MAX_LENGTH = 20000;
const cleaned = new Map<string, string>();

let hooked = false;
function ensureHooks() {
  if (hooked) return;
  hooked = true;
  DOMPurify.addHook('uponSanitizeElement', (node, data) => {
    if (data.tagName === 'iframe') {
      const el = node as Element;
      if (!isAllowedIframeSrc(el.getAttribute('src') || '')) {
        el.parentNode?.removeChild(el);
      }
    }
  });
  DOMPurify.addHook('afterSanitizeAttributes', (node) => {
    const el = node as Element;
    if (el.tagName === 'A' && el.getAttribute('target') === '_blank') {
      el.setAttribute('rel', 'noopener noreferrer');
    }
  });
}

/**
 * Makes HTML written by users safe to render: removes scripts, event handlers, `javascript:` links,
 * forms and frames (except known video players); keeps formatting, links and pictures.
 * Browser only: returns '' on the server, where DOMPurify has no DOM and would not clean anything.
 */
export function sanitizeUserHtml(html: string | null | undefined): string {
  if (!html) return '';
  // Without "<" there are no tags: nothing can run.
  if (typeof html !== 'string' || !html.includes('<')) return String(html);
  if (typeof window === 'undefined') return '';
  const cached = cleaned.get(html);
  if (cached !== undefined) return cached;
  ensureHooks();
  const result = DOMPurify.sanitize(html, {
    // <oembed url> is how CKEditor saves a video; it does nothing until it is turned into a player.
    ADD_TAGS: ['iframe', 'oembed'],
    ADD_ATTR: ['allow', 'allowfullscreen', 'frameborder', 'scrolling', 'target', 'url'],
    FORBID_TAGS: ['style', 'form', 'input', 'button', 'textarea', 'select'],
  });
  if (cleaned.size >= CACHE_MAX) cleaned.clear();
  if (html.length <= CACHE_MAX_LENGTH) cleaned.set(html, result);
  return result;
}

/** Plain text placed inside HTML built as a string (e.g. the title of a print window). */
export function escapeHtmlText(text: unknown): string {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
