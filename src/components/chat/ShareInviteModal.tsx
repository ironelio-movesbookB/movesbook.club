'use client';

import { useEffect, useState } from 'react';
import { Search } from 'lucide-react';

type InvitableUser = { id: string; name: string; username: string };
type InviteStatus = { status: 'sending' | 'sent' | 'error'; error?: string };

type ShareInviteModalProps = {
  channelName: string;
  clubId?: string | null;
  getAuthHeaders: () => Record<string, string>;
  onClose: () => void;
};

/** Pick existing users by name; each sees the invite inside Movesbook, so there is no link to send. */
export default function ShareInviteModal({
  channelName,
  clubId,
  getAuthHeaders,
  onClose,
}: ShareInviteModalProps) {
  const [search, setSearch] = useState('');
  const [users, setUsers] = useState<InvitableUser[]>([]);
  const [more, setMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [invites, setInvites] = useState<Record<string, InviteStatus>>({});

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    const timer = setTimeout(async () => {
      try {
        const params = new URLSearchParams(
          clubId
            ? { audience: 'club-member', clubId, forInvite: '1' }
            : { audience: 'movesbook-user' },
        );
        if (search.trim()) params.set('search', search.trim());
        const res = await fetch(`/api/chat/users?${params}`, { headers: getAuthHeaders() });
        const data = res.ok ? await res.json() : null;
        if (cancelled) return;
        setLoadError(!data);
        setUsers(data?.users ?? []);
        setMore(Boolean(data?.moreToInvite));
      } catch {
        if (!cancelled) setLoadError(true);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }, 300);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [search, clubId, getAuthHeaders]);

  const sendInvite = async (userId: string) => {
    setInvites((prev) => ({ ...prev, [userId]: { status: 'sending' } }));
    let result: InviteStatus = { status: 'error', error: 'Failed to send invite' };
    try {
      const res = await fetch('/api/chat/channel-invite', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
        body: JSON.stringify({ userId, ...(clubId ? { clubId } : {}) }),
      });
      const data = await res.json().catch(() => null);
      result = res.ok
        ? { status: 'sent' }
        : { status: 'error', error: data?.error || result.error };
    } catch (error) {
      console.error('Send channel invite:', error);
    }
    setInvites((prev) => ({ ...prev, [userId]: result }));
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/45 p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="share-invite-title"
        className="flex max-h-[80vh] w-full max-w-md flex-col rounded-md border border-[#ccc] bg-white p-4 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <h3 id="share-invite-title" className="text-base font-semibold">
          Invite to {channelName}
        </h3>
        <p className="mb-3 mt-1 text-xs text-gray-600">
          Choose who to invite. They will see the invite when they log in to Movesbook.
        </p>
        <div className="relative mb-2">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={clubId ? 'Search club members' : 'Search users'}
            aria-label={clubId ? 'Search club members' : 'Search users'}
            className="w-full rounded border border-[#ccc] py-2 pl-9 pr-3 text-sm"
            autoFocus
          />
        </div>
        <div className="min-h-[8rem] flex-1 overflow-y-auto">
          {loading && users.length === 0 ? (
            <p className="p-3 text-sm text-gray-500">Loading…</p>
          ) : loadError ? (
            <p className="p-3 text-sm text-red-600">Failed to load users. Try again.</p>
          ) : users.length === 0 ? (
            <p className="p-3 text-sm text-gray-500">No users found.</p>
          ) : (
            users.map((u) => {
              const invite = invites[u.id];
              return (
                <div key={u.id} className="flex items-center gap-3 border-b border-gray-100 py-2">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-gray-900">{u.name}</p>
                    <p className="truncate text-xs text-gray-500">{u.username}</p>
                    {invite?.error ? (
                      <p className="text-xs text-red-600">{invite.error}</p>
                    ) : null}
                  </div>
                  <button
                    type="button"
                    disabled={invite?.status === 'sending' || invite?.status === 'sent'}
                    onClick={() => void sendInvite(u.id)}
                    className="shrink-0 rounded bg-[#8b1a1a] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#6e1414] disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {invite?.status === 'sending'
                      ? 'Sending…'
                      : invite?.status === 'sent'
                        ? 'Invited'
                        : 'Invite'}
                  </button>
                </div>
              );
            })
          )}
          {more ? (
            <p className="p-2 text-xs text-gray-500">
              Not everyone is shown. Search by username to find other people.
            </p>
          ) : null}
        </div>
        <div className="mt-3 flex justify-end">
          <button
            type="button"
            className="rounded border border-[#ccc] px-3 py-1.5 text-sm hover:bg-gray-50"
            onClick={onClose}
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
