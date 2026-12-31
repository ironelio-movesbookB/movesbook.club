'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { useNewsData } from '@/hooks/useNewsData';
import { useAuth } from '@/hooks/useAuth';
import NewsTopicBar, { type NewsTopic, ALL_TOPICS } from '@/app/news/components/NewsTopicBar';
import NewTopicModal from '@/app/news/components/NewTopicModal';
import NewsTopicSortModal from '@/app/news/components/NewsTopicSortModal';
import NewsArticlesList, { type ArticlePasted } from '@/app/news/components/NewsArticlesList';
import EventForm, { type EventFormSubmit } from '@/components/events/EventForm';
import { EVENTS_API_BASE, EVENT_TYPES } from '@/constants/events.constants';
import { backdropClose } from '@/lib/ui/backdropClose';

/**
 * Events Archive for a logged-in club / team / coach account (opened from "+" in EXTERNAL EVENTS).
 * Same list / topics / groups / settings as the super admin Events Archive, using the user's own
 * token. "Share on Movesbook" asks the super admin to put an event in Global.
 */
export default function EventsArchivePanel({ onClose }: { onClose: () => void }) {
  const { user } = useAuth();
  const {
    topics,
    customTopics,
    topicNamesCreatedBySuperAdmin,
    pastedArticles,
    ogpNewsGroups,
    loading,
    error,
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
    patchOgpMovesbookShare,
  } = useNewsData({ apiBase: EVENTS_API_BASE, defaultTopics: EVENT_TYPES });

  const [activeTopic, setActiveTopic] = useState<NewsTopic | null>(null);
  const prevLoading = useRef(true);
  /** null = closed; 'new' = create; ArticlePasted = edit that event. */
  const [eventFormTarget, setEventFormTarget] = useState<'new' | ArticlePasted | null>(null);
  const [showNewTopicModal, setShowNewTopicModal] = useState(false);
  const [showTopicSortModal, setShowTopicSortModal] = useState(false);
  const [topicModalEditing, setTopicModalEditing] = useState<string | null>(null);
  const [topicModalEditingId, setTopicModalEditingId] = useState<string | null>(null);
  const [isExpanded, setIsExpanded] = useState(false);

  const visibleTopics = useMemo(() => topics.filter((t) => !hiddenTopics.includes(t)), [topics, hiddenTopics]);

  // After loading, select the first type of event (so "Add" is enabled right away).
  useEffect(() => {
    if (prevLoading.current && !loading) setActiveTopic(visibleTopics[0] ?? ALL_TOPICS);
    prevLoading.current = loading;
  }, [loading, visibleTopics]);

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

  const closeTopicModal = useCallback(() => {
    setShowNewTopicModal(false);
    setTopicModalEditing(null);
    setTopicModalEditingId(null);
  }, []);

  const handleSaveTopic = useCallback(
    async (name: string) => {
      if (topicModalEditingId) {
        await updateTopic(topicModalEditingId, name);
        if (activeTopic === topicModalEditing) setActiveTopic(name);
      } else {
        await addTopic(name);
        setActiveTopic(name);
      }
      closeTopicModal();
    },
    [topicModalEditingId, topicModalEditing, activeTopic, updateTopic, addTopic, closeTopicModal],
  );

  const handleDeleteTopic = useCallback(async () => {
    if (!topicModalEditingId) return;
    await deleteTopic(topicModalEditingId);
    if (activeTopic === topicModalEditing) {
      setActiveTopic(topics.find((t) => t !== topicModalEditing) ?? ALL_TOPICS);
    }
    closeTopicModal();
  }, [topicModalEditingId, topicModalEditing, activeTopic, topics, deleteTopic, closeTopicModal]);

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

  /** Create or update an event. Errors propagate so the form can show them. */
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
        if (activeTopic !== ALL_TOPICS && activeTopic !== data.topic) setActiveTopic(data.topic);
      }
      setEventFormTarget(null);
    },
    [eventFormTarget, updatePastedArticle, updatePastedArticleTopic, addPastedArticle, activeTopic],
  );

  const editing = eventFormTarget && eventFormTarget !== 'new' ? eventFormTarget : null;

  return (
    <div className="flex min-w-0 flex-col">
      <div className="flex items-center justify-between gap-2 border-b border-gray-200 bg-gray-50 px-4 py-3">
        <h2 className="text-lg font-semibold text-gray-900">Events Archive</h2>
        <button
          type="button"
          onClick={onClose}
          className="ml-auto shrink-0 rounded-lg p-1.5 text-gray-500 transition-colors hover:bg-gray-200 hover:text-gray-700"
          aria-label="Close"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <div className="min-w-0 p-4">
        {loading && <p className="mb-2 text-sm text-gray-500">Loading events...</p>}
        {error && <p className="mb-2 text-sm text-red-600">{error}</p>}

        <NewsTopicBar
          topics={visibleTopics}
          activeTopic={activeTopic}
          onTopicSelect={setActiveTopic}
          onAddNewTopic={handleOpenTopicModal}
          onAddTopic={handleOpenAddTopicModal}
          isExpanded={isExpanded}
          onExpandReduce={() => setIsExpanded((e) => !e)}
          onOpenTopicSort={() => setShowTopicSortModal(true)}
          topicNamesCreatedBySuperAdmin={topicNamesCreatedBySuperAdmin}
          defaultTopicNames={EVENT_TYPES}
        />

        <NewTopicModal
          isOpen={showNewTopicModal}
          onClose={closeTopicModal}
          onSave={handleSaveTopic}
          editingTopic={topicModalEditing}
          onDelete={topicModalEditingId ? handleDeleteTopic : undefined}
          existingTopics={topics}
        />

        <NewsTopicSortModal
          isOpen={showTopicSortModal}
          onClose={() => setShowTopicSortModal(false)}
          topics={topics}
          savedHiddenTopics={hiddenTopics}
          onSave={async (ordered, _genreOrder, hidden) => {
            await saveTopicOrder(ordered, undefined, hidden);
          }}
          apiBase={EVENTS_API_BASE}
        />

        {eventFormTarget && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
            {...backdropClose(() => setEventFormTarget(null))}
            role="dialog"
            aria-modal="true"
            aria-labelledby="club-event-modal-title"
          >
            <div
              className="max-h-[90vh] w-full max-w-4xl overflow-y-auto rounded-xl bg-white shadow-xl"
              onClick={(e) => e.stopPropagation()}
              onKeyDown={(e) => e.key === 'Escape' && setEventFormTarget(null)}
            >
              <div className="sticky top-0 z-10 flex items-center justify-between rounded-t-xl border-b border-gray-200 bg-white p-4">
                <h2 id="club-event-modal-title" className="text-lg font-semibold text-gray-900">
                  {editing ? 'Edit event' : 'Add event'}
                </h2>
                <button
                  type="button"
                  onClick={() => setEventFormTarget(null)}
                  className="rounded-lg p-1 text-gray-500 transition-colors hover:bg-gray-100 hover:text-gray-700"
                  aria-label="Close"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
              <div className="p-6">
                <EventForm
                  key={editing?.id ?? 'new'}
                  eventTypes={topics}
                  defaultEventType={activeTopic === ALL_TOPICS ? null : activeTopic}
                  defaultCountry={user?.country ?? null}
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
          onRemovePasted={logError(removePastedArticle)}
          canDeleteOgp={false}
          currentUserId={user?.id ?? null}
          currentUserCountry={user?.country ?? null}
          onUpdatePastedSettings={logError(updatePastedArticleSettings)}
          onUpdatePastedTopic={logError(updatePastedArticleTopic)}
          onEditPasted={(a) => setEventFormTarget(a)}
          onAddClick={() => setEventFormTarget('new')}
          addButtonDisabled={!activeTopic || activeTopic === ALL_TOPICS}
          ogpNewsGroups={ogpNewsGroups}
          onSaveOgpNewsGroup={saveOgpNewsGroup}
          onCreateTopic={addTopic}
          onRemoveOgpNewsGroup={removeOgpNewsGroup}
          onUpdateOgpNewsGroup={updateOgpNewsGroup}
          onUpdateOgpNewsGroupSettings={updateOgpNewsGroupSettings}
          hideDeletedFilter
          movesbookShareFor="own"
          onMovesbookShareChange={patchOgpMovesbookShare}
        />
      </div>
    </div>
  );
}
