/** Browser calls for the channel invites waiting for the logged-in user. */
export type PendingChannelInvite = {
  /** Empty = Movesbook channel. */
  clubId: string;
  channelName: string;
  inviterNames: string[];
};

export type PendingChannelInvites = {
  invites: PendingChannelInvite[];
  needsTelegram: boolean;
};

function userHeaders(): Record<string, string> | null {
  const token = localStorage.getItem('token');
  return token ? { Authorization: `Bearer ${token}` } : null;
}

export async function fetchPendingChannelInvites(): Promise<PendingChannelInvites | null> {
  try {
    const headers = userHeaders();
    if (!headers) return null;
    const res = await fetch('/api/chat/channel-invite', { headers, cache: 'no-store' });
    return res.ok ? ((await res.json()) as PendingChannelInvites) : null;
  } catch {
    return null; // Invites are optional: never get in the way of the page.
  }
}

/** Accepted or declined: stop showing the invites of one channel, or of all when omitted. */
export async function answerChannelInvites(clubId?: string): Promise<void> {
  try {
    const headers = userHeaders();
    if (!headers) return;
    await fetch('/api/chat/channel-invite', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify(clubId === undefined ? {} : { clubId }),
    });
  } catch {
    /* It will be shown again at the next login. */
  }
}

export function inviterLabel(names: string[]): string {
  if (names.length <= 2) return names.join(' and ');
  return `${names[0]} and ${names.length - 1} others`;
}
