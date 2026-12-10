'use client';

import { FormEvent, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { formatSponsorEuro } from '@/lib/club/sponsors/sponsorConstants';
import type { PublicPurchaseOffer } from '@/lib/club/sponsors/sponsorPublicPurchase';

type Step = 'contract' | 'profile' | 'payment' | 'done';

const PENDING_MODES = new Set(['pending_cheque', 'pending_bank', 'cheque']);

function selectedContractTerms(offer: PublicPurchaseOffer, choice: 1 | 2) {
  if (choice === 2) {
    return {
      durationDays: offer.contract2DurationDays,
      maxDeadlines: offer.contract2MaxDeadlines,
      everyDays: offer.contract2EveryDays,
      totalCost: offer.contract2TotalCost,
    };
  }
  return {
    durationDays: offer.contract1DurationDays,
    maxDeadlines: offer.contract1MaxDeadlines,
    everyDays: offer.contract1EveryDays,
    totalCost: offer.contract1TotalCost,
  };
}

export default function SponsorPurchaseWizard({ orgId }: { orgId: string }) {
  const [offer, setOffer] = useState<PublicPurchaseOffer | null>(null);
  const [status, setStatus] = useState<'loading' | 'ok' | 'missing'>('loading');
  const [step, setStep] = useState<Step>('contract');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [doneId, setDoneId] = useState('');
  const [reportToken, setReportToken] = useState('');

  const [profile, setProfile] = useState({
    name: '',
    businessName: '',
    contactName: '',
    email: '',
    phone: '',
    address: '',
    landingUrl: '',
  });
  const [contractChoice, setContractChoice] = useState<1 | 2>(1);
  const [startDate, setStartDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [deadlinesCount, setDeadlinesCount] = useState(1);
  const [payMode, setPayMode] = useState('pending_bank');
  const [paidAmount, setPaidAmount] = useState('');

  const terms = useMemo(
    () => (offer ? selectedContractTerms(offer, contractChoice) : null),
    [offer, contractChoice],
  );

  useEffect(() => {
    let active = true;
    void fetch(`/api/public/sponsor-kit/${encodeURIComponent(orgId)}/purchase`)
      .then(async (res) => {
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || 'Not found');
        if (!active) return;
        const next = data.offer as PublicPurchaseOffer;
        setOffer(next);
        const initial = selectedContractTerms(next, 1);
        setDeadlinesCount(Math.min(initial.maxDeadlines, 1));
        setPaidAmount(initial.totalCost > 0 ? String(initial.totalCost) : '');
        setStatus('ok');
      })
      .catch(() => {
        if (active) setStatus('missing');
      });
    return () => {
      active = false;
    };
  }, [orgId]);

  useEffect(() => {
    if (!terms) return;
    setDeadlinesCount((c) => Math.min(terms.maxDeadlines, Math.max(1, c)));
    setPaidAmount(terms.totalCost > 0 ? String(terms.totalCost) : '');
  }, [contractChoice, terms?.maxDeadlines, terms?.totalCost]);

  const installmentHint = useMemo(() => {
    if (!terms || deadlinesCount < 1) return '';
    const each = Math.round((terms.totalCost / deadlinesCount) * 100) / 100;
    return `${deadlinesCount} × ${formatSponsorEuro(each)}`;
  }, [terms, deadlinesCount]);

  if (status === 'loading') {
    return <div className="flex min-h-screen items-center justify-center text-slate-500">Loading…</div>;
  }
  if (!offer || !terms) {
    return (
      <div className="flex min-h-screen items-center justify-center text-slate-600">
        Purchase offer not available.
      </div>
    );
  }

  const selectedHtml = contractChoice === 2 ? offer.contractHtml2 : offer.contractHtml1;

  async function submit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      const pending = PENDING_MODES.has(payMode);
      const res = await fetch(`/api/public/sponsor-kit/${encodeURIComponent(orgId)}/purchase`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...profile,
          contractChoice,
          startDate,
          deadlinesCount,
          payMode,
          paidAmount: pending ? 0 : Number(paidAmount) || 0,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Could not complete the purchase');
      setDoneId(String(data.sponsorId || ''));
      setReportToken(String(data.reportToken || ''));
      setStep('done');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not complete the purchase');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="bg-gradient-to-r from-indigo-800 to-sky-700 px-5 py-8 text-white">
        <div className="mx-auto max-w-3xl">
          <Link href={`/sponsor-kit/${encodeURIComponent(orgId)}`} className="text-sm text-blue-100 hover:underline">
            ← Back to sponsorship kit
          </Link>
          <h1 className="mt-3 text-3xl font-extrabold">Purchase a sponsorship</h1>
          <p className="mt-2 text-blue-100">{offer.orgName}</p>
          {!offer.slotsAvailable ? (
            <p className="mt-3 rounded-lg bg-amber-400/20 px-3 py-2 text-sm text-amber-50">
              No free ADV slots ({offer.usedSlots}/{offer.capacity}). Ask the club to purchase more ADV spaces.
            </p>
          ) : null}
        </div>
      </header>

      <main className="mx-auto max-w-3xl space-y-6 px-5 py-8">
        <ol className="flex flex-wrap gap-2 text-sm font-semibold">
          {(
            [
              ['contract', '1. Contract'],
              ['profile', '2. Profile'],
              ['payment', '3. Payment'],
              ['done', '4. Done'],
            ] as const
          ).map(([id, label]) => (
            <li
              key={id}
              className={`rounded-full px-3 py-1 ${
                step === id ? 'bg-indigo-700 text-white' : 'bg-white text-slate-600 ring-1 ring-slate-200'
              }`}
            >
              {label}
            </li>
          ))}
        </ol>

        {error ? <div className="rounded-md bg-red-50 p-3 text-sm text-red-700">{error}</div> : null}

        {step === 'contract' ? (
          <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="text-lg font-bold">Choose a contract</h2>
            <p className="mt-1 text-sm text-slate-600">
              Total {formatSponsorEuro(terms.totalCost)} · duration {terms.durationDays} days · max {terms.maxDeadlines}{' '}
              deadlines every {terms.everyDays} days
            </p>
            <div className="mt-4 flex flex-wrap gap-3">
              {([1, 2] as const).map((n) => {
                const html = n === 1 ? offer.contractHtml1 : offer.contractHtml2;
                if (!html.trim()) return null;
                return (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setContractChoice(n)}
                    className={`rounded-lg border px-4 py-2 text-sm font-semibold ${
                      contractChoice === n
                        ? 'border-indigo-700 bg-indigo-50 text-indigo-900'
                        : 'border-slate-300 bg-white text-slate-700'
                    }`}
                  >
                    Contract {n}
                  </button>
                );
              })}
            </div>
            <div
              className="prose prose-sm mt-4 max-h-80 overflow-auto rounded-lg border border-slate-200 bg-slate-50 p-4"
              dangerouslySetInnerHTML={{ __html: selectedHtml || '<p>No contract text.</p>' }}
            />
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <label className="block text-sm">
                <span className="font-medium text-slate-700">Start date</span>
                <input
                  type="date"
                  className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                />
              </label>
              <label className="block text-sm">
                <span className="font-medium text-slate-700">Number of deadlines (≤ {terms.maxDeadlines})</span>
                <input
                  type="number"
                  min={1}
                  max={terms.maxDeadlines}
                  className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2"
                  value={deadlinesCount}
                  onChange={(e) =>
                    setDeadlinesCount(
                      Math.min(terms.maxDeadlines, Math.max(1, Math.round(Number(e.target.value)) || 1)),
                    )
                  }
                />
                <span className="mt-1 block text-xs text-slate-500">{installmentHint}</span>
              </label>
            </div>
            <div className="mt-5 flex justify-end">
              <button
                type="button"
                className="rounded-lg bg-indigo-700 px-5 py-2.5 text-sm font-bold text-white hover:bg-indigo-800 disabled:opacity-50"
                disabled={!selectedHtml.trim()}
                onClick={() => setStep('profile')}
              >
                Continue
              </button>
            </div>
          </section>
        ) : null}

        {step === 'profile' ? (
          <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="text-lg font-bold">Your profile</h2>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              {(
                [
                  ['name', 'Sponsor name *'],
                  ['businessName', 'Business name'],
                  ['contactName', 'Contact person'],
                  ['email', 'Email'],
                  ['phone', 'Phone'],
                  ['address', 'Address'],
                  ['landingUrl', 'Website'],
                ] as const
              ).map(([key, label]) => (
                <label key={key} className={`block text-sm ${key === 'address' || key === 'landingUrl' ? 'sm:col-span-2' : ''}`}>
                  <span className="font-medium text-slate-700">{label}</span>
                  <input
                    className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2"
                    value={profile[key]}
                    onChange={(e) => setProfile((p) => ({ ...p, [key]: e.target.value }))}
                    required={key === 'name'}
                  />
                </label>
              ))}
            </div>
            <div className="mt-5 flex justify-between">
              <button
                type="button"
                className="text-sm font-semibold text-slate-600 hover:underline"
                onClick={() => setStep('contract')}
              >
                Back
              </button>
              <button
                type="button"
                className="rounded-lg bg-indigo-700 px-5 py-2.5 text-sm font-bold text-white hover:bg-indigo-800 disabled:opacity-50"
                disabled={!profile.name.trim() || !offer.slotsAvailable}
                onClick={() => setStep('payment')}
              >
                Continue
              </button>
            </div>
          </section>
        ) : null}

        {step === 'payment' ? (
          <form onSubmit={submit} className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="text-lg font-bold">Payment</h2>
            <p className="mt-1 text-sm text-slate-600">
              Pending cheque / bank stay grey until the club confirms. Other modes record the paid amount now.
            </p>
            <label className="mt-4 block text-sm">
              <span className="font-medium text-slate-700">Payment method</span>
              <select
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2"
                value={payMode}
                onChange={(e) => setPayMode(e.target.value)}
              >
                <option value="pending_bank">Pending — bank transfer</option>
                <option value="pending_cheque">Pending — cheque</option>
                <option value="bank_transfer">Bank transfer (pay now)</option>
                <option value="cash">Cash</option>
                <option value="card">Card</option>
              </select>
            </label>
            {!PENDING_MODES.has(payMode) ? (
              <label className="mt-3 block text-sm">
                <span className="font-medium text-slate-700">Amount paid now (€)</span>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2"
                  value={paidAmount}
                  onChange={(e) => setPaidAmount(e.target.value)}
                />
              </label>
            ) : (
              <p className="mt-3 rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900">
                This payment will stay pending until the club confirms it.
              </p>
            )}
            <div className="mt-5 flex justify-between">
              <button
                type="button"
                className="text-sm font-semibold text-slate-600 hover:underline"
                onClick={() => setStep('profile')}
              >
                Back
              </button>
              <button
                type="submit"
                disabled={saving || !offer.slotsAvailable}
                className="rounded-lg bg-[#7d0e1f] px-5 py-2.5 text-sm font-bold text-white hover:bg-[#641018] disabled:opacity-50"
              >
                {saving ? 'Submitting…' : 'Confirm purchase'}
              </button>
            </div>
          </form>
        ) : null}

        {step === 'done' ? (
          <section className="rounded-xl border border-green-200 bg-green-50 p-6 text-center">
            <h2 className="text-xl font-extrabold text-green-900">Sponsorship request saved</h2>
            <p className="mt-2 text-sm text-green-800">
              The club will see your profile, contract, and deadlines under Sponsors of the Club.
            </p>
            {reportToken ? (
              <a
                href={`/sponsor-report/${encodeURIComponent(reportToken)}`}
                className="mt-4 inline-block text-sm font-semibold text-indigo-800 underline"
              >
                Open your sponsor report
              </a>
            ) : null}
            {doneId ? <p className="mt-2 text-xs text-slate-500">Reference: {doneId}</p> : null}
            <div className="mt-6">
              <Link
                href={`/sponsor-kit/${encodeURIComponent(orgId)}`}
                className="rounded-lg bg-indigo-700 px-5 py-2.5 text-sm font-bold text-white hover:bg-indigo-800"
              >
                Back to kit
              </Link>
            </div>
          </section>
        ) : null}
      </main>
    </div>
  );
}