import { useCallback, useEffect, useRef, useState } from 'react';
import { FastForward, Pause, Play, Rewind, Square } from 'lucide-react';
import type { SavedFrameAttachment } from './FrameAttachment';
import RecordingFrames, { formatRecordingTime } from './RecordingFrames';
import { primaryAction, secondaryAction } from './WhiteboardLayout';
import type { SavedRecordingFrame } from './usePitchRecording';

function getDuration(video: HTMLVideoElement) {
  const end = Number.isFinite(video.duration) ? video.duration :
    video.seekable.length ? video.seekable.end(video.seekable.length - 1) : 0;
  return Number.isFinite(end) && end > 0 ? end : 0;
}

export default function RecordingPlayback({
  videoUrl, frames, onCommentChange, onAttachmentChange,
}: {
  videoUrl: string;
  frames: readonly SavedRecordingFrame[];
  onCommentChange?: (index: number, comment: string) => void;
  onAttachmentChange?: (index: number, attachment: SavedFrameAttachment | undefined) => void;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const highlightEnabled = useRef(false);
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const [playing, setPlaying] = useState(false);
  const [duration, setDuration] = useState(0);
  const [timeMs, setTimeMs] = useState(0);
  const [error, setError] = useState('');

  const syncTime = useCallback((seconds: number) => {
    const ms = seconds * 1000;
    setTimeMs(Math.floor(ms / 10) * 10);
    if (!highlightEnabled.current) return;

    // The most recent saved moment stays active until the next one is reached.
    const next = frames.findIndex(({ timestampMs }) => timestampMs > ms + .001);
    const index = next === -1 ? frames.length - 1 : next - 1;
    setActiveIndex(index < 0 ? null : index);
  }, [frames]);

  useEffect(() => {
    if (!playing) return;
    let animationId = 0;
    function tick() {
      const video = videoRef.current;
      if (!video || video.paused || video.ended) return;
      syncTime(video.currentTime);
      animationId = requestAnimationFrame(tick);
    }
    animationId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(animationId);
  }, [playing, syncTime]);

  function seek(seconds: number) {
    const video = videoRef.current;
    if (!video) return;
    const end = getDuration(video);
    if (!end) return;

    const target = Math.min(end, Math.max(0, seconds));
    highlightEnabled.current = true;
    video.currentTime = target;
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
    video.pause();
    video.currentTime = 0;
    setTimeMs(0);
    setActiveIndex(null);
  }

  async function play() {
    setError('');
    try {
      await videoRef.current?.play();
    } catch (reason) {
      if (!(reason instanceof DOMException && reason.name === 'AbortError')) {
        setError('Could not play this recording.');
      }
    }
  }

  return (
    <>
      <video
        ref={videoRef}
        aria-label="Pitch recording"
        className="block aspect-[1.67] w-full rounded-lg bg-slate-900"
        src={videoUrl}
        playsInline
        onLoadedMetadata={(event) => setDuration(getDuration(event.currentTarget))}
        onDurationChange={(event) => setDuration(getDuration(event.currentTarget))}
        onPlay={(event) => {
          highlightEnabled.current = true;
          setPlaying(true);
          syncTime(event.currentTarget.currentTime);
        }}
        onPause={() => setPlaying(false)}
        onTimeUpdate={(event) => syncTime(event.currentTarget.currentTime)}
        onSeeked={(event) => syncTime(event.currentTarget.currentTime)}
        onEnded={() => {
          highlightEnabled.current = false;
          setPlaying(false);
          setActiveIndex(null);
        }}
        onError={() => setError('Could not load this recording.')}
      />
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
          {formatRecordingTime(timeMs)} / {formatRecordingTime(duration * 1000)}
        </span>
      </div>
      {error && <p role="alert" className="mt-2 text-sm text-red-700">{error}</p>}
      <RecordingFrames
        frames={frames}
        onCommentChange={onCommentChange}
        onAttachmentChange={onAttachmentChange}
        activeIndex={activeIndex}
        onSeek={duration ? (timestampMs) => seek(timestampMs / 1000) : undefined}
      />
    </>
  );
}
