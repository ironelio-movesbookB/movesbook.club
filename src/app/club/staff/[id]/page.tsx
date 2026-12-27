'use client';

import AutoTranslate from '@/components/i18n/AutoTranslate';
import TacticalActionsArchive from '@/components/club/tactics-whiteboard/TacticalActionsArchive';
import ClubStaffProfileForm from '@/components/club/staff/ClubStaffProfileForm';

export default function EditClubStaffPage({
  params, searchParams,
}: {
  params: { id: string };
  searchParams: { coachId?: string };
}) {
  const coachId = typeof searchParams.coachId === 'string' ? searchParams.coachId : undefined;
  return (
    <AutoTranslate>
      <ClubStaffProfileForm mode="edit" staffId={params.id} />
      {coachId && <div className="mx-auto max-w-6xl px-4 pb-4"><TacticalActionsArchive coachId={coachId} /></div>}
    </AutoTranslate>
  );
}
