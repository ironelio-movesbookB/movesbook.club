import { prisma } from '@/lib/prisma';

/**
 * The per-language title row of the article's own language must always equal the
 * "Original Title" (news.title). Readers pick the per-language row first, lists show
 * news.title, and public language filters match on these rows — so the row is kept,
 * and kept in step, rather than removed.
 */
export async function syncOriginalLanguageTitle(
  newsId: string,
  languageId: string | null | undefined,
  title: string | null | undefined,
): Promise<void> {
  const trimmed = title?.trim();
  if (!languageId || !trimmed) return;
  await prisma.newsLanguageTitle.upsert({
    where: { newsId_languageId: { newsId, languageId } },
    create: { newsId, languageId, title: trimmed },
    update: { title: trimmed },
  });
}
