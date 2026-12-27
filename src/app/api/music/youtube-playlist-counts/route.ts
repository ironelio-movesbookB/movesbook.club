import { NextRequest, NextResponse } from 'next/server';
import { requireAuthForNews } from '../auth';

export const dynamic = 'force-dynamic';

/** YouTube playlist ids: PL…, OL…, UU…, … (mixes RD… are never treated as playlists). */
const PLAYLIST_ID_RE = /^[A-Za-z0-9_-]{10,64}$/;
const MAX_IDS = 50;
const CONCURRENCY = 4;
const FOUND_TTL_MS = 6 * 60 * 60 * 1000;
const MISSING_TTL_MS = 30 * 60 * 1000;

/** In-memory cache: playlist id → number of videos (null = private, deleted or unreadable). */
const countCache = new Map<string, { count: number | null; at: number }>();

function cachedCount(id: string): number | null | undefined {
  const hit = countCache.get(id);
  if (!hit) return undefined;
  const ttl = hit.count === null ? MISSING_TTL_MS : FOUND_TTL_MS;
  if (Date.now() - hit.at > ttl) {
    countCache.delete(id);
    return undefined;
  }
  return hit.count;
}

function toCount(text: string): number | null {
  const n = Number(text.replace(/[.,\s]/g, ''));
  return Number.isFinite(n) && n >= 0 ? n : null;
}

/** Optional: YouTube Data API v3 (set YOUTUBE_API_KEY). 50 playlists per call. */
async function fetchCountsFromApi(ids: string[], apiKey: string): Promise<Map<string, number | null> | null> {
  try {
    const url = `https://www.googleapis.com/youtube/v3/playlists?part=contentDetails&maxResults=50&id=${encodeURIComponent(
      ids.join(',')
    )}&key=${encodeURIComponent(apiKey)}`;
    const res = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(8000) });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      items?: { id?: string; contentDetails?: { itemCount?: number } }[];
    };
    const out = new Map<string, number | null>(ids.map((id) => [id, null]));
    for (const item of data.items ?? []) {
      if (item.id && typeof item.contentDetails?.itemCount === 'number') {
        out.set(item.id, item.contentDetails.itemCount);
      }
    }
    return out;
  } catch {
    return null;
  }
}

/**
 * No API key: read the count from the public playlist page ("56 videos" in its data).
 * English page and the consent cookie, so the text is the same wherever the server runs.
 */
async function fetchCountFromPage(id: string): Promise<number | null | undefined> {
  try {
    const res = await fetch(
      `https://www.youtube.com/playlist?list=${encodeURIComponent(id)}&hl=en&persist_hl=1`,
      {
        cache: 'no-store',
        signal: AbortSignal.timeout(10000),
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36',
          'Accept-Language': 'en-US,en;q=0.9',
          Cookie: 'SOCS=CAI',
        },
      }
    );
    if (res.status === 404) return null;
    if (!res.ok) return undefined; // temporary: do not cache
    const html = await res.text();
    const patterns = [
      /"content":"([\d.,]+) videos?"/,
      /"stats":\[\{"runs":\[\{"text":"([\d.,]+)"\},\{"text":" videos?"/,
      /"numVideosText":\{"runs":\[\{"text":"([\d.,]+)"/,
    ];
    for (const re of patterns) {
      const m = html.match(re);
      if (m?.[1]) {
        const n = toCount(m[1]);
        if (n !== null) return n;
      }
    }
    if (/"content":"No videos"/.test(html)) return 0;
    return null; // private / removed playlist, or a page layout we do not read
  } catch {
    return undefined;
  }
}

/**
 * GET ?ids=PL…,PL… → { counts: { [playlistId]: number | null } }
 * Number of videos in each YouTube playlist, for the "≡ 56 videos" badge on music tiles.
 * null means unknown (private, removed or unreadable).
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
        .filter((s) => PLAYLIST_ID_RE.test(s) && !/^RD/i.test(s))
    )
  ).slice(0, MAX_IDS);

  const counts: Record<string, number | null> = {};
  const missing: string[] = [];
  for (const id of ids) {
    const hit = cachedCount(id);
    if (hit === undefined) missing.push(id);
    else counts[id] = hit;
  }

  let remaining = missing;
  const apiKey = process.env.YOUTUBE_API_KEY?.trim();
  if (apiKey && remaining.length > 0) {
    const fromApi = await fetchCountsFromApi(remaining, apiKey);
    if (fromApi) {
      for (const [id, count] of Array.from(fromApi.entries())) {
        counts[id] = count;
        countCache.set(id, { count, at: Date.now() });
      }
      remaining = [];
    }
  }

  let cursor = 0;
  const worker = async () => {
    while (cursor < remaining.length) {
      const id = remaining[cursor++];
      const count = await fetchCountFromPage(id);
      counts[id] = count ?? null;
      if (count !== undefined) countCache.set(id, { count, at: Date.now() });
    }
  };
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, remaining.length) }, worker));

  return NextResponse.json({ counts });
}
