/**
 * Build YouTube embed URL.
 * Legacy PHP clubs/show_video always uses videoseries?list= for playlist ids.
 * Single video ids fall back to a looped embed.
 */
/** True when the stored id is a YouTube playlist id (not a single video id). */
export function isMoodMusicPlaylistId(playlistOrVideoId: string): boolean {
  const id = playlistOrVideoId.trim();
  return /^(PL|UU|LL|FL|OL|RD)/i.test(id) || id.length > 20;
}

/**
 * YouTube playlist id from a link such as youtube.com/playlist?list=PL… or watch?v=…&list=PL….
 * Mixes (list=RD…) are skipped: YouTube builds them per viewer and they do not load
 * as a playlist in the embedded player, so those links stay single videos.
 */
export function extractYouTubePlaylistId(url: string): string | null {
  const u = (url || '').trim();
  if (!/(^|\/\/|\.)(youtube\.com|youtube-nocookie\.com|youtu\.be)\//i.test(u)) return null;
  const m = u.match(/[?&]list=([A-Za-z0-9_-]+)/);
  const id = m?.[1] ?? null;
  if (!id || /^RD/i.test(id)) return null;
  return id;
}

export function moodMusicEmbedUrl(playlistOrVideoId: string): string {
  const id = playlistOrVideoId.trim();
  if (!id) return '';
  if (isMoodMusicPlaylistId(id)) {
    // Exact legacy PHP embed query.
    return `https://www.youtube.com/embed/videoseries?list=${encodeURIComponent(id)}&autoplay=1&loop=1&controls=0`;
  }
  return `https://www.youtube.com/embed/${encodeURIComponent(id)}?autoplay=1&loop=1&playlist=${encodeURIComponent(id)}&controls=0`;
}
