import { NextRequest, NextResponse } from 'next/server';
import { requireAuthForNews } from '../../auth';

export const dynamic = 'force-dynamic';

/** YouTube video ids are 11 chars of [A-Za-z0-9_-]. */
const VIDEO_ID_RE = /^[A-Za-z0-9_-]{11}$/;
const MAX_IDS = 200;
const CONCURRENCY = 8;

/** In-memory title cache (video titles rarely change). null = unavailable video. */
const titleCache = new Map<string, string | null>();

async function fetchTitle(id: string): Promise<string | null> {
  if (titleCache.has(id)) return titleCache.get(id) ?? null;
  try {
    const url = `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(
      `https://www.youtube.com/watch?v=${id}`
    )}`;
    const res = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(8000) });
    if (!res.ok) {
      // 401/403/404 → private, deleted or not embeddable; cache as unavailable.
      if (res.status === 401 || res.status === 403 || res.status === 404) titleCache.set(id, null);
      return null;
    }
    const data = (await res.json()) as { title?: unknown };
    const title = typeof data.title === 'string' && data.title.trim() ? data.title.trim() : null;
    titleCache.set(id, title);
    return title;
  } catch {
    return null;
  }
}

/**
 * GET ?ids=a,b,c — titles for the videos of a Mood Music playlist.
 * The ids come from the YouTube IFrame player (player.getPlaylist()); YouTube's oEmbed
 * endpoint has no CORS headers, so the lookup is proxied here. No API key needed.
 */
export async function GET(request: NextRequest) {
  const auth = await requireAuthForNews(request);
  if (auth instanceof NextResponse) return auth;

  const raw = request.nextUrl.searchParams.get('ids') ?? '';
  const ids = Array.from(
    new Set(
      raw
        .split(',')
        .map((s) => s.trim())
        .filter((s) => VIDEO_ID_RE.test(s))
    )
  ).slice(0, MAX_IDS);

  const titles: Record<string, string | null> = {};
  let cursor = 0;
  const worker = async () => {
    while (cursor < ids.length) {
      const id = ids[cursor++];
      titles[id] = await fetchTitle(id);
    }
  };
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, ids.length) }, worker));

  return NextResponse.json({ titles });
}
