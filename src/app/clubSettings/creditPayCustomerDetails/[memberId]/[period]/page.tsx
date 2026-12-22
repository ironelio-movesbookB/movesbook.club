'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import ClubArchivePage from '@/components/club/archives/ClubArchivePage';
import ProcedureArchiveShell from '@/components/procedures/ProcedureArchiveShell';
import { clubApiFetch } from '@/lib/club/servicePurchasesClient';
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

function resolveMemberId(raw: string): string {
  if (!raw.includes('=')) return raw;
  try {
    return atob(raw);
  } catch {
    return raw;
  }
}

function formatCreditDate(value: unknown): string {
  const raw = String(value ?? '').slice(0, 10);
  const date = raw ? new Date(`${raw}T00:00:00`) : null;
  if (!date || Number.isNaN(date.getTime())) return '-';
  return date.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

const columns: Column[] = [
  { key: 'dateIso', header: 'Date', render: formatCreditDate },
  { key: 'description', header: 'Description' },
  { key: 'paid', header: 'Paid' },
  { key: 'currentVoucher', header: 'Current Voucher' },
  { key: 'info', header: 'Info of the payment made with Credit Voucher' },
];

export default function CreditPayCustomerDetailsPage() {
  const params = useParams<{ memberId?: string; period?: string }>();
  const rawMemberId = params?.memberId ?? '';
  const memberId = resolveMemberId(rawMemberId);
  const rawPeriod = params?.period ?? 'all';
  const period = PERIODS.some((item) => item.value === rawPeriod)
    ? rawPeriod
    : 'all';
  const fromDate = useMemo(() => periodFromDate(period), [period]);
  const [memberName, setMemberName] = useState('');
  const [memberImage, setMemberImage] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    if (!memberId) return () => {
      active = false;
    };
    clubApiFetch<{
      items: { id: string; name: string; image?: string | null }[];
    }>(
      `/api/club/archives/credits?memberId=${encodeURIComponent(memberId)}&pageSize=1`,
    )
      .then((result) => {
        if (!active) return;
        const row = result.items[0];
        setMemberName(row?.name ?? memberId);
        setMemberImage(row?.image ?? null);
      })
      .catch(() => {
        if (active) setMemberName(memberId);
      });
    return () => {
      active = false;
    };
  }, [memberId]);

  return (
    <ProcedureArchiveShell
      title="Archive of credits purchased - The member can use the credit to pay everything"
      activeTab="payments"
      member={memberName ? { name: memberName, image: memberImage } : undefined}
      tabs={[
        { id: 'historical', label: 'Historical', href: '/clubSettings/creditHistorical/all' },
        { id: 'customers', label: 'Customers', href: '/clubSettings/creditCustomer/all' },
        {
          id: 'details',
          label: 'Details of customer selected',
          href: `/clubSettings/creditCustomerDetails/${rawMemberId}/${period}`,
        },
        {
          id: 'payments',
          label: 'Payments made with credit',
          href: `/clubSettings/creditPayCustomerDetails/${rawMemberId}/${period}`,
        },
      ]}
      headerAction={
        <div className="flex flex-wrap justify-end gap-2">
          {PERIODS.map((item) => (
            <Link
              key={item.value}
              href={`/clubSettings/creditPayCustomerDetails/${rawMemberId}/${item.value}`}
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
        title="Archive — Payments made with credit"
        archiveType="credit-payments"
        columns={columns}
        compactFilters
        selectable
        memberId={memberId}
        fromDate={fromDate}
        footerHint="Payments that used the member credit voucher."
      />
    </ProcedureArchiveShell>
  );
}
