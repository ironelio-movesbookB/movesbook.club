import { clubApiFetch, withSelectedClubId } from '@/lib/club/servicePurchasesClient';
import type { TacticalActionDetail, TacticalActionFields, TacticalActionSummary } from '@/lib/club/tacticalActionTypes';
import type { RecordingDraft, SavedRecordingFrame } from './usePitchRecording';

export const tacticalActionsApi = '/api/club/tactical-actions';

export function inSelectedWorkspace(url: string, selectedId?: string | null) {
  return selectedId
    ? `${url}${url.includes('?') ? '&' : '?'}clubId=${encodeURIComponent(selectedId)}`
    : withSelectedClubId(url);
}

function authHeaders() {
  const token = localStorage.getItem('token');
  return token ? { Authorization: `Bearer ${token}` } : undefined;
}

export function tacticalActionEndpoint(id: string) {
  return `${tacticalActionsApi}/${encodeURIComponent(id)}`;
}

export function listTacticalActions(selectedId?: string | null, coachId?: string, signal?: AbortSignal) {
  const url = coachId ? `${tacticalActionsApi}?coachId=${encodeURIComponent(coachId)}` : tacticalActionsApi;
  return clubApiFetch<{ items: TacticalActionSummary[] }>(inSelectedWorkspace(url, selectedId), { signal });
}

async function fetchMedia(url: string, signal: AbortSignal) {
  const response = await fetch(url, { headers: authHeaders(), signal });
  if (!response.ok) throw new Error('Could not load the saved recording media.');
  return response.blob();
}

function readStill(file: Blob) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Could not load a saved frame.'));
    reader.readAsDataURL(file);
  });
}

export async function loadTacticalAction(id: string, workspaceId: string | null, signal: AbortSignal) {
  const action = await clubApiFetch<TacticalActionDetail>(inSelectedWorkspace(tacticalActionEndpoint(id), workspaceId), { signal });
  const video = await fetchMedia(action.videoUrl, signal);
  const frames: SavedRecordingFrame[] = [];
  for (const { timestampMs, comment, imageUrl, attachment } of action.frames) {
    const image = await readStill(await fetchMedia(imageUrl, signal));
    if (attachment?.kind === 'image') {
      const file = await fetchMedia(attachment.url, signal);
      frames.push({ timestampMs, comment, image, attachment: { kind: 'image', file: new File([file], attachment.name, { type: file.type }) } });
    } else {
      frames.push({ timestampMs, comment, image, attachment });
    }
  }
  return { action, recording: { video, frames } };
}

export async function saveTacticalAction(
  fields: TacticalActionFields,
  recording: RecordingDraft,
  workspaceId: string | null,
  existing?: { id: string; revision: string },
) {
  const form = new FormData();
  form.set('video', recording.video, 'recording');
  const frames = [];
  for (const [index, { timestampMs, comment, image, attachment }] of recording.frames.entries()) {
    form.set(`frame-${index}`, await fetch(image).then((response) => response.blob()), 'frame.png');
    if (attachment?.kind === 'image') form.set(`attachment-${index}`, attachment.file);
    frames.push({
      timestampMs, comment,
      attachment: attachment?.kind === 'image' ? { kind: 'image' } : attachment,
    });
  }
  form.set('details', JSON.stringify({ ...fields, revision: existing?.revision, frames }));
  const url = existing ? tacticalActionEndpoint(existing.id) : tacticalActionsApi;
  const response = await fetch(inSelectedWorkspace(url, workspaceId), {
    method: existing ? 'PUT' : 'POST',
    headers: authHeaders(),
    body: form,
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || `Saving failed (${response.status}).`);
  return data as { id: string; revision: string };
}
