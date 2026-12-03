'use client';

import Link from 'next/link';
import { useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  ImagePlus,
  Trash2,
  X,
} from 'lucide-react';
import ImageLightbox from '@/components/common/ImageLightbox';
import { CheckRow, SectionCard } from '@/components/club/memberProfile/FormBits';
import PromocodeConfirmModal from '@/components/promocodes/PromocodeConfirmModal';
import RichTextEditor from '@/components/shared/RichTextEditor';
import type { ClubMemberScopedData, MemberProfileBundle } from '@/lib/club/memberProfileTypes';
import { getAuthHeaders, withSelectedClubId } from '@/lib/club/servicePurchasesClient';
import { MAX_SUPPORT_IMAGES } from '@/lib/messages/supportImages';
import { sanitizeRichHtml } from '@/lib/sanitizeRichHtml';
import { hasRichTextContent, richTextToPlainText } from '@/utils/richTextTranslation';

type ComposerImage = { id: string; url: string; preview: string };

type Props = {
  data: MemberProfileBundle;
  club: ClubMemberScopedData;
  setClub: (
    next: ClubMemberScopedData | ((prev: ClubMemberScopedData) => ClubMemberScopedData),
  ) => void;
  readOnlyClub: boolean;
  saving: boolean;
  message: string;
  setMessage: (msg: string) => void;
  onChange: (next: MemberProfileBundle) => void;
  onReload: () => void;
  onSaveVisibility: () => void;
};

const fieldClass =
  'w-full border border-slate-800 rounded px-2 py-1.5 text-sm bg-white text-black placeholder:text-slate-500';

/** Poster identity for optimistic notes (must be the logged-in user, not the member profile). */
function getSessionAuthor(): { label: string; image: string | null } {
  if (typeof window === 'undefined') return { label: 'You', image: null };
  try {
    const raw = localStorage.getItem('user');
    if (!raw) return { label: 'You', image: null };
    const u = JSON.parse(raw) as {
      username?: string;
      name?: string;
      image?: string | null;
    };
    const label = String(u.username || u.name || 'You').trim() || 'You';
    return { label, image: u.image ?? null };
  } catch {
    return { label: 'You', image: null };
  }
}

export default function CoachNotesPanel({
  data,
  club,
  setClub,
  readOnlyClub,
  saving,
  message,
  setMessage,
  onChange,
  onReload,
  onSaveVisibility,
}: Props) {
  const isAdmin = data.viewer.isClubAdmin;
  const isMember = data.viewer.isSelf;
  const canPost = isAdmin && !readOnlyClub;
  const canMemberReply = isMember && club.visibility.notesCoachComments;

  const [searchInput, setSearchInput] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize] = useState(5);

  const [composerObject, setComposerObject] = useState('');
  const [composerBody, setComposerBody] = useState('');
  const [composerImages, setComposerImages] = useState<ComposerImage[]>([]);
  const [composerEnableFrom, setComposerEnableFrom] = useState('');
  const [composerEnableTo, setComposerEnableTo] = useState('');
  const [composerShowAtLogin, setComposerShowAtLogin] = useState(false);
  const [composerShowAtLogout, setComposerShowAtLogout] = useState(false);
  /** When set, the composer updates this reflection instead of creating a new one. */
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [uploadingImages, setUploadingImages] = useState(false);
  const [posting, setPosting] = useState(false);

  const clearComposer = () => {
    setEditingNoteId(null);
    setComposerObject('');
    setComposerBody('');
    setComposerImages([]);
    setComposerEnableFrom('');
    setComposerEnableTo('');
    setComposerShowAtLogin(false);
    setComposerShowAtLogout(false);
  };

  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [replySendingId, setReplySendingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [confirmAction, setConfirmAction] = useState<
    { type: 'delete'; noteId: string } | { type: 'reset' } | null
  >(null);
  const [pictureLightbox, setPictureLightbox] = useState<{ urls: string[]; index: number } | null>(
    null,
  );

  const composerFileInputRef = useRef<HTMLInputElement>(null);

  const notes = data.coachNotes;

  const startEditReflection = (note: MemberProfileBundle['coachNotes'][number]) => {
    setEditingNoteId(note.id);
    setComposerObject(note.title || '');
    setComposerBody(note.body || '');
    setComposerImages(
      (note.imageUrls || []).map((url, index) => ({
        id: `edit-${note.id}-${index}`,
        url,
        preview: url,
      })),
    );
    setComposerEnableFrom(note.enableFrom || '');
    setComposerEnableTo(note.enableTo || '');
    setComposerShowAtLogin(Boolean(note.showAtLogin));
    setComposerShowAtLogout(Boolean(note.showAtLogout));
    setMessage('Editing this reflection — update the form and click Save.');
  };

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return notes;
    return notes.filter(
      (n) =>
        n.title.toLowerCase().includes(q) ||
        richTextToPlainText(n.body).toLowerCase().includes(q) ||
        n.authorLabel.toLowerCase().includes(q),
    );
  }, [notes, searchQuery]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const pageItems = filtered.slice((page - 1) * pageSize, page * pageSize);

  const canReplyToNote = () => isAdmin || canMemberReply;

  const resetCoachNotes = async () => {
    setPosting(true);
    try {
      const res = await fetch(
        withSelectedClubId(
          `/api/clubs/${encodeURIComponent(data.clubId)}/members/${encodeURIComponent(data.memberId)}/notes?resetKind=coach`,
        ),
        { method: 'DELETE', headers: getAuthHeaders() },
      );
      if (!res.ok) throw new Error('Reset failed');
      setMessage('Coach notes reset.');
      setReplyDrafts({});
      onReload();
    } catch (e: unknown) {
      setMessage(e instanceof Error ? e.message : 'Reset failed');
    } finally {
      setPosting(false);
    }
  };

  const deleteReflection = async (noteId: string) => {
    setDeletingId(noteId);
    try {
      const res = await fetch(
        withSelectedClubId(
          `/api/clubs/${encodeURIComponent(data.clubId)}/members/${encodeURIComponent(data.memberId)}/notes?noteId=${encodeURIComponent(noteId)}`,
        ),
        { method: 'DELETE', headers: getAuthHeaders() },
      );
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || 'Delete failed');

      const remaining = data.coachNotes.filter((n) => n.id !== noteId);
      onChange({ ...data, coachNotes: remaining });
      if (editingNoteId === noteId) clearComposer();
      setReplyDrafts((prev) => {
        const next = { ...prev };
        delete next[noteId];
        return next;
      });
      const remainingFiltered = filtered.filter((n) => n.id !== noteId).length;
      setPage((p) => Math.min(p, Math.max(1, Math.ceil(remainingFiltered / pageSize))));
      setMessage('Reflection deleted.');
    } catch (e: unknown) {
      setMessage(e instanceof Error ? e.message : 'Delete failed');
    } finally {
      setDeletingId(null);
    }
  };

  const handleComposerImagesSelected = async (files: FileList | null) => {
    if (!files?.length) return;
    const remaining = MAX_SUPPORT_IMAGES - composerImages.length;
    if (remaining <= 0) return;

    setUploadingImages(true);
    try {
      for (const file of Array.from(files).slice(0, remaining)) {
        const formData = new FormData();
        formData.append('file', file);
        const token = typeof window !== 'undefined' ? localStorage.getItem('token') : null;
        const res = await fetch('/api/messages/support/upload-image', {
          method: 'POST',
          headers: token ? { Authorization: `Bearer ${token}` } : undefined,
          body: formData,
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok || !json.path) {
          setMessage('Picture upload failed.');
          break;
        }
        const url = String(json.path);
        setComposerImages((prev) => [
          ...prev,
          { id: `${Date.now()}-${Math.random()}`, url, preview: url },
        ]);
      }
    } finally {
      setUploadingImages(false);
      if (composerFileInputRef.current) composerFileInputRef.current.value = '';
    }
  };

  const postReflection = async () => {
    if (!hasRichTextContent(composerBody) && !/<img\b/i.test(composerBody)) {
      setMessage('Enter a message.');
      return;
    }
    setPosting(true);
    const title = composerObject.trim();
    const body = composerBody.trim();
    const imageUrls = composerImages.map((img) => img.url);
    const enableFrom = composerEnableFrom;
    const enableTo = composerEnableTo;
    const showAtLogin = composerShowAtLogin;
    const showAtLogout = composerShowAtLogout;
    const visibleToMember = Boolean(club.visibility.notesCoach);
    const commentsEnabled = club.visibility.notesCoachComments;
    const editingId = editingNoteId;
    try {
      const res = await fetch(
        withSelectedClubId(
          `/api/clubs/${encodeURIComponent(data.clubId)}/members/${encodeURIComponent(data.memberId)}/notes`,
        ),
        {
          method: editingId ? 'PATCH' : 'POST',
          headers: { ...getAuthHeaders(), 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ...(editingId ? { noteId: editingId } : { kind: 'coach' }),
            title,
            body,
            visibleToMember,
            commentsEnabled,
            imageUrls,
            enableFrom: enableFrom || null,
            enableTo: enableTo || null,
            showAtLogin,
            showAtLogout,
          }),
        },
      );
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(json.error || (editingId ? 'Failed to save' : 'Failed to post'));
      }

      if (editingId) {
        onChange({
          ...data,
          coachNotes: data.coachNotes.map((n) =>
            n.id === editingId
              ? {
                  ...n,
                  title,
                  body,
                  visibleToMember,
                  commentsEnabled,
                  imageUrls,
                  enableFrom,
                  enableTo,
                  showAtLogin,
                  showAtLogout,
                }
              : n,
          ),
        });
        clearComposer();
        setMessage('Reflection updated.');
      } else {
        const noteId = String(json.note?.id || `local-${Date.now()}`);
        const author = getSessionAuthor();

        onChange({
          ...data,
          coachNotes: [
            {
              id: noteId,
              title,
              body,
              createdAt: new Date().toISOString(),
              authorLabel: author.label,
              authorImage: author.image,
              visibleToMember,
              commentsEnabled,
              imageUrls,
              enableFrom,
              enableTo,
              showAtLogin,
              showAtLogout,
              replies: [],
            },
            ...data.coachNotes,
          ],
        });

        clearComposer();
        setMessage('Reflection posted.');
      }
    } catch (e: unknown) {
      setMessage(e instanceof Error ? e.message : editingId ? 'Failed to save' : 'Failed to post');
    } finally {
      setPosting(false);
    }
  };

  const postReply = async (noteId: string) => {
    const body = (replyDrafts[noteId] || '').trim();
    if (!body) return;
    setReplySendingId(noteId);
    try {
      const res = await fetch(
        withSelectedClubId(
          `/api/clubs/${encodeURIComponent(data.clubId)}/members/${encodeURIComponent(data.memberId)}/notes`,
        ),
        {
          method: 'POST',
          headers: { ...getAuthHeaders(), 'Content-Type': 'application/json' },
          body: JSON.stringify({
            kind: 'coach',
            body,
            parentId: noteId,
          }),
        },
      );
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || 'Failed to reply');

      const replyId = String(json.note?.id || `local-${Date.now()}`);
      const author = getSessionAuthor();

      // Patch local notes — avoid full profile reload / tab remount flash.
      onChange({
        ...data,
        coachNotes: data.coachNotes.map((n) =>
          n.id === noteId
            ? {
                ...n,
                replies: [
                  {
                    id: replyId,
                    body,
                    createdAt: new Date().toISOString(),
                    authorLabel: author.label,
                  },
                  ...n.replies,
                ],
              }
            : n,
        ),
      });
      setReplyDrafts((prev) => ({ ...prev, [noteId]: '' }));
      setMessage('Reply posted.');
    } catch (e: unknown) {
      setMessage(e instanceof Error ? e.message : 'Failed to reply');
    } finally {
      setReplySendingId(null);
    }
  };

  return (
    <div>
      {isAdmin ? (
        <SectionCard title="Coach notes visibility" tone="purple">
          <p className="mb-3 text-xs text-slate-600">
            Admin/Coach posts reflections here from{' '}
            <span className="font-medium">
              Club management → Administration → Archives → Archive of Members
            </span>
            : open the member profile, then this tab. When the first checkbox is on (and saved),
            the member sees all reflections in their Coach notes tab; when off, none.
            Login/Logout popup settings work separately.
          </p>
          <CheckRow
            label="Coach reflections visible to the member"
            checked={club.visibility.notesCoach}
            disabled={readOnlyClub}
            onChange={(v) =>
              setClub((c) => ({
                ...c,
                visibility: { ...c.visibility, notesCoach: v, notesCoachComments: v ? c.visibility.notesCoachComments : false },
              }))
            }
          />
          <CheckRow
            label="Comments available to the member"
            checked={club.visibility.notesCoachComments}
            disabled={readOnlyClub || !club.visibility.notesCoach}
            onChange={(v) =>
              setClub((c) => ({
                ...c,
                visibility: { ...c.visibility, notesCoachComments: v },
              }))
            }
          />
          <div className="mt-3 flex flex-wrap items-center gap-3">
            {!readOnlyClub ? (
              <button
                type="button"
                disabled={saving}
                onClick={onSaveVisibility}
                className="rounded bg-red-700 px-4 py-2 text-sm font-semibold text-white hover:bg-red-800 disabled:opacity-50"
              >
                {saving ? 'Saving…' : 'Save visibility'}
              </button>
            ) : null}
            <Link
              href="/assistance/feedback?tab=support"
              className="text-sm font-medium text-blue-800 underline"
              target="_blank"
            >
              Open Feedbacks reference
            </Link>
            <button
              type="button"
              className="text-sm text-red-700 underline"
              disabled={posting}
              onClick={() => setConfirmAction({ type: 'reset' })}
            >
              Reset coach notes and replies
            </button>
          </div>
          {message ? <p className="mt-2 text-sm text-gray-700">{message}</p> : null}
        </SectionCard>
      ) : message ? (
        <p className="mb-3 text-sm text-gray-700">{message}</p>
      ) : null}

      <div
        className={`mt-4 grid grid-cols-1 divide-y lg:divide-y-0 lg:divide-x divide-slate-200 border border-slate-200 rounded-lg overflow-hidden bg-white ${
          canPost ? 'lg:grid-cols-2' : ''
        }`}
      >
        <div className="flex flex-col min-h-[360px] max-h-[70vh] lg:max-h-[640px] overflow-hidden">
          <div className="px-3 py-2 border-b border-slate-200 bg-slate-50">
            <div className="font-semibold text-slate-800 text-base">
              {isAdmin ? 'Coach reflections' : 'Reflections from your coach'}
            </div>
            <div className="mt-2 flex flex-wrap gap-2 items-center text-xs">
              <input
                type="search"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    setSearchQuery(searchInput);
                    setPage(1);
                  }
                }}
                className="border border-slate-800 rounded px-2 py-1 text-xs bg-white flex-1 min-w-[120px]"
                placeholder="Title, message…"
              />
              <button
                type="button"
                onClick={() => {
                  setSearchQuery(searchInput);
                  setPage(1);
                }}
                className="px-2 py-1 rounded font-medium bg-[#c43c54] text-white"
              >
                Search
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-2">
            {notes.length === 0 ? (
              <p className="text-sm text-slate-500 p-2">No coach reflections yet.</p>
            ) : pageItems.length === 0 ? (
              <p className="text-sm text-slate-500 p-2">No matches.</p>
            ) : (
              <ul className="space-y-3">
                {pageItems.map((item) => {
                  const showReplyBox = canReplyToNote();
                  const draft = replyDrafts[item.id] || '';
                  const sending = replySendingId === item.id;
                  return (
                    <li key={item.id} className="border border-slate-200 rounded bg-white p-2">
                      <div className="flex gap-2">
                        {item.authorImage ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={item.authorImage}
                            alt=""
                            className="w-10 h-10 rounded object-cover shrink-0 bg-slate-200"
                          />
                        ) : (
                          <div className="w-10 h-10 rounded bg-slate-200 shrink-0" />
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="font-semibold text-slate-900 text-[13px] leading-snug bg-sky-50 border border-sky-100 px-1.5 py-0.5 inline-block max-w-full">
                            {item.title ? `< ${item.title} >` : '< Reflection >'}
                          </div>
                          <div
                            className="rich-text-editor mt-1 text-sm text-slate-800 [&_img]:max-w-full [&_img]:h-auto [&_a]:text-blue-600 [&_a]:underline"
                            dangerouslySetInnerHTML={{ __html: sanitizeRichHtml(item.body) }}
                          />
                          <div className="text-[11px] text-slate-500 mt-1">
                            Posted by{' '}
                            <span className="font-medium text-slate-700">{item.authorLabel}</span> —{' '}
                            {new Date(item.createdAt).toLocaleString()}
                          </div>
                          {item.showAtLogin || item.showAtLogout || item.enableFrom || item.enableTo ? (
                            <div className="mt-1 text-[11px] text-amber-800 bg-amber-50 border border-amber-100 px-1.5 py-0.5 inline-block">
                              Popup:{' '}
                              {[
                                item.showAtLogin ? 'Login' : null,
                                item.showAtLogout ? 'Logout' : null,
                              ]
                                .filter(Boolean)
                                .join(' / ') || '—'}
                              {item.enableFrom || item.enableTo
                                ? ` · ${item.enableFrom || '…'} → ${item.enableTo || '…'}`
                                : ''}
                            </div>
                          ) : null}
                        </div>
                        {canPost ? (
                          <div className="flex shrink-0 flex-col gap-1 self-start">
                            <button
                              type="button"
                              disabled={posting || uploadingImages}
                              onClick={() => startEditReflection(item)}
                              title="Edit reflection"
                              aria-label="Edit reflection"
                              className={`inline-flex items-center justify-center rounded border px-2 py-1 text-xs font-medium ${
                                editingNoteId === item.id
                                  ? 'border-sky-600 bg-sky-100 text-sky-900'
                                  : 'border-slate-300 text-slate-700 hover:bg-slate-50'
                              } disabled:opacity-50`}
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              disabled={deletingId === item.id}
                              onClick={() => setConfirmAction({ type: 'delete', noteId: item.id })}
                              title="Delete reflection"
                              aria-label="Delete reflection"
                              className="inline-flex items-center gap-1 rounded border border-red-200 px-2 py-1 text-xs font-medium text-red-700 hover:bg-red-50 disabled:opacity-50"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              {deletingId === item.id ? 'Deleting…' : 'Delete'}
                            </button>
                          </div>
                        ) : null}
                      </div>

                      {item.imageUrls.length > 0 ? (
                        <div className="mt-2 flex gap-1.5 flex-wrap">
                          {item.imageUrls.slice(0, MAX_SUPPORT_IMAGES).map((src, imgIdx) => (
                            <button
                              key={src}
                              type="button"
                              onClick={() =>
                                setPictureLightbox({ urls: item.imageUrls, index: imgIdx })
                              }
                              className="rounded border border-slate-200 overflow-hidden"
                            >
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img src={src} alt="" className="h-16 w-16 object-cover" />
                            </button>
                          ))}
                        </div>
                      ) : null}

                      {item.replies.length > 0 ? (
                        <ul className="mt-3 space-y-2 border-t border-slate-100 pt-2">
                          {item.replies.map((r) => (
                            <li
                              key={r.id}
                              className="rounded p-2 text-xs bg-slate-50 border border-slate-200 ml-2"
                            >
                              <span className="font-semibold text-slate-600">{r.authorLabel}</span>
                              <p className="mt-1 whitespace-pre-wrap text-slate-800">{r.body}</p>
                              <p className="text-[10px] text-slate-400 mt-1">
                                {new Date(r.createdAt).toLocaleString()}
                              </p>
                            </li>
                          ))}
                        </ul>
                      ) : null}

                      {showReplyBox ? (
                        <div className="mt-3 border-t border-slate-100 pt-2">
                          <textarea
                            value={draft}
                            onChange={(e) =>
                              setReplyDrafts((prev) => ({ ...prev, [item.id]: e.target.value }))
                            }
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
                                e.preventDefault();
                                if (!sending && draft.trim()) void postReply(item.id);
                              }
                            }}
                            rows={3}
                            placeholder="Reply… (Ctrl+Enter to send)"
                            className={`${fieldClass} text-xs py-1`}
                          />
                          <button
                            type="button"
                            disabled={sending || !draft.trim()}
                            onClick={() => void postReply(item.id)}
                            className="mt-2 text-sm font-medium text-[#c43c54] underline disabled:opacity-50"
                          >
                            {sending ? 'Sending…' : 'Reply'}
                          </button>
                        </div>
                      ) : isMember ? (
                        <p className="mt-2 text-xs text-slate-500">
                          Comments are not available for this reflection.
                        </p>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          {filtered.length > pageSize ? (
            <div className="border-t border-slate-200 px-2 py-2 flex items-center justify-between text-xs">
              <span>
                Page {page} / {totalPages}
              </span>
              <div className="flex gap-1">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="p-1 rounded border border-slate-300 disabled:opacity-40"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="p-1 rounded border border-slate-300 disabled:opacity-40"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          ) : null}
        </div>

        {canPost ? (
          <div className="flex flex-col min-h-[360px] overflow-y-auto bg-slate-50 p-4 text-black">
            <div className="relative flex justify-center mb-2">
              <div className="w-16 h-16 rounded-full bg-sky-100 border-2 border-sky-400 flex items-center justify-center">
                <ClipboardList className="w-8 h-8 text-sky-800" strokeWidth={1.75} />
              </div>
            </div>
            <div className="mb-3 text-center font-bold">
              {editingNoteId ? 'Edit coach reflection' : 'Post coach reflection'}
            </div>
            {editingNoteId ? (
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded border border-sky-200 bg-sky-50 px-2 py-1.5 text-xs text-sky-900">
                <span>Editing an existing reflection.</span>
                <button
                  type="button"
                  onClick={() => {
                    clearComposer();
                    setMessage('');
                  }}
                  className="font-medium underline"
                >
                  Cancel edit
                </button>
              </div>
            ) : null}

            <label className="block text-xs font-medium mb-1">Object</label>
            <input
              type="text"
              value={composerObject}
              onChange={(e) => setComposerObject(e.target.value)}
              placeholder="Object"
              className={`${fieldClass} mb-3`}
            />

            <label className="block text-xs font-medium mb-1">Message</label>
            <div className="mb-3">
              <RichTextEditor
                value={composerBody}
                onChange={setComposerBody}
                minHeight="160px"
                maxHeight="360px"
                showTestButton={false}
                showClearButton={false}
                enableImagePaste
                focusRingClass="focus:ring-2 focus:ring-sky-500"
                placeholder="Type here your reflection for this athlete… (HTML, paste or insert images)"
              />
            </div>

            <div className="mb-3 rounded border border-slate-300 bg-white p-3">
              <p className="mb-2 text-xs font-semibold text-slate-800">
                Popup display (login / logout)
              </p>
              <p className="mb-2 text-[11px] text-slate-600">
                Shown as a login/logout popup within this date range. This does not change
                “Coach reflections visible to the member” — the member&apos;s Coach notes tab
                follows that checkbox (and Save visibility).
              </p>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 mb-2">
                <label className="block text-xs">
                  <span className="mb-1 block font-medium">From</span>
                  <input
                    type="date"
                    value={composerEnableFrom}
                    onChange={(e) => setComposerEnableFrom(e.target.value)}
                    className={fieldClass}
                  />
                </label>
                <label className="block text-xs">
                  <span className="mb-1 block font-medium">Until to</span>
                  <input
                    type="date"
                    value={composerEnableTo}
                    onChange={(e) => setComposerEnableTo(e.target.value)}
                    className={fieldClass}
                  />
                </label>
              </div>
              <div className="flex flex-wrap gap-4 text-xs text-slate-800">
                <label className="inline-flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={composerShowAtLogin}
                    onChange={(e) => setComposerShowAtLogin(e.target.checked)}
                  />
                  Show at Login
                </label>
                <label className="inline-flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={composerShowAtLogout}
                    onChange={(e) => setComposerShowAtLogout(e.target.checked)}
                  />
                  Show at Logout
                </label>
              </div>
            </div>

            <div className="mb-4">
              <div className="flex flex-wrap items-center gap-2 mb-2">
                <button
                  type="button"
                  disabled={uploadingImages || composerImages.length >= MAX_SUPPORT_IMAGES}
                  onClick={() => composerFileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold border border-slate-400 rounded bg-white hover:bg-slate-100 disabled:opacity-50"
                >
                  <ImagePlus className="w-4 h-4" />
                  {uploadingImages ? 'Uploading…' : 'Add pictures'}
                </button>
                <span className="text-[11px] text-slate-600">
                  Up to 3 images (JPG, PNG, GIF, WebP) ({composerImages.length}/{MAX_SUPPORT_IMAGES})
                </span>
                <input
                  ref={composerFileInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/gif,image/webp"
                  multiple
                  className="hidden"
                  onChange={(e) => void handleComposerImagesSelected(e.target.files)}
                />
              </div>
              {composerImages.length > 0 ? (
                <div className="flex flex-wrap gap-2">
                  {composerImages.map((img) => (
                    <div
                      key={img.id}
                      className="relative h-20 w-20 rounded border border-slate-300 overflow-hidden bg-white"
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={img.preview || img.url} alt="" className="h-full w-full object-cover" />
                      <button
                        type="button"
                        onClick={() =>
                          setComposerImages((prev) => prev.filter((x) => x.id !== img.id))
                        }
                        className="absolute top-0.5 right-0.5 rounded-full bg-black/70 p-0.5 text-white"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              ) : null}
            </div>

            <button
              type="button"
              disabled={
                posting ||
                uploadingImages ||
                (!hasRichTextContent(composerBody) && !/<img\b/i.test(composerBody))
              }
              onClick={() => void postReflection()}
              className="w-full py-2.5 rounded font-semibold text-white bg-[#c43c54] hover:bg-[#a83249] disabled:opacity-50"
            >
              {posting
                ? editingNoteId
                  ? 'Saving…'
                  : 'Posting…'
                : editingNoteId
                  ? 'Save'
                  : 'Post'}
            </button>
          </div>
        ) : null}
      </div>

      <PromocodeConfirmModal
        open={confirmAction !== null}
        title={confirmAction?.type === 'reset' ? 'Reset coach notes' : 'Delete reflection'}
        message={
          confirmAction?.type === 'reset'
            ? 'Reset all coach reflections and member replies?'
            : 'Delete this coach reflection and its replies?'
        }
        confirmLabel={confirmAction?.type === 'reset' ? 'Reset' : 'Delete'}
        destructive
        loading={posting || deletingId !== null}
        onClose={() => setConfirmAction(null)}
        onConfirm={async () => {
          const action = confirmAction;
          if (!action) return;
          if (action.type === 'reset') await resetCoachNotes();
          else await deleteReflection(action.noteId);
          setConfirmAction(null);
        }}
      />

      {pictureLightbox ? (
        <ImageLightbox
          urls={pictureLightbox.urls}
          index={pictureLightbox.index}
          onIndexChange={(index) => setPictureLightbox((prev) => (prev ? { ...prev, index } : prev))}
          onClose={() => setPictureLightbox(null)}
        />
      ) : null}
    </div>
  );
}
