import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { SavedFrameAttachment } from './FrameAttachment';
import { drawRecordedPitch } from './drawRecordedPitch';
import type { PitchPalette } from './pitchSettings';
import { tacticalPitchTrackLimit, type TacticalFramePoint, type TacticalPitchMoment } from '@/lib/club/tacticalActionTypes';
import type { Frame } from './stories';

export type SavedRecordingFrame = {
  timestampMs: number;
  point?: TacticalFramePoint;
  image: string;
  comment: string;
  attachment?: SavedFrameAttachment;
};

export type RecordingDraft = {
  video: Blob;
  frames: SavedRecordingFrame[];
  pitchTrack?: TacticalPitchMoment[];
  overwritten?: boolean;
};

type RecordingSession = {
  recorder: MediaRecorder;
  dispose: () => void;
  takeStill: () => string;
  frames: SavedRecordingFrame[];
  elapsedMs: number;
  segmentStartedAt: number;
  rememberPositions: (timestampMs: number, immediately?: boolean) => void;
};

export function usePitchRecording(positions: Frame['positions'], palette: PitchPalette, initialRecording?: RecordingDraft) {
  const latestPositions = useRef(positions);
  const session = useRef<RecordingSession | null>(null);
  const pendingStart = useRef<AbortController | null>(null);
  const [status, setStatus] = useState<'idle' | 'starting' | 'microphone' | 'copying' | 'recording' | 'frozen' | 'processing'>('idle');
  const [recording, setRecording] = useState<RecordingDraft | null>(initialRecording ?? null);
  const [playback, setPlayback] = useState<{ video: Blob; url: string } | null>(null);
  const [draftFrames, setDraftFrames] = useState<SavedRecordingFrame[]>([]);
  const frozenFrame = status === 'frozen' ? draftFrames[draftFrames.length - 1] : null;
  const video = recording?.video;
  const videoUrl = playback && playback.video === video ? playback.url : null;
  const [error, setError] = useState('');
  const { players } = palette;
  const [loadedPortraits, setLoadedPortraits] = useState<{
    players: typeof players;
    images: Map<string, HTMLImageElement>;
  }>();
  const loadingPortraits = players.some(({ photo }) => photo) && loadedPortraits?.players !== players;

  useEffect(() => {
    const photos = new Set(players.flatMap(({ photo }) => photo ? [photo] : []));
    if (!photos.size) return;

    let cancelled = false;
    const images = new Map<string, HTMLImageElement>();
    void Promise.all([...photos].map(async (photo) => {
      const image = new Image();
      image.src = photo;
      try {
        await image.decode();
        images.set(photo, image);
      } catch {
        // Keep the numbered marker when a saved photo cannot be decoded.
      }
    })).then(() => {
      if (!cancelled) setLoadedPortraits({ players, images });
    });
    return () => { cancelled = true; };
  }, [players]);

  useLayoutEffect(() => {
    latestPositions.current = positions;
  }, [positions]);

  useEffect(() => () => {
    pendingStart.current?.abort();
    session.current?.dispose();
  }, []);
  useEffect(() => {
    if (!video) {
      setPlayback(null);
      return;
    }
    const url = URL.createObjectURL(video);
    setPlayback({ video, url });
    return () => URL.revokeObjectURL(url);
  }, [video]);

  async function startRecording(overwriteAtMs?: number, recordVoice = false) {
    if (session.current || pendingStart.current || loadingPortraits) return;
    const sourceRecording = overwriteAtMs === undefined ? null : recording;
    if (overwriteAtMs !== undefined && !sourceRecording) return;
    const cutMs = Math.max(0, Math.round(overwriteAtMs ?? 0));
    const portraits = loadedPortraits?.images ?? new Map<string, HTMLImageElement>();
    setError('');

    const canvas = document.createElement('canvas');
    canvas.width = 1002;
    canvas.height = 600;
    const context = canvas.getContext('2d', { alpha: false });
    if (!context || typeof canvas.captureStream !== 'function' || typeof MediaRecorder !== 'function') {
      setError('Pitch recording is unavailable in this browser.');
      return;
    }

    const pending = new AbortController();
    pendingStart.current = pending;

    let stream: MediaStream | undefined;
    let microphone: MediaStream | undefined;
    let audioContext: AudioContext | undefined;
    let audioDestination: MediaStreamAudioDestinationNode | undefined;
    let animationId = 0;
    const source = sourceRecording && cutMs > 0 ? document.createElement('video') : null;
    let sourceUrl: string | undefined;
    let handedOff = false;

    function releaseAudio() {
      microphone?.getTracks().forEach((track) => track.stop());
      audioDestination?.stream.getTracks().forEach((track) => track.stop());
      if (audioContext && audioContext.state !== 'closed') void audioContext.close().catch(() => {});
    }

    pending.signal.addEventListener('abort', releaseAudio, { once: true });
    setStatus(recordVoice ? 'microphone' : 'starting');
    try {
      if (source) {
        audioContext = new AudioContext();
        await audioContext.resume();
        if (pending.signal.aborted) return;
      }
      if (recordVoice) {
        try {
          if (!navigator.mediaDevices?.getUserMedia) throw new Error('Microphone unavailable');
          microphone = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
          if (pending.signal.aborted) return;
          if (!microphone.getAudioTracks().some((track) => track.readyState === 'live')) {
            throw new Error('No active microphone');
          }
        } catch {
          if (pending.signal.aborted) return;
          setError('Could not access the microphone. Allow microphone access or turn off Record voice and try again.');
          setStatus('idle');
          return;
        }
      }
      drawRecordedPitch(context, latestPositions.current, palette, portraits);
      stream = canvas.captureStream(60);
      const microphoneSource = microphone && audioContext?.createMediaStreamSource(microphone);
      if (source && audioContext) {
        // Route existing narration to the recorder without playing it through the speakers.
        audioDestination = audioContext.createMediaStreamDestination();
        audioContext.createMediaElementSource(source).connect(audioDestination);
        for (const track of audioDestination.stream.getAudioTracks()) stream.addTrack(track);
      } else if (microphone) {
        for (const track of microphone.getAudioTracks()) stream.addTrack(track);
      }
      const recorder = new MediaRecorder(stream);
      const chunks: Blob[] = [];
      const pitchTrack = sourceRecording?.pitchTrack?.filter(({ timestampMs }) => timestampMs < cutMs) ?? [];
      let lastPositions: Frame['positions'] | undefined;
      let live = false;

      function dispose() {
        cancelAnimationFrame(animationId);
        recorder.onstart = null;
        recorder.ondataavailable = null;
        recorder.onstop = null;
        recorder.onerror = null;
        if (recorder.state !== 'inactive') recorder.stop();
        stream?.getTracks().forEach((track) => track.stop());
        releaseAudio();
        if (source) {
          source.pause();
          source.onloadeddata = null;
          source.onerror = null;
          source.removeAttribute('src');
          source.load();
          if (sourceUrl) URL.revokeObjectURL(sourceUrl);
        }
        session.current = null;
      }

      const paint = () => drawRecordedPitch(context, latestPositions.current, palette, portraits);

      function fail(message: string) {
        if (session.current !== current) return;
        dispose();
        setStatus('idle');
        setDraftFrames([]);
        setError(message);
      }

      function beginLiveRecording() {
        source?.pause();
        if (microphoneSource && audioDestination) microphoneSource.connect(audioDestination);
        current.segmentStartedAt = performance.now();
        live = true;
        current.rememberPositions(cutMs, true);
        setStatus('recording');
      }

      function render() {
        if (source && !live && (source.ended || source.currentTime * 1000 >= cutMs)) beginLiveRecording();

        if (source && !live) {
          context!.drawImage(source, 0, 0, canvas.width, canvas.height);
        } else {
          paint();
          if (live && recorder.state === 'recording') {
            current.rememberPositions(current.elapsedMs + performance.now() - current.segmentStartedAt);
          }
        }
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
          setRecording({ video, frames: current.frames, pitchTrack, overwritten: overwriteAtMs !== undefined });
        } else {
          setError('No video was captured. Try recording again.');
        }
      };
      recorder.onerror = () => fail('Recording stopped unexpectedly. Try recording again.');

      const current: RecordingSession = {
        recorder, dispose,
        frames: sourceRecording?.frames.filter(({ timestampMs }) => Math.round(timestampMs) <= cutMs) ?? [],
        elapsedMs: cutMs,
        segmentStartedAt: 0,
        rememberPositions(timestampMs, immediately = false) {
          const positions = latestPositions.current;
          if (positions === lastPositions) return;
          const time = Math.round(timestampMs);
          const last = pitchTrack[pitchTrack.length - 1];
          if (!immediately && last && time - last.timestampMs < 100) return;

          lastPositions = positions;
          const sample = {
            timestampMs: time,
            positions: positions.map(([x, y]): [number, number] => [Math.round(x * 100) / 100, Math.round(y * 100) / 100]),
          };
          if (last?.timestampMs === time || pitchTrack.length >= tacticalPitchTrackLimit) {
            pitchTrack[pitchTrack.length - 1] = sample;
          } else {
            pitchTrack.push(sample);
          }
        },
        takeStill: () => {
          paint();
          return canvas.toDataURL('image/png');
        },
      };
      recorder.onstart = () => {
        if (!source) {
          beginLiveRecording();
          return;
        }
        void source.play().catch(() => fail('Could not copy the existing video. The original recording is still available.'));
      };

      function begin() {
        animationId = requestAnimationFrame(() => {
          try {
            if (source) context!.drawImage(source, 0, 0, canvas.width, canvas.height);
            recorder.start();
            render();
          } catch {
            fail('Could not start recording. Try again in a browser with video recording support.');
          }
        });
      }

      session.current = current;
      handedOff = true;
      setDraftFrames(current.frames);
      setStatus(source ? 'copying' : 'starting');
      if (source && sourceRecording) {
        source.playsInline = true;
        source.preload = 'auto';
        source.onerror = () => fail('Could not load the existing video. The original recording is still available.');
        source.onloadeddata = () => {
          source.onloadeddata = null;
          begin();
        };
        sourceUrl = URL.createObjectURL(sourceRecording.video);
        source.src = sourceUrl;
        source.load();
      } else {
        begin();
      }
    } catch {
      if (pending.signal.aborted) return;
      cancelAnimationFrame(animationId);
      if (handedOff) session.current?.dispose();
      stream?.getTracks().forEach((track) => track.stop());
      setStatus('idle');
      setError('Could not start recording. Try again in a browser with video and audio recording support.');
    } finally {
      pending.signal.removeEventListener('abort', releaseAudio);
      if (!handedOff) releaseAudio();
      if (pendingStart.current === pending) pendingStart.current = null;
    }
  }

  const getRecordingElapsedMs = useCallback(() => {
    const current = session.current;
    if (!current) return 0;
    const activeMs = current.recorder.state === 'recording' ? performance.now() - current.segmentStartedAt : 0;
    return current.elapsedMs + activeMs;
  }, []);

  function saveStill(freeze: boolean) {
    const current = session.current;
    if (!current || current.recorder.state !== 'recording') return;

    const timestampMs = getRecordingElapsedMs();
    current.rememberPositions(timestampMs, true);
    if (freeze) {
      current.recorder.pause();
      current.elapsedMs = timestampMs;
    }
    const frame: SavedRecordingFrame = { timestampMs, point: freeze ? 'freeze' : 'capture', image: current.takeStill(), comment: '' };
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

    session.current?.rememberPositions(getRecordingElapsedMs(), true);
    setStatus('processing');
    recorder.stop();
  }

  function cancelRecording() {
    pendingStart.current?.abort();
    pendingStart.current = null;
    session.current?.dispose();
    setDraftFrames([]);
    setStatus('idle');
  }

  return {
    status, error, loadingPortraits, videoUrl, recording, savedFrames: status === 'idle' ? recording?.frames ?? [] : draftFrames, frozenFrame,
    getRecordingElapsedMs, startRecording, stopRecording, cancelRecording, saveStill, resumeRecording, updateFrozenComment, updateSavedFrame,
  };
}
