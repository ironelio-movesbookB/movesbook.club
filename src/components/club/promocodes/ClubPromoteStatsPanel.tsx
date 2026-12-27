'use client';

import { useMemo, useState } from 'react';
import type { ClubPromoStatisticsResult } from '@/lib/club/promocodes/clubApiFetch';
import { MONTH_SHORT } from '@/lib/club/promocodes/clubApiFetch';

type SubTab = 'gender' | 'ages';

type RowDef = {
  label: string;
  pick: (m: ClubPromoStatisticsResult['months'][number]) => number;
};

const GENDER_ROWS: RowDef[] = [
  { label: 'Invited by Club', pick: (m) => m.byClub },
  { label: 'Males', pick: (m) => m.males },
  { label: 'Females', pick: (m) => m.females },
];

const AGE_ROWS: RowDef[] = [
  { label: 'Invited by Club', pick: (m) => m.byClub },
  { label: 'under 18', pick: (m) => m.ageUnder18 },
  { label: '18–35', pick: (m) => m.age18to35 },
  { label: '36–50', pick: (m) => m.age36to50 },
  { label: '51–65', pick: (m) => m.age51to65 },
  { label: 'over 65', pick: (m) => m.ageOver65 },
];

const th = 'bg-gray-100 text-left px-2 py-2 text-xs font-semibold text-gray-700 border border-gray-200';
const td = 'px-2 py-1.5 text-sm text-gray-800 border border-gray-200 text-center';

function StatsMatrix({
  data,
  rows,
}: {
  data: ClubPromoStatisticsResult;
  rows: RowDef[];
}) {
  const months = data.months;
  return (
    <div className="overflow-x-auto rounded-lg border border-gray-200">
      <table className="w-full min-w-[720px] border-collapse">
        <thead>
          <tr>
            <th className={`${th} sticky left-0 z-10 bg-gray-100`}> </th>
            {months.map((m) => (
              <th key={m.month} className={th}>
                {MONTH_SHORT[m.month - 1]}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.label}>
              <td className={`${td} sticky left-0 z-10 bg-white text-left font-medium text-gray-700`}>
                {row.label}
              </td>
              {months.map((m) => (
                <td key={m.month} className={td}>
                  {row.pick(m) || '—'}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

type Props = {
  data: ClubPromoStatisticsResult | null;
  loading?: boolean;
  year: number;
  onYearChange: (y: number) => void;
  years?: number[];
  className?: string;
};

export default function ClubPromoteStatsPanel({
  data,
  loading = false,
  year,
  onYearChange,
  years: yearsProp,
  className = '',
}: Props) {
  const [subTab, setSubTab] = useState<SubTab>('gender');
  const currentYear = new Date().getFullYear();
  const years = useMemo(() => {
    if (yearsProp?.length) return yearsProp;
    const list: number[] = [];
    for (let y = currentYear; y >= currentYear - 8; y--) list.push(y);
    return list;
  }, [currentYear, yearsProp]);

  return (
    <div className={className}>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setSubTab('gender')}
            className={`px-3 py-1.5 text-sm rounded border ${
              subTab === 'gender'
                ? 'bg-teal-700 text-white border-teal-700'
                : 'bg-white text-gray-700 border-gray-300 hover:bg-gray-50'
            }`}
          >
            Males / Females
          </button>
          <button
            type="button"
            onClick={() => setSubTab('ages')}
            className={`px-3 py-1.5 text-sm rounded border ${
              subTab === 'ages'
                ? 'bg-teal-700 text-white border-teal-700'
                : 'bg-white text-gray-700 border-gray-300 hover:bg-gray-50'
            }`}
          >
            Ranges of ages
          </button>
        </div>
        <label className="flex items-center gap-2 text-sm text-gray-700">
          Year
          <select
            value={year}
            onChange={(e) => onYearChange(Number(e.target.value))}
            className="border border-gray-300 rounded px-2 py-1.5 text-sm bg-white"
          >
            {years.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
        </label>
      </div>

      {loading ? (
        <p className="text-sm text-gray-500 py-8">Loading statistics…</p>
      ) : !data ? (
        <p className="text-sm text-gray-500 py-8">No statistics available.</p>
      ) : (
        <>
          <p className="text-sm text-gray-600 mb-3">
            {data.year}: {data.invites} invites · {data.registrations} registrations
            {data.invites > 0 ? ` · ${data.success}% success` : ''}
          </p>
          <StatsMatrix data={data} rows={subTab === 'gender' ? GENDER_ROWS : AGE_ROWS} />
        </>
      )}
    </div>
  );
}