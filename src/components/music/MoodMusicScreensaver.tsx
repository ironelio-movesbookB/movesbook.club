'use client';

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import MoodMusicPlayer from './MoodMusicPlayer';
import {
  getMoodIdleMinutes,
  getMoodScreensaver,
  isMoodScreensaverOwner,
  registerMoodScreensaverHost,
  startMoodScreensaver,
  stopMoodScreensaver,
  subscribeMoodScreensaver,
  type MoodScreensaverItem,
} from '@/lib/music/moodScreensaver';

/** Put this attribute on the shell's central frame; the screensaver covers that element. */
export const MOOD_MUSIC_FRAME_ATTR = 'data-mood-music-frame';

/** Input that counts as "the operator is here" (resets the idle timer). */
const ACTIVITY_EVENTS = ['mousemove', 'mousedown', 'keydown', 'wheel', 'touchstart', 'scroll'] as const;
const IDLE_CHECK_MS = 5000;
/** Clicking one of these outside the player means another page / panel is being opened. */
const NAVIGATION_SELECTOR =
  'a[href], button, [role="button"], [role="link"], [role="menuitem"], [role="tab"], summary';
const MIN_FRAME_PX = 200;

type FrameRect = { top: number; left: number; width: number; height: number };

function findFrame(): HTMLElement | null {
  const nodes = document.querySelectorAll<HTMLElement>(`[${MOOD_MUSIC_FRAME_ATTR}]`);
  for (const node of Array.from(nodes)) {
    const r = node.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) return node;
  }
  return null;
}

/** Visible part of the central frame; whole viewport if there is no usable frame. */
function frameRect(frame: HTMLElement | null): FrameRect {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const full = { top: 0, left: 0, width: vw, height: vh };
  if (!frame) return full;
  const r = frame.getBoundingClientRect();
  const top = Math.max(r.top, 0);
  const left = Math.max(r.left, 0);
  const width = Math.min(r.right, vw) - left;
  const height = Math.min(r.bottom, vh) - top;
  if (width < MIN_FRAME_PX || height < MIN_FRAME_PX) return full;
  return { top, left, width, height };
}

type MoodMusicScreensaverProps = {
  /** Superadmin panel: authenticate with adminToken instead of token. */
  adminContext?: boolean;
};

/**
 * Mood Music screensaver host. Mount once per app shell, and mark the central frame with
 * MOOD_MUSIC_FRAME_ATTR. Opens when a section is clicked, or by itself after the idle delay
 * chosen in the Mood Music panel (first section in the list order). It is a normal player:
 * any track of the playlist can be picked. It closes with its Close button, or by itself when
 * another page or panel is opened (URL change, or a link / button clicked outside the player).
 */
export default function MoodMusicScreensaver({ adminContext = false }: MoodMusicScreensaverProps) {
  const [hostToken] = useState(() => Symbol('mood-music-screensaver'));
  useEffect(() => registerMoodScreensaverHost(hostToken), [hostToken]);

  const isOwner = useSyncExternalStore(
    subscribeMoodScreensaver,
    () => isMoodScreensaverOwner(hostToken),
    () => false
  );
  const active = useSyncExternalStore(subscribeMoodScreensaver, getMoodScreensaver, () => null);
  const idleMinutes = useSyncExternalStore(subscribeMoodScreensaver, getMoodIdleMinutes, () => 0);

  const [rect, setRect] = useState<FrameRect | null>(null);
  const lastActivityRef = useRef(0);
  const startingRef = useRef(false);
  const overlayRef = useRef<HTMLDivElement>(null);

  const getAuthToken = useCallback(() => {
    if (typeof window === 'undefined') return null;
    return adminContext ? localStorage.getItem('adminToken') : localStorage.getItem('token');
  }, [adminContext]);

  // —— Track operator activity ——
  useEffect(() => {
    if (!isOwner) return;
    lastActivityRef.current = Date.now();
    const onActivity = () => {
      lastActivityRef.current = Date.now();
    };
    // Coming back to the tab counts as activity, so it does not start the moment you return.
    const onVisibility = () => {
      if (document.visibilityState === 'visible') lastActivityRef.current = Date.now();
    };
    const opts = { capture: true, passive: true } as const;
    for (const type of ACTIVITY_EVENTS) window.addEventListener(type, onActivity, opts);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      for (const type of ACTIVITY_EVENTS) window.removeEventListener(type, onActivity, opts);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [isOwner]);

  // —— Idle → start the first section (list order) ——
  useEffect(() => {
    if (!isOwner || idleMinutes <= 0) return;
    const limitMs = idleMinutes * 60_000;
    const timer = setInterval(() => {
      if (getMoodScreensaver() || startingRef.current) return;
      if (document.visibilityState !== 'visible') return;
      if (Date.now() - lastActivityRef.current < limitMs) return;

      startingRef.current = true;
      const token = getAuthToken();
      fetch('/api/music/mood', { headers: token ? { Authorization: `Bearer ${token}` } : {} })
        .then((res) => (res.ok ? res.json() : Promise.reject(new Error(`HTTP ${res.status}`))))
        .then((data: { items?: MoodScreensaverItem[] }) => {
          const first = Array.isArray(data.items) ? data.items[0] : undefined;
          if (!first) throw new Error('No mood music sections');
          // Still idle and nothing started meanwhile?
          if (getMoodScreensaver() || Date.now() - lastActivityRef.current < limitMs) return;
          startMoodScreensaver(
            { id: first.id, title: first.title, playlistid: first.playlistid },
            'idle'
          );
        })
        .catch((e) => {
          console.error('Mood Music screensaver:', e);
          // Do not retry every few seconds: wait another full idle period.
          lastActivityRef.current = Date.now();
        })
        .finally(() => {
          startingRef.current = false;
        });
    }, IDLE_CHECK_MS);
    return () => clearInterval(timer);
  }, [isOwner, idleMinutes, getAuthToken]);

  const close = useCallback(() => {
    lastActivityRef.current = Date.now();
    stopMoodScreensaver();
  }, []);

  // —— Close when another panel is opened: a link / button clicked outside the player ——
  // (club & athlete panels switch without changing the URL, so the URL check alone misses them)
  useEffect(() => {
    if (!isOwner || !active) return;
    const onClick = (event: MouseEvent) => {
      const target = event.target as Element | null;
      if (!target || overlayRef.current?.contains(target)) return;
      if (target.closest(NAVIGATION_SELECTOR)) close();
    };
    document.addEventListener('click', onClick, true);
    return () => document.removeEventListener('click', onClick, true);
  }, [isOwner, active, close]);

  // —— Follow the central frame's position and size while showing; close on page change ——
  useEffect(() => {
    if (!isOwner || !active) return;
    const startUrl = window.location.pathname + window.location.search;
    let raf = 0;
    let lastKey = '';
    const tick = () => {
      // Another page or ?panel= opened (links, router.push, browser Back…).
      if (window.location.pathname + window.location.search !== startUrl) {
        close();
        return;
      }
      const next = frameRect(findFrame());
      const key = `${next.top}|${next.left}|${next.width}|${next.height}`;
      if (key !== lastKey) {
        lastKey = key;
        setRect(next);
      }
      raf = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(raf);
  }, [isOwner, active, close]);

  if (!isOwner || !active || !rect || typeof document === 'undefined') return null;

  return createPortal(
    <div
      ref={overlayRef}
      role="dialog"
      aria-label={`Mood Music: ${active.item.title}`}
      className="fixed z-[60] flex flex-col overflow-hidden bg-black shadow-2xl"
      style={rect}
    >
      <div className="flex shrink-0 items-center justify-between gap-3 bg-[#1F2C4C] px-4 py-2 text-white">
        <span className="truncate font-[Arial,Helvetica,sans-serif] text-base font-semibold">
          Mood Music · {active.item.title}
        </span>
        <button
          type="button"
          onClick={close}
          className="shrink-0 rounded px-2 py-1 text-sm text-white/90 hover:bg-white/10"
        >
          Close
        </button>
      </div>
      <div className="flex min-h-0 flex-1 flex-col">
        <MoodMusicPlayer
          key={`${active.item.id}-${active.startedAt}`}
          playlistOrVideoId={active.item.playlistid}
          title={active.item.title}
          getAuthToken={getAuthToken}
          fill
        />
      </div>
    </div>,
    document.body
  );
}
