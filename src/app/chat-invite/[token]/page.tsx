'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ExternalLink } from 'lucide-react';

type Invite = { name: string; inviterName: string; accepted: boolean };

/** Landing page of the "Send invite to chat" email. No login: the token identifies the person. */
export default function ChatInvitePage({ params }: { params: { token: string } }) {
  const endpoint = `/api/public/chat-invite/${encodeURIComponent(params.token)}`;
  const [invite, setInvite] = useState<Invite | null>(null);
  const [loading, setLoading] = useState(true);
  const [telegramAccount, setTelegramAccount] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    fetch(endpoint, { cache: 'no-store' })
      .then(async (res) => {
        const data = await res.json().catch(() => ({}));
        if (cancelled) return;
        if (res.ok) setInvite(data as Invite);
        else setError(data.error || 'Failed to load the invite');
      })
      .catch(() => {
        if (!cancelled) setError('Failed to load the invite');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [endpoint]);

  const accept = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ telegramAccount }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) setInvite((prev) => (prev ? { ...prev, accepted: true } : prev));
      else setError(data.error || 'Failed to accept the invite');
    } catch {
      setError('Failed to accept the invite');
    } finally {
      setSaving(false);
    }
  };

  return (
    <main className="flex min-h-screen items-center justify-center bg-gray-100 p-4">
      <div className="w-full max-w-md rounded-lg bg-white p-6 shadow-xl">
        <h1 className="mb-4 text-2xl font-bold text-gray-900">Movesbook chat invite</h1>
        {loading ? (
          <p className="text-sm text-gray-500">Loading…</p>
        ) : !invite ? (
          <p className="text-sm text-red-600">{error}</p>
        ) : invite.accepted ? (
          <>
            <p className="mb-4 text-sm text-gray-700">
              You are all set, {invite.name}. {invite.inviterName} can now chat with you. Log in to
              Movesbook and open the Chat panel to read and send messages.
            </p>
            <Link
              href="/"
              className="block rounded-lg bg-blue-600 px-4 py-2 text-center font-medium text-white hover:bg-blue-700"
            >
              Go to Movesbook
            </Link>
          </>
        ) : (
          <form onSubmit={(e) => void accept(e)}>
            <p className="mb-4 text-sm text-gray-700">
              Hello {invite.name}, <strong>{invite.inviterName}</strong> invites you to chat.
            </p>
            <ol className="mb-4 list-decimal space-y-2 pl-5 text-sm text-gray-700">
              <li>
                <a
                  href="https://telegram.org/apps"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-medium text-blue-600 hover:text-blue-800"
                >
                  Install Telegram <ExternalLink className="h-3 w-3" />
                </a>{' '}
                and create your account, if you do not have one.
              </li>
              <li>In Telegram, open Settings and choose a username.</li>
              <li>Type that username here and accept.</li>
            </ol>
            <label htmlFor="telegram" className="mb-2 block text-sm font-medium text-gray-700">
              Telegram username
            </label>
            <input
              id="telegram"
              type="text"
              value={telegramAccount}
              onChange={(e) => setTelegramAccount(e.target.value)}
              placeholder="@username"
              className="mb-3 w-full rounded-lg border border-gray-300 px-4 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
            {error ? <p className="mb-3 text-sm text-red-600">{error}</p> : null}
            <button
              type="submit"
              disabled={saving || !telegramAccount.trim()}
              className="w-full rounded-lg bg-blue-600 px-4 py-2 font-medium text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {saving ? 'Saving…' : 'Accept invite'}
            </button>
          </form>
        )}
      </div>
    </main>
  );
}
