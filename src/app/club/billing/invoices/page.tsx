'use client';

import { useSearchParams } from 'next/navigation';
import { Suspense } from 'react';
import AutoTranslate from '@/components/i18n/AutoTranslate';
import BillingInvoicesList from '@/components/club/billing/BillingInvoicesList';
import type { BillingInvoiceTypeFilter } from '@/lib/club/clubBilling.constants';

function InvoicesInner() {
  const searchParams = useSearchParams();
  const type = searchParams?.get('type');
  const initialDirection: BillingInvoiceTypeFilter =
    type === 'incoming' || type === 'all' ? type : 'outgoing';
  return <BillingInvoicesList initialDirection={initialDirection} />;
}

export default function BillingInvoicesPage() {
  return (
    <AutoTranslate>
      <Suspense fallback={<p className="p-4 text-sm text-gray-500">Loading…</p>}>
        <InvoicesInner />
      </Suspense>
    </AutoTranslate>
  );
}
