'use client';

import SharingNotifications from '@/components/sharing/SharingNotifications';
import { useState, useEffect, useCallback, useMemo, Suspense } from 'react';
import { 
  Users, 
  Dumbbell,
  BarChart3,
  Calendar,
  Settings,
  UserCircle,
  Plus,
  Target,
  TrendingUp,
  ChevronRight,
  ChevronDown,
  Menu,
  HelpCircle,
  CalendarDays,
  CalendarCheck,
  CheckSquare,
  Save,
  Archive,
  FolderOpen,
  CalendarRange,
  Mail,
  Filter,
  Loader2,
} from 'lucide-react';
import AdvertisementCarousel from '@/components/AdvertisementCarousel';
import ModernNavbar from '@/components/ModernNavbar';
import DarkSidebar from '@/components/DarkSidebar';
import SimpleFooter from '@/components/SimpleFooter';
import AddMemberModal from '@/components/AddMemberModal';
import AdminPasswordConfirmModal from '@/components/club/AdminPasswordConfirmModal';
import CreateEntityModal from '@/components/entity/CreateEntityModal';
import RightSidebar from '@/components/dashboard/RightSidebar';
import ChatPeerInfoSidebar from '@/components/chat/ChatPeerInfoSidebar';
import {
  DashboardChatBar,
  DashboardChatDialogs,
  DashboardChatView,
  useDashboardChat,
} from '@/components/chat/DashboardChat';
import DisplayOptionsToolbar from '@/app/my-page/components/DisplayOptionsToolbar';
import ManagedEntityDashboardBanner from '@/components/dashboard/ManagedEntityDashboardBanner';
import ChangeBannerModal, { type BannerAlignment } from '@/components/athlete/ChangeBannerModal';
import { DEFAULT_HERO_BANNER_URL, getHeroBannerDisplayUrl } from '@/lib/profileBannerSequence';
import { useEntityVisual } from '@/lib/entity/useEntityVisual';
import { getManagedEntityProfilePath } from '@/lib/dashboard/managedEntityDashboardLabels';
import { useDisplayLayoutOptions } from '@/hooks/useDisplayLayoutOptions';
import { useDashboardBannerProfile } from '@/hooks/useDashboardBannerProfile';
import { useAuth } from '@/hooks/useAuth';
import {
  filterFormCreatedEntities,
  useManagedEntityCreation,
} from '@/hooks/useManagedEntityCreation';
import MyStaffFeedbacksPanel from '@/components/messages/MyStaffFeedbacksPanel';
import ClubStaffMessagesPanel from '@/components/messages/ClubStaffMessagesPanel';
import { useRouter, useSearchParams } from 'next/navigation';
import { useLanguage } from '@/contexts/LanguageContext';
import {
  useEntityDirectAccessGuard,
  useEntityDirectAccessLockedForKind,
} from '@/hooks/useEntityDirectAccessGuard';
import { clearEntityCompanyLoginSession, isEntityWorkspaceSession } from '@/lib/entity/entityDirectAccessSession';
import { useEntityWorkspaceDashboardNav } from '@/hooks/useEntityWorkspaceDashboardNav';
import {
  MemberInfoMyPageCenter,
  useMemberInfoMyPagePanel,
  useMembershipClubs,
} from '@/components/member/MemberInfoMyPagePanels';

function CoachDashboardContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user, loading } = useAuth();
  const { t } = useLanguage();
  const entityDirectAccessLocked = useEntityDirectAccessLockedForKind('coach');
  useEntityDirectAccessGuard(!loading && !!user);
  const {
    panel: memberInfoPanel,
    openPanel: openMemberInfoPanel,
    closePanel: closeMemberInfoPanel,
  } = useMemberInfoMyPagePanel({ searchParams });
  const membershipClubs = useMembershipClubs(Boolean(user));
  
  // All state hooks must be called before any conditional returns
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
  const { bannerProfile, setBannerProfile } = useDashboardBannerProfile(!loading && !!user);
  const [showChangeBannerModal, setShowChangeBannerModal] = useState(false);
  const [coachingGroups, setCoachingGroups] = useState<any[]>([]);
  const [coachingGroupsLoaded, setCoachingGroupsLoaded] = useState(false);
  const [selectedGroupId, setSelectedGroupId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'my-page' | 'my-entity'>('my-page');
  const [showAddMemberModal, setShowAddMemberModal] = useState(false);
  const [activeRightTab, setActiveRightTab] = useState<'actions-planner' | 'chat-panel'>('actions-planner');
  const [expandedActionsPlanner, setExpandedActionsPlanner] = useState(true);
  const [showWorkoutSection, setShowWorkoutSection] = useState(false);
  const [showStaffFeedbacks, setShowStaffFeedbacks] = useState(false);
  const [showClubStaffMessages, setShowClubStaffMessages] = useState(false);
  const chat = useDashboardChat({ setShowRightSidebar });
  const { close: closeChat } = chat;

  // Opening anything else in the central column leaves the chat.
  useEffect(() => {
    closeChat();
  }, [
    activeTab,
    selectedGroupId,
    memberInfoPanel,
    showStaffFeedbacks,
    showClubStaffMessages,
    showWorkoutSection,
    closeChat,
  ]);

  const handleChatPanelClick = () => {
    closeMemberInfoPanel();
    setShowStaffFeedbacks(false);
    setShowClubStaffMessages(false);
    setShowWorkoutSection(false);
    void chat.start();
  };
  /** My Coaching Group tab visible only after opening a group from the sidebar (hidden on My Page). */
  const [myEntityTabVisible, setMyEntityTabVisible] = useState(false);

  const loadCoachingGroups = useCallback(async () => {
    try {
      const token = localStorage.getItem('token');
      const response = await fetch('/api/coaching-groups/my-coaching-groups', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (response.ok) {
        const data = await response.json();
        const groups = data.coachingGroups || [];
        setCoachingGroups(groups);
        const formGroups = filterFormCreatedEntities(groups);
        if (formGroups.length > 0) {
          setSelectedGroupId((prev) => {
            if (prev && formGroups.some((g) => g.id === prev)) {
              return prev;
            }
            if (typeof window !== 'undefined') {
              const stored = localStorage.getItem('selectedCoachingGroup');
              if (stored && formGroups.some((g) => g.id === stored)) {
                return stored;
              }
            }
            return formGroups[0].id;
          });
        }
      }
    } catch (error) {
      console.error('Error loading coaching groups:', error);
    } finally {
      setCoachingGroupsLoaded(true);
    }
  }, []);

  const entityCreation = useManagedEntityCreation({
    createApiPath: '/api/coaching-groups',
    responseEntityKey: 'coachingGroup',
    entityKind: 'coaching-group',
    onReload: loadCoachingGroups,
    storageKey: 'selectedCoachingGroup',
    onEntityCreated: (id) => {
      setSelectedGroupId(id);
      setMyEntityTabVisible(true);
      setActiveTab('my-entity');
    },
  });

  const hideMyEntityTab = useCallback(() => setMyEntityTabVisible(false), []);

  useEntityWorkspaceDashboardNav({
    kind: 'coach',
    searchParams,
    router,
    entityDirectAccessLocked,
    activeTab,
    setActiveTab,
    setSelectedEntityId: setSelectedGroupId,
    setMyEntityTabVisible: setMyEntityTabVisible,
  });

  const handleMyPageTabClick = useCallback(() => {
    closeChat();
    clearEntityCompanyLoginSession();
    hideMyEntityTab();
    setActiveTab('my-page');
  }, [closeChat, hideMyEntityTab]);

  const handleTabChange = useCallback(
    (tab: 'my-page' | 'my-entity') => {
      closeChat();
      if (tab === 'my-page') {
        clearEntityCompanyLoginSession();
        hideMyEntityTab();
      }
      setActiveTab(tab);
    },
    [closeChat, hideMyEntityTab],
  );

  const formCreatedGroups = useMemo(
    () => filterFormCreatedEntities(coachingGroups),
    [coachingGroups],
  );
  const hasFormGroup = formCreatedGroups.length > 0;

  // Redirect to home if not authenticated
  useEffect(() => {
    if (!loading && !user) {
      router.push('/');
    }
  }, [user, loading, router]);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('selectedCoachingGroup');
      if (saved) setSelectedGroupId(saved);
    }
  }, []);

  useEffect(() => {
    if (user && user.userType !== 'COACH') {
      router.push('/my-page');
    }
  }, [user, router]);

  useEffect(() => {
    if (user && user.userType === 'COACH') {
      void loadCoachingGroups();
    }
  }, [user, loadCoachingGroups]);

  useEffect(() => {
    if (activeTab === 'my-page') {
      setShowWorkoutSection(false);
      if (!isEntityWorkspaceSession('coach')) {
        setMyEntityTabVisible(false);
      }
    }
  }, [activeTab]);

  useEffect(() => {
    if (!coachingGroupsLoaded) return;
    if (isEntityWorkspaceSession('coach')) return;
    if (!hasFormGroup && activeTab === 'my-entity') {
      setActiveTab('my-page');
    }
  }, [coachingGroupsLoaded, hasFormGroup, activeTab]);

  useEffect(() => {
    if (showWorkoutSection) {
      setShowLeftSidebar(false);
    } else {
      setShowLeftSidebar(true);
    }
  }, [showWorkoutSection, setShowLeftSidebar]);

  const activeCoachingGroup = selectedGroupId
    ? formCreatedGroups.find((g) => g.id === selectedGroupId) ?? null
    : null;
  const bannerCoachingGroup = activeCoachingGroup ?? formCreatedGroups[0] ?? null;
  const showEntityBanner = activeTab === 'my-entity' && Boolean(selectedGroupId) && Boolean(bannerCoachingGroup);
  const entityVisual = useEntityVisual(
    showEntityBanner ? bannerCoachingGroup?.id : null,
    bannerCoachingGroup?.description,
  );

  if (loading || !user) {
    return null;
  }

  const handleCoachingGroupSelect = (groupId: string) => {
    closeChat();
    localStorage.setItem('selectedCoachingGroup', groupId);
    setSelectedGroupId(groupId);
    setMyEntityTabVisible(true);
    setActiveTab('my-entity');
  };

  const dashboardShellActiveTab: 'my-page' | 'my-entity' =
    activeTab === 'my-entity' &&
    selectedGroupId &&
    (myEntityTabVisible || entityDirectAccessLocked)
      ? 'my-entity'
      : selectedGroupId && hasFormGroup
        ? activeTab
        : 'my-page';

  return (
    <div className="bg-gray-50 flex flex-col" style={{ minHeight: '100vh' }}>
      <ModernNavbar />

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

      <div className="flex-1 flex flex-col w-full py-2">
        {showAdBanner && (
          <div className="flex-shrink-0">
            <AdvertisementCarousel />
          </div>
        )}

        {showPersonalBanner && hasFormGroup && bannerCoachingGroup && (
          <div className="flex-shrink-0 px-4">
            <ManagedEntityDashboardBanner
              entityKind="coach"
              entityName={bannerCoachingGroup.name ?? ''}
              entityId={bannerCoachingGroup.id}
              onEntityProfileClick={() => {
                router.push(getManagedEntityProfilePath('coach', bannerCoachingGroup.id));
              }}
              coverImageUrl={getHeroBannerDisplayUrl(bannerProfile)}
              coverBannerAlignment={
                bannerProfile?.profileBannerAlignment === 'center' ? 'center' : 'default'
              }
              entityLogoUrl={showEntityBanner ? entityVisual.logoUrl : null}
              entityBannerUrl={showEntityBanner ? entityVisual.bannerUrl || DEFAULT_HERO_BANNER_URL : null}
              entityEdit={
                showEntityBanner && bannerCoachingGroup
                  ? { kind: 'coach', entityId: bannerCoachingGroup.id }
                  : null
              }
              onCoverCameraClick={() => setShowChangeBannerModal(true)}
              showSponsored={dashboardShellActiveTab === 'my-page'}
              avatarImagePath={bannerProfile?.image}
              activeTab={dashboardShellActiveTab}
              showWorkoutSection={showWorkoutSection}
              onWorkoutsToggle={() => setShowWorkoutSection((v) => !v)}
            />
          </div>
        )}

        <div className="flex-1 flex gap-0">
          {showLeftSidebar && (
            <div className="w-80 flex-shrink-0 sticky top-0 self-start">
              <DarkSidebar
                userType={user?.userType || ''}
                entities={coachingGroups}
                selectedEntityId={selectedGroupId}
                clubMyClubTabVisible={myEntityTabVisible || entityDirectAccessLocked}
                hideMyPageTab={entityDirectAccessLocked}
                onEntitySelect={handleCoachingGroupSelect}
                activeTab={activeTab}
                onTabChange={handleTabChange}
                onMyPageClick={handleMyPageTabClick}
                onMyCoachingGroupClick={() => {
                  if (!myEntityTabVisible) return;
                  closeChat();
                  setActiveTab('my-entity');
                }}
                onCreateGroupTrainedClick={entityCreation.openCreateFlow}
                onSuggestMovesbookClick={() => router.push('/users/notification_by_promocode')}
                onRegistrationInfoClick={() => {
                  setActiveTab('my-page');
                  setShowClubStaffMessages(false);
                  setShowStaffFeedbacks(false);
                  openMemberInfoPanel('registration-info');
                }}
                onContactActivitiesClick={() => {
                  setActiveTab('my-page');
                  setShowClubStaffMessages(false);
                  setShowStaffFeedbacks(false);
                  openMemberInfoPanel('contact-activities');
                }}
                onAlertPostedClick={() => {
                  setActiveTab('my-page');
                  setShowClubStaffMessages(false);
                  setShowStaffFeedbacks(false);
                  openMemberInfoPanel('alert-posted');
                }}
                onCoachNotesClick={() => {
                  setActiveTab('my-page');
                  setShowClubStaffMessages(false);
                  setShowStaffFeedbacks(false);
                  openMemberInfoPanel('coach-notes');
                }}
                onMyFeedbacksStaffClick={() => {
                  setActiveTab('my-page');
                  closeMemberInfoPanel();
                  setShowClubStaffMessages(false);
                  setShowStaffFeedbacks(true);
                }}
                onClubStaffMessagesClick={() => {
                  setActiveTab('my-page');
                  closeMemberInfoPanel();
                  setShowStaffFeedbacks(false);
                  setShowClubStaffMessages(true);
                }}
              />
            </div>
          )}

          <div className="flex-1 min-w-0 flex flex-col px-4">
            <DashboardChatBar onOpen={handleChatPanelClick} />
            <SharingNotifications
              scope={
                activeTab === 'my-entity' && selectedGroupId
                  ? { type: 'party', kind: 'coach', id: selectedGroupId }
                  : { type: 'mypage' }
              }
            />
            {chat.audience ? (
              <DashboardChatView chat={chat} />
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
                    All clubs and teams you belong to. Club logo and username appear on the right of
                    each message.
                  </p>
                </div>
                <ClubStaffMessagesPanel showClubBadge />
              </div>
            ) : (
              <>
            {activeTab === 'my-page' && (
              <div className="bg-white rounded-lg shadow-sm border p-6 flex-1 flex flex-col">
                <h2 className="text-2xl font-bold text-gray-900 mb-6">My Page</h2>
                {!hasFormGroup ? (
                  <div className="flex-1 flex items-center justify-center">
                    <div className="text-center text-gray-500">
                      <Users className="w-20 h-20 mx-auto mb-6 opacity-60" />
                      <p className="text-2xl font-bold mb-2">Set up your trained group</p>
                      <p className="text-lg mb-4 max-w-md">
                        Expand <strong>My groups trained</strong> in the sidebar, click{' '}
                        <strong>Create a group trained</strong>, and save your group details.
                      </p>
                      <button
                        type="button"
                        onClick={entityCreation.openCreateFlow}
                        className="px-6 py-3 bg-blue-600 text-white rounded-xl font-medium hover:bg-blue-700"
                      >
                        Create a group trained
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="max-w-2xl space-y-4 rounded-lg border border-gray-200 bg-gray-50 p-6">
                    <p className="text-gray-700">
                      Your personal coach page. Use the left sidebar to open a trained group or
                      manage workouts.
                    </p>
                  </div>
                )}
              </div>
            )}
            
            {activeTab === 'my-entity' && !showWorkoutSection && (
              <div className="bg-white rounded-lg shadow-sm border p-8 flex-1 flex items-center justify-center">
                <div className="text-center">
                  <h2 className="text-2xl font-bold text-gray-900 mb-4">
                    {t('sidebar_trained_group')}
                  </h2>
                  <p className="text-gray-600 mb-6">Click on "Workouts section" in the navigation bar above to view and manage workouts.</p>
                  <button 
                    onClick={() => setShowWorkoutSection(true)}
                    className="bg-blue-600 text-white px-6 py-3 rounded-lg font-medium hover:bg-blue-700 transition"
                  >
                    Go to Workouts Section
                  </button>
                </div>
              </div>
            )}
            
            {activeTab === 'my-entity' && showWorkoutSection && (
              <div className="bg-white rounded-lg shadow-sm border p-6 flex-1 flex flex-col">
                <div className="flex items-center justify-between mb-6">
                  <h2 className="text-2xl font-bold text-gray-900">Workouts Section</h2>
                  <button className="bg-blue-600 text-white px-6 py-3 rounded-lg font-medium hover:bg-blue-700 transition-all duration-200">
                    Create New Group
                  </button>
                </div>

                {formCreatedGroups.length === 0 ? (
                  <div className="flex-1 flex items-center justify-center">
                    <div className="text-center text-gray-500">
                      <Users className="w-20 h-20 mx-auto mb-6 opacity-60" />
                      <p className="text-2xl font-bold mb-2">No trained groups yet</p>
                      <p className="text-lg mb-4">Create your first group to start managing athletes</p>
                      <button
                        type="button"
                        onClick={entityCreation.openCreateFlow}
                        className="px-6 py-3 bg-blue-600 text-white rounded-xl font-medium hover:bg-blue-700"
                      >
                        Create a group trained
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                    {formCreatedGroups.map((group) => (
                      <div
                        key={group.id}
                        onClick={() => {
                          handleCoachingGroupSelect(group.id);
                          setActiveTab('my-entity');
                        }}
                        className={`p-6 border-2 rounded-xl hover:border-blue-300 hover:bg-blue-50 transition-all duration-300 cursor-pointer ${
                          selectedGroupId === group.id
                            ? 'border-blue-500 bg-blue-50'
                            : 'border-gray-200'
                        }`}
                      >
                        <div className="flex items-center justify-between mb-4">
                          <div className="w-12 h-12 bg-gradient-to-br from-blue-400 to-purple-500 rounded-xl flex items-center justify-center">
                            <Users className="w-6 h-6 text-white" />
                          </div>
                          <ChevronRight className="w-5 h-5 text-gray-400" />
                        </div>
                        <h3 className="font-bold text-gray-900 text-lg mb-2">{group.name}</h3>
                        <p className="text-sm text-gray-600 mb-4">{group.description || 'Athlete group'}</p>
                        <div className="flex items-center justify-between">
                          <span className="text-sm text-gray-500">{group.memberCount || 0} athletes</span>
                          <span className="text-xs px-2 py-1 bg-blue-100 text-blue-700 rounded-full">Active</span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
              </>
            )}
          </div>

          {showRightSidebar &&
            (chat.peerId ? (
              <div className="w-80 flex-shrink-0 print:hidden">
                <div className="flex h-full min-h-0 flex-col overflow-y-auto rounded-lg border bg-white shadow-sm">
                  <ChatPeerInfoSidebar userId={chat.peerId} onClose={() => chat.selectPeer(null)} />
                </div>
              </div>
            ) : (
              <RightSidebar 
                context="my-club" 
                activeTab={activeTab}
                onAddMember={() => setShowAddMemberModal(true)}
                externalEventsCoachId={user?.id}
              />
            ))}
          
          {/* Add Member Modal */}
          <AddMemberModal
            isOpen={showAddMemberModal}
            onClose={() => setShowAddMemberModal(false)}
            onAddNewUser={(data) => {
              console.log('Add new user with password:', data);
              // TODO: Call API to add new user with password
              setShowAddMemberModal(false);
            }}
            onAddExistingUser={(data) => {
              console.log('Add existing user:', data);
              // TODO: Call API to add existing user with username and password
              setShowAddMemberModal(false);
            }}
            entityType="coaching-group"
          />

          <AdminPasswordConfirmModal
            isOpen={entityCreation.showAdminPasswordConfirm}
            onClose={() => entityCreation.setShowAdminPasswordConfirm(false)}
            onVerified={entityCreation.handleAdminPasswordVerified}
            adminUsername={user?.username ?? user?.name ?? 'username'}
            entityKind="coaching-group"
          />

          <CreateEntityModal
            key={entityCreation.createModalKey}
            entityKind="coaching-group"
            isOpen={entityCreation.showCreateModal}
            onClose={() => entityCreation.setShowCreateModal(false)}
            adminUsername={user?.username ?? user?.name ?? 'username'}
            saving={entityCreation.createSaving}
            onSave={entityCreation.handleCreateSave}
          />
        </div>
      </div>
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

      <DashboardChatDialogs chat={chat} userType={user.userType} />

      <SimpleFooter />
    </div>
  );
}

export default function CoachDashboard() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-gray-50 flex items-center justify-center">
          <Loader2 className="w-8 h-8 animate-spin text-blue-600" />
        </div>
      }
    >
      <CoachDashboardContent />
    </Suspense>
  );
}

