'use client';

import { FormEvent, useCallback, useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import {
  authFetch,
  useClubPromoClubId,
  type ClubPromocodeRow,
} from '@/lib/club/promocodes/clubApiFetch';

export default function ClubPromocodesListPage() {
  const clubId = useClubPromoClubId();
  const [items, setItems] = useState<ClubPromocodeRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [showAdd, setShowAdd] = useState(false);
  const [saving, setSaving] = useState(false);

  const [code, setCode] = useState('');
  const [validTo, setValidTo] = useState('');
  const [subscriptionIds, setSubscriptionIds] = useState('');
  const [usableBy, setUsableBy] = useState('once');
  const [usageLimit, setUsageLimit] = useState('10');

  const load = useCallback(async () => {
    if (!clubId) {
      setLoading(false);
      setError('Select a club (clubId query or sidebar selection).');
      return;
    }
    setLoading(true);
    setError('');
    try {
      const res = await authFetch<{ promocodes: ClubPromocodeRow[] }>(
        '/api/club/promocodes',
        {},
        clubId,
      );
      setItems(res.promocodes);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load promocodes');
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, [clubId]);

  useEffect(() => {
    void load();
  }, [load]);

  const toggleEnabled = async (row: ClubPromocodeRow) => {
    try {
      await authFetch(
        `/api/club/promocodes/${encodeURIComponent(row.id)}`,
        {
          method: 'PATCH',
          body: JSON.stringify({ enabled: !row.enabled }),
        },
        clubId,
      );
      void load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Update failed');
    }
  };

  const onAdd = async (e: FormEvent) => {
    e.preventDefault();
    if (!validTo) {
      setError('Valid to date is required.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      await authFetch(
        '/api/club/promocodes',
        {
          method: 'POST',
          body: JSON.stringify({
            code: code.trim() || undefined,
            validTo,
            subscriptionIds: subscriptionIds.trim(),
            usableBy,
            usageLimit:
              usableBy === 'limited' ? Math.max(1, Number(usageLimit) || 10) : null,
          }),
        },
        clubId,
      );
      setCode('');
      setValidTo('');
      setSubscriptionIds('');
      setUsableBy('once');
      setUsageLimit('10');
      setShowAdd(false);
      void load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Create failed');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="w-full min-w-0">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <h2 className="text-base font-semibold text-gray-900">Promocodes</h2>
        <button
          type="button"
          onClick={() => setShowAdd((v) => !v)}
          className="px-3 py-2 text-sm font-medium rounded bg-teal-700 text-white hover:bg-teal-800"
        >
          {showAdd ? 'Cancel' : 'Add promocode'}
        </button>
      </div>

      {error ? <p className="text-sm text-red-600 mb-3">{error}</p> : null}

      {showAdd ? (
        <form
          onSubmit={onAdd}
          className="mb-6 p-4 bg-gray-50 border border-gray-200 rounded-lg grid gap-3 sm:grid-cols-2"
        >
          <label className="text-sm sm:col-span-2">
            <span className="font-medium text-gray-700">Code (optional — auto-generated)</span>
            <input
              value={code}
              onChange={(e) => setCode(e.target.value)}
              className="mt-1 w-full border border-gray-300 rounded px-3 py-2 text-sm"
            />
          </label>
          <label className="text-sm">
            <span className="font-medium text-gray-700">Valid to</span>
            <input
              type="date"
              value={validTo}
              onChange={(e) => setValidTo(e.target.value)}
              className="mt-1 w-full border border-gray-300 rounded px-3 py-2 text-sm"
              required
            />
          </label>
          <label className="text-sm">
            <span className="font-medium text-gray-700">Usable by</span>
            <select
              value={usableBy}
              onChange={(e) => setUsableBy(e.target.value)}
              className="mt-1 w-full border border-gray-300 rounded px-3 py-2 text-sm bg-white"
            >
              <option value="once">Once</option>
              <option value="limited">Limited</option>
              <option value="always">Always</option>
            </select>
          </label>
          {usableBy === 'limited' ? (
            <label className="text-sm">
              <span className="font-medium text-gray-700">Usage limit</span>
              <input
                type="number"
                min={1}
                value={usageLimit}
                onChange={(e) => setUsageLimit(e.target.value)}
                className="mt-1 w-full border border-gray-300 rounded px-3 py-2 text-sm"
              />
            </label>
          ) : null}
          <label className="text-sm sm:col-span-2">
            <span className="font-medium text-gray-700">Subscription label / IDs</span>
            <input
              value={subscriptionIds}
              onChange={(e) => setSubscriptionIds(e.target.value)}
              placeholder="e.g. annual membership package"
              className="mt-1 w-full border border-gray-300 rounded px-3 py-2 text-sm"
            />
          </label>
          <MotionlessSave saving={saving} />
        </form>
      ) : null}

      {loading ? (
        <MotionlessLoader />
      ) : (
        <div className="overflow-x-auto border border-gray-200 rounded-lg">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-gray-100 text-left">
                <th className="px-3 py-2 font-medium text-gray-700">Code</th>
                <th className="px-3 py-2 font-medium text-gray-700">Subscription</th>
                <th className="px-3 py-2 font-medium text-gray-700">Usable</th>
                <th className="px-3 py-2 font-medium text-gray-700">Valid to</th>
                <th className="px-3 py-2 font-medium text-gray-700">Invites</th>
                <th className="px-3 py-2 font-medium text-gray-700">Enabled</th>
              </tr>
            </thead>
            <tbody>
              {items.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-3 py-6 text-center text-gray-500">
                    No promocodes yet.
                  </td>
                </tr>
              ) : (
                items.map((row) => (
                  <tr key={row.id} className="border-t border-gray-100">
                    <td className="px-3 py-2 font-mono text-teal-900">{row.code}</td>
                    <td className="px-3 py-2 text-gray-800">
                      {row.subscriptionIds || row.expeditionName || '—'}
                    </td>
                    <td className="px-3 py-2 capitalize text-gray-700">
                      {row.usableBy}
                      {row.usableBy === 'limited' && row.usageLimit
                        ? ` (${row.usageLimit})`
                        : ''}
                    </td>
                    <td className="px-3 py-2 text-gray-700">
                      {new Date(row.validTo).toLocaleDateString()}
                    </td>
                    <td className="px-3 py-2 text-gray-700">{row.inviteCount}</td>
                    <td className="px-3 py-2">
                      <button
                        type="button"
                        onClick={() => void toggleEnabled(row)}
                        className={`px-2 py-1 text-xs rounded border ${
                          row.enabled
                            ? 'bg-green-50 text-green-800 border-green-200'
                            : 'bg-gray-100 text-gray-600 border-gray-300'
                        }`}
                      >
                        {row.enabled ? 'On' : 'Off'}
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function MotionlessLoader() {
  return (
    <div className="flex items-center gap-2 text-gray-500 text-sm py-8">
      <Loader2 className="w-4 h-4 animate-spin" />
      Loading promocodes…
    </div>
  );
}

function MotionlessSave({ saving }: { saving: boolean }) {
  return (
    <div className="sm:col-span-2">
      <button
        type="submit"
        disabled={saving}
        className="px-4 py-2 text-sm font-medium rounded bg-teal-700 text-white hover:bg-teal-800 disabled:opacity-50"
      >
        {saving ? 'Saving…' : 'Create promocode'}
      </button>
    </div>
  );
}