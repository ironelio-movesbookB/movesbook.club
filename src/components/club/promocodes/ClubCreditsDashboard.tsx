'use client';

import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import ClubCreditDisplay from '@/components/club/promocodes/ClubCreditDisplay';
import {
  authFetch,
  type ClubCreditDisplayShape,
  type ClubPromocodeApplyRow,
  type ClubPromocodeRow,
} from '@/lib/club/promocodes/clubApiFetch';

function clubPromoteIntro(clubName: string): string {
  return `Suggest ${clubName}\nInvite friends to the club and you both benefit. When someone registers with your promocode they get a discount on their subscription, and you earn credits each time a friend — or a friend of a friend — completes registration. Share by email, WhatsApp or Telegram. If your promocode allows it, you can also create your own promocodes to grow your network.`;
}

type TabId = 'suggest' | 'invitations' | 'registered' | 'credits';

type Props = {
  clubId: string;
  clubName: string;
  memberUserId?: string;
};

const tabBtn = (active: boolean) =>
  `px-3 py-2 text-sm font-medium rounded-t-md border border-b-0 -mb-px ${
    active
      ? 'relative z-10 border-gray-200 border-b-white bg-white text-teal-800'
      : 'border-transparent bg-gray-50 text-gray-600 hover:bg-gray-100'
  }`;

export default function ClubCreditsDashboard({ clubId, clubName, memberUserId }: Props) {
  const [tab, setTab] = useState<TabId>('suggest');
  const [ledger, setLedger] = useState<ClubCreditDisplayShape | null>(null);
  const [applies, setApplies] = useState<ClubPromocodeApplyRow[]>([]);
  const [promocodes, setPromocodes] = useState<ClubPromocodeRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [receiverEmail, setReceiverEmail] = useState('');
  const [promocodeId, setPromocodeId] = useState('');
  const [locality, setLocality] = useState('');
  const [contactType, setContactType] = useState<'primary' | 'secondary'>('primary');
  const [inviteMessage, setInviteMessage] = useState('');
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState('');
  const [sendOk, setSendOk] = useState('');

  const intro = useMemo(() => clubPromoteIntro(clubName), [clubName]);

  const load = useCallback(async () => {
    if (!clubId) return;
    setLoading(true);
    setLoadError('');
    try {
      const ledgerQs = memberUserId
        ? `memberUserId=${encodeURIComponent(memberUserId)}`
        : '';
      const ledgerRes = await authFetch<{ ledger: ClubCreditDisplayShape & { raw?: unknown } }>(
        `/api/club/credits/ledger?${ledgerQs}`,
        {},
        clubId,
      );
      const L = ledgerRes.ledger;
      setLedger({
        registration: L.registration,
        membership: L.membership,
        subscription: L.subscription,
        assignedTotal: L.assignedTotal,
      });

      const promoRes = await authFetch<{ promocodes: ClubPromocodeRow[] }>(
        '/api/club/promocodes',
        {},
        clubId,
      );
      const enabled = promoRes.promocodes.filter((p) => p.enabled);
      setPromocodes(enabled);
      if (enabled[0]) setPromocodeId(enabled[0].id);

      const appliesRes = await authFetch<{ applies: ClubPromocodeApplyRow[] }>(
        '/api/club/promocodes/applies',
        {},
        clubId,
      );
      const uid = memberUserId;
      const mine = appliesRes.applies.filter(
        (a) => !uid || a.senderUserId === uid || a.secondarySenderId === uid,
      );
      setApplies(mine);
    } catch (e) {
      console.error(e);
      setLedger(null);
      setLoadError(e instanceof Error ? e.message : 'Failed to load Club Credits');
    } finally {
      setLoading(false);
    }
  }, [clubId, memberUserId]);

  useEffect(() => {
    void load();
  }, [load]);

  const invitedRows = applies.filter((a) => a.status === 'invited');
  const registeredRows = applies.filter((a) => a.status.startsWith('registered_'));

  const onSendInvite = async (e: FormEvent) => {
    e.preventDefault();
    setSendError('');
    setSendOk('');
    if (!receiverEmail.trim() || !promocodeId) {
      setSendError('Email and promocode are required.');
      return;
    }
    setSending(true);
    try {
      await authFetch<{
        emailSent?: boolean;
        joinUrl?: string | null;
      }>(
        '/api/club/promocodes/send-invite',
        {
          method: 'POST',
          body: JSON.stringify({
            clubId,
            promocodeId,
            receiverEmail: receiverEmail.trim(),
            locality: locality.trim() || null,
            contactType,
            message: inviteMessage.trim() || undefined,
          }),
        },
        clubId,
      );
      setSendOk('Invite email sent.');
      setReceiverEmail('');
      void load();
    } catch (err) {
      setSendError(err instanceof Error ? err.message : 'Send failed');
    } finally {
      setSending(false);
    }
  };

  if (!clubId) {
    return <p className="text-sm text-red-600">Select a club to view club credits.</p>;
  }

  return (
    <div className="w-full min-w-0">
      <header className="mb-3 w-full min-w-0">
        <h2 className="text-base font-semibold text-gray-900">Suggest {clubName}</h2>
        <p className="mt-0.5 text-xs font-semibold tracking-wide text-teal-800">CLUB CREDITS</p>
      </header>

      <nav className="w-full min-w-0 border-b border-gray-200" aria-label="Club Credits sections">
        <ul className="flex w-full min-w-0 flex-wrap gap-1">
          {(
            [
              ['suggest', 'Suggest'],
              ['invitations', 'Invitations'],
              ['registered', 'Registered'],
              ['credits', 'Credits'],
            ] as const
          ).map(([id, label]) => (
            <li key={id}>
              <button type="button" className={tabBtn(tab === id)} onClick={() => setTab(id)}>
                {label}
              </button>
            </li>
          ))}
        </ul>
      </nav>

      <div className="w-full min-w-0 overflow-x-auto rounded-b-lg rounded-tr-lg border border-gray-200 border-t-0 bg-white p-4">
        {loadError ? (
          <p className="mb-4 rounded border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-600">
            {loadError}
          </p>
        ) : null}

        {loading ? (
          <p className="text-sm text-gray-500">Loading…</p>
        ) : tab === 'suggest' ? (
          <MotionSuggest
            intro={intro}
            promocodes={promocodes}
            promocodeId={promocodeId}
            setPromocodeId={setPromocodeId}
            receiverEmail={receiverEmail}
            setReceiverEmail={setReceiverEmail}
            locality={locality}
            setLocality={setLocality}
            contactType={contactType}
            setContactType={setContactType}
            inviteMessage={inviteMessage}
            setInviteMessage={setInviteMessage}
            onSubmit={onSendInvite}
            sending={sending}
            sendError={sendError}
            sendOk={sendOk}
          />
        ) : tab === 'invitations' ? (
          <SimpleApplyTable
            rows={invitedRows}
            emptyLabel="No invitations yet."
            columns={['receiverEmail', 'locality', 'status', 'createdAt']}
          />
        ) : tab === 'registered' ? (
          <SimpleApplyTable
            rows={registeredRows}
            emptyLabel="No registrations yet."
            columns={['receiverEmail', 'locality', 'subscriptionLabel', 'registeredAt']}
          />
        ) : ledger ? (
          <div className="space-y-3">
            <p className="text-sm text-gray-700">Your earned credits for this club:</p>
            <ClubCreditDisplay {...ledger} />
          </div>
        ) : (
          <p className="text-sm text-gray-500">No credit ledger yet.</p>
        )}
      </div>
    </div>
  );
}

function MotionSuggest(props: {
  intro: string;
  promocodes: ClubPromocodeRow[];
  promocodeId: string;
  setPromocodeId: (v: string) => void;
  receiverEmail: string;
  setReceiverEmail: (v: string) => void;
  locality: string;
  setLocality: (v: string) => void;
  contactType: 'primary' | 'secondary';
  setContactType: (v: 'primary' | 'secondary') => void;
  inviteMessage: string;
  setInviteMessage: (v: string) => void;
  onSubmit: (e: FormEvent) => void;
  sending: boolean;
  sendError: string;
  sendOk: string;
}) {
  return (
    <div className="w-full min-w-0 space-y-4">
      <pre className="whitespace-pre-wrap rounded border border-gray-200 bg-gray-50 p-4 font-sans text-sm text-gray-700">
        {props.intro}
      </pre>
      <form onSubmit={props.onSubmit} className="grid w-full max-w-xl gap-3">
        <label className="text-sm">
          <span className="mb-1 block font-medium text-gray-700">Friend email</span>
          <input
            type="email"
            value={props.receiverEmail}
            onChange={(e) => props.setReceiverEmail(e.target.value)}
            className="w-full rounded border border-gray-300 px-3 py-2 text-sm"
            required
          />
        </label>
        <label className="text-sm">
          <span className="mb-1 block font-medium text-gray-700">Your promocode</span>
          <select
            value={props.promocodeId}
            onChange={(e) => props.setPromocodeId(e.target.value)}
            className="w-full rounded border border-gray-300 bg-white px-3 py-2 text-sm"
            disabled={props.promocodes.length === 0}
          >
            {props.promocodes.length === 0 ? (
              <option value="">No promocodes</option>
            ) : (
              props.promocodes.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.code}
                  {p.subscriptionIds ? ` · ${p.subscriptionIds}` : ''}
                </option>
              ))
            )}
          </select>
        </label>
        <label className="text-sm">
          <span className="mb-1 block font-medium text-gray-700">Contact type</span>
          <select
            value={props.contactType}
            onChange={(e) =>
              props.setContactType(e.target.value === 'secondary' ? 'secondary' : 'primary')
            }
            className="w-full rounded border border-gray-300 bg-white px-3 py-2 text-sm"
          >
            <option value="primary">Primary (direct invite)</option>
            <option value="secondary">Secondary (friend of a friend)</option>
          </select>
        </label>
        <label className="text-sm">
          <span className="mb-1 block font-medium text-gray-700">Locality</span>
          <input
            type="text"
            value={props.locality}
            onChange={(e) => props.setLocality(e.target.value)}
            className="w-full rounded border border-gray-300 px-3 py-2 text-sm"
            placeholder="City or area"
          />
        </label>
        <label className="text-sm">
          <span className="mb-1 block font-medium text-gray-700">Invite email body</span>
          <textarea
            value={props.inviteMessage}
            onChange={(e) => props.setInviteMessage(e.target.value)}
            rows={3}
            className="w-full rounded border border-gray-300 px-3 py-2 text-sm"
            placeholder="Optional — leave blank for the default invite message (EN)."
          />
        </label>
        {props.sendError ? <p className="text-sm text-red-600">{props.sendError}</p> : null}
        {props.sendOk ? <p className="text-sm text-teal-700">{props.sendOk}</p> : null}
        <button
          type="submit"
          disabled={props.sending || props.promocodes.length === 0}
          className="w-fit rounded bg-teal-700 px-4 py-2 text-sm font-medium text-white hover:bg-teal-800 disabled:opacity-50"
        >
          {props.sending ? 'Sending…' : 'Send invite'}
        </button>
      </form>
    </div>
  );
}

function SimpleApplyTable({
  rows,
  emptyLabel,
  columns,
}: {
  rows: ClubPromocodeApplyRow[];
  emptyLabel: string;
  columns: string[];
}) {
  const labels: Record<string, string> = {
    receiverEmail: 'Email',
    locality: 'Locality',
    subscriptionLabel: 'Subscription',
    status: 'Status',
    createdAt: 'Sent',
    registeredAt: 'Registered',
  };
  if (rows.length === 0) {
    return <p className="text-sm text-gray-500">{emptyLabel}</p>;
  }
  return (
    <div className="w-full min-w-0 overflow-x-auto rounded-lg border border-gray-200">
      <table className="w-full text-sm">
        <thead>
          <tr className="bg-gray-100">
            {columns.map((c) => (
              <th key={c} className="px-3 py-2 text-left font-medium text-gray-700">
                {labels[c] || c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id} className="border-t border-gray-100">
              {columns.map((c) => {
                const raw = row[c as keyof ClubPromocodeApplyRow];
                let text = raw == null ? '—' : String(raw);
                if (c === 'createdAt' || c === 'registeredAt') {
                  text = raw ? new Date(String(raw)).toLocaleDateString() : '—';
                }
                return (
                  <td key={c} className="px-3 py-2 text-gray-800">
                    {text}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
