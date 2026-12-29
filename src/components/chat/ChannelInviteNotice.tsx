'use client';

import { useEffect, useState } from 'react';
import {
  fetchPendingChannelInvites,
  inviterLabel,
  type PendingChannelInvite,
} from '@/lib/chat/channelInvitesClient';

/** Waiting invites, shown in the "join chat" windows of users not registered for chat yet. */
export default function ChannelInviteNotice() {
  const [invites, setInvites] = useState<PendingChannelInvite[]>([]);

  useEffect(() => {
    let cancelled = false;
    void fetchPendingChannelInvites().then((data) => {
      if (!cancelled && data) setInvites(data.invites);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  if (invites.length === 0) return null;
  return (
    <div className="mb-4 space-y-1 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-gray-800">
      {invites.map((invite) => (
        <p key={invite.clubId}>
          <strong>{inviterLabel(invite.inviterNames)}</strong> invited you to{' '}
          <strong>{invite.channelName}</strong>.
        </p>
      ))}
      <p>Add your Telegram username to join.</p>
    </div>
  );
}
