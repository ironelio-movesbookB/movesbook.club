'use client';

import { useCallback, useEffect, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { ChevronDown, Plus, Settings } from 'lucide-react';
import { sharingFetch, useSharingSummary } from '@/hooks/useSharingSummary';
import {
  SHARE_LIST_LABELS,
  formatShareAvailable,
  isAllowedSharePair,
  notifySharingChanged,
  type SharePartyKind,
  type ShareRequestView,
  type ShareSide,
  type SharedEntry,
} from '@/lib/sharing/sharingTypes';
import SharingFlow from '@/components/sharing/SharingFlow';
import SharingDefaultsModal from '@/components/sharing/SharingDefaultsModal';
import ShareSettingsDialog from '@/components/sharing/ShareSettingsDialog';
import { SharingPasswordModal } from '@/components/sharing/SharingUi';
import { clubApiFetch } from '@/lib/club/servicePurchasesClient';
import { CLUB_COACHES_CHANGED_EVENT } from '@/lib/club/clubCoach.constants';
import { CLUB_STAFF_CHANGED_EVENT } from '@/lib/club/clubStaff.constants';
import { canAccessClubWorkspace, isTeamAccountUserType } from '@/utils/dashboardRouting';

const LIST_ORDER: SharePartyKind[] = ['user', 'club', 'coach', 'team', 'group'];

type WorkspaceCoachRow = {
  id: string;
  name: string;
  roleLabel: string;
  source: 'coach' | 'personal-trainer';
};

/**
 * Communities → My Athletes shared / My Clubs / My Coaches / My teams / My Groups.
 * Yellow “N available” = PCU sharing limits (version settings copied at registration),
 * not creatable-companies and not staff coach slots.
 * Club/team My Coaches also lists Personal Trainers & Coaches under the sharings.
 */
export default function CommunitiesSharingLists({
  renderListExtra,
  defaultOpenKind,
}: {
  /** Extra rows under a list (e.g. athlete team memberships under My teams). */
  renderListExtra?: (kind: SharePartyKind) => ReactNode;
  defaultOpenKind?: SharePartyKind;
}) {
  const { summary } = useSharingSummary();
  const [openKinds, setOpenKinds] = useState<Set<SharePartyKind>>(
    () => new Set(defaultOpenKind ? [defaultOpenKind] : []),
  );
  const [flowKind, setFlowKind] = useState<SharePartyKind | null>(null);
  const [gearKind, setGearKind] = useState<SharePartyKind | null>(null);
  const [removing, setRemoving] = useState<SharedEntry | null>(null);
  const [settingsDialog, setSettingsDialog] = useState<{
    req: ShareRequestView;
    editSide: ShareSide;
  } | null>(null);
  const [settingsBusyId, setSettingsBusyId] = useState<string | null>(null);
  const [workspaceCoaches, setWorkspaceCoaches] = useState<WorkspaceCoachRow[]>([]);

  const openShareSettings = async (entry: SharedEntry) => {
    setSettingsBusyId(entry.shareId);
    try {
      const data = await sharingFetch<{ details: { share: ShareRequestView } }>(
        `/api/sharing/requests/${encodeURIComponent(entry.shareId)}`,
      );
      setSettingsDialog({ req: data.details.share, editSide: entry.viewerSide });
    } catch {
      /* ignore — share may have been removed */
    } finally {
      setSettingsBusyId(null);
    }
  };

  const loadWorkspaceCoaches = useCallback(async () => {
    try {
      const userType = String(JSON.parse(localStorage.getItem('user') || '{}')?.userType ?? '');
      const isClubOrTeam =
        canAccessClubWorkspace(userType) || isTeamAccountUserType(userType);
      if (!isClubOrTeam) {
        setWorkspaceCoaches([]);
        return;
      }
      const data = await clubApiFetch<{ items: WorkspaceCoachRow[] }>(
        '/api/club/personal-trainers-coaches',
      );
      setWorkspaceCoaches(Array.isArray(data.items) ? data.items : []);
    } catch {
      setWorkspaceCoaches([]);
    }
  }, []);

  useEffect(() => {
    void loadWorkspaceCoaches();
    const onChange = () => void loadWorkspaceCoaches();
    window.addEventListener(CLUB_COACHES_CHANGED_EVENT, onChange);
    window.addEventListener(CLUB_STAFF_CHANGED_EVENT, onChange);
    return () => {
      window.removeEventListener(CLUB_COACHES_CHANGED_EVENT, onChange);
      window.removeEventListener(CLUB_STAFF_CHANGED_EVENT, onChange);
    };
  }, [loadWorkspaceCoaches]);

  const toggle = (kind: SharePartyKind) =>
    setOpenKinds((prev) => {
      const next = new Set(prev);
      if (next.has(kind)) next.delete(kind);
      else next.add(kind);
      return next;
    });

  const canShareTo = (kind: SharePartyKind) => {
    if (!summary) return false;
    if (summary.isCompanyAdmin) return summary.companies.some((c) => isAllowedSharePair(c.kind, kind));
    return isAllowedSharePair('user', kind);
  };

  return (
    <>
      {LIST_ORDER.map((kind) => {
        const open = openKinds.has(kind);
        const entries = summary?.shared[kind] ?? [];
        const sharable = canShareTo(kind);
        const extra = renderListExtra?.(kind);
        const showStaffCoaches = kind === 'coach' && workspaceCoaches.length > 0;
        const showEmpty = entries.length === 0 && !extra && !showStaffCoaches;

        return (
          <div key={kind} className="border-t border-gray-700" data-sharing-list={kind}>
            <div className="flex w-full items-center gap-1 px-2 py-2 hover:bg-gray-750">
              <button
                type="button"
                onClick={() => sharable && setFlowKind(kind)}
                disabled={!sharable}
                aria-label={`Share — ${SHARE_LIST_LABELS[kind]}`}
                title={sharable ? 'Add a sharing' : undefined}
                className="rounded p-1.5 text-gray-300 hover:bg-gray-700 hover:text-white disabled:cursor-default disabled:opacity-30 disabled:hover:bg-transparent"
              >
                <Plus className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => toggle(kind)}
                aria-expanded={open}
                className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2 text-left"
              >
                <span className="text-sm">{SHARE_LIST_LABELS[kind]}</span>
                {summary && sharable ? (
                  <span className="text-[11px] font-semibold text-yellow-300">
                    {formatShareAvailable(summary.limits[kind])}
                  </span>
                ) : null}
              </button>
              {sharable ? (
                <button
                  type="button"
                  onClick={() => setGearKind(kind)}
                  aria-label={`Sharing settings — ${SHARE_LIST_LABELS[kind]}`}
                  title="Sharing settings"
                  className="rounded p-1.5 text-gray-400 hover:bg-gray-700 hover:text-white"
                >
                  <Settings className="h-4 w-4" />
                </button>
              ) : null}
              <button
                type="button"
                onClick={() => toggle(kind)}
                aria-label={open ? 'Collapse' : 'Expand'}
                className="rounded p-1.5"
              >
                <ChevronDown
                  className={`h-4 w-4 opacity-60 transition-transform ${open ? 'rotate-180' : 'rotate-[-90deg]'}`}
                />
              </button>
            </div>
            {open ? (
              <div className="border-t border-gray-700 bg-[#2d2d2d] px-4 py-3">
                {showEmpty ? (
                  <p className="py-1 text-center text-xs text-gray-400">No sharing yet</p>
                ) : null}
                {entries.length > 0 ? (
                  <ul className="space-y-1">
                    {entries.map((entry) => (
                      <li key={entry.shareId} className="flex items-center gap-2">
                        <Link
                          href={`/sharing/view/${encodeURIComponent(entry.shareId)}`}
                          className="min-w-0 flex-1 truncate text-sm font-semibold text-yellow-300 hover:underline"
                          title={entry.party.name}
                        >
                          {entry.party.name}
                        </Link>
                        <button
                          type="button"
                          onClick={() => void openShareSettings(entry)}
                          disabled={settingsBusyId === entry.shareId}
                          className="shrink-0 rounded px-2 py-0.5 text-[11px] font-semibold text-lime-400 hover:bg-gray-700 hover:text-lime-300 disabled:opacity-60"
                          title="Sections shared — edit anytime"
                        >
                          Shared info
                        </button>
                        <button
                          type="button"
                          onClick={() => setRemoving(entry)}
                          className="shrink-0 rounded bg-red-700 px-2 py-0.5 text-[11px] font-semibold text-white hover:bg-red-600"
                        >
                          Remove
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : null}
                {showStaffCoaches ? (
                  <ul
                    className={`space-y-1 ${entries.length > 0 ? 'mt-2 border-t border-white/10 pt-2' : ''}`}
                  >
                    <li className="pb-1 text-[10px] font-semibold uppercase tracking-wide text-gray-400">
                      Personal Trainers &amp; Coaches
                    </li>
                    {workspaceCoaches.map((row) => (
                      <li key={row.id}>
                        <Link
                          href="/clubMembers/memberList?section=staff&nav=archive&tab=personal-trainers"
                          className="flex w-full items-center gap-2 rounded px-1 py-1.5 text-left text-sm text-yellow-300 hover:bg-zinc-700/80 hover:underline"
                          title={row.roleLabel}
                        >
                          <span
                            className="h-2.5 w-2.5 shrink-0 rounded-full bg-lime-400 shadow-[0_0_6px_rgba(163,230,53,0.8)]"
                            aria-hidden
                          />
                          <span className="min-w-0 flex-1 truncate font-semibold">{row.name}</span>
                          <span className="shrink-0 text-[10px] font-medium text-[#ffe566]">
                            {row.source === 'coach' ? 'Coach' : 'PT'}
                          </span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                ) : null}
                {extra}
              </div>
            ) : null}
          </div>
        );
      })}

      {flowKind && summary ? (
        <SharingFlow listKind={flowKind} summary={summary} onClose={() => setFlowKind(null)} />
      ) : null}
      {gearKind && summary ? (
        <SharingDefaultsModal listKind={gearKind} summary={summary} onClose={() => setGearKind(null)} />
      ) : null}
      {removing ? (
        <SharingPasswordModal
          title="Remove sharing"
          message={`Enter the Club Admin password to remove the sharing with ${removing.party.name}.`}
          confirmLabel="Remove"
          onClose={() => setRemoving(null)}
          onSubmit={async (password) => {
            await sharingFetch(`/api/sharing/requests/${encodeURIComponent(removing.shareId)}`, {
              method: 'PATCH',
              body: JSON.stringify({ action: 'remove', password }),
            });
            setRemoving(null);
            notifySharingChanged();
          }}
        />
      ) : null}
      {settingsDialog ? (
        <ShareSettingsDialog
          req={settingsDialog.req}
          editSide={settingsDialog.editSide}
          onClose={() => setSettingsDialog(null)}
        />
      ) : null}
    </>
  );
}
