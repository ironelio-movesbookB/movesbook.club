'use client';

import { useRef, useState } from 'react';
import ClubArchivePage from '@/components/club/archives/ClubArchivePage';
import MemberProfileSettingsTab from '@/components/club/memberProfile/MemberProfileSettingsTab';
import type { MemberProfileBundle } from '@/lib/club/memberProfileTypes';
import {
  formatDate,
  formatEuro,
  getAuthHeaders,
  withSelectedClubId,
} from '@/lib/club/servicePurchasesClient';
import type { Column } from '@/types/clubTable';

const HISTORY_COLUMNS: Column[] = [
  { key: 'dateStart', header: 'Date START', render: (value) => formatDate(value) },
  { key: 'dateEnd', header: 'Date END', render: (value) => formatDate(value) },
  { key: 'service', header: 'Subscription' },
  { key: 'typology', header: 'Typology' },
  { key: 'value', header: 'Amount', render: (value) => formatEuro(value) },
  { key: 'installment', header: 'Installments' },
  { key: 'status', header: 'Status' },
];

type Props = {
  data: MemberProfileBundle;
  onChange: (next: MemberProfileBundle) => void;
  onReload: () => void;
  readOnly?: boolean;
};

/**
 * Member profile → Subscriptions:
 * history grid (5 visible rows) + current subscription / Payments frame.
 */
export default function MemberSubscriptionsPanel({
  data,
  onChange,
  onReload,
  readOnly = false,
}: Props) {
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [historyRefresh, setHistoryRefresh] = useState(0);

  const club = data.club;
  const clubRef = useRef(club);
  clubRef.current = club;

  const setClub = (next: typeof club | ((prev: typeof club) => typeof club)) => {
    const resolved = typeof next === 'function' ? next(clubRef.current) : next;
    clubRef.current = resolved;
    onChange({ ...data, club: resolved });
  };

  const saveClubSettings = async () => {
    setSaving(true);
    setMessage('');
    try {
      const path = withSelectedClubId(
        `/api/clubs/${encodeURIComponent(data.clubId)}/members/${encodeURIComponent(data.memberId)}/profile`,
      );
      const res = await fetch(path, {
        method: 'PATCH',
        headers: { ...getAuthHeaders(), 'Content-Type': 'application/json' },
        body: JSON.stringify({ club: clubRef.current }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(typeof json.error === 'string' ? json.error : 'Save failed');
      }
      setMessage('Saved.');
      setHistoryRefresh((n) => n + 1);
      onReload();
    } catch (e) {
      setMessage(e instanceof Error ? e.message : 'Save failed');
    } finally {
      setSaving(false);
    }
  };

  const readOnlyClub = readOnly || !data.viewer.canEditClubScoped;

  return (
    <div className="space-y-4">
      <div className="rounded border border-gray-300 bg-white p-3">
        <p className="mb-2 text-sm font-semibold text-gray-800">
          History of subscriptions
        </p>
        <p className="mb-3 text-xs text-gray-500">
          Shows this member&apos;s past subscriptions. Date END defaults to 1 year
          after Date START when not set. Up to 5 rows are visible; scroll for more.
        </p>
        <ClubArchivePage
          key={`subs-history-${historyRefresh}`}
          title="Subscriptions history"
          archiveType="subscriptions"
          clubId={data.clubId}
          memberId={data.memberId}
          columns={HISTORY_COLUMNS}
          pageSize={50}
          maxVisibleRows={5}
          showFilters={false}
          compactFilters
          bordered
          footerHint="Historical subscriptions of this member."
          emptyMessage="No subscription history for this member yet."
          refreshKey={historyRefresh}
        />
      </div>

      <div className="rounded border border-gray-200 bg-white p-4">
        <MemberProfileSettingsTab
          clubId={data.clubId}
          memberUserId={data.memberId}
          entitySportDefault={data.entitySportDefault || 'Football'}
          workspaceKind={data.workspaceKind === 'team' ? 'team' : 'club'}
          ownerAdministrative={data.owner?.administrative}
          club={club}
          setClub={setClub}
          readOnlyClub={readOnlyClub}
          showVisibility={false}
          canEditPaymentDefaults={data.viewer.isClubAdmin}
          saving={saving}
          message={message}
          onSave={() => void saveClubSettings()}
          variant="subscription"
          memberLanguage={data.owner?.otherReferences?.language}
        />
      </div>
    </div>
  );
}
