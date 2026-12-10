import { Suspense } from 'react';
import ModernNavbar from '@/components/ModernNavbar';
import ModernFooter from '@/components/ModernFooter';
import SubjectFullPageClient from '@/components/subjects/SubjectFullPageClient';

/** One Subject at full page, opened by the 👁 button (PHP SubjectPage/subject_doubleclick/{id}). */
export default function SubjectFullPage({ params }: { params: { id: string } }) {
  return (
    <div className="flex min-h-screen flex-col bg-white">
      <ModernNavbar />
      <main className="mx-auto w-full max-w-[1400px] flex-1 px-4 py-6">
        <Suspense fallback={<div className="h-40" />}>
          <SubjectFullPageClient id={params.id} />
        </Suspense>
      </main>
      <ModernFooter />
    </div>
  );
}
