'use client';

import { ListVideo } from 'lucide-react';
import { extractYouTubePlaylistId } from '@/lib/music/moodMusicEmbed';
import { useYouTubePlaylistCount } from '@/lib/music/youtubePlaylistCounts';

/**
 * "≡ 56 videos" badge in the bottom-right corner of a music image, like YouTube shows on
 * playlists. Renders nothing unless `url` is a YouTube playlist link. The parent must be
 * `position: relative`.
 */
export default function YouTubePlaylistCountBadge({
  url,
  className = '',
}: {
  url: string | null | undefined;
  className?: string;
}) {
  const playlistId = url ? extractYouTubePlaylistId(url) : null;
  const count = useYouTubePlaylistCount(playlistId);
  if (!playlistId) return null;

  const label =
    typeof count === 'number' ? `${count} ${count === 1 ? 'video' : 'videos'}` : 'Playlist';

  return (
    <span
      className={`pointer-events-none absolute bottom-1 right-1 z-[1] inline-flex items-center gap-1 rounded bg-black/75 px-1.5 py-0.5 text-[10px] font-semibold leading-none text-white shadow ${className}`}
      title={`YouTube playlist: ${label}`}
    >
      <ListVideo className="h-3 w-3 shrink-0" strokeWidth={2.25} aria-hidden />
      {label}
    </span>
  );
}
