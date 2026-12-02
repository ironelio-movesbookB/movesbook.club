import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { SavedFrameAttachment } from './FrameAttachment';
import { drawRecordedPitch } from './drawRecordedPitch';
import type { Frame } from './stories';

export type SavedRecordingFrame = {
  timestampMs: number;
  image: string;
  comment: string;
  attachment?: SavedFrameAttachment;
};

export type RecordingDraft = { video: Blob; frames: SavedRecordingFrame[] };

type RecordingSession = {
  recorder: MediaRecorder;
  dispose: () => void;
  takeStill: () => string;
  frames: SavedRecordingFrame[];
  elapsedMs: number;
  segmentStartedAt: number;
};

export function usePitchRecording(positions: Frame['positions'], initialRecording?: RecordingDraft) {
  const latestPositions = useRef(positions);
  const session = useRef<RecordingSession | null>(null);
  const [status, setStatus] = useState<'idle' | 'starting' | 'recording' | 'frozen' | 'processing'>('idle');
  const [recording, setRecording] = useState<RecordingDraft | null>(initialRecording ?? null);
  const [playback, setPlayback] = useState<{ video: Blob; url: string } | null>(null);
  const [draftFrames, setDraftFrames] = useState<SavedRecordingFrame[]>([]);
  const frozenFrame = status === 'frozen' ? draftFrames[draftFrames.length - 1] : null;
  const video = recording?.video;
  const videoUrl = playback && playback.video === video ? playback.url : null;
  const [error, setError] = useState('');

  useLayoutEffect(() => {
    latestPositions.current = positions;
  }, [positions]);

  useEffect(() => () => session.current?.dispose(), []);
  useEffect(() => {
    if (!video) {
      setPlayback(null);
      return;
    }
    const url = URL.createObjectURL(video);
    setPlayback({ video, url });
    return () => URL.revokeObjectURL(url);
  }, [video]);

  function startRecording() {
    if (session.current) return;
    setError('');

    const canvas = document.createElement('canvas');
    canvas.width = 1002;
    canvas.height = 600;
    const context = canvas.getContext('2d', { alpha: false });
    if (!context || typeof canvas.captureStream !== 'function' || typeof MediaRecorder !== 'function') {
      setError('Pitch recording is unavailable in this browser.');
      return;
    }

    let stream: MediaStream | undefined;
    let animationId = 0;
    try {
      drawRecordedPitch(context, latestPositions.current);
      stream = canvas.captureStream(60);
      const recorder = new MediaRecorder(stream);
      const chunks: Blob[] = [];

      function dispose() {
        cancelAnimationFrame(animationId);
        recorder.ondataavailable = null;
        recorder.onstop = null;
        recorder.onerror = null;
        if (recorder.state !== 'inactive') recorder.stop();
        stream?.getTracks().forEach((track) => track.stop());
        session.current = null;
      }

      const paint = () => drawRecordedPitch(context, latestPositions.current);

      function render() {
        paint();
        animationId = requestAnimationFrame(render);
      }

      recorder.ondataavailable = ({ data }) => {
        if (data.size) chunks.push(data);
      };
      recorder.onstop = () => {
        const video = new Blob(chunks, { type: recorder.mimeType || chunks[0]?.type });
        dispose();
        setStatus('idle');
        setDraftFrames([]);
        if (video.size) {
          setRecording({ video, frames: current.frames });
        } else {
          setError('No video was captured. Try recording again.');
        }
      };
      recorder.onerror = () => {
        dispose();
        setStatus('idle');
        setDraftFrames([]);
        setError('Recording stopped unexpectedly. Try recording again.');
      };

      const current: RecordingSession = {
        recorder, dispose, frames: [],
        elapsedMs: 0,
        segmentStartedAt: 0,
        takeStill: () => {
          paint();
          return canvas.toDataURL('image/png');
        },
      };
      session.current = current;
      setDraftFrames([]);
      setStatus('starting');
      animationId = requestAnimationFrame(() => {
        try {
          recorder.start();
          current.segmentStartedAt = performance.now();
          render();
          setStatus('recording');
        } catch {
          dispose();
          setStatus('idle');
          setError('Could not start recording. Try again in a browser with video recording support.');
        }
      });
    } catch {
      cancelAnimationFrame(animationId);
      session.current?.dispose();
      stream?.getTracks().forEach((track) => track.stop());
      setStatus('idle');
      setError('Could not start recording. Try again in a browser with video recording support.');
    }
  }

  function saveStill(freeze: boolean) {
    const current = session.current;
    if (!current || current.recorder.state !== 'recording') return;

    const timestampMs = current.elapsedMs + performance.now() - current.segmentStartedAt;
    if (freeze) {
      current.recorder.pause();
      current.elapsedMs = timestampMs;
    }
    const frame = { timestampMs, image: current.takeStill(), comment: '' };
    current.frames = [...current.frames, frame];
    setDraftFrames(current.frames);

    if (freeze) {
      setStatus('frozen');
    }
  }

  function resumeRecording() {
    const current = session.current;
    if (!current || current.recorder.state !== 'paused') return;

    current.segmentStartedAt = performance.now();
    current.recorder.resume();
    setStatus('recording');
  }

  function updateFrozenComment(comment: string) {
    const current = session.current;
    if (!current || current.recorder.state !== 'paused') return;

    const index = current.frames.length - 1;
    current.frames = current.frames.map((frame, i) => i === index ? { ...frame, comment } : frame);
    setDraftFrames(current.frames);
  }

  function updateSavedFrame(index: number, patch: Partial<Pick<SavedRecordingFrame, 'comment' | 'attachment'>>) {
    setRecording((current) => current && current.video === video ? {
      ...current,
      frames: current.frames.map((frame, i) => i === index ? { ...frame, ...patch } : frame),
    } : current);
  }

  function stopRecording() {
    const recorder = session.current?.recorder;
    if (!recorder || recorder.state === 'inactive') return;

    setStatus('processing');
    recorder.stop();
  }

  return {
    status, error, videoUrl, recording, savedFrames: status === 'idle' ? recording?.frames ?? [] : draftFrames, frozenFrame,
    startRecording, stopRecording, saveStill, resumeRecording, updateFrozenComment, updateSavedFrame,
  };
}
