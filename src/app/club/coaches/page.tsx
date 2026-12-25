'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

/** Coaches live under Archive of Users → Personal Trainers (with Personal Trainers + Coaches). */
export default function ClubCoachesPage() {
  const router = useRouter();
  useEffect(() => {
    router.replace('/clubMembers/memberList?section=staff&nav=archive&tab=personal-trainers');
  }, [router]);
  return (
    <p className="p-6 text-sm text-gray-600">
      Opening Personal Trainers (Coaches are listed there)…
    </p>
  );
}
