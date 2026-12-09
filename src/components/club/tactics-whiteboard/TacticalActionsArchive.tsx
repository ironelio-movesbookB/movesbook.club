'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Plus, Share2 } from 'lucide-react';
import { useClubWorkspace } from '@/contexts/ClubWorkspaceContext';
import { clubApiFetch, formatDate } from '@/lib/club/servicePurchasesClient';
import type { TacticalActionSummary } from '@/lib/club/tacticalActionTypes';
import PromocodeConfirmModal from '@/components/promocodes/PromocodeConfirmModal';
import { WHITEBOARD_PATH } from './stories';
import { inSelectedWorkspace, listTacticalActions, tacticalActionEndpoint } from './tacticalActionClient';
import TacticalActionShareBanner from './TacticalActionShareBanner';
import WhiteboardLayout, { primaryAction, secondaryAction } from './WhiteboardLayout';

export default function TacticalActionsArchive({ coachId }: { coachId?: string }) {
  const { selectedClubId } = useClubWorkspace();
  const [items, setItems] = useState<TacticalActionSummary[]>([]);
  const [assignedCoach, setAssignedCoach] = useState(true);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [sharing, setSharing] = useState<TacticalActionSummary | null>(null);
  const [pendingDelete, setPendingDelete] = useState<TacticalActionSummary | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [signedOut, setSignedOut] = useState(false);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const noToken = !localStorage.getItem('token');
    setSignedOut(noToken);
    setError('');
    setItems([]);
    setPendingDelete(null);
    setSharing(null);
    setLoading(!noToken);
    if (!noToken) {
      listTacticalActions(selectedClubId, coachId, controller.signal)
        .then(({ items, assignedCoach }) => {
          if (controller.signal.aborted) return;
          setItems(items);
          setAssignedCoach(assignedCoach);
        })
        .catch((reason: Error) => { if (!controller.signal.aborted) setError(reason.message); })
        .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    }
    return () => controller.abort();
  }, [selectedClubId, coachId, reload]);

  async function confirmDelete() {
    if (!pendingDelete || deleting) return;
    const { id, workspaceId } = pendingDelete;
    setError('');
    setDeleting(true);
    try {
      await clubApiFetch(inSelectedWorkspace(tacticalActionEndpoint(id), workspaceId), { method: 'DELETE' });
      setItems((current) => current.filter((item) => item.id !== id));
      setSharing((current) => current?.id === id ? null : current);
      setPendingDelete(null);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not delete the Tactical Action.');
      setPendingDelete(null);
    } finally {
      setDeleting(false);
    }
  }

  const query = new URLSearchParams();
  if (coachId) query.set('coachId', coachId);
  if (selectedClubId) query.set('workspaceId', selectedClubId);
  const createAction = !signedOut && !assignedCoach && (
    <Link href={`${WHITEBOARD_PATH}/new?${query}`} className={primaryAction}>
      <Plus size={16} /> New Tactical Action
    </Link>
  );

  const grid = (
    <section id={coachId ? 'tactical-actions' : undefined} aria-label="Tactical Actions archive" className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      {coachId && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-xl font-bold">Tactical Actions</h2>
          {createAction}
        </div>
      )}
      {sharing && (
        <TacticalActionShareBanner key={sharing.id} id={sharing.id} name={sharing.name} workspaceId={sharing.workspaceId}
          onClose={() => setSharing(null)} />
      )}
      {error && !items.length && !loading ? (
        <div className="flex flex-wrap items-center gap-3">
          <p role="alert" className="text-sm text-red-700">{error}</p>
          <button type="button" className={secondaryAction} onClick={() => setReload((value) => value + 1)}>
            Retry
          </button>
        </div>
      ) : null}
      {error && items.length > 0 && <p role="alert" className="mb-3 text-sm text-red-700">{error}</p>}
      {signedOut ? (
        <div className="flex flex-wrap items-center gap-3">
          <p>Sign in to manage saved Tactical Actions.</p>
        </div>
      ) : loading ? (
        <p role="status">Loading Tactical Actions…</p>
      ) : !items.length ? (
        error ? null : <p>No Tactical Actions saved.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[700px] text-left text-sm">
            <thead className="bg-violet-50">
              <tr>
                {['Tactical Action Name', 'Creation Date', 'Coach', 'Title', 'Subtitle', 'Actions'].map((column) => (
                  <th key={column} scope="col" className="px-3 py-2">{column}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {items.map((item) => {
                const url = `${WHITEBOARD_PATH}/${item.id}?workspaceId=${encodeURIComponent(item.workspaceId)}`;
                return (
                  <tr key={item.id}>
                    <th scope="row" className="px-3 py-2 font-semibold">{item.name}</th>
                    <td className="whitespace-nowrap px-3 py-2"><time dateTime={item.createdAt}>{formatDate(item.createdAt)}</time></td>
                    <td className="px-3 py-2">{item.coachName}</td>
                    <td className="px-3 py-2">{item.title}</td>
                    <td className="px-3 py-2">{item.subtitle}</td>
                    <td className="px-3 py-2">
                      <div className="flex gap-2">
                        <Link className={secondaryAction} href={url}>Open</Link>
                        <Link className={secondaryAction} href={`${url}&mode=edit`}>Edit</Link>
                        <button className={secondaryAction} type="button" aria-label={`Share ${item.name}`} onClick={() => setSharing(item)}>
                          <Share2 size={16} aria-hidden="true" /> Share
                        </button>
                        {!assignedCoach && (
                          <button className={secondaryAction} type="button" onClick={() => setPendingDelete(item)}>Delete</button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <PromocodeConfirmModal
        open={pendingDelete !== null}
        title="Delete Tactical Action"
        message={`Delete “${pendingDelete?.name ?? ''}” and its recording and saved frames?`}
        confirmLabel="Delete"
        destructive
        loading={deleting}
        onClose={() => setPendingDelete(null)}
        onConfirm={() => void confirmDelete()}
      />
    </section>
  );

  return coachId ? grid : (
    <WhiteboardLayout title="Tactical Actions" actions={createAction}>
      {grid}
    </WhiteboardLayout>
  );
}
