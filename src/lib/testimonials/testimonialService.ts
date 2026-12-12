import { prisma } from '@/lib/prisma';
import { listPcuVipScopes } from '@/lib/admin/userPcuSettings';
import { testimonialLangCandidates } from '@/lib/testimonials/testimonialLangs';

function hintFromUserType(userType: string | null | undefined): string {
  const t = String(userType || '').toUpperCase();
  if (t === 'COACH') return 'coach';
  if (t === 'TEAM' || t === 'TEAM_MANAGER') return 'team';
  if (t.startsWith('CLUB')) return 'club';
  return 'athlete';
}

export type TestimonialInput = {
  userId?: string | null;
  manualName: string;
  sport?: string | null;
  country?: string | null;
  referencesLabel?: string | null;
  photoUrl?: string | null;
  documentUrl?: string | null;
  messagesJson?: Record<string, string> | string;
  displayUntil?: string | Date | null;
  userType?: string;
  enabled?: boolean;
};

function parseMessages(raw: Record<string, string> | string | undefined): string {
  if (raw == null) return '{}';
  if (typeof raw === 'string') {
    try {
      JSON.parse(raw);
      return raw;
    } catch {
      return JSON.stringify({ en: raw });
    }
  }
  return JSON.stringify(raw);
}

export function pickTestimonialMessage(
  messagesJson: string,
  lang?: string | null,
): string {
  let map: Record<string, string> = {};
  try {
    map = JSON.parse(messagesJson || '{}') as Record<string, string>;
  } catch {
    map = {};
  }
  const normalized = Object.fromEntries(
    Object.entries(map).map(([k, v]) => [k.toLowerCase().replace(/_/g, '-'), v]),
  );
  for (const key of testimonialLangCandidates(lang)) {
    const val = normalized[key] ?? normalized[key.replace(/-/g, '_')];
    if (val?.trim()) return val;
  }
  if (normalized.en?.trim()) return normalized.en;
  const first = Object.values(normalized).find((v) => String(v || '').trim());
  return first || '';
}

export async function listTestimonials(filters?: {
  userType?: string | null;
  country?: string | null;
  sport?: string | null;
  q?: string | null;
  enabledOnly?: boolean;
}) {
  const where: Record<string, unknown> = {};
  if (filters?.enabledOnly) where.enabled = true;
  if (filters?.userType && filters.userType !== 'all') {
    where.userType = filters.userType;
  }
  if (filters?.country && filters.country !== 'all') {
    where.country = filters.country;
  }
  if (filters?.sport && filters.sport !== 'all') {
    where.sport = filters.sport;
  }
  if (filters?.q?.trim()) {
    const q = filters.q.trim();
    where.OR = [
      { manualName: { contains: q } },
      { user: { is: { name: { contains: q } } } },
      { user: { is: { username: { contains: q } } } },
    ];
  }
  return prisma.customerTestimonial.findMany({
    where,
    include: {
      user: { select: { id: true, username: true, name: true, image: true } },
      listItems: { select: { listId: true } },
    },
    orderBy: { updatedAt: 'desc' },
  });
}

export async function getTestimonial(id: string) {
  return prisma.customerTestimonial.findUnique({
    where: { id },
    include: {
      user: { select: { id: true, username: true, name: true, image: true } },
    },
  });
}

export async function createTestimonial(input: TestimonialInput) {
  return prisma.customerTestimonial.create({
    data: {
      userId: input.userId || null,
      manualName: input.manualName.trim(),
      sport: input.sport || null,
      country: input.country || null,
      referencesLabel: input.referencesLabel || null,
      photoUrl: input.photoUrl || null,
      documentUrl: input.documentUrl || null,
      messagesJson: parseMessages(input.messagesJson),
      displayUntil: input.displayUntil ? new Date(input.displayUntil) : null,
      userType: input.userType || 'athlete',
      enabled: input.enabled !== false,
    },
  });
}

export async function updateTestimonial(id: string, input: Partial<TestimonialInput>) {
  const data: Record<string, unknown> = {};
  if (input.userId !== undefined) data.userId = input.userId || null;
  if (input.manualName !== undefined) data.manualName = input.manualName.trim();
  if (input.sport !== undefined) data.sport = input.sport || null;
  if (input.country !== undefined) data.country = input.country || null;
  if (input.referencesLabel !== undefined) data.referencesLabel = input.referencesLabel || null;
  if (input.photoUrl !== undefined) data.photoUrl = input.photoUrl || null;
  if (input.documentUrl !== undefined) data.documentUrl = input.documentUrl || null;
  if (input.messagesJson !== undefined) data.messagesJson = parseMessages(input.messagesJson);
  if (input.displayUntil !== undefined) {
    data.displayUntil = input.displayUntil ? new Date(input.displayUntil) : null;
  }
  if (input.userType !== undefined) data.userType = input.userType;
  if (input.enabled !== undefined) data.enabled = input.enabled;
  return prisma.customerTestimonial.update({ where: { id }, data });
}

export async function deleteTestimonials(ids: string[]) {
  if (!ids.length) return { count: 0 };
  const result = await prisma.customerTestimonial.deleteMany({
    where: { id: { in: ids } },
  });
  return result;
}

export async function listTestimonialLists() {
  return prisma.testimonialList.findMany({
    include: { _count: { select: { items: true } } },
    orderBy: [{ isCurrent: 'desc' }, { updatedAt: 'desc' }],
  });
}

export async function createTestimonialList(name: string, testimonialIds: string[] = []) {
  const list = await prisma.testimonialList.create({
    data: {
      name: name.trim(),
      items: {
        create: testimonialIds.map((testimonialId, i) => ({
          testimonialId,
          sortOrder: i,
        })),
      },
    },
    include: { _count: { select: { items: true } } },
  });
  return list;
}

export async function renameTestimonialList(id: string, name: string) {
  return prisma.testimonialList.update({
    where: { id },
    data: { name: name.trim() },
  });
}

export async function deleteTestimonialList(id: string) {
  return prisma.testimonialList.delete({ where: { id } });
}

export async function setCurrentTestimonialList(id: string) {
  await prisma.$transaction([
    prisma.testimonialList.updateMany({ data: { isCurrent: false } }),
    prisma.testimonialList.update({ where: { id }, data: { isCurrent: true } }),
  ]);
  return prisma.testimonialList.findUnique({
    where: { id },
    include: { _count: { select: { items: true } } },
  });
}

export async function addTestimonialsToList(listId: string, testimonialIds: string[]) {
  const existing = await prisma.testimonialListItem.findMany({
    where: { listId },
    select: { testimonialId: true, sortOrder: true },
  });
  const have = new Set(existing.map((e) => e.testimonialId));
  let maxOrder = existing.reduce((m, e) => Math.max(m, e.sortOrder), 0);
  const toCreate = testimonialIds.filter((id) => !have.has(id));
  if (toCreate.length) {
    await prisma.testimonialListItem.createMany({
      data: toCreate.map((testimonialId) => ({
        listId,
        testimonialId,
        sortOrder: ++maxOrder,
      })),
    });
  }
  return prisma.testimonialList.findUnique({
    where: { id: listId },
    include: { _count: { select: { items: true } } },
  });
}

export async function replaceTestimonialListItems(listId: string, testimonialIds: string[]) {
  await prisma.$transaction([
    prisma.testimonialListItem.deleteMany({ where: { listId } }),
    prisma.testimonialListItem.createMany({
      data: testimonialIds.map((testimonialId, i) => ({
        listId,
        testimonialId,
        sortOrder: i,
      })),
    }),
  ]);
  return prisma.testimonialList.findUnique({
    where: { id: listId },
    include: { _count: { select: { items: true } } },
  });
}

export async function getCurrentListTestimonials(opts?: {
  lang?: string | null;
  userType?: string | null;
  country?: string | null;
  random?: boolean;
}) {
  const current = await prisma.testimonialList.findFirst({
    where: { isCurrent: true },
    include: {
      items: {
        orderBy: { sortOrder: 'asc' },
        include: {
          testimonial: {
            include: {
              user: { select: { id: true, name: true, image: true } },
            },
          },
        },
      },
    },
  });
  if (!current) return { list: null, items: [] as ReturnType<typeof mapPublicItem>[] };

  const now = Date.now();
  let rows = current.items
    .map((i) => i.testimonial)
    .filter((t) => t.enabled)
    .filter((t) => !t.displayUntil || t.displayUntil.getTime() >= now);

  if (opts?.userType && opts.userType !== 'all') {
    rows = rows.filter((t) => t.userType === opts.userType);
  }
  if (opts?.country && opts.country !== 'all') {
    rows = rows.filter(
      (t) => (t.country || '').toLowerCase() === opts.country!.toLowerCase(),
    );
  }

  if (opts?.random) {
    rows = [...rows].sort(() => Math.random() - 0.5);
  }

  return {
    list: { id: current.id, name: current.name },
    items: rows.map((t) => mapPublicItem(t, opts?.lang)),
  };
}

function mapPublicItem(
  t: {
    id: string;
    manualName: string;
    sport: string | null;
    country: string | null;
    referencesLabel: string | null;
    photoUrl: string | null;
    messagesJson: string;
    userType: string;
    user: { id: string; name: string; image: string | null } | null;
  },
  lang?: string | null,
) {
  return {
    id: t.id,
    name: t.manualName || t.user?.name || 'User',
    sport: t.sport,
    country: t.country,
    referencesLabel: t.referencesLabel,
    photoUrl: t.photoUrl || t.user?.image || null,
    userType: t.userType,
    message: pickTestimonialMessage(t.messagesJson, lang),
  };
}

export type PcuTestimonialCandidate = {
  userId: string;
  displayName: string;
  username: string | null;
  photoUrl: string | null;
  country: string | null;
  userType: string;
  alreadyImported: boolean;
};

/** Users whose PCU VIP types include Testimonials (dual source with manual entries). */
export async function listPcuTestimonialCandidates(): Promise<PcuTestimonialCandidate[]> {
  const [users, existing] = await Promise.all([
    prisma.user.findMany({
      where: { settings: { isNot: null } },
      select: {
        id: true,
        name: true,
        username: true,
        image: true,
        country: true,
        userType: true,
        settings: { select: { adminSettings: true } },
      },
      take: 5000,
    }),
    prisma.customerTestimonial.findMany({
      where: { userId: { not: null } },
      select: { userId: true },
    }),
  ]);
  const imported = new Set(
    existing.map((e) => e.userId).filter((id): id is string => Boolean(id)),
  );

  const out: PcuTestimonialCandidate[] = [];
  for (const user of users) {
    const scopes = listPcuVipScopes(user.settings?.adminSettings);
    let hit = false;
    let displayName = user.name || user.username;
    for (const { vip } of scopes) {
      if (vip?.enabled === false) continue;
      const types = (vip?.types || {}) as Record<string, boolean>;
      if (!types.testimonials && !types.all) continue;
      hit = true;
      if (vip.usernameEnabled && vip.username?.trim()) {
        displayName = vip.username.trim();
      }
      break;
    }
    if (!hit) continue;
    out.push({
      userId: user.id,
      displayName,
      username: user.username,
      photoUrl: user.image,
      country: user.country,
      userType: hintFromUserType(user.userType),
      alreadyImported: imported.has(user.id),
    });
  }
  out.sort((a, b) => a.displayName.localeCompare(b.displayName));
  return out;
}

/** Create CustomerTestimonial rows from PCU VIP users (skip already linked). */
export async function importTestimonialsFromPcu(userIds: string[]) {
  const unique = Array.from(new Set(userIds.map(String).filter(Boolean)));
  if (!unique.length) return { created: [] as Awaited<ReturnType<typeof createTestimonial>>[] };

  const users = await prisma.user.findMany({
    where: { id: { in: unique } },
    select: {
      id: true,
      name: true,
      username: true,
      image: true,
      country: true,
      userType: true,
    },
  });
  const existing = await prisma.customerTestimonial.findMany({
    where: { userId: { in: unique } },
    select: { userId: true },
  });
  const have = new Set(existing.map((e) => e.userId).filter(Boolean));
  const created = [];
  for (const user of users) {
    if (have.has(user.id)) continue;
    const entry = await createTestimonial({
      userId: user.id,
      manualName: user.name || user.username || 'User',
      country: user.country,
      photoUrl: user.image,
      userType: hintFromUserType(user.userType),
      messagesJson: {},
      enabled: true,
    });
    created.push(entry);
  }
  return { created };
}
