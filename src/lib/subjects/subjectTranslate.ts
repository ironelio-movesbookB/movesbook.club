'use client';

import { getTranslateFetchHeaders } from '@/utils/richTextTranslation';
import type { SubjectLanguageCode } from '@/lib/subjects/subjectConstants';

/**
 * Automatic Subject translation — uses the same `/api/translate` service as the exercise editor
 * ("Execution" → Translation), but keeps the CKEditor HTML (images, videos, links, colors):
 * only the text pieces are sent, then written back in place.
 */

export type SubjectTextFields = { title: string; subtitle: string; content: string };

const SKIP_TAGS = new Set(['SCRIPT', 'STYLE', 'CODE', 'PRE', 'IFRAME', 'NOSCRIPT']);
/** Letters in any script — pieces without letters (numbers, "-", "•") are kept as they are. */
const HAS_LETTER = /\p{L}/u;

type Piece = { apply: (translated: string) => void; text: string };

function collectContentPieces(doc: Document): Piece[] {
  const pieces: Piece[] = [];
  const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const textNode = node as Text;
    let parent = textNode.parentElement;
    let skip = false;
    while (parent && parent !== doc.body) {
      if (SKIP_TAGS.has(parent.tagName)) {
        skip = true;
        break;
      }
      parent = parent.parentElement;
    }
    const raw = textNode.data;
    const core = raw.replace(/\s+/g, ' ').trim();
    if (skip || !core || !HAS_LETTER.test(core)) continue;
    // Keep the spaces around the text so inline tags (<b>Primary:</b> Quadriceps) stay separated.
    const lead = /^\s/.test(raw) ? ' ' : '';
    const trail = /\s$/.test(raw) ? ' ' : '';
    pieces.push({ text: core, apply: (t) => (textNode.data = `${lead}${t}${trail}`) });
  }
  return pieces;
}

/** One `/api/translate` call; each piece travels as its own paragraph so order is preserved. */
async function translatePieces(texts: string[], from: string, to: string): Promise<string[]> {
  if (!texts.length) return [];
  const res = await fetch('/api/translate', {
    method: 'POST',
    cache: 'no-store',
    headers: getTranslateFetchHeaders(),
    body: JSON.stringify({ text: texts.join('\n\n'), targetLanguages: [to], sourceLanguage: from }),
  });
  if (!res.ok) throw new Error(`Translation service error (${res.status})`);
  const data = (await res.json()) as { translations?: Record<string, string> };
  const out = (data.translations?.[to] ?? '').trim();
  if (!out) throw new Error('No translation returned');
  const parts = out.split(/\n{2,}/).map((p) => p.trim());
  if (parts.length !== texts.length) throw new Error('Translation came back in a different shape');
  return parts;
}

/** Translate title, sub-title and HTML content of one Subject from `from` into `to`. */
export async function translateSubjectFields(
  fields: SubjectTextFields,
  from: SubjectLanguageCode,
  to: SubjectLanguageCode,
): Promise<SubjectTextFields> {
  const doc = new DOMParser().parseFromString(`<body>${fields.content || ''}</body>`, 'text/html');
  const contentPieces = collectContentPieces(doc);
  const head: Piece[] = [];
  const result: SubjectTextFields = { title: fields.title, subtitle: fields.subtitle, content: fields.content };
  if (fields.title.trim()) head.push({ text: fields.title.trim(), apply: (t) => (result.title = t) });
  if (fields.subtitle.trim()) head.push({ text: fields.subtitle.trim(), apply: (t) => (result.subtitle = t) });

  const all = [...head, ...contentPieces];
  const translated = await translatePieces(
    all.map((p) => p.text),
    from,
    to,
  );
  all.forEach((p, i) => p.apply(translated[i]));
  if (contentPieces.length) result.content = doc.body.innerHTML;
  return result;
}

export function hasSubjectText(f: SubjectTextFields): boolean {
  return !!(f.title.trim() || f.subtitle.trim() || f.content.replace(/<[^>]*>|&nbsp;/g, '').trim());
}

/** Run `tasks` with at most `limit` in flight (avoid hammering the free translation providers). */
export async function runLimited<T>(tasks: (() => Promise<T>)[], limit = 3): Promise<PromiseSettledResult<T>[]> {
  const results: PromiseSettledResult<T>[] = new Array(tasks.length);
  let next = 0;
  async function worker() {
    while (next < tasks.length) {
      const i = next++;
      try {
        results[i] = { status: 'fulfilled', value: await tasks[i]() };
      } catch (reason) {
        results[i] = { status: 'rejected', reason };
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, tasks.length) }, worker));
  return results;
}
