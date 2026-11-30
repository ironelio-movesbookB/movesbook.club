'use client';

import { useState } from 'react';
import { sharingFetch } from '@/hooks/useSharingSummary';
import {
  notifySharingChanged,
  type ShareRequestView,
  type ShareSide,
} from '@/lib/sharing/sharingTypes';
import { SharingModal, SharingSectionsPanel } from '@/components/sharing/SharingUi';

/**
 * Summary table of sections shared (sender | recipient).
 * While the share is pending/accepted, the current user can always add/remove
 * checkboxes on their own side and Save.
 */
export default function ShareSettingsDialog({
  req,
  editSide,
  onClose,
}: {
  req: ShareRequestView;
  /** Defaults to the viewer’s own side so own sections stay editable anytime. */
  editSide?: ShareSide | null;
  onClose: () => void;
}) {
  const [senderSections, setSenderSections] = useState(req.senderSections);
  const [recipientSections, setRecipientSections] = useState(req.recipientSections);
  const [saveAsDefault, setSaveAsDefault] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ownSide = editSide ?? req.viewerSide;
  const editable =
    req.status === 'pending' || req.status === 'accepted' ? ownSide : null;

  const save = async () => {
    if (!editable) return;
    setSaving(true);
    setError(null);
    try {
      await sharingFetch(`/api/sharing/requests/${encodeURIComponent(req.id)}`, {
        method: 'PATCH',
        body: JSON.stringify({
          action: 'update_sections',
          sections: editable === 'sender' ? senderSections : recipientSections,
          saveAsDefault,
        }),
      });
      notifySharingChanged();
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save');
    } finally {
      setSaving(false);
    }
  };

  return (
    <SharingModal title="Sharing settings" onClose={onClose} wide>
      <SharingSectionsPanel
        sender={req.sender}
        recipient={req.recipient}
        senderSections={senderSections}
        recipientSections={recipientSections}
        editableSide={editable}
        onChange={(side, next) => (side === 'sender' ? setSenderSections(next) : setRecipientSections(next))}
      />
      {editable ? (
        <>
          <label className="mt-3 flex items-center gap-2 text-sm text-gray-700">
            <input type="checkbox" checked={saveAsDefault} onChange={(e) => setSaveAsDefault(e.target.checked)} />
            Use these sections as my default for this type of {editable === 'sender' ? 'recipient' : 'sender'}
          </label>
          {error ? <p className="mt-2 text-sm text-red-600">{error}</p> : null}
          <div className="mt-4 flex justify-end gap-2">
            <button type="button" onClick={onClose} className="rounded border border-gray-300 px-4 py-1.5 text-sm">
              Cancel
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => void save()}
              className="rounded bg-teal-700 px-4 py-1.5 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-60"
            >
              {saving ? 'Saving...' : 'Save'}
            </button>
          </div>
        </>
      ) : null}
    </SharingModal>
  );
}
