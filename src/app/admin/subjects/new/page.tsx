'use client';

import { useRouter } from 'next/navigation';
import SubjectMetaForm from '@/components/subjects/admin/SubjectMetaForm';
import { useSubjectAdminGate } from '@/components/subjects/admin/useSubjectAdminGate';
import { subjectAdminFetch } from '@/lib/subjects/subjectClient';

/** Management Of SUBJECTS → Editor (PHP admins/add_subject_page). */
export default function AdminSubjectNewPage() {
  const router = useRouter();
  const ready = useSubjectAdminGate();
  if (!ready) return null;

  return (
    <div className="p-4">
      <div className="border border-gray-300 bg-white">
        <h1 className="border-b border-gray-300 bg-[#e3e3e3] px-3 py-1.5 text-base font-bold text-gray-900">
          Create a New Subject
        </h1>
        <div className="p-4">
          <SubjectMetaForm
            onCancel={() => router.push('/admin/subjects')}
            onSubmit={async (values) => {
              await subjectAdminFetch('/api/admin/subjects', { method: 'POST', json: values });
              router.push('/admin/subjects?added=1');
            }}
          />
        </div>
      </div>
    </div>
  );
}
