'use client';

import { useParams } from 'next/navigation';
import SponsorPurchaseWizard from '@/components/club/sponsors/public/SponsorPurchaseWizard';

export default function PublicSponsorPurchasePage() {
  const params = useParams<{ orgId: string }>();
  return params?.orgId ? <SponsorPurchaseWizard orgId={params.orgId} /> : null;
}
