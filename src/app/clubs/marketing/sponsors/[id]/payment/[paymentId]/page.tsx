'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { sponsorApi } from '@/lib/club/sponsors/sponsorClient';
import {
  formatSponsorEuro,
  type Sponsor,
  type SponsorPayment,
} from '@/lib/club/sponsors/sponsorConstants';
import { PAYMENT_TYPE_OPTIONS } from '@/lib/procedures/payModes';

type SponsorResponse = { sponsor: Sponsor };
type SettlementResponse = SponsorResponse & {
  receiptNumber?: string;
  emailSent?: boolean;
  emailError?: string;
};

function todayYmd(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

export default function SponsorDeadlinePaymentPage() {
  const params = useParams<{ id: string; paymentId: string }>();
  const router = useRouter();
  const sponsorId = String(params?.id ?? '');
  const paymentId = String(params?.paymentId ?? '');
  const [sponsor, setSponsor] = useState<Sponsor | null>(null);
  const [amount, setAmount] = useState('');
  const [paymentDate, setPaymentDate] = useState(todayYmd);
  const [payMode, setPayMode] = useState('cash');
  const [annotations, setAnnotations] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [emailError, setEmailError] = useState('');

  const payment = sponsor?.payments.find((item) => item.id === paymentId) ?? null;

  async function loadSponsor() {
    setLoading(true);
    setError('');
    try {
      const result = await sponsorApi<SponsorResponse>(`/${encodeURIComponent(sponsorId)}`);
      setSponsor(result.sponsor);
      const currentPayment = result.sponsor.payments.find((item) => item.id === paymentId);
      if (currentPayment && !currentPayment.paidAt) {
        setAmount(String(currentPayment.amount));
        setAnnotations(currentPayment.note || 'Sponsoring');
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not load sponsor payment');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadSponsor();
    // Load once for this route identity.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sponsorId, paymentId]);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!payment || !sponsor) return;
    const paidAmount = Number(amount);
    if (!Number.isFinite(paidAmount) || paidAmount <= 0 || paidAmount > payment.amount) {
      setError(`Enter an amount greater than zero and no more than ${formatSponsorEuro(payment.amount)}.`);
      return;
    }

    setSaving(true);
    setError('');
    setNotice('');
    setEmailError('');
    try {
      const result = await sponsorApi<SettlementResponse>(
        `/${encodeURIComponent(sponsorId)}/payments/${encodeURIComponent(paymentId)}`,
        {
          method: 'PATCH',
          body: JSON.stringify({
            settleMode: paidAmount >= payment.amount - 0.001 ? 'whole' : 'partial',
            paidAmount,
            payMode,
            annotations,
            paymentDate,
          }),
        },
      );
      setSponsor(result.sponsor);
      setNotice(`Payment recorded. Invoice receipt ${result.receiptNumber ?? ''} was numbered sequentially.`);
      if (result.emailSent === false) {
        setEmailError(result.emailError || 'Payment was recorded, but the receipt email could not be sent.');
      } else {
        setNotice(`Payment recorded. Invoice receipt ${result.receiptNumber ?? ''} was emailed to ${sponsor.email}.`);
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not record sponsor payment');
    } finally {
      setSaving(false);
    }
  }

  async function resendReceipt() {
    setSaving(true);
    setError('');
    setEmailError('');
    try {
      const result = await sponsorApi<{ receiptNumber: string }>(
        `/${encodeURIComponent(sponsorId)}/payments/${encodeURIComponent(paymentId)}/receipt`,
        { method: 'POST' },
      );
      setNotice(`Invoice receipt ${result.receiptNumber} was emailed to ${sponsor?.email}.`);
    } catch (cause) {
      setEmailError(cause instanceof Error ? cause.message : 'Could not resend receipt');
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <div className="p-6 text-sm text-gray-500">Loading sponsor payment…</div>;

  return (
    <main className="mx-auto w-full max-w-3xl space-y-4 p-4 md:p-6">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-teal-900/20 pb-3">
        <div>
          <p className="text-sm text-gray-500">Incoming sponsor deadline</p>
          <h1 className="text-xl font-bold text-gray-900">Record sponsor payment</h1>
        </div>
        <Link
          href="/clubs/archive_deadlines?procedureType=sponsor_advertising"
          className="rounded border border-gray-300 bg-white px-3 py-2 text-sm font-medium text-gray-800 hover:bg-gray-50"
        >
          Back to deadlines
        </Link>
      </header>

      {error && <p role="alert" className="rounded border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      {notice && <p role="status" className="rounded border border-green-200 bg-green-50 p-3 text-sm text-green-800">{notice}</p>}
      {emailError && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          <span>{emailError}</span>
          {payment?.receiptNumber && (
            <button type="button" onClick={() => void resendReceipt()} disabled={saving} className="rounded border border-amber-700 px-3 py-1.5 font-semibold hover:bg-amber-100 disabled:opacity-50">
              {saving ? 'Sending…' : 'Retry receipt email'}
            </button>
          )}
        </div>
      )}

      {!sponsor || !payment ? (
        <div className="rounded border border-gray-200 bg-gray-50 p-4 text-sm text-gray-700">
          This sponsor deadline could not be found. <Link className="text-teal-800 underline" href="/clubs/marketing/sponsors">Open sponsors</Link>.
        </div>
      ) : payment.paidAt ? (
        <section className="space-y-3 rounded border border-gray-200 bg-white p-4">
          <h2 className="font-semibold text-gray-900">{sponsor.name} — Sponsoring</h2>
          <p className="text-sm text-gray-600">Paid {formatSponsorEuro(payment.amount)} on {payment.paidAt} by {payment.operatorUsername || 'operator'}.</p>
          <p className="text-sm text-gray-600">Receipt: {payment.receiptNumber || 'Not numbered'} · {payment.receiptSentAt ? `emailed ${payment.receiptSentAt}` : 'email not confirmed'}</p>
          {payment.receiptNumber && !payment.receiptSentAt && (
            <button type="button" onClick={() => void resendReceipt()} disabled={saving} className="rounded bg-teal-800 px-3 py-2 text-sm font-semibold text-white hover:bg-teal-900 disabled:opacity-50">
              {saving ? 'Sending…' : 'Retry receipt email'}
            </button>
          )}
        </section>
      ) : (
        <>
          <section className="rounded border border-gray-200 bg-gray-50 p-4 text-sm">
            <h2 className="font-semibold text-gray-900">{sponsor.name} — {payment.note || 'Sponsoring'}</h2>
            <div className="mt-2 grid gap-2 sm:grid-cols-3">
              <p>Deadline: <strong>{payment.dueDate}</strong></p>
              <p>Amount due: <strong>{formatSponsorEuro(payment.amount)}</strong></p>
              <p>
                Receipt to: <strong>{sponsor.email || 'Email required'}</strong>
                {!sponsor.email && (
                  <Link href={`/clubs/marketing/sponsors/${encodeURIComponent(sponsorId)}`} className="ml-2 text-teal-800 underline">
                    Add sponsor email
                  </Link>
                )}
              </p>
            </div>
          </section>

          <form onSubmit={handleSubmit} className="space-y-4 rounded border border-gray-200 bg-white p-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block text-sm text-gray-700">
                Amount received (€)
                <input type="number" min="0.01" max={payment.amount} step="0.01" required value={amount} onChange={(event) => setAmount(event.target.value)} className="mt-1 h-10 w-full rounded border border-gray-300 bg-yellow-50 px-3" />
                <span className="mt-1 block text-xs text-gray-500">Partial payments are allowed, up to {formatSponsorEuro(payment.amount)}.</span>
              </label>
              <label className="block text-sm text-gray-700">
                Payment date
                <input type="date" required value={paymentDate} onChange={(event) => setPaymentDate(event.target.value)} className="mt-1 h-10 w-full rounded border border-gray-300 px-3" />
              </label>
              <label className="block text-sm text-gray-700">
                Pay mode
                <select required value={payMode} onChange={(event) => setPayMode(event.target.value)} className="mt-1 h-10 w-full rounded border border-gray-300 bg-white px-3">
                  {PAYMENT_TYPE_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                </select>
              </label>
              <label className="block text-sm text-gray-700 sm:col-span-2">
                Notes
                <textarea rows={2} value={annotations} onChange={(event) => setAnnotations(event.target.value)} className="mt-1 w-full rounded border border-gray-300 px-3 py-2" />
              </label>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-gray-100 pt-4">
              <p className="text-sm text-gray-600">An invoice-numbered receipt will be emailed to the sponsor when saved.</p>
              <button type="submit" disabled={saving || !sponsor.email} className="rounded bg-teal-800 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-900 disabled:cursor-not-allowed disabled:opacity-50">
                {saving ? 'Saving payment…' : 'Save payment and email receipt'}
              </button>
            </div>
          </form>
        </>
      )}
    </main>
  );
}
