'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Camera, Circle, Pause, Play, Save, Square } from 'lucide-react';
import FootballPitch from './FootballPitch';
import type { SavedFrameAttachment } from './FrameAttachment';
import RecordingFrames, { FrozenFrameComment } from './RecordingFrames';
import RecordingPlayback from './RecordingPlayback';
import WhiteboardLayout, { primaryAction, secondaryAction } from './WhiteboardLayout';
import { playerGroups, WHITEBOARD_PATH, type Frame, type Story } from './stories';
import type { TacticalActionDetail, TacticalActionFields } from '@/lib/club/tacticalActionTypes';
import { saveTacticalAction } from './tacticalActionClient';
import { usePitchRecording, type RecordingDraft } from './usePitchRecording';

type Persistence = {
  edit: boolean;
  workspaceId: string | null;
  initialCoachId?: string;
  coaches: { id: string; name: string }[];
  action?: TacticalActionDetail;
  recording?: RecordingDraft;
};

export default function StoryEditor({ story, persistence }: { story: Story; persistence?: Persistence }) {
  const router = useRouter();
  const action = persistence?.action;
  const readOnly = persistence?.edit === false;
  const [formation, setFormation] = useState(story.frames[0]);
  const [details, setDetails] = useState<TacticalActionFields>({
    coachId: action?.coachId ?? persistence?.initialCoachId ?? '',
    name: action?.name ?? '',
    title: action?.title ?? '',
    subtitle: action?.subtitle ?? '',
    description: action?.description ?? '',
  });
  const [saved, setSaved] = useState(action ? { id: action.id, revision: action.revision } : undefined);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [saveMessage, setSaveMessage] = useState('');
  const {
    status, error, videoUrl, recording, savedFrames, frozenFrame,
    startRecording, stopRecording, saveStill, resumeRecording, updateFrozenComment, updateSavedFrame,
  } = usePitchRecording(formation.positions, persistence?.recording);
  const [hiddenVideoUrl, setHiddenVideoUrl] = useState<string | null>(null);
  const busy = status !== 'idle';
  const showVideo = !busy && videoUrl !== null && videoUrl !== hiddenVideoUrl;

  function changeDetail(field: keyof TacticalActionFields, value: string) {
    setDetails((current) => ({ ...current, [field]: value }));
    setSaveMessage('');
  }

  async function save() {
    if (!persistence || !recording || saving || busy || readOnly) return;
    setSaveError('');
    setSaveMessage('');
    if (!details.name.trim() || !details.title.trim() || !details.coachId) {
      setSaveError('Enter a Tactical Action name and title and choose a coach.');
      return;
    }
    setSaving(true);
    try {
      const result = await saveTacticalAction(details, recording, persistence.workspaceId, saved);
      setSaved(result);
      setSaveMessage('Tactical Action saved.');
      if (!saved) {
        const query = new URLSearchParams({ mode: 'edit' });
        if (persistence.workspaceId) query.set('workspaceId', persistence.workspaceId);
        router.replace(`${WHITEBOARD_PATH}/${result.id}?${query}`);
      }
    } catch (reason) {
      setSaveError(reason instanceof Error ? reason.message : 'Saving failed. You can try again.');
    } finally {
      setSaving(false);
    }
  }

  function updateSavedComment(index: number, comment: string) {
    updateSavedFrame(index, { comment });
  }

  function updateSavedAttachment(index: number, attachment: SavedFrameAttachment | undefined) {
    updateSavedFrame(index, { attachment });
  }

  function movePlayer(playerIndex: number, position: Frame['positions'][number]) {
    setFormation((current) => {
      const positions = [...current.positions];
      positions[playerIndex] = position;
      return { ...current, positions };
    });
  }

  return (
    <WhiteboardLayout
      editor
      title={persistence ? (action?.title || 'New Tactical Action') : story.title}
      description={persistence ? action?.subtitle : story.description}
      actions={persistence && (readOnly && action ? (
        <Link href={`${WHITEBOARD_PATH}/${action.id}?workspaceId=${encodeURIComponent(action.workspaceId)}&mode=edit`} className={secondaryAction}>Edit</Link>
      ) : (
        <button type="button" className={primaryAction} disabled={busy || saving || !recording} onClick={() => void save()}>
          <Save size={16} /> {saving ? 'Saving…' : 'Save Tactical Action'}
        </button>
      ))}
    >
      {persistence && !readOnly && (
        <fieldset disabled={saving} className="mb-4 grid gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-2">
          {([
            ['name', 'Tactical Action Name', 160],
            ['title', 'Title', 160],
            ['subtitle', 'Subtitle', 255],
          ] as const).map(([field, label, maxLength]) => (
            <label key={field} className="grid gap-1 text-sm font-semibold text-slate-700">
              {label}
              <input value={details[field]} maxLength={maxLength} onChange={(event) => changeDetail(field, event.target.value)}
                className="w-full rounded-md border border-slate-300 p-2 text-sm font-normal" />
            </label>
          ))}
          <label className="grid gap-1 text-sm font-semibold text-slate-700">
            Coach
            <select value={details.coachId} onChange={(event) => changeDetail('coachId', event.target.value)}
              className="w-full rounded-md border border-slate-300 bg-white p-2 text-sm font-normal">
              <option value="">Select a coach</option>
              {persistence.coaches.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
            </select>
          </label>
        </fieldset>
      )}
      {action && readOnly && (
        <dl className="mb-4 flex flex-wrap gap-x-6 gap-y-2 rounded-xl border border-slate-200 bg-white p-4 text-sm">
          <div><dt className="font-semibold">Tactical Action Name</dt><dd>{action.name}</dd></div>
          <div><dt className="font-semibold">Coach</dt><dd>{action.coachName}</dd></div>
          <div><dt className="font-semibold">Creation Date</dt><dd><time dateTime={action.createdAt}>{new Date(action.createdAt).toLocaleDateString()}</time></dd></div>
        </dl>
      )}
      {saveError && <p role="alert" className="mb-3 text-sm text-red-700">{saveError}</p>}
      {saveMessage && <p role="status" className="mb-3 text-sm text-emerald-700">{saveMessage}</p>}
      <section aria-labelledby="pitch-heading" className="min-w-0 rounded-xl border border-slate-200 bg-white p-3 shadow-sm sm:p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 id="pitch-heading" className="text-base font-bold">Football pitch</h2>
          {!readOnly && <div className="flex flex-wrap gap-2">
            {status === 'recording' || status === 'frozen' ? (
              <>
                {status === 'recording' ? (
                  <>
                    <button type="button" className={secondaryAction} onClick={() => saveStill(false)}>
                      <Camera size={16} /> Capture
                    </button>
                    <button type="button" className={secondaryAction} onClick={() => saveStill(true)}>
                      <Pause size={16} /> Freeze
                    </button>
                  </>
                ) : null}
                <button type="button" className={primaryAction} onClick={stopRecording}>
                  <Square size={15} /> Stop Recording
                </button>
              </>
            ) : (
              <button type="button" className={primaryAction} onClick={startRecording} disabled={busy}>
                <Circle size={16} /> {status === 'starting' ? 'Starting…' : busy ? 'Preparing video…' : showVideo ? 'Record again' : 'Record'}
              </button>
            )}
            {showVideo ? (
              <button type="button" className={secondaryAction} disabled={saving} onClick={() => setHiddenVideoUrl(videoUrl)}>Edit pitch</button>
            ) : !busy && videoUrl ? (
              <button type="button" className={secondaryAction} onClick={() => setHiddenVideoUrl(null)}>
                <Play size={16} /> Replay recording
              </button>
            ) : null}
          </div>}
        </div>
        {error && <p role="alert" className="mb-3 text-sm text-red-700">{error}</p>}
        <p role="status" className="mb-2 text-sm text-slate-600">
          {status === 'recording' ? 'Recording the pitch…' : status === 'frozen' ? 'Recording paused' : status === 'starting' ? 'Starting recording…' : status === 'processing' ? 'Preparing your recording…' : showVideo ? 'Recording ready to play' : ''}
        </p>
        {readOnly ? (
          <section aria-label="Video description" className="mb-3">
            <h3 className="text-sm font-semibold text-slate-700">Video description</h3>
            {details.description && <p className="whitespace-pre-wrap break-words text-sm text-slate-700">{details.description}</p>}
          </section>
        ) : (
          <label className="mb-3 grid gap-1 text-sm font-semibold text-slate-700">
            Video description
            <textarea
              value={details.description}
              disabled={saving}
              maxLength={12000}
              onChange={(event) => changeDetail('description', event.target.value)}
              placeholder="Describe this Tactical Action (optional)"
              rows={2}
              className="w-full rounded-md border border-slate-300 p-2 text-sm font-normal"
            />
          </label>
        )}
        {showVideo ? (
          <RecordingPlayback
            key={videoUrl}
            videoUrl={videoUrl}
            frames={savedFrames}
            onCommentChange={readOnly || saving ? undefined : updateSavedComment}
            onAttachmentChange={readOnly || saving ? undefined : updateSavedAttachment}
          />
        ) : readOnly ? <p role="status">Loading video…</p> : (
          <>
            <FootballPitch frame={formation} onPlayerMove={busy && status !== 'recording' ? undefined : movePlayer} />
            {frozenFrame && status === 'frozen' ? (
              <FrozenFrameComment frame={frozenFrame} onChange={updateFrozenComment} onResume={resumeRecording} />
            ) : !busy || status === 'recording' ? (
              <p className="mt-2 text-sm text-slate-600">Drag a player to move it. You can also focus a player and use the arrow keys.</p>
            ) : null}
          </>
        )}
        <div className="mt-3">
          <ul aria-label="Player groups" className="flex flex-wrap gap-x-4 gap-y-2 text-sm text-slate-700">
            {playerGroups.map(({ name, count, color }) => (
              <li key={name} className="flex items-center gap-1.5">
                <span aria-hidden="true" className="h-3 w-3 rounded-full border border-slate-400" style={{ backgroundColor: color }} />
                {count} {name}
              </li>
            ))}
          </ul>
        </div>
        {!showVideo && !readOnly && (
          <RecordingFrames
            frames={savedFrames}
            onCommentChange={busy || saving ? undefined : updateSavedComment}
            onAttachmentChange={busy || saving ? undefined : updateSavedAttachment}
          />
        )}
      </section>
    </WhiteboardLayout>
  );
}
