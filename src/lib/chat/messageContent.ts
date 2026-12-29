/**
 * Chat message content helpers.
 *
 * Image messages are stored as a data URL. An optional caption is appended after
 * a blank line: `data:image/...\n\ncaption text` (Telegram-style image + text).
 * Voice messages are stored as `data:audio/...` data URLs, also with an optional caption.
 * All three can be combined, always in this order, separated by blank lines:
 * `data:image/...\n\ndata:audio/...\n\ncaption text`
 * Reply quotes use the existing `> Name: excerpt\n\nbody` prefix in front of that.
 */

const REPLY_SEP = '\n\n';

/** Upper bound for one stored message. MySQL/MariaDB may reject packets over 1 MB. */
export const MAX_CHAT_CONTENT_BYTES = 900_000;

/** True when the message body (after an optional reply quote) is an image data URL. */
export function isImageContent(content: string): boolean {
  const body = getMessageBody(content);
  return body.startsWith('data:image/');
}

/** True when the message contains a voice note, alone or together with an image. */
export function isAudioContent(content: string): boolean {
  return parseMedia(content).audio !== null;
}

/** Split an optional `> Name: excerpt\n\nbody` reply prefix. */
export function parseReplyQuote(
  content: string
): { replyLine: string; senderName: string; excerpt: string; body: string } | null {
  if (!content.startsWith('> ') || !content.includes(REPLY_SEP)) return null;
  const firstLine = content.split('\n')[0];
  const colonIdx = firstLine.indexOf(': ', 2);
  if (colonIdx === -1) return null;
  const senderName = firstLine.slice(2, colonIdx).trim();
  const excerpt = firstLine.slice(colonIdx + 2).trim();
  const body = content.slice(firstLine.length + REPLY_SEP.length);
  return { replyLine: firstLine, senderName, excerpt, body };
}

export function getMessageBody(content: string): string {
  return parseReplyQuote(content)?.body ?? content;
}

function parseMedia(content: string): {
  image: string | null;
  audio: string | null;
  caption: string;
} {
  let rest = getMessageBody(content);
  const take = (prefix: string): string | null => {
    if (!rest.startsWith(prefix)) return null;
    const sep = rest.indexOf(REPLY_SEP);
    const src = sep === -1 ? rest : rest.slice(0, sep);
    rest = sep === -1 ? '' : rest.slice(sep + REPLY_SEP.length);
    return src;
  };
  const image = take('data:image/');
  const audio = take('data:audio/');
  return { image, audio, caption: rest };
}

/** Build stored content from any combination of image, voice note and caption. */
export function buildMediaContent(parts: {
  image?: string | null;
  audio?: string | null;
  caption?: string;
}): string {
  return [parts.image, parts.audio, parts.caption?.trim()].filter(Boolean).join(REPLY_SEP);
}

/** Build stored content for an image, optionally with a caption. */
export function buildImageContent(imageDataUrl: string, caption?: string): string {
  return buildMediaContent({ image: imageDataUrl, caption });
}

export function parseImageContent(
  content: string
): { src: string; caption: string } | null {
  const { image, caption } = parseMedia(content);
  return image === null ? null : { src: image, caption };
}

/** Build stored content for a voice / audio message. */
export function buildAudioContent(audioDataUrl: string): string {
  return audioDataUrl;
}

export function parseAudioContent(
  content: string
): { src: string; caption: string } | null {
  const { audio, caption } = parseMedia(content);
  return audio === null ? null : { src: audio, caption };
}

/** Short preview for conversation lists / reply excerpts. */
export function messagePreview(content: string, maxLen = 80): string {
  const media = parseMedia(content);
  const labels = [
    media.image !== null ? '[Image]' : '',
    media.audio !== null ? '[Voice message]' : '',
  ].filter(Boolean);
  if (labels.length > 0) {
    // First line only: reply excerpts are stored on a single line.
    const cap = media.caption.trim().split('\n')[0].trim();
    if (cap) labels.push(cap.length > maxLen ? `${cap.slice(0, maxLen)}…` : cap);
    return labels.join(' ');
  }
  const body = getMessageBody(content);
  const firstLine = body.split('\n')[0].trim();
  if (firstLine.length <= maxLen) return firstLine;
  return `${firstLine.slice(0, maxLen)}…`;
}
