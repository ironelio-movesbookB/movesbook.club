'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { getSubjectAdminToken } from '@/lib/subjects/subjectClient';

/** Admin pages: wait for the token in localStorage, otherwise go to the admin login. */
export function useSubjectAdminGate(): boolean {
  const router = useRouter();
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (!getSubjectAdminToken()) {
      router.replace('/admin/login');
      return;
    }
    setReady(true);
  }, [router]);
  return ready;
}
