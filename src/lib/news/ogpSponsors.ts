export const OGP_CARDS_PER_ROW = 6;

export const SPONSOR_START_ROW_MIN = 1;
export const SPONSOR_START_ROW_MAX = 5;
export const SPONSOR_INTERVAL_MIN = 3;
export const SPONSOR_INTERVAL_MAX = 99;
export const SPONSOR_DELAY_MS_MIN = 1000;
export const SPONSOR_DELAY_MS_MAX = 60_000;
export const SPONSOR_DELAY_MS_DEFAULT = 5000;

export type OgpSponsorSize = 'single' | 'double' | 'triple' | 'quadruple';
export type OgpSponsorColSpan = 1 | 2 | 3 | 4;

const SPONSOR_SIZE_COLS: Record<OgpSponsorSize, OgpSponsorColSpan> = {
  single: 1,
  double: 2,
  triple: 3,
  quadruple: 4,
};

export type OgpSponsorLinkTarget = 'tab' | 'window';

export type OgpSponsor = {
  id: string;
  image: string;
  size: OgpSponsorSize;
  hoverTitle: string;
  linkUrl: string;
  linkTarget: OgpSponsorLinkTarget;
  sortOrder: number;
};

/** One named group of rotating sponsors with its own placement + schedule. */
export type OgpSponsorGroup = {
  id: string;
  name: string;
  startRow: number;
  intervalRows: number;
  delayMs: number;
  enabled: boolean;
  /** Inclusive YYYY-MM-DD; null/empty = no start bound. */
  enabledFrom: string | null;
  /** Inclusive YYYY-MM-DD; null/empty = no end bound. */
  enabledTo: string | null;
  sortOrder: number;
  sponsors: OgpSponsor[];
};

/** Payload for the Sponsored News settings + feed. */
export type OgpSponsorSettings = {
  groups: OgpSponsorGroup[];
};

/** @deprecated Use OgpSponsorGroup fields via isSponsorDisplayActive. */
export type OgpSponsorSchedule = Pick<
  OgpSponsorGroup,
  'enabled' | 'enabledFrom' | 'enabledTo'
>;

/** Normalize ISO / Date / YYYY-MM-DD to `YYYY-MM-DD` for `<input type="date">`. */
export function toSponsorDateInput(value: string | Date | null | undefined): string {
  if (value == null || value === '') return '';
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return '';
    const y = value.getUTCFullYear();
    const m = String(value.getUTCMonth() + 1).padStart(2, '0');
    const day = String(value.getUTCDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }
  const s = String(value).trim();
  if (!s) return '';
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  try {
    const d = new Date(s);
    if (Number.isNaN(d.getTime())) return '';
    return toSponsorDateInput(d);
  } catch {
    return '';
  }
}

/** Parse `YYYY-MM-DD` (or empty) to a UTC midnight Date, or null. */
export function parseSponsorDateInput(value: unknown): Date | null {
  if (value == null) return null;
  const s = typeof value === 'string' ? value.trim() : '';
  if (!s) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  const d = new Date(`${s}T00:00:00.000Z`);
  return Number.isNaN(d.getTime()) ? null : d;
}

function todayYmd(now = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/**
 * Whether a sponsor group should appear in the feed right now.
 * `enabled` must be true; optional from/to are inclusive calendar days (local).
 */
export function isSponsorDisplayActive(
  settings: OgpSponsorSchedule | null | undefined,
  now = new Date(),
): boolean {
  if (!settings || settings.enabled === false) return false;
  const today = todayYmd(now);
  const from = toSponsorDateInput(settings.enabledFrom);
  const to = toSponsorDateInput(settings.enabledTo);
  if (from && today < from) return false;
  if (to && today > to) return false;
  return true;
}

export function activeSponsorGroups(
  settings: OgpSponsorSettings | null | undefined,
  now = new Date(),
): OgpSponsorGroup[] {
  if (!settings?.groups?.length) return [];
  return settings.groups.filter(
    (g) => isSponsorDisplayActive(g, now) && g.sponsors.length > 0,
  );
}

export type SponsoredPageCell<T> =
  | { kind: 'news'; item: T }
  | { kind: 'sponsor'; groupId: string };

function toInt(value: unknown, fallback: number): number {
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.round(n);
}

export function clampStartRow(value: unknown): number {
  return Math.min(
    SPONSOR_START_ROW_MAX,
    Math.max(SPONSOR_START_ROW_MIN, toInt(value, 2)),
  );
}

export function clampIntervalRows(value: unknown): number {
  return Math.min(
    SPONSOR_INTERVAL_MAX,
    Math.max(SPONSOR_INTERVAL_MIN, toInt(value, 12)),
  );
}

export function clampDelayMs(value: unknown): number {
  return Math.min(
    SPONSOR_DELAY_MS_MAX,
    Math.max(SPONSOR_DELAY_MS_MIN, toInt(value, SPONSOR_DELAY_MS_DEFAULT)),
  );
}

export function isSponsorSize(value: unknown): value is OgpSponsorSize {
  return value === 'single' || value === 'double' || value === 'triple' || value === 'quadruple';
}

export function isSponsorLinkTarget(value: unknown): value is OgpSponsorLinkTarget {
  return value === 'tab' || value === 'window';
}

export function sponsorColsForSize(size: OgpSponsorSize): OgpSponsorColSpan {
  return SPONSOR_SIZE_COLS[size] ?? 1;
}

export function maxSponsorCols(sponsors: Pick<OgpSponsor, 'size'>[]): OgpSponsorColSpan {
  return sponsors.reduce<OgpSponsorColSpan>(
    (max, s) => {
      const cols = sponsorColsForSize(s.size);
      return cols > max ? cols : max;
    },
    1,
  );
}

export function isHttpUrl(value: string): boolean {
  try {
    const u = new URL(value);
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch {
    return false;
  }
}

export type OgpSponsorSourceArticle = {
  id: string;
  title: string;
  image: string;
  url: string;
};

function normalizeUrl(value: string): string {
  return value.trim().replace(/\/+$/, '').toLowerCase();
}

/** Prefer a custom picture; otherwise use the selected / URL-matched OGP News picture. */
export function resolveSponsorImage(
  draft: { image?: string | null; ogpArticleId?: string | null; linkUrl?: string | null },
  ogpArticles: OgpSponsorSourceArticle[],
): string {
  const custom = typeof draft.image === 'string' ? draft.image.trim() : '';
  if (custom) return custom;
  const byId = draft.ogpArticleId
    ? ogpArticles.find((a) => a.id === draft.ogpArticleId)
    : undefined;
  if (byId?.image) return byId.image.trim();
  const link = typeof draft.linkUrl === 'string' ? normalizeUrl(draft.linkUrl) : '';
  if (!link) return '';
  const byUrl = ogpArticles.find((a) => normalizeUrl(a.url) === link);
  return byUrl?.image?.trim() || '';
}

export function findOgpArticleForSponsor(
  draft: { ogpArticleId?: string | null; linkUrl?: string | null },
  ogpArticles: OgpSponsorSourceArticle[],
): OgpSponsorSourceArticle | undefined {
  if (draft.ogpArticleId) {
    const byId = ogpArticles.find((a) => a.id === draft.ogpArticleId);
    if (byId) return byId;
  }
  const link = typeof draft.linkUrl === 'string' ? normalizeUrl(draft.linkUrl) : '';
  if (!link) return undefined;
  return ogpArticles.find((a) => normalizeUrl(a.url) === link);
}

/** 1-based local rows on this page that should show a sponsor (before last-row clamp). */
export function sponsorLocalRowsOnPage(
  page: number,
  startRow: number,
  intervalRows: number,
  rowsPerPage: number,
): number[] {
  if (page < 1 || rowsPerPage < 1) return [];
  const a = clampStartRow(startRow);
  const b = clampIntervalRows(intervalRows);
  const pageFirst = (page - 1) * rowsPerPage + 1;
  const pageLast = page * rowsPerPage;
  const rows: number[] = [];
  const firstK = a >= pageFirst ? 0 : Math.ceil((pageFirst - a) / b);
  for (let k = firstK; k < firstK + rowsPerPage + 2; k++) {
    const globalRow = a + k * b;
    if (globalRow > pageLast) break;
    if (globalRow >= pageFirst) {
      rows.push(globalRow - pageFirst + 1);
    }
  }
  return rows;
}

export function clampToLastAvailableRow(localRow: number, actualRowsOnPage: number): number {
  if (actualRowsOnPage <= 0) return 1;
  return Math.min(Math.max(1, localRow), actualRowsOnPage);
}

/**
 * Minimum distance between two sponsor rows on a page: 2 = never the same row and never
 * adjacent rows (at least one row without any sponsor between them).
 */
export const SPONSOR_MIN_ROW_GAP = 2;

/**
 * Give each sponsor slot its own row, at least SPONSOR_MIN_ROW_GAP apart from the others.
 * Slots keep their wanted row when possible; otherwise they move to the nearest free row
 * further down, then up. A slot with no free row left on the page is skipped there
 * (its group still shows on other pages).
 */
export function resolveSponsorRows<S extends { row: number }>(slots: S[], lastRow: number): S[] {
  const maxRow = Math.max(1, lastRow);
  // Stable sort: wanted row first; groups keep their order on ties.
  const ordered = slots
    .map((slot, index) => ({ slot, index }))
    .sort((a, b) => a.slot.row - b.slot.row || a.index - b.index);
  const placed: S[] = [];
  const isFree = (row: number) =>
    placed.every((p) => Math.abs(p.row - row) >= SPONSOR_MIN_ROW_GAP);
  for (const { slot } of ordered) {
    const wanted = Math.min(Math.max(1, slot.row), maxRow);
    let chosen: number | null = null;
    for (let r = wanted; r <= maxRow && chosen === null; r++) if (isFree(r)) chosen = r;
    for (let r = wanted - 1; r >= 1 && chosen === null; r--) if (isFree(r)) chosen = r;
    if (chosen !== null) placed.push({ ...slot, row: chosen });
  }
  return placed.sort((a, b) => a.row - b.row);
}

export type SponsorPlacementInput = {
  groupId: string;
  startRow: number;
  intervalRows: number;
  sponsorCols: OgpSponsorColSpan;
};

/** Grid row (1-based) of every sponsor cell, simulating CSS grid row auto-placement. */
function sponsorGridRows<T>(
  cells: SponsoredPageCell<T>[],
  colsPerRow: number,
  leadingCols: number,
  spanOf: (groupId: string) => number,
): { index: number; row: number }[] {
  const out: { index: number; row: number }[] = [];
  let row = 1;
  let used = Math.min(leadingCols, colsPerRow);
  if (used >= colsPerRow) {
    row += 1;
    used = 0;
  }
  cells.forEach((cell, index) => {
    const span = cell.kind === 'sponsor' ? Math.min(colsPerRow, spanOf(cell.groupId)) : 1;
    if (used + span > colsPerRow) {
      row += 1;
      used = 0;
    }
    if (cell.kind === 'sponsor') out.push({ index, row });
    used += span;
    if (used >= colsPerRow) {
      row += 1;
      used = 0;
    }
  });
  return out;
}

/**
 * Last safety net: in the real grid flow (short last page, leading panels…) drop any sponsor
 * that would sit on the same row as, or the row next to, an earlier sponsor.
 */
function enforceSponsorRowGap<T>(
  cells: SponsoredPageCell<T>[],
  colsPerRow: number,
  leadingCols: number,
  spanOf: (groupId: string) => number,
): SponsoredPageCell<T>[] {
  let current = cells;
  for (let guard = 0; guard < 1000; guard++) {
    const rows = sponsorGridRows(current, colsPerRow, leadingCols, spanOf);
    let clash = -1;
    for (let k = 1; k < rows.length; k++) {
      if (rows[k].row - rows[k - 1].row < SPONSOR_MIN_ROW_GAP) {
        clash = rows[k].index;
        break;
      }
    }
    if (clash < 0) return current;
    current = current.filter((_, i) => i !== clash);
  }
  return current;
}

/**
 * Split items into pages, inserting sponsor slots for each active group at its rows.
 * Sponsors never share a row and are never on adjacent rows (at least one row without a
 * sponsor between them); a slot that cannot keep that distance moves to the nearest free row,
 * or is skipped on that page. If a selected row does not exist on a page, the slot is shown
 * on the last available row (with the same distance rule).
 * `leadingCols`: grid cells taken at the start of each page by other blocks (Featured News,
 * News Headlines) so rows are counted as the user sees them.
 */
export function paginateWithSponsors<T>(
  items: T[],
  rowsPerPage: number,
  colsPerRow: number,
  placements: SponsorPlacementInput[],
  leadingCols = 0,
): SponsoredPageCell<T>[][] {
  const R = Math.max(1, rowsPerPage);
  const C = Math.max(1, colsPerRow);
  const lead = Math.min(Math.max(0, leadingCols), C);
  const groups = placements.filter((p) => !!p.groupId);
  if (groups.length === 0) {
    const perPage = Math.max(1, R * C - lead);
    const pages: SponsoredPageCell<T>[][] = [];
    for (let i = 0; i < items.length; i += perPage) {
      pages.push(items.slice(i, i + perPage).map((item) => ({ kind: 'news' as const, item })));
    }
    return pages.length > 0 ? pages : [];
  }

  const spanByGroup = new Map(groups.map((g) => [g.groupId, Math.min(C, Math.max(1, g.sponsorCols))]));
  const spanOf = (groupId: string) => spanByGroup.get(groupId) ?? 1;
  const intendedSlots = (page: number) =>
    groups.flatMap((g) =>
      sponsorLocalRowsOnPage(page, g.startRow, g.intervalRows, R).map((row) => ({
        row,
        groupId: g.groupId,
        span: spanOf(g.groupId),
      })),
    );
  const spanSum = (slots: { span: number }[]) => slots.reduce((sum, s) => sum + s.span, 0);
  // Row 1 has `lead` cells taken: a sponsor wider than what is left starts on row 2.
  const firstRowFor = <S extends { row: number; span: number }>(slot: S): S =>
    slot.row === 1 && lead + slot.span > C ? { ...slot, row: 2 } : slot;

  if (items.length === 0) {
    // No news rows to separate sponsors: show a single sponsor slot.
    const first = resolveSponsorRows(intendedSlots(1).map(firstRowFor), R)[0];
    return first ? [[{ kind: 'sponsor' as const, groupId: first.groupId }]] : [];
  }

  const pages: SponsoredPageCell<T>[][] = [];
  let i = 0;
  let page = 1;

  while (i < items.length) {
    const intended = intendedSlots(page).map(firstRowFor);
    // Full page: one sponsor per row, never on the same or adjacent rows.
    const fullPageSlots = resolveSponsorRows(intended, R);
    const capacityNews = Math.max(0, R * C - lead - spanSum(fullPageSlots));
    const take = Math.min(items.length - i, capacityNews);
    if (take === 0) {
      if (fullPageSlots.length > 0) {
        pages.push([{ kind: 'sponsor' as const, groupId: fullPageSlots[0].groupId }]);
      }
      break;
    }
    const slice = items.slice(i, i + take);
    i += take;

    // A short (last) page has fewer rows: wanted rows past the end move to the last row,
    // then the same distance rule is applied within those rows.
    let slots = fullPageSlots;
    if (take < capacityNews) {
      const lastRow = Math.max(1, Math.ceil((lead + slice.length + spanSum(fullPageSlots)) / C));
      slots = resolveSponsorRows(
        intended.map((s) => firstRowFor({ ...s, row: clampToLastAvailableRow(s.row, lastRow) })),
        lastRow,
      );
    }
    const slotByRow = new Map(slots.map((s) => [s.row, s]));
    const maxSlotRow = slots.length > 0 ? slots[slots.length - 1].row : 0;

    const cells: SponsoredPageCell<T>[] = [];
    let n = 0;
    for (let r = 1; r <= 10_000 && (n < slice.length || r <= maxSlotRow); r++) {
      let used = r === 1 ? lead : 0;
      const slot = slotByRow.get(r);
      if (slot && used + slot.span <= C) {
        cells.push({ kind: 'sponsor', groupId: slot.groupId });
        used += slot.span;
      }
      while (used < C && n < slice.length) {
        cells.push({ kind: 'news', item: slice[n++] });
        used += 1;
      }
    }

    pages.push(enforceSponsorRowGap(cells, C, lead, spanOf));
    page += 1;
    if (page > 100_000) break;
  }

  return pages;
}

export function openSponsorLink(url: string, target: OgpSponsorLinkTarget): void {
  if (!url) return;
  if (target === 'window') {
    window.open(url, '_blank', 'noopener,noreferrer,width=1200,height=800');
    return;
  }
  window.open(url, '_blank', 'noopener,noreferrer');
}
