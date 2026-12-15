'use client';

import { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Building2, Check, Loader2, X } from 'lucide-react';
import { formatMyClubsSidebarLabel } from '@/lib/club/clubSidebarLabel';

export type ShareInMyClubsKind = 'ogp' | 'ogp-group' | 'news';

/** Per-club share targets — both may be selected. */
type ShareDestinations = {
  /** Club OGP News / News feed */
  clubFeed: boolean;
  /** Also promote into Club Global News */
  global: boolean;
};

/** Defaults applied to the preferred club when the dialog opens. */
const DEFAULT_DESTINATIONS: ShareDestinations = { clubFeed: true, global: false };
/** Every other club starts unticked = "don't share in this club". */
const NO_SHARE: ShareDestinations = { clubFeed: false, global: false };

const hasAnyDestination = (d: ShareDestinations) => d.clubFeed || d.global;

function destinationLabels(kind: ShareInMyClubsKind): { club: string; global: string } {
  if (kind === 'news') return { club: 'News', global: 'Global News' };
  return { club: 'OGP News', global: 'Global News' };
}

/** Current share of this item in one of my clubs (from /api/clubs/shared-news/club-status). */
type ClubShareState = {
  /** Item actually shared (an OGP copy with the same link can have another id). */
  sharedItemId: string;
  /** null = unknown (status not loaded; only the parent's sharedClubIds said "shared"). */
  inClubGlobalNews: boolean | null;
};

function shareEndpointFor(kind: ShareInMyClubsKind, id: string): string {
  if (kind === 'ogp-group') return `/api/clubs/shared-news/ogp-group/${id}`;
  if (kind === 'ogp') return `/api/clubs/shared-news/ogp/${id}`;
  return `/api/clubs/shared-news/news/${id}`;
}

type MyClubOption = {
  id: string;
  name: string;
  sidebarLabel?: string;
  clubUsername?: string | null;
};

type ShareInMyClubsModalProps = {
  isOpen: boolean;
  onClose: () => void;
  kind: ShareInMyClubsKind;
  itemId: string;
  itemTitle?: string | null;
  adminUsername?: string;
  sharedClubIds?: string[];
  onShared?: (clubId: string) => void;
  onUnshared?: (clubId: string) => void;
  /** Global News flag changed on an existing club share ("Global News shared · Remove" / "Add"). */
  onGlobalChanged?: (clubId: string, inClubGlobalNews: boolean) => void;
  /** Pre-select club when opening (e.g. current club on Movesbook Global News). */
  preferredClubId?: string | null;
  /** Override default destinations when opening (club feed / Club Global News). */
  initialDestinations?: Partial<ShareDestinations>;
};

export default function ShareInMyClubsModal({
  isOpen,
  onClose,
  kind,
  itemId,
  itemTitle,
  adminUsername = 'username',
  sharedClubIds = [],
  onShared,
  onUnshared,
  onGlobalChanged,
  preferredClubId = null,
  initialDestinations,
}: ShareInMyClubsModalProps) {
  const [clubs, setClubs] = useState<MyClubOption[]>([]);
  const [loadingClubs, setLoadingClubs] = useState(false);
  /**
   * Per-club share targets (checkboxes). A club with nothing ticked is simply
   * not shared, so one confirmation can share in some clubs and skip others.
   */
  const [clubDestinations, setClubDestinations] = useState<Record<string, ShareDestinations>>({});
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  /** Action in progress on a shared club row: `${clubId}:feed` (remove share) or `${clubId}:global`. */
  const [busyKey, setBusyKey] = useState<string | null>(null);
  /** Share state per club, loaded from the server when the dialog opens (null = not loaded). */
  const [clubShares, setClubShares] = useState<Record<string, ClubShareState> | null>(null);

  const loadClubs = useCallback(async () => {
    const token = localStorage.getItem('token');
    if (!token) return;
    setLoadingClubs(true);
    setClubShares(null);
    const headers = { Authorization: `Bearer ${token}` };
    try {
      const [res, statusRes] = await Promise.all([
        fetch('/api/clubs/my-clubs', { headers }),
        fetch(
          `/api/clubs/shared-news/club-status?kind=${encodeURIComponent(kind)}&id=${encodeURIComponent(itemId)}`,
          { headers, cache: 'no-store' },
        ).catch(() => null),
      ]);
      if (!res.ok) throw new Error('Failed to load clubs');
      const data = (await res.json()) as { clubs?: MyClubOption[] };
      setClubs(data.clubs ?? []);
      if (statusRes?.ok) {
        const status = (await statusRes.json()) as {
          clubs?: Array<{ clubId: string; sharedItemId: string; inClubGlobalNews: boolean }>;
        };
        const next: Record<string, ClubShareState> = {};
        for (const row of status.clubs ?? []) {
          next[row.clubId] = { sharedItemId: row.sharedItemId, inClubGlobalNews: row.inClubGlobalNews };
        }
        setClubShares(next);
      }
    } catch {
      setError('Could not load your clubs.');
    } finally {
      setLoadingClubs(false);
    }
  }, [kind, itemId]);

  useEffect(() => {
    if (!isOpen) return;
    const preferred =
      preferredClubId && !sharedClubIds.includes(preferredClubId) ? preferredClubId : null;
    const dest: ShareDestinations = {
      clubFeed: initialDestinations?.clubFeed ?? DEFAULT_DESTINATIONS.clubFeed,
      global: initialDestinations?.global ?? DEFAULT_DESTINATIONS.global,
    };
    setClubDestinations(preferred ? { [preferred]: dest } : {});
    setPassword('');
    setError(null);
    setSubmitting(false);
    setBusyKey(null);
    void loadClubs();
    // Reset only when the dialog opens — not when parent re-renders share state.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, loadClubs]);

  const destLabels = destinationLabels(kind);

  const getClubDestinations = (clubId: string): ShareDestinations =>
    clubDestinations[clubId] ?? NO_SHARE;

  const toggleClubDestination = (
    clubId: string,
    key: keyof ShareDestinations,
    checked: boolean,
  ) => {
    setClubDestinations((prev) => {
      const current = prev[clubId] ?? NO_SHARE;
      return { ...prev, [clubId]: { ...current, [key]: checked } };
    });
  };

  /** Clicking the club name: tick the club feed, or clear the row if anything is ticked. */
  const toggleClubRow = (clubId: string) => {
    setClubDestinations((prev) => {
      const current = prev[clubId] ?? NO_SHARE;
      return {
        ...prev,
        [clubId]: hasAnyDestination(current) ? NO_SHARE : { ...NO_SHARE, clubFeed: true },
      };
    });
  };

  if (!isOpen) return null;

  const labelForClub = (club: MyClubOption) =>
    club.sidebarLabel || formatMyClubsSidebarLabel(club);

  /**
   * Share state of a club: from the server once loaded (also catches shares made by others
   * or of another copy of the same OGP link); until then, the parent's sharedClubIds.
   */
  const getClubShare = (clubId: string): ClubShareState | null => {
    if (clubShares) return clubShares[clubId] ?? null;
    return sharedClubIds.includes(clubId) ? { sharedItemId: itemId, inClubGlobalNews: null } : null;
  };

  const unsharedClubs = clubs.filter((c) => !getClubShare(c.id));
  /** Clubs that will receive the item on Continue. */
  const pendingClubs = unsharedClubs.filter((c) => hasAnyDestination(getClubDestinations(c.id)));
  /** Clubs explicitly left out (nothing ticked). */
  const skippedClubs = unsharedClubs.filter((c) => !hasAnyDestination(getClubDestinations(c.id)));

  const describeDestinations = (d: ShareDestinations) =>
    [d.clubFeed ? destLabels.club : null, d.global ? destLabels.global : null]
      .filter(Boolean)
      .join(' + ');

  const shareEndpoint = shareEndpointFor(kind, itemId);

  const handleShare = async () => {
    if (pendingClubs.length === 0) {
      setError(
        `Nothing to share: tick ${destLabels.club} and/or ${destLabels.global} for the clubs you want, or press Close.`,
      );
      return;
    }
    const trimmed = password.trim();
    if (!trimmed) {
      setError('Enter your admin password.');
      return;
    }

    const token = localStorage.getItem('token');
    if (!token) {
      setError('Not signed in.');
      return;
    }

    setSubmitting(true);
    setError(null);
    const succeeded: string[] = [];
    const failed: string[] = [];
    let fatalError: string | null = null;
    try {
      // Sequential: the first call validates the password; stop on 401 so a
      // wrong password does not hit the API once per club.
      for (const club of pendingClubs) {
        const destinations = getClubDestinations(club.id);
        try {
          const res = await fetch(shareEndpoint, {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${token}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              clubId: club.id,
              password: trimmed,
              // Global News is a promotion flag on the club share; selecting either/both
              // creates the share, and global sets inClubGlobalNews.
              inClubGlobalNews: destinations.global,
            }),
          });
          const data = (await res.json().catch(() => ({}))) as { error?: string };
          if (res.status === 401) {
            fatalError = data.error || 'Invalid password';
            break;
          }
          if (!res.ok) {
            failed.push(`${labelForClub(club)}: ${data.error || 'failed'}`);
            continue;
          }
          succeeded.push(club.id);
        } catch {
          failed.push(`${labelForClub(club)}: network error`);
        }
      }
    } finally {
      setSubmitting(false);
    }

    if (succeeded.length > 0) {
      // Show the new shares right away as "… shared · Remove".
      const sharedNow: Record<string, ClubShareState> = {};
      for (const id of succeeded) {
        sharedNow[id] = { sharedItemId: itemId, inClubGlobalNews: getClubDestinations(id).global };
      }
      setClubShares((prev) => ({ ...(prev ?? {}), ...sharedNow }));
      setClubDestinations((prev) => {
        const next = { ...prev };
        for (const id of succeeded) delete next[id];
        return next;
      });
    }
    if (fatalError || failed.length > 0) {
      setError(fatalError ?? `Could not share in: ${failed.join('; ')}`);
    } else {
      setPassword('');
    }
    // Notify after all requests: some parents close the dialog on the first onShared.
    for (const id of succeeded) onShared?.(id);
  };

  /** "OGP News shared · Remove": take the item out of the club (also drops its Global News flag). */
  const handleUnshare = async (clubId: string) => {
    const token = localStorage.getItem('token');
    const share = getClubShare(clubId);
    if (!token || !share) return;

    setBusyKey(`${clubId}:feed`);
    setError(null);
    try {
      const res = await fetch(
        `${shareEndpointFor(kind, share.sharedItemId)}?clubId=${encodeURIComponent(clubId)}`,
        { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } },
      );
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        setError(data.error || 'Failed to remove from club.');
        return;
      }
      setClubShares((prev) => {
        const next = { ...(prev ?? {}) };
        delete next[clubId];
        return next;
      });
      onUnshared?.(clubId);
    } catch {
      setError('Could not remove from club.');
    } finally {
      setBusyKey(null);
    }
  };

  /** "Global News shared · Remove" / "Add": toggle the club's Global News flag on the existing share. */
  const handleSetClubGlobal = async (clubId: string, inClubGlobalNews: boolean) => {
    const token = localStorage.getItem('token');
    const share = getClubShare(clubId);
    if (!token || !share) return;

    setBusyKey(`${clubId}:global`);
    setError(null);
    try {
      const res = await fetch(shareEndpointFor(kind, share.sharedItemId), {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ clubId, inClubGlobalNews }),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        setError(data.error || `Failed to update ${destLabels.global}.`);
        return;
      }
      setClubShares((prev) => ({
        ...(prev ?? {}),
        [clubId]: { sharedItemId: share.sharedItemId, inClubGlobalNews },
      }));
      onGlobalChanged?.(clubId, inClubGlobalNews);
    } catch {
      setError(`Could not update ${destLabels.global}.`);
    } finally {
      setBusyKey(null);
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[200] flex items-center justify-center bg-black/55 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="share-in-my-clubs-title"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-xl max-h-[90vh] overflow-hidden border border-gray-400 bg-[#f3f3f3] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          disabled={submitting}
          className="absolute right-3 top-3 z-10 rounded p-1 text-white/90 hover:bg-white/10 disabled:opacity-50"
          aria-label="Close"
        >
          <X className="h-5 w-5" />
        </button>

        <div
          id="share-in-my-clubs-title"
          className="bg-[#6b1020] px-4 py-2.5 pr-10 text-sm font-semibold text-white"
        >
          Share in My Clubs
        </div>

        <div className="space-y-4 overflow-y-auto p-5 max-h-[calc(90vh-3rem)]">
          {itemTitle ? (
            <p className="text-sm text-gray-700">
              Share <span className="font-medium">&quot;{itemTitle}&quot;</span> into your clubs.
              Leave a club unticked to not share in it.
            </p>
          ) : (
            <p className="text-sm text-gray-700">
              Select a club to share this{' '}
              {kind === 'ogp-group'
                ? 'OGP News group'
                : kind === 'ogp'
                  ? 'OGP News'
                  : 'News'}{' '}
              {kind === 'ogp-group' ? '' : 'article'}. Leave a club unticked to not share in it.
            </p>
          )}

          {loadingClubs ? (
            <div className="flex items-center gap-2 text-sm text-gray-600">
              <Loader2 className="h-4 w-4 animate-spin" />
              Loading your clubs…
            </div>
          ) : clubs.length === 0 ? (
            <p className="text-sm text-gray-600">
              You have no clubs yet. Create a club from the sidebar first.
            </p>
          ) : (
            <div className="max-h-56 overflow-y-auto rounded border border-gray-300 bg-white">
              {clubs.map((club) => {
                const share = getClubShare(club.id);
                const isShared = Boolean(share);
                const destinations = getClubDestinations(club.id);
                const isSelected = !isShared && hasAnyDestination(destinations);
                return (
                  <div
                    key={club.id}
                    className={`flex items-center justify-between gap-2 border-b border-gray-200 px-3 py-2.5 last:border-b-0 ${
                      isSelected ? 'bg-teal-50' : 'hover:bg-gray-50'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        if (!isShared) toggleClubRow(club.id);
                      }}
                      disabled={isShared || submitting}
                      className="flex min-w-0 flex-1 items-center gap-2 text-left disabled:cursor-default"
                    >
                      <Building2 className="h-4 w-4 shrink-0 text-teal-700" />
                      <span className="truncate text-sm text-gray-900">{labelForClub(club)}</span>
                    </button>
                    {share ? (
                      <div
                        className="flex shrink-0 flex-col items-end gap-1 text-xs"
                        title={
                          share.sharedItemId !== itemId
                            ? 'Shared as another copy of the same link'
                            : undefined
                        }
                      >
                        <span className="inline-flex items-center gap-2">
                          <span className="inline-flex items-center gap-1 font-medium text-teal-700">
                            <Check className="h-3.5 w-3.5" />
                            {destLabels.club} shared
                          </span>
                          <button
                            type="button"
                            onClick={() => void handleUnshare(club.id)}
                            disabled={busyKey !== null || submitting}
                            className="text-red-600 hover:text-red-800 disabled:opacity-50"
                          >
                            {busyKey === `${club.id}:feed` ? 'Removing…' : 'Remove'}
                          </button>
                        </span>
                        {share.inClubGlobalNews === true ? (
                          <span className="inline-flex items-center gap-2">
                            <span className="inline-flex items-center gap-1 font-medium text-teal-700">
                              <Check className="h-3.5 w-3.5" />
                              {destLabels.global} shared
                            </span>
                            <button
                              type="button"
                              onClick={() => void handleSetClubGlobal(club.id, false)}
                              disabled={busyKey !== null || submitting}
                              className="text-red-600 hover:text-red-800 disabled:opacity-50"
                            >
                              {busyKey === `${club.id}:global` ? 'Removing…' : 'Remove'}
                            </button>
                          </span>
                        ) : share.inClubGlobalNews === false ? (
                          <span className="inline-flex items-center gap-2">
                            <span className="text-gray-500">{destLabels.global} not shared</span>
                            <button
                              type="button"
                              onClick={() => void handleSetClubGlobal(club.id, true)}
                              disabled={busyKey !== null || submitting}
                              className="font-medium text-teal-700 hover:text-teal-900 disabled:opacity-50"
                            >
                              {busyKey === `${club.id}:global` ? 'Adding…' : 'Add'}
                            </button>
                          </span>
                        ) : null}
                      </div>
                    ) : (
                      <fieldset
                        className="flex shrink-0 items-center gap-3 rounded border border-gray-300 bg-gray-50 px-2.5 py-1.5"
                        onClick={(e) => e.stopPropagation()}
                        aria-label={`Share destination for ${labelForClub(club)}`}
                      >
                        <label className="inline-flex cursor-pointer items-center gap-1 text-xs text-gray-800">
                          <input
                            type="checkbox"
                            checked={destinations.clubFeed}
                            disabled={submitting}
                            onChange={(e) => {
                              toggleClubDestination(club.id, 'clubFeed', e.target.checked);
                            }}
                            className="h-3.5 w-3.5 rounded border-gray-400 accent-[#6b1020]"
                          />
                          {destLabels.club}
                        </label>
                        <label className="inline-flex cursor-pointer items-center gap-1 text-xs text-gray-800">
                          <input
                            type="checkbox"
                            checked={destinations.global}
                            disabled={submitting}
                            onChange={(e) => {
                              toggleClubDestination(club.id, 'global', e.target.checked);
                            }}
                            className="h-3.5 w-3.5 rounded border-gray-400 accent-[#6b1020]"
                          />
                          {destLabels.global}
                        </label>
                      </fieldset>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {pendingClubs.length > 0 ? (
            <div className="space-y-3 rounded border border-gray-300 bg-white p-4">
              <div className="space-y-1 text-xs text-gray-700">
                <p>
                  <span className="font-semibold">Will share in:</span>{' '}
                  {pendingClubs
                    .map((c) => `${labelForClub(c)} (${describeDestinations(getClubDestinations(c.id))})`)
                    .join(', ')}
                </p>
                {skippedClubs.length > 0 ? (
                  <p>
                    <span className="font-semibold">Not shared in:</span>{' '}
                    {skippedClubs.map((c) => labelForClub(c)).join(', ')}
                  </p>
                ) : null}
              </div>
              <p className="text-sm text-gray-700">
                Retype the password for Club Admin &lt;{adminUsername}&gt; to confirm.
              </p>
              <div>
                <label htmlFor="share-club-admin-password" className="mb-1 block text-sm text-gray-800">
                  Admin password
                </label>
                <input
                  id="share-club-admin-password"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !submitting) void handleShare();
                  }}
                  autoFocus
                  disabled={submitting}
                  className="w-full rounded border border-gray-400 bg-white px-3 py-2 text-sm disabled:opacity-60"
                  placeholder="Retype your password"
                />
              </div>
              <div className="flex justify-center gap-4 pt-1">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => void handleShare()}
                  className="flex items-center justify-center gap-2 rounded-lg border border-red-900 bg-gradient-to-b from-red-500 to-red-700 px-8 py-2.5 text-sm font-semibold text-white shadow disabled:opacity-60"
                >
                  {submitting ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Sharing…
                    </>
                  ) : (
                    'Continue'
                  )}
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => {
                    setClubDestinations({});
                    setPassword('');
                    setError(null);
                  }}
                  className="rounded-lg border border-gray-900 bg-gradient-to-b from-gray-700 to-black px-8 py-2.5 text-sm font-semibold text-white shadow disabled:opacity-60"
                >
                  Cancel
                </button>
              </div>
            </div>
          ) : null}

          {error ? <p className="text-sm text-red-600">{error}</p> : null}

          {pendingClubs.length === 0 ? (
            <div className="flex justify-end pt-1">
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg border border-gray-900 bg-gradient-to-b from-gray-700 to-black px-6 py-2 text-sm font-semibold text-white shadow"
              >
                Close
              </button>
            </div>
          ) : null}
        </div>
      </div>
    </div>,
    document.body,
  );
}
