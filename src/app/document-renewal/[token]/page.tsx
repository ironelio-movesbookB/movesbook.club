'use client';

import { FormEvent, useEffect, useState } from 'react';
import { useParams } from 'next/navigation';

type Info = {
  clubName: string;
  memberName: string;
  documentLabel: string;
  dueBy: string;
  daysLeft: number;
  membershipPaymentOnly: boolean;
};

export default function DocumentRenewalPage() {
  const params = useParams();
  const token = String(params?.token || '');
  const [info, setInfo] = useState<Info | null>(null);
  const [error, setError] = useState('');
  const [ok, setOk] = useState('');
  const [busy, setBusy] = useState(false);
  const [file, setFile] = useState<File | null>(null);

  useEffect(() => {
    if (!token) return;
    setError('');
    void fetch(`/api/public/document-renewal/${encodeURIComponent(token)}`)
      .then(async (r) => {
        const data = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(data.error || 'Invalid link');
        setInfo(data as Info);
      })
      .catch((e) => setError(e instanceof Error ? e.message : 'Failed to open link'));
  }, [token]);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!file) {
      setError('Choose a file to upload');
      return;
    }
    setBusy(true);
    setError('');
    setOk('');
    try {
      const fd = new FormData();
      fd.append('file', file);
      const r = await fetch(`/api/public/document-renewal/${encodeURIComponent(token)}`, {
        method: 'POST',
        body: fd,
      });
      const data = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(data.error || 'Upload failed');
      setOk(String(data.message || 'Document sent.'));
      setFile(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-screen bg-gradient-to-b from-slate-100 to-teal-50 px-4 py-10">
      <div className="mx-auto w-full max-w-lg rounded-2xl border border-teal-200 bg-white p-6 shadow-lg">
        <p className="text-xs font-semibold uppercase tracking-wide text-teal-700">
          Document renewal
        </p>
        <h1 className="mt-1 text-2xl font-semibold text-slate-900">
          {info?.clubName || 'Movesbook'}
        </h1>
        {info ? (
          <p className="mt-2 text-sm text-slate-600">
            Hello {info.memberName}. Please renew{' '}
            <span className="font-semibold text-slate-800">{info.documentLabel}</span>.
          </p>
        ) : null}

        {info ? (
          <div className="mt-4 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
            You have <strong>{info.daysLeft}</strong> day(s) left (until {info.dueBy}) to send the
            renewed document.
          </div>
        ) : null}

        {error ? <p className="mt-4 text-sm text-red-600">{error}</p> : null}
        {ok ? <p className="mt-4 text-sm text-teal-700">{ok}</p> : null}

        {info?.membershipPaymentOnly ? (
          <p className="mt-6 text-sm text-slate-700">
            Membership renewal is completed by payment. Use the payment link sent by your club
            (form arriving separately).
          </p>
        ) : info ? (
          <form onSubmit={onSubmit} className="mt-6 space-y-4">
            <label className="block text-sm font-medium text-slate-800">
              Upload renewed document
              <input
                type="file"
                accept=".pdf,image/*"
                className="mt-2 block w-full text-sm"
                onChange={(e) => setFile(e.target.files?.[0] || null)}
              />
            </label>
            <button
              type="submit"
              disabled={busy || !file}
              className="w-full rounded-lg bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-teal-600 disabled:opacity-50"
            >
              {busy ? 'Sending…' : 'Send to the club'}
            </button>
            <p className="text-xs text-slate-500">
              The club will verify the document before your profile expiry date is updated.
            </p>
          </form>
        ) : !error ? (
          <p className="mt-6 text-sm text-slate-500">Loading…</p>
        ) : null}
      </div>
    </div>
  );
}
