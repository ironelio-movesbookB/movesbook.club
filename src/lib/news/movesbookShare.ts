/**
 * "Share in Movesbook for all" (client-safe rules).
 *
 * User News / OGP News  →  "shared and pending Global" (Super Admin)  →  Global News.
 * When the Super Admin removes a user's item (pending or already Global) it is `blocked`: its
 * author cannot share it again. Movesbook's own content is only `removed` and can be restored.
 */

export const GLOBAL_SHARE_STATUSES = ['pending', 'removed', 'blocked'] as const;
export type GlobalShareStatus = (typeof GLOBAL_SHARE_STATUSES)[number];

export type MovesbookShareKind = 'news' | 'ogp' | 'ogp-group' | 'event' | 'event-group';

/** External events (same flow, into Global Events). */
export function isEventShareKind(kind: MovesbookShareKind): boolean {
  return kind === 'event' || kind === 'event-group';
}

export type MovesbookShareFields = {
  inGlobalNews?: boolean;
  globalShareStatus?: GlobalShareStatus | null;
  /** User who asked to share it (null = put in Global directly by the Super Admin). */
  globalSharedById?: string | null;
  /** This club share was made from Movesbook Global News. */
  fromMovesbookGlobal?: boolean;
};

export type MovesbookSharePatch = Pick<
  MovesbookShareFields,
  'inGlobalNews' | 'globalShareStatus' | 'globalSharedById'
>;

/** What the user's "Share in Movesbook for all" button shows. */
export type MovesbookShareState =
  | 'idle'
  | 'pending'
  | 'global'
  /** Red: removed by the Super Admin, the author cannot share it anymore. */
  | 'blocked'
  /** Grey: it came to the club from Movesbook Global News. */
  | 'from-global'
  /** Grey: removed by Movesbook, seen by somebody who is not its author. */
  | 'unavailable';

export function parseGlobalShareStatus(value: unknown): GlobalShareStatus | null {
  return (GLOBAL_SHARE_STATUSES as readonly unknown[]).includes(value)
    ? (value as GlobalShareStatus)
    : null;
}

function isAuthorOrSharer(
  item: MovesbookShareFields,
  authorId: string | null | undefined,
  viewerId: string | null | undefined,
): boolean {
  return Boolean(viewerId && (viewerId === authorId || viewerId === item.globalSharedById));
}

export function getMovesbookShareState(
  item: MovesbookShareFields,
  authorId: string | null | undefined,
  viewerId: string | null | undefined,
): MovesbookShareState {
  const status = item.globalShareStatus ?? null;
  if (status === 'blocked' && isAuthorOrSharer(item, authorId, viewerId)) return 'blocked';
  if (item.fromMovesbookGlobal) return 'from-global';
  if (item.inGlobalNews) return 'global';
  if (status === 'pending') return 'pending';
  if (status === 'blocked' || (status === 'removed' && item.globalSharedById)) return 'unavailable';
  return 'idle';
}

/** Idle items can be shared; pending / Global ones can be withdrawn by their author or sharer. */
export function canToggleMovesbookShare(
  item: MovesbookShareFields,
  authorId: string | null | undefined,
  viewerId: string | null | undefined,
): boolean {
  const state = getMovesbookShareState(item, authorId, viewerId);
  if (state === 'idle') return true;
  return (state === 'pending' || state === 'global') && isAuthorOrSharer(item, authorId, viewerId);
}

/** Look of the Super Admin's "Share in Global News" globe. */
export type GlobalGlobeLook = {
  tone: 'on' | 'off' | 'pending' | 'removed' | 'blocked';
  title: string;
  disabled: boolean;
};

export function getGlobalGlobeLook(
  item: MovesbookShareFields,
  feedLabel = 'Global News',
): GlobalGlobeLook {
  if (item.inGlobalNews) {
    return { tone: 'on', title: `Shared in ${feedLabel} (click to remove)`, disabled: false };
  }
  switch (item.globalShareStatus) {
    case 'pending':
      return {
        tone: 'pending',
        title: `Shared by a user and pending: click to put in ${feedLabel}`,
        disabled: false,
      };
    case 'blocked':
      return {
        tone: 'blocked',
        title: `Shared by a user and removed from ${feedLabel}: it cannot be shared again`,
        disabled: true,
      };
    case 'removed':
      return {
        tone: 'removed',
        title: `Removed from ${feedLabel} (click to restore)`,
        disabled: false,
      };
    default:
      return { tone: 'off', title: `Share in ${feedLabel}`, disabled: false };
  }
}

/** Button colours for the globe on OGP cards, by tone. */
export const GLOBAL_GLOBE_CARD_CLASS: Record<GlobalGlobeLook['tone'], string> = {
  on: 'border-teal-500 bg-teal-50 text-teal-700 hover:bg-teal-100',
  off: 'border-gray-200 bg-gray-50 text-gray-600 hover:bg-gray-100 hover:border-gray-300',
  pending: 'border-amber-500 bg-amber-50 text-amber-700 hover:bg-amber-100',
  removed: 'border-blue-500 bg-blue-50 text-blue-700 hover:bg-blue-100',
  blocked: 'border-red-500 bg-red-50 text-red-600',
};

/** Asked before the Super Admin removes an item that a user shared. */
export const REMOVE_USER_SHARE_WARNING =
  "This item was shared by a user. Once you remove it, its author won't be able to share it in Movesbook again.\n\nRemove it?";
