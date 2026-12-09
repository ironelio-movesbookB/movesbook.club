'use client';

import { Fragment, useEffect, useState, type ReactNode } from 'react';
import { BookOpen, Check, Copy, Pencil, X } from 'lucide-react';
import SubjectMetaForm, { type SubjectMetaValues } from '@/components/subjects/admin/SubjectMetaForm';
import { subjectAdminFetch } from '@/lib/subjects/subjectClient';
import { SUBJECT_CHAPTER_COLORS, type SubjectAdminRowDto } from '@/lib/subjects/subjectConstants';
import type { SubjectDetailDto } from '@/lib/subjects/subjectService';

export function SubjectModal({
  title,
  titleExtra,
  onClose,
  children,
  width = 'max-w-lg',
  headerClass = 'bg-white text-[#2b54c5] text-center',
}: {
  title: string;
  /** Second header line (e.g. the Subject title + sub-title). */
  titleExtra?: ReactNode;
  onClose: () => void;
  children: ReactNode;
  width?: string;
  headerClass?: string;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-[1000] flex items-start justify-center overflow-y-auto bg-black/50 p-4 pt-16"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div role="dialog" aria-modal="true" aria-label={title} className={`w-full ${width} overflow-hidden rounded-lg bg-[#e6e6e6] shadow-2xl`}>
        <div className={`relative px-10 py-3 text-lg ${headerClass}`}>
          {title}
          {titleExtra}
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="absolute right-3 top-1/2 -translate-y-1/2 rounded p-1 opacity-70 hover:opacity-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="p-4">{children}</div>
      </div>
    </div>
  );
}

/** Red message popup (PHP "The Subject added successfully."). */
export function SubjectNoticeModal({ text, onClose }: { text: string; onClose: () => void }) {
  useEffect(() => {
    const t = setTimeout(onClose, 3000);
    return () => clearTimeout(t);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-[1000] flex items-start justify-center bg-black/50 p-4 pt-24" onMouseDown={onClose}>
      <div className="relative w-full max-w-md rounded bg-white p-3 shadow-xl">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="absolute -right-3 -top-3 flex h-7 w-7 items-center justify-center rounded-full border-2 border-gray-700 bg-white"
        >
          <X className="h-4 w-4" />
        </button>
        <p className="rounded border border-red-900 bg-[#e05050] py-2 text-center text-sm font-bold text-gray-900">{text}</p>
      </div>
    </div>
  );
}

export function SubjectConfirmModal({
  text,
  onConfirm,
  onClose,
}: {
  text: string;
  onConfirm: () => Promise<void>;
  onClose: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  return (
    <SubjectModal title="Confirm" onClose={onClose} width="max-w-sm">
      <p className="text-center text-sm text-gray-800">{text}</p>
      {error ? <p className="mt-2 text-center text-sm text-red-700">{error}</p> : null}
      <div className="mt-4 flex justify-center gap-4">
        <button
          type="button"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            try {
              await onConfirm();
            } catch (e) {
              setError(e instanceof Error ? e.message : 'Operation failed');
              setBusy(false);
            }
          }}
          className="rounded bg-[#e53935] px-4 py-1.5 text-sm font-bold text-white hover:bg-red-700 disabled:opacity-60"
        >
          {busy ? 'Deleting…' : 'Delete'}
        </button>
        <button type="button" onClick={onClose} className="rounded bg-white px-4 py-1.5 text-sm hover:bg-gray-100">
          Cancel
        </button>
      </div>
    </SubjectModal>
  );
}

/** ⋮ → Edit: the parameters of the Subject (not the content). */
export function SubjectEditModal({
  subject,
  onClose,
  onSaved,
}: {
  subject: SubjectAdminRowDto;
  onClose: () => void;
  onSaved: () => void;
}) {
  const initial: SubjectMetaValues = {
    code: subject.code,
    pairs: subject.pairs,
    iconPath: subject.iconPath,
    picturePath: subject.picturePath,
    docType: subject.docType,
    url: subject.url,
    title: subject.title,
    subtitle: subject.subtitle,
  };
  return (
    <SubjectModal title="Edit Subject" onClose={onClose} width="max-w-3xl">
      <div className="rounded bg-white p-3">
        <SubjectMetaForm
          compact
          initial={initial}
          onCancel={onClose}
          onSubmit={async (values) => {
            await subjectAdminFetch(`/api/admin/subjects/items/${encodeURIComponent(subject.id)}`, { method: 'PUT', json: values });
            onSaved();
          }}
        />
      </div>
    </SubjectModal>
  );
}

type LinkedSubject = { id: string; code: string; title: string; subtitle: string };

/** 📖 under a URL: the Subjects linked to that page; each opens its full-page display in a new tab. */
function LinkedSubjectsList({ url, currentSubjectId }: { url: string; currentSubjectId: string }) {
  const [subjects, setSubjects] = useState<LinkedSubject[] | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    subjectAdminFetch<{ subjects: LinkedSubject[] }>(`/api/admin/subjects/linked?${new URLSearchParams({ url })}`)
      .then((d) => setSubjects(d.subjects))
      .catch((e) => setError(e.message));
  }, [url]);

  if (!subjects) return <p className="px-2 py-1 text-xs text-gray-500">{error || 'Loading…'}</p>;
  if (!subjects.length) {
    return <p className="px-2 py-1 text-xs text-gray-500">No Subjects saved for this page yet (press Save first).</p>;
  }
  return (
    <ul className="space-y-0.5 px-2 py-1">
      {subjects.map((f) => (
        <li key={f.id}>
          <a
            href={`/subjects/view/${encodeURIComponent(f.id)}`}
            target="_blank"
            rel="noopener noreferrer"
            className="text-xs text-blue-700 hover:underline"
          >
            <strong>{f.title || f.code}</strong>
            {f.subtitle ? ` - ${f.subtitle}` : ''}
          </a>
          {f.id === currentSubjectId ? <span className="ml-1 text-[11px] text-gray-500">(this Subject)</span> : null}
        </li>
      ))}
    </ul>
  );
}

/** "Movesbook Subject-related pages": the pages where this Subject is shown by "Subjects of the Page". */
export function SubjectPagesModal({ subjectId, onClose }: { subjectId: string; onClose: () => void }) {
  const [pages, setPages] = useState<string[] | null>(null);
  const [heading, setHeading] = useState<{ title: string; subtitle: string } | null>(null);
  const [editing, setEditing] = useState<number | null>(null);
  const [openList, setOpenList] = useState<number | null>(null);
  const [copied, setCopied] = useState<number | null>(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    subjectAdminFetch<{ subject: SubjectDetailDto }>(`/api/admin/subjects/items/${encodeURIComponent(subjectId)}`)
      .then((d) => {
        setPages(d.subject.pages.map((p) => p.url));
        setHeading({ title: d.subject.title || d.subject.code, subtitle: d.subject.subtitle });
      })
      .catch((e) => setError(e.message));
  }, [subjectId]);

  const copy = async (url: string, i: number) => {
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      // Fallback for http:// pages where the Clipboard API is unavailable.
      const ta = document.createElement('textarea');
      ta.value = url;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
    }
    setCopied(i);
    setTimeout(() => setCopied((c) => (c === i ? null : c)), 1500);
  };

  const save = async () => {
    if (!pages) return;
    setSaving(true);
    setError('');
    try {
      await subjectAdminFetch(`/api/admin/subjects/items/${encodeURIComponent(subjectId)}/pages`, {
        method: 'PUT',
        json: { pages: pages.map((p) => p.trim()).filter(Boolean) },
      });
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Save failed');
      setSaving(false);
    }
  };

  return (
    <SubjectModal
      title="Movesbook Subject-related pages"
      titleExtra={
        heading ? (
          <span className="block text-sm font-normal">
            <strong>{heading.title}</strong>
            {heading.subtitle ? ` - ${heading.subtitle}` : ''}
          </span>
        ) : null
      }
      onClose={onClose}
      width="max-w-3xl"
      headerClass="bg-[#0ea5e9] text-white text-center font-bold"
    >
      <div className="rounded bg-white p-3">
        {!pages ? (
          <p className="text-sm text-gray-500">{error || 'Loading…'}</p>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-gray-300 text-gray-800">
                <th className="px-2 py-2 text-center">URL</th>
                <th className="w-40 px-2 py-2 text-center">Actions</th>
              </tr>
            </thead>
            <tbody>
              {pages.length === 0 ? (
                <tr>
                  <td colSpan={2} className="px-2 py-3 text-center text-gray-500">No pages linked yet.</td>
                </tr>
              ) : null}
              {pages.map((url, i) => (
                <Fragment key={i}>
                <tr className="border-b border-gray-200">
                  <td className="px-2 py-1.5">
                    {editing === i ? (
                      <input
                        autoFocus
                        value={url}
                        placeholder="https://movesbook.eu/users/club_user_faccess"
                        onChange={(e) => setPages((p) => p!.map((x, j) => (j === i ? e.target.value : x)))}
                        onBlur={() => setEditing(null)}
                        onKeyDown={(e) => e.key === 'Enter' && setEditing(null)}
                        className="w-full rounded-sm border border-gray-300 px-2 py-1"
                      />
                    ) : (
                      <span className="break-all">{url || <em className="text-gray-400">empty</em>}</span>
                    )}
                  </td>
                  <td className="whitespace-nowrap px-2 py-1.5 text-center">
                    <button
                      type="button"
                      aria-label="Subjects linked to this URL"
                      title="Subjects linked to this URL"
                      aria-expanded={openList === i}
                      disabled={!url.trim()}
                      onClick={() => setOpenList((o) => (o === i ? null : i))}
                      className={`mr-1 rounded p-1 hover:bg-gray-100 disabled:opacity-40 ${openList === i ? 'bg-gray-200' : ''}`}
                    >
                      <BookOpen className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      aria-label="Copy url"
                      title={copied === i ? 'Copied!' : 'Copy URL'}
                      disabled={!url.trim()}
                      onClick={() => copy(url, i)}
                      className="mr-1 rounded p-1 hover:bg-gray-100 disabled:opacity-40"
                    >
                      {copied === i ? <Check className="h-4 w-4 text-green-700" /> : <Copy className="h-4 w-4" />}
                    </button>
                    <button
                      type="button"
                      aria-label="Edit url"
                      title="Edit URL"
                      onClick={() => setEditing(i)}
                      className="mr-1 rounded p-1 hover:bg-gray-100"
                    >
                      <Pencil className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      aria-label="Remove url"
                      title="Remove URL"
                      onClick={() => {
                        setPages((p) => p!.filter((_, j) => j !== i));
                        setEditing(null);
                        setOpenList(null);
                      }}
                      className="rounded bg-red-700 p-1 text-white hover:bg-red-800"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </td>
                </tr>
                {openList === i && url.trim() ? (
                  <tr className="border-b border-gray-200 bg-gray-50">
                    <td colSpan={2}>
                      <LinkedSubjectsList url={url} currentSubjectId={subjectId} />
                    </td>
                  </tr>
                ) : null}
                </Fragment>
              ))}
            </tbody>
          </table>
        )}
        <p className="mt-2 text-xs text-gray-500">
          Full URL or path of a Movesbook page, e.g. /users/club_user_faccess. The Subject is shown when a user presses
          “Subjects of the Page” on that page.
        </p>
        {error && pages ? <p className="mt-2 text-sm text-red-700">{error}</p> : null}
        <div className="mt-4 flex justify-end gap-4">
          <button
            type="button"
            disabled={!pages}
            onClick={() => {
              setPages((p) => [...(p ?? []), '']);
              setEditing(pages?.length ?? 0);
            }}
            className="rounded bg-gray-600 px-4 py-1.5 text-sm text-white hover:bg-gray-700"
          >
            Add a new page linked
          </button>
          <button
            type="button"
            disabled={!pages || saving}
            onClick={save}
            className="rounded bg-gray-600 px-4 py-1.5 text-sm text-white hover:bg-gray-700 disabled:opacity-60"
          >
            {saving ? 'Saving…' : 'Save'}
          </button>
        </div>
      </div>
    </SubjectModal>
  );
}

/** "Create Chapter": title + background/text color preset, inserted above the selected Subject. */
export function SubjectChapterModal({
  beforeSubjectId,
  onClose,
  onCreated,
}: {
  beforeSubjectId: string | null;
  onClose: () => void;
  onCreated: () => void;
}) {
  const [title, setTitle] = useState('');
  const [color, setColor] = useState(3);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const submit = async () => {
    if (!title.trim()) return setError('Type a title for the chapter');
    setSaving(true);
    try {
      const c = SUBJECT_CHAPTER_COLORS[color];
      await subjectAdminFetch('/api/admin/subjects/chapters', {
        method: 'POST',
        json: { title: title.trim(), bg: c.bg, fg: c.fg, beforeSubjectId },
      });
      onCreated();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Save failed');
      setSaving(false);
    }
  };

  return (
    <SubjectModal title="Create Chapter" onClose={onClose} headerClass="text-gray-700 text-center text-xl">
      <label htmlFor="subject-chapter-title" className="text-base text-gray-800">Chapter Title:</label>
      <input
        id="subject-chapter-title"
        autoFocus
        value={title}
        maxLength={255}
        onChange={(e) => setTitle(e.target.value)}
        className="mt-1 w-full rounded-sm border border-gray-200 bg-white px-2 py-1.5 text-sm"
      />
      <p className="mt-3 text-base text-gray-800">Choose Background Color:</p>
      <div className="mt-2 grid grid-cols-9 gap-2">
        {SUBJECT_CHAPTER_COLORS.map((c, i) => (
          <button
            key={c.bg + i}
            type="button"
            aria-label={`Color ${i + 1}`}
            aria-pressed={color === i}
            onClick={() => setColor(i)}
            style={{ backgroundColor: c.bg, color: c.fg }}
            className={`h-8 w-8 rounded-sm text-base font-bold ${color === i ? 'ring-2 ring-black ring-offset-1' : ''}`}
          >
            A
          </button>
        ))}
      </div>
      {error ? <p className="mt-2 text-sm text-red-700">{error}</p> : null}
      <div className="mt-5 flex justify-between px-12">
        <button
          type="button"
          onClick={submit}
          disabled={saving}
          className="rounded bg-white px-4 py-1.5 text-base hover:bg-gray-100 disabled:opacity-60"
        >
          Ok
        </button>
        <button type="button" onClick={onClose} className="rounded bg-white px-4 py-1.5 text-base hover:bg-gray-100">
          Cancel
        </button>
      </div>
    </SubjectModal>
  );
}
