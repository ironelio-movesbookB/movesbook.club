import { prisma } from '@/lib/prisma';
import {
  listPcuVipScopes,
  readPcuSettingsForScope,
  type PcuSettings,
} from '@/lib/admin/userPcuSettings';
import {
  getBannerUrlFromEntityDescription,
  getLogoUrlFromEntityDescription,
} from '@/lib/entity/entityLogo';
import { formatSportLabel } from '@/lib/profileSports';
import { sportsMatch, viewerTypeKey } from '@/lib/showcase/showcaseSports';

export {
  SHOWCASE_SPORT_OPTIONS,
  normalizeSportToken,
  sportsMatch,
  viewerTypeKey,
} from '@/lib/showcase/showcaseSports';

export type ShowcaseCategory =
  | 'vip'
  | 'athletes'
  | 'coaches'
  | 'teams'
  | 'testimonials'
  | 'populars'
  | 'users'
  | 'last_logged'
  | 'clubs';

export type ShowcaseSurface = 'banner' | 'reference';

export type ShowcaseVisitorFlags = {
  profile: boolean;
  biography: boolean;
  mail: boolean;
};

export type ShowcaseItem = {
  id: string;
  source: 'pcu' | 'curated';
  userId: string | null;
  username?: string | null;
  displayName: string;
  userTypeHint: string;
  category: ShowcaseCategory;
  /** Banner tabs this item can appear under (VIP types ∪ hint). */
  categories: ShowcaseCategory[];
  country: string | null;
  locality?: string | null;
  sport: string | null;
  photoUrl: string | null;
  bannerUrl: string | null;
  linkUrl?: string | null;
  sortOrder: number;
  lastSeenAt?: number;
  allowVisitors?: ShowcaseVisitorFlags;
};

const VIP_TYPE_TO_CATEGORY: Record<string, ShowcaseCategory> = {
  vipUsers: 'vip',
  athletes: 'athletes',
  coaches: 'coaches',
  teams: 'teams',
  testimonials: 'testimonials',
  populars: 'populars',
  users: 'users',
  ourClubs: 'clubs',
  myClubsUsers: 'clubs',
  myTeamsUsers: 'teams',
};

/** PCU VIP language labels → site language codes used by LanguageContext / navbar. */
const VIP_LANGUAGE_TO_CODE: Record<string, string> = {
  English: 'en',
  French: 'fr',
  Deutsch: 'de',
  Italiano: 'it',
  Spanish: 'es',
  Portuguese: 'pt',
  Russian: 'ru',
  Hindi: 'hi',
  Chinese: 'zh',
  Arabic: 'ar',
};

export function normalizeShowcaseLanguage(raw: string | null | undefined): string {
  const value = String(raw || '')
    .trim()
    .toLowerCase();
  if (!value) return '';
  if (value.length === 2) return value;
  for (const [label, code] of Object.entries(VIP_LANGUAGE_TO_CODE)) {
    if (label.toLowerCase() === value) return code;
  }
  return value.slice(0, 2);
}

export function mapUserTypeToHint(userType: string | null | undefined): string {
  const t = String(userType || '').toUpperCase();
  if (t === 'COACH') return 'coach';
  if (t === 'TEAM' || t === 'TEAM_MANAGER') return 'team';
  if (t.startsWith('CLUB')) return 'club';
  if (t === 'GROUP' || t === 'GROUP_ADMIN') return 'group';
  return 'athlete';
}

function hintToCategory(hint: string): ShowcaseCategory {
  const h = hint.toLowerCase();
  if (h === 'vip') return 'vip';
  if (h === 'coach') return 'coaches';
  if (h === 'team') return 'teams';
  if (h === 'club') return 'clubs';
  if (h === 'testimonial') return 'testimonials';
  if (h === 'popular') return 'populars';
  if (h === 'user' || h === 'users') return 'users';
  if (h === 'last_logged' || h === 'lastlogged') return 'last_logged';
  return 'athletes';
}

/** Team / club (and group) tiles use logo on the USER BANNER, never personal banner. */
function isOrgHint(hint: string | null | undefined): boolean {
  const h = String(hint || '')
    .toLowerCase()
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);
  return h.some(
    (p) =>
      p === 'team' ||
      p === 'teams' ||
      p === 'club' ||
      p === 'clubs' ||
      p === 'group' ||
      p === 'coaching-group',
  );
}

/**
 * USER BANNER strip: athlete/coach → profile photo; team/club → logo (not banner).
 * REFERENCE LIST: personal VIP/curated banner only (handled separately via bannerUrl).
 */
function resolveBannerStripPhoto(opts: {
  hint: string;
  curatedPhoto?: string | null;
  userImage?: string | null;
  entityLogo?: string | null;
}): string | null {
  if (isOrgHint(opts.hint)) {
    return opts.curatedPhoto || opts.entityLogo || null;
  }
  return opts.curatedPhoto || opts.userImage || null;
}

/** Personal banner for /references — never the square photo/logo used on the strip. */
function resolvePersonalBanner(opts: {
  curatedBanner?: string | null;
  vipBanner?: string | null;
  profileBanner?: string | null;
  entityBanner?: string | null;
}): string | null {
  return (
    opts.curatedBanner ||
    opts.vipBanner ||
    opts.profileBanner ||
    opts.entityBanner ||
    null
  );
}

function categoriesFromVipTypes(
  types: Record<string, boolean> | undefined,
  favourite: boolean,
  hint: string,
): ShowcaseCategory[] {
  const set = new Set<ShowcaseCategory>();
  if (favourite) set.add('vip');

  if (types) {
    if (types.all) {
      (
        [
          'vip',
          'athletes',
          'coaches',
          'teams',
          'testimonials',
          'populars',
          'users',
          'clubs',
        ] as ShowcaseCategory[]
      ).forEach((c) => set.add(c));
    } else {
      for (const [key, on] of Object.entries(types)) {
        if (!on) continue;
        // Last logged is driven by login date on the homepage, not a VIP checkbox.
        if (key === 'lastLogged' || key === 'vipsOfMySport') continue;
        const cat = VIP_TYPE_TO_CATEGORY[key];
        if (cat) set.add(cat);
      }
    }
  }

  if (set.size === 0) set.add(hintToCategory(hint));
  return Array.from(set);
}

function categoryMatchesFilter(
  item: ShowcaseItem,
  filter?: string | null,
): boolean {
  if (!filter || filter === 'all') return true;
  const parts = filter
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length === 0 || parts.includes('all')) return true;
  if (parts.includes('last_logged') && parts.length === 1) return true; // sorted separately
  return parts.some(
    (p) =>
      p === 'last_logged' ||
      item.categories.includes(p as ShowcaseCategory) ||
      item.category === p,
  );
}

function userTypeMatchesTab(hint: string, tab?: string | null): boolean {
  if (!tab || tab === 'all') return true;
  const h = hint.toLowerCase();
  // vip / popular / user / testimonial fold into Athletes on /references
  if (tab === 'athletes') {
    return (
      h === 'athlete' ||
      h === 'user' ||
      h === 'users' ||
      h === 'vip' ||
      h === 'popular' ||
      h === 'testimonial' ||
      h === 'last_logged' ||
      h === 'lastlogged'
    );
  }
  if (tab === 'coaches') return h === 'coach';
  if (tab === 'teams') return h === 'team';
  if (tab === 'clubs' || tab === 'gyms') return h === 'club';
  return true;
}

type UserRow = {
  id: string;
  name: string;
  username: string;
  userType: string;
  country: string | null;
  image: string | null;
  profileBanner: string | null;
  lastSeenAt: Date | null;
  settings: { adminSettings: string } | null;
  mainSports: { sport: string }[];
};

type VipBlob = NonNullable<PcuSettings['vip']>;

type EntityInfo = {
  id: string;
  kind: 'club' | 'team' | 'group' | 'coaching-group';
  name: string;
  logoUrl: string | null;
  bannerUrl: string | null;
  country: string | null;
  sport: string | null;
};

function vipFromSettings(adminSettings: string | null | undefined): VipBlob | null {
  const pcu = readPcuSettingsForScope(adminSettings, null);
  return pcu?.vip ?? null;
}

function isVipActive(vip: VipBlob): boolean {
  // Explicit off must hide; legacy rows without `enabled` stay visible if flags are set.
  return vip.enabled !== false;
}

/**
 * Homepage cannot know the visitor account type, so viewer-type VIP filters are ignored.
 * Language matching against the Movesbook main-page language is applied instead.
 * Pass `language: undefined` with `skipLanguageFilter: true` (admin lists) to show all VIP rows.
 */
function isVipVisibleForLanguage(
  vip: VipBlob,
  language?: string | null,
  skipLanguageFilter?: boolean,
): boolean {
  if (skipLanguageFilter) return true;
  const map = vip.languagesAllowed;
  if (!map) return true;
  if (map.all) return true;
  const selectedCodes = Object.entries(map)
    .filter(([key, on]) => on && key !== 'all')
    .map(([key]) => normalizeShowcaseLanguage(VIP_LANGUAGE_TO_CODE[key] || key))
    .filter(Boolean);
  if (selectedCodes.length === 0) return true; // nothing checked = unrestricted
  const wanted = normalizeShowcaseLanguage(language);
  if (!wanted) return false;
  return selectedCodes.includes(wanted);
}

function hintForEntity(entity: EntityInfo | null, vip: VipBlob, userType: string): string {
  if (entity?.kind === 'club') return 'club';
  if (entity?.kind === 'team') return 'team';
  if (entity?.kind === 'coaching-group') return 'coach';
  if (entity?.kind === 'group') return 'user';
  const types = vip.types || {};
  if (types.ourClubs || types.myClubsUsers) return 'club';
  if (types.myTeamsUsers || types.teams) return 'team';
  return mapUserTypeToHint(userType);
}

async function loadEntityInfoMap(entityIds: string[]): Promise<Map<string, EntityInfo>> {
  const unique = Array.from(new Set(entityIds.filter(Boolean)));
  const map = new Map<string, EntityInfo>();
  if (unique.length === 0) return map;

  const [clubs, teams, groups, coachingGroups] = await Promise.all([
    prisma.club.findMany({
      where: { id: { in: unique } },
      select: {
        id: true,
        name: true,
        description: true,
        location: true,
        admin: { select: { country: true } },
      },
    }),
    prisma.team.findMany({
      where: { id: { in: unique } },
      select: {
        id: true,
        name: true,
        description: true,
        sport: true,
        admin: { select: { country: true } },
      },
    }),
    prisma.group.findMany({
      where: { id: { in: unique } },
      select: { id: true, name: true, description: true },
    }),
    prisma.coachingGroup.findMany({
      where: { id: { in: unique } },
      select: { id: true, name: true, description: true },
    }),
  ]);

  for (const club of clubs) {
    map.set(club.id, {
      id: club.id,
      kind: 'club',
      name: club.name,
      logoUrl: getLogoUrlFromEntityDescription(club.description),
      bannerUrl: getBannerUrlFromEntityDescription(club.description),
      country: club.admin?.country || null,
      sport: null,
    });
  }
  for (const team of teams) {
    map.set(team.id, {
      id: team.id,
      kind: 'team',
      name: team.name,
      logoUrl: getLogoUrlFromEntityDescription(team.description),
      bannerUrl: getBannerUrlFromEntityDescription(team.description),
      country: team.admin?.country || null,
      sport: team.sport ? formatSportLabel(team.sport) : null,
    });
  }
  for (const group of groups) {
    map.set(group.id, {
      id: group.id,
      kind: 'group',
      name: group.name,
      logoUrl: getLogoUrlFromEntityDescription(group.description),
      bannerUrl: getBannerUrlFromEntityDescription(group.description),
      country: null,
      sport: null,
    });
  }
  for (const cg of coachingGroups) {
    map.set(cg.id, {
      id: cg.id,
      kind: 'coaching-group',
      name: cg.name,
      logoUrl: getLogoUrlFromEntityDescription(cg.description),
      bannerUrl: getBannerUrlFromEntityDescription(cg.description),
      country: null,
      sport: null,
    });
  }
  return map;
}

function collectEntityIdsFromUsers(users: UserRow[]): string[] {
  const ids: string[] = [];
  for (const user of users) {
    for (const scope of listPcuVipScopes(user.settings?.adminSettings)) {
      if (scope.entityId) ids.push(scope.entityId);
    }
  }
  return ids;
}

function buildFromVipScope(
  user: UserRow,
  vip: VipBlob,
  entityId: string | null,
  entity: EntityInfo | null,
  surface: ShowcaseSurface,
  sortOrder: number,
  language?: string | null,
  skipLanguageFilter?: boolean,
): ShowcaseItem | null {
  if (!isVipActive(vip)) return null;
  if (!isVipVisibleForLanguage(vip, language, skipLanguageFilter)) return null;
  if (surface === 'banner' && !vip.showInBanner) return null;
  if (surface === 'reference' && !vip.showInReferenceList) return null;
  // Orphan entity VIP (deleted club/team) must not render as the account person.
  if (entityId && !entity) return null;

  const hint = hintForEntity(entity, vip, user.userType);
  const vipName = vip.usernameEnabled && vip.username?.trim() ? vip.username.trim() : '';
  const displayName = entity
    ? vipName || entity.name
    : vipName || user.name || user.username;

  const categories = categoriesFromVipTypes(
    vip.types as Record<string, boolean> | undefined,
    Boolean(vip.favourite),
    hint,
  );
  // Entity tiles always participate in their entity tab (Our Clubs / Teams).
  if (entity?.kind === 'club') categories.push('clubs');
  if (entity?.kind === 'team') categories.push('teams');
  const uniqueCats = Array.from(new Set(categories));
  const primary = uniqueCats.includes('vip')
    ? 'vip'
    : uniqueCats[0] || hintToCategory(hint);

  const sportRaw = user.mainSports[0]?.sport ?? null;
  const sport = entity?.sport || (sportRaw ? formatSportLabel(sportRaw) : null);

  return {
    id: entityId ? `pcu:${user.id}:entity:${entityId}` : `pcu:${user.id}`,
    source: 'pcu',
    userId: user.id,
    username: user.username,
    displayName,
    userTypeHint: hint,
    category: primary,
    categories: uniqueCats,
    country: entity?.country || user.country,
    locality: null,
    sport,
    // Banner strip: photo (athlete/coach) or logo (team/club) — never personal banner.
    photoUrl: resolveBannerStripPhoto({
      hint,
      userImage: user.image,
      entityLogo: entity?.logoUrl || null,
    }),
    // Reference list: personal VIP banner only (entity banner as org fallback).
    bannerUrl: resolvePersonalBanner({
      vipBanner: vip.bannerImage,
      profileBanner: !entityId ? user.profileBanner : null,
      entityBanner: entity?.bannerUrl || null,
    }),
    linkUrl: vip.youtubeEnabled && vip.youtubeUrl?.trim() ? vip.youtubeUrl.trim() : null,
    sortOrder,
    lastSeenAt: user.lastSeenAt?.getTime() ?? 0,
    allowVisitors: {
      profile: vip.allowVisitors?.profile !== false,
      biography: vip.allowVisitors?.biography !== false,
      mail: vip.allowVisitors?.mail !== false,
    },
  };
}

/**
 * Account VIP + entity-scoped VIP tiles.
 * @param suppressAccount when curated already covers this userId, skip account tile only.
 */
function buildFromUser(
  user: UserRow,
  surface: ShowcaseSurface,
  sortOrder: number,
  entityMap: Map<string, EntityInfo>,
  opts?: {
    suppressAccount?: boolean;
    language?: string | null;
    skipLanguageFilter?: boolean;
  },
): ShowcaseItem[] {
  const scopes = listPcuVipScopes(user.settings?.adminSettings);
  const items: ShowcaseItem[] = [];
  let order = sortOrder;
  for (const { entityId, vip } of scopes) {
    if (!entityId && opts?.suppressAccount) continue;
    const entity = entityId ? entityMap.get(entityId) || null : null;
    const item = buildFromVipScope(
      user,
      vip,
      entityId,
      entity,
      surface,
      order,
      opts?.language,
      opts?.skipLanguageFilter,
    );
    if (!item) continue;
    items.push(item);
    order += 1;
  }
  return items;
}

export async function listShowcaseItems(opts: {
  surface: ShowcaseSurface;
  category?: string | null;
  tab?: string | null;
  country?: string | null;
  sport?: string | null;
  q?: string | null;
  sort?: string | null;
  viewerType?: string | null;
  language?: string | null;
}): Promise<ShowcaseItem[]> {
  const { surface } = opts;
  const curatedKindFilter =
    surface === 'banner'
      ? { OR: [{ kind: 'banner' }, { kind: 'both' }] }
      : { OR: [{ kind: 'reference' }, { kind: 'both' }] };

  const [users, curated] = await Promise.all([
    prisma.user.findMany({
      where: { settings: { isNot: null } },
      select: {
        id: true,
        name: true,
        username: true,
        userType: true,
        country: true,
        image: true,
        profileBanner: true,
        lastSeenAt: true,
        settings: { select: { adminSettings: true } },
        mainSports: {
          take: 1,
          orderBy: { order: 'asc' },
          select: { sport: true },
        },
      },
      take: 5000,
    }),
    prisma.showcaseUserEntry.findMany({
      where: { enabled: true, ...curatedKindFilter },
      include: {
        user: {
          select: {
            id: true,
            name: true,
            username: true,
            userType: true,
            country: true,
            image: true,
            profileBanner: true,
            lastSeenAt: true,
            settings: { select: { adminSettings: true } },
          },
        },
      },
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'desc' }],
    }),
  ]);

  const userRows = users as UserRow[];
  const entityMap = await loadEntityInfoMap(collectEntityIdsFromUsers(userRows));

  const byUserId = new Map<string, ShowcaseItem>();
  const items: ShowcaseItem[] = [];

  for (const entry of curated) {
    // One public tile per linked userId (first wins = best sortOrder).
    if (entry.userId && byUserId.has(entry.userId)) continue;

    const hintRaw = entry.userTypeHint || mapUserTypeToHint(entry.user?.userType);
    const hintParts = hintRaw
      .split(',')
      .map((h) => h.trim())
      .filter(Boolean);
    const primaryHint = hintParts[0] || 'athlete';
    const vip = entry.user ? vipFromSettings(entry.user.settings?.adminSettings) : null;
    const categories = categoriesFromVipTypes(
      vip?.types as Record<string, boolean> | undefined,
      Boolean(vip?.favourite) || hintParts.some((h) => h.toLowerCase() === 'vip'),
      primaryHint,
    );
    // Curated multi-hints always participate so admin-chosen types show in those tabs.
    for (const h of hintParts) categories.push(hintToCategory(h));
    const uniqueCats = Array.from(new Set(categories));

    // Prefer linked entity logo when curated tile is team/club and no explicit photo.
    let entityLogo: string | null = null;
    if (entry.userId && isOrgHint(hintRaw)) {
      for (const scope of listPcuVipScopes(entry.user?.settings?.adminSettings)) {
        if (!scope.entityId) continue;
        const ent = entityMap.get(scope.entityId);
        if (ent?.logoUrl) {
          entityLogo = ent.logoUrl;
          break;
        }
      }
    }

    const item: ShowcaseItem = {
      id: `curated:${entry.id}`,
      source: 'curated',
      userId: entry.userId,
      username: entry.user?.username ?? null,
      displayName: entry.displayName,
      userTypeHint: hintRaw,
      category: uniqueCats[0] || hintToCategory(primaryHint),
      categories: uniqueCats,
      country: entry.country || entry.user?.country || null,
      locality: entry.locality || null,
      sport: entry.sport,
      // USER BANNER: photo (athlete/coach ID5/6) or logo (team/club ID7/8) — never personal banner.
      photoUrl: resolveBannerStripPhoto({
        hint: hintRaw,
        curatedPhoto: entry.photoUrl,
        userImage: entry.user?.image || null,
        entityLogo,
      }),
      // REFERENCE LIST: always personal banner.
      bannerUrl: resolvePersonalBanner({
        curatedBanner: entry.bannerUrl,
        vipBanner: vip?.bannerImage,
        profileBanner: entry.user?.profileBanner || null,
      }),
      linkUrl: entry.linkUrl || null,
      sortOrder: entry.sortOrder,
      lastSeenAt: entry.user?.lastSeenAt?.getTime() ?? 0,
      // Curated rows: visitor actions on unless PCU VIP later overrides via account tile.
      allowVisitors: {
        profile: vip?.allowVisitors?.profile !== false,
        biography: vip?.allowVisitors?.biography !== false,
        mail: vip?.allowVisitors?.mail !== false,
      },
    };
    if (entry.userId) byUserId.set(entry.userId, item);
    items.push(item);
  }

  let order = 1000;
  for (const user of userRows) {
    const suppressAccount = byUserId.has(user.id);
    const built = buildFromUser(user, surface, order, entityMap, {
      suppressAccount,
      language: opts.language,
    });
    if (built.length === 0) continue;
    items.push(...built);
    order += built.length;
  }

  let filtered = items.filter((item) => {
    if (!categoryMatchesFilter(item, opts.category)) return false;
    if (!userTypeMatchesTab(item.userTypeHint, opts.tab)) return false;
    if (opts.country && opts.country !== 'all') {
      if ((item.country || '').toLowerCase() !== opts.country.toLowerCase()) return false;
    }
    if (opts.sport && opts.sport !== 'all') {
      if (!sportsMatch(item.sport, opts.sport)) return false;
    }
    if (opts.q?.trim()) {
      const q = opts.q.trim().toLowerCase();
      const nameHit = item.displayName.toLowerCase().includes(q);
      const userHit = (item.username || '').toLowerCase().includes(q);
      if (!nameHit && !userHit) return false;
    }
    return true;
  });

  if (opts.category === 'last_logged') {
    filtered = filtered
      .filter((i) => i.userId)
      .sort((a, b) => (b.lastSeenAt ?? 0) - (a.lastSeenAt ?? 0))
      .slice(0, 40);
  } else if (opts.sort === 'name') {
    filtered.sort((a, b) => a.displayName.localeCompare(b.displayName));
  } else {
    filtered.sort(
      (a, b) => a.sortOrder - b.sortOrder || a.displayName.localeCompare(b.displayName),
    );
  }

  return filtered;
}

export async function listAdminShowcaseEntries(kind?: 'banner' | 'reference') {
  const kindFilter = kind ? { OR: [{ kind }, { kind: 'both' }] } : {};
  const [curated, users] = await Promise.all([
    prisma.showcaseUserEntry.findMany({
      where: kindFilter,
      include: {
        user: {
          select: {
            id: true,
            name: true,
            username: true,
            userType: true,
            country: true,
            image: true,
            profileBanner: true,
            settings: { select: { adminSettings: true } },
          },
        },
      },
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'desc' }],
    }),
    prisma.user.findMany({
      where: { settings: { isNot: null } },
      select: {
        id: true,
        name: true,
        username: true,
        userType: true,
        country: true,
        image: true,
        profileBanner: true,
        lastSeenAt: true,
        settings: { select: { adminSettings: true } },
        mainSports: { take: 1, orderBy: { order: 'asc' }, select: { sport: true } },
      },
      take: 5000,
    }),
  ]);

  // Enabled curated suppresses account-level PCU only; entity VIP tiles still show.
  const curatedUserIds = new Set(
    curated.filter((c) => c.enabled && c.userId).map((c) => c.userId as string),
  );
  const userRows = users as UserRow[];
  const entityMap = await loadEntityInfoMap(collectEntityIdsFromUsers(userRows));
  const pcuRows: ShowcaseItem[] = [];
  let pcuOrder = 1000;
  for (const user of userRows) {
    const suppressAccount = curatedUserIds.has(user.id);
    const surface: ShowcaseSurface = kind === 'reference' ? 'reference' : 'banner';
    const adminOpts = { suppressAccount, skipLanguageFilter: true as const };
    if (kind === 'banner' || kind === 'reference') {
      const built = buildFromUser(user, surface, pcuOrder, entityMap, adminOpts);
      pcuRows.push(...built);
      pcuOrder += Math.max(built.length, 1);
    } else {
      const banner = buildFromUser(user, 'banner', pcuOrder, entityMap, adminOpts);
      if (banner.length > 0) {
        pcuRows.push(...banner);
        pcuOrder += banner.length;
      } else {
        const ref = buildFromUser(user, 'reference', pcuOrder, entityMap, adminOpts);
        pcuRows.push(...ref);
        pcuOrder += Math.max(ref.length, 1);
      }
    }
  }

  return {
    curated: curated.map((entry) => {
      const vip = entry.user ? vipFromSettings(entry.user.settings?.adminSettings) : null;
      const hint = entry.userTypeHint || mapUserTypeToHint(entry.user?.userType);
      let entityLogo: string | null = null;
      if (entry.userId && isOrgHint(hint)) {
        for (const scope of listPcuVipScopes(entry.user?.settings?.adminSettings)) {
          if (!scope.entityId) continue;
          const ent = entityMap.get(scope.entityId);
          if (ent?.logoUrl) {
            entityLogo = ent.logoUrl;
            break;
          }
        }
      }
      return {
        id: entry.id,
        kind: entry.kind,
        userId: entry.userId,
        displayName: entry.displayName,
        userTypeHint: entry.userTypeHint,
        photoUrl: resolveBannerStripPhoto({
          hint,
          curatedPhoto: entry.photoUrl,
          userImage: entry.user?.image || null,
          entityLogo,
        }),
        bannerUrl: resolvePersonalBanner({
          curatedBanner: entry.bannerUrl,
          vipBanner: vip?.bannerImage,
          profileBanner: entry.user?.profileBanner || null,
        }),
        country: entry.country || entry.user?.country || null,
        locality: entry.locality || null,
        linkUrl: entry.linkUrl || null,
        sport: entry.sport,
        sortOrder: entry.sortOrder,
        enabled: entry.enabled,
        username: entry.user?.username ?? null,
        source: 'curated' as const,
      };
    }),
    pcu: pcuRows,
  };
}
