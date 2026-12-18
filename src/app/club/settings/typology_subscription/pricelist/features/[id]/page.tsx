'use client';

import { Suspense } from 'react';
import { useParams, useSearchParams } from 'next/navigation';
import PackageFeaturesForm from '@/components/club/settings/subscriptionPackages/PackageFeaturesForm';

/** `?slot=2` / `?slot=3`: the 2nd / 3rd Special Package of the list price (default: the 1st). */
function Content() {
  const params = useParams<{ id: string }>();
  const slot = Number(useSearchParams()?.get('slot')) || 1;
  const id = String(params?.id ?? '');
  return <PackageFeaturesForm key={`${id}:${slot}`} listpriceId={id} slot={slot >= 1 && slot <= 3 ? slot : 1} />;
}

export default function PackageFeaturesPage() {
  return (
    <Suspense fallback={null}>
      <Content />
    </Suspense>
  );
}
