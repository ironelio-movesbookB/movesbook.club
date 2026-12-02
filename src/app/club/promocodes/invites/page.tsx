'use client';

import { FormEvent, useCallback, useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import {
  authFetch,
  useClubPromoClubId,
  type ClubPromocodeApplyRow,
  type ClubPromocodeRow,
} from '@/lib/club/promocodes/clubApiFetch';

export default function ClubPromocodesInvitesPage() {
  const clubId = useClubPromoClubId();
  const [applies, setApplies] = useState<ClubPromocodeApplyRow[]>([]);
  const [promocodes, setPromocodes] = useState<ClubPromocodeRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [receiverEmail, setReceiverEmail] = useState('');
  const [promocodeId, setPromocodeId] = useState('');
  const [locality, setLocality] = useState('');
  const [inviteMessage, setInviteMessage] = useState('');
  const [sending, setSending] = useState(false);
  const [sendOk, setSendOk] = useState('');

  const load = useCallback(async () => {
    if (!clubId) {
      setLoading(false);
      setError('Select a club.');
      return;
    }
    setLoading(true);
    setError('');
    try {
      const [appliesRes, promoRes] = await Promise.all([
        authFetch<{ applies: ClubPromocodeApplyRow[] }>(
          '/api/club/promocodes/applies?status=invited',
          {},
          clubId,
        ),
        authFetch<{ promocodes: ClubPromocodeRow[] }>('/api/club/promocodes', {}, clubId),
      ]);
      setApplies(appliesRes.applies);
      const enabled = promoRes.promocodes.filter((p) => p.enabled);
      setPromocodes(enabled);
      if (enabled[0] && !promocodeId) setPromocodeId(enabled[0].id);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load invites');
      setApplies([]);
    } finally {
      setLoading(false);
    }
  }, [clubId, promocodeId]);

  useEffect(() => {
    void load();
  }, [load]);

  const onSend = async (e: FormEvent) => {
    e.preventDefault();
    if (!receiverEmail.trim() || !promocodeId) {
      setError('Email and promocode are required.');
      return;
    }
    setSending(true);
    setError('');
    setSendOk('');
    try {
      await authFetch<{ emailSent?: boolean }>(
        '/api/club/promocodes/send-invite',
        {
          method: 'POST',
          body: JSON.stringify({
            promocodeId,
            receiverEmail: receiverEmail.trim(),
            locality: locality.trim() || null,
            message: inviteMessage.trim() || undefined,
          }),
        },
        clubId,
      );
      setReceiverEmail('');
      setLocality('');
      setSendOk('Invite email sent.');
      void load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Send failed');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="w-full min-w-0">
      <h2 className="text-base font-semibold text-gray-900 mb-4">Invites sent</h2>

      <form
        onSubmit={onSend}
        className="mb-6 p-4 bg-gray-50 border border-gray-200 rounded-lg grid gap-3 sm:grid-cols-3"
      >
        <label className="text-sm sm:col-span-3 md:col-span-1">
          <span className="font-medium text-gray-700">Receiver email</span>
          <input
            type="email"
            value={receiverEmail}
            onChange={(e) => setReceiverEmail(e.target.value)}
            className="mt-1 w-full border border-gray-300 rounded px-3 py-2 text-sm"
            required
          />
        </label>
        <label className="text-sm sm:col-span-3 md:col-span-1">
          <span className="font-medium text-gray-700">Promocode</span>
          <select
            value={promocodeId}
            onChange={(e) => setPromocodeId(e.target.value)}
            className="mt-1 w-full border border-gray-300 rounded px-3 py-2 text-sm bg-white"
          >
            {promocodes.map((p) => (
              <option key={p.id} value={p.id}>
                {p.code}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm sm:col-span-3 md:col-span-1">
          <span className="font-medium text-gray-700">Locality</span>
          <input
            value={locality}
            onChange={(e) => setLocality(e.target.value)}
            className="mt-1 w-full border border-gray-300 rounded px-3 py-2 text-sm"
          />
        </label>
        <label className="text-sm sm:col-span-3">
          <span className="font-medium text-gray-700">Invite email body</span>
          <textarea
            value={inviteMessage}
            onChange={(e) => setInviteMessage(e.target.value)}
            rows={3}
            className="mt-1 w-full border border-gray-300 rounded px-3 py-2 text-sm"
            placeholder="Optional — blank uses the default invite message."
          />
        </label>
        <div className="sm:col-span-3">
          <button
            type="submit"
            disabled={sending}
            className="px-4 py-2 text-sm font-medium rounded bg-teal-700 text-white hover:bg-teal-800 disabled:opacity-50"
          >
            {sending ? 'Sending…' : 'Send invite'}
          </button>
        </div>
      </form>

      {error ? <p className="text-sm text-red-600 mb-3">{error}</p> : null}
      {sendOk ? <p className="text-sm text-teal-700 mb-3">{sendOk}</p> : null}

      {loading ? (
        <HmmLoader />
      ) : (
        <table className="w-full text-sm border border-gray-200 rounded-lg overflow-hidden">
          <thead>
            <tr className="bg-gray-100 text-left">
              <th className="px-3 py-2 font-medium text-gray-700">Email</th>
              <th className="px-3 py-2 font-medium text-gray-700">Locality</th>
              <th className="px-3 py-2 font-medium text-gray-700">Promocode</th>
              <th className="px-3 py-2 font-medium text-gray-700">Sent</th>
            </tr>
          </thead>
          <tbody>
            {applies.length === 0 ? (
              <tr>
                <td colSpan={4} className="px-3 py-6 text-center text-gray-500">
                  No pending invites.
                </td>
              </tr>
            ) : (
              applies.map((row) => (
                <tr key={row.id} className="border-t border-gray-100">
                  <td className="px-3 py-2">{row.receiverEmail || '—'}</td>
                  <td className="px-3 py-2">{row.locality || '—'}</td>
                  <td className="px-3 py-2 font-mono text-teal-900">{row.promocode?.code || '—'}</td>
                  <td className="px-3 py-2">
                    {new Date(row.createdAt).toLocaleString()}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      )}
    </div>
  );
}

function HmmLoader() {
  return (
    <div className="flex items-center gap-2 text-gray-500 text-sm py-8">
      <Loader2 className="w-4 h-4 animate-spin" />
      Loading…
    </div>
  );
}