import { MAIN_SPORTS } from '@/lib/club/memberProfileTypes';

/** Shared sport options for banner filter + curated forms. */
export const SHOWCASE_SPORT_OPTIONS = [...MAIN_SPORTS, 'Tennis'] as string[];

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
    swimming: 'swimming',
    run: 'running',
    running: 'running',
    bike: 'cycling',
    cycling: 'cycling',
    soccer: 'football',
    football: 'football',
    tennis: 'tennis',
    bodybuilding: 'body building',
    'body building': 'body building',
    basket: 'basket',
    basketball: 'basket',
    volley: 'volley',
    volleyball: 'volley',
    gym: 'gym',
    gymnastic: 'gymnastic',
    gymnastics: 'gymnastic',
    'martial arts': 'martial arts',
    martialarts: 'martial arts',
    dance: 'dance',
    dancing: 'dance',
  };
  const compact = s.replace(/\s+/g, '');
  if (aliases[s]) return aliases[s];
  if (aliases[compact]) return aliases[compact];
  return s;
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
