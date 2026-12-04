import { useEffect, useState } from 'react';
import { formatRecordingTime } from './RecordingFrames';

export default function RecordingTimer({ running, getElapsedMs }: { running: boolean; getElapsedMs: () => number }) {
  const [elapsedMs, setElapsedMs] = useState(getElapsedMs);
  useEffect(() => {
    const update = () => setElapsedMs(getElapsedMs());
    update();
    if (!running) return;
    const interval = window.setInterval(update, 50);
    return () => window.clearInterval(interval);
  }, [getElapsedMs, running]);

  return (
    <span role="timer" aria-label="Recording elapsed time" className="self-center px-1 text-sm font-semibold tabular-nums text-slate-700">
      {formatRecordingTime(elapsedMs)}
    </span>
  );
}
