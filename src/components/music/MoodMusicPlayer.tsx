'use client';

import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { ListMusic, Loader2, Play } from 'lucide-react';
import { isMoodMusicPlaylistId, moodMusicEmbedUrl } from '@/lib/music/moodMusicEmbed';

// —— Minimal YouTube IFrame Player API typings (only what we use) ——
type YTPlayer = {
  destroy(): void;
  getPlaylist(): string[] | null;
  getPlaylistIndex(): number;
  playVideoAt(index: number): void;
  setLoop(loop: boolean): void;
  playVideo(): void;
  pauseVideo(): void;
  stopVideo(): void;
  nextVideo(): void;
  previousVideo(): void;
};
type YTNamespace = {
  Player: new (el: HTMLElement, opts: Record<string, unknown>) => YTPlayer;
};

declare global {
  interface Window {
    YT?: YTNamespace;
    onYouTubeIframeAPIReady?: () => void;
  }
}

let ytApiPromise: Promise<YTNamespace> | null = null;

/** Loads https://www.youtube.com/iframe_api once per page. */
function loadYouTubeIframeApi(): Promise<YTNamespace> {
  if (typeof window === 'undefined') return Promise.reject(new Error('No window'));
  if (window.YT?.Player) return Promise.resolve(window.YT);
  if (!ytApiPromise) {
    ytApiPromise = new Promise<YTNamespace>((resolve, reject) => {
      const prev = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = () => {
        prev?.();
        if (window.YT?.Player) resolve(window.YT);
        else reject(new Error('YouTube API unavailable'));
      };
      const script = document.createElement('script');
      script.src = 'https://www.youtube.com/iframe_api';
      script.async = true;
      script.onerror = () => {
        ytApiPromise = null;
        script.remove();
        reject(new Error('Failed to load YouTube API'));
      };
      document.head.appendChild(script);
    });
  }
  return ytApiPromise;
}

type MoodMusicPlayerProps = {
  /** Stored playlistid column: a YouTube playlist id, or a single video id. */
  playlistOrVideoId: string;
  title: string;
  getAuthToken: () => string | null;
  /** Fill the parent's height (screensaver) instead of the fixed 550px player. */
  fill?: boolean;
  /** Start playing as soon as the player loads. Default true (Mood Music). */
  autoplay?: boolean;
  /** Repeat the playlist forever. Default true (Mood Music). */
  loop?: boolean;
  /** Show YouTube's own controls (seek bar, volume). Default false (Mood Music). */
  controls?: boolean;
  /** Width of the song list beside the player on large screens. Default lg:w-80. */
  asideWidthClass?: string;
  /** Playing / paused / stopped changes, for callers with their own buttons (My Music). */
  onStatusChange?: (status: MoodMusicPlayerStatus) => void;
  /** The last song finished (only fires when loop is false). */
  onEnded?: () => void;
};

export type MoodMusicPlayerStatus = 'playing' | 'paused' | 'stopped';

/** Remote control for callers that draw their own Play / Next / … buttons (My Music player). */
export type MoodMusicPlayerHandle = {
  play(): void;
  pause(): void;
  stop(): void;
  /** Next song of the playlist. False when already on the last song (or not a playlist). */
  next(): boolean;
  /** Previous song of the playlist. False when already on the first song (or not a playlist). */
  prev(): boolean;
};

const PLAYER_HEIGHT = 550;

/**
 * Mood Music player: YouTube playlist on the left, its songs on the right.
 * The song ids come from the IFrame API (player.getPlaylist()); clicking a song
 * calls player.playVideoAt(i). Falls back to the plain legacy embed if the API cannot load.
 */
const MoodMusicPlayer = forwardRef<MoodMusicPlayerHandle, MoodMusicPlayerProps>(function MoodMusicPlayer(
  {
    playlistOrVideoId,
    title,
    getAuthToken,
    fill = false,
    autoplay = true,
    loop = true,
    controls = false,
    asideWidthClass = 'lg:w-80',
    onStatusChange,
    onEnded,
  },
  ref
) {
  const id = playlistOrVideoId.trim();
  const isPlaylist = isMoodMusicPlaylistId(id);

  const hostRef = useRef<HTMLDivElement>(null);
  const playerRef = useRef<YTPlayer | null>(null);
  const listRef = useRef<HTMLOListElement>(null);
  /** True once onReady fired: YouTube ignores commands before that. */
  const readyRef = useRef(false);
  /** play() was asked before the player was ready → start it in onReady. */
  const pendingPlayRef = useRef(false);
  // Read when the player is created / an event fires, so changing them never rebuilds the player.
  const optionsRef = useRef({ autoplay, loop, controls });
  optionsRef.current = { autoplay, loop, controls };
  const onStatusChangeRef = useRef(onStatusChange);
  onStatusChangeRef.current = onStatusChange;
  const onEndedRef = useRef(onEnded);
  onEndedRef.current = onEnded;

  useImperativeHandle(
    ref,
    () => ({
      play: () => {
        if (!readyRef.current) {
          pendingPlayRef.current = true;
          return;
        }
        try {
          playerRef.current?.playVideo();
        } catch (e) {
          console.error(e);
        }
      },
      pause: () => {
        pendingPlayRef.current = false;
        try {
          playerRef.current?.pauseVideo();
        } catch (e) {
          console.error(e);
        }
      },
      stop: () => {
        pendingPlayRef.current = false;
        try {
          playerRef.current?.stopVideo();
        } catch (e) {
          console.error(e);
        }
        onStatusChangeRef.current?.('stopped');
      },
      next: () => {
        const player = playerRef.current;
        if (!player || !readyRef.current) return false;
        try {
          const list = player.getPlaylist();
          const index = player.getPlaylistIndex();
          if (!Array.isArray(list) || index < 0 || index >= list.length - 1) return false;
          player.nextVideo();
          return true;
        } catch {
          return false;
        }
      },
      prev: () => {
        const player = playerRef.current;
        if (!player || !readyRef.current) return false;
        try {
          const list = player.getPlaylist();
          const index = player.getPlaylistIndex();
          if (!Array.isArray(list) || index <= 0) return false;
          player.previousVideo();
          return true;
        } catch {
          return false;
        }
      },
    }),
    []
  );

  const [apiFailed, setApiFailed] = useState(false);
  const [videoIds, setVideoIds] = useState<string[]>([]);
  /** True when YouTube never returned the playlist (deleted, private or blocked). */
  const [listUnavailable, setListUnavailable] = useState(false);
  const [currentIndex, setCurrentIndex] = useState(-1);
  const [titles, setTitles] = useState<Record<string, string | null>>({});
  const [titlesLoading, setTitlesLoading] = useState(false);

  // —— Create the YouTube player ——
  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    let pollTimer: ReturnType<typeof setInterval> | null = null;
    const host = hostRef.current;

    setVideoIds([]);
    setCurrentIndex(-1);
    setApiFailed(false);
    setListUnavailable(false);
    readyRef.current = false;

    const syncPlaylist = () => {
      const player = playerRef.current;
      if (!player || cancelled) return false;
      try {
        const list = player.getPlaylist();
        if (Array.isArray(list) && list.length > 0) {
          setVideoIds((prev) =>
            prev.length === list.length && prev.every((v, i) => v === list[i]) ? prev : [...list]
          );
          setCurrentIndex(player.getPlaylistIndex());
          setListUnavailable(false);
          return true;
        }
      } catch {
        /* player not ready yet */
      }
      return false;
    };

    loadYouTubeIframeApi()
      .then((YT) => {
        if (cancelled || !host) return;
        const target = document.createElement('div');
        host.appendChild(target);
        const opts = optionsRef.current;
        const common = {
          autoplay: opts.autoplay ? 1 : 0,
          loop: opts.loop ? 1 : 0,
          controls: opts.controls ? 1 : 0,
        };
        const playerVars: Record<string, string | number> = isPlaylist
          ? { listType: 'playlist', list: id, ...common }
          : // `playlist` = the same id makes a single video loop.
            { ...common, ...(opts.loop ? { playlist: id } : {}) };
        playerRef.current = new YT.Player(target, {
          width: '100%',
          height: '100%',
          ...(isPlaylist ? {} : { videoId: id }),
          playerVars,
          events: {
            onReady: () => {
              if (cancelled) return;
              readyRef.current = true;
              try {
                playerRef.current?.setLoop(optionsRef.current.loop);
                if (pendingPlayRef.current) {
                  pendingPlayRef.current = false;
                  playerRef.current?.playVideo();
                }
              } catch {
                /* ignore */
              }
              // The playlist is sometimes filled a moment after onReady.
              if (!syncPlaylist() && isPlaylist) {
                let tries = 0;
                pollTimer = setInterval(() => {
                  tries += 1;
                  const ok = syncPlaylist();
                  if (ok || tries >= 20) {
                    if (pollTimer) clearInterval(pollTimer);
                    pollTimer = null;
                    if (!ok && !cancelled) setListUnavailable(true);
                  }
                }, 500);
              }
            },
            // Fires on every song change → keep the highlighted row in sync.
            onStateChange: (event: { data: number }) => {
              syncPlaylist();
              // YouTube states: -1 unstarted, 0 ended, 1 playing, 2 paused, 3 buffering, 5 cued.
              if (event.data === 1) onStatusChangeRef.current?.('playing');
              else if (event.data === 2) onStatusChangeRef.current?.('paused');
              else if (event.data === 0 && !optionsRef.current.loop) {
                // A playlist goes on by itself; only the end of its last song is the end.
                let isLast = true;
                try {
                  const list = playerRef.current?.getPlaylist();
                  const index = playerRef.current?.getPlaylistIndex() ?? -1;
                  if (Array.isArray(list) && list.length > 0) isLast = index >= list.length - 1;
                } catch {
                  /* single video */
                }
                if (isLast) {
                  onStatusChangeRef.current?.('stopped');
                  onEndedRef.current?.();
                }
              }
            },
            // e.g. "This video is unavailable" for a deleted playlist.
            onError: () => {
              if (!syncPlaylist() && isPlaylist && !cancelled) setListUnavailable(true);
            },
          },
        });
      })
      .catch((e) => {
        console.error(e);
        if (!cancelled) setApiFailed(true);
      });

    return () => {
      cancelled = true;
      if (pollTimer) clearInterval(pollTimer);
      try {
        playerRef.current?.destroy();
      } catch {
        /* ignore */
      }
      playerRef.current = null;
      readyRef.current = false;
      if (host) host.innerHTML = '';
    };
  }, [id, isPlaylist]);

  // —— Song titles (server proxy to YouTube oEmbed) ——
  useEffect(() => {
    const missing = videoIds.filter((v) => !(v in titles));
    if (missing.length === 0) return;
    let cancelled = false;
    setTitlesLoading(true);
    const token = getAuthToken();
    fetch(`/api/music/mood/titles?ids=${encodeURIComponent(missing.join(','))}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    })
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error('titles'))))
      .then((data: { titles?: Record<string, string | null> }) => {
        if (cancelled) return;
        const got = data.titles ?? {};
        setTitles((prev) => {
          const next = { ...prev };
          for (const v of missing) next[v] = v in got ? got[v] : null;
          return next;
        });
      })
      .catch((e) => console.error(e))
      .finally(() => {
        if (!cancelled) setTitlesLoading(false);
      });
    return () => {
      cancelled = true;
    };
    // titles intentionally omitted: only refetch when the playlist changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [videoIds, getAuthToken]);

  // —— Keep the playing song visible in the list (without scrolling the page) ——
  useEffect(() => {
    const list = listRef.current;
    if (!list || currentIndex < 0) return;
    const row = list.querySelector<HTMLElement>(`[data-index="${currentIndex}"]`);
    if (!row) return;
    const top = row.offsetTop;
    const bottom = top + row.offsetHeight;
    if (top < list.scrollTop) list.scrollTop = top;
    else if (bottom > list.scrollTop + list.clientHeight) list.scrollTop = bottom - list.clientHeight;
  }, [currentIndex, videoIds]);

  const playAt = useCallback((index: number) => {
    try {
      playerRef.current?.playVideoAt(index);
      setCurrentIndex(index);
    } catch (e) {
      console.error(e);
    }
  }, []);

  if (!id) {
    return <p className="p-8 text-center text-sm text-white/70">Missing video link.</p>;
  }

  if (apiFailed) {
    // Legacy behaviour: plain embed, no song list.
    return (
      <iframe
        title={title}
        width="100%"
        height={fill ? undefined : PLAYER_HEIGHT}
        src={moodMusicEmbedUrl(id)}
        className={`w-full flex-1 border-0 ${fill ? 'h-full' : 'min-h-[550px]'}`}
        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
        allowFullScreen
      />
    );
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
      <div
        ref={hostRef}
        className={`w-full min-w-0 flex-1 [&>iframe]:h-full [&>iframe]:w-full ${
          fill ? 'min-h-[200px]' : ''
        }`}
        style={fill ? undefined : { height: PLAYER_HEIGHT }}
      />

      {isPlaylist ? (
        <aside
          className={`flex w-full shrink-0 flex-col border-t border-white/10 bg-black ${asideWidthClass} lg:border-l lg:border-t-0 ${
            fill ? 'max-h-[40%] lg:max-h-none' : ''
          }`}
          style={fill ? undefined : { maxHeight: PLAYER_HEIGHT }}
          aria-label="Songs in this playlist"
        >
          <div className="flex items-center gap-2 border-b border-white/10 px-3 py-2.5 text-white">
            <ListMusic className="h-4 w-4 shrink-0 text-white/80" aria-hidden />
            <span className="truncate font-[Arial,Helvetica,sans-serif] text-sm font-semibold">
              Playlist
            </span>
            {videoIds.length > 0 ? (
              <span className="ml-auto shrink-0 text-xs text-white/60">
                {currentIndex >= 0 ? `${currentIndex + 1} / ` : ''}
                {videoIds.length} songs
              </span>
            ) : null}
          </div>

          {videoIds.length === 0 && listUnavailable ? (
            <p className="flex flex-1 items-center justify-center px-4 py-10 text-center text-sm text-white/60">
              Song list unavailable for this playlist.
            </p>
          ) : videoIds.length === 0 ? (
            <div className="flex flex-1 items-center justify-center gap-2 py-10 text-sm text-white/60">
              <Loader2 className="h-4 w-4 animate-spin" />
              Loading playlist…
            </div>
          ) : (
            <ol ref={listRef} className="relative min-h-0 flex-1 overflow-y-auto py-1">
              {videoIds.map((videoId, index) => {
                const active = index === currentIndex;
                const songTitle = titles[videoId];
                const label =
                  songTitle ??
                  (videoId in titles
                    ? 'Unavailable video'
                    : titlesLoading
                      ? 'Loading…'
                      : `Song ${index + 1}`);
                return (
                  <li key={`${videoId}-${index}`} data-index={index}>
                    <button
                      type="button"
                      onClick={() => playAt(index)}
                      className={`flex w-full items-center gap-2.5 border-l-2 px-2.5 py-1.5 text-left transition-colors ${
                        active
                          ? 'border-amber-400 bg-white/15'
                          : 'border-transparent hover:bg-white/10'
                      }`}
                      aria-current={active ? 'true' : undefined}
                      title={songTitle ?? undefined}
                    >
                      <span className="w-5 shrink-0 text-center text-xs text-white/60">
                        {active ? (
                          <Play className="mx-auto h-3.5 w-3.5 fill-amber-400 text-amber-400" />
                        ) : (
                          index + 1
                        )}
                      </span>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={`https://i.ytimg.com/vi/${encodeURIComponent(videoId)}/default.jpg`}
                        alt=""
                        width={64}
                        height={36}
                        loading="lazy"
                        className="h-9 w-16 shrink-0 rounded-sm bg-white/10 object-cover"
                      />
                      <span
                        className={`line-clamp-2 font-[Arial,Helvetica,sans-serif] text-xs leading-snug ${
                          active ? 'font-semibold text-amber-300' : 'text-white/90'
                        }`}
                      >
                        {label}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ol>
          )}
        </aside>
      ) : null}
    </div>
  );
});

export default MoodMusicPlayer;
