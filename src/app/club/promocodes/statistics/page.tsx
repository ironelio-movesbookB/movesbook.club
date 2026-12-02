'use client';

import { useCallback, useEffect, useState } from 'react';
import ClubPromoteStatsPanel from '@/components/club/promocodes/ClubPromoteStatsPanel';
import {
  authFetch,
  useClubPromoClubId,
  type ClubPromoStatisticsResult,
} from '@/lib/club/promocodes/clubApiFetch';

export default function ClubPromocodesStatisticsPage() {
  const clubId = useClubPromoClubId();
  const [year, setYear] = useState(new Date().getFullYear());
  const [data, setData] = useState<ClubPromoStatisticsResult | null>(null);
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
      const res = await authFetch<ClubPromoStatisticsResult>(
        `/api/club/promocodes/statistics?year=${year}`,
        {},
        clubId,
      );
      setData(res);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load statistics');
      setData(null);
    } finally {
      setLoading(false);
    }
  }, [clubId, year]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="w-full min-w-0">
      <h2 className="text-base font-semibold text-gray-900 mb-4">Statistics</h2>
      {error ? <p className="text-sm text-red-600 mb-3">{error}</p> : null}
      <ClubPromoteStatsPanel
        data={data}
        loading={loading}
        year={year}
        onYearChange={setYear}
      />
    </div>
  );
}
