import crypto from 'crypto';
import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import {
  SUBJECT_CURRENT_PAGE_SETTING_KEY,
  SUBJECT_DEFAULT_VIEW_MODE,
  SUBJECT_LANGUAGE_CODES,
  SUBJECT_SECTION_PAIRS,
  subjectPairKey,
  isSubjectDocType,
  isSubjectLanguage,
  isSubjectViewMode,
  isValidSubjectPair,
  normalizeSubjectPagePath,
  type SubjectAdminRowDto,
  type SubjectChapterDto,
  type SubjectDocType,
  type SubjectLanguageCode,
  type SubjectListEntryDto,
  type SubjectPairDto,
  type SubjectPublicItemDto,
  type SubjectSectionKey,
  type SubjectSubsectionKey,
  type SubjectTranslationDto,
  type SubjectViewMode,
} from '@/lib/subjects/subjectConstants';

/**
 * Subject storage. Tables are created at runtime (same pattern as movesbook_deadlines) so no
 * `prisma db push` is needed; they are listed as external tables in prisma.config.ts.
 *
 * Names are prefixed `subject_entry*` / `subject_list_items` / `subject_view_settings` so they never collide
 * with the legacy PHP tables (subjects, subjects_links, subject_pages, subject_related_pages, subject_settings).
 */

let ensured = false;

export async function ensureSubjectTables(): Promise<void> {
  if (ensured) return;
  const charset = 'DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci';
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS subject_entries (
      id VARCHAR(36) NOT NULL PRIMARY KEY,
      code VARCHAR(100) NOT NULL DEFAULT '',
      icon_path VARCHAR(500) NULL,
      picture_path VARCHAR(500) NULL,
      doc_type VARCHAR(16) NOT NULL DEFAULT 'document',
      url VARCHAR(1000) NOT NULL DEFAULT '',
      title VARCHAR(500) NOT NULL DEFAULT '',
      subtitle VARCHAR(500) NOT NULL DEFAULT '',
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      KEY idx_subject_code (code)
    ) ${charset}
  `);
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS subject_entry_sections (
      subject_id VARCHAR(36) NOT NULL,
      section VARCHAR(20) NOT NULL,
      subsection VARCHAR(20) NOT NULL,
      PRIMARY KEY (subject_id, section, subsection),
      KEY idx_subject_sec_pair (section, subsection)
    ) ${charset}
  `);
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS subject_entry_translations (
      subject_id VARCHAR(36) NOT NULL,
      lang VARCHAR(8) NOT NULL,
      title VARCHAR(500) NOT NULL DEFAULT '',
      subtitle VARCHAR(500) NOT NULL DEFAULT '',
      content MEDIUMTEXT NULL,
      updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (subject_id, lang)
    ) ${charset}
  `);
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS subject_entry_pages (
      id VARCHAR(36) NOT NULL PRIMARY KEY,
      subject_id VARCHAR(36) NOT NULL,
      page_url VARCHAR(1000) NOT NULL DEFAULT '',
      page_path VARCHAR(500) NOT NULL DEFAULT '',
      position INT NOT NULL DEFAULT 0,
      KEY idx_subject_pages_subject (subject_id),
      KEY idx_subject_pages_path (page_path(191))
    ) ${charset}
  `);
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS subject_list_items (
      id VARCHAR(36) NOT NULL PRIMARY KEY,
      kind VARCHAR(10) NOT NULL,
      subject_id VARCHAR(36) NULL,
      title VARCHAR(255) NOT NULL DEFAULT '',
      bg_color CHAR(7) NOT NULL DEFAULT '#f1c40f',
      fg_color CHAR(7) NOT NULL DEFAULT '#000000',
      position INT NOT NULL DEFAULT 0,
      UNIQUE KEY uq_subject_list_subject (subject_id),
      KEY idx_subject_list_pos (position)
    ) ${charset}
  `);
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS subject_view_settings (
      setting_key VARCHAR(64) NOT NULL PRIMARY KEY,
      view_mode VARCHAR(16) NOT NULL DEFAULT 'cascade',
      updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    ) ${charset}
  `);
  ensured = true;
}

// ---------------------------------------------------------------------------
// Row types
// ---------------------------------------------------------------------------

type EntryRow = {
  id: string;
  code: string;
  icon_path: string | null;
  picture_path: string | null;
  doc_type: string;
  url: string;
  title: string;
  subtitle: string;
  created_at: Date;
};

type SectionRow = { subject_id: string; section: string; subsection: string };

type TranslationRow = {
  subject_id: string;
  lang: string;
  title: string;
  subtitle: string;
  content: string | null;
};

type ListItemRow = {
  id: string;
  kind: string;
  subject_id: string | null;
  title: string;
  bg_color: string;
  fg_color: string;
  position: number;
};

// ---------------------------------------------------------------------------
// Input validation
// ---------------------------------------------------------------------------

export type SubjectMetaInput = {
  code: string;
  pairs: SubjectPairDto[];
  iconPath: string | null;
  /** Large picture ("Add picture"); null = none / removed. */
  picturePath: string | null;
  docType: SubjectDocType;
  url: string;
  title: string;
  subtitle: string;
};

const MAX_TEXT = 500;

function str(value: unknown, max = MAX_TEXT): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

/** Only images written by our own upload route are accepted as icons. */
function sanitizeIconPath(value: unknown): string | null {
  const s = str(value, 500);
  if (!s) return null;
  return /^\/uploads\/subjects\/[\w.-]+$/.test(s) ? s : null;
}

function sanitizeUrl(value: unknown): string {
  const s = str(value, 1000);
  if (!s) return '';
  if (/^https?:\/\//i.test(s) || s.startsWith('/')) return s;
  return '';
}

export function parseSubjectMetaInput(
  body: unknown,
): { ok: true; value: SubjectMetaInput } | { ok: false; error: string } {
  const b = (body ?? {}) as Record<string, unknown>;
  const code = str(b.code, 100);
  if (!code) return { ok: false, error: 'Code is required' };

  const rawPairs = Array.isArray(b.pairs) ? b.pairs : [];
  const seen = new Set<string>();
  const pairs: SubjectPairDto[] = [];
  for (const p of rawPairs) {
    const section = (p as Record<string, unknown>)?.section;
    const subsection = (p as Record<string, unknown>)?.subsection;
    if (!isValidSubjectPair(section, subsection)) continue;
    const key = subjectPairKey(String(section), String(subsection));
    if (seen.has(key)) continue;
    seen.add(key);
    pairs.push({ section: section as SubjectSectionKey, subsection: subsection as SubjectSubsectionKey });
  }
  // A Subject can be assigned to more than one Section - SubSection.
  if (!pairs.length) return { ok: false, error: 'Select at least one Section - SubSection' };

  const docType = isSubjectDocType(b.docType) ? b.docType : 'document';
  const url = sanitizeUrl(b.url);
  if (str(b.url, 1000) && !url) {
    return { ok: false, error: 'Url must start with http://, https:// or /' };
  }

  return {
    ok: true,
    value: {
      code,
      pairs,
      iconPath: sanitizeIconPath(b.iconPath),
      picturePath: sanitizeIconPath(b.picturePath),
      docType,
      url,
      title: str(b.title),
      subtitle: str(b.subtitle),
    },
  };
}

// ---------------------------------------------------------------------------
// Loading
// ---------------------------------------------------------------------------

function hasText(t: Pick<TranslationRow, 'title' | 'content'>): boolean {
  const contentText = (t.content ?? '').replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').trim();
  const hasMedia = /<(img|iframe|video|embed|object|oembed)\b/i.test(t.content ?? '');
  return contentText.length > 0 || hasMedia || t.title.trim().length > 0;
}

async function loadAll(): Promise<{
  entries: EntryRow[];
  sections: SectionRow[];
  translations: TranslationRow[];
}> {
  await ensureSubjectTables();
  const [entries, sections, translations] = await Promise.all([
    prisma.$queryRaw<EntryRow[]>`
      SELECT id, code, icon_path, picture_path, doc_type, url, title, subtitle, created_at FROM subject_entries`,
    prisma.$queryRaw<SectionRow[]>`SELECT subject_id, section, subsection FROM subject_entry_sections`,
    prisma.$queryRaw<TranslationRow[]>`
      SELECT subject_id, lang, title, subtitle, NULL AS content FROM subject_entry_translations`,
  ]);
  return { entries, sections, translations };
}

/** Languages with something saved, per Subject (needs the content column, unlike loadAll). */
async function loadFilledLangs(): Promise<Map<string, Set<SubjectLanguageCode>>> {
  const rows = await prisma.$queryRaw<TranslationRow[]>`
    SELECT subject_id, lang, title, subtitle, content FROM subject_entry_translations`;
  const map = new Map<string, Set<SubjectLanguageCode>>();
  for (const r of rows) {
    if (!isSubjectLanguage(r.lang) || !hasText(r)) continue;
    const set = map.get(r.subject_id) ?? new Set<SubjectLanguageCode>();
    set.add(r.lang);
    map.set(r.subject_id, set);
  }
  return map;
}

function toAdminRow(
  e: EntryRow,
  sections: SectionRow[],
  translations: TranslationRow[],
  filled: Set<SubjectLanguageCode> | undefined,
): SubjectAdminRowDto {
  const titles: SubjectAdminRowDto['titles'] = {};
  for (const t of translations) {
    if (isSubjectLanguage(t.lang) && (t.title || t.subtitle)) {
      titles[t.lang] = { title: t.title, subtitle: t.subtitle };
    }
  }
  return {
    id: e.id,
    code: e.code,
    iconPath: e.icon_path,
    picturePath: e.picture_path,
    docType: isSubjectDocType(e.doc_type) ? e.doc_type : 'document',
    url: e.url,
    createdAt: new Date(e.created_at).toISOString(),
    title: e.title,
    subtitle: e.subtitle,
    pairs: sections
      .filter((s) => isValidSubjectPair(s.section, s.subsection))
      .map((s) => ({ section: s.section as SubjectSectionKey, subsection: s.subsection as SubjectSubsectionKey }))
      .sort(
        (a, b) =>
          SUBJECT_SECTION_PAIRS.findIndex((p) => p.section === a.section && p.subsection === a.subsection) -
          SUBJECT_SECTION_PAIRS.findIndex((p) => p.section === b.section && p.subsection === b.subsection),
      ),
    filledLangs: SUBJECT_LANGUAGE_CODES.filter((c) => filled?.has(c)),
    titles,
  };
}

function groupBy<T extends { subject_id: string }>(rows: T[]): Map<string, T[]> {
  const map = new Map<string, T[]>();
  for (const r of rows) {
    const list = map.get(r.subject_id) ?? [];
    list.push(r);
    map.set(r.subject_id, list);
  }
  return map;
}

/** Make sure every Subject has exactly one list item (appended at the end) and return items in order. */
async function loadListItems(entryIds: string[]): Promise<ListItemRow[]> {
  const items = await prisma.$queryRaw<ListItemRow[]>`
    SELECT id, kind, subject_id, title, bg_color, fg_color, position FROM subject_list_items ORDER BY position ASC, id ASC`;
  const present = new Set(items.filter((i) => i.kind === 'subject').map((i) => i.subject_id));
  const missing = entryIds.filter((id) => !present.has(id));
  if (missing.length) {
    let pos = items.reduce((m, i) => Math.max(m, i.position), 0);
    for (const subjectId of missing) {
      pos += 1;
      const id = crypto.randomUUID();
      await prisma.$executeRaw`
        INSERT IGNORE INTO subject_list_items (id, kind, subject_id, position) VALUES (${id}, 'subject', ${subjectId}, ${pos})`;
      items.push({ id, kind: 'subject', subject_id: subjectId, title: '', bg_color: '', fg_color: '', position: pos });
    }
  }
  return items;
}

export type SubjectAdminListQuery = {
  section: SubjectSectionKey | null;
  subsection: SubjectSubsectionKey | null;
  lang: SubjectLanguageCode | null;
  search: string;
  searchField: 'code' | 'title';
  sort: 'manual' | 'date' | 'code' | 'title';
};

/**
 * Admin list. In `manual` sort the operator's order is returned with chapters in place;
 * any other sort returns Subjects only (no dragging, no chapters — PHP "red dot" state).
 */
export async function listSubjectsForAdmin(q: SubjectAdminListQuery): Promise<SubjectListEntryDto[]> {
  const { entries, sections, translations } = await loadAll();
  const filledMap = await loadFilledLangs();
  const secBy = groupBy(sections);
  const trBy = groupBy(translations);
  const search = q.search.trim().toLowerCase();

  const rows = new Map<string, SubjectAdminRowDto>();
  for (const e of entries) {
    const secs = secBy.get(e.id) ?? [];
    const trs = trBy.get(e.id) ?? [];
    if (q.section && !secs.some((s) => s.section === q.section && (!q.subsection || s.subsection === q.subsection))) {
      continue;
    }
    if (!q.section && q.subsection && !secs.some((s) => s.subsection === q.subsection)) continue;
    if (q.lang && !filledMap.get(e.id)?.has(q.lang)) continue;
    if (search) {
      const haystack =
        q.searchField === 'code'
          ? [e.code]
          : [e.title, e.subtitle, ...trs.flatMap((t) => [t.title, t.subtitle])];
      if (!haystack.some((h) => (h || '').toLowerCase().includes(search))) continue;
    }
    rows.set(e.id, toAdminRow(e, secs, trs, filledMap.get(e.id)));
  }

  if (q.sort !== 'manual') {
    const list = [...rows.values()];
    const title = (r: SubjectAdminRowDto) => (r.title || '').toLowerCase();
    list.sort((a, b) => {
      if (q.sort === 'date') return b.createdAt.localeCompare(a.createdAt);
      if (q.sort === 'code') return a.code.localeCompare(b.code, undefined, { sensitivity: 'base' });
      return title(a).localeCompare(title(b));
    });
    return list.map((subject) => ({ kind: 'subject', itemId: `subject-${subject.id}`, subject }));
  }

  const items = await loadListItems(entries.map((e) => e.id));
  const out: SubjectListEntryDto[] = [];
  for (const item of items) {
    if (item.kind === 'chapter') {
      out.push({
        kind: 'chapter',
        itemId: item.id,
        chapter: { id: item.id, title: item.title, bg: item.bg_color, fg: item.fg_color },
      });
    } else if (item.subject_id && rows.has(item.subject_id)) {
      out.push({ kind: 'subject', itemId: item.id, subject: rows.get(item.subject_id)! });
    }
  }
  return out;
}

export type SubjectDetailDto = SubjectAdminRowDto & {
  translations: SubjectTranslationDto[];
  pages: { id: string; url: string }[];
};

export async function getSubjectDetail(id: string): Promise<SubjectDetailDto | null> {
  await ensureSubjectTables();
  const [entry] = await prisma.$queryRaw<EntryRow[]>`
    SELECT id, code, icon_path, picture_path, doc_type, url, title, subtitle, created_at FROM subject_entries WHERE id = ${id}`;
  if (!entry) return null;
  const [sections, translations, pages] = await Promise.all([
    prisma.$queryRaw<SectionRow[]>`SELECT subject_id, section, subsection FROM subject_entry_sections WHERE subject_id = ${id}`,
    prisma.$queryRaw<TranslationRow[]>`
      SELECT subject_id, lang, title, subtitle, content FROM subject_entry_translations WHERE subject_id = ${id}`,
    prisma.$queryRaw<{ id: string; page_url: string }[]>`
      SELECT id, page_url FROM subject_entry_pages WHERE subject_id = ${id} ORDER BY position ASC, id ASC`,
  ]);
  const filled = new Set<SubjectLanguageCode>(
    translations.filter((t) => isSubjectLanguage(t.lang) && hasText(t)).map((t) => t.lang as SubjectLanguageCode),
  );
  const row = toAdminRow(entry, sections, translations, filled);
  return {
    ...row,
    translations: translations
      .filter((t) => isSubjectLanguage(t.lang))
      .map((t) => ({
        lang: t.lang as SubjectLanguageCode,
        title: t.title,
        subtitle: t.subtitle,
        content: t.content ?? '',
      })),
    pages: pages.map((p) => ({ id: p.id, url: p.page_url })),
  };
}

// ---------------------------------------------------------------------------
// Writes
// ---------------------------------------------------------------------------

async function writePairs(tx: Prisma.TransactionClient, subjectId: string, pairs: SubjectPairDto[]) {
  await tx.$executeRaw`DELETE FROM subject_entry_sections WHERE subject_id = ${subjectId}`;
  for (const p of pairs) {
    await tx.$executeRaw`
      INSERT INTO subject_entry_sections (subject_id, section, subsection) VALUES (${subjectId}, ${p.section}, ${p.subsection})`;
  }
}

export async function createSubject(input: SubjectMetaInput): Promise<string> {
  await ensureSubjectTables();
  const id = crypto.randomUUID();
  await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`
      INSERT INTO subject_entries (id, code, icon_path, picture_path, doc_type, url, title, subtitle)
      VALUES (${id}, ${input.code}, ${input.iconPath}, ${input.picturePath}, ${input.docType}, ${input.url}, ${input.title}, ${input.subtitle})`;
    await writePairs(tx, id, input.pairs);
    const [{ maxPos }] = await tx.$queryRaw<{ maxPos: number | null }[]>`
      SELECT MAX(position) AS maxPos FROM subject_list_items`;
    const listId = crypto.randomUUID();
    await tx.$executeRaw`
      INSERT INTO subject_list_items (id, kind, subject_id, position) VALUES (${listId}, 'subject', ${id}, ${Number(maxPos ?? 0) + 1})`;
  });
  return id;
}

/**
 * Update Subject parameters (⋮ → Edit). `keepIconWhenEmpty`: the edit popup sends no icon when the
 * operator did not choose a new file.
 */
export async function updateSubjectMeta(id: string, input: SubjectMetaInput, keepIconWhenEmpty = true): Promise<boolean> {
  await ensureSubjectTables();
  const [exists] = await prisma.$queryRaw<{ id: string }[]>`SELECT id FROM subject_entries WHERE id = ${id}`;
  if (!exists) return false;
  await prisma.$transaction(async (tx) => {
    if (input.iconPath || !keepIconWhenEmpty) {
      await tx.$executeRaw`
        UPDATE subject_entries SET code = ${input.code}, icon_path = ${input.iconPath}, doc_type = ${input.docType},
          url = ${input.url}, title = ${input.title}, subtitle = ${input.subtitle} WHERE id = ${id}`;
    } else {
      await tx.$executeRaw`
        UPDATE subject_entries SET code = ${input.code}, doc_type = ${input.docType},
          url = ${input.url}, title = ${input.title}, subtitle = ${input.subtitle} WHERE id = ${id}`;
    }
    // The picture is always sent by the form: a path, or null after "Remove".
    await tx.$executeRaw`UPDATE subject_entries SET picture_path = ${input.picturePath} WHERE id = ${id}`;
    await writePairs(tx, id, input.pairs);
  });
  return true;
}

const MAX_CONTENT = 2_000_000;

/** Save ALL languages at once (PHP: the editing of a Subject always includes every language). */
export async function saveSubjectTranslations(id: string, body: unknown): Promise<boolean> {
  await ensureSubjectTables();
  const [exists] = await prisma.$queryRaw<{ id: string }[]>`SELECT id FROM subject_entries WHERE id = ${id}`;
  if (!exists) return false;

  const list = Array.isArray((body as { translations?: unknown })?.translations)
    ? ((body as { translations: unknown[] }).translations as Record<string, unknown>[])
    : [];
  const byLang = new Map<SubjectLanguageCode, { title: string; subtitle: string; content: string }>();
  for (const t of list) {
    if (!isSubjectLanguage(t?.lang)) continue;
    byLang.set(t.lang, {
      title: str(t.title),
      subtitle: str(t.subtitle),
      content: typeof t.content === 'string' ? t.content.slice(0, MAX_CONTENT) : '',
    });
  }

  await prisma.$transaction(async (tx) => {
    for (const lang of SUBJECT_LANGUAGE_CODES) {
      const t = byLang.get(lang);
      if (!t) continue;
      if (!t.title && !t.subtitle && !t.content.trim()) {
        await tx.$executeRaw`DELETE FROM subject_entry_translations WHERE subject_id = ${id} AND lang = ${lang}`;
        continue;
      }
      await tx.$executeRaw`
        INSERT INTO subject_entry_translations (subject_id, lang, title, subtitle, content)
        VALUES (${id}, ${lang}, ${t.title}, ${t.subtitle}, ${t.content})
        ON DUPLICATE KEY UPDATE title = VALUES(title), subtitle = VALUES(subtitle), content = VALUES(content)`;
    }
  });
  return true;
}

export async function saveSubjectPages(id: string, body: unknown): Promise<boolean> {
  await ensureSubjectTables();
  const [exists] = await prisma.$queryRaw<{ id: string }[]>`SELECT id FROM subject_entries WHERE id = ${id}`;
  if (!exists) return false;
  const raw = Array.isArray((body as { pages?: unknown })?.pages) ? (body as { pages: unknown[] }).pages : [];
  const seen = new Set<string>();
  const pages: { url: string; path: string }[] = [];
  for (const p of raw) {
    const url = str(typeof p === 'string' ? p : (p as { url?: unknown })?.url, 1000);
    const path = normalizeSubjectPagePath(url);
    if (!url || !path || seen.has(path)) continue;
    seen.add(path);
    pages.push({ url, path });
  }
  await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`DELETE FROM subject_entry_pages WHERE subject_id = ${id}`;
    let pos = 0;
    for (const p of pages) {
      pos += 1;
      await tx.$executeRaw`
        INSERT INTO subject_entry_pages (id, subject_id, page_url, page_path, position)
        VALUES (${crypto.randomUUID()}, ${id}, ${p.url}, ${p.path}, ${pos})`;
    }
  });
  return true;
}

/** Subjects linked to a page (Pages Linked → 📖): titles + subtitles, in the operator's order. */
export async function listSubjectsLinkedToPage(
  pageUrl: string,
): Promise<{ path: string; subjects: { id: string; code: string; title: string; subtitle: string }[] }> {
  await ensureSubjectTables();
  const path = normalizeSubjectPagePath(pageUrl);
  if (!path) return { path, subjects: [] };
  const rows = await prisma.$queryRaw<{ id: string; code: string; title: string; subtitle: string }[]>`
    SELECT DISTINCT e.id, e.code, e.title, e.subtitle
    FROM subject_entry_pages p
    JOIN subject_entries e ON e.id = p.subject_id
    WHERE p.page_path = ${path}`;
  const order = await prisma.$queryRaw<{ subject_id: string; position: number }[]>`
    SELECT subject_id, position FROM subject_list_items WHERE kind = 'subject'`;
  const pos = new Map(order.map((o) => [o.subject_id, Number(o.position)]));
  rows.sort((a, b) => (pos.get(a.id) ?? 0) - (pos.get(b.id) ?? 0));
  return { path, subjects: rows };
}

export async function deleteSubjects(ids: string[]): Promise<number> {
  await ensureSubjectTables();
  const clean = [...new Set(ids.filter((i) => typeof i === 'string' && /^[\w-]{1,36}$/.test(i)))];
  if (!clean.length) return 0;
  const list = Prisma.join(clean);
  return prisma.$transaction(async (tx) => {
    const n = await tx.$executeRaw`DELETE FROM subject_entries WHERE id IN (${list})`;
    await tx.$executeRaw`DELETE FROM subject_entry_sections WHERE subject_id IN (${list})`;
    await tx.$executeRaw`DELETE FROM subject_entry_translations WHERE subject_id IN (${list})`;
    await tx.$executeRaw`DELETE FROM subject_entry_pages WHERE subject_id IN (${list})`;
    await tx.$executeRaw`DELETE FROM subject_list_items WHERE kind = 'subject' AND subject_id IN (${list})`;
    return n;
  });
}

/** Insert a chapter/separator right above the list item of `beforeSubjectId` (or at the end). */
export async function createChapter(input: {
  title: string;
  bg: string;
  fg: string;
  beforeSubjectId: string | null;
}): Promise<string> {
  await ensureSubjectTables();
  const id = crypto.randomUUID();
  await prisma.$transaction(async (tx) => {
    let position: number | null = null;
    if (input.beforeSubjectId) {
      const [target] = await tx.$queryRaw<{ position: number }[]>`
        SELECT position FROM subject_list_items WHERE kind = 'subject' AND subject_id = ${input.beforeSubjectId}`;
      if (target) {
        position = Number(target.position);
        await tx.$executeRaw`UPDATE subject_list_items SET position = position + 1 WHERE position >= ${position}`;
      }
    }
    if (position === null) {
      const [{ maxPos }] = await tx.$queryRaw<{ maxPos: number | null }[]>`
        SELECT MAX(position) AS maxPos FROM subject_list_items`;
      position = Number(maxPos ?? 0) + 1;
    }
    await tx.$executeRaw`
      INSERT INTO subject_list_items (id, kind, title, bg_color, fg_color, position)
      VALUES (${id}, 'chapter', ${input.title}, ${input.bg}, ${input.fg}, ${position})`;
  });
  return id;
}

export async function deleteChapter(id: string): Promise<boolean> {
  await ensureSubjectTables();
  const n = await prisma.$executeRaw`DELETE FROM subject_list_items WHERE id = ${id} AND kind = 'chapter'`;
  return n > 0;
}

/**
 * Save the operator's manual order. `itemIds` is the visible order (possibly filtered); items not
 * in the list keep their relative place: the visible items are re-slotted into the positions they
 * already occupied, so hidden (filtered-out) rows don't move.
 */
export async function saveListOrder(itemIds: string[]): Promise<void> {
  await ensureSubjectTables();
  const ids = [...new Set(itemIds.filter((i) => typeof i === 'string' && /^[\w-]{1,36}$/.test(i)))];
  if (!ids.length) return;
  await prisma.$transaction(async (tx) => {
    const rows = await tx.$queryRaw<{ id: string; position: number }[]>`
      SELECT id, position FROM subject_list_items WHERE id IN (${Prisma.join(ids)})`;
    const known = new Set(rows.map((r) => r.id));
    const ordered = ids.filter((i) => known.has(i));
    if (!ordered.length) return;
    const slots = rows.map((r) => Number(r.position)).sort((a, b) => a - b);
    // Duplicate positions would make the order unstable: spread them first.
    const unique = slots.every((p, i) => i === 0 || p !== slots[i - 1]);
    if (!unique) {
      const all = await tx.$queryRaw<{ id: string }[]>`
        SELECT id FROM subject_list_items ORDER BY position ASC, id ASC`;
      let pos = 0;
      for (const r of all) {
        pos += 10;
        await tx.$executeRaw`UPDATE subject_list_items SET position = ${pos} WHERE id = ${r.id}`;
      }
      const again = await tx.$queryRaw<{ position: number }[]>`
        SELECT position FROM subject_list_items WHERE id IN (${Prisma.join(ordered)}) ORDER BY position ASC`;
      slots.splice(0, slots.length, ...again.map((r) => Number(r.position)));
    }
    for (let i = 0; i < ordered.length; i++) {
      await tx.$executeRaw`UPDATE subject_list_items SET position = ${slots[i]} WHERE id = ${ordered[i]}`;
    }
  });
}

// ---------------------------------------------------------------------------
// View settings ("Modality Of View")
// ---------------------------------------------------------------------------

export async function getViewSettings(): Promise<Record<string, SubjectViewMode>> {
  await ensureSubjectTables();
  const rows = await prisma.$queryRaw<{ setting_key: string; view_mode: string }[]>`
    SELECT setting_key, view_mode FROM subject_view_settings`;
  const out: Record<string, SubjectViewMode> = {};
  for (const p of SUBJECT_SECTION_PAIRS) out[subjectPairKey(p.section, p.subsection)] = SUBJECT_DEFAULT_VIEW_MODE;
  out[SUBJECT_CURRENT_PAGE_SETTING_KEY] = SUBJECT_DEFAULT_VIEW_MODE;
  for (const r of rows) {
    if (r.setting_key in out && isSubjectViewMode(r.view_mode)) out[r.setting_key] = r.view_mode;
  }
  return out;
}

export async function saveViewSettings(body: unknown): Promise<Record<string, SubjectViewMode>> {
  const current = await getViewSettings();
  const input = ((body as { settings?: unknown })?.settings ?? {}) as Record<string, unknown>;
  for (const key of Object.keys(current)) {
    const mode = input[key];
    if (!isSubjectViewMode(mode)) continue;
    await prisma.$executeRaw`
      INSERT INTO subject_view_settings (setting_key, view_mode) VALUES (${key}, ${mode})
      ON DUPLICATE KEY UPDATE view_mode = VALUES(view_mode)`;
    current[key] = mode;
  }
  return current;
}

// ---------------------------------------------------------------------------
// Public reads
// ---------------------------------------------------------------------------

async function publicItems(subjectIds: string[], lang: SubjectLanguageCode): Promise<SubjectPublicItemDto[]> {
  if (!subjectIds.length) return [];
  const list = Prisma.join(subjectIds);
  const [entries, translations, items] = await Promise.all([
    prisma.$queryRaw<EntryRow[]>`
      SELECT id, code, icon_path, picture_path, doc_type, url, title, subtitle, created_at FROM subject_entries WHERE id IN (${list})`,
    prisma.$queryRaw<TranslationRow[]>`
      SELECT subject_id, lang, title, subtitle, content FROM subject_entry_translations
      WHERE lang = ${lang} AND subject_id IN (${list})`,
    loadListItems(subjectIds),
  ]);
  const trBy = new Map(translations.filter(hasText).map((t) => [t.subject_id, t]));
  const entryBy = new Map(entries.map((e) => [e.id, e]));
  const out: SubjectPublicItemDto[] = [];
  for (const item of items) {
    if (item.kind !== 'subject' || !item.subject_id) continue;
    const e = entryBy.get(item.subject_id);
    const t = trBy.get(item.subject_id);
    if (!e || !t) continue;
    out.push({
      id: e.id,
      iconPath: e.icon_path,
      picturePath: e.picture_path,
      docType: isSubjectDocType(e.doc_type) ? e.doc_type : 'document',
      url: e.url,
      title: t.title || e.title,
      subtitle: t.title ? t.subtitle : t.subtitle || e.subtitle,
      content: t.content ?? '',
    });
  }
  return out;
}

async function languagesWithContent(subjectIds: string[]): Promise<SubjectLanguageCode[]> {
  if (!subjectIds.length) return [];
  const rows = await prisma.$queryRaw<TranslationRow[]>`
    SELECT subject_id, lang, title, subtitle, content FROM subject_entry_translations WHERE subject_id IN (${Prisma.join(subjectIds)})`;
  const set = new Set(rows.filter((r) => isSubjectLanguage(r.lang) && hasText(r)).map((r) => r.lang));
  return SUBJECT_LANGUAGE_CODES.filter((c) => set.has(c));
}

export type SubjectPublicDetailDto = SubjectPublicItemDto & {
  code: string;
  pairs: SubjectPairDto[];
  /** False when the Subject has no content in the requested language. */
  hasLang: boolean;
};

/** One Subject at full page (PHP SubjectPage/subject_doubleclick/{id}). */
export async function getPublicSubjectById(
  id: string,
  lang: SubjectLanguageCode,
): Promise<{ subject: SubjectPublicDetailDto; languages: SubjectLanguageCode[] } | null> {
  await ensureSubjectTables();
  const [entry] = await prisma.$queryRaw<EntryRow[]>`
    SELECT id, code, icon_path, picture_path, doc_type, url, title, subtitle, created_at FROM subject_entries WHERE id = ${id}`;
  if (!entry) return null;
  const [sections, translations] = await Promise.all([
    prisma.$queryRaw<SectionRow[]>`SELECT subject_id, section, subsection FROM subject_entry_sections WHERE subject_id = ${id}`,
    prisma.$queryRaw<TranslationRow[]>`
      SELECT subject_id, lang, title, subtitle, content FROM subject_entry_translations WHERE subject_id = ${id}`,
  ]);
  const filled = translations.filter((t) => isSubjectLanguage(t.lang) && hasText(t));
  const t = filled.find((x) => x.lang === lang);
  const row = toAdminRow(entry, sections, [], undefined);
  return {
    subject: {
      id: entry.id,
      code: entry.code,
      iconPath: entry.icon_path,
      picturePath: entry.picture_path,
      docType: row.docType,
      url: entry.url,
      pairs: row.pairs,
      title: t?.title || entry.title,
      subtitle: t ? t.subtitle : entry.subtitle,
      content: t?.content ?? '',
      hasLang: !!t,
    },
    languages: SUBJECT_LANGUAGE_CODES.filter((c) => filled.some((x) => x.lang === c)),
  };
}

export async function getPublicSubjectsBySection(
  section: SubjectSectionKey,
  subsection: SubjectSubsectionKey,
  lang: SubjectLanguageCode,
): Promise<{ mode: SubjectViewMode; items: SubjectPublicItemDto[]; languages: SubjectLanguageCode[] }> {
  await ensureSubjectTables();
  const rows = await prisma.$queryRaw<{ subject_id: string }[]>`
    SELECT subject_id FROM subject_entry_sections WHERE section = ${section} AND subsection = ${subsection}`;
  const ids = rows.map((r) => r.subject_id);
  const settings = await getViewSettings();
  return {
    mode: settings[subjectPairKey(section, subsection)] ?? SUBJECT_DEFAULT_VIEW_MODE,
    items: await publicItems(ids, lang),
    languages: await languagesWithContent(ids),
  };
}

export async function getPublicSubjectsForPage(
  pageUrl: string,
  lang: SubjectLanguageCode,
): Promise<{ mode: SubjectViewMode; path: string; items: SubjectPublicItemDto[]; languages: SubjectLanguageCode[] }> {
  await ensureSubjectTables();
  const path = normalizeSubjectPagePath(pageUrl);
  const settings = await getViewSettings();
  const mode = settings[SUBJECT_CURRENT_PAGE_SETTING_KEY] ?? SUBJECT_DEFAULT_VIEW_MODE;
  if (!path) return { mode, path, items: [], languages: [] };
  const rows = await prisma.$queryRaw<{ subject_id: string }[]>`
    SELECT DISTINCT subject_id FROM subject_entry_pages WHERE page_path = ${path}`;
  const ids = rows.map((r) => r.subject_id);
  return {
    mode,
    path,
    items: await publicItems(ids, lang),
    languages: await languagesWithContent(ids),
  };
}
