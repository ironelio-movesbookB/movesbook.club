import { useEffect, useRef, useState, type FormEvent } from 'react';
import { tacticalPlayerPhotoMaxLength, tacticalPlayerRoles, type TacticalPlayer } from '@/lib/club/tacticalActionTypes';
import { roleColors } from './pitchSettings';
import { primaryAction, secondaryAction } from './WhiteboardLayout';

async function readPlayerPhoto(file: File) {
  if (file.size > 10 * 1024 * 1024) throw new Error('Photo exceeds 10 MB.');
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();

    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 128;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Photo preview is unavailable.');
    const size = Math.min(image.naturalWidth, image.naturalHeight);
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(
      image, (image.naturalWidth - size) / 2, (image.naturalHeight - size) / 2, size, size,
      0, 0, canvas.width, canvas.height,
    );
    const photo = canvas.toDataURL('image/jpeg', 0.85);
    if (!photo.startsWith('data:image/jpeg;base64,') || photo.length > tacticalPlayerPhotoMaxLength) {
      throw new Error('The photo could not be resized.');
    }
    return photo;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export default function PlayerSettingsDialog({
  player, defaults, onCancel, onSave,
}: {
  player: TacticalPlayer;
  defaults: { team: string; defaultNumber: number; teamColor: string };
  onCancel: () => void;
  onSave: (player: TacticalPlayer) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [draft, setDraft] = useState(player);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (dialog.current && !dialog.current.open) dialog.current.showModal();
  }, []);

  async function choosePhoto(file?: File) {
    if (!file) return;
    setLoading(true);
    setError('');
    try {
      const photo = await readPlayerPhoto(file);
      setDraft((current) => ({ ...current, photo }));
    } catch {
      setError('Could not load that photo. Choose a supported image under 10 MB.');
    } finally {
      setLoading(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!loading && Number.isInteger(draft.number) && draft.number >= 1 && draft.number <= 99) onSave(draft);
  }

  return (
    <dialog
      ref={dialog}
      aria-labelledby="player-settings-title"
      onCancel={(event) => { event.preventDefault(); onCancel(); }}
      className="w-[min(92vw,28rem)] rounded-xl border border-slate-200 bg-white p-5 text-slate-900 shadow-xl backdrop:bg-slate-900/50"
    >
      <form className="grid gap-4" onSubmit={submit}>
        <h3 id="player-settings-title" className="text-lg font-bold">{defaults.team} team player {player.number}</h3>
        <div className="grid grid-cols-2 gap-3">
          <label className="grid gap-1 text-sm font-semibold">
            Number
            <input
              type="number"
              min={1}
              max={99}
              required
              value={draft.number || ''}
              onChange={(event) => setDraft({ ...draft, number: Number(event.target.value) })}
              className="w-full rounded-md border border-slate-300 p-2 font-normal"
            />
          </label>
          <label className="grid gap-1 text-sm font-semibold">
            Player color
            <input
              type="color"
              value={draft.color ?? defaults.teamColor}
              onChange={(event) => setDraft({ ...draft, color: event.target.value })}
              className="h-10 w-full rounded-md border border-slate-300 bg-white p-1"
            />
          </label>
        </div>
        <label className="grid gap-1 text-sm font-semibold">
          Role
          <select
            value={draft.role}
            onChange={(event) => setDraft({ ...draft, role: event.target.value as TacticalPlayer['role'] })}
            className="rounded-md border border-slate-300 bg-white p-2 font-normal"
          >
            {tacticalPlayerRoles.map((role) => <option key={role}>{role}</option>)}
          </select>
        </label>
        {draft.role === 'Back' && player.role !== 'Back' && (
          <p className="text-sm text-slate-600">If the team already has a Back, that player takes the previous role of this player.</p>
        )}
        <div className="flex items-center gap-3">
          {draft.photo && (
            <div
              role="img"
              aria-label="Player photo preview"
              className="h-14 w-14 shrink-0 rounded-full border-4 bg-cover bg-center"
              style={{ borderColor: roleColors[draft.role], backgroundImage: `url("${draft.photo}")` }}
            />
          )}
          <label className="grid min-w-0 gap-1 text-sm font-semibold">
            Athlete photo
            <input
              type="file"
              accept="image/*"
              disabled={loading}
              className="w-full text-sm font-normal"
              onChange={(event) => {
                const file = event.currentTarget.files?.[0];
                event.currentTarget.value = '';
                void choosePhoto(file);
              }}
            />
          </label>
        </div>
        {loading && <p role="status" className="text-sm">Loading photo…</p>}
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className={secondaryAction}
            onClick={() => setDraft({ ...draft, number: defaults.defaultNumber, color: undefined })}
          >
            Restore default number and color
          </button>
          {draft.photo && (
            <button type="button" disabled={loading} className={secondaryAction} onClick={() => setDraft({ ...draft, photo: undefined })}>
              Remove photo
            </button>
          )}
        </div>
        <div className="flex justify-end gap-2">
          <button type="button" className={secondaryAction} onClick={onCancel}>Cancel</button>
          <button type="submit" className={primaryAction} disabled={loading}>Apply</button>
        </div>
      </form>
    </dialog>
  );
}
