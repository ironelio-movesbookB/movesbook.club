'use client';

import { Suspense } from 'react';
import SubjectAdminListClient from '@/components/subjects/admin/SubjectAdminListClient';

/** Management Of SUBJECTS → Management of the SUBJECTS (PHP admins/subject_pages_manage). */
export default function AdminSubjectsPage() {
  return (
    <Suspense fallback={<div className="p-4 text-sm text-gray-500">Loading…</div>}>
      <SubjectAdminListClient />
    </Suspense>
  );
}
