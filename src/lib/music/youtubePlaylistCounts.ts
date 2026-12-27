'use client';

import { useCallback, useSyncExternalStore } from 'react';

/**
 * Number of videos in YouTube playlists, shared by every music tile on the page.
 * Tiles that mount together are asked for in one request (/api/music/youtube-playlist-counts).
 */

/** number = videos in the playlist; null = unknown (private, removed, unreadable). */
const cache = new Map<string, number | null>();
const listeners = new Map<string, Set<() => void>>();
const queued = new Set<string>();
const inFlight = new Set<string>();
let flushTimer: ReturnType<typeof setTimeout> | null = null;
const MAX_PER_REQUEST = 50;
const BATCH_DELAY_MS = 30;

function getToken(): string | null {
  if (typeof window === 'undefined') return null;
  return localStorage.getItem('adminToken') || localStorage.getItem('token');
}

function notify(id: string) {
  listeners.get(id)?.forEach((fn) => fn());
}

async function fetchChunk(ids: string[], token: string) {
  let counts: Record<string, unknown> | null = null;
  try {
    const res = await fetch(
      `/api/music/youtube-playlist-counts?ids=${encodeURIComponent(ids.join(','))}`,
      { headers: { Authorization: `Bearer ${token}` } }
    );
    if (res.ok) {
      const data = (await res.json()) as { counts?: Record<string, unknown> };
      counts = data.counts ?? {};
    }
  } catch {
    /* network error: asked again the next time a tile mounts */
  }
  for (const id of ids) {
    inFlight.delete(id);
    if (counts) {
      const value = counts[id];
      cache.set(id, typeof value === 'number' ? value : null);
      notify(id);
    }
  }
}

function flush() {
  flushTimer = null;
  const token = getToken();
  const ids = Array.from(queued);
  queued.clear();
  if (!token) return; // not signed in: the badge shows "Playlist" without a number
  for (let i = 0; i < ids.length; i += MAX_PER_REQUEST) {
    const chunk = ids.slice(i, i + MAX_PER_REQUEST);
    chunk.forEach((id) => inFlight.add(id));
    void fetchChunk(chunk, token);
  }
}

function request(id: string) {
  if (cache.has(id) || inFlight.has(id) || queued.has(id)) return;
  queued.add(id);
  if (!flushTimer) flushTimer = setTimeout(flush, BATCH_DELAY_MS);
}

/**
 * Videos in the YouTube playlist `playlistId`.
 * undefined while loading (or no id), null when unknown, otherwise the count.
 */
export function useYouTubePlaylistCount(playlistId: string | null): number | null | undefined {
  const subscribe = useCallback(
    (onChange: () => void) => {
      if (!playlistId) return () => undefined;
      let set = listeners.get(playlistId);
      if (!set) {
        set = new Set();
        listeners.set(playlistId, set);
      }
      set.add(onChange);
      request(playlistId);
      return () => {
        set?.delete(onChange);
      };
    },
    [playlistId]
  );
  const getSnapshot = useCallback(
    () => (playlistId ? cache.get(playlistId) : undefined),
    [playlistId]
  );
  return useSyncExternalStore(subscribe, getSnapshot, () => undefined);
}
