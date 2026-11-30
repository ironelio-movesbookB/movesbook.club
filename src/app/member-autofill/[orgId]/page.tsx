'use client';

import MemberAutofillPublicPage from '@/components/club/memberAutofill/MemberAutofillPublicPage';

export default function MemberAutofillPage({ params }: { params: { orgId: string } }) {
  return <MemberAutofillPublicPage orgId={params.orgId} />;
}
