import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import SharedTacticalAction from '@/components/club/tactics-whiteboard/SharedTacticalAction';
import { createDefaultPlayers } from '@/components/club/tactics-whiteboard/pitchSettings';
import type { TacticalPlaybackFrame } from '@/components/club/tactics-whiteboard/RecordingFrames';
import { tacticalActionDetail } from '@/lib/club/tacticalActions';
import { findSharedTacticalAction, getSharedTacticalBranding } from '@/lib/club/tacticalActionSharing';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Shared Tactical Action',
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
};

export default async function SharedTacticalActionPage({ params }: { params: { id: string; token: string } }) {
  const action = await findSharedTacticalAction(params.id, params.token);
  if (!action) notFound();
  const branding = await getSharedTacticalBranding(action);

  const mediaUrl = (key: string) =>
    `/api/public/tactical-actions/${action.id}/${params.token}/media/${encodeURIComponent(key)}?revision=${encodeURIComponent(action.revision)}`;
  const detail = tacticalActionDetail(action, false, undefined, mediaUrl);
  const frames = detail.frames.map<TacticalPlaybackFrame>(({ imageUrl, attachment, ...frame }) => {
    const images = attachment?.kind === 'images' ? attachment.images : attachment?.kind === 'image' ? [attachment] : null;
    return {
      ...frame,
      image: imageUrl,
      attachment: images
        ? {
            kind: 'shared-images',
            images: images.map(({ url, name }) => ({ url, name })),
            linkUrl: attachment?.kind === 'images' ? attachment.linkUrl : undefined,
          }
        : attachment?.kind === 'link' ? attachment : undefined,
    };
  });
  return (
    <SharedTacticalAction
      branding={branding}
      name={detail.name}
      title={detail.title}
      subtitle={detail.subtitle}
      coachName={branding?.coachName ?? detail.coachName}
      description={detail.description}
      documentHtml={detail.documentHtml}
      videoUrl={detail.videoUrl}
      frames={frames}
      teamCount={detail.pitchSettings?.teamCount ?? 1}
      players={(detail.pitchSettings?.players ?? createDefaultPlayers()).map(({ role }) => ({ role }))}
    />
  );
}
