'use client';

import { useCallback, useEffect, useMemo, useState, Suspense } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { ExternalLink, Loader2 } from 'lucide-react';
import AdvertisementCarousel from '@/components/AdvertisementCarousel';
import ModernNavbar from '@/components/ModernNavbar';
import DarkSidebar from '@/components/DarkSidebar';
import MoodMusicScreensaver from '@/components/music/MoodMusicScreensaver';
import RightSidebar from '@/components/dashboard/RightSidebar';
import SimpleFooter from '@/components/SimpleFooter';
import DisplayOptionsToolbar from '@/app/my-page/components/DisplayOptionsToolbar';
import { useDisplayLayoutOptions } from '@/hooks/useDisplayLayoutOptions';
import { useAuth } from '@/hooks/useAuth';
import { WHITEBOARD_PATH } from '@/components/club/tactics-whiteboard/stories';
import { useLanguage } from '@/contexts/LanguageContext';
import {
  canAccessClubMembersArchive,
  canAccessClubWorkspace,
  canAccessManagedArchiveShell,
  isClubAccountUserType,
  isGroupAccountUserType,
  isManagedEntityAdminUserType,
  isTeamAccountUserType,
  showSuggestMovesbookForTab,
} from '@/utils/dashboardRouting';
import { getManagedEntityProfilePath } from '@/lib/dashboard/managedEntityDashboardLabels';
import {
  getClubMyPageDisplayName,
  getFormCreatedClubsSortedByCreatedAt,
  sortClubsByCreatedAtAsc,
  userHasClubProfile,
} from '@/lib/club/clubSidebarLabel';
import {
  readClubWorkspaceTab,
  readSelectedClubHint,
  writeClubWorkspaceTab,
  writeClubFormProfileHint,
  isClubWorkspacePath,
  type ClubWorkspaceTab,
} from '@/lib/club/clubWorkspaceTab';
import ClubDashboardMyPageBanner from '@/app/club/dashboard/components/ClubDashboardMyPageBanner';
import AdminPasswordConfirmModal from '@/components/club/AdminPasswordConfirmModal';
import CreateClubModal, { type CreateClubFormPayload } from '@/components/club/CreateClubModal';
import ChangeBannerModal, { type BannerAlignment } from '@/components/athlete/ChangeBannerModal';
import type { AthleteLegacyBannerProfile } from '@/components/athlete/AthleteLegacyBanner';
import { DEFAULT_HERO_BANNER_URL, getHeroBannerDisplayUrl } from '@/lib/profileBannerSequence';
import { useEntityVisual } from '@/lib/entity/useEntityVisual';
import {
  ClubWorkspaceContext,
  type ClubMyPageNewsPanel,
} from '@/contexts/ClubWorkspaceContext';
import {
  readSelectedClubMember,
  writeSelectedClubMember,
  type SelectedClubMember,
} from '@/lib/club/selectedClubMember';
import { clubProfilePayloadForApi } from '@/lib/club/clubProfilePayload';
import { SUBSCRIPTION_SETTINGS_UPDATED_EVENT } from '@/lib/admin/subscriptionSettingsMock';
import { useSharingSummary } from '@/hooks/useSharingSummary';
import type { SharingNotificationsScope } from '@/components/sharing/SharingNotifications';
import {
  applyEntityBannerOnSave,
  applyEntityLogoOnSave,
} from '@/lib/entity/applyEntityLogoOnSave';
import {
  useEntityDirectAccessGuard,
  useEntityDirectAccessLockedForKind,
} from '@/hooks/useEntityDirectAccessGuard';
import { clearEntityCompanyLoginSession, isEntityWorkspaceSession } from '@/lib/entity/entityDirectAccessSession';
import {
  fetchPcuAlert,
  markPcuLoginAlertShown,
  wasPcuLoginAlertShown,
} from '@/lib/user/pcuAlertClient';
import { usePcuAlert } from '@/contexts/PcuAlertContext';
import { useEntityWorkspaceDashboardNav } from '@/hooks/useEntityWorkspaceDashboardNav';
import TopBar from '@/app/club/dashboard/components/topbar/TopBar';
import MyStaffFeedbacksPanel from '@/components/messages/MyStaffFeedbacksPanel';
import OrgFeedbacksPanel from '@/components/messages/OrgFeedbacksPanel';
import ClubStaffMessagesPanel from '@/components/messages/ClubStaffMessagesPanel';
import ChatPanel from '@/components/chat/ChatPanel';
import ChatPeerInfoSidebar from '@/components/chat/ChatPeerInfoSidebar';
import ChatAudienceSelectModal from '@/components/chat/ChatAudienceSelectModal';
import ChannelInviteNotice from '@/components/chat/ChannelInviteNotice';
import { answerChannelInvites } from '@/lib/chat/channelInvitesClient';
import type { ChatAudience } from '@/lib/chat/chatAudience';
import PersonalSettingsPanel from '@/components/settings/PersonalSettingsPanel';
import {
  MemberInfoMyPageCenter,
  useMemberInfoMyPagePanel,
  useMembershipClubOptions,
} from '@/components/member/MemberInfoMyPagePanels';

function ClubWorkspaceShellInner({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const gridShareMode = searchParams?.get('share') === 'grid';
  const { user, loading } = useAuth();
  const { t } = useLanguage();
  const { showAlert } = usePcuAlert();
  const clubDirectAccessLocked = useEntityDirectAccessLockedForKind('club');
  useEntityDirectAccessGuard(!loading && !!user);
  const {
    panel: memberInfoPanel,
    openPanel: openMemberInfoPanel,
    closePanel: closeMemberInfoPanel,
  } = useMemberInfoMyPagePanel({ searchParams });
  const { clubs: membershipClubs, loaded: membershipsLoaded } = useMembershipClubOptions(
    Boolean(user),
  );

  const {
    showAdBanner,
    showPersonalBanner,
    showLeftSidebar,
    showRightSidebar,
    setShowAdBanner,
    setShowPersonalBanner,
    setShowLeftSidebar,
    setShowRightSidebar,
  } = useDisplayLayoutOptions();

  const [clubs, setClubs] = useState<any[]>([]);
  const [clubsLoaded, setClubsLoaded] = useState(false);
  const [selectedClubId, setSelectedClubId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<ClubWorkspaceTab>('my-page');
  const [bannerProfile, setBannerProfile] = useState<AthleteLegacyBannerProfile | null>(null);
  const [showChangeBannerModal, setShowChangeBannerModal] = useState(false);
  const [showAdminPasswordConfirm, setShowAdminPasswordConfirm] = useState(false);
  const [showCreateClubModal, setShowCreateClubModal] = useState(false);
  const [createClubModalKey, setCreateClubModalKey] = useState(0);
  const [createClubSaving, setCreateClubSaving] = useState(false);
  const [myClubTabVisible, setMyClubTabVisible] = useState(false);
  const [settingsRevision, setSettingsRevision] = useState(0);
  const [showStaffFeedbacks, setShowStaffFeedbacks] = useState(false);
  const [showPersonalSettings, setShowPersonalSettings] = useState(false);
  const [orgFeedbackScope, setOrgFeedbackScope] = useState<'mine' | 'manage' | null>(null);
  const [showClubStaffMessages, setShowClubStaffMessages] = useState(false);
  const [userTelegramAccount, setUserTelegramAccount] = useState<string | null>(null);
  const [telegramAccount, setTelegramAccount] = useState('');
  const [isLoadingTelegram, setIsLoadingTelegram] = useState(false);
  const [showJoinModal, setShowJoinModal] = useState(false);
  const [showChatAudienceModal, setShowChatAudienceModal] = useState(false);
  const [chatAudience, setChatAudience] = useState<ChatAudience | null>(null);
  const [showChatPanel, setShowChatPanel] = useState(false);
  /** Chat header click → show peer profile in the dashboard right sidebar. */
  const [chatPeerInfoUserId, setChatPeerInfoUserId] = useState<string | null>(null);

  useEffect(() => {
    if (!showChatPanel) setChatPeerInfoUserId(null);
  }, [showChatPanel]);

  useEffect(() => {
    if (chatPeerInfoUserId) setShowRightSidebar(true);
  }, [chatPeerInfoUserId, setShowRightSidebar]);
  const [myPageNewsPanel, setMyPageNewsPanel] = useState<ClubMyPageNewsPanel>(null);
  const [selectedMember, setSelectedMemberState] = useState<SelectedClubMember | null>(null);

  const setSelectedMember = useCallback(
    (member: SelectedClubMember | null) => {
      setSelectedMemberState(member);
      writeSelectedClubMember(selectedClubId, member);
    },
    [selectedClubId],
  );

  useEffect(() => {
    setSelectedMemberState(readSelectedClubMember(selectedClubId));
  }, [selectedClubId]);

  const showMyClubTab = useCallback(() => {
    setMyClubTabVisible(true);
  }, []);

  const hideMyClubTab = useCallback(() => {
    setMyClubTabVisible(false);
  }, []);

  useEntityWorkspaceDashboardNav({
    kind: 'club',
    searchParams,
    router,
    entityDirectAccessLocked: clubDirectAccessLocked,
    activeTab,
    setActiveTab,
    setSelectedEntityId: setSelectedClubId,
    setMyEntityTabVisible: setMyClubTabVisible,
  });

  const isTeamWorkspaceUser = Boolean(user && isTeamAccountUserType(user.userType));
  /** Coach / Group admins: their own coaching group / group is the workspace entity (never stored as selectedClub). */
  const ownEntityWorkspace = useMemo(() => {
    if (pathname === '/club/dashboard') return null;
    if (user?.userType === 'COACH') {
      return {
        listPath: '/api/coaching-groups/my-coaching-groups',
        listKey: 'coachingGroups',
        storageKey: 'selectedCoachingGroup',
        profileKind: 'coach' as const,
        dashboardPath: '/coach/dashboard',
      };
    }
    if (user && isGroupAccountUserType(user.userType)) {
      return {
        listPath: '/api/groups/my-groups',
        listKey: 'groups',
        storageKey: 'selectedGroup',
        profileKind: 'group' as const,
        dashboardPath: '/group/dashboard',
      };
    }
    return null;
  }, [user, pathname]);

  const formClubs = useMemo(() => {
    // Teams are not "form-created clubs"; show all owned teams in the shell sidebar.
    if (isTeamWorkspaceUser) return sortClubsByCreatedAtAsc(clubs);
    return getFormCreatedClubsSortedByCreatedAt(clubs);
  }, [clubs, isTeamWorkspaceUser]);

  /** Max companies creatable — read from the admin's PCU version settings. */
  const { summary: sharingSummary, reload: reloadSharingSummary } = useSharingSummary(Boolean(user));
  useEffect(() => {
    void reloadSharingSummary();
  }, [formClubs.length, settingsRevision, reloadSharingSummary]);
  const creatableCompaniesQuota = sharingSummary?.companyQuota ?? null;

  const hasFormClub = formClubs.length > 0;
  const urlClubId = (searchParams?.get('clubId') || '').trim();
  const ownsClubId = (clubId: string) => clubs.some((club) => club.id === clubId);
  const membershipClubById = (clubId: string) =>
    membershipClubs.find(
      (club) => club.id === clubId && (!club.kind || club.kind === 'club'),
    ) ?? null;
  /**
   * Club owner opening a club they only belong to must see the member MY CLUB menu,
   * including on the member profile and the member pages opened from that menu.
   */
  const memberFacingClubRoute = Boolean(
    pathname?.includes('/clubMembers/memberProfile/') ||
      pathname?.startsWith('/clubs/my_admin') ||
      pathname?.startsWith('/club/credits') ||
      pathname?.startsWith('/clubs/messages'),
  );
  const memberViewCandidateId =
    urlClubId ||
    (memberFacingClubRoute && selectedClubId && !ownsClubId(selectedClubId)
      ? selectedClubId
      : '');
  const memberViewClub =
    user &&
    isClubAccountUserType(user.userType) &&
    clubsLoaded &&
    membershipsLoaded &&
    memberViewCandidateId &&
    !ownsClubId(memberViewCandidateId)
      ? membershipClubById(memberViewCandidateId)
      : null;
  const waitingForMemberView =
    Boolean(user && isClubAccountUserType(user.userType) && memberFacingClubRoute) &&
    Boolean(urlClubId || selectedClubId) &&
    (!clubsLoaded || !membershipsLoaded);
  const activeClub = memberViewClub
    ? memberViewClub
    : selectedClubId
      ? formClubs.find((c) => c.id === selectedClubId) ?? null
      : null;
  const bannerClub = activeClub ?? formClubs[0] ?? null;
  const shellActiveTab: ClubWorkspaceTab = memberViewClub
    ? 'my-entity'
    : activeClub
      ? activeTab
      : 'my-page';
  const workspaceClubId = memberViewClub?.id ?? selectedClubId;
  const sharingScope: SharingNotificationsScope =
    shellActiveTab === 'my-entity' && activeClub
      ? {
          type: 'party',
          kind: isTeamWorkspaceUser
            ? 'team'
            : ownEntityWorkspace?.profileKind === 'coach'
              ? 'coach'
              : ownEntityWorkspace?.profileKind === 'group'
                ? 'group'
                : 'club',
          id: activeClub.id,
        }
      : { type: 'mypage' };

  const loadClubs = useCallback(async () => {
    try {
      const token = localStorage.getItem('token');
      if (!token) return;

      if (user && isTeamAccountUserType(user.userType) && pathname !== '/club/dashboard') {
        const response = await fetch('/api/teams/my-teams', {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (response.ok) {
          const data = await response.json();
          const list = (data.teams || []) as { id: string }[];
          setClubs(list);
          writeClubFormProfileHint(list.length > 0);
          const savedId = localStorage.getItem('selectedClub');
          setSelectedClubId((prev) => {
            if (prev && list.some((t) => t.id === prev)) return prev;
            if (savedId && list.some((t) => t.id === savedId)) return savedId;
            if (list[0]?.id) {
              localStorage.setItem('selectedClub', list[0].id);
              return list[0].id;
            }
            return prev;
          });
        }
        return;
      }

      if (ownEntityWorkspace) {
        const response = await fetch(ownEntityWorkspace.listPath, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (response.ok) {
          const data = await response.json();
          const list = (data[ownEntityWorkspace.listKey] || []) as {
            id: string;
            description?: string | null;
            createdAt?: string | null;
          }[];
          setClubs(list);
          const formIds = getFormCreatedClubsSortedByCreatedAt(list).map((e) => e.id);
          const savedId = localStorage.getItem(ownEntityWorkspace.storageKey);
          setSelectedClubId((prev) => {
            if (prev && formIds.includes(prev)) return prev;
            if (savedId && formIds.includes(savedId)) return savedId;
            const first = formIds[0] ?? null;
            if (first) localStorage.setItem(ownEntityWorkspace.storageKey, first);
            return first;
          });
        }
        return;
      }

      const response = await fetch('/api/clubs/my-clubs', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (response.ok) {
        const data = await response.json();
        const list = data.clubs || [];
        setClubs(list);
        writeClubFormProfileHint(userHasClubProfile(list));
      }
    } catch (error) {
      console.error('Error loading clubs:', error);
    } finally {
      setClubsLoaded(true);
    }
  }, [user, ownEntityWorkspace, pathname]);

  const loadBannerProfile = useCallback(async () => {
    try {
      const token = localStorage.getItem('token');
      if (!token) return;
      const res = await fetch('/api/user/profile', {
        cache: 'no-store',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) return;
      const data = await res.json();
      setBannerProfile({
        image: data.image,
        profileBanner: data.profileBanner,
        profileBannerAlignment: data.profileBannerAlignment,
        profileBannerSequence: data.profileBannerSequence,
        profileBannerVideo: data.profileBannerVideo,
        name: data.name,
        firstName: data.firstName,
        surname: data.surname,
      });
    } catch {
      /* optional */
    }
  }, []);

  const loadTelegramAccount = useCallback(async () => {
    try {
      const token = localStorage.getItem('token');
      if (!token) return;
      const response = await fetch('/api/user/telegram-account', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (response.ok) {
        const data = await response.json();
        setUserTelegramAccount(data.telegramAccount ?? null);
      }
    } catch (error) {
      console.error('Error loading Telegram account:', error);
    }
  }, []);

  const handleChatPanelClick = useCallback(() => {
    setShowPersonalSettings(false);
    setShowStaffFeedbacks(false);
    setOrgFeedbackScope(null);
    writeClubWorkspaceTab('my-page');
    setActiveTab('my-page');
    if (userTelegramAccount) {
      setShowChatAudienceModal(true);
    } else {
      setShowJoinModal(true);
    }
  }, [userTelegramAccount]);

  const handleChatAudienceSelect = useCallback((audience: ChatAudience) => {
    setChatAudience(audience);
    setShowChatAudienceModal(false);
    setShowPersonalSettings(false);
    setShowStaffFeedbacks(false);
    setOrgFeedbackScope(null);
    setShowChatPanel(true);
  }, []);

  const openPersonalSettings = useCallback(() => {
    setShowStaffFeedbacks(false);
    setOrgFeedbackScope(null);
    setShowChatPanel(false);
    setChatAudience(null);
    setMyPageNewsPanel(null);
    closeMemberInfoPanel();
    setShowPersonalSettings(true);
  }, [closeMemberInfoPanel]);

  const handleJoinChat = useCallback(async () => {
    if (!telegramAccount.trim()) {
      alert('Please enter your Telegram account');
      return;
    }

    const formattedAccount = telegramAccount.startsWith('@')
      ? telegramAccount
      : `@${telegramAccount}`;

    setIsLoadingTelegram(true);
    try {
      const token = localStorage.getItem('token');
      const response = await fetch('/api/user/telegram-account', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ telegramAccount: formattedAccount }),
      });

      if (response.ok) {
        const data = await response.json();
        if (data.success) {
          setUserTelegramAccount(data.telegramAccount || formattedAccount);
          void answerChannelInvites();
          setShowJoinModal(false);
          setTelegramAccount('');
          setShowChatAudienceModal(true);
        } else {
          alert(data.error || 'Failed to save Telegram account');
        }
      } else {
        const errorData = await response.json();
        alert(errorData.error || 'Failed to save Telegram account');
      }
    } catch (error) {
      console.error('Error saving Telegram account:', error);
      alert('Error saving Telegram account. Please try again.');
    } finally {
      setIsLoadingTelegram(false);
    }
  }, [telegramAccount]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const savedClubId = localStorage.getItem('selectedClub');
    if (savedClubId) setSelectedClubId(savedClubId);
    const savedTab = readClubWorkspaceTab();
    if (savedTab) setActiveTab(savedTab);
  }, []);

  useEffect(() => {
    const refresh = () => setSettingsRevision((value) => value + 1);
    window.addEventListener(SUBSCRIPTION_SETTINGS_UPDATED_EVENT, refresh);
    window.addEventListener('focus', refresh);
    return () => {
      window.removeEventListener(SUBSCRIPTION_SETTINGS_UPDATED_EVENT, refresh);
      window.removeEventListener('focus', refresh);
    };
  }, []);

  useEffect(() => {
    if (pathname?.startsWith('/my-club')) {
      const clubFromUrl = new URLSearchParams(
        typeof window !== 'undefined' ? window.location.search : ''
      ).get('clubId');
      const clubId = clubFromUrl ?? selectedClubId ?? localStorage.getItem('selectedClub');
      if (clubId) {
        if (!selectedClubId) setSelectedClubId(clubId);
        localStorage.setItem('selectedClub', clubId);
        setActiveTab('my-entity');
        writeClubWorkspaceTab('my-entity');
      }
      return;
    }

    /** Website settings / display opened from My Club must keep My Club tab active. */
    if (pathname?.startsWith('/WebsiteSettings')) {
      setActiveTab('my-entity');
      writeClubWorkspaceTab('my-entity');
      return;
    }

    const savedTab = readClubWorkspaceTab();
    const hasClubContext = Boolean(selectedClubId) || readSelectedClubHint();

    if (isClubWorkspacePath(pathname) && hasClubContext && savedTab === 'my-entity') {
      setActiveTab('my-entity');
      return;
    }

    if (savedTab) setActiveTab(savedTab);
  }, [pathname, selectedClubId]);

  const onClubDashboard = pathname === '/club/dashboard';
  /** A team, coach, or group admin who created a club opens it here. */
  const canUseClubShell = Boolean(
    user &&
      (canAccessClubWorkspace(user.userType) ||
        (onClubDashboard && isManagedEntityAdminUserType(user.userType))),
  );
  const onMembersArchivePath = Boolean(pathname?.startsWith('/clubMembers'));
  /**
   * QR / “Open in new tab”: member profile with logo + user banner only (no club sidebars).
   * Accept mode=view and/or bare=1 so the chrome stays off even if mode is rewritten.
   */
  const isSharedProfileView =
    Boolean(pathname?.includes('/clubMembers/memberProfile/')) &&
    (searchParams?.get('mode') === 'view' || searchParams?.get('bare') === '1');
  /** Documents Get-link / shared page — open without club login (private window). */
  const isPublicDocumentsView =
    Boolean(pathname?.startsWith('/club/documents/view/')) ||
    Boolean(pathname?.startsWith('/club/documents/shared'));
  /** Staff QR contact card — always bare (no sidebars), view-only. */
  const isStaffContactView = Boolean(pathname?.match(/^\/club\/staff\/[^/]+\/contact\/?$/));
  /** Club promocode invite join — guests create/apply without club chrome. */
  const isClubJoinPublic = Boolean(pathname?.startsWith('/club/join'));
  const isPublicReadOnlyView =
    isSharedProfileView || isPublicDocumentsView || isStaffContactView || isClubJoinPublic;
  const onManagedArchiveShell = Boolean(
    user && canAccessManagedArchiveShell(user.userType, pathname),
  );
  /** Staff↔member inbox — any logged-in user (incl. ATHLETE/ADMIN) may open this route. */
  const onClubStaffMessagesPath = Boolean(pathname?.startsWith('/clubs/messages'));
  /** Club Credits dashboard — athletes / members (and club accounts) may open this route. */
  const onClubCreditsPath = Boolean(pathname?.startsWith('/club/credits'));
  /** My administrative data — the member's own records; the API checks the membership. */
  const onMemberAdminPath = Boolean(pathname?.startsWith('/clubs/my_admin'));
  const canUseMembersArchive = Boolean(
    user &&
      (canUseClubShell ||
        onManagedArchiveShell ||
        onClubStaffMessagesPath ||
        onClubCreditsPath ||
        onMemberAdminPath ||
        (onMembersArchivePath && canAccessClubMembersArchive(user.userType))),
  );
  /**
   * Narrow archive-only shell for non-club users who are not Team/Coach/Group admins.
   * Team/Coach/Group use my-entity (TEAM'S MANAGEMENT) on archive routes.
   */
  const archiveOnlyMembersAccess = Boolean(
    user &&
      onMembersArchivePath &&
      canAccessClubMembersArchive(user.userType) &&
      !canAccessClubWorkspace(user.userType) &&
      !isManagedEntityAdminUserType(user.userType),
  );

  useEffect(() => {
    if (archiveOnlyMembersAccess || memberViewClub) return;
    if (clubsLoaded && !hasFormClub && activeTab === 'my-entity') {
      setActiveTab('my-page');
      writeClubWorkspaceTab('my-page');
    }
  }, [archiveOnlyMembersAccess, clubsLoaded, hasFormClub, activeTab, memberViewClub]);

  useEffect(() => {
    if (archiveOnlyMembersAccess || memberViewClub) return;
    if (clubsLoaded && !selectedClubId && activeTab === 'my-entity') {
      setActiveTab('my-page');
      writeClubWorkspaceTab('my-page');
    }
  }, [archiveOnlyMembersAccess, clubsLoaded, selectedClubId, activeTab, memberViewClub]);

  useEffect(() => {
    if (!memberViewClub) return;
    setActiveTab('my-entity');
    writeClubWorkspaceTab('my-entity');
    setMyClubTabVisible(true);
  }, [memberViewClub]);

  useEffect(() => {
    if (isPublicReadOnlyView) return;
    if (!loading && !user) {
      router.push('/');
    }
  }, [user, loading, router, isPublicReadOnlyView]);

  useEffect(() => {
    if (isPublicReadOnlyView) return;
    if (!user || loading) return;
    if (canUseMembersArchive) return;
    router.push('/my-page');
  }, [user, loading, router, canUseMembersArchive, isPublicReadOnlyView]);

  /**
   * Team / Coach / Group on shared archive routes must stay on My Team (my-entity)
   * so TEAM'S MANAGEMENT → Archives remains clickable.
   */
  useEffect(() => {
    if (!user || loading) return;
    if (!isManagedEntityAdminUserType(user.userType)) return;
    if (canAccessClubWorkspace(user.userType)) return;
    if (!onManagedArchiveShell && !onMembersArchivePath) return;

    setMyClubTabVisible(true);
    setActiveTab('my-entity');
    writeClubWorkspaceTab('my-entity');
  }, [user, loading, onManagedArchiveShell, onMembersArchivePath]);

  useEffect(() => {
    if (!archiveOnlyMembersAccess) return;
    setActiveTab('my-entity');
    writeClubWorkspaceTab('my-entity');
    setMyClubTabVisible(true);
  }, [archiveOnlyMembersAccess]);

  useEffect(() => {
    if (!user) return;
    if (canUseClubShell || canUseMembersArchive) {
      void loadClubs();
      void loadBannerProfile();
      void loadTelegramAccount();
    }
  }, [user, canUseClubShell, canUseMembersArchive, loadClubs, loadBannerProfile, loadTelegramAccount]);

  const handleTabChange = useCallback((tab: ClubWorkspaceTab) => {
    setShowPersonalSettings(false);
    if (tab === 'my-page') {
      clearEntityCompanyLoginSession();
      hideMyClubTab();
      setMyPageNewsPanel(null);
    } else {
      setShowChatPanel(false);
      setChatAudience(null);
      setShowStaffFeedbacks(false);
      setOrgFeedbackScope(null);
      setMyPageNewsPanel(null);
    }
    writeClubWorkspaceTab(tab);
    setActiveTab(tab);
  }, [hideMyClubTab]);

  const handleClubSelect = useCallback(
    async (clubId: string) => {
      const openWorkspace = () => {
        if (ownEntityWorkspace) {
          localStorage.setItem(ownEntityWorkspace.storageKey, clubId);
        } else {
          localStorage.setItem('selectedClub', clubId);
        }
        if (isTeamWorkspaceUser) {
          localStorage.setItem('selectedTeam', clubId);
        }
        setSelectedClubId(clubId);
        writeClubWorkspaceTab('my-entity');
        setActiveTab('my-entity');
        setMyPageNewsPanel(null);
        showMyClubTab();
      };

      // Explicit My Companies click: always load that company's Alert msg (login trigger).
      if (!isTeamWorkspaceUser && !ownEntityWorkspace) {
        try {
          const alert = await fetchPcuAlert('login', user?.language || 'en', clubId);
          if (alert) {
            markPcuLoginAlertShown(clubId);
            showAlert(alert, openWorkspace);
            return;
          }
        } catch {
          /* open workspace even if alert fetch fails */
        }
      }

      openWorkspace();
    },
    [showAlert, showMyClubTab, user?.language, isTeamWorkspaceUser, ownEntityWorkspace],
  );

  /**
   * Club personal login defers Alert msg until My Club is open. Restoring selectedClub
   * from localStorage skips handleClubSelect — still show the entity alert once.
   */
  useEffect(() => {
    if (!user || !selectedClubId) return;
    if (!isClubAccountUserType(user.userType)) return;
    if (isTeamWorkspaceUser || ownEntityWorkspace) return;
    if (shellActiveTab !== 'my-entity') return;
    if (wasPcuLoginAlertShown(selectedClubId)) return;
    // Company/direct-access login already queued/showed the alert at sign-in — do not
    // mark "shown" here or a later My Companies click would be blocked incorrectly.
    if (isEntityWorkspaceSession('club')) return;

    let cancelled = false;
    void (async () => {
      const alert = await fetchPcuAlert('login', user.language || 'en', selectedClubId);
      if (cancelled || !alert) return;
      markPcuLoginAlertShown(selectedClubId);
      showAlert(alert);
    })();

    return () => {
      cancelled = true;
    };
  }, [
    user,
    selectedClubId,
    shellActiveTab,
    isTeamWorkspaceUser,
    ownEntityWorkspace,
    showAlert,
  ]);

  const openMemberClubSection = useCallback(() => {
    if (!memberViewClub) return;
    const name = encodeURIComponent(memberViewClub.name || '');
    router.push(
      `/athlete/dashboard?asMember=1&kind=club&id=${encodeURIComponent(memberViewClub.id)}&name=${name}`,
    );
  }, [memberViewClub, router]);

  const handleMyPageTabClick = useCallback(() => {
    clearEntityCompanyLoginSession();
    hideMyClubTab();
    writeClubWorkspaceTab('my-page');
    setActiveTab('my-page');
    setShowChatPanel(false);
    setChatAudience(null);
    setMyPageNewsPanel(null);
    if (isTeamWorkspaceUser) {
      router.push('/team/dashboard');
      return;
    }
    if (ownEntityWorkspace) {
      router.push(ownEntityWorkspace.dashboardPath);
      return;
    }
    if (pathname !== '/club/dashboard') {
      router.push('/club/dashboard');
    }
  }, [hideMyClubTab, pathname, router, isTeamWorkspaceUser, ownEntityWorkspace]);

  /** Trained Group / Group tab: stay on archive routes, otherwise open the entity overview. */
  const handleOwnEntityTabClick = useCallback(() => {
    if (!ownEntityWorkspace) return;
    const entityId = selectedClubId;
    if (!entityId) return;
    writeClubWorkspaceTab('my-entity');
    setActiveTab('my-entity');
    setMyPageNewsPanel(null);
    showMyClubTab();
    if (
      pathname?.startsWith('/clubMembers') ||
      pathname?.startsWith('/clubs/') ||
      pathname?.startsWith('/club/staff')
    ) {
      return;
    }
    router.push(getManagedEntityProfilePath(ownEntityWorkspace.profileKind, entityId));
  }, [ownEntityWorkspace, selectedClubId, pathname, router, showMyClubTab]);

  const handleMyClubTabClick = useCallback(() => {
    const entityId = selectedClubId ?? formClubs[0]?.id ?? null;
    if (!entityId) return;

    if (!selectedClubId) {
      localStorage.setItem('selectedClub', entityId);
      setSelectedClubId(entityId);
    }

    writeClubWorkspaceTab('my-entity');
    setActiveTab('my-entity');
    setMyPageNewsPanel(null);
    showMyClubTab();

    if (isTeamWorkspaceUser && !onClubDashboard) {
      localStorage.setItem('selectedTeam', entityId);
      // Stay on current archive route when already in Archives; otherwise open My Team.
      if (
        pathname?.startsWith('/clubMembers') ||
        pathname?.startsWith('/clubs/') ||
        pathname?.startsWith('/club/staff')
      ) {
        return;
      }
      router.push(`/my-team?teamId=${encodeURIComponent(entityId)}`);
      return;
    }

    // Club Dashboard (the overview page) opens from Monitorings → Dashboard.
    if (
      pathname?.startsWith('/clubMembers') ||
      pathname?.startsWith('/clubs/') ||
      pathname?.startsWith('/club/staff') ||
      pathname === '/club/dashboard'
    ) {
      return;
    }
    router.push('/club/dashboard');
  }, [
    selectedClubId,
    formClubs,
    router,
    isTeamWorkspaceUser,
    onClubDashboard,
    pathname,
    showMyClubTab,
  ]);

  const handleMyTeamClick = useCallback(() => {
    handleMyClubTabClick();
  }, [handleMyClubTabClick]);

  const openCreateClubFlow = () => {
    if (creatableCompaniesQuota && !creatableCompaniesQuota.canCreate) {
      showAlert({
        title: 'Company limit reached',
        bodyHtml: `<p>You cannot create more companies for this subscription version.</p><p><strong>Limit:</strong> ${creatableCompaniesQuota.limit} · <strong>Already created:</strong> ${creatableCompaniesQuota.created}</p>`,
      });
      return;
    }
    setShowAdminPasswordConfirm(true);
  };

  const handleAdminPasswordVerified = () => {
    setShowAdminPasswordConfirm(false);
    setCreateClubModalKey((k) => k + 1);
    setShowCreateClubModal(true);
  };

  const handleCreateClubSave = async (payload: CreateClubFormPayload) => {
    const token = localStorage.getItem('token');
    if (!token) throw new Error('Not signed in');

    setCreateClubSaving(true);
    try {
      const response = await fetch('/api/clubs', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ create: true, ...clubProfilePayloadForApi(payload) }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(data.error || 'Failed to create club');
      }
      const clubId = data.club?.id as string | undefined;
      if (clubId && (payload.logoFile || payload.removeLogo)) {
        await applyEntityLogoOnSave('club', clubId, payload);
      }
      if (clubId && (payload.bannerFile || payload.removeBanner)) {
        await applyEntityBannerOnSave('club', clubId, payload);
      }
      await loadClubs();
      if (clubId) {
        setSelectedClubId(clubId);
        localStorage.setItem('selectedClub', clubId);
        writeClubFormProfileHint(true);
        writeClubWorkspaceTab('my-entity');
        setActiveTab('my-entity');
        showMyClubTab();
      }
      setShowCreateClubModal(false);
    } finally {
      setCreateClubSaving(false);
    }
  };

  const goToDashboardPanel = useCallback(
    (
      panel:
        | 'identification-devices'
        | 'outcome-settings'
        | 'news'
        | 'mb-news'
        | 'suggest-movesbook'
        | 'chat'
        | 'club-news'
        | 'club-news-ogp'
        | 'club-global-news'
        | 'club-movesbook-news'
        | 'club-movesbook-archive-news'
        | 'club-exercise-global-library'
        | 'club-exercise-ogp-library'
        | 'mood-music'
        | 'club-music-tracked'
        | 'club-og-music'
    ) => {
      if (!hasFormClub) return;
      const clubId = selectedClubId ?? formClubs[0]?.id ?? null;
      if (!selectedClubId && clubId) {
        setSelectedClubId(clubId);
        localStorage.setItem('selectedClub', clubId);
      }
      writeClubWorkspaceTab('my-entity');
      setActiveTab('my-entity');
      setShowPersonalSettings(false);
      setMyPageNewsPanel(null);

      if (panel === 'outcome-settings') {
        const qs = clubId ? `?clubId=${encodeURIComponent(clubId)}` : '';
        router.push(`/club/settings/outcome_settings${qs}`);
        return;
      }

      const query =
        panel === 'news'
          ? 'open=news'
          : panel === 'mb-news'
            ? 'panel=mb-news'
            : `panel=${panel}`;
      router.push(`/club/dashboard?${query}`);
    },
    [formClubs, hasFormClub, router, selectedClubId],
  );

  const openMyPageNewsPanel = useCallback(
    (panel: Exclude<ClubMyPageNewsPanel, null>) => {
      setShowPersonalSettings(false);
      setShowStaffFeedbacks(false);
      setOrgFeedbackScope(null);
      setShowChatPanel(false);
      setChatAudience(null);
      writeClubWorkspaceTab('my-page');
      setActiveTab('my-page');
      setMyPageNewsPanel(panel);
      if (pathname !== '/club/dashboard') {
        router.push('/club/dashboard');
      }
    },
    [pathname, router],
  );

  const entityLogoKind = isTeamWorkspaceUser
    ? 'team'
    : ownEntityWorkspace?.profileKind === 'coach'
      ? 'coach'
      : ownEntityWorkspace?.profileKind === 'group'
        ? 'group'
        : 'club';
  const isTacticalActionsPage = pathname === WHITEBOARD_PATH || Boolean(pathname?.startsWith(`${WHITEBOARD_PATH}/`));
  const isCoachProfile = /^\/club\/coaches\/[^/]+$/.test(pathname ?? '') && pathname !== '/club/coaches/new';
  const isCoachStaffProfile = Boolean(pathname?.startsWith('/club/staff/') && searchParams?.get('coachId'));
  const compactTacticalLayout = isTacticalActionsPage || isCoachProfile || isCoachStaffProfile;
  const shopManagementPage = Boolean(pathname?.startsWith('/clubs/shop'));
  const showEntityBanner = shellActiveTab !== 'my-page' && Boolean(bannerClub) && !shopManagementPage;
  const entityVisual = useEntityVisual(
    showEntityBanner ? bannerClub?.id : null,
    bannerClub?.description,
  );

  if (isStaffContactView || isSharedProfileView || isPublicDocumentsView || isClubJoinPublic) {
    // QR member profile / staff contact / Get-link & shared documents / promocode join —
    // bare page (no toolbars/sidebars), even when a club admin is logged in.
    return <main className="min-h-screen w-full bg-white">{children}</main>;
  }

  if (loading || !user || !canUseMembersArchive || waitingForMemberView) {
    return null;
  }

  /** With both sidebars off, chat grows to the bottom of the viewport. */
  const chatFillsViewport =
    showChatPanel && Boolean(chatAudience) && !showLeftSidebar && !showRightSidebar;

  if (gridShareMode) {
    return (
      <ClubWorkspaceContext.Provider
        value={{
          activeTab: shellActiveTab,
          selectedClubId: workspaceClubId,
          myPageNewsPanel,
          setMyPageNewsPanel,
          selectedMember,
          setSelectedMember,
          sharingScope,
        }}
      >
        <main className="min-h-screen w-full bg-white">{children}</main>
      </ClubWorkspaceContext.Provider>
    );
  }

  return (
    <ClubWorkspaceContext.Provider
      value={{
        activeTab: shellActiveTab,
        selectedClubId: workspaceClubId,
        myPageNewsPanel,
        setMyPageNewsPanel,
        selectedMember,
        setSelectedMember,
        sharingScope,
      }}
    >
    <div
      className={`bg-gray-50 flex flex-col ${
        chatFillsViewport ? 'h-screen overflow-hidden' : 'min-h-screen'
      }`}
    >
      <div className="shrink-0">
        <ModernNavbar />
      </div>

      <div className="shrink-0">
        <DisplayOptionsToolbar
          showAdBanner={showAdBanner}
          showPersonalBanner={showPersonalBanner}
          showLeftSidebar={showLeftSidebar}
          showRightSidebar={showRightSidebar}
          onToggleAdBanner={setShowAdBanner}
          onTogglePersonalBanner={setShowPersonalBanner}
          onToggleLeftSidebar={setShowLeftSidebar}
          onToggleRightSidebar={setShowRightSidebar}
        />
      </div>

      <div className="flex min-h-0 flex-1 flex-col w-full py-2">
        {showAdBanner && !shopManagementPage && (
          <div className="flex-shrink-0 px-4">
            <AdvertisementCarousel />
          </div>
        )}

        {showPersonalBanner && hasFormClub && bannerClub && !shopManagementPage && (
          <div className="shrink-0">
            <ClubDashboardMyPageBanner
              clubName={getClubMyPageDisplayName(bannerClub)}
              clubId={bannerClub.id}
              onClubProfileClick={() => {
                router.push(
                  ownEntityWorkspace
                    ? getManagedEntityProfilePath(ownEntityWorkspace.profileKind, bannerClub.id)
                    : `/my-club?clubId=${encodeURIComponent(bannerClub.id)}`,
                );
              }}
              coverImageUrl={getHeroBannerDisplayUrl(bannerProfile)}
              coverBannerAlignment={
                bannerProfile?.profileBannerAlignment === 'center' ? 'center' : 'default'
              }
              entityLogoUrl={showEntityBanner ? entityVisual.logoUrl : null}
              entityBannerUrl={showEntityBanner ? entityVisual.bannerUrl || DEFAULT_HERO_BANNER_URL : null}
              entityEdit={
                showEntityBanner && bannerClub
                  ? { kind: entityLogoKind, entityId: bannerClub.id }
                  : null
              }
              onCoverCameraClick={() => setShowChangeBannerModal(true)}
              onSuggestMovesbookClick={() => goToDashboardPanel('suggest-movesbook')}
              showSuggestMovesbook={showSuggestMovesbookForTab(user.userType, shellActiveTab)}
              showSponsored={shellActiveTab === 'my-page'}
              personal={shellActiveTab === 'my-page'}
              avatarImagePath={bannerProfile?.image}
            />
          </div>
        )}

        <div
          className={`flex min-h-0 flex-1 gap-0 py-2 ${
            compactTacticalLayout ? 'px-0 sm:px-2 xl:px-4' : 'px-4'
          }`}
        >
          {showLeftSidebar && (
            <aside className={`w-80 flex-shrink-0 sticky top-0 self-start ${compactTacticalLayout ? 'hidden xl:block' : ''}`}>
              <DarkSidebar
                userType={
                  memberViewClub
                    ? 'ATHLETE'
                    : onClubDashboard &&
                        activeTab === 'my-entity' &&
                        !canAccessClubWorkspace(user.userType)
                      ? 'CLUB'
                      : user.userType
                }
                entityTabLabel={memberViewClub ? 'My Club' : undefined}
                memberOfEntity={
                  memberViewClub ? { kind: 'club', id: memberViewClub.id } : null
                }
                entities={memberViewClub ? [memberViewClub] : formClubs}
                selectedEntityId={memberViewClub ? memberViewClub.id : selectedClubId}
                clubProfileLoaded={clubsLoaded}
                clubMyClubTabVisible={
                  Boolean(memberViewClub) ||
                  myClubTabVisible ||
                  clubDirectAccessLocked ||
                  archiveOnlyMembersAccess ||
                  ((isTeamWorkspaceUser || Boolean(ownEntityWorkspace)) && Boolean(selectedClubId))
                }
                hideMyPageTab={clubDirectAccessLocked || archiveOnlyMembersAccess}
                onEntitySelect={handleClubSelect}
                activeTab={memberViewClub ? 'my-entity' : activeTab}
                onTabChange={handleTabChange}
                onMyPageClick={handleMyPageTabClick}
                onMyClubClick={memberViewClub ? openMemberClubSection : handleMyClubTabClick}
                onMyTeamClick={isTeamWorkspaceUser ? handleMyTeamClick : undefined}
                onMyCoachingGroupClick={
                  ownEntityWorkspace?.profileKind === 'coach' ? handleOwnEntityTabClick : undefined
                }
                onMyGroupClick={
                  ownEntityWorkspace?.profileKind === 'group' ? handleOwnEntityTabClick : undefined
                }
                onClubMusicTrackedClick={() => goToDashboardPanel('club-music-tracked')}
                onClubOgMusicPanelClick={() => goToDashboardPanel('club-og-music')}
                onClubMoodMusicClick={() => goToDashboardPanel('mood-music')}
                onMyMusicTrackedClick={() => openMyPageNewsPanel('music-tracked')}
                onMyOgMusicPanelClick={() => openMyPageNewsPanel('og-music')}
                onMyMoodPanelClick={() => openMyPageNewsPanel('mood-music')}
                onIdentificationDevicesClick={() => goToDashboardPanel('identification-devices')}
                onAccessOutcomeSettingsClick={() => goToDashboardPanel('outcome-settings')}
                onSuggestMovesbookClick={() => goToDashboardPanel('suggest-movesbook')}
                onClubCreditsClick={() => {
                  const clubId = workspaceClubId || searchParams?.get('clubId') || '';
                  router.push(
                    clubId
                      ? `/club/credits?clubId=${encodeURIComponent(clubId)}`
                      : '/club/credits',
                  );
                }}
                onClubChatClick={() => goToDashboardPanel('chat')}
                onClubMessagesClick={() => {
                  const clubId = workspaceClubId || searchParams?.get('clubId') || '';
                  if (clubId) {
                    router.push(`/clubs/messages?clubId=${encodeURIComponent(clubId)}`);
                  } else {
                    router.push('/clubs/messages');
                  }
                }}
                onClubStaffMessagesClick={() => {
                  setShowChatPanel(false);
                  setChatAudience(null);
                  setMyPageNewsPanel(null);
                  setShowStaffFeedbacks(false);
                  setOrgFeedbackScope(null);
                  setActiveTab('my-page');
                  setShowClubStaffMessages(true);
                }}
                onClubNewsSectionClick={() => goToDashboardPanel('club-news')}
                onClubMovesbookArchiveNewsSectionClick={() =>
                  goToDashboardPanel('club-movesbook-archive-news')
                }
                onClubMovesbookNewsSectionClick={() => goToDashboardPanel('club-movesbook-news')}
                onClubOgpNewsSectionClick={() => goToDashboardPanel('club-news-ogp')}
                onClubGlobalNewsSectionClick={() => goToDashboardPanel('club-global-news')}
                onClubGlobalExerciseLibraryClick={() =>
                  goToDashboardPanel('club-exercise-global-library')
                }
                onClubOgpExerciseLibraryClick={() =>
                  goToDashboardPanel('club-exercise-ogp-library')
                }
                onMyPageMovesbookNewsClick={() => openMyPageNewsPanel('movesbook-news')}
                onMyPageNewsClick={() => openMyPageNewsPanel('mb-news')}
                onMyPageOgpNewsClick={() => openMyPageNewsPanel('ogp-news')}
                onCreateClubClick={openCreateClubFlow}
                creatableCompaniesQuota={creatableCompaniesQuota}
                onRegistrationInfoClick={() => {
                  setShowChatPanel(false);
                  setChatAudience(null);
                  setMyPageNewsPanel(null);
                  setShowStaffFeedbacks(false);
                  setShowClubStaffMessages(false);
                  setOrgFeedbackScope(null);
                  setActiveTab('my-page');
                  setShowPersonalSettings(false);
                  openMemberInfoPanel('registration-info');
                }}
                onContactActivitiesClick={() => {
                  setShowChatPanel(false);
                  setChatAudience(null);
                  setMyPageNewsPanel(null);
                  setShowStaffFeedbacks(false);
                  setShowClubStaffMessages(false);
                  setOrgFeedbackScope(null);
                  setActiveTab('my-page');
                  setShowPersonalSettings(false);
                  openMemberInfoPanel('contact-activities');
                }}
                onAlertPostedClick={() => {
                  setShowChatPanel(false);
                  setChatAudience(null);
                  setMyPageNewsPanel(null);
                  setShowStaffFeedbacks(false);
                  setShowClubStaffMessages(false);
                  setOrgFeedbackScope(null);
                  setActiveTab('my-page');
                  setShowPersonalSettings(false);
                  openMemberInfoPanel('alert-posted');
                }}
                onCoachNotesClick={() => {
                  setShowChatPanel(false);
                  setChatAudience(null);
                  setMyPageNewsPanel(null);
                  setShowStaffFeedbacks(false);
                  setShowClubStaffMessages(false);
                  setOrgFeedbackScope(null);
                  setActiveTab('my-page');
                  setShowPersonalSettings(false);
                  openMemberInfoPanel('coach-notes');
                }}
                onMyFeedbacksStaffClick={() => {
                  setShowPersonalSettings(false);
                  setShowChatPanel(false);
                  setChatAudience(null);
                  setMyPageNewsPanel(null);
                  closeMemberInfoPanel();
                  setActiveTab('my-page');
                  setOrgFeedbackScope(null);
                  setShowClubStaffMessages(false);
                  setShowStaffFeedbacks(true);
                }}
                onOrgFeedbacksClick={(scope) => {
                  setShowPersonalSettings(false);
                  setShowChatPanel(false);
                  setChatAudience(null);
                  setMyPageNewsPanel(null);
                  closeMemberInfoPanel();
                  setShowStaffFeedbacks(false);
                  setShowClubStaffMessages(false);
                  setOrgFeedbackScope(scope);
                }}
              />
            </aside>
          )}

          <main
            data-mood-music-frame
            className={`flex min-h-0 min-w-0 flex-1 flex-col ${
              chatFillsViewport ? 'overflow-hidden' : 'overflow-y-auto'
            } ${
              showPersonalSettings ? '' : compactTacticalLayout ? 'px-0 sm:px-2 xl:px-4' : 'px-4'
            }`}
          >
            {!showPersonalSettings && (
              <div className="w-full shrink-0">
                <TopBar onChatPanelClick={handleChatPanelClick} />
              </div>
            )}
            {showPersonalSettings ? (
              <PersonalSettingsPanel user={user} />
            ) : memberInfoPanel && user?.id ? (
              <MemberInfoMyPageCenter
                panel={memberInfoPanel}
                userId={user.id}
                clubs={membershipClubs}
                onClose={closeMemberInfoPanel}
              />
            ) : showStaffFeedbacks ? (
              <MyStaffFeedbacksPanel onClose={() => setShowStaffFeedbacks(false)} />
            ) : showClubStaffMessages ? (
              <div className="w-full">
                <div className="px-1 pt-2">
                  <h1 className="text-xl font-bold text-orange-600">
                    Messages among Staff and members
                  </h1>
                  <p className="text-sm text-gray-600 mt-1 mb-2">
                    All clubs you belong to. Club logo and username appear on the right of each
                    message.
                  </p>
                </div>
                <ClubStaffMessagesPanel showClubBadge />
              </div>
            ) : orgFeedbackScope ? (
              <OrgFeedbacksPanel
                key={orgFeedbackScope}
                scope={orgFeedbackScope}
                onClose={() => setOrgFeedbackScope(null)}
              />
            ) : showChatPanel && chatAudience ? (
              <div
                className={`flex min-h-0 flex-1 flex-col ${
                  chatFillsViewport ? '' : 'max-h-[75vh]'
                }`}
              >
                <ChatPanel
                  key={chatAudience}
                  embedded
                  chatAudience={chatAudience}
                  onPeerInfoSelect={setChatPeerInfoUserId}
                  onClose={() => {
                    setChatPeerInfoUserId(null);
                    setShowChatPanel(false);
                    setChatAudience(null);
                  }}
                />
              </div>
            ) : shopManagementPage ? (
              <div className="pt-4 pb-8">{children}</div>
            ) : (
              children
            )}
          </main>

          {!showPersonalSettings && showRightSidebar && (
            <div className={compactTacticalLayout ? 'hidden xl:contents' : 'contents'}>
              {chatPeerInfoUserId ? (
                <div className="w-80 flex-shrink-0 print:hidden">
                  <div className="bg-white rounded-lg shadow-sm border h-full min-h-0 flex flex-col overflow-y-auto">
                    <ChatPeerInfoSidebar
                      userId={chatPeerInfoUserId}
                      onClose={() => setChatPeerInfoUserId(null)}
                    />
                  </div>
                </div>
              ) : (
                <RightSidebar
                  context={shellActiveTab === 'my-entity' ? 'my-club' : 'my-page'}
                  activeTab={shellActiveTab}
                  onAddMember={() => undefined}
                  onNavigateToSettings={openPersonalSettings}
                  isClubAccount={!memberViewClub}
                  athleteMyPageRightSidebar={shellActiveTab === 'my-page'}
                  athleteMyClubRightSidebar={shellActiveTab === 'my-entity'}
                  clubId={workspaceClubId ?? formClubs[0]?.id ?? null}
                  orgKind={isTeamWorkspaceUser ? 'team' : 'club'}
                />
              )}
            </div>
          )}
        </div>
      </div>

      <AdminPasswordConfirmModal
        isOpen={showAdminPasswordConfirm}
        onClose={() => setShowAdminPasswordConfirm(false)}
        onVerified={handleAdminPasswordVerified}
        adminUsername={user.username ?? user.name ?? 'username'}
      />

      <CreateClubModal
        key={createClubModalKey}
        isOpen={showCreateClubModal}
        onClose={() => setShowCreateClubModal(false)}
        adminUsername={user.username ?? user.name ?? 'username'}
        saving={createClubSaving}
        onSave={handleCreateClubSave}
      />

      <ChangeBannerModal
        isOpen={showChangeBannerModal}
        onClose={() => setShowChangeBannerModal(false)}
        onSaved={(patch) => {
          setBannerProfile((prev) => {
            const next = { ...(prev ?? {}) };
            if (patch.profileBanner !== undefined) next.profileBanner = patch.profileBanner;
            if (patch.profileBannerAlignment !== undefined) {
              next.profileBannerAlignment = patch.profileBannerAlignment;
            }
            if (patch.profileBannerSequence !== undefined) {
              next.profileBannerSequence = patch.profileBannerSequence;
            }
            if (patch.profileBannerVideo !== undefined) {
              next.profileBannerVideo = patch.profileBannerVideo;
            }
            return next;
          });
        }}
        currentBannerPath={bannerProfile?.profileBanner}
        currentAlignment={
          (bannerProfile?.profileBannerAlignment as BannerAlignment | null | undefined) ?? 'default'
        }
        currentBannerSequenceJson={bannerProfile?.profileBannerSequence}
        currentBannerVideoPath={bannerProfile?.profileBannerVideo}
        t={t}
      />

      {showJoinModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black bg-opacity-50">
          <div className="mx-4 w-full max-w-md rounded-lg bg-white shadow-xl">
            <div className="p-6">
              <h2 className="mb-4 text-2xl font-bold text-gray-900">
                Provide &apos;I&apos;ve joined&apos; confirmation button
              </h2>

              <div className="mb-6">
                <ChannelInviteNotice />
                <p className="mb-4 text-sm text-gray-600">
                  Let them confirm inside Movesbook chat page UI
                </p>

                <div className="mb-4">
                  <label className="mb-2 block text-sm font-medium text-gray-700">
                    Telegram Account
                  </label>
                  <input
                    type="text"
                    value={telegramAccount}
                    onChange={(e) => setTelegramAccount(e.target.value)}
                    placeholder="@username"
                    className="w-full rounded-lg border border-gray-300 px-4 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                  <p className="mt-1 text-xs text-gray-500">
                    Enter your Telegram username (e.g., @username)
                  </p>
                </div>

                {!telegramAccount && (
                  <div className="mb-4 rounded-lg border border-blue-200 bg-blue-50 p-3">
                    <p className="mb-2 text-sm text-gray-700">
                      Don&apos;t have a Telegram account?
                    </p>
                    <a
                      href="https://telegram.org/"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center gap-1 text-sm font-medium text-blue-600 hover:text-blue-800"
                    >
                      Create a Telegram account
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  </div>
                )}
              </div>

              <div className="flex gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setShowJoinModal(false);
                    setTelegramAccount('');
                  }}
                  className="flex-1 rounded-lg border border-gray-300 px-4 py-2 text-gray-700 transition-colors hover:bg-gray-50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => void handleJoinChat()}
                  disabled={isLoadingTelegram || !telegramAccount.trim()}
                  className="flex-1 rounded-lg bg-blue-600 px-4 py-2 font-medium text-white transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {isLoadingTelegram ? 'Saving...' : "I've joined"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {showChatAudienceModal && (
        <ChatAudienceSelectModal
          userType={user.userType}
          onSelect={handleChatAudienceSelect}
          onCancel={() => setShowChatAudienceModal(false)}
        />
      )}

      {!chatFillsViewport && <SimpleFooter />}
      <MoodMusicScreensaver />
    </div>
    </ClubWorkspaceContext.Provider>
  );
}

export default function ClubWorkspaceShell({ children }: { children: React.ReactNode }) {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-gray-50 flex items-center justify-center">
          <Loader2 className="w-8 h-8 animate-spin text-blue-600" />
        </div>
      }
    >
      <ClubWorkspaceShellInner>{children}</ClubWorkspaceShellInner>
    </Suspense>
  );
}
