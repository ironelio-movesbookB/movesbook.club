'use client';

import { useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import ClubCreditsDashboard from '@/components/club/promocodes/ClubCreditsDashboard';
import { resolveClubId } from '@/lib/club/promocodes/clubApiFetch';

export default function ClubCreditsPage() {
  const searchParams = useSearchParams();
  const [clubId, setClubId] = useState('');
  const [clubName, setClubName] = useState('Club');
  const memberUserId = searchParams?.get('memberUserId') || undefined;

  useEffect(() => {
    const id = searchParams?.get('clubId') || resolveClubId();
    setClubId(id);
    const storedName =
      (typeof window !== 'undefined' && localStorage.getItem('selectedClubName')) || '';
    setClubName(storedName || 'Club');
  }, [searchParams]);

  if (!clubId) {
    return <p className="text-sm text-red-600">Select a club to view Club Credits.</p>;
  }

  return (
    <ClubCreditsDashboard clubId={clubId} clubName={clubName} memberUserId={memberUserId} />
  );
}
