'use client';

import { useEffect, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { MEMBER_NOTE_LOGIN_EVENT } from '@/components/club/memberProfile/MemberNotePopupHost';
import {
  answerChannelInvites,
  fetchPendingChannelInvites,
  inviterLabel,
  type PendingChannelInvites,
} from '@/lib/chat/channelInvitesClient';
import { rejoinMovesbookChannel } from './MovesbookChannel';
import TelegramJoinModal from './TelegramJoinModal';

/** Holds the login token for which the user chose "Later", so the next login shows invites again. */
const LATER_KEY = 'movesbook:channel-invites-later';
const HIDDEN_PATHS = ['/admin', '/register', '/login', '/chat-invite'];

function postponed(): boolean {
  const token = localStorage.getItem('token');
  return Boolean(token) && sessionStorage.getItem(LATER_KEY) === token;
}

/** Shows the channel invites waiting for a user when they log in. */
export default function ChannelInviteHost() {
  const pathname = usePathname() ?? '';
  const router = useRouter();
  const [pending, setPending] = useState<PendingChannelInvites | null>(null);
  const [joining, setJoining] = useState(false);
  const [telegramAccount, setTelegramAccount] = useState('');
  const [saving, setSaving] = useState(false);
  const hidden = HIDDEN_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`));

  useEffect(() => {
    if (hidden) return;
    let cancelled = false;
    const load = async () => {
      const data = postponed() ? null : await fetchPendingChannelInvites();
      if (!cancelled) setPending(data);
    };
    void load();
    const onLogin = () => void load();
    window.addEventListener(MEMBER_NOTE_LOGIN_EVENT, onLogin);
    return () => {
      cancelled = true;
      window.removeEventListener(MEMBER_NOTE_LOGIN_EVENT, onLogin);
    };
  }, [hidden, pathname]);

  const invite = pending?.invites[0];
  if (hidden || !pending || !invite) return null;

  const later = () => {
    const token = localStorage.getItem('token');
    if (token) sessionStorage.setItem(LATER_KEY, token);
    setJoining(false);
    setTelegramAccount('');
    setPending(null);
  };

  const decline = () => {
    void answerChannelInvites(invite.clubId);
    setPending({ ...pending, invites: pending.invites.slice(1) });
  };

  const openChannel = async () => {
    await answerChannelInvites(invite.clubId);
    rejoinMovesbookChannel(invite.clubId || null);
    later(); // Any other invite waits for the next login instead of covering the chat.
    const club = invite.clubId ? `&clubId=${encodeURIComponent(invite.clubId)}` : '';
    router.push(`/athlete/chat?channel=1${club}`);
  };

  const saveTelegram = async () => {
    setSaving(true);
    try {
      const res = await fetch('/api/user/telegram-account', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${localStorage.getItem('token')}`,
        },
        body: JSON.stringify({ telegramAccount: `@${telegramAccount.trim().replace(/^@+/, '')}` }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        alert(data.error || 'Failed to save Telegram account');
        return;
      }
      await openChannel();
    } catch (error) {
      console.error('Error saving Telegram account:', error);
      alert('Error saving Telegram account. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  if (joining) {
    return (
      <TelegramJoinModal
        telegramAccount={telegramAccount}
        isLoading={saving}
        onTelegramAccountChange={setTelegramAccount}
        onCancel={() => setJoining(false)}
        onConfirm={() => void saveTelegram()}
      />
    );
  }

  return (
    <div className="fixed inset-0 z-[95] flex items-center justify-center bg-black/50 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="channel-invite-title"
        className="w-full max-w-md rounded-lg bg-white p-6 shadow-xl"
      >
        <h2 id="channel-invite-title" className="mb-3 text-xl font-bold text-gray-900">
          Chat invite
        </h2>
        <p className="mb-5 text-sm text-gray-700">
          <strong>{inviterLabel(invite.inviterNames)}</strong> invited you to{' '}
          <strong>{invite.channelName}</strong>.
        </p>
        <div className="flex flex-wrap justify-end gap-2">
          <button
            type="button"
            onClick={decline}
            className="rounded-lg px-3 py-2 text-sm text-gray-600 hover:bg-gray-100"
          >
            Decline
          </button>
          <button
            type="button"
            onClick={later}
            className="rounded-lg border border-gray-300 px-3 py-2 text-sm text-gray-700 hover:bg-gray-50"
          >
            Later
          </button>
          <button
            type="button"
            onClick={() => (pending.needsTelegram ? setJoining(true) : void openChannel())}
            className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
          >
            {pending.needsTelegram ? 'Join chat' : 'Open channel'}
          </button>
        </div>
      </div>
    </div>
  );
}
