import { Suspense } from 'react';
import ModernNavbar from '@/components/ModernNavbar';
import ModernFooter from '@/components/ModernFooter';
import SubjectCurrentPageClient from '@/components/subjects/SubjectCurrentPageClient';

/** "Subjects of the Page" (PHP SubjectPage/current_page_subjects?url=...), opened from the HELP toolbar. */
export default function SubjectCurrentPage() {
  return (
    <div className="flex min-h-screen flex-col bg-white">
      <ModernNavbar />
      <main className="mx-auto w-full max-w-[1400px] flex-1 px-4 py-6">
        <Suspense fallback={<div className="h-40" />}>
          <SubjectCurrentPageClient />
        </Suspense>
      </main>
      <ModernFooter />
    </div>
  );
}
