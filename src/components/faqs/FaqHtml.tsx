'use client';

import { useMemo } from 'react';
import { rewriteUploadUrlsInHtml } from '@/lib/uploadMediaUrl';
import { sanitizeUserHtml } from '@/utils/sanitizeUserHtml';

/** CKEditor 5 "Insert media" saves <oembed url>; turn YouTube ones into a player. */
function renderOembeds(html: string): string {
  return html.replace(/<oembed\s+url\s*=\s*"([^"]*)"\s*>\s*<\/oembed>/gi, (_m, raw: string) => {
    const url = raw.replace(/&amp;/g, '&');
    const m = url.match(/(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([\w-]{6,20})/i);
    if (m) {
      return `<iframe src="https://www.youtube.com/embed/${m[1]}" allowfullscreen></iframe>`;
    }
    return '';
  });
}

export function sanitizeFaqHtml(html: string): string {
  if (typeof window === 'undefined' || !html) return '';
  return sanitizeUserHtml(rewriteUploadUrlsInHtml(renderOembeds(html)));
}

/** Rich FAQ content written with CKEditor (texts, colors, images, videos, links, frames). */
export default function FaqHtml({ html, className = '' }: { html: string; className?: string }) {
  const clean = useMemo(() => sanitizeFaqHtml(html), [html]);
  return <div className={`faq-html ${className}`} dangerouslySetInnerHTML={{ __html: clean }} />;
}
