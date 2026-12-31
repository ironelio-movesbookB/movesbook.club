'use client';

import { useState, useCallback, useEffect, useRef, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { X } from 'lucide-react';
import { useNewsData } from '@/hooks/useNewsData';
import NewsTopicBar, {
  type NewsTopic,
  ALL_TOPICS,
  ALL_USER_SECTORS,
  ALL_SUPER_ADMIN,
} from '@/app/news/components/NewsTopicBar';
import NewTopicModal from '@/app/news/components/NewTopicModal';
import NewsTopicSortModal from '@/app/news/components/NewsTopicSortModal';
import NewsArticlesList, { isNotExpired, type ArticlePasted } from '@/app/news/components/NewsArticlesList';
import EventForm, { type EventFormSubmit } from '@/components/events/EventForm';
import { ADMIN_OGP_EXPAND_EVENT } from '@/lib/adminOgpExpand';
import { resolveIsSuperAdminFromStorage } from '@/lib/panelSession';
import { EVENTS_API_BASE, EVENT_TYPES } from '@/constants/events.constants';
import { REMOVE_USER_SHARE_WARNING } from '@/lib/news/movesbookShare';
import { backdropClose } from '@/lib/ui/backdropClose';

/** Super admin header buttons (which events are listed). */
type EventListView = 'general' | 'global' | 'pending';

const LIST_VIEWS: { view: EventListView; label: string; hint: string }[] = [
  { view: 'general', label: 'General List', hint: 'All the events, including those put in Global' },
  { view: 'global', label: 'Put in Global', hint: 'Only the events put in Global and displayed to users' },
  {
    view: 'pending',
    label: 'Events shared and in pending Global',
    hint: 'Events shared by the users: click "Put in Global" to approve them',
  },
];

const isAggregateTopic = (t: NewsTopic | null) =>
  t === ALL_TOPICS || t === ALL_USER_SECTORS || t === ALL_SUPER_ADMIN;

/**
 * Super admin "Events → Events Archive" (external events).
 * Same functionality as OGP News (topics = Type of event, groups, likes, settings, Global Events toggle, …)
 * with an event-specific creation form.
 */
export default function AdminEventsArchiveContent({
  closeHref = '/admin/dashboard',
}: {
  closeHref?: string;
}) {
  const router = useRouter();
  const [adminUser, setAdminUser] = useState<{ id: string; name?: string } | null>(null);
  const [isSuperAdmin, setIsSuperAdmin] = useState(false);
  const [authChecked, setAuthChecked] = useState(false);
  /** Super admin: simulate a normal user — show events visible to this username. */
  const [viewAsUsername, setViewAsUsername] = useState<string | null>(null);
  const topicBeforeViewAsRef = useRef<NewsTopic | null>(null);
  const [activeTopic, setActiveTopic] = useState<NewsTopic | null>(null);
  const [listView, setListView] = useState<EventListView>('general');

  const {
    topics,
    customTopics,
    topicNamesCreatedByNormalUsers,
    userInsertedTopics,
    pastedArticles,
    ogpNewsGroups,
    viewAsUserId,
    viewAsUserCountry,
    loading,
    error,
    refresh,
    saveTopicOrder,
    hiddenTopics,
    addTopic,
    updateTopic,
    deleteTopic,
    addPastedArticle,
    removePastedArticle,
    updatePastedArticle,
    updatePastedArticleSettings,
    updatePastedArticleTopic,
    saveOgpNewsGroup,
    removeOgpNewsGroup,
    updateOgpNewsGroup,
    updateOgpNewsGroupSettings,
    toggleOgpGlobalNews,
  } = useNewsData({
    adminContext: true,
    viewAsUsername,
    apiBase: EVENTS_API_BASE,
    defaultTopics: EVENT_TYPES,
  });

  const prevLoading = useRef(true);

  const topicsForTopicBar = useMemo(() => {
    const visible = topics.filter((t) => !hiddenTopics.includes(t));
    if (!viewAsUsername?.trim()) return visible;
    const v = viewAsUsername.trim().toLowerCase();
    const insertedByOthers = new Set(
      userInsertedTopics.filter((x) => (x.creatorUsername ?? '').toLowerCase() !== v).map((x) => x.name),
    );
    return visible.filter((t) => !insertedByOthers.has(t));
  }, [topics, hiddenTopics, userInsertedTopics, viewAsUsername]);

  const topicsForSortModal = useMemo(
    () =>
      isSuperAdmin && topicNamesCreatedByNormalUsers.length > 0
        ? topics.filter((t) => !topicNamesCreatedByNormalUsers.includes(t))
        : topics,
    [isSuperAdmin, topicNamesCreatedByNormalUsers, topics],
  );

  /** Type of event options for the form: every topic except user-inserted ones from other users. */
  const eventTypeOptions = useMemo(
    () => topics.filter((t) => !topicNamesCreatedByNormalUsers.includes(t)),
    [topics, topicNamesCreatedByNormalUsers],
  );

  // On reload select the first type of event.
  useEffect(() => {
    if (
      prevLoading.current &&
      !loading &&
      topics.length > 0 &&
      !viewAsUsername &&
      listView === 'general'
    ) {
      setActiveTopic(topics[0]);
    }
    prevLoading.current = loading;
  }, [loading, topics, viewAsUsername, listView]);

  const handleSuperAdminViewAsUser = useCallback(
    (username: string) => {
      topicBeforeViewAsRef.current = activeTopic;
      setViewAsUsername(username.trim());
      setActiveTopic(ALL_TOPICS);
    },
    [activeTopic],
  );

  const handleBackFromViewAsUser = useCallback(() => {
    setViewAsUsername(null);
    const prev = topicBeforeViewAsRef.current;
    topicBeforeViewAsRef.current = null;
    setActiveTopic(prev ?? ALL_SUPER_ADMIN);
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const raw = localStorage.getItem('adminUser');
    if (raw) {
      try {
        const u = JSON.parse(raw);
        setAdminUser(u?.id ? { id: u.id, name: u.name } : null);
        if (!u?.id) router.replace('/admin/dashboard');
        else setIsSuperAdmin(resolveIsSuperAdminFromStorage(u));
      } catch {
        router.replace('/admin/dashboard');
      }
    } else {
      const superRaw = localStorage.getItem('superAdminUser');
      if (superRaw) {
        try {
          const su = JSON.parse(superRaw);
          if (su?.id) {
            const u = { id: su.id, name: su.name ?? su.username };
            localStorage.setItem('adminUser', JSON.stringify(u));
            setAdminUser(u);
            setIsSuperAdmin(true);
          } else {
            router.replace('/admin/dashboard');
          }
        } catch {
          router.replace('/admin/dashboard');
        }
      } else {
        router.replace('/admin/dashboard');
      }
    }
    setAuthChecked(true);
  }, [router]);

  /** null = closed; 'new' = create; ArticlePasted = edit that event. */
  const [eventFormTarget, setEventFormTarget] = useState<'new' | ArticlePasted | null>(null);
  const [showNewTopicModal, setShowNewTopicModal] = useState(false);
  const [showTopicSortModal, setShowTopicSortModal] = useState(false);
  const [topicModalEditing, setTopicModalEditing] = useState<string | null>(null);
  const [topicModalEditingId, setTopicModalEditingId] = useState<string | null>(null);
  const [isExpanded, setIsExpanded] = useState(false);

  const handleOpenTopicModal = useCallback(() => {
    setTopicModalEditing(activeTopic ?? null);
    setTopicModalEditingId(customTopics.find((c) => c.name === (activeTopic ?? ''))?.id ?? null);
    setShowNewTopicModal(true);
  }, [activeTopic, customTopics]);

  const handleOpenAddTopicModal = useCallback(() => {
    setTopicModalEditing(null);
    setTopicModalEditingId(null);
    setShowNewTopicModal(true);
  }, []);

  const handleSaveTopic = useCallback(
    async (name: string) => {
      try {
        if (topicModalEditingId) {
          await updateTopic(topicModalEditingId, name);
          if (activeTopic === topicModalEditing) setActiveTopic(name);
        } else {
          await addTopic(name);
          setActiveTopic(name);
        }
        setTopicModalEditing(null);
        setTopicModalEditingId(null);
        setShowNewTopicModal(false);
      } catch (e) {
        console.error(e);
      }
    },
    [topicModalEditingId, topicModalEditing, activeTopic, updateTopic, addTopic],
  );

  const handleDeleteTopic = useCallback(async () => {
    if (!topicModalEditingId) return;
    try {
      await deleteTopic(topicModalEditingId);
      if (activeTopic === topicModalEditing) {
        const remaining = topics.filter((t) => t !== topicModalEditing);
        setActiveTopic(remaining[0] ?? null);
      }
      setTopicModalEditing(null);
      setTopicModalEditingId(null);
      setShowNewTopicModal(false);
    } catch (e) {
      console.error(e);
    }
  }, [topicModalEditingId, topicModalEditing, activeTopic, topics, deleteTopic]);

  const logError = useCallback(
    <A extends unknown[]>(fn: (...args: A) => Promise<unknown>) =>
      async (...args: A) => {
        try {
          await fn(...args);
        } catch (e) {
          console.error(e);
        }
      },
    [],
  );

  /** Create or update an event from the event form. Errors propagate so the form can show them. */
  const handleSubmitEvent = useCallback(
    async (data: EventFormSubmit) => {
      const payload = {
        title: data.title,
        description: data.description,
        image: data.image,
        url: data.url,
        siteName: data.siteName ?? null,
        type: data.type ?? null,
        visibility: data.visibility,
        event: data.event,
      };
      if (eventFormTarget && eventFormTarget !== 'new') {
        await updatePastedArticle(eventFormTarget.id, payload);
        if ((eventFormTarget.topic ?? '') !== data.topic) {
          await updatePastedArticleTopic(eventFormTarget.id, data.topic);
        }
      } else {
        await addPastedArticle(payload, data.topic);
        if (!isAggregateTopic(activeTopic) && activeTopic !== data.topic) setActiveTopic(data.topic);
      }
      setEventFormTarget(null);
    },
    [eventFormTarget, updatePastedArticle, updatePastedArticleTopic, addPastedArticle, activeTopic],
  );

  /** Every view starts from all topics; the topic bar can then narrow them. */
  const handleSelectListView = useCallback((view: EventListView) => {
    setListView(view);
    setActiveTopic(ALL_TOPICS);
  }, []);

  /** Events the pending view lists by default (expired ones need "Show expired"). */
  const pendingCount = useMemo(
    () =>
      [...pastedArticles, ...ogpNewsGroups].filter(
        (x) => x.globalShareStatus === 'pending' && !x.deletedAt && isNotExpired(x),
      ).length,
    [pastedArticles, ogpNewsGroups],
  );

  const setInGlobal = useCallback(
    async (id: string, inGlobal: boolean) => {
      try {
        await toggleOgpGlobalNews(id, inGlobal);
      } catch (e) {
        alert(e instanceof Error ? e.message : 'Failed to update Global Events');
      }
    },
    [toggleOgpGlobalNews],
  );

  /** Globe: removing a user's event is final, so ask first. */
  const handleGlobeClick = useCallback(
    async (id: string, inGlobal: boolean) => {
      const item = pastedArticles.find((a) => a.id === id) ?? ogpNewsGroups.find((g) => g.id === id);
      const isUserShare = Boolean(item?.globalSharedById) && item?.createdBySuperAdmin !== true;
      if (!inGlobal && isUserShare && !window.confirm(REMOVE_USER_SHARE_WARNING)) return;
      await setInGlobal(id, inGlobal);
    },
    [pastedArticles, ogpNewsGroups, setInGlobal],
  );

  /** In "Put in Global" and "pending Global" the trash takes the event out of that list only. */
  const handleRemoveFromGlobalList = useCallback((id: string) => setInGlobal(id, false), [setInGlobal]);

  if (!authChecked || !adminUser) return null;

  const isGlobalListView = isSuperAdmin && !viewAsUsername && listView !== 'general';

  const editing = eventFormTarget && eventFormTarget !== 'new' ? eventFormTarget : null;

  return (
    <div className="p-4 md:p-6 w-full min-w-0 max-w-full box-border">
      <div className="bg-white rounded-xl shadow-md border border-gray-200 w-full min-w-0 overflow-x-auto">
        <div className="flex items-center justify-between px-4 py-3 border-b border-gray-200 bg-gray-50 gap-2 flex-wrap">
          {viewAsUsername ? (
            <>
              <h1 className="text-lg font-semibold text-gray-900 flex-1 min-w-0">
                Events visible by user <span className="text-pink-600">{viewAsUsername}</span>
              </h1>
              <button
                type="button"
                onClick={handleBackFromViewAsUser}
                className="px-4 py-2 rounded-lg text-sm font-medium bg-red-600 text-white hover:bg-red-700 transition-colors shrink-0"
              >
                Back to Super Admin page
              </button>
            </>
          ) : (
            <>
              <h1 className="text-lg font-semibold text-gray-900">Events Archive</h1>
              {isSuperAdmin && (
                <div className="mx-auto flex flex-wrap items-center gap-2" role="group" aria-label="Events list">
                  {LIST_VIEWS.map(({ view, label, hint }) => (
                    <button
                      key={view}
                      type="button"
                      onClick={() => handleSelectListView(view)}
                      aria-pressed={listView === view}
                      title={hint}
                      className={`px-4 py-1.5 rounded-lg border text-sm font-medium transition-colors ${
                        listView === view
                          ? 'border-teal-600 bg-teal-600 text-white'
                          : 'border-gray-300 bg-white text-gray-700 hover:bg-gray-100'
                      }`}
                    >
                      {label}
                      {view === 'pending' && pendingCount > 0 ? ` (${pendingCount})` : ''}
                    </button>
                  ))}
                </div>
              )}
            </>
          )}
          <a
            href={closeHref}
            className="p-1.5 rounded-lg text-gray-500 hover:bg-gray-200 hover:text-gray-700 transition-colors shrink-0 ml-auto"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </a>
        </div>

        <div className="p-4 min-w-0">
          {loading && <p className="text-sm text-gray-500 mb-2">Loading events...</p>}
          {error && <p className="text-sm text-red-600 mb-2">{error}</p>}

          <NewsTopicBar
            topics={topicsForTopicBar}
            activeTopic={activeTopic}
            onTopicSelect={setActiveTopic}
            onAddNewTopic={handleOpenTopicModal}
            onAddTopic={handleOpenAddTopicModal}
            isExpanded={isExpanded}
            onExpandReduce={() => {
              setIsExpanded((e) => {
                const next = !e;
                if (typeof window !== 'undefined') {
                  window.dispatchEvent(new CustomEvent(ADMIN_OGP_EXPAND_EVENT, { detail: { expanded: next } }));
                }
                return next;
              });
            }}
            onOpenTopicSort={() => setShowTopicSortModal(true)}
            topicNamesCreatedByNormalUsers={topicNamesCreatedByNormalUsers}
            userInsertedTopics={userInsertedTopics}
            allTopicLabel={viewAsUsername ? 'All' : 'All defaults'}
            showSuperAdminAllButton={isSuperAdmin && !viewAsUsername}
            hideUserInsertedDropdown={!!viewAsUsername}
            disableTopicManagement={!!viewAsUsername}
            defaultTopicNames={EVENT_TYPES}
          />

          <NewTopicModal
            isOpen={showNewTopicModal}
            onClose={() => {
              setShowNewTopicModal(false);
              setTopicModalEditing(null);
              setTopicModalEditingId(null);
            }}
            onSave={handleSaveTopic}
            editingTopic={topicModalEditing}
            onDelete={topicModalEditingId ? handleDeleteTopic : undefined}
            existingTopics={topics}
          />

          <NewsTopicSortModal
            isOpen={showTopicSortModal}
            onClose={() => setShowTopicSortModal(false)}
            topics={topicsForSortModal}
            savedHiddenTopics={hiddenTopics}
            onSave={async (ordered, _genreOrder, hidden) => {
              await saveTopicOrder(ordered, undefined, hidden);
            }}
            isSuperAdmin={isSuperAdmin}
            onAfterDeleteOgNews={refresh}
            apiBase={EVENTS_API_BASE}
          />

          {eventFormTarget && (
            <div
              className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4"
              {...backdropClose(() => setEventFormTarget(null))}
              role="dialog"
              aria-modal="true"
              aria-labelledby="event-modal-title"
            >
              <div
                className="bg-white rounded-xl shadow-xl max-w-4xl w-full max-h-[90vh] overflow-y-auto"
                onClick={(e) => e.stopPropagation()}
                onKeyDown={(e) => e.key === 'Escape' && setEventFormTarget(null)}
              >
                <div className="flex justify-between items-center p-4 border-b border-gray-200 sticky top-0 bg-white rounded-t-xl z-10">
                  <h2 id="event-modal-title" className="text-lg font-semibold text-gray-900">
                    {editing ? 'Edit event' : 'Add event'}
                  </h2>
                  <button
                    type="button"
                    onClick={() => setEventFormTarget(null)}
                    className="p-1 rounded-lg text-gray-500 hover:bg-gray-100 hover:text-gray-700 transition-colors"
                    aria-label="Close"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>
                <div className="p-6">
                  <EventForm
                    key={editing?.id ?? 'new'}
                    eventTypes={eventTypeOptions}
                    defaultEventType={isAggregateTopic(activeTopic) ? null : activeTopic}
                    initialValues={
                      editing
                        ? {
                            topic: editing.topic ?? null,
                            title: editing.title,
                            subtitle: editing.description,
                            media: editing.image,
                            url: editing.url,
                            siteName: editing.siteName ?? null,
                            type: editing.type ?? null,
                            visibility: editing.visibility,
                            event: editing.event ?? null,
                          }
                        : null
                    }
                    submitLabel={editing ? 'Save changes' : 'Save'}
                    onSubmit={handleSubmitEvent}
                    onCancel={() => setEventFormTarget(null)}
                  />
                </div>
              </div>
            </div>
          )}

          <NewsArticlesList
            apiBase={EVENTS_API_BASE}
            pasted={pastedArticles}
            activeTopic={activeTopic}
            topics={topics}
            onRemovePasted={isGlobalListView ? handleRemoveFromGlobalList : logError(removePastedArticle)}
            removeConfirmCopy={
              isGlobalListView
                ? {
                    title:
                      listView === 'pending' ? 'Remove from pending Global' : 'Remove from Global Events',
                    message:
                      "The event stays in the General List. If it was shared by a user, its author won't be able to share it on Movesbook again.",
                  }
                : null
            }
            canDeleteOgp={true}
            currentUserId={viewAsUsername && viewAsUserId ? viewAsUserId : adminUser.id}
            currentUserCountry={viewAsUsername ? viewAsUserCountry : null}
            onUpdatePastedSettings={logError(updatePastedArticleSettings)}
            onUpdatePastedTopic={logError(updatePastedArticleTopic)}
            onEditPasted={viewAsUsername ? undefined : (a) => setEventFormTarget(a)}
            onAddClick={viewAsUsername ? undefined : () => setEventFormTarget('new')}
            addButtonDisabled={isAggregateTopic(activeTopic)}
            adminContext={true}
            isSuperAdmin={isSuperAdmin}
            topicNamesCreatedByNormalUsers={topicNamesCreatedByNormalUsers}
            userInsertedTopics={userInsertedTopics}
            onSuperAdminViewAsUser={viewAsUsername ? undefined : handleSuperAdminViewAsUser}
            hideCreatorUsernameInHeading={!!viewAsUsername}
            showOnlyMyOgNewsLabelUsername={viewAsUsername}
            viewerScopedOgpList={!!viewAsUsername}
            ogpNewsGroups={ogpNewsGroups}
            onSaveOgpNewsGroup={viewAsUsername ? undefined : saveOgpNewsGroup}
            onCreateTopic={viewAsUsername ? undefined : addTopic}
            onRemoveOgpNewsGroup={
              viewAsUsername
                ? undefined
                : isGlobalListView
                  ? handleRemoveFromGlobalList
                  : removeOgpNewsGroup
            }
            onUpdateOgpNewsGroup={viewAsUsername ? undefined : updateOgpNewsGroup}
            onUpdateOgpNewsGroupSettings={viewAsUsername ? undefined : updateOgpNewsGroupSettings}
            superAdminReadOnlyOgpActions={!!viewAsUsername}
            onOgpRestored={viewAsUsername ? undefined : () => void refresh()}
            showGlobalNewsButton={isSuperAdmin && !viewAsUsername}
            onToggleGlobalNews={isSuperAdmin && !viewAsUsername ? handleGlobeClick : undefined}
            globalNewsOnly={isGlobalListView && listView === 'global'}
            pendingGlobalOnly={isGlobalListView && listView === 'pending'}
          />
        </div>
      </div>
    </div>
  );
}
