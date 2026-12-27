import { Suspense } from 'react';
import ModernNavbar from '@/components/ModernNavbar';
import ModernFooter from '@/components/ModernFooter';
import SubjectBrowseClient from '@/components/subjects/SubjectBrowseClient';

/** Subject display page (PHP SubjectPage/display_subject): choose Section + Sub Section + language, then Search. */
export default function SubjectsPage() {
  return (
    <div className="flex min-h-screen flex-col bg-white">
      <ModernNavbar />
      <main className="mx-auto w-full max-w-[1400px] flex-1 px-4 py-6">
        <Suspense fallback={<div className="h-64 rounded bg-[#e59a09]/40" />}>
          <SubjectBrowseClient />
        </Suspense>
      </main>
      <ModernFooter />
    </div>
  );
}
