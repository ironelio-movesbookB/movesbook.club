import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { FastForward, Pause, Play, Rewind, Square } from 'lucide-react';
import type { SavedFrameAttachment } from './FrameAttachment';
import RecordingFrames, { formatRecordingTime, type TacticalPlaybackFrame } from './RecordingFrames';
import { primaryAction, secondaryAction } from './WhiteboardLayout';

const playbackSpeeds = [
  { rate: 0.5, label: '0.5×', title: 'Half speed' },
  { rate: 1, label: '1×', title: 'Normal speed' },
  { rate: 1.5, label: '1.5×', title: '1.5× speed' },
  { rate: 2, label: '2×', title: '2× speed' },
  { rate: 3, label: '3×', title: '3× speed' },
] as const;

type PlaybackRate = (typeof playbackSpeeds)[number]['rate'];

function getDuration(video: HTMLVideoElement) {
  const end = Number.isFinite(video.duration) ? video.duration :
    video.seekable.length ? video.seekable.end(video.seekable.length - 1) : 0;
  return Number.isFinite(end) && end > 0 ? end : 0;
}

function playbackEndMs(video: HTMLVideoElement | null) {
  const end = video ? getDuration(video) : 0;
  return end ? end * 1000 : Infinity;
}

export default function RecordingPlayback({
  videoUrl, frames, onCommentChange, onAttachmentChange, visible = true,
  initialPositionMs, onPausedPositionChange, toolbarExtras,
}: {
  videoUrl: string;
  visible?: boolean;
  toolbarExtras?: ReactNode;
  initialPositionMs?: number;
  onPausedPositionChange?: (timestampMs: number | null) => void;
  frames: readonly TacticalPlaybackFrame[];
  onCommentChange?: (index: number, comment: string) => void;
  onAttachmentChange?: (index: number, attachment: SavedFrameAttachment | undefined) => void;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const highlightEnabled = useRef(false);
  const lastCheckedMs = useRef(-1);
  const seekTargetMs = useRef<number | null>(null);
  const [pauseAtPoints, setPauseAtPoints] = useState(false);
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const [playing, setPlaying] = useState(false);
  const [duration, setDuration] = useState(0);
  const [rate, setRate] = useState<PlaybackRate>(1);
  const [timeMs, setTimeMs] = useState(0);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!visible) videoRef.current?.pause();
  }, [visible]);

  const syncTime = useCallback((seconds: number) => {
    const ms = seconds * 1000;
    setTimeMs(ms);
    if (!highlightEnabled.current) return;

    // The most recent saved moment stays active until the next one is reached.
    const endMs = playbackEndMs(videoRef.current);
    const next = frames.findIndex(({ timestampMs }) => Math.min(timestampMs, endMs) > ms + .001);
    const index = next === -1 ? frames.length - 1 : next - 1;
    setActiveIndex(index < 0 ? null : index);
  }, [frames]);

  const updatePlayback = useCallback((video: HTMLVideoElement, reachingEnd = false) => {
    if (video.seeking) return;
    const ms = video.currentTime * 1000;
    if (reachingEnd || (!video.paused && !video.ended)) {
      const endMs = playbackEndMs(video);
      const nextPoint = pauseAtPoints && frames.find(({ point, timestampMs }) => {
        const targetMs = Math.min(timestampMs, endMs);
        return point && targetMs > lastCheckedMs.current + .001 && targetMs <= ms + .001;
      });
      if (nextPoint) {
        // Mark the point as passed before seeking so Play can continue from here.
        const targetMs = Math.min(nextPoint.timestampMs, endMs);
        lastCheckedMs.current = targetMs;
        video.pause();
        if (video.currentTime !== targetMs / 1000) {
          seekTargetMs.current = targetMs;
          onPausedPositionChange?.(null);
          video.currentTime = targetMs / 1000;
        } else {
          onPausedPositionChange?.(targetMs);
        }
        syncTime(targetMs / 1000);
        return true;
      }
      lastCheckedMs.current = Math.max(lastCheckedMs.current, ms);
    }
    syncTime(video.currentTime);
  }, [frames, onPausedPositionChange, pauseAtPoints, syncTime]);

  useEffect(() => {
    if (!playing) return;
    let animationId = 0;
    function tick() {
      const video = videoRef.current;
      if (!video || video.paused || video.ended) return;
      updatePlayback(video);
      animationId = requestAnimationFrame(tick);
    }
    animationId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(animationId);
  }, [playing, updatePlayback]);

  function seek(seconds: number) {
    const video = videoRef.current;
    if (!video) return;
    const end = getDuration(video);
    if (!end) return;

    const target = Math.min(end, Math.max(0, seconds));
    highlightEnabled.current = true;
    lastCheckedMs.current = target * 1000;
    if (target === video.currentTime && !video.seeking) {
      if (video.paused) onPausedPositionChange?.(target * 1000);
    } else {
      seekTargetMs.current = target * 1000;
      onPausedPositionChange?.(null);
      video.currentTime = target;
    }
    syncTime(target);
  }

  function skip(seconds: number) {
    const video = videoRef.current;
    if (video) seek(video.currentTime + seconds);
  }

  function stop() {
    const video = videoRef.current;
    if (!video) return;

    highlightEnabled.current = false;
    lastCheckedMs.current = -1;
    seekTargetMs.current = null;
    onPausedPositionChange?.(null);
    video.pause();
    video.currentTime = 0;
    setTimeMs(0);
    setActiveIndex(null);
  }

  function changeSpeed(nextRate: PlaybackRate) {
    const video = videoRef.current;
    if (!video) return;
    video.playbackRate = nextRate;
    setRate(nextRate);
  }

  async function play() {
    const video = videoRef.current;
    if (!video) return;

    setError('');
    onPausedPositionChange?.(null);
    if (video.ended || video.currentTime * 1000 >= playbackEndMs(video)) {
      lastCheckedMs.current = -1;
      video.currentTime = 0;
    }
    try {
      await video.play();
    } catch (reason) {
      if (!(reason instanceof DOMException && reason.name === 'AbortError')) {
        setError('Could not play this recording.');
      }
    }
  }

  const durationMs = duration * 1000;
  const positionMs = Math.min(timeMs, durationMs);

  return (
    <>
      <video
        ref={videoRef}
        aria-label="Pitch recording"
        className="block aspect-[1.67] w-full rounded-t-lg bg-slate-900"
        src={videoUrl}
        playsInline
        onLoadedMetadata={(event) => {
          event.currentTarget.playbackRate = rate;
          setDuration(getDuration(event.currentTarget));
          if (initialPositionMs !== undefined) seek(initialPositionMs / 1000);
        }}
        onDurationChange={(event) => setDuration(getDuration(event.currentTarget))}
        onPlay={(event) => {
          highlightEnabled.current = true;
          onPausedPositionChange?.(null);
          setPlaying(true);
          syncTime(event.currentTarget.currentTime);
        }}
        onPause={(event) => {
          setPlaying(false);
          const video = event.currentTarget;
          if (!video.seeking && !video.ended) onPausedPositionChange?.(video.currentTime * 1000);
        }}
        onTimeUpdate={(event) => updatePlayback(event.currentTarget)}
        onSeeking={() => onPausedPositionChange?.(null)}
        onSeeked={(event) => {
          const video = event.currentTarget;
          const timestampMs = seekTargetMs.current ?? video.currentTime * 1000;
          seekTargetMs.current = null;
          syncTime(video.currentTime);
          if (video.paused && !video.ended) onPausedPositionChange?.(timestampMs);
        }}
        onEnded={(event) => {
          setPlaying(false);
          if (updatePlayback(event.currentTarget, true)) return;
          onPausedPositionChange?.(null);
          highlightEnabled.current = false;
          lastCheckedMs.current = -1;
          setActiveIndex(null);
        }}
        onError={() => setError('Could not load this recording.')}
      />
      <div className="rounded-b-lg bg-slate-900 px-3 pb-1">
        <input
          type="range"
          aria-label="Playback position"
          aria-valuetext={`${formatRecordingTime(positionMs)} of ${formatRecordingTime(durationMs)}`}
          min={0}
          max={durationMs}
          step="any"
          value={positionMs}
          disabled={!duration}
          onChange={(event) => seek(event.currentTarget.valueAsNumber / 1000)}
          className="block h-6 w-full cursor-pointer accent-violet-400 focus-visible:outline focus-visible:outline-2 focus-visible:outline-violet-300 disabled:cursor-default disabled:opacity-50"
        />
      </div>
      <div role="group" aria-label="Playback controls" className="mt-3 flex flex-wrap items-center gap-2">
        <button type="button" className={primaryAction} disabled={!duration || playing} onClick={() => void play()}>
          <Play size={16} /> Play
        </button>
        <button type="button" className={secondaryAction} disabled={!playing} onClick={() => videoRef.current?.pause()}>
          <Pause size={16} /> Pause
        </button>
        <button type="button" className={secondaryAction} disabled={!duration} onClick={() => skip(-5)}>
          <Rewind size={16} /> Back 5 seconds
        </button>
        <button type="button" className={secondaryAction} disabled={!duration} onClick={() => skip(5)}>
          <FastForward size={16} /> Forward 5 seconds
        </button>
        <button type="button" className={secondaryAction} disabled={!duration} onClick={stop}>
          <Square size={15} /> Stop
        </button>
        <span className="ml-1 text-sm tabular-nums text-slate-600">
          {formatRecordingTime(positionMs)} / {formatRecordingTime(durationMs)}
        </span>
        <div role="group" aria-label="Playback speed" className="flex flex-wrap items-center gap-1">
          <span className="mr-1 text-sm font-medium text-slate-700">Speed</span>
          {playbackSpeeds.map(({ rate: option, label, title }) => (
            <button
              key={option}
              type="button"
              title={title}
              aria-pressed={rate === option}
              onClick={() => changeSpeed(option)}
              className={`min-h-8 min-w-9 rounded-md px-2 text-sm font-semibold tabular-nums ${rate === option
                ? 'bg-violet-700 text-white'
                : 'text-violet-800 hover:bg-violet-50'}`}
            >
              {label}
            </button>
          ))}
        </div>
        {toolbarExtras}
      </div>
      {error && <p role="alert" className="mt-2 text-sm text-red-700">{error}</p>}
      <RecordingFrames
        frames={frames}
        onCommentChange={onCommentChange}
        onAttachmentChange={onAttachmentChange}
        activeIndex={activeIndex}
        headerAction={frames.some(({ point }) => point) && (
          <label className="flex items-center gap-2 text-sm text-slate-700">
            <input
              type="checkbox"
              className="accent-violet-700"
              checked={pauseAtPoints}
              onChange={(event) => setPauseAtPoints(event.target.checked)}
            />
            Pause at Freeze and Capture points
          </label>
        )}
        onSeek={duration ? (timestampMs) => seek(timestampMs / 1000) : undefined}
      />
    </>
  );
}
