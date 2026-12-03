'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import AutoTranslate from '@/components/i18n/AutoTranslate';
import TacticalActionsArchive from '@/components/club/tactics-whiteboard/TacticalActionsArchive';
import ClubCoachForm from '@/components/club/coaches/ClubCoachForm';
import { clubApiFetch } from '@/lib/club/servicePurchasesClient';

/**
 * Coach edit opens the full Club Staff Profile (same structure as Instructors):
 * Staff Profile + Company role / Groups / Contracts / Level settings.
 * Falls back to the slim Personal data form only if the staff bridge fails
 * (e.g. coach has no email yet).
 */
export default function EditClubCoachPage({ params }: { params: { id: string } }) {
  const router = useRouter();
  const coachId = params.id;
  const [fallback, setFallback] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const { staff } = await clubApiFetch<{ staff: { id: string } }>(
          '/api/club/staff/from-coach',
          {
            method: 'POST',
            body: JSON.stringify({ coachId }),
          },
        );
        if (cancelled) return;
        if (staff?.id) {
          router.replace(`/club/staff/${encodeURIComponent(staff.id)}?coachId=${encodeURIComponent(coachId)}`);
          return;
        }
        throw new Error('Staff profile was not created');
      } catch (e) {
        if (cancelled) return;
        setError(
          e instanceof Error
            ? e.message
            : 'Could not open the full staff profile for this coach.',
        );
        setFallback(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [coachId, router]);

  if (!fallback) {
    return (
      <AutoTranslate>
        <p className="p-6 text-sm text-gray-600">
          Opening full coach profile (same structure as Instructors)…
        </p>
      </AutoTranslate>
    );
  }

  return (
    <AutoTranslate>
      <div className="space-y-3 p-4">
        {error ? (
          <div className="rounded border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950">
            <p className="font-semibold">Full staff profile unavailable</p>
            <p className="mt-1">
              {error} Complete Personal data (especially email) below, save, then open Edit
              again to use the same structure as Instructors.
            </p>
          </div>
        ) : null}
        <ClubCoachForm mode="edit" coachId={coachId} />
        <TacticalActionsArchive coachId={coachId} />
      </div>
    </AutoTranslate>
  );
}
