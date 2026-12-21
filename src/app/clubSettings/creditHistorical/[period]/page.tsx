'use client';

import { useMemo } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import ClubArchivePage from '@/components/club/archives/ClubArchivePage';
import ProcedureArchiveShell from '@/components/procedures/ProcedureArchiveShell';
import type { Column } from '@/types/clubTable';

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
  { key: 'name', header: 'Member' },
  { key: 'typology', header: 'Typology' },
  { key: 'section', header: 'Sections\\Courses' },
  { key: 'operator', header: 'Operator' },
  { key: 'date', header: 'Date' },
  { key: 'valueIn', header: 'Value In' },
  { key: 'category', header: 'Category' },
  { key: 'description', header: 'Description' },
];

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

export default function CreditHistoricalPage() {
  const params = useParams<{ period?: string }>();
  const rawPeriod = params?.period ?? 'all';
  const period = PERIODS.some((item) => item.value === rawPeriod)
    ? rawPeriod
    : 'all';
  const fromDate = useMemo(() => periodFromDate(period), [period]);

  return (
    <ProcedureArchiveShell
      title="Archive of credits purchased - The member can use the credit to pay everything"
      activeTab="historical"
      tabs={[
        { id: 'historical', label: 'Historical', href: '/clubSettings/creditHistorical/all' },
        { id: 'customers', label: 'Customers', href: '/clubSettings/creditCustomer/all' },
        { id: 'details', label: 'Details of customer selected', disabled: true },
        { id: 'payments', label: 'Payments made with credit', disabled: true },
      ]}
      headerAction={
        <div className="flex flex-wrap justify-end gap-2">
          {PERIODS.map((item) => (
            <Link
              key={item.value}
              href={`/clubSettings/creditHistorical/${item.value}`}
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
        title="Archive — Credit voucher historical"
        archiveType="credit-historical"
        columns={columns}
        compactFilters
        fromDate={fromDate}
        footerHint="Credit voucher additions from the insert_credit legacy table."
      />
    </ProcedureArchiveShell>
  );
}
