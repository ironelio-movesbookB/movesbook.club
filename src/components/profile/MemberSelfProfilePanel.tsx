'use client';

import { useSportT } from '@/components/sport/useSportT';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Loader2, X } from 'lucide-react';
import ClubMemberProfileEditor, {
  type ProfileTabId,
} from '@/components/club/memberProfile/ClubMemberProfileEditor';
import type { MemberProfileBundle } from '@/lib/club/memberProfileTypes';
import { isMemberUnderage } from '@/lib/club/memberProfileDefaults';
import { PARENTS_TAB_LABEL } from '@/lib/club/memberProfileTypes';
import { getAuthHeaders, withSelectedClubId } from '@/lib/club/servicePurchasesClient';
import AutoTranslate, { useAutoTranslateRef } from '@/components/i18n/AutoTranslate';
import ScrollArrowsRow from '@/components/ui/ScrollArrowsRow';
import SponsorSlot, { useSectionSponsors } from '@/components/club/sponsors/SponsorSlot';
import type { SponsorSectionKey } from '@/lib/club/sponsors/sponsorConstants';

type ClubOption = { id: string; name: string };

type TabMeta = { id: ProfileTabId; label: string; clubScoped: boolean };

const SHARED_TABS: TabMeta[] = [
  { id: 'owner-profile', label: 'Member profile', clubScoped: false },
  { id: 'contacts', label: 'Contacts', clubScoped: false },
  { id: 'activities', label: 'My Activities', clubScoped: false },
  { id: 'references', label: 'References', clubScoped: false },
];

const CLUB_TABS: TabMeta[] = [
  { id: 'parents', label: PARENTS_TAB_LABEL, clubScoped: true },
  { id: 'pay-for', label: 'Pay for…', clubScoped: true },
  { id: 'other-details', label: 'Other Club data', clubScoped: true },
  { id: 'settings', label: 'Settings', clubScoped: true },
  { id: 'messages-staff', label: 'Alert posted', clubScoped: true },
  { id: 'notes-coach', label: 'Coach notes', clubScoped: true },
  { id: 'presences', label: 'Presences', clubScoped: true },
  { id: 'stats', label: 'Stats', clubScoped: true },
];

/** Short “what this section does” copy shown to members. */
const TAB_FUNCTION_HELP: Partial<Record<ProfileTabId, string>> = {
  'owner-profile':
    'Your personal identity data (login, address, personal and medical info). Shared across every club. Managed by you (*Member profile can be shared).',
  contacts:
    'Your public contact details and social links. Managed by you; shared across every club.',
  activities:
    'Preferred days and free-time activities (Music, Sport, Travels, …). Managed by you; shared across every club.',
  references:
    'Your references text and level. Managed by you; shared across every club.',
  'pay-for':
    'Lists other club members whose fees or purchases you pay for (family members, children, etc.). Managed by the club admin for this club.',
  'other-details':
    'Other Club/Team data for this membership (status, membership dates, tutors, insurance, news permissions). Most fields are managed by the club/team admin; signatures and rule/privacy acceptance are managed by the member.',
  parents:
    'Parent / tutor contacts for underage members in this club. Managed by the club admin; visible only when the member is under 18.',
  settings:
    'How this club shows your profile (theme, sharing, follow-up). Managed by the club admin.',
  'messages-staff':
    'Alerts posted by club staff about your membership. Visible when the admin enables this label for you.',
  'notes-coach':
    'Notes written by coaches for you (login/logout notices, training comments). Visible when enabled by the club admin.',
  presences:
    'Graphs and history of your attendances / accesses at this club. Visible when enabled by the club admin.',
  stats:
    'Your sport statistics per season, recorded by the club/team admin. Visible when enabled by the club admin.',
};

function tabVisibleForMember(tab: TabMeta, data: MemberProfileBundle | null): boolean {
  if (!tab.clubScoped) return true;
  if (!data) return true;
  if (data.viewer.isClubAdmin) return true;

  const v = data.club.visibility;

  switch (tab.id) {
    case 'pay-for':
      return Boolean(v.payFor);
    case 'other-details':
      return Boolean(v.otherDetails);
    case 'parents': {
      const dob = data.owner.personal.dateOfBirth || data.user.birthdate || '';
      if (!isMemberUnderage(dob)) return false;
      return Boolean(v.parents);
    }
    case 'settings':
      return Boolean(v.settings);
    case 'messages-staff':
      return Boolean(v.messagesStaff);
    case 'notes-coach':
      return Boolean(v.notesCoach);
    case 'presences':
      return Boolean(v.presences);
    case 'stats':
      return Boolean(v.stats);
    default:
      return true;
  }
}

function clubTabBlockedContent(
  tab: TabMeta | undefined,
  data: MemberProfileBundle,
  clubName: string,
  st: (text: string) => string,
): { whatItDoes: string; whyBlocked: string } {
  const whatItDoes = st(
    (tab && TAB_FUNCTION_HELP[tab.id]) ||
      'This club section stores data linked to your membership.',
  );

  const dob = data.owner.personal.dateOfBirth || data.user.birthdate || '';
  const notEnabled = st(
    'The club admin has not enabled reading of this label for you. Use Change club to try another club, or ask the admin to enable it.',
  );
  let whyBlocked = clubName ? `${clubName}: ${notEnabled}` : notEnabled;

  if (tab?.id === 'parents' && !isMemberUnderage(dob)) {
    whyBlocked = st(
      'Parents is available only for underage members (under 18). Update the date of birth on Owner profile if needed, or ask the club admin.',
    );
  }

  return { whatItDoes, whyBlocked };
}

type Props = {
  userId: string;
  clubs: ClubOption[];
  /** Open on this tab (default: Member profile). */
  initialTab?: ProfileTabId;
  /** Prefill which club/team DB to load (from sidebar User Profile picker). */
  initialClubId?: string;
  /** When set, only these tabs are shown (e.g. Contacts + My Activities). */
  onlyTabs?: ProfileTabId[];
  title?: string;
  description?: string;
  onClose?: () => void;
};

function MemberSelfProfilePanelView({
  userId,
  clubs,
  initialTab = 'owner-profile',
  initialClubId,
  onlyTabs,
  title,
  description,
  onClose,
}: Props) {
  const [activeTab, setActiveTab] = useState<ProfileTabId>(initialTab);
  const [selectedClubId, setSelectedClubId] = useState<string>(() => {
    if (initialClubId && clubs.some((c) => c.id === initialClubId)) return initialClubId;
    return '';
  });
  const st = useSportT();
  const [pickerOpen, setPickerOpen] = useState(false);
  const pickerRef = useAutoTranslateRef<HTMLDivElement>();
  const [pendingClubTab, setPendingClubTab] = useState<ProfileTabId | null>(null);
  const [data, setData] = useState<MemberProfileBundle | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const sharedTabs = useMemo(() => {
    if (!onlyTabs?.length) return SHARED_TABS;
    return SHARED_TABS.filter((tab) => onlyTabs.includes(tab.id));
  }, [onlyTabs]);

  const clubTabs = useMemo(() => {
    if (!onlyTabs?.length) return CLUB_TABS;
    return CLUB_TABS.filter((tab) => onlyTabs.includes(tab.id));
  }, [onlyTabs]);

  /** Contacts / Activities / References / Owner are shared — load the self API when that is all we show. */
  const sharedOnlyMode = Boolean(onlyTabs?.length) && clubTabs.length === 0;

  const activeMeta = useMemo(
    () => [...sharedTabs, ...clubTabs].find((t) => t.id === activeTab),
    [activeTab, sharedTabs, clubTabs],
  );

  const loadSelf = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await fetch('/api/user/member-profile', {
        headers: getAuthHeaders(),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(typeof json.error === 'string' ? json.error : 'Failed to load profile');
      }
      setData(json as MemberProfileBundle);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to load');
      setData(null);
    } finally {
      setLoading(false);
    }
  }, []);

  const loadClub = useCallback(
    async (clubId: string) => {
      if (!clubId || !userId) return;
      setLoading(true);
      setError('');
      try {
        const res = await fetch(
          withSelectedClubId(
            `/api/clubs/${encodeURIComponent(clubId)}/members/${encodeURIComponent(userId)}/profile`,
          ),
          { headers: getAuthHeaders() },
        );
        const json = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(typeof json.error === 'string' ? json.error : 'Failed to load profile');
        }
        setData(json as MemberProfileBundle);
        setSelectedClubId(clubId);
      } catch (e: unknown) {
        setError(e instanceof Error ? e.message : 'Failed to load');
        setData(null);
      } finally {
        setLoading(false);
      }
    },
    [userId],
  );

  useEffect(() => {
    if (sharedOnlyMode || clubs.length === 0) {
      void loadSelf();
      return;
    }
    const preferred =
      (initialClubId && clubs.some((c) => c.id === initialClubId) && initialClubId) ||
      selectedClubId ||
      clubs[0].id;
    void loadClub(preferred);
    // Only re-run when club list / preferred id changes — not on every selectedClubId tick.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- intentional: avoid reload loops after loadClub sets selectedClubId
  }, [clubs, loadSelf, loadClub, sharedOnlyMode, initialClubId]);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    if (!onlyTabs?.length) return;
    if (!onlyTabs.includes(activeTab)) {
      setActiveTab(onlyTabs[0] || initialTab);
    }
  }, [onlyTabs, activeTab, initialTab]);

  const profileSource = sharedOnlyMode || clubs.length === 0 ? 'self' : 'club';

  // Always show all labels (or onlyTabs); enforce club-admin visibility after a club is selected.
  const tabs = useMemo(
    () => ({
      shared: sharedTabs,
      club: clubTabs,
      all: [...sharedTabs, ...clubTabs],
    }),
    [sharedTabs, clubTabs],
  );

  const clubTabBlocked =
    Boolean(activeMeta?.clubScoped) &&
    Boolean(data) &&
    data!.clubId === selectedClubId &&
    !tabVisibleForMember(activeMeta!, data);

  const openTab = (tab: TabMeta) => {
    if (!tab.clubScoped) {
      setActiveTab(tab.id);
      // Ensure shared data is loaded via any club membership
      if (clubs.length && !data) {
        void loadClub(selectedClubId || clubs[0].id);
      }
      return;
    }

    if (clubs.length === 0) {
      setError(st('You are not a member of any club or team yet. Join one to open this section.'));
      return;
    }

    if (clubs.length === 1) {
      setActiveTab(tab.id);
      void loadClub(clubs[0].id);
      return;
    }

    // Multiple clubs → ask which club DB to open (requirement)
    setPendingClubTab(tab.id);
    setPickerOpen(true);
  };

  const confirmClub = (clubId: string) => {
    const tab = pendingClubTab;
    setPickerOpen(false);
    setPendingClubTab(null);
    if (!tab) return;
    setActiveTab(tab);
    void loadClub(clubId);
  };

  const selectedClubName =
    clubs.find((c) => c.id === selectedClubId)?.name || data?.clubName || '';

  const mode: 'view' | 'edit' = activeMeta?.clubScoped ? 'view' : 'edit';

  const sponsorSections = useMemo<SponsorSectionKey[]>(
    () => (activeMeta?.clubScoped ? [activeTab === 'pay-for' ? 'fee_payments' : 'members_app'] : []),
    [activeMeta?.clubScoped, activeTab],
  );
  const { items: sponsors } = useSectionSponsors(selectedClubId, sponsorSections);

  return (
    <div className="min-w-0">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="mb-1 text-xl font-bold text-gray-800">
            {st(title || 'Member info')}
          </h2>
          <p className="text-sm text-gray-600">
            {st(
              description ||
                'Grey labels are shared across all your clubs and teams (you edit them). Blue labels load data from the club or team you select and are managed by its admin — they may enable or hide each label for you.',
            )}
          </p>
        </div>
        {onClose ? (
          <button
            type="button"
            onClick={onClose}
            className="rounded border border-gray-300 bg-white p-2 text-gray-600 hover:bg-gray-50"
            aria-label="Close"
          >
            <X className="h-4 w-4" />
          </button>
        ) : null}
      </div>

      {clubs.length === 0 && !sharedOnlyMode ? (
        <p className="mb-4 rounded border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          {st(
            'You are not a member of any club or team yet. Shared profile labels still work; blue labels need a club or team membership.',
          )}
        </p>
      ) : null}

      {!sharedOnlyMode ? (
        <SponsorSlot
          items={sponsors}
          title={st('Sponsored by')}
          compact
          className="mb-3 rounded-lg border border-gray-200 bg-white px-3 py-2"
        />
      ) : null}

      <div className="min-w-0 overflow-visible rounded-lg border border-gray-300 bg-white">
        <nav
          className="border-b border-gray-300 px-2 pt-2"
          aria-label="Member profile sections"
        >
          <ScrollArrowsRow activeKey={activeTab}>
            <div className="inline-flex min-w-full flex-nowrap items-end gap-px">
              {tabs.shared.length > 0 ? (
                <div
                  className="flex flex-col"
                  style={{ flex: `${tabs.shared.length} 1 0%` }}
                >
                  <p
                    title={st('Managed by the member (*Member profile can be shared)')}
                    className="mb-2 h-4 truncate px-1 text-[11px] font-semibold leading-4 text-gray-700 sm:text-xs"
                  >
                    {st('Managed by the member (*Member profile can be shared)')}
                  </p>
                  <div className="flex flex-nowrap gap-px">
                    {tabs.shared.map((tab) => {
                      const active = activeTab === tab.id;
                      return (
                        <button
                          key={tab.id}
                          type="button"
                          title={st(tab.label)}
                          data-member-profile-tab={tab.id}
                          data-scroll-active={active}
                          onClick={() => openTab(tab)}
                          className={`flex flex-1 items-center justify-center whitespace-nowrap rounded-t px-2 py-2.5 text-center text-xs font-medium leading-none ${
                            active
                              ? 'bg-gray-900 text-white'
                              : 'bg-gray-100 text-gray-800 hover:bg-gray-200'
                          }`}
                        >
                          {st(tab.label)}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : null}

              {tabs.club.length > 0 ? (
                <div
                  className="flex flex-col"
                  style={{ flex: `${tabs.club.length} 1 0%` }}
                >
                  <p
                    title={st('Managed by the Club/Team Admin')}
                    className="mb-2 h-4 truncate px-1 text-[11px] font-semibold leading-4 text-red-700 sm:text-xs"
                  >
                    {st('Managed by the Club/Team Admin')}
                  </p>
                  <div className="flex flex-nowrap gap-px">
                    {tabs.club.map((tab) => {
                      const active = activeTab === tab.id;
                      return (
                        <button
                          key={tab.id}
                          type="button"
                          title={st(tab.label)}
                          data-scroll-active={active}
                          onClick={() => openTab(tab)}
                          className={`flex flex-1 items-center justify-center whitespace-nowrap rounded-t px-2 py-2.5 text-center text-xs font-medium leading-none ${
                            active
                              ? 'bg-gray-900 text-white'
                              : 'bg-sky-100 text-sky-900 hover:bg-sky-200'
                          }`}
                        >
                          {st(tab.label)}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : null}
            </div>
          </ScrollArrowsRow>
        </nav>

        <div className="p-4 md:p-5">
          <div
            className={`mb-3 flex flex-wrap items-center justify-between gap-2 px-3 py-2 font-semibold text-white ${
              activeMeta?.id === 'pay-for' ? 'text-lg' : 'text-sm'
            } ${activeMeta?.clubScoped ? 'bg-sky-700' : 'bg-[#2f6fb5]'}`}
          >
            <span>
              {activeMeta?.label ? st(activeMeta.label) : null}
              {activeMeta?.clubScoped ? (
                selectedClubName ? (
                  <>
                    {' · '}
                    <span className={activeMeta?.id === 'pay-for' ? 'text-xl' : 'text-base'}>
                      {selectedClubName}
                    </span>
                  </>
                ) : (
                  ` · ${st('select a club')}`
                )
              ) : (
                ` · ${st('shared profile')}`
              )}
            </span>
            {activeMeta?.clubScoped && clubs.length > 1 ? (
              <button
                type="button"
                className="rounded bg-white/20 px-2 py-0.5 text-xs font-semibold hover:bg-white/30"
                onClick={() => {
                  setPendingClubTab(activeTab);
                  setPickerOpen(true);
                }}
              >
                {st('Change club')}
              </button>
            ) : null}
          </div>

          {activeMeta && TAB_FUNCTION_HELP[activeMeta.id] && !loading && !clubTabBlocked ? (
            <p className="mb-3 rounded border border-sky-100 bg-sky-50 px-3 py-2 text-sm text-sky-950">
              <span className="font-semibold">{st('What you can do here:')} </span>
              {st(TAB_FUNCTION_HELP[activeMeta.id]!)}
            </p>
          ) : null}

          {loading ? (
            <div className="flex items-center gap-2 text-gray-600">
              <Loader2 className="h-5 w-5 animate-spin" />
              {st('Loading profile…')}
            </div>
          ) : error ? (
            <div className="border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
              {error}
            </div>
          ) : clubTabBlocked ? (
            <div className="space-y-2 rounded border border-amber-200 bg-amber-50 px-3 py-3 text-sm text-amber-950">
              {(() => {
                const blocked = clubTabBlockedContent(activeMeta, data!, selectedClubName, st);
                return (
                  <>
                    <p>
                      <span className="font-semibold">{st('What this section is for:')} </span>
                      {blocked.whatItDoes}
                    </p>
                    <p>
                      <span className="font-semibold">{st('Why it is not available:')} </span>
                      {blocked.whyBlocked}
                    </p>
                  </>
                );
              })()}
            </div>
          ) : data ? (
            <ClubMemberProfileEditor
              data={data}
              activeTab={activeTab}
              mode={mode}
              profileSource={profileSource}
              onChange={setData}
              onReload={() =>
                void (profileSource === 'self'
                  ? loadSelf()
                  : loadClub(selectedClubId || clubs[0]?.id || ''))
              }
            />
          ) : clubs.length === 0 ? (
            <p className="text-sm text-gray-600">
              {st('Join a club (Become member) to load Owner profile and club sections.')}
            </p>
          ) : (
            <p className="text-sm text-gray-600">{st('Select a tab to load your profile.')}</p>
          )}
        </div>
      </div>

      {pickerOpen && typeof document !== 'undefined'
        ? createPortal(
              <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/50 p-4">
                <div
                  ref={pickerRef}
                  role="dialog"
                  aria-modal="true"
                  aria-labelledby="club-picker-title"
                  className="relative z-[10000] w-full max-w-md rounded-lg bg-white shadow-xl"
                >
                  <div className="flex items-center justify-between border-b border-gray-200 px-4 py-3">
                    <h3 id="club-picker-title" className="text-base font-bold text-gray-900">
                      {st('Select which club or team')}
                    </h3>
                    <button
                      type="button"
                      aria-label="Close"
                      className="rounded p-1 text-gray-500 hover:bg-gray-100"
                      onClick={() => {
                        setPickerOpen(false);
                        setPendingClubTab(null);
                      }}
                    >
                      <X className="h-5 w-5" />
                    </button>
                  </div>
                  <div className="px-4 py-3">
                    <p className="mb-3 text-sm text-gray-600">
                      {st(
                        'This section is stored in the club database. Choose which club you want to open (same clubs as under My clubs).',
                      )}
                    </p>
                    <ul className="space-y-2">
                      {clubs.map((c) => (
                        <li key={c.id}>
                          <button
                            type="button"
                            onClick={() => confirmClub(c.id)}
                            className={`flex w-full items-center gap-2 rounded border px-3 py-2.5 text-left text-sm font-medium hover:border-sky-500 hover:bg-sky-50 ${
                              c.id === selectedClubId
                                ? 'border-sky-600 bg-sky-50 text-sky-900'
                                : 'border-gray-300 text-gray-800'
                            }`}
                          >
                            <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-green-500" />
                            {c.name}
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              </div>,
            document.body,
          )
        : null}
    </div>
  );
}

export default function MemberSelfProfilePanel(props: Props) {
  return (
    <AutoTranslate>
      <MemberSelfProfilePanelView {...props} />
    </AutoTranslate>
  );
}
