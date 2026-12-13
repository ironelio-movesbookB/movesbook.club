import {
  editableOptionAccess,
  findAccountById,
  getCreatorContext,
  parseEditableOptions,
  type WriterIdentity,
} from './writerPolicy';

/**
 * Who may edit a Movesbook News article ("Editable Options" on the add / edit page):
 * - full:          the creator (ALWAYS), super admins (always, as for delete), the creator's Club Admin,
 *                  and the subjects of the ticked options "Movesbook admins", "Movesbook operators"
 *                  (only operators allowed to publish articles in Super Admin → Operators) and
 *                  "other registered users" (only users enabled to edit articles in their PCU);
 * - translations:  Movesbook translators when "Permit to Movesbook translators to edit in the other
 *                  languages" is ticked — only content / titles of languages other than the original;
 * - none:          everyone else.
 */
export type NewsEditAccess = 'full' | 'translations' | 'none';

export type NewsEditRow = {
  userId: string;
  editableAdmin?: string | null;
  editableOperators?: string | null;
  editableUsers?: string | null;
  editableTranslators?: string | null;
};

export const NEWS_EDIT_FORBIDDEN_ERROR = 'You are not allowed to edit this article.';

/** Edit access of an already-resolved account. `clubAdminCache` avoids repeated lookups in lists. */
export async function newsEditAccessFor(
  editor: WriterIdentity | null,
  news: NewsEditRow,
  clubAdminCache?: Map<string, string[]>,
): Promise<NewsEditAccess> {
  if (!editor) return 'none';

  // Super admins (admin panel token or their linked users_new row).
  if (editor.kind === 'super_admin') return 'full';
  if (editor.kind === 'user' && editor.superAdminId) return 'full';

  // The creator.
  if (editor.id === news.userId) return 'full';

  // The Club Admin of the creator's club(s).
  if (editor.kind === 'user') {
    let adminIds = clubAdminCache?.get(news.userId);
    if (!adminIds) {
      const creator = await getCreatorContext(news.userId);
      adminIds = creator?.clubAdmins.map((a) => a.id) ?? [];
      clubAdminCache?.set(news.userId, adminIds);
    }
    if (adminIds.includes(editor.id)) return 'full';
  }

  // Subjects ticked in Editable Options.
  return editableOptionAccess(editor, parseEditableOptions(news)) ?? 'none';
}

/** Edit access of the logged-in account (token userId) on this article. */
export async function getNewsEditAccess(editorId: string, news: NewsEditRow): Promise<NewsEditAccess> {
  return newsEditAccessFor(await findAccountById(editorId), news);
}
