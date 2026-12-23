import { NextRequest, NextResponse } from 'next/server';
import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';

/**
 * Club scope for the Music section (My Club → Music for the club).
 *
 * The same Music UI (Music Tracked = MyMusicPanel, OG Music panel = MusicOGPPanel) and the same
 * /api/music routes are used; `?clubId=` switches a request to that club's music:
 * - club admin + club staff: add / edit / delete (manage),
 * - club members: read only,
 * - personal / global music never includes club music.
 *
 * Columns / tables are ensured at runtime with raw SQL (works before `prisma db push` and with a
 * stale Prisma client); they match schema.prisma so `db push` keeps them.
 */

export type MusicClubTable = 'music_ogp_articles' | 'music_ogp_groups' | 'music_typed_articles';
const CLUB_TABLES: MusicClubTable[] = ['music_ogp_articles', 'music_ogp_groups', 'music_typed_articles'];

export type ClubMusicAccess = { clubExists: boolean; canView: boolean; canManage: boolean };

export type MusicScope =
  | { kind: 'personal' }
  | { kind: 'club'; clubId: string; canManage: boolean };

let ensurePromise: Promise<void> | null = null;

/** Adds `clubId` to the music tables and creates club_music_topics / club_music_settings. */
export function ensureMusicClubSchema(): Promise<void> {
  if (!ensurePromise) {
    ensurePromise = (async () => {
      const existing = await prisma.$queryRaw<{ TABLE_NAME: string }[]>`
        SELECT TABLE_NAME FROM information_schema.COLUMNS
        WHERE TABLE_SCHEMA = DATABASE() AND COLUMN_NAME = 'clubId'
          AND TABLE_NAME IN (${Prisma.join(CLUB_TABLES)})
      `;
      const have = new Set(existing.map((r) => r.TABLE_NAME));
      for (const table of CLUB_TABLES) {
        if (have.has(table)) continue;
        await prisma.$executeRawUnsafe(
          `ALTER TABLE \`${table}\`
             ADD COLUMN \`clubId\` VARCHAR(191) NULL,
             ADD INDEX \`${table}_clubId_idx\` (\`clubId\`),
             ADD CONSTRAINT \`${table}_clubId_fkey\` FOREIGN KEY (\`clubId\`)
               REFERENCES \`clubs_new\` (\`id\`) ON DELETE CASCADE ON UPDATE CASCADE`
        );
      }
      // Groups of OG Music (always playlists): "Put in my favourites" + musical genre.
      const groupCols = await prisma.$queryRaw<{ COLUMN_NAME: string }[]>`
        SELECT COLUMN_NAME FROM information_schema.COLUMNS
        WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'music_ogp_groups'
          AND COLUMN_NAME IN ('isFavourite', 'genre')
      `;
      const haveGroupCols = new Set(groupCols.map((c) => c.COLUMN_NAME));
      if (!haveGroupCols.has('isFavourite')) {
        await prisma.$executeRawUnsafe(
          'ALTER TABLE `music_ogp_groups` ADD COLUMN `isFavourite` BOOLEAN NOT NULL DEFAULT false'
        );
      }
      if (!haveGroupCols.has('genre')) {
        await prisma.$executeRawUnsafe(
          'ALTER TABLE `music_ogp_groups` ADD COLUMN `genre` VARCHAR(191) NULL'
        );
      }
      await prisma.$executeRawUnsafe(`
        CREATE TABLE IF NOT EXISTS \`club_music_topics\` (
          \`id\` VARCHAR(191) NOT NULL,
          \`clubId\` VARCHAR(191) NOT NULL,
          \`name\` VARCHAR(191) NOT NULL,
          \`displayOrder\` INT NOT NULL DEFAULT 0,
          \`createdById\` VARCHAR(191) NOT NULL,
          \`createdAt\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
          PRIMARY KEY (\`id\`),
          UNIQUE INDEX \`club_music_topics_clubId_name_key\` (\`clubId\`, \`name\`),
          CONSTRAINT \`club_music_topics_clubId_fkey\` FOREIGN KEY (\`clubId\`)
            REFERENCES \`clubs_new\` (\`id\`) ON DELETE CASCADE ON UPDATE CASCADE
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
      `);
      await prisma.$executeRawUnsafe(`
        CREATE TABLE IF NOT EXISTS \`club_music_settings\` (
          \`clubId\` VARCHAR(191) NOT NULL,
          \`topicOrder\` TEXT NULL,
          \`topicGenreOrder\` TEXT NULL,
          \`hiddenTopics\` TEXT NULL,
          \`hiddenGenres\` TEXT NULL,
          PRIMARY KEY (\`clubId\`),
          CONSTRAINT \`club_music_settings_clubId_fkey\` FOREIGN KEY (\`clubId\`)
            REFERENCES \`clubs_new\` (\`id\`) ON DELETE CASCADE ON UPDATE CASCADE
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
      `);
    })().catch((err) => {
      ensurePromise = null;
      throw err;
    });
  }
  return ensurePromise;
}

/** Club admin (clubs_new.adminId) or club staff → manage; club member → view. */
export async function getClubMusicAccess(userId: string, clubId: string): Promise<ClubMusicAccess> {
  const club = await prisma.club.findUnique({ where: { id: clubId }, select: { adminId: true } });
  if (!club) return { clubExists: false, canView: false, canManage: false };
  if (club.adminId === userId) return { clubExists: true, canView: true, canManage: true };
  const [staff, member] = await Promise.all([
    prisma.clubStaff.findFirst({ where: { clubId, userId }, select: { id: true } }),
    prisma.clubMember.findFirst({ where: { clubId, memberId: userId }, select: { id: true } }),
  ]);
  const canManage = Boolean(staff);
  return { clubExists: true, canView: canManage || Boolean(member), canManage };
}

/** Reads `?clubId=`; without it the request is personal (unchanged behaviour). */
export async function resolveMusicScope(
  request: NextRequest,
  userId: string,
  opts?: { requireManage?: boolean }
): Promise<MusicScope | NextResponse> {
  const clubId = request.nextUrl.searchParams.get('clubId')?.trim();
  if (!clubId) return { kind: 'personal' };
  await ensureMusicClubSchema();
  const access = await getClubMusicAccess(userId, clubId);
  if (!access.clubExists) return NextResponse.json({ error: 'Club not found' }, { status: 404 });
  if (!access.canView) return NextResponse.json({ error: 'Access denied' }, { status: 403 });
  if (opts?.requireManage && !access.canManage) {
    return NextResponse.json(
      { error: 'Only the club admin and staff can change the music of the club' },
      { status: 403 }
    );
  }
  return { kind: 'club', clubId, canManage: access.canManage };
}

/** Ids of rows that belong to one club. */
export async function clubRowIds(table: MusicClubTable, clubId: string): Promise<string[]> {
  await ensureMusicClubSchema();
  const rows = await prisma.$queryRawUnsafe<{ id: string }[]>(
    `SELECT id FROM \`${table}\` WHERE clubId = ?`,
    clubId
  );
  return rows.map((r) => r.id);
}

/** Ids of rows that belong to any club (excluded from personal / global music). */
export async function anyClubRowIds(table: MusicClubTable): Promise<string[]> {
  await ensureMusicClubSchema();
  const rows = await prisma.$queryRawUnsafe<{ id: string }[]>(
    `SELECT id FROM \`${table}\` WHERE clubId IS NOT NULL`
  );
  return rows.map((r) => r.id);
}

/**
 * Tags a just-created row as the club's music. If that fails the row is deleted again, so club
 * music never ends up in the creator's personal music (the request then fails with a 500).
 */
export async function setRowClubId(table: MusicClubTable, id: string, clubId: string): Promise<void> {
  try {
    await ensureMusicClubSchema();
    await prisma.$executeRawUnsafe(`UPDATE \`${table}\` SET clubId = ? WHERE id = ?`, clubId, id);
  } catch (err) {
    await prisma.$executeRawUnsafe(`DELETE FROM \`${table}\` WHERE id = ?`, id).catch(() => undefined);
    throw err;
  }
}

export async function getRowClubId(table: MusicClubTable, id: string): Promise<string | null> {
  await ensureMusicClubSchema();
  const rows = await prisma.$queryRawUnsafe<{ clubId: string | null }[]>(
    `SELECT clubId FROM \`${table}\` WHERE id = ? LIMIT 1`,
    id
  );
  return rows[0]?.clubId ?? null;
}

/** True when the row belongs to a club the user manages (admin / staff). */
export async function canManageClubRow(
  table: MusicClubTable,
  id: string,
  userId: string
): Promise<boolean> {
  const clubId = await getRowClubId(table, id);
  if (!clubId) return false;
  const access = await getClubMusicAccess(userId, clubId);
  return access.canManage;
}

// —— Club topics (mirror of user_music_topics, scoped to a club) ——

export type ClubMusicTopicRow = { id: string; name: string; displayOrder: number };

export async function listClubMusicTopics(clubId: string): Promise<ClubMusicTopicRow[]> {
  await ensureMusicClubSchema();
  const rows = await prisma.$queryRaw<{ id: string; name: string; displayOrder: number | bigint }[]>`
    SELECT id, name, displayOrder FROM club_music_topics
    WHERE clubId = ${clubId} ORDER BY name ASC, displayOrder ASC
  `;
  return rows.map((r) => ({ id: r.id, name: r.name, displayOrder: Number(r.displayOrder) }));
}

export async function createClubMusicTopic(
  clubId: string,
  userId: string,
  name: string
): Promise<ClubMusicTopicRow | 'exists'> {
  await ensureMusicClubSchema();
  const dup = await prisma.$queryRaw<{ id: string }[]>`
    SELECT id FROM club_music_topics WHERE clubId = ${clubId} AND name = ${name} LIMIT 1
  `;
  if (dup.length > 0) return 'exists';
  const countRows = await prisma.$queryRaw<{ n: number | bigint }[]>`
    SELECT COUNT(*) AS n FROM club_music_topics WHERE clubId = ${clubId}
  `;
  const displayOrder = Number(countRows[0]?.n ?? 0);
  const id = crypto.randomUUID();
  await prisma.$executeRaw`
    INSERT INTO club_music_topics (id, clubId, name, displayOrder, createdById)
    VALUES (${id}, ${clubId}, ${name}, ${displayOrder}, ${userId})
  `;
  return { id, name, displayOrder };
}

export async function getClubMusicTopic(
  id: string
): Promise<{ id: string; clubId: string; name: string; displayOrder: number } | null> {
  await ensureMusicClubSchema();
  const rows = await prisma.$queryRaw<
    { id: string; clubId: string; name: string; displayOrder: number | bigint }[]
  >`SELECT id, clubId, name, displayOrder FROM club_music_topics WHERE id = ${id} LIMIT 1`;
  const r = rows[0];
  return r ? { ...r, displayOrder: Number(r.displayOrder) } : null;
}

/** Rename a club topic and move the club's music to the new topic name. */
export async function renameClubMusicTopic(
  topic: { id: string; clubId: string; name: string },
  name: string
): Promise<'exists' | 'ok'> {
  const dup = await prisma.$queryRaw<{ id: string }[]>`
    SELECT id FROM club_music_topics WHERE clubId = ${topic.clubId} AND name = ${name} AND id <> ${topic.id} LIMIT 1
  `;
  if (dup.length > 0) return 'exists';
  await prisma.$executeRaw`UPDATE club_music_topics SET name = ${name} WHERE id = ${topic.id}`;
  await prisma.$executeRaw`
    UPDATE music_ogp_articles SET topic = ${name} WHERE clubId = ${topic.clubId} AND topic = ${topic.name}
  `;
  await prisma.$executeRaw`
    UPDATE music_ogp_groups SET topic = ${name} WHERE clubId = ${topic.clubId} AND topic = ${topic.name}
  `;
  return 'ok';
}

export async function deleteClubMusicTopic(id: string): Promise<void> {
  await prisma.$executeRaw`DELETE FROM club_music_topics WHERE id = ${id}`;
}

// —— Club topic order / hidden topics (mirror of user_settings music* columns) ——

export type ClubMusicSettings = {
  order: string[];
  genreOrder: Record<string, string[]>;
  hiddenTopics: string[];
  hiddenGenres: Record<string, string[]>;
};

function parseJson<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export async function readClubMusicSettings(clubId: string): Promise<ClubMusicSettings> {
  await ensureMusicClubSchema();
  const rows = await prisma.$queryRaw<
    {
      topicOrder: string | null;
      topicGenreOrder: string | null;
      hiddenTopics: string | null;
      hiddenGenres: string | null;
    }[]
  >`SELECT topicOrder, topicGenreOrder, hiddenTopics, hiddenGenres FROM club_music_settings WHERE clubId = ${clubId} LIMIT 1`;
  const r = rows[0];
  return {
    order: parseJson<string[]>(r?.topicOrder, []),
    genreOrder: parseJson<Record<string, string[]>>(r?.topicGenreOrder, {}),
    hiddenTopics: parseJson<string[]>(r?.hiddenTopics, []),
    hiddenGenres: parseJson<Record<string, string[]>>(r?.hiddenGenres, {}),
  };
}

export async function writeClubMusicSettings(clubId: string, s: ClubMusicSettings): Promise<void> {
  await ensureMusicClubSchema();
  const order = JSON.stringify(s.order);
  const genreOrder = JSON.stringify(s.genreOrder);
  const hiddenTopics = JSON.stringify(s.hiddenTopics);
  const hiddenGenres = JSON.stringify(s.hiddenGenres);
  await prisma.$executeRaw`
    INSERT INTO club_music_settings (clubId, topicOrder, topicGenreOrder, hiddenTopics, hiddenGenres)
    VALUES (${clubId}, ${order}, ${genreOrder}, ${hiddenTopics}, ${hiddenGenres})
    ON DUPLICATE KEY UPDATE topicOrder = VALUES(topicOrder), topicGenreOrder = VALUES(topicGenreOrder),
      hiddenTopics = VALUES(hiddenTopics), hiddenGenres = VALUES(hiddenGenres)
  `;
}

export type MusicGroupExtras = { isFavourite: boolean; genre: string | null };

/** Group ids → favourite + genre (raw SQL: the columns may be newer than the Prisma client). */
export async function readMusicGroupExtras(ids: string[]): Promise<Map<string, MusicGroupExtras>> {
  const out = new Map<string, MusicGroupExtras>();
  if (ids.length === 0) return out;
  await ensureMusicClubSchema();
  const rows = await prisma.$queryRaw<{ id: string; isFavourite: number | boolean; genre: string | null }[]>`
    SELECT id, isFavourite, genre FROM music_ogp_groups WHERE id IN (${Prisma.join(ids)})
  `;
  for (const r of rows) {
    out.set(r.id, {
      isFavourite: r.isFavourite === true || Number(r.isFavourite) === 1,
      genre: r.genre?.trim() || null,
    });
  }
  return out;
}

export async function setMusicGroupFavourite(id: string, isFavourite: boolean): Promise<void> {
  await ensureMusicClubSchema();
  await prisma.$executeRaw`UPDATE music_ogp_groups SET isFavourite = ${isFavourite} WHERE id = ${id}`;
}

/** Musical genre of a group; empty → null. Kept within the VARCHAR(191) column. */
export function normalizeMusicGenreInput(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim().slice(0, 191) : null;
}

export async function setMusicGroupGenre(id: string, genre: string | null): Promise<void> {
  await ensureMusicClubSchema();
  await prisma.$executeRaw`UPDATE music_ogp_groups SET genre = ${genre} WHERE id = ${id}`;
}
