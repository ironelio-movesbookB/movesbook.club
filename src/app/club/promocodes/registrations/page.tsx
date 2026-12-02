'use client';

import { useCallback, useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import ClubCreditDisplay from '@/components/club/promocodes/ClubCreditDisplay';
import {
  authFetch,
  parseApplyCredits,
  useClubPromoClubId,
  type ClubPromocodeApplyRow,
} from '@/lib/club/promocodes/clubApiFetch';

export default function ClubPromocodesRegistrationsPage() {
  const clubId = useClubPromoClubId();
  const [rows, setRows] = useState<ClubPromocodeApplyRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    if (!clubId) {
      setLoading(false);
      setError('Select a club.');
      return;
    }
    setLoading(true);
    setError('');
    try {
      const res = await authFetch<{ applies: ClubPromocodeApplyRow[] }>(
        '/api/club/promocodes/applies',
        {},
        clubId,
      );
      setRows(res.applies.filter((a) => String(a.status).startsWith('registered')));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load registrations');
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, [clubId]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="w-full min-w-0">
      <h2 className="text-base font-semibold text-gray-900 mb-4">Registrations</h2>
      {error ? <p className="text-sm text-red-600 mb-3">{error}</p> : null}
      {loading ? (
        <div className="flex items-center gap-2 text-gray-500 text-sm py-8">
          <Loader2 className="w-4 h-4 animate-spin" />
          Loading…
        </div>
      ) : (
        <div className="overflow-x-auto border border-gray-200 rounded-lg">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-gray-100 text-left">
                <th className="px-3 py-2 font-medium text-gray-700">Email / User</th>
                <th className="px-3 py-2 font-medium text-gray-700">Locality / City</th>
                <th className="px-3 py-2 font-medium text-gray-700">Subscription</th>
                <th className="px-3 py-2 font-medium text-gray-700">Contact</th>
                <th className="px-3 py-2 font-medium text-gray-700">Registered</th>
                <th className="px-3 py-2 font-medium text-gray-700">Credits</th>
                <th className="px-3 py-2 font-medium text-gray-700">Status</th>
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-3 py-6 text-center text-gray-500">
                    No registrations yet.
                  </td>
                </tr>
              ) : (
                rows.map((row) => {
                  const credits = parseApplyCredits(row);
                  return (
                    <tr key={row.id} className="border-t border-gray-100">
                      <td className="px-3 py-2 text-gray-800">
                        {row.receiverEmail || row.receiverUserId || '—'}
                      </td>
                      <td className="px-3 py-2 text-gray-700">{row.locality || '—'}</td>
                      <td className="px-3 py-2 text-gray-700">
                        {row.subscriptionLabel ||
                          row.promocode?.subscriptionIds ||
                          '—'}
                      </td>
                      <td className="px-3 py-2 capitalize text-gray-700">
                        {row.contactType === 'secondary' ? 'Secondary' : 'Primary'}
                      </td>
                      <td className="px-3 py-2 text-gray-700">
                        {row.registeredAt
                          ? new Date(row.registeredAt).toLocaleDateString()
                          : '—'}
                      </td>
                      <td className="px-3 py-2">
                        <ClubCreditDisplay {...credits} />
                      </td>
                      <td className="px-3 py-2 text-gray-700">
                        {row.status === 'registered_paid' ? 'Paid' : 'Unpaid'}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
