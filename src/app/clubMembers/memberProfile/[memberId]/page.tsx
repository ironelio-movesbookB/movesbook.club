'use client';

import { useSportT } from '@/components/sport/useSportT';
import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { ArrowLeft, Loader2 } from 'lucide-react';
import AthleteLegacyBanner from '@/components/athlete/AthleteLegacyBanner';
import ClubMemberProfileEditor, {
  type ProfileTabId,
} from '@/components/club/memberProfile/ClubMemberProfileEditor';
import DuplicateMemberDataPanel from '@/components/club/memberProfile/DuplicateMemberDataPanel';
import ModernNavbar from '@/components/ModernNavbar';
import type { MemberProfileBundle } from '@/lib/club/memberProfileTypes';
import { isMemberUnderage } from '@/lib/club/memberProfileDefaults';
import { PARENTS_TAB_LABEL } from '@/lib/club/memberProfileTypes';
import { getAuthHeaders, withSelectedClubId } from '@/lib/club/servicePurchasesClient';
import AutoTranslate from '@/components/i18n/AutoTranslate';
import ScrollArrowsRow from '@/components/ui/ScrollArrowsRow';
import { isMemberProfileTabFilled } from '@/lib/club/memberProfileTabFill';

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
  { id: 'subscriptions', label: 'Subscriptions', clubScoped: true },
  { id: 'messages-staff', label: 'Alert posted', clubScoped: true },
  { id: 'notes-coach', label: 'Coach notes', clubScoped: true },
  { id: 'administration', label: 'Administration', clubScoped: true },
  { id: 'presences', label: 'Presences', clubScoped: true },
  { id: 'stats', label: 'Stats', clubScoped: true },
];

function tabVisibleForViewer(tab: TabMeta, data: MemberProfileBundle): boolean {
  if (!tab.clubScoped) return true;
  // A coach reads the athlete's shared profile only; club/team data stays with their admins.
  if (data.workspaceKind === 'coach') return false;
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
      if (data.viewer.isClubAdmin) return true;
      return Boolean(v.parents);
    }
    case 'administration':
      // Club/Team Admin page: archives (admin-only).
      return Boolean(data.viewer.isClubAdmin);
    case 'subscriptions':
      // History + current subscription / Payments (admins; members when Settings is visible).
      return Boolean(data.viewer.isClubAdmin || v.settings);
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

function profileQuery(workspaceId: string, isTeam: boolean, mode: 'view' | 'edit') {
  const q = new URLSearchParams();
  if (isTeam) q.set('teamId', workspaceId);
  else q.set('clubId', workspaceId);
  q.set('mode', mode);
  if (mode === 'view') q.set('bare', '1');
  return q.toString();
}

function ClubMemberProfilePageContent() {
  const params = useParams() ?? {};
  const searchParams = useSearchParams();
  const router = useRouter();
  const memberId = String(
    (params as { memberId?: string | string[] }).memberId || '',
  );
  const clubIdParam = searchParams?.get('clubId') || '';
  const teamIdParam = searchParams?.get('teamId') || '';
  const coachIdParam = searchParams?.get('coachId') || '';
  const isTeamWorkspace = Boolean(teamIdParam) && !clubIdParam;
  const isCoachWorkspace = Boolean(coachIdParam) && !clubIdParam && !teamIdParam;
  const workspaceId = clubIdParam || teamIdParam || coachIdParam;
  const mode =
    isCoachWorkspace ||
    searchParams?.get('mode') === 'view' ||
    searchParams?.get('bare') === '1'
      ? 'view'
      : 'edit';

  const st = useSportT();
  const tabFromUrl = searchParams?.get('tab') || '';
  const initialTabFromUrl: ProfileTabId =
    tabFromUrl === 'notes-coach' ||
    tabFromUrl === 'messages-staff' ||
    tabFromUrl === 'contacts' ||
    tabFromUrl === 'activities' ||
    tabFromUrl === 'owner-profile' ||
    tabFromUrl === 'references' ||
    tabFromUrl === 'parents' ||
    tabFromUrl === 'pay-for' ||
    tabFromUrl === 'other-details' ||
    tabFromUrl === 'settings' ||
    tabFromUrl === 'subscriptions' ||
    tabFromUrl === 'administration' ||
    tabFromUrl === 'presences' ||
    tabFromUrl === 'stats'
      ? tabFromUrl
      : 'owner-profile';
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [data, setData] = useState<MemberProfileBundle | null>(null);
  const [activeTab, setActiveTab] = useState<ProfileTabId>(initialTabFromUrl);

  const load = useCallback(async () => {
    if (!memberId || !workspaceId) {
      setError(
        isTeamWorkspace || teamIdParam
          ? 'Missing member or team. Open this page from Archive of Members.'
          : 'Missing member or club. Open this page from Archive of Members.',
      );
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const path = `/api/clubs/${encodeURIComponent(workspaceId)}/members/${encodeURIComponent(memberId)}/profile`;
      const withQs = isCoachWorkspace
        ? `${path}?coachId=${encodeURIComponent(workspaceId)}`
        : isTeamWorkspace
          ? `${path}${path.includes('?') ? '&' : '?'}teamId=${encodeURIComponent(workspaceId)}`
          : withSelectedClubId(path);
      const requestUrl =
        mode === 'view'
          ? `${withQs}${withQs.includes('?') ? '&' : '?'}mode=view`
          : withQs;
      const res = await fetch(requestUrl, { headers: getAuthHeaders() });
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
  }, [memberId, workspaceId, isCoachWorkspace, isTeamWorkspace, teamIdParam, mode]);

  useEffect(() => {
    void load();
  }, [load]);

  const tabs = useMemo(() => {
    const otherLabel =
      data?.workspaceKind === 'team' || isTeamWorkspace ? 'Other Team data' : 'Other Club data';
    const clubBase = CLUB_TABS.map((tab) =>
      tab.id === 'other-details' ? { ...tab, label: otherLabel } : tab,
    );
    if (!data) {
      return {
        shared: SHARED_TABS,
        club: clubBase,
        all: [...SHARED_TABS, ...clubBase],
      };
    }
    const shared = SHARED_TABS.filter((t) => tabVisibleForViewer(t, data));
    const club = clubBase.filter((t) => tabVisibleForViewer(t, data));
    return { shared, club, all: [...shared, ...club] };
  }, [data, isTeamWorkspace]);

  useEffect(() => {
    if (!tabs.all.some((t) => t.id === activeTab)) {
      setActiveTab(tabs.all[0]?.id || 'owner-profile');
    }
  }, [tabs, activeTab]);

  const activeMeta = tabs.all.find((t) => t.id === activeTab);
  const teamMode = data?.workspaceKind === 'team' || isTeamWorkspace;

  const displayName = data
    ? [data.user.firstName || data.user.name, data.user.surname].filter(Boolean).join(' ') ||
      data.user.username
    : 'Member';

  const canLeaveViewMode = Boolean(
    data &&
      (data.viewer.isClubAdmin ||
        data.viewer.isSelf ||
        data.viewer.canEditOwner ||
        data.viewer.canEditClubScoped ||
        data.viewer.canEditContactsActivitiesReferences ||
        data.viewer.canEditMemberSignature),
  );

  const modeSwitchHref = workspaceId
    ? `/clubMembers/memberProfile/${encodeURIComponent(memberId)}?${profileQuery(
        workspaceId,
        teamMode,
        mode === 'edit' ? 'view' : 'edit',
      )}`
    : '/clubMembers/memberList';

  /** QR / shared link: logo + personal banner + profile only (no club sidebars). */
  const sharedViewChrome = mode === 'view';

  const profileBody = (
    <>
      {loading ? (
        <div className="flex items-center gap-2 text-gray-600">
          <Loader2 className="h-5 w-5 animate-spin" />
          {st('Loading member profile…')}
        </div>
      ) : error ? (
        <div className="border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {error}
          {mode === 'view' ? null : (
            <>
              {' '}
              <Link href="/clubMembers/memberList" className="underline">
                {st('Return to archive')}
              </Link>
            </>
          )}
        </div>
      ) : data ? (
        <>
          {sharedViewChrome ? null : (
            <div className="mb-3 rounded-lg border border-gray-200 bg-white p-4">
              <p className="text-base font-semibold uppercase tracking-wide text-teal-700">
                {st(
                  isCoachWorkspace
                    ? 'Athlete trained profile'
                    : teamMode
                      ? 'Team member profile'
                      : 'Club member profile',
                )}{' '}
                — {data.clubName}
              </p>
              <h1 className="mt-1 text-2xl font-bold text-gray-900">{displayName}</h1>
              <p className="mt-1 text-sm text-gray-600">
                @{data.user.username}
                {data.user.email ? ` · ${data.user.email}` : ''}
              </p>
              {isCoachWorkspace ? (
                <p className="mt-2 text-xs text-gray-500">
                  {st(
                    'Read-only: the athlete manages these shared labels. Club and team data stay with their admins.',
                  )}
                </p>
              ) : (
                <p className="mt-2 text-xs text-gray-500">
                  {st(
                    teamMode
                      ? 'Grey tabs are shared across teams (user DB). Blue tabs load from this team’s data:'
                      : 'Grey tabs are shared across clubs (user DB). Blue tabs load from this club’s data:',
                  )}{' '}
                  {data.clubName}
                </p>
              )}
            </div>
          )}

          {!sharedViewChrome && data.viewer.isClubAdmin ? (
            <div className="mb-4">
              <DuplicateMemberDataPanel
                workspaceId={workspaceId}
                isTeamWorkspace={teamMode}
                currentMemberId={data.memberId}
                members={data.clubMembersForPayFor}
                disabled={mode === 'view'}
                onDuplicated={() => void load()}
              />
            </div>
          ) : null}

          <div className="min-w-0 overflow-visible rounded-lg border border-gray-300 bg-white">
            <nav
              className="border-b border-gray-300 px-2 pt-2"
              aria-label="Member profile sections"
            >
              <ScrollArrowsRow activeKey={activeTab}>
                <div className="inline-flex min-w-full flex-nowrap items-end gap-px">
                  <div
                    className="flex flex-col"
                    style={{ flex: `${Math.max(tabs.shared.length, 1)} 1 0%` }}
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
                        const filled = isMemberProfileTabFilled(tab.id, data);
                        return (
                          <button
                            key={tab.id}
                            type="button"
                            title={st(tab.label)}
                            data-scroll-active={active}
                            onClick={() => setActiveTab(tab.id)}
                            className={`flex flex-1 items-center justify-center whitespace-nowrap rounded-t px-2 py-2.5 text-center text-xs font-medium leading-none ${
                              active
                                ? 'bg-gray-900 text-white'
                                : 'bg-gray-100 text-gray-800 hover:bg-gray-200'
                            }`}
                          >
                            <span className="inline-flex items-center justify-center gap-1.5">
                              <span
                                className={`h-2.5 w-2.5 shrink-0 rounded-full ${
                                  filled ? 'bg-green-500' : 'bg-red-500'
                                }`}
                                aria-hidden
                              />
                              {st(tab.label)}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {tabs.club.length > 0 ? (
                    <div
                      className="flex flex-col"
                      style={{ flex: `${tabs.club.length} 1 0%` }}
                    >
                      <p
                        title={st(teamMode ? 'Managed by the Team Admin' : 'Managed by the Club Admin')}
                        className="mb-2 h-4 truncate px-1 text-[11px] font-semibold leading-4 text-red-700 sm:text-xs"
                      >
                        {st(teamMode ? 'Managed by the Team Admin' : 'Managed by the Club Admin')}
                      </p>
                      <div className="flex flex-nowrap gap-px">
                        {tabs.club.map((tab) => {
                          const active = activeTab === tab.id;
                          const filled = isMemberProfileTabFilled(tab.id, data);
                          return (
                            <button
                              key={tab.id}
                              type="button"
                              title={st(tab.label)}
                              data-scroll-active={active}
                              onClick={() => setActiveTab(tab.id)}
                              className={`flex flex-1 items-center justify-center whitespace-nowrap rounded-t px-2 py-2.5 text-center text-xs font-medium leading-none ${
                                active
                                  ? 'bg-gray-900 text-white'
                                  : 'bg-sky-100 text-sky-900 hover:bg-sky-200'
                              }`}
                            >
                              <span className="inline-flex items-center justify-center gap-1.5">
                                <span
                                  className={`h-2.5 w-2.5 shrink-0 rounded-full ${
                                    filled ? 'bg-green-500' : 'bg-red-500'
                                  }`}
                                  aria-hidden
                                />
                                {st(tab.label)}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ) : null}
                </div>
              </ScrollArrowsRow>
            </nav>

            <div className={activeTab === 'administration' ? 'p-0 md:p-0' : 'p-4 md:p-6'}>
              {activeTab === 'administration' ? null : (
                <div
                  className={`mb-4 px-3 py-2 font-semibold text-white ${
                    activeMeta?.id === 'pay-for' ? 'text-lg' : 'text-sm'
                  } ${activeMeta?.clubScoped ? 'bg-sky-700' : 'bg-[#2f6fb5]'}`}
                >
                  {activeMeta?.label ? st(activeMeta.label) : null}
                  {activeMeta?.clubScoped ? (
                    <>
                      {' · '}
                      <span className={activeMeta?.id === 'pay-for' ? 'text-xl' : 'text-base'}>
                        {data.clubName}
                      </span>
                    </>
                  ) : (
                    ` · ${st('shared profile')}`
                  )}
                </div>
              )}

              <ClubMemberProfileEditor
                data={data}
                activeTab={activeTab}
                mode={mode}
                onChange={setData}
                onReload={() => void load()}
              />
            </div>
          </div>
        </>
      ) : null}
    </>
  );

  if (sharedViewChrome) {
    return (
      <div className="min-h-screen bg-gray-50">
        <ModernNavbar hideContentNav />
        {data ? (
          <div className="w-full px-2 pt-2 md:px-4">
            <AthleteLegacyBanner
              profile={{
                image: data.owner.photoUrl || data.user.image,
                name: data.user.name,
                firstName: data.user.firstName,
                surname: data.user.surname,
                profileBanner: data.user.profileBanner,
                profileBannerAlignment: data.user.profileBannerAlignment,
                profileBannerSequence: data.user.profileBannerSequence,
                profileBannerVideo: data.user.profileBannerVideo,
              }}
              t={st}
            />
          </div>
        ) : null}
        <div className="w-full p-4 md:p-6">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0">
              {data ? (
                <>
                  <h1 className="truncate text-xl font-bold text-gray-900">{displayName}</h1>
                  <p className="truncate text-sm text-gray-600">
                    @{data.user.username}
                    {data.clubName ? ` · ${data.clubName}` : ''}
                  </p>
                </>
              ) : (
                <span className="text-sm text-gray-500">{st('Member profile')}</span>
              )}
            </div>
            <span className="rounded bg-gray-800 px-2.5 py-1 text-xs font-semibold uppercase tracking-wide text-white">
              {st('View mode')}
            </span>
          </div>
          {profileBody}
        </div>
      </div>
    );
  }

  return (
    <div className="w-full p-4 md:p-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        {data?.viewer.isClubAdmin ? (
          <button
            type="button"
            onClick={() => router.push('/clubMembers/memberList')}
            className="inline-flex items-center gap-2 text-sm font-medium text-teal-800 hover:underline"
          >
            <ArrowLeft className="h-4 w-4" />
            {st('Back to Archive of Members')}
          </button>
        ) : (
          <span />
        )}
        <div className="flex flex-wrap items-center gap-2">
          {isCoachWorkspace || !canLeaveViewMode ? null : mode === 'edit' ? (
            <Link
              href={modeSwitchHref}
              className="rounded bg-gray-200 px-2.5 py-1 text-xs font-semibold text-gray-800"
            >
              {st('Switch to view')}
            </Link>
          ) : (
            <Link
              href={modeSwitchHref}
              className="rounded bg-gray-800 px-2.5 py-1 text-xs font-semibold text-white"
            >
              {st('Switch to edit')}
            </Link>
          )}
          <span className="rounded bg-gray-800 px-2.5 py-1 text-xs font-semibold uppercase tracking-wide text-white">
            {st(mode === 'view' ? 'View mode' : 'Edit mode')}
          </span>
        </div>
      </div>
      {profileBody}
    </div>
  );
}

export default function ClubMemberProfilePage() {
  return (
    <AutoTranslate>
      <ClubMemberProfilePageContent />
    </AutoTranslate>
  );
}
