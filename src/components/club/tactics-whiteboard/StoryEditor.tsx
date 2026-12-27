'use client';

import { useState } from 'react';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import { resolvePublicImageUrl } from '@/lib/profileImageUrl';
import { Camera, Circle, Mic, Pause, Play, Save, Settings, Share2, Square } from 'lucide-react';
import EditPitchHelp from './EditPitchHelp';
import FootballPitch from './FootballPitch';
import type { SavedFrameAttachment } from './FrameAttachment';
import RecordingFrames, { formatRecordingTime, FrozenFrameComment } from './RecordingFrames';
import RecordingPlayback from './RecordingPlayback';
import RecordingTimer from './RecordingTimer';
import TacticalActionShareBanner from './TacticalActionShareBanner';
import TacticalRoleLegend from './TacticalRoleLegend';
import WhiteboardLayout, { primaryAction, secondaryAction } from './WhiteboardLayout';
import { WHITEBOARD_PATH, type Frame, type Story } from './stories';
import {
  tacticalTeamSize,
  type TacticalActionDetail, type TacticalActionFields, type TacticalPitchSettings, type TacticalPlayer,
} from '@/lib/club/tacticalActionTypes';
import { saveTacticalAction, saveTacticalActionDocument } from './tacticalActionClient';
import { usePitchRecording, type RecordingDraft } from './usePitchRecording';

import PlayerSettingsDialog from './PlayerSettingsDialog';
import { createDefaultPlayers, defaultPitchSettings, getPitchPlayer, pitchColors } from './pitchSettings';

const CKEditor = dynamic(() => import('@/components/news/CKEditor'), { ssr: false });

type Persistence = {
  edit: boolean;
  workspaceId: string | null;
  initialCoachId?: string;
  coaches: { id: string; name: string; image: string | null }[];
  action?: TacticalActionDetail;
  recording?: RecordingDraft;
};

export default function StoryEditor({ story, persistence }: { story: Story; persistence?: Persistence }) {
  const router = useRouter();
  const action = persistence?.action;
  const readOnly = persistence?.edit === false;
  const [showDocument, setShowDocument] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [documentHtml, setDocumentHtml] = useState(action?.documentHtml ?? '');
  const [savedDocumentHtml, setSavedDocumentHtml] = useState(action?.documentHtml ?? '');
  const canEditDocument = !readOnly || action?.assignedCoach === true;
  const startingFrame = story.frames[0];
  const [pitchSettings, setPitchSettings] = useState(() => ({
    ...(action?.pitchSettings ?? defaultPitchSettings),
    players: action?.pitchSettings?.players ?? createDefaultPlayers(),
  }));
  const [editingPlayer, setEditingPlayer] = useState<number | null>(null);
  const [showSettings, setShowSettings] = useState(false);
  const [recordVoice, setRecordVoice] = useState(false);
  const [formations, setFormations] = useState(() => {
    const track = persistence?.recording?.pitchTrack;
    const lastPositions = track?.[track.length - 1]?.positions;
    return {
      1: lastPositions?.length === tacticalTeamSize ? lastPositions : startingFrame.positions,
      2: lastPositions?.length === tacticalTeamSize * 2 ? lastPositions : [
        ...startingFrame.positions.map(([x, y]): Frame['positions'][number] => [x / 2, y]),
        ...startingFrame.positions.map(([x, y]): Frame['positions'][number] => [100 - x / 2, y]),
      ],
    };
  });
  const positions = formations[pitchSettings.teamCount];
  const palette = {
    stripes: pitchColors[pitchSettings.fieldColor],
    left: pitchSettings.leftTeamColor,
    right: pitchSettings.rightTeamColor,
    players: pitchSettings.players,
  };
  const [details, setDetails] = useState<TacticalActionFields>({
    coachId: action?.coachId ?? persistence?.initialCoachId ?? '',
    name: action?.name ?? '',
    title: action?.title ?? '',
    subtitle: action?.subtitle ?? '',
    description: action?.description ?? '',
  });
  const [saved, setSaved] = useState(action ? { id: action.id, revision: action.revision, name: action.name } : undefined);
  const [savedVideo, setSavedVideo] = useState<Blob>();
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [saveMessage, setSaveMessage] = useState('');
  const {
    status, error, loadingPortraits, videoUrl, recording, savedFrames, frozenFrame,
    getRecordingElapsedMs, startRecording, stopRecording, cancelRecording, saveStill, resumeRecording, updateFrozenComment, updateSavedFrame,
  } = usePitchRecording(positions, palette, persistence?.recording);
  const [hiddenVideoUrl, setHiddenVideoUrl] = useState<string | null>(null);
  const [pausedPosition, setPausedPosition] = useState<{ videoUrl: string; timestampMs: number } | null>(null);
  const [overwriteAtMs, setOverwriteAtMs] = useState<number | null>(null);
  const busy = status !== 'idle';
  const preparingOverwrite = overwriteAtMs !== null && !busy;
  const showVideo = !busy && !preparingOverwrite && videoUrl !== null && videoUrl !== hiddenVideoUrl;
  const overwriteTarget = recording?.overwritten && recording.video !== savedVideo ? saved : undefined;

  function prepareOverwrite() {
    if (!pausedPosition || pausedPosition.videoUrl !== videoUrl || !recording) return;
    const { timestampMs } = pausedPosition;
    const track = recording.pitchTrack ?? [];
    const index = track.findIndex((sample) => sample.timestampMs > timestampMs + 1);
    const pose = track[index < 0 ? track.length - 1 : index - 1];
    if (pose) {
      const teamCount = pose.positions.length === tacticalTeamSize * 2 ? 2 : 1;
      setFormations((current) => ({ ...current, [teamCount]: pose.positions }));
      setPitchSettings((current) => ({ ...current, teamCount }));
    }
    setSaveMessage('');
    setOverwriteAtMs(timestampMs);
  }

  function changeDetail(field: keyof TacticalActionFields, value: string) {
    setDetails((current) => ({ ...current, [field]: value }));
    setSaveMessage('');
  }

  function changePitchSetting<K extends Exclude<keyof TacticalPitchSettings, 'players'>>(field: K, value: TacticalPitchSettings[K]) {
    setPitchSettings((current) => ({ ...current, [field]: value }));
    setSaveMessage('');
  }

  function savePlayer(index: number, player: TacticalPlayer) {
    setPitchSettings((current) => {
      const previous = current.players[index];
      const teamStart = Math.floor(index / tacticalTeamSize) * tacticalTeamSize;
      const players = current.players.map((teammate, teammateIndex) => {
        if (teammateIndex === index) return player;
        if (player.role === 'Back' && teammate.role === 'Back'
          && teammateIndex >= teamStart && teammateIndex < teamStart + tacticalTeamSize) {
          return { ...teammate, role: previous.role };
        }
        return teammate;
      });
      return { ...current, players };
    });
    setSaveMessage('');
    setEditingPlayer(null);
  }

  async function save(mode: 'normal' | 'overwrite' | 'copy' = 'normal') {
    if (!persistence || !recording || saving || busy || preparingOverwrite || readOnly) return;
    const name = mode === 'overwrite' ? saved?.name ?? '' : details.name.trim();
    const existing = mode === 'copy' ? undefined : saved;
    if (mode === 'copy' && name.toLowerCase() === saved?.name.trim().toLowerCase()) {
      setSaveMessage('');
      setSaveError('Enter a different Tactical Action Name to save a new version.');
      return;
    }
    setSaveError('');
    setSaveMessage('');
    if (!name || !details.title.trim() || !details.coachId) {
      setSaveError('Enter a Tactical Action name and title and choose a coach.');
      return;
    }
    setSaving(true);
    try {
      const result = await saveTacticalAction({ ...details, name }, recording, persistence.workspaceId, pitchSettings,
        !existing || documentHtml !== savedDocumentHtml ? documentHtml : undefined, existing, mode === 'copy' ? saved?.id : undefined);
      setSaved({ ...result, name });
      setDetails((current) => ({ ...current, name }));
      setSavedVideo(recording.video);
      setSavedDocumentHtml(documentHtml);
      setSaveMessage(mode === 'copy' ? 'New Tactical Action saved.' : 'Tactical Action saved.');
      if (!existing) {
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

  async function saveDocument() {
    if (!action || !persistence || !canEditDocument || saving) return;
    setSaving(true);
    setSaveError('');
    setSaveMessage('');
    try {
      const result = await saveTacticalActionDocument(action.id, persistence.workspaceId, documentHtml);
      const html = result.documentHtml ?? '';
      setDocumentHtml((current) => current === documentHtml ? html : current);
      setSavedDocumentHtml(html);
      setSaveMessage('Tactical document saved.');
    } catch (reason) {
      setSaveError(reason instanceof Error ? reason.message : 'Could not save the tactical document.');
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
    const { teamCount } = pitchSettings;
    setFormations((current) => {
      const updated = [...current[teamCount]];
      updated[playerIndex] = position;
      return { ...current, [teamCount]: updated };
    });
  }

  const selectedCoach = persistence?.coaches.find(({ id }) => id === details.coachId);
  const coachPhotoUrl = resolvePublicImageUrl(selectedCoach?.image);
  const roleLegend = <TacticalRoleLegend teamCount={pitchSettings.teamCount} players={pitchSettings.players} />;
  const voiceToggle = !readOnly && (
    <label className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-700">
      <input
        type="checkbox"
        className="accent-violet-700"
        checked={recordVoice}
        disabled={busy || saving}
        onChange={(event) => setRecordVoice(event.target.checked)}
      />
      <Mic size={15} aria-hidden="true" /> Record voice
    </label>
  );

  return (
    <WhiteboardLayout
      editor
      editorLabelAction={saved && (
        <button type="button" aria-expanded={shareOpen} aria-controls="tactical-action-share"
          className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-sm font-semibold text-violet-800 hover:bg-violet-100"
          onClick={() => setShareOpen((open) => !open)}>
          <Share2 size={15} aria-hidden="true" /> Share
        </button>
      )}
      coachPhoto={selectedCoach && coachPhotoUrl ? { src: coachPhotoUrl, name: selectedCoach.name } : undefined}
      title={persistence ? (action?.title || 'New Tactical Action') : story.title}
      description={persistence ? action?.subtitle : story.description}
      actions={persistence && (readOnly && action ? (
        <Link href={`${WHITEBOARD_PATH}/${action.id}?workspaceId=${encodeURIComponent(action.workspaceId)}&mode=edit`} className={secondaryAction}>Edit</Link>
      ) : overwriteTarget ? (
        <>
          <button type="button" className={primaryAction} disabled={busy || saving || preparingOverwrite} onClick={() => void save('overwrite')}>
            <Save size={16} /> Save over original
          </button>
          <button type="button" className={secondaryAction} disabled={busy || saving || preparingOverwrite} onClick={() => void save('copy')}>
            Save as new action
          </button>
        </>
      ) : (
        <button type="button" className={primaryAction} disabled={busy || saving || !recording || preparingOverwrite} onClick={() => void save()}>
          <Save size={16} /> {saving ? 'Saving…' : 'Save Tactical Action'}
        </button>
      ))}
    >
      {shareOpen && saved && (
        <TacticalActionShareBanner key={saved.id} id={saved.id} name={saved.name} workspaceId={persistence?.workspaceId}
          onClose={() => setShareOpen(false)} />
      )}
      {persistence && !readOnly && (
        <fieldset disabled={saving} className="mb-4 grid gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-2">
          <label className="grid gap-1 text-sm font-semibold text-slate-700">
            Coach
            <select value={details.coachId} disabled={action?.assignedCoach} onChange={(event) => changeDetail('coachId', event.target.value)}
              className="w-full rounded-md border border-slate-300 bg-white p-2 text-sm font-normal">
              <option value="">Select a coach</option>
              {persistence.coaches.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
            </select>
          </label>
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
        </fieldset>
      )}
      {action && readOnly && (
        <dl className="mb-4 flex flex-wrap gap-x-6 gap-y-2 rounded-xl border border-slate-200 bg-white p-4 text-sm">
          <div><dt className="font-semibold">Tactical Action Name</dt><dd>{action.name}</dd></div>
          <div><dt className="font-semibold">Coach</dt><dd>{action.coachName}</dd></div>
          <div><dt className="font-semibold">Creation Date</dt><dd><time dateTime={action.createdAt}>{new Date(action.createdAt).toLocaleDateString()}</time></dd></div>
        </dl>
      )}
      {overwriteTarget && !busy && !preparingOverwrite && (
        <p className="mb-3 text-sm text-slate-700">
          Save over <strong>{overwriteTarget.name}</strong>, or enter a different Tactical Action Name and save as a new action.
        </p>
      )}
      {saveError && <p role="alert" className="mb-3 text-sm text-red-700">{saveError}</p>}
      {saveMessage && <p role="status" className="mb-3 text-sm text-emerald-700">{saveMessage}</p>}
      <div role="group" aria-label="Tactical Action views" className="mb-3 flex flex-wrap gap-2">
        <button
          type="button"
          className={showDocument ? secondaryAction : primaryAction}
          aria-pressed={!showDocument}
          aria-controls="tactical-whiteboard-panel"
          onClick={() => setShowDocument(false)}
        >
          Tactical whiteboard
        </button>
        <button
          type="button"
          className={showDocument ? primaryAction : secondaryAction}
          aria-pressed={showDocument}
          aria-controls="tactical-editor-panel"
          disabled={busy}
          onClick={() => setShowDocument(true)}
        >
          Tactical editor
        </button>
      </div>
      <section id="tactical-editor-panel" aria-label="Tactical document" hidden={!showDocument}
        className="min-w-0 rounded-xl border border-slate-200 bg-white p-3 shadow-sm sm:p-5">
        {showDocument && (!canEditDocument && !documentHtml ? (
          <p className="text-sm text-slate-600">No document is attached to this Tactical Action.</p>
        ) : (
          <CKEditor
            value={documentHtml}
            readOnly={!canEditDocument}
            instanceId="tactical-action-document"
            minHeightPx={460}
            onChange={(html) => {
              setDocumentHtml(html);
              setSaveMessage('');
            }}
          />
        ))}
        {showDocument && action && canEditDocument && (
          <button type="button" className={`${primaryAction} mt-3`}
            disabled={saving || documentHtml === savedDocumentHtml} onClick={() => void saveDocument()}>
            <Save size={16} /> Save document
          </button>
        )}
      </section>
      <section id="tactical-whiteboard-panel" aria-labelledby="pitch-heading" hidden={showDocument}
        className="min-w-0 rounded-xl border border-slate-200 bg-white p-3 shadow-sm sm:p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <h2 id="pitch-heading" className="text-base font-bold">Football pitch</h2>
            {!showVideo && !readOnly && roleLegend}
          </div>
          {!readOnly && !showVideo && (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <fieldset aria-label="Teams on screen" disabled={busy || saving} className="flex flex-wrap gap-x-4 gap-y-2 text-sm">
                {([1, 2] as const).map((count) => (
                  <label key={count} className="flex items-center gap-1.5">
                    <input
                      type="radio"
                      name="tactical-pitch-teams"
                      checked={pitchSettings.teamCount === count}
                      onChange={() => changePitchSetting('teamCount', count)}
                      className="accent-violet-700"
                    />
                    {count === 1 ? 'One team on screen' : 'Both teams on screen'}
                  </label>
                ))}
              </fieldset>
              <button
                type="button"
                className={secondaryAction}
                aria-expanded={showSettings}
                aria-controls="tactical-pitch-settings"
                disabled={busy || saving}
                onClick={() => setShowSettings((open) => !open)}
              >
                <Settings size={16} /> Settings
              </button>
            </div>
          )}
          {!readOnly && <div className="flex flex-wrap items-center gap-2">
            {!showVideo && !busy && voiceToggle}
            {recordVoice && (status === 'recording' || status === 'frozen') && (
              <span className="inline-flex items-center gap-1 text-sm font-medium text-slate-700">
                <Mic size={15} aria-hidden="true" /> {status === 'frozen' ? 'Voice paused' : 'Recording voice'}
              </span>
            )}
            {showVideo && (
              <button type="button" className={`${secondaryAction} disabled:opacity-50`}
                disabled={saving || !pausedPosition || pausedPosition.videoUrl !== videoUrl}
                onClick={prepareOverwrite}>
                Record in overwriting
              </button>
            )}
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
                <RecordingTimer running={status === 'recording'} getElapsedMs={getRecordingElapsedMs} />
                <button type="button" className={primaryAction} onClick={stopRecording}>
                  <Square size={15} /> Stop Recording
                </button>
              </>
            ) : preparingOverwrite ? (
              <>
                <button type="button" className={primaryAction} disabled={loadingPortraits} onClick={() => {
                  void startRecording(overwriteAtMs, recordVoice);
                  setOverwriteAtMs(null);
                }}>
                  <Circle size={16} /> Start overwrite
                </button>
                <button type="button" className={secondaryAction} onClick={() => setOverwriteAtMs(null)}>Cancel overwrite</button>
              </>
            ) : status === 'microphone' ? (
              <button type="button" className={secondaryAction} onClick={cancelRecording}>Cancel recording</button>
            ) : status === 'copying' ? (
              <button type="button" className={secondaryAction} onClick={cancelRecording}>Cancel overwrite</button>
            ) : (
              <button type="button" className={primaryAction} onClick={() => void startRecording(undefined, recordVoice)} disabled={busy || saving || loadingPortraits}>
                <Circle size={16} /> {status === 'starting' ? 'Starting…' : busy ? 'Preparing video…' : showVideo ? 'Record again' : 'Record'}
              </button>
            )}
            {showVideo ? (
              <div className="flex items-center gap-1.5">
                <button type="button" className={secondaryAction} disabled={saving} onClick={() => {
                  setPausedPosition(null);
                  setHiddenVideoUrl(videoUrl);
                }}>Edit pitch</button>
                <EditPitchHelp />
              </div>
            ) : !busy && !preparingOverwrite && videoUrl ? (
              <button type="button" className={secondaryAction} onClick={() => setHiddenVideoUrl(null)}>
                <Play size={16} /> Replay recording
              </button>
            ) : null}
          </div>}
        </div>
        {!readOnly && !showVideo && (
          <fieldset
            id="tactical-pitch-settings"
            aria-label="Tactical Action settings"
            disabled={busy || saving}
            hidden={!showSettings}
            className={showSettings ? 'mb-3 grid gap-3 rounded-md border border-slate-200 p-3 sm:grid-cols-3' : undefined}
          >
            <label className="grid gap-1 text-sm font-semibold">
              Field background
              <select
                className="rounded-md border border-slate-300 bg-white p-2 font-normal"
                value={pitchSettings.fieldColor}
                onChange={(event) => changePitchSetting('fieldColor', event.target.value as TacticalPitchSettings['fieldColor'])}
              >
                <option value="green">Green</option>
                <option value="blue">Blue</option>
                <option value="red">Red</option>
              </select>
            </label>
            {(['leftTeamColor', 'rightTeamColor'] as const).map((field) => (
              <label key={field} className="grid gap-1 text-sm font-semibold">
                {field === 'leftTeamColor' ? 'Left team color' : 'Right team color'}
                <input
                  type="color"
                  className="h-9 w-full cursor-pointer rounded-md border border-slate-300 bg-white p-1"
                  value={pitchSettings[field]}
                  onChange={(event) => changePitchSetting(field, event.target.value)}
                />
              </label>
            ))}
          </fieldset>
        )}
        {error && <p role="alert" className="mb-3 text-sm text-red-700">{error}</p>}
        <p role="status" className="mb-2 text-sm text-slate-600">
          {status === 'recording' ? 'Recording the pitch…' : status === 'frozen' ? 'Recording paused' : status === 'starting' ? 'Starting recording…' : status === 'microphone' ? 'Waiting for microphone permission…' : status === 'copying' ? 'Keeping the video up to the overwrite point…' : status === 'processing' ? 'Preparing your recording…' : showVideo ? 'Recording ready to play' : ''}
        </p>
        {preparingOverwrite && (
          <p className="mb-3 text-sm text-slate-700">
            Overwrite from {formatRecordingTime(overwriteAtMs)}. Adjust the starting positions if needed, then start recording.
          </p>
        )}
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
            visible={!showDocument}
            toolbarExtras={<div className="ml-auto flex flex-wrap items-center gap-x-4 gap-y-2">{voiceToggle}{roleLegend}</div>}
            initialPositionMs={pausedPosition?.videoUrl === videoUrl ? pausedPosition.timestampMs : undefined}
            onPausedPositionChange={readOnly ? undefined : (timestampMs) => {
              setPausedPosition(timestampMs === null ? null : { videoUrl, timestampMs });
            }}
            frames={savedFrames}
            onCommentChange={readOnly || saving ? undefined : updateSavedComment}
            onAttachmentChange={readOnly || saving ? undefined : updateSavedAttachment}
          />
        ) : readOnly ? <p role="status">Loading video…</p> : (
          <>
            <FootballPitch
              key={pitchSettings.teamCount}
              frame={{ ...startingFrame, positions }}
              palette={palette}
              onPlayerMove={busy && status !== 'recording' ? undefined : movePlayer}
              onPlayerEdit={!busy && !saving ? setEditingPlayer : undefined}
            />
            {frozenFrame && status === 'frozen' ? (
              <FrozenFrameComment frame={frozenFrame} onChange={updateFrozenComment} onResume={resumeRecording} />
            ) : !busy || status === 'recording' ? (
              <p className="mt-2 text-sm text-slate-600">Drag a player or use the arrow keys to move it. Double-click a player or press Enter to edit it.</p>
            ) : null}
          </>
        )}
        {!showVideo && !readOnly && (
          <RecordingFrames
            frames={savedFrames}
            onCommentChange={busy || saving ? undefined : updateSavedComment}
            onAttachmentChange={busy || saving ? undefined : updateSavedAttachment}
          />
        )}
      </section>
      {editingPlayer !== null && (
        <PlayerSettingsDialog
          player={pitchSettings.players[editingPlayer]}
          defaults={getPitchPlayer(palette, editingPlayer)}
          onCancel={() => setEditingPlayer(null)}
          onSave={(player) => savePlayer(editingPlayer, player)}
        />
      )}
    </WhiteboardLayout>
  );
}
