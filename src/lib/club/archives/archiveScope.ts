/**
 * Scope convention shared by every club archive.
 *
 * Selecting a row in one archive and opening a sibling tab carries `recordId` + `memberId`
 * in the URL. The target archive then offers:
 *
 *   Member selected  → every row of that record's member (default when a member is known)
 *   All members      → the whole club
 *
 * "Record selected" was removed from the UI: it confused operators and duplicated the member
 * filter for most archives. `recordId` is still passed in the URL for payment links / sibling
 * tabs, but it is no longer a list-scope radio.
 */
export type ArchiveScope = 'record' | 'member' | 'all';

export type ArchiveScopeFilters = {
  recordId?: string;
  memberId?: string;
};

/** Query string that carries the selected row onto a sibling archive tab. */
export function archiveScopeQuery(
  recordId?: string | null,
  memberId?: string | null
): string {
  const qs = new URLSearchParams();
  if (recordId) qs.set('recordId', recordId);
  if (memberId) qs.set('memberId', memberId);
  const query = qs.toString();
  return query ? `?${query}` : '';
}

export function defaultArchiveScope(
  recordId?: string | null,
  memberId?: string | null
): ArchiveScope {
  if (memberId) return 'member';
  if (recordId) return 'member';
  return 'all';
}

/** Filters for the list endpoint: narrower scopes win, "all members" sends nothing. */
export function archiveScopeFilters(
  scope: ArchiveScope,
  recordId?: string | null,
  memberId?: string | null
): ArchiveScopeFilters {
  // Legacy 'record' scope still maps to member (or nothing) so old URL state keeps working.
  if (scope === 'record') {
    if (memberId) return { memberId };
    return {};
  }
  if (scope === 'member' && memberId) return { memberId };
  return {};
}
