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
  sport: string | null;
  photoUrl: string | null;
  bannerUrl: string | null;
  sortOrder: number;
  lastSeenAt?: number;
};

const VIP_TYPE_TO_CATEGORY: Record<string, ShowcaseCategory> = {
  vipUsers: 'vip',
  vipsOfMySport: 'vip',
  athletes: 'athletes',
  coaches: 'coaches',
  teams: 'teams',
  testimonials: 'testimonials',
  populars: 'populars',
  users: 'users',
  lastLogged: 'last_logged',
  ourClubs: 'clubs',
  myClubsUsers: 'clubs',
  myTeamsUsers: 'teams',
};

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
          'last_logged',
          'clubs',
        ] as ShowcaseCategory[]
      ).forEach((c) => set.add(c));
    } else {
      for (const [key, on] of Object.entries(types)) {
        if (!on) continue;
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
  if (filter === 'last_logged') return true; // sorted separately from all banner-eligible
  return item.categories.includes(filter as ShowcaseCategory) || item.category === filter;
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

function isVipVisibleToViewer(vip: VipBlob, viewerType?: string | null): boolean {
  const map = vip.visibleToUserTypes;
  if (!map) return true;
  if (map.all) return true;
  const selected = Object.entries(map)
    .filter(([key, on]) => on && key !== 'all')
    .map(([key]) => key);
  if (selected.length === 0) return true; // nothing checked = unrestricted
  const viewer = viewerTypeKey(viewerType);
  if (!viewer) return false; // restricted VIP hidden from anonymous / unknown
  return selected.some((key) => key === viewer || viewer.startsWith(key) || key.startsWith(viewer));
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
  viewerType?: string | null,
): ShowcaseItem | null {
  if (!isVipActive(vip)) return null;
  if (!isVipVisibleToViewer(vip, viewerType)) return null;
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
    sport,
    photoUrl: entity ? entity.logoUrl || user.image || null : user.image || null,
    bannerUrl:
      vip.bannerImage ||
      entity?.bannerUrl ||
      (!entityId ? user.profileBanner : null) ||
      null,
    sortOrder,
    lastSeenAt: user.lastSeenAt?.getTime() ?? 0,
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
  opts?: { suppressAccount?: boolean; viewerType?: string | null },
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
      opts?.viewerType,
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

    const hint = entry.userTypeHint || mapUserTypeToHint(entry.user?.userType);
    const vip = entry.user ? vipFromSettings(entry.user.settings?.adminSettings) : null;
    const categories = categoriesFromVipTypes(
      vip?.types as Record<string, boolean> | undefined,
      Boolean(vip?.favourite) || hint.toLowerCase() === 'vip',
      hint,
    );
    // Curated hint always participates so admin-chosen type shows in that tab.
    categories.push(hintToCategory(hint));
    const uniqueCats = Array.from(new Set(categories));

    const item: ShowcaseItem = {
      id: `curated:${entry.id}`,
      source: 'curated',
      userId: entry.userId,
      username: entry.user?.username ?? null,
      displayName: entry.displayName,
      userTypeHint: hint,
      category: uniqueCats[0] || hintToCategory(hint),
      categories: uniqueCats,
      country: entry.country || entry.user?.country || null,
      sport: entry.sport,
      photoUrl: entry.photoUrl || entry.user?.image || null,
      bannerUrl:
        entry.bannerUrl || vip?.bannerImage || entry.user?.profileBanner || null,
      sortOrder: entry.sortOrder,
      lastSeenAt: entry.user?.lastSeenAt?.getTime() ?? 0,
    };
    if (entry.userId) byUserId.set(entry.userId, item);
    items.push(item);
  }

  let order = 1000;
  for (const user of userRows) {
    const suppressAccount = byUserId.has(user.id);
    const built = buildFromUser(user, surface, order, entityMap, {
      suppressAccount,
      viewerType: opts.viewerType,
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
    if (kind === 'banner' || kind === 'reference') {
      const built = buildFromUser(user, surface, pcuOrder, entityMap, { suppressAccount });
      pcuRows.push(...built);
      pcuOrder += Math.max(built.length, 1);
    } else {
      const banner = buildFromUser(user, 'banner', pcuOrder, entityMap, { suppressAccount });
      if (banner.length > 0) {
        pcuRows.push(...banner);
        pcuOrder += banner.length;
      } else {
        const ref = buildFromUser(user, 'reference', pcuOrder, entityMap, { suppressAccount });
        pcuRows.push(...ref);
        pcuOrder += Math.max(ref.length, 1);
      }
    }
  }

  return {
    curated: curated.map((entry) => {
      const vip = entry.user ? vipFromSettings(entry.user.settings?.adminSettings) : null;
      return {
        id: entry.id,
        kind: entry.kind,
        userId: entry.userId,
        displayName: entry.displayName,
        userTypeHint: entry.userTypeHint,
        photoUrl: entry.photoUrl || entry.user?.image || null,
        bannerUrl: entry.bannerUrl || vip?.bannerImage || entry.user?.profileBanner || null,
        country: entry.country || entry.user?.country || null,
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
