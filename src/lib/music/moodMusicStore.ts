import { prisma } from '@/lib/prisma';

export type MoodMusicRow = {
  id: number;
  title: string;
  image_url: string;
  playlistid: string;
  update_order: number;
};

const thumb = (videoId: string) => `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;

/**
 * The Mood Music sections: one YouTube playlist each (from Mood_Music_url_link.txt).
 * The thumbnail is the playlist's first video (the `v=` of its watch link).
 * Array order is the default order, before anyone drags the list.
 */
const SEED_ROWS: Array<Omit<MoodMusicRow, 'id' | 'update_order'>> = [
  {
    title: 'Christmas & Halloween atmosphere',
    playlistid: 'PLo05t3mcnxH5guWi6U7T7AyTYCmVIL8BI',
    image_url: thumb('12cMTeHHeic'),
  },
  {
    title: 'Lounge, Chillout & Bossa Nova',
    playlistid: 'PLo05t3mcnxH5rELYPGuIIQsgY3Cu-_1In',
    image_url: thumb('E2esNobLmDo'),
  },
  {
    title: 'Aquatic atmospheres with music',
    playlistid: 'PLo05t3mcnxH4KiS_oR1oXZ9sXh8bDShrE',
    image_url: thumb('dVkK36KOcqs'),
  },
  {
    title: 'Aquatic and aerial atmospheres',
    playlistid: 'PLo05t3mcnxH4J-H-G6QUVvIWldwnxYM-3',
    image_url: thumb('7Y7QaIQET0E'),
  },
  {
    title: 'Atmospheres on Coffee Radio',
    playlistid: 'PLo05t3mcnxH4SnxQkkjjFEv1coqLsoCic',
    image_url: thumb('kyvnngAEIpY'),
  },
  {
    title: 'Soft atmosphere with music',
    playlistid: 'PLo05t3mcnxH55HyGwcbsf-fP7TLRDZSjA',
    image_url: thumb('cUZbRc0lwjA'),
  },
  {
    title: 'Soft atmosphere, no music',
    playlistid: 'PLo05t3mcnxH7kQgs5cbyUJm1sFM8bPUwE',
    image_url: thumb('lJZGPbAwidk'),
  },
  {
    title: 'Landscapes & Countries',
    playlistid: 'PLo05t3mcnxH5iLij-Z0PzHsirM2NZ6qR1',
    image_url: thumb('h2VVCAP6WOc'),
  },
  {
    title: 'In planetary orbit',
    playlistid: 'PLo05t3mcnxH4N5MFbgMSz9hqHN_hVyBO7',
    image_url: thumb('TPWYQ94Ief4'),
  },
  {
    title: 'Atmosfere with Space 3D',
    playlistid: 'PLo05t3mcnxH6DUefTJe8Bkb44jvTPSz68',
    image_url: thumb('P3-lbPpxUEw'),
  },
];

let ensurePromise: Promise<void> | null = null;

export async function ensureMoodMusicTable(): Promise<void> {
  if (!ensurePromise) {
    ensurePromise = (async () => {
      await prisma.$executeRawUnsafe(`
        CREATE TABLE IF NOT EXISTS \`mood_music\` (
          \`id\` INT NOT NULL AUTO_INCREMENT,
          \`title\` VARCHAR(255) NOT NULL,
          \`image_url\` TEXT NOT NULL,
          \`playlistid\` VARCHAR(255) NOT NULL,
          \`update_order\` INT NOT NULL DEFAULT 0,
          PRIMARY KEY (\`id\`)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
      `);

      const existing = await prisma.$queryRaw<
        Array<{ title: string; image_url: string; playlistid: string }>
      >`
        SELECT title, image_url, playlistid FROM mood_music
      `;
      const existingIds = existing.map((r) => String(r.playlistid ?? '').trim());
      const seedIds = new Set(SEED_ROWS.map((r) => r.playlistid));
      const sameSections =
        existingIds.length === SEED_ROWS.length &&
        new Set(existingIds).size === existingIds.length &&
        existingIds.every((id) => seedIds.has(id));

      if (!sameSections) {
        // The list of sections changed (e.g. the old 8 legacy rows): replace it entirely.
        await prisma.$transaction([
          prisma.$executeRaw`DELETE FROM mood_music`,
          ...SEED_ROWS.map(
            (row, index) => prisma.$executeRaw`
              INSERT INTO mood_music (title, image_url, playlistid, update_order)
              VALUES (${row.title}, ${row.image_url}, ${row.playlistid}, ${index})
            `
          ),
        ]);
        return;
      }

      // Same sections: keep the users' drag order, only refresh titles / thumbnails.
      const byPlaylist = new Map(existing.map((r) => [String(r.playlistid ?? '').trim(), r]));
      for (const row of SEED_ROWS) {
        const current = byPlaylist.get(row.playlistid);
        if (current && (current.title !== row.title || current.image_url !== row.image_url)) {
          await prisma.$executeRaw`
            UPDATE mood_music
            SET title = ${row.title}, image_url = ${row.image_url}
            WHERE playlistid = ${row.playlistid}
          `;
        }
      }
    })().catch((err) => {
      ensurePromise = null;
      throw err;
    });
  }
  await ensurePromise;
}

export async function listMoodMusic(): Promise<MoodMusicRow[]> {
  await ensureMoodMusicTable();
  const rows = await prisma.$queryRaw<MoodMusicRow[]>`
    SELECT id, title, image_url, playlistid, update_order
    FROM mood_music
    ORDER BY update_order ASC, id ASC
  `;
  return rows.map((row) => ({
    id: Number(row.id),
    title: String(row.title ?? ''),
    image_url: String(row.image_url ?? ''),
    playlistid: String(row.playlistid ?? ''),
    update_order: Number(row.update_order ?? 0),
  }));
}

/** Persist drag order — `orderedIds` is the new top-to-bottom id sequence. */
export async function updateMoodMusicOrder(orderedIds: number[]): Promise<void> {
  await ensureMoodMusicTable();
  const ids = orderedIds
    .map((id) => Number(id))
    .filter((id) => Number.isInteger(id) && id > 0);
  if (ids.length === 0) return;

  await prisma.$transaction(
    ids.map(
      (id, updateOrder) =>
        prisma.$executeRaw`
          UPDATE mood_music SET update_order = ${updateOrder} WHERE id = ${id}
        `
    )
  );
}

export { moodMusicEmbedUrl } from './moodMusicEmbed';
