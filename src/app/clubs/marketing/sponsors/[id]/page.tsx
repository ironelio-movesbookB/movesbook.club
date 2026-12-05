'use client';

import { Suspense } from 'react';
import { useParams } from 'next/navigation';
import SponsorEditPage from '@/components/club/sponsors/SponsorEditPage';

function EditInner() {
  const params = useParams<{ id: string }>();
  const id = params?.id ?? 'new';
  return <SponsorEditPage key={id} id={id} />;
}

export default function ClubSponsorEditPage() {
  return (
    <Suspense fallback={<div className="p-8 text-center text-gray-500">Loading…</div>}>
      <EditInner />
    </Suspense>
  );
}
