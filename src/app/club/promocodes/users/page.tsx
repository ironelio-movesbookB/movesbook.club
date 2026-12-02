'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Loader2 } from 'lucide-react';
import ClubCreditDisplay from '@/components/club/promocodes/ClubCreditDisplay';
import {
  authFetch,
  useClubPromoClubId,
  type ClubCreditDisplayShape,
} from '@/lib/club/promocodes/clubApiFetch';

export default function ClubPromocodesUsersPage() {
  const clubId = useClubPromoClubId();
  const [ledgers, setLedgers] = useState<Record<string, ClubCreditDisplayShape>>({});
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
      const res = await authFetch<{ ledgers: Record<string, ClubCreditDisplayShape> }>(
        '/api/club/credits/ledger?all=1',
        {},
        clubId,
      );
      setLedgers(res.ledgers || {});
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load users');
      setLedgers({});
    } finally {
      setLoading(false);
    }
  }, [clubId]);

  useEffect(() => {
    void load();
  }, [load]);

  const entries = Object.entries(ledgers);

  return (
    <div className="w-full min-w-0">
      <h2 className="text-base font-semibold text-gray-900 mb-4">Users of Promocodes</h2>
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
                <th className="px-3 py-2 font-medium text-gray-700">Member</th>
                <th className="px-3 py-2 font-medium text-gray-700">Credits (Total\assigned)</th>
                <th className="px-3 py-2 font-medium text-gray-700">Open</th>
              </tr>
            </thead>
            <tbody>
              {entries.length === 0 ? (
                <tr>
                  <td colSpan={3} className="px-3 py-6 text-center text-gray-500">
                    No credit ledgers yet.
                  </td>
                </tr>
              ) : (
                entries.map(([memberUserId, credits]) => (
                  <tr key={memberUserId} className="border-t border-gray-100">
                    <td className="px-3 py-2 font-mono text-xs text-gray-700">{memberUserId}</td>
                    <td className="px-3 py-2">
                      <ClubCreditDisplay {...credits} />
                    </td>
                    <td className="px-3 py-2">
                      <Link
                        href={`/club/credits?clubId=${encodeURIComponent(clubId)}&memberUserId=${encodeURIComponent(memberUserId)}`}
                        className="text-teal-700 hover:underline text-sm font-medium"
                      >
                        Club Credits
                      </Link>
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
