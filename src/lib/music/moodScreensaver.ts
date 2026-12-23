/**
 * Mood Music screensaver: shared client state.
 *
 * Mood Music "pauses" the system while the operator is away from the reception: a playlist
 * plays in the central frame until someone presses Close. It starts when a section is clicked
 * in the Mood Music panel (manual) or after a period without activity (idle).
 * <MoodMusicScreensaver /> (mounted once per app shell) renders it; this module holds the state.
 */

export type MoodScreensaverItem = {
  id: number;
  title: string;
  playlistid: string;
};

export type MoodScreensaverState = {
  item: MoodScreensaverItem;
  trigger: 'manual' | 'idle';
  startedAt: number;
} | null;

let state: MoodScreensaverState = null;
const listeners = new Set<() => void>();

function emit() {
  for (const listener of listeners) listener();
}

export function subscribeMoodScreensaver(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getMoodScreensaver(): MoodScreensaverState {
  return state;
}

export function startMoodScreensaver(item: MoodScreensaverItem, trigger: 'manual' | 'idle') {
  state = { item, trigger, startedAt: Date.now() };
  emit();
}

export function stopMoodScreensaver() {
  if (!state) return;
  state = null;
  emit();
}

// —— One rendering host at a time (shells can briefly overlap during navigation) ——

const hosts: symbol[] = [];

/** Registers a mounted host; returns the unregister function. */
export function registerMoodScreensaverHost(token: symbol): () => void {
  hosts.push(token);
  emit();
  return () => {
    const index = hosts.indexOf(token);
    if (index >= 0) hosts.splice(index, 1);
    emit();
  };
}

export function isMoodScreensaverOwner(token: symbol): boolean {
  return hosts[0] === token;
}

// —— Idle delay (per browser: each reception PC chooses its own) ——

const IDLE_MINUTES_KEY = 'movesbook.moodMusic.idleMinutes';
/** 0 = automatic start off. */
export const MOOD_IDLE_MINUTE_OPTIONS = [0, 1, 2, 5, 10, 15, 30] as const;
export const DEFAULT_MOOD_IDLE_MINUTES = 5;

export function getMoodIdleMinutes(): number {
  if (typeof window === 'undefined') return 0;
  try {
    const raw = window.localStorage.getItem(IDLE_MINUTES_KEY);
    if (raw === null) return DEFAULT_MOOD_IDLE_MINUTES;
    const value = Number(raw);
    return (MOOD_IDLE_MINUTE_OPTIONS as readonly number[]).includes(value)
      ? value
      : DEFAULT_MOOD_IDLE_MINUTES;
  } catch {
    return DEFAULT_MOOD_IDLE_MINUTES;
  }
}

export function setMoodIdleMinutes(minutes: number) {
  try {
    window.localStorage.setItem(IDLE_MINUTES_KEY, String(minutes));
  } catch {
    /* storage unavailable: setting just won't persist */
  }
  emit();
}
