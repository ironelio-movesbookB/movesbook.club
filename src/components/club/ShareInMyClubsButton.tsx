'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Building2 } from 'lucide-react';
import ShareInMyClubsModal, {
  type ClubShareChange,
  type ShareInMyClubsKind,
} from '@/components/club/ShareInMyClubsModal';
import { isClubAccountUserType } from '@/utils/dashboardRouting';

type ShareInMyClubsButtonProps = {
  kind: ShareInMyClubsKind;
  itemId: string;
  itemTitle?: string | null;
  adminUsername?: string;
  /** Compact icon button (OGP cards) vs inline icon (news tables). */
  variant?: 'compact' | 'inline';
  className?: string;
  sharedClubIds?: string[];
  onSharedChange?: (clubIds: string[]) => void;
  /** Changes made in the dialog, by club id. Called when it closes, so the list under it stays put. */
  onShareChanges?: (changes: Record<string, ClubShareChange>) => void;
  /** The parent shows the dialog itself (it survives list filtering); no dialog is rendered here. */
  onOpen?: () => void;
};

/** Club ids the item is shared to, after the given dialog changes. */
export function applyClubShareChanges(
  clubIds: string[],
  changes: Record<string, ClubShareChange>,
): string[] {
  const next = new Set(clubIds);
  for (const [clubId, change] of Object.entries(changes)) {
    if (change) next.add(clubId);
    else next.delete(clubId);
  }
  return Array.from(next);
}

export default function ShareInMyClubsButton({
  kind,
  itemId,
  itemTitle,
  adminUsername,
  variant = 'compact',
  className = '',
  sharedClubIds: sharedClubIdsProp,
  onSharedChange,
  onShareChanges,
  onOpen,
}: ShareInMyClubsButtonProps) {
  const [modalOpen, setModalOpen] = useState(false);
  const [sharedClubIds, setSharedClubIds] = useState<string[]>(sharedClubIdsProp ?? []);
  const [loading, setLoading] = useState(false);
  /** Not yet reported to the parent (the dialog is still open). */
  const pendingChangesRef = useRef<Record<string, ClubShareChange>>({});

  useEffect(() => {
    if (sharedClubIdsProp !== undefined) setSharedClubIds(sharedClubIdsProp);
  }, [sharedClubIdsProp]);

  const fetchStatus = useCallback(async () => {
    const token = localStorage.getItem('token');
    if (!token) return;
    setLoading(true);
    try {
      const res = await fetch(
        `/api/clubs/shared-news/status?kind=${kind}&ids=${encodeURIComponent(itemId)}`,
        { headers: { Authorization: `Bearer ${token}` } },
      );
      if (!res.ok) return;
      const data = (await res.json()) as { sharedByItem?: Record<string, string[]> };
      const ids = data.sharedByItem?.[itemId] ?? [];
      setSharedClubIds(ids);
      onSharedChange?.(ids);
    } finally {
      setLoading(false);
    }
  }, [kind, itemId, onSharedChange]);

  useEffect(() => {
    if (sharedClubIdsProp === undefined) {
      void fetchStatus();
    }
  }, [fetchStatus, sharedClubIdsProp]);

  const isShared = sharedClubIds.length > 0;

  const handleShareChanged = (clubId: string, change: ClubShareChange) => {
    pendingChangesRef.current[clubId] = change;
  };

  const handleClose = () => {
    setModalOpen(false);
    const changes = pendingChangesRef.current;
    if (Object.keys(changes).length === 0) return;
    pendingChangesRef.current = {};
    const ids = applyClubShareChanges(sharedClubIds, changes);
    setSharedClubIds(ids);
    onSharedChange?.(ids);
    onShareChanges?.(changes);
  };

  const baseClass =
    variant === 'compact'
      ? `inline-flex items-center justify-center rounded-md border px-2 py-1 transition-colors shrink-0 disabled:opacity-50 disabled:cursor-not-allowed ${
          isShared
            ? 'border-teal-500 bg-teal-50 text-teal-700 hover:bg-teal-100'
            : 'border-gray-200 bg-gray-50 text-gray-600 hover:bg-gray-100 hover:border-gray-300'
        }`
      : `transition-colors disabled:opacity-50 ${
          isShared ? 'text-teal-700 hover:text-teal-900' : 'text-gray-500 hover:text-teal-700'
        }`;

  return (
    <>
      <button
        type="button"
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          if (onOpen) onOpen();
          else setModalOpen(true);
        }}
        disabled={loading}
        className={`${baseClass} ${className}`}
        title={
          isShared
            ? 'Shared in My Clubs (click to manage)'
            : 'Share in My Clubs'
        }
        aria-label={
          isShared ? 'Shared in My Clubs (click to manage)' : 'Share in My Clubs'
        }
      >
        <Building2 className={variant === 'compact' ? 'w-3.5 h-3.5' : 'w-4 h-4'} />
      </button>
      {onOpen ? null : (
        <ShareInMyClubsModal
          isOpen={modalOpen}
          onClose={handleClose}
          kind={kind}
          itemId={itemId}
          itemTitle={itemTitle}
          adminUsername={adminUsername}
          onShareChanged={handleShareChanged}
        />
      )}
    </>
  );
}

export function ShareInMyClubsButtonIfClub(props: ShareInMyClubsButtonProps & {
  userType?: string | null;
}) {
  const { userType, ...rest } = props;
  if (!userType || !isClubAccountUserType(userType)) return null;
  return <ShareInMyClubsButton {...rest} />;
}
