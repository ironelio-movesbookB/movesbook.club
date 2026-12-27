'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { formatSponsorEuro } from '@/lib/club/sponsors/sponsorConstants';
import { packageLabel, type AdvSpacePurchase } from '@/lib/club/advSpaces/advSpaceConstants';
import { getAuthHeaders } from '@/lib/club/servicePurchasesClient';

export default function AdvSpacesPurchasedPage() {
  const [purchases, setPurchases] = useState<AdvSpacePurchase[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await fetch('/api/club/adv-spaces', { headers: getAuthHeaders() });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not load');
      setPurchases(data.purchases ?? []);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const toggleActive = async (p: AdvSpacePurchase) => {
    setBusyId(p.id);
    setError('');
    try {
      const res = await fetch(`/api/club/adv-spaces/${encodeURIComponent(p.id)}`, {
        method: 'PATCH',
        headers: { ...getAuthHeaders(), 'Content-Type': 'application/json' },
        body: JSON.stringify({ active: !p.active }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not update');
      setPurchases((prev) => prev.map((row) => (row.id === p.id ? data.purchase : row)));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not update');
    } finally {
      setBusyId('');
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-5 p-4 md:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">ADV spaces purchased</h1>
          <p className="text-sm text-gray-600">
            Current and historical ADV capacity. If activation is OFF, sponsors are not shown in ADV areas.
          </p>
        </div>
        <div className="flex gap-2">
          <Link
            href="/clubs/marketing/adv-spaces"
            className="rounded-md bg-blue-700 px-3 py-2 text-sm font-semibold text-white hover:bg-blue-800"
          >
            Purchase ADV spaces
          </Link>
          <Link
            href="/clubs/marketing/sponsors"
            className="rounded-md border border-gray-300 bg-white px-3 py-2 text-sm font-semibold text-gray-800 hover:bg-gray-50"
          >
            Sponsors of the Club
          </Link>
        </div>
      </div>

      {error ? <div className="rounded-md bg-red-50 p-3 text-sm text-red-700">{error}</div> : null}

      <div className="overflow-x-auto rounded-xl border border-gray-200 bg-white">
        <table className="min-w-full text-left text-sm">
          <thead className="bg-gray-100 text-xs uppercase tracking-wide text-gray-600">
            <tr>
              <th className="px-3 py-2">Spaces</th>
              <th className="px-3 py-2">Purchase</th>
              <th className="px-3 py-2">Expiration</th>
              <th className="px-3 py-2">Status</th>
              <th className="px-3 py-2">Cost</th>
              <th className="px-3 py-2">Deadlines</th>
              <th className="px-3 py-2">Paid</th>
              <th className="px-3 py-2">Rest</th>
              <th className="px-3 py-2">Activation</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={9} className="px-3 py-6 text-center text-gray-500">
                  Loading…
                </td>
              </tr>
            ) : purchases.length === 0 ? (
              <tr>
                <td colSpan={9} className="px-3 py-6 text-center text-gray-500">
                  No ADV spaces purchased yet.
                </td>
              </tr>
            ) : (
              purchases.map((p) => (
                <tr key={p.id} className="border-t border-gray-100">
                  <td className="px-3 py-2 font-medium">{packageLabel(p.spaces)}</td>
                  <td className="px-3 py-2">{p.dateStart}</td>
                  <td className="px-3 py-2">{p.dateEnd}</td>
                  <td className="px-3 py-2 capitalize">{p.status}</td>
                  <td className="px-3 py-2">{formatSponsorEuro(p.cost)}</td>
                  <td className="px-3 py-2">{p.deadlinesCount}</td>
                  <td className="px-3 py-2 text-green-700">{formatSponsorEuro(p.amountPaid)}</td>
                  <td className="px-3 py-2 text-red-700">{formatSponsorEuro(p.rest)}</td>
                  <td className="px-3 py-2">
                    <button
                      type="button"
                      disabled={busyId === p.id}
                      onClick={() => void toggleActive(p)}
                      className={`rounded px-2 py-1 text-xs font-bold text-white ${
                        p.active ? 'bg-green-600 hover:bg-green-700' : 'bg-gray-500 hover:bg-gray-600'
                      }`}
                    >
                      {p.active ? 'ON' : 'OFF'}
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
