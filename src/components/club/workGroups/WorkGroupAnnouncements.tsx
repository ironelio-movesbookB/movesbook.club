'use client';

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Loader2, Paperclip, Send } from 'lucide-react';
import RichTextEditor from '@/components/shared/RichTextEditor';
import { clubApiFetch } from '@/lib/club/servicePurchasesClient';
import { useLanguage } from '@/contexts/LanguageContext';
import { formatSportText, translateSportLabel } from '@/lib/sport/sportI18n';
import { sanitizeRichHtml } from '@/lib/sanitizeRichHtml';
import {
  DEFAULT_ANNOUNCEMENT_AUTO_DELETE_DAYS,
  MAX_ANNOUNCEMENT_ATTACHMENT_BYTES,
  formatWorkGroupDate,
  type WorkGroupAnnouncement,
  type WorkGroupAnnouncementAutoDelete,
} from '@/lib/club/clubWorkGroup.constants';

type Props = { groupId: string; memberCount: number };

type Form = {
  title: string;
  message: string;
  sendMail: boolean;
  postToAccount: boolean;
  showAtLogin: boolean;
  enableFrom: string;
  enableTo: string;
};

const EMPTY: Form = {
  title: '',
  message: '',
  sendMail: true,
  postToAccount: true,
  showAtLogin: false,
  enableFrom: '',
  enableTo: '',
};

const inputClass = 'mt-1 w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900';

function readBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '');
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

function messageHasContent(html: string): boolean {
  return sanitizeRichHtml(html)
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .trim()
    .length > 0;
}

function announcementDisplayHtml(message: string): string {
  const cleaned = sanitizeRichHtml(message);
  if (/<[a-z][\s\S]*>/i.test(cleaned)) return cleaned;
  return cleaned
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/\n/g, '<br>');
}

function AnnouncementMessage({ message }: { message: string }) {
  const [expanded, setExpanded] = useState(false);
  const [overflows, setOverflows] = useState(false);
  const bodyRef = useRef<HTMLDivElement>(null);
  const html = announcementDisplayHtml(message);

  useLayoutEffect(() => {
    setExpanded(false);
  }, [message]);

  useLayoutEffect(() => {
    const el = bodyRef.current;
    if (!el) return;
    if (expanded) {
      setOverflows(true);
      return;
    }
    setOverflows(el.scrollHeight > el.clientHeight + 1);
  }, [html, expanded]);

  if (!messageHasContent(message)) return null;

  return (
    <div className="mt-1">
      <div
        ref={bodyRef}
        className={`text-sm text-gray-700 ${expanded ? '' : 'line-clamp-2'}`}
        translate="no"
        dangerouslySetInnerHTML={{ __html: html }}
      />
      {overflows || expanded ? (
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="mt-0.5 text-xs font-semibold text-violet-700 hover:underline"
        >
          {expanded ? 'See less' : 'See more'}
        </button>
      ) : null}
    </div>
  );
}

export default function WorkGroupAnnouncements({ groupId, memberCount }: Props) {
  const { t } = useLanguage();
  const [items, setItems] = useState<WorkGroupAnnouncement[]>([]);
  const [autoDelete, setAutoDelete] = useState<WorkGroupAnnouncementAutoDelete>({
    enabled: false,
    days: DEFAULT_ANNOUNCEMENT_AUTO_DELETE_DAYS,
  });
  const [autoDaysDraft, setAutoDaysDraft] = useState(String(DEFAULT_ANNOUNCEMENT_AUTO_DELETE_DAYS));
  const [savingAuto, setSavingAuto] = useState(false);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState<Form>(EMPTY);
  const [file, setFile] = useState<File | null>(null);
  const [fileKey, setFileKey] = useState(0);
  const [sending, setSending] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await clubApiFetch<{ items: WorkGroupAnnouncement[]; autoDelete: WorkGroupAnnouncementAutoDelete }>(
        `/api/club/work-groups/${encodeURIComponent(groupId)}/announcements`,
      );
      setItems(data.items);
      setAutoDelete(data.autoDelete ?? { enabled: false, days: DEFAULT_ANNOUNCEMENT_AUTO_DELETE_DAYS });
      setAutoDaysDraft(String(data.autoDelete?.days || DEFAULT_ANNOUNCEMENT_AUTO_DELETE_DAYS));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load');
    } finally {
      setLoading(false);
    }
  }, [groupId]);

  useEffect(() => {
    void load();
  }, [load]);

  const patch = (next: Partial<Form>) => setForm((f) => ({ ...f, ...next }));

  const saveAutoDelete = async (enabled: boolean, daysRaw: string) => {
    setSavingAuto(true);
    setError('');
    try {
      const days = Math.max(1, Math.min(3650, Number(daysRaw) || DEFAULT_ANNOUNCEMENT_AUTO_DELETE_DAYS));
      const data = await clubApiFetch<{
        autoDelete: WorkGroupAnnouncementAutoDelete;
        items: WorkGroupAnnouncement[];
      }>(`/api/club/work-groups/${encodeURIComponent(groupId)}/announcements`, {
        method: 'PATCH',
        body: JSON.stringify({ autoDeleteEnabled: enabled, autoDeleteDays: days }),
      });
      setAutoDelete(data.autoDelete);
      setAutoDaysDraft(String(data.autoDelete.days));
      setItems(data.items);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to save auto-delete');
    } finally {
      setSavingAuto(false);
    }
  };

  const removeOne = async (id: string) => {
    if (!window.confirm('Delete this announcement?')) return;
    setDeletingId(id);
    setError('');
    try {
      await clubApiFetch(`/api/club/work-groups/${encodeURIComponent(groupId)}/announcements/${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
      setItems((prev) => prev.filter((a) => a.id !== id));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to delete');
    } finally {
      setDeletingId(null);
    }
  };

  const send = async () => {
    setError('');
    setNotice('');
    if (!form.title.trim() || !messageHasContent(form.message)) {
      setError('Enter the title and the message');
      return;
    }
    if (!form.sendMail && !form.postToAccount) {
      setError('Choose to send the announcement by mail, post it in the member account, or both');
      return;
    }
    if (form.postToAccount && form.showAtLogin && (!form.enableFrom || !form.enableTo)) {
      setError('Enter the dates from and to for displaying the announcement at login');
      return;
    }
    if (file && file.size > MAX_ANNOUNCEMENT_ATTACHMENT_BYTES) {
      setError('The attachment cannot be larger than 2MB');
      return;
    }
    setSending(true);
    try {
      const attachment = file && form.sendMail ? { name: file.name, type: file.type, base64: await readBase64(file) } : null;
      const { announcement } = await clubApiFetch<{ announcement: WorkGroupAnnouncement & { mailFailed: number } }>(
        `/api/club/work-groups/${encodeURIComponent(groupId)}/announcements`,
        { method: 'POST', body: JSON.stringify({ ...form, attachment }) },
      );
      const parts: string[] = [];
      if (announcement.sendMail) parts.push(formatSportText(t, 'Emails sent: {0}', String(announcement.mailedCount)));
      if (announcement.postToAccount) parts.push(formatSportText(t, 'Posted in {0} member accounts', String(announcement.postedCount)));
      if (announcement.mailFailed > 0) parts.push(formatSportText(t, 'Emails not delivered: {0}', String(announcement.mailFailed)));
      setNotice(parts.join(' · '));
      setForm(EMPTY);
      setFile(null);
      setFileKey((k) => k + 1);
      void load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to send');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="space-y-4 rounded-lg bg-white p-6 shadow-sm">
        <p className="text-sm text-gray-600">
          Send an announcement to all the athletes of the group and to their parents by mail, and/or post it in their account.
        </p>
        {memberCount === 0 ? (
          <p className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-800">Add at least one athlete to the group first.</p>
        ) : null}
        <label className="block text-xs font-semibold text-gray-600">
          Announcement title <span>*</span>
          <input value={form.title} onChange={(e) => patch({ title: e.target.value })} className={inputClass} />
        </label>
        <div>
          <span className="block text-xs font-semibold text-gray-600">
            Message <span>*</span>
          </span>
          <p className="mt-0.5 text-[11px] text-gray-500">Type text or paste an HTML document.</p>
          <div className="mt-1">
            <RichTextEditor
              value={form.message}
              onChange={(html) => patch({ message: html })}
              minHeight="160px"
              maxHeight="360px"
              showTestButton={false}
              showClearButton={false}
              enableImagePaste
              focusRingClass="focus:ring-2 focus:ring-violet-600"
              placeholder="Write the announcement… (paste HTML or images)"
            />
          </div>
        </div>

        <div className="flex flex-wrap gap-6">
          <label className="flex items-center gap-2 text-sm text-gray-700">
            <input
              type="checkbox"
              checked={form.sendMail}
              onChange={(e) => patch({ sendMail: e.target.checked })}
              className="h-4 w-4 accent-violet-700"
            />
            Send by mail (athletes and parents)
          </label>
          <label className="flex items-center gap-2 text-sm text-gray-700">
            <input
              type="checkbox"
              checked={form.postToAccount}
              onChange={(e) => patch({ postToAccount: e.target.checked, showAtLogin: e.target.checked && form.showAtLogin })}
              className="h-4 w-4 accent-violet-700"
            />
            Post in the member account (Alert posted)
          </label>
        </div>

        {form.postToAccount ? (
          <div className="rounded-md border border-gray-200 bg-gray-50 p-3">
            <label className="flex items-center gap-2 text-sm text-gray-700">
              <input
                type="checkbox"
                checked={form.showAtLogin}
                onChange={(e) => patch({ showAtLogin: e.target.checked })}
                className="h-4 w-4 accent-violet-700"
              />
              Display at login
            </label>
            <div className="mt-2 grid grid-cols-1 gap-3 md:grid-cols-2">
              <label className="block text-xs font-semibold text-gray-600">
                Display from
                <input type="date" value={form.enableFrom} onChange={(e) => patch({ enableFrom: e.target.value })} className={inputClass} />
              </label>
              <label className="block text-xs font-semibold text-gray-600">
                Display to
                <input type="date" value={form.enableTo} onChange={(e) => patch({ enableTo: e.target.value })} className={inputClass} />
              </label>
            </div>
          </div>
        ) : null}

        {form.sendMail ? (
          <label className="block text-xs font-semibold text-gray-600">
            Attachment (max 2MB)
            <input
              key={fileKey}
              type="file"
              onChange={(e) => setFile(e.target.files?.[0] ?? null)}
              className="mt-1 block text-sm text-gray-700"
            />
          </label>
        ) : null}

        {error ? <p className="rounded border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{translateSportLabel(t, error)}</p> : null}
        {notice ? <p className="rounded border border-green-200 bg-green-50 px-3 py-2 text-sm text-green-800">{notice}</p> : null}

        <button
          type="button"
          onClick={() => void send()}
          disabled={sending || memberCount === 0}
          className="inline-flex items-center gap-2 rounded-md bg-violet-700 px-5 py-2 text-sm font-semibold text-white hover:bg-violet-800 disabled:opacity-50"
        >
          {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
          Send the announcement
        </button>
      </div>

      <div className="rounded-lg bg-white p-6 shadow-sm">
        <div className="mb-3 flex flex-wrap items-center gap-3">
          <h3 className="text-sm font-semibold text-gray-800">Announcements sent</h3>
          <label className="flex flex-wrap items-center gap-2 text-xs text-gray-700">
            <input
              type="checkbox"
              checked={autoDelete.enabled}
              disabled={savingAuto}
              onChange={(e) => void saveAutoDelete(e.target.checked, autoDaysDraft)}
              className="h-4 w-4 accent-violet-700"
            />
            <span>Remove announcements expired from more of</span>
            <input
              type="number"
              min={1}
              max={3650}
              value={autoDaysDraft}
              disabled={savingAuto}
              onChange={(e) => setAutoDaysDraft(e.target.value)}
              onBlur={() => {
                if (!autoDelete.enabled) return;
                if (String(autoDelete.days) === autoDaysDraft) return;
                void saveAutoDelete(true, autoDaysDraft);
              }}
              className="h-7 w-14 rounded border border-gray-300 px-1.5 text-center text-xs"
            />
            <span>days</span>
            {savingAuto ? <Loader2 className="h-3.5 w-3.5 animate-spin text-gray-400" /> : null}
          </label>
        </div>
        {loading ? (
          <p className="text-sm text-gray-500">Loading…</p>
        ) : items.length === 0 ? (
          <p className="text-sm text-gray-500">No announcements sent yet.</p>
        ) : (
          <ul className="divide-y divide-gray-100">
            {items.map((a) => (
              <li key={a.id} className="py-3">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <div className="flex flex-wrap items-baseline gap-2">
                    <span className="font-semibold text-gray-900" translate="no">
                      {a.title}
                    </span>
                    <button
                      type="button"
                      onClick={() => void removeOne(a.id)}
                      disabled={deletingId === a.id}
                      className="text-xs font-semibold text-red-600 hover:underline disabled:opacity-50"
                    >
                      {deletingId === a.id ? 'Deleting…' : 'Delete'}
                    </button>
                  </div>
                  <span className="text-xs text-gray-500">{formatWorkGroupDate(a.createdAt)}</span>
                </div>
                <AnnouncementMessage message={a.message} />
                <div className="mt-2 flex flex-wrap gap-2 text-[11px]">
                  {a.sendMail ? (
                    <span className="rounded-full bg-sky-50 px-2 py-0.5 text-sky-800">
                      {formatSportText(t, 'Emails sent: {0}', String(a.mailedCount))}
                    </span>
                  ) : null}
                  {a.postToAccount ? (
                    <span className="rounded-full bg-violet-50 px-2 py-0.5 text-violet-800">
                      {formatSportText(t, 'Posted in {0} member accounts', String(a.postedCount))}
                    </span>
                  ) : null}
                  {a.showAtLogin ? (
                    <span className="rounded-full bg-amber-50 px-2 py-0.5 text-amber-800">
                      {formatSportText(t, 'At login from {0} to {1}', formatWorkGroupDate(a.enableFrom), formatWorkGroupDate(a.enableTo))}
                    </span>
                  ) : null}
                  {a.attachmentName ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-gray-100 px-2 py-0.5 text-gray-700">
                      <Paperclip className="h-3 w-3" />
                      <span translate="no">{a.attachmentName}</span>
                    </span>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
