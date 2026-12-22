'use client';

import { useMemo, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import ClubArchivePage from '@/components/club/archives/ClubArchivePage';
import ProcedureArchiveShell from '@/components/procedures/ProcedureArchiveShell';
import type { Column } from '@/types/clubTable';

const PERIODS = [
  { value: 'all', label: 'All addings' },
  { value: '7', label: 'in the last 7 days' },
  { value: '15', label: 'in the last 15 days' },
  { value: '30', label: 'in the last 30 days' },
] as const;

function periodFromDate(period: string): string | undefined {
  const days = Number(period);
  if (!Number.isFinite(days) || days <= 0) return undefined;
  const date = new Date();
  date.setDate(date.getDate() - days);
  return date.toISOString().slice(0, 10);
}

const columns: Column[] = [
  {
    key: 'image',
    header: 'Image',
    render: (value) =>
      value ? (
        <Image
          src={String(value)}
          alt=""
          width={40}
          height={40}
          className="mx-auto h-10 w-10 rounded-full object-cover"
          unoptimized
        />
      ) : (
        <span>-</span>
      ),
  },
  { key: 'name', header: 'Full name' },
  { key: 'valueIn', header: 'Value In' },
  { key: 'residual', header: 'Residual' },
  { key: 'insertDate', header: 'Date' },
  { key: 'description', header: 'Description' },
];

export default function CreditCustomerSummaryPage() {
  const params = useParams<{ period?: string }>();
  const rawPeriod = params?.period ?? 'all';
  const period = PERIODS.some((item) => item.value === rawPeriod)
    ? rawPeriod
    : 'all';
  const fromDate = useMemo(() => periodFromDate(period), [period]);
  const [selectedMemberId, setSelectedMemberId] = useState<string | null>(null);

  return (
    <ProcedureArchiveShell
      title="Archive of credits purchased - The member can use the credit to pay everything"
      activeTab="customers"
      tabs={[
        { id: 'historical', label: 'Historical', href: '/clubSettings/creditHistorical/all' },
        { id: 'customers', label: 'Customers', href: '/clubSettings/creditCustomer/all' },
        {
          id: 'details',
          label: 'Details of customer selected',
          href: selectedMemberId
            ? `/clubSettings/creditCustomerDetails/${selectedMemberId}/all`
            : undefined,
          disabled: !selectedMemberId,
        },
        {
          id: 'payments',
          label: 'Payments made with credit',
          href: selectedMemberId
            ? `/clubSettings/creditPayCustomerDetails/${selectedMemberId}/all`
            : undefined,
          disabled: !selectedMemberId,
        },
      ]}
      headerAction={
        <div className="flex flex-wrap justify-end gap-2">
          {PERIODS.map((item) => (
            <Link
              key={item.value}
              href={`/clubSettings/creditCustomer/${item.value}`}
              className={`rounded px-3 py-2 text-sm font-semibold ${
                period === item.value
                  ? 'bg-white text-teal-900'
                  : 'bg-teal-700 text-white hover:bg-teal-600'
              }`}
            >
              {item.label}
            </Link>
          ))}
        </div>
      }
    >
      <ClubArchivePage
        title="Archive — Customer credit summary"
        archiveType="credits"
        columns={columns}
        compactFilters
        fromDate={fromDate}
        selectedId={selectedMemberId}
        onRowClick={(row) => setSelectedMemberId(row.id ?? null)}
        footerHint="Credit totals and residual balances by customer."
      />
    </ProcedureArchiveShell>
  );
}
