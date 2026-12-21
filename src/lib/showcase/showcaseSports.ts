import { SPORTS_LIST, getSportDisplayName } from '@/constants/moveframe.constants';
import { getSportIcon } from '@/utils/sportIcons';

/** Full Favourites sports catalog for banner / curated forms. */
export const SHOWCASE_SPORT_OPTIONS = [...SPORTS_LIST] as string[];

export function showcaseSportLabel(code: string | null | undefined): string {
  const raw = String(code || '').trim();
  if (!raw) return '';
  try {
    return getSportDisplayName(raw) || raw;
  } catch {
    return raw;
  }
}

/** B&W / image icon path or emoji for a sport code. */
export function showcaseSportIcon(code: string | null | undefined): string {
  const raw = String(code || '').trim();
  if (!raw) return '';
  try {
    return getSportIcon(raw, 'icon');
  } catch {
    return '';
  }
}

/** Map SportType / free-text / MAIN_SPORTS labels onto comparable tokens. */
export function normalizeSportToken(raw: string | null | undefined): string {
  const s = String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ');
  if (!s) return '';
  const aliases: Record<string, string> = {
    swim: 'swimming',
    swimming: 'swim',
    run: 'running',
    running: 'run',
    bike: 'cycling',
    cycling: 'bike',
    soccer: 'soccer',
    football: 'soccer',
    tennis: 'tennis',
    bodybuilding: 'body_building',
    'body building': 'body_building',
    body_building: 'body_building',
    basket: 'basketball',
    basketball: 'basketball',
    volley: 'volleyball',
    volleyball: 'volleyball',
    gym: 'gymnastic',
    gymnastic: 'gymnastic',
    gymnastics: 'gymnastic',
    'martial arts': 'martial_arts',
    martialarts: 'martial_arts',
    martial_arts: 'martial_arts',
    dance: 'dancing',
    dancing: 'dancing',
  };
  const compact = s.replace(/\s+/g, '');
  if (aliases[s]) return aliases[s];
  if (aliases[compact]) return aliases[compact];
  return s.replace(/\s+/g, '_');
}

/** Exact token match after normalize (avoids Gym ⊆ Gymnastic false positives). */
export function sportsMatch(itemSport: string | null | undefined, filterSport: string): boolean {
  const a = normalizeSportToken(itemSport);
  const b = normalizeSportToken(filterSport);
  if (!a || !b) return false;
  return a === b;
}

/** Map auth / Prisma userType onto vip.visibleToUserTypes keys. */
export function viewerTypeKey(raw: string | null | undefined): string {
  const t = String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '_');
  if (!t) return '';
  if (t === 'all') return 'all';
  if (t.includes('athlete') || t === 'user' || t === 'single') return 'athlete';
  if (t.includes('coach')) return 'coach';
  if (t.includes('team')) return 'team';
  if (t.includes('club_subadmin') || t.includes('subadmin')) return 'club_subadmin';
  if (t.includes('club_operator') || t.includes('operator')) return 'club_operator';
  if (t.includes('club') || t.includes('gym')) return 'club';
  if (t.includes('group')) return 'group';
  return t;
}
