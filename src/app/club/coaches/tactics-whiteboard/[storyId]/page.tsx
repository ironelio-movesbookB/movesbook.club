import SavedTacticalActionPage from '@/components/club/tactics-whiteboard/SavedTacticalActionPage';
import StoryEditor from '@/components/club/tactics-whiteboard/StoryEditor';
import { stories } from '@/components/club/tactics-whiteboard/stories';

export default function TacticalActionPage({
  params, searchParams,
}: {
  params: { storyId: string };
  searchParams: { mode?: string; coachId?: string; workspaceId?: string };
}) {
  const id = params.storyId;
  const sample = process.env.NODE_ENV === 'development' ? stories.find((story) => story.id === id) : undefined;
  if (sample) return <StoryEditor key={sample.id} story={sample} />;

  return (
    <SavedTacticalActionPage
      id={id}
      edit={id === 'new' || searchParams.mode === 'edit'}
      initialCoachId={searchParams.coachId}
      requestedWorkspaceId={searchParams.workspaceId}
    />
  );
}
