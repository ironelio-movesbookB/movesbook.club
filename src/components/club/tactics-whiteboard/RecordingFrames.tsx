import type { ReactNode } from 'react';
import { Link2, Play } from 'lucide-react';
import FrameAttachment, { getFrameAttachmentLink, type SavedFrameAttachment, type SharedFrameImages } from './FrameAttachment';
import { secondaryAction } from './WhiteboardLayout';
import type { SavedRecordingFrame } from './usePitchRecording';

export type TacticalPlaybackFrame = Omit<SavedRecordingFrame, 'attachment'> & {
  attachment?: SavedFrameAttachment | SharedFrameImages;
};

const pointColors = {
  freeze: 'rgb(228, 228, 176)',
  capture: 'rgb(195, 195, 195)',
};

export function formatRecordingTime(timestampMs: number) {
  const centiseconds = Math.round(timestampMs / 10);
  const minutes = Math.floor(centiseconds / 6000);
  const seconds = String(Math.floor(centiseconds / 100) % 60).padStart(2, '0');
  const hundredths = String(centiseconds % 100).padStart(2, '0');

  return `${minutes}:${seconds}.${hundredths}`;
}

function FrameTime({ timestampMs }: { timestampMs: number }) {
  return (
    <time className="text-sm font-semibold tabular-nums text-slate-700" dateTime={`PT${(timestampMs / 1000).toFixed(3)}S`}>
      {formatRecordingTime(timestampMs)}
    </time>
  );
}

export function FrozenFrameComment({
  frame, onChange, onResume,
}: {
  frame: SavedRecordingFrame;
  onChange: (comment: string) => void;
  onResume: () => void;
}) {
  return (
    <div className="mt-4 rounded-lg border border-slate-200 p-3" style={{ backgroundColor: pointColors.freeze }}>
      <label className="flex flex-col gap-2 text-sm font-semibold text-slate-700">
        <span>Frozen frame · <FrameTime timestampMs={frame.timestampMs} /></span>
        <textarea
          autoFocus
          aria-label="Comment for frozen frame"
          value={frame.comment}
          onChange={(event) => onChange(event.target.value)}
          placeholder="Add a comment (optional)"
          rows={3}
          className="w-full rounded-md border border-slate-300 bg-white p-2 text-sm font-normal"
        />
      </label>
      <button type="button" className={`${secondaryAction} mt-3`} onClick={onResume}>
        <Play size={16} /> Resume Recording
      </button>
    </div>
  );
}

export default function RecordingFrames({
  frames, onCommentChange, onAttachmentChange, activeIndex, onSeek, headerAction,
}: {
  frames: readonly TacticalPlaybackFrame[];
  activeIndex?: number | null;
  headerAction?: ReactNode;
  onSeek?: (timestampMs: number) => void;
  onCommentChange?: (index: number, comment: string) => void;
  onAttachmentChange?: (index: number, attachment: SavedFrameAttachment | undefined) => void;
}) {
  return (
    <section aria-labelledby="saved-recording-frames-heading" className="mt-4 border-t border-slate-200 pt-4">
      <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-2">
        <h3 id="saved-recording-frames-heading" className="text-base font-bold">Saved frames</h3>
        {headerAction}
      </div>
      {frames.length === 0 ? (
        <p className="text-sm text-slate-600">No saved frames yet. Use Freeze or Capture while recording to add a frame.</p>
      ) : (
        <ol className="space-y-3">
          {frames.map((frame, index) => {
            const active = activeIndex === index;
            const linkUrl = getFrameAttachmentLink(frame.attachment);
            // Stills are already sized and encoded by the recorder.
            // eslint-disable-next-line @next/next/no-img-element
            const image = <img src={frame.image} alt={`Pitch at saved frame ${index + 1}`} width={1002} height={600} className="w-full max-w-[10rem] rounded" />;
            return (
              <li
                key={index}
                className="grid gap-3 rounded-lg border border-slate-200 p-3 sm:grid-cols-[10rem_minmax(0,1fr)]"
                style={{ backgroundColor: frame.point ? pointColors[frame.point] : undefined }}
              >
                <div className="grid w-full max-w-[10rem] content-start justify-items-center gap-2">
                  {onSeek ? (
                    <button
                      type="button"
                      aria-label={`Seek to saved frame ${index + 1} at ${formatRecordingTime(frame.timestampMs)}`}
                      aria-current={active ? 'true' : undefined}
                      onClick={() => onSeek(frame.timestampMs)}
                      className={`w-full rounded outline-offset-2 hover:ring-2 hover:ring-violet-500 ${active ? 'ring-2 ring-violet-700' : ''}`}
                    >
                      {image}
                    </button>
                  ) : image}
                  {linkUrl && (
                    <a href={linkUrl} target="_blank" rel="noopener noreferrer" className={secondaryAction}>
                      <Link2 size={16} aria-hidden="true" /> Link
                    </a>
                  )}
                </div>
                <div className="grid min-w-0 gap-2">
                  <label className="grid gap-2">
                    <span className="flex flex-wrap items-baseline gap-x-2 text-sm text-slate-700">
                      <FrameTime timestampMs={frame.timestampMs} />
                      {frame.point && <span>{frame.point === 'freeze' ? 'Freeze point' : 'Capture point'}</span>}
                    </span>
                    <textarea
                      aria-label={`Comment for saved frame ${index + 1}`}
                      value={frame.comment}
                      placeholder="Add a comment (optional)"
                      readOnly={!onCommentChange}
                      onChange={(event) => onCommentChange?.(index, event.target.value)}
                      rows={2}
                      className={`w-full rounded-md border p-2 text-sm ${active && frame.comment.trim() ? 'border-red-300 bg-red-50 text-red-700' : 'border-slate-300 bg-white'}`}
                    />
                  </label>
                  <FrameAttachment
                    attachment={frame.attachment}
                    onChange={onAttachmentChange ? (attachment) => onAttachmentChange(index, attachment) : undefined}
                  />
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
