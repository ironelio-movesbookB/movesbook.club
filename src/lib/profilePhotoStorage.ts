import sharp from 'sharp';
import { prisma, prismaConnect, resetPrismaClient } from '@/lib/prisma';

/* Profile and staff photos are stored in `users_new.image` as a small JPEG data URL. Server-only. */

/** Avatar display size — keep data URL well under MySQL max_allowed_packet. */
const AVATAR_MAX_EDGE = 512;
const AVATAR_JPEG_QUALITY = 82;

let imageColumnEnsured = false;

export function isClosedConnectionError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const e = error as { code?: string; message?: string };
  return (
    e.code === 'P1017' ||
    e.code === 'P1001' ||
    /Server has closed the connection/i.test(e.message || '') ||
    /Can't reach database server/i.test(e.message || '')
  );
}

/**
 * Ensure `users_new.image` can hold data URLs (like staff_accounts.imageUrl LongText).
 * DDL invalidates pooled connections — reset Prisma after ALTER.
 */
export async function ensureUserImageLongText(): Promise<void> {
  if (imageColumnEnsured) return;

  try {
    const cols = await prisma.$queryRawUnsafe<{ DATA_TYPE: string }[]>(
      `SELECT DATA_TYPE
       FROM information_schema.COLUMNS
       WHERE TABLE_SCHEMA = DATABASE()
         AND TABLE_NAME = 'users_new'
         AND COLUMN_NAME = 'image'
       LIMIT 1`,
    );
    const type = (cols[0]?.DATA_TYPE || '').toLowerCase();
    if (type && type !== 'longtext' && type !== 'mediumtext') {
      await prisma.$executeRawUnsafe(
        `ALTER TABLE \`users_new\` MODIFY COLUMN \`image\` LONGTEXT NULL`,
      );
      await resetPrismaClient();
      await prismaConnect();
    }
  } catch (e) {
    console.warn('ensureUserImageLongText:', e);
    // Any failed DDL/raw query can leave the pool dead — always reconnect once.
    await resetPrismaClient();
    await prismaConnect();
  }

  imageColumnEnsured = true;
}

/** Resize + JPEG-encode so the stored data URL stays small (no max_allowed_packet hacks). */
export async function toAvatarDataUrl(input: Buffer): Promise<string> {
  const jpeg = await sharp(input)
    .rotate()
    .resize(AVATAR_MAX_EDGE, AVATAR_MAX_EDGE, {
      fit: 'inside',
      withoutEnlargement: true,
    })
    .jpeg({ quality: AVATAR_JPEG_QUALITY, mozjpeg: true })
    .toBuffer();

  return `data:image/jpeg;base64,${jpeg.toString('base64')}`;
}
