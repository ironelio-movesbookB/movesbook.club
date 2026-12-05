'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { formatSponsorEuro } from '@/lib/club/sponsors/sponsorConstants';
import { packageLabel, type AdvSpacePackageSetting, type AdvSpacePurchase } from '@/lib/club/advSpaces/advSpaceConstants';
import { getAuthHeaders } from '@/lib/club/servicePurchasesClient';

export default function ClubAdvSpacesPurchasePage() {
  const [packages, setPackages] = useState<AdvSpacePackageSetting[]>([]);
  const [purchaseHtml, setPurchaseHtml] = useState('');
  const [purchases, setPurchases] = useState<AdvSpacePurchase[]>([]);
  const [capacity, setCapacity] = useState(0);
  const [spaces, setSpaces] = useState<number | null>(null);
  const [deadlinesCount, setDeadlinesCount] = useState(1);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await fetch('/api/club/adv-spaces', { headers: getAuthHeaders() });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not load ADV spaces');
      setPackages(data.settings?.packages ?? []);
      setPurchaseHtml(data.settings?.purchaseHtml ?? '');
      setPurchases(data.purchases ?? []);
      setCapacity(Number(data.capacity) || 0);
      const first = (data.settings?.packages ?? [])[0] as AdvSpacePackageSetting | undefined;
      if (first) setSpaces(first.spaces);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const selected = packages.find((p) => p.spaces === spaces) ?? null;

  const buy = async () => {
    if (!selected) return;
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const res = await fetch('/api/club/adv-spaces', {
        method: 'POST',
        headers: { ...getAuthHeaders(), 'Content-Type': 'application/json' },
        body: JSON.stringify({ spaces: selected.spaces, deadlinesCount }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Purchase failed');
      setNotice(`Purchased ${packageLabel(selected.spaces)}. Deadlines were added as Advertising OUT.`);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Purchase failed');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto max-w-5xl space-y-5 p-4 md:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Purchase ADV spaces</h1>
          <p className="text-sm text-gray-600">
            Buy capacity from Movesbook to display sponsors in your ADV areas. Current capacity:{' '}
            <strong>{capacity || 'none'}</strong>
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            href="/clubs/marketing/adv-spaces/purchased"
            className="rounded-md border border-gray-300 bg-white px-3 py-2 text-sm font-semibold text-gray-800 hover:bg-gray-50"
          >
            ADV spaces purchased
          </Link>
          <Link
            href="/clubs/marketing/sponsors"
            className="rounded-md bg-blue-700 px-3 py-2 text-sm font-semibold text-white hover:bg-blue-800"
          >
            Get the sponsors
          </Link>
        </div>
      </div>

      {error ? <div className="rounded-md bg-red-50 p-3 text-sm text-red-700">{error}</div> : null}
      {notice ? <div className="rounded-md bg-green-50 p-3 text-sm text-green-700">{notice}</div> : null}

      {purchaseHtml.trim() ? (
        <section
          className="prose prose-sm max-w-none rounded-xl border border-gray-200 bg-white p-4"
          // Admin HTML explainer for Club Admins (Movesbook Team only).
          dangerouslySetInnerHTML={{ __html: purchaseHtml }}
        />
      ) : (
        <p className="rounded-xl border border-dashed border-gray-300 bg-gray-50 p-4 text-sm text-gray-600">
          No purchase guide yet. Movesbook Team can add it under Advertisings → Price list setting.
        </p>
      )}

      <section className="rounded-xl border border-gray-200 bg-white p-4">
        <h2 className="mb-3 text-base font-bold text-gray-900">Choose a package</h2>
        {loading ? (
          <p className="text-sm text-gray-500">Loading…</p>
        ) : packages.length === 0 ? (
          <p className="text-sm text-gray-500">No ADV packages are enabled.</p>
        ) : (
          <div className="space-y-4">
            <div className="flex flex-wrap gap-2">
              {packages.map((p) => (
                <button
                  key={p.spaces}
                  type="button"
                  onClick={() => setSpaces(p.spaces)}
                  className={`rounded-lg border px-3 py-2 text-sm font-semibold ${
                    spaces === p.spaces
                      ? 'border-blue-700 bg-blue-50 text-blue-900'
                      : 'border-gray-300 bg-white text-gray-800 hover:bg-gray-50'
                  }`}
                >
                  {packageLabel(p.spaces)}
                  <span className="mt-0.5 block text-xs font-normal text-gray-600">
                    {p.days} days · {formatSponsorEuro(p.cost)}
                  </span>
                </button>
              ))}
            </div>
            {selected ? (
              <div className="flex flex-wrap items-end gap-4">
                <label className="text-sm">
                  <span className="mb-1 block font-medium text-gray-700">Number of deadlines</span>
                  <input
                    type="number"
                    min={1}
                    max={12}
                    className="w-24 rounded border border-gray-300 px-2 py-1.5"
                    value={deadlinesCount}
                    onChange={(e) =>
                      setDeadlinesCount(Math.min(12, Math.max(1, Math.round(Number(e.target.value)) || 1)))
                    }
                  />
                </label>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void buy()}
                  className="rounded-md bg-blue-700 px-4 py-2 text-sm font-bold text-white hover:bg-blue-800 disabled:opacity-50"
                >
                  {saving ? 'Purchasing…' : 'Purchase ADV spaces'}
                </button>
              </div>
            ) : null}
          </div>
        )}
      </section>

      {purchases.length > 0 ? (
        <p className="text-sm text-gray-600">
          You have {purchases.length} purchase record(s). Open{' '}
          <Link href="/clubs/marketing/adv-spaces/purchased" className="text-blue-700 hover:underline">
            ADV spaces purchased
          </Link>{' '}
          for history and activation.
        </p>
      ) : null}
    </div>
  );
}
