'use client';

import { useEffect, useState } from 'react';
import { Globe } from 'lucide-react';
import {
  canToggleMovesbookShare,
  getMovesbookShareState,
  isEventShareKind,
  type MovesbookShareFields,
  type MovesbookShareKind,
  type MovesbookSharePatch,
  type MovesbookShareState,
} from '@/lib/news/movesbookShare';

type MovesbookShareButtonProps = {
  kind: MovesbookShareKind;
  itemId: string;
  /** Current share fields of the item (from the list API). */
  item: MovesbookShareFields;
  authorId?: string | null;
  viewerId?: string | null;
  onChanged?: (patch: MovesbookSharePatch) => void;
  /** Compact matches OGP card actions; overlay sits on news card thumbnails. */
  variant?: 'compact' | 'overlay';
};

const STATE_TITLE: Record<MovesbookShareState, string> = {
  idle: 'Share in Movesbook for all',
  pending: 'Shared in Movesbook for all, waiting for Movesbook approval (click to remove)',
  global: 'Shared in Movesbook for all (click to remove)',
  blocked: 'Removed by Movesbook: it cannot be shared in Movesbook anymore',
  'from-global': 'It comes from Movesbook Global News: it cannot be shared in Movesbook again',
  unavailable: 'Removed by Movesbook: it cannot be shared in Movesbook',
};

/** External events: title and visible label of the "Share on Movesbook" button. */
const EVENT_STATE_TEXT: Record<MovesbookShareState, { title: string; label: string }> = {
  idle: {
    title: 'Share on Movesbook: the Movesbook Staff decides whether to put it in Global',
    label: 'Share on Movesbook',
  },
  pending: {
    title: 'Shared on Movesbook, waiting for the Movesbook Staff (click to remove)',
    label: 'Pending on Movesbook',
  },
  global: { title: 'In Movesbook Global Events (click to remove)', label: 'In Movesbook Global' },
  blocked: {
    title: 'Removed by Movesbook: it cannot be shared on Movesbook anymore',
    label: 'Removed by Movesbook',
  },
  'from-global': { title: 'It comes from Movesbook Global Events', label: 'In Movesbook Global' },
  unavailable: { title: 'Removed by Movesbook', label: 'Removed by Movesbook' },
};

const GREYED_CLASS = 'border-gray-300 bg-gray-200 text-gray-400 cursor-not-allowed';
const SHARED_CLASS = 'border-teal-500 bg-teal-50 text-teal-700';

const STATE_CLASS: Record<MovesbookShareState, string> = {
  idle: 'border-gray-200 bg-gray-50 text-gray-600 hover:bg-gray-100 hover:border-gray-300',
  pending: `${SHARED_CLASS} enabled:hover:bg-teal-100`,
  global: `${SHARED_CLASS} enabled:hover:bg-teal-100`,
  blocked: 'border-red-500 bg-red-50 text-red-600 cursor-not-allowed',
  'from-global': GREYED_CLASS,
  unavailable: GREYED_CLASS,
};

/**
 * "Share in Movesbook for all" (News) / "Share on Movesbook" (external events): sends a user's item
 * to the Super Admin ("shared and pending Global"), who decides whether to put it in Global.
 */
export default function MovesbookShareButton({
  kind,
  itemId,
  item,
  authorId = null,
  viewerId = null,
  onChanged,
  variant = 'compact',
}: MovesbookShareButtonProps) {
  const [loading, setLoading] = useState(false);
  /** Result of the last click, until the parent passes the new values. */
  const [patch, setPatch] = useState<MovesbookSharePatch | null>(null);

  useEffect(() => {
    setPatch(null);
  }, [itemId, item.inGlobalNews, item.globalShareStatus, item.globalSharedById]);

  const current: MovesbookShareFields = { ...item, ...patch };
  const state = getMovesbookShareState(current, authorId, viewerId);
  const canToggle = canToggleMovesbookShare(current, authorId, viewerId);
  const isEvent = isEventShareKind(kind);
  const feedLabel = isEvent ? 'Movesbook Global Events' : 'Movesbook Global News';
  const title =
    state === 'global' && !canToggle
      ? `Already in ${feedLabel}`
      : isEvent
        ? EVENT_STATE_TEXT[state].title
        : STATE_TITLE[state];

  const handleClick = async () => {
    const token = localStorage.getItem('token');
    if (!token) return;
    if (
      state === 'global' &&
      !window.confirm(`Remove this item from ${feedLabel} for all the users?`)
    ) {
      return;
    }
    setLoading(true);
    try {
      const res = await fetch('/api/news/movesbook-share', {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ kind, id: itemId, shared: state === 'idle' }),
      });
      const data = (await res.json().catch(() => ({}))) as MovesbookSharePatch & { error?: string };
      if (!res.ok) throw new Error(data.error || 'Could not update the share in Movesbook');
      const next: MovesbookSharePatch = {
        inGlobalNews: data.inGlobalNews === true,
        globalShareStatus: data.globalShareStatus ?? null,
        globalSharedById: data.globalSharedById ?? null,
      };
      setPatch(next);
      onChanged?.(next);
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Could not update the share in Movesbook');
    } finally {
      setLoading(false);
    }
  };

  return (
    <button
      type="button"
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        void handleClick();
      }}
      disabled={loading || !canToggle}
      className={`inline-flex shrink-0 items-center justify-center rounded-md border transition-colors ${
        variant === 'overlay' ? 'p-1.5 shadow-sm' : 'px-2 py-1'
      } ${loading ? 'opacity-50' : ''} ${STATE_CLASS[state]}`}
      title={title}
      aria-label={title}
    >
      <Globe className={variant === 'overlay' ? 'h-4 w-4' : 'h-3.5 w-3.5'} />
      {isEvent ? (
        <span className="ml-1 whitespace-nowrap text-[11px] font-medium">
          {EVENT_STATE_TEXT[state].label}
        </span>
      ) : null}
    </button>
  );
}
