import { prisma } from '@/lib/prisma';
import { payLanguage, type PayLanguage } from '@/lib/payments/paymentErrorCodes';

const cache = new Map<string, { lang: PayLanguage; at: number }>();
const TTL_MS = 5 * 60 * 1000;

/**
 * Preferred language of the club / team admin (owner account, User settings), used for every
 * message sent on behalf of the club: payment links, receipts, payment pages. Only English and
 * Italian are written; other languages fall back to English.
 */
export async function clubAdminLanguage(entityId: string): Promise<PayLanguage> {
  if (!entityId) return 'en';
  const hit = cache.get(entityId);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.lang;
  let lang: PayLanguage = 'en';
  try {
    const club = await prisma.club.findUnique({ where: { id: entityId }, select: { adminId: true } });
    const ownerId =
      club?.adminId ??
      (await prisma.team.findUnique({ where: { id: entityId }, select: { adminId: true } }))?.adminId ??
      null;
    if (ownerId) {
      const settings = await prisma.userSettings.findUnique({
        where: { userId: ownerId },
        select: { language: true },
      });
      lang = payLanguage(settings?.language);
    }
  } catch (error) {
    console.error('club admin language', error);
  }
  cache.set(entityId, { lang, at: Date.now() });
  return lang;
}
