'use client';

import { useSearchParams } from 'next/navigation';
import { Suspense } from 'react';
import AutoTranslate from '@/components/i18n/AutoTranslate';
import BillingCreditNotesList from '@/components/club/billing/BillingCreditNotesList';
import type { BillingInvoiceTypeFilter } from '@/lib/club/clubBilling.constants';

function CreditNotesInner() {
  const searchParams = useSearchParams();
  const type = searchParams?.get('type');
  const initialDirection: BillingInvoiceTypeFilter =
    type === 'incoming' || type === 'all' ? type : 'outgoing';
  return <BillingCreditNotesList initialDirection={initialDirection} />;
}

export default function BillingCreditNotesPage() {
  return (
    <AutoTranslate>
      <Suspense fallback={<p className="p-4 text-sm text-gray-500">Loading…</p>}>
        <CreditNotesInner />
      </Suspense>
    </AutoTranslate>
  );
}
