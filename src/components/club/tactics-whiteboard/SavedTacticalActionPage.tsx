'use client';

import { useEffect, useState } from 'react';
import { clubApiFetch } from '@/lib/club/servicePurchasesClient';
import { coachFullName, type ClubCoach } from '@/lib/club/clubCoach.constants';
import type { TacticalActionDetail } from '@/lib/club/tacticalActionTypes';
import { useClubWorkspace } from '@/contexts/ClubWorkspaceContext';
import { newStory } from './stories';
import StoryEditor from './StoryEditor';
import { inSelectedWorkspace, loadTacticalAction } from './tacticalActionClient';
import type { RecordingDraft } from './usePitchRecording';
import WhiteboardLayout from './WhiteboardLayout';

type Ready = {
  action?: TacticalActionDetail;
  recording?: RecordingDraft;
  coaches: { id: string; name: string; image: ClubCoach['image'] }[];
};

export default function SavedTacticalActionPage({
  id, edit, initialCoachId, requestedWorkspaceId,
}: {
  id: string;
  edit: boolean;
  initialCoachId?: string;
  requestedWorkspaceId?: string;
}) {
  const { selectedClubId } = useClubWorkspace();
  const workspaceId = requestedWorkspaceId || selectedClubId;
  const [ready, setReady] = useState<Ready | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    setReady(null);
    setError('');
    async function load() {
      const loaded = id === 'new' ? undefined : await loadTacticalAction(id, workspaceId, signal);
      const scope = loaded?.action.workspaceId ?? workspaceId;
      let coaches: Ready['coaches'] = [];
      if (edit) {
        const action = loaded?.action;
        coaches = action?.assignedCoach
          ? [{ id: action.coachId, name: action.coachName, image: action.coachImage ?? null }]
          : (await clubApiFetch<{ items: ClubCoach[] }>(inSelectedWorkspace('/api/club/coaches', scope), { signal }))
            .items.map((coach) => ({ id: coach.id, name: coachFullName(coach), image: coach.image }));
      }
      if (!signal.aborted) setReady({ ...loaded, coaches });
    }
    void load().catch((reason: Error) => { if (!signal.aborted) setError(reason.message); });
    return () => controller.abort();
  }, [id, edit, workspaceId]);

  if (!ready) {
    return (
      <WhiteboardLayout title={id === 'new' ? 'New Tactical Action' : 'Tactical Action'} editor>
        <p role={error ? 'alert' : 'status'}>{error || 'Loading Tactical Action…'}</p>
      </WhiteboardLayout>
    );
  }

  return (
    <StoryEditor
      key={`${id}:${edit}:${ready.action?.workspaceId ?? workspaceId}`}
      story={newStory}
      persistence={{
        edit, initialCoachId, workspaceId: ready.action?.workspaceId ?? workspaceId,
        action: ready.action, coaches: ready.coaches, recording: ready.recording,
      }}
    />
  );
}
