'use client';

import { useEffect, useState } from 'react';
import { Mail, User, X } from 'lucide-react';
import ProfileReferencesReadOnly from '@/components/admin/ProfileReferencesReadOnly';

type VisitorPayload = {
  kind: string;
  displayName: string;
  photoUrl: string | null;
  allowVisitors: { profile: boolean; biography: boolean; mail: boolean };
  profile:
    | {
        mode: 'person';
        username: string;
        firstName: string;
        surname: string;
        email: string;
        country: string | null;
        city: string;
        zipCode: string;
        phone: string;
        gender: string | null;
        birthDay: string;
        birthMonth: string;
        birthYear: string;
        userType: string;
        occupation: string;
        skills: string;
        employer: string;
      }
    | {
        mode: 'entity';
        username: string;
        officialName: string;
        email: string;
        country: string | null;
        city: string;
        zipCode: string;
        phone: string;
        telegram: string;
      }
    | null;
  references: { title: string; html: string; level: string | null } | null;
  mail: { to: string } | null;
};

type Mode = 'profile' | 'biography' | 'mail';

function Field({ label, value }: { label: string; value?: string | null }) {
  return (
    <div className="grid grid-cols-[120px_1fr] items-center gap-2">
      <div className="text-sm text-slate-600">{label}</div>
      <div className="rounded border border-slate-200 bg-slate-50 px-2 py-1.5 text-sm text-slate-800">
        {value?.trim() || '—'}
      </div>
    </div>
  );
}

export default function ShowcaseVisitorModal({
  userId,
  entityId,
  mode,
  onClose,
}: {
  userId: string;
  entityId?: string | null;
  mode: Mode;
  onClose: () => void;
}) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [data, setData] = useState<VisitorPayload | null>(null);
  const [mailSubject, setMailSubject] = useState('');
  const [mailBody, setMailBody] = useState('');
  const [mailHint, setMailHint] = useState('');

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      setError('');
      try {
        const qs = entityId ? `?entityId=${encodeURIComponent(entityId)}` : '';
        const res = await fetch(`/api/public/showcase/visitor/${encodeURIComponent(userId)}${qs}`);
        const json = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(json.error || 'Failed to load');
        if (!cancelled) setData(json as VisitorPayload);
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : 'Failed to load');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [userId, entityId]);

  function openMailClient() {
    const to = data?.mail?.to?.trim();
    if (!to) {
      setMailHint('No email address is available for this user.');
      return;
    }
    const href = `mailto:${encodeURIComponent(to)}?subject=${encodeURIComponent(mailSubject)}&body=${encodeURIComponent(mailBody)}`;
    window.location.href = href;
    setMailHint('Opening your mail client…');
  }

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/50 p-4">
      <div className="max-h-[90vh] w-full max-w-3xl overflow-auto rounded-xl bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 bg-purple-700 px-4 py-3 text-white">
          <div className="font-semibold">
            {mode === 'profile'
              ? 'Members Profile | Version settings'
              : mode === 'biography'
                ? data?.references?.title || 'References'
                : 'Send a mail message'}
            {mode !== 'mail' ? (
              <span className="ml-2 text-xs text-yellow-200">(only view)</span>
            ) : null}
          </div>
          <button type="button" onClick={onClose} className="rounded p-1 hover:bg-white/10" aria-label="Close">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="p-4">
          {loading ? <p className="text-sm text-slate-500">Loading…</p> : null}
          {error ? <p className="text-sm text-red-700">{error}</p> : null}

          {!loading && !error && data && mode === 'profile' && data.profile ? (
            <div className="grid gap-4 md:grid-cols-[140px_1fr]">
              <div className="flex flex-col items-center gap-2">
                <div className="flex h-24 w-24 items-center justify-center overflow-hidden border border-slate-200 bg-slate-100">
                  {data.photoUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={data.photoUrl} alt="" className="h-full w-full object-cover" />
                  ) : (
                    <User className="h-10 w-10 text-slate-400" />
                  )}
                </div>
                <div className="text-center text-sm text-slate-600">{data.displayName}</div>
              </div>
              <div className="space-y-2">
                {data.profile.mode === 'person' ? (
                  <>
                    <Field label="Username*" value={data.profile.username} />
                    <Field label="Name" value={data.profile.firstName} />
                    <Field label="Surname" value={data.profile.surname} />
                    <Field label="Email*" value={data.profile.email} />
                    <Field label="Country" value={data.profile.country} />
                    <Field label="City" value={data.profile.city} />
                    <Field label="Zip Code" value={data.profile.zipCode} />
                    <Field label="Phone/cell" value={data.profile.phone} />
                    <Field label="Gender*" value={data.profile.gender} />
                    <Field
                      label="Birthday"
                      value={[data.profile.birthDay, data.profile.birthMonth, data.profile.birthYear]
                        .filter(Boolean)
                        .join(' / ')}
                    />
                    <Field label="User Type*" value={data.profile.userType} />
                    <Field label="Occupation" value={data.profile.occupation} />
                    <Field label="Skills" value={data.profile.skills} />
                    <Field label="Employer" value={data.profile.employer} />
                  </>
                ) : (
                  <>
                    <Field label="Username*" value={data.profile.username} />
                    <Field label="Official name" value={data.profile.officialName} />
                    <Field label="Email*" value={data.profile.email} />
                    <Field label="Country" value={data.profile.country} />
                    <Field label="City / Location" value={data.profile.city} />
                    <Field label="Zip Code" value={data.profile.zipCode} />
                    <Field label="Phone/cell" value={data.profile.phone} />
                    <Field label="Telegram" value={data.profile.telegram} />
                  </>
                )}
              </div>
            </div>
          ) : null}

          {!loading && !error && data && mode === 'biography' && data.references ? (
            <div>
              <div className="mb-2 rounded bg-[#efe7b3] border border-[#c9bd7a] px-4 py-2 text-sm font-semibold">
                {data.references.title}
              </div>
              <p className="mb-3 text-xs text-slate-500">(only view — editable by the profile owner)</p>
              <ProfileReferencesReadOnly
                referencesHtml={data.references.html}
                referencesLevel={data.references.level}
                emptyMessage="No references have been added yet."
              />
            </div>
          ) : null}

          {!loading && !error && data && mode === 'mail' ? (
            <div className="space-y-3">
              <div className="grid grid-cols-[100px_1fr] items-center gap-2">
                <span className="text-sm text-slate-600">To</span>
                <input
                  readOnly
                  value={data.mail?.to || ''}
                  className="rounded border border-slate-200 bg-slate-50 px-3 py-2 text-sm"
                />
              </div>
              <div className="grid grid-cols-[100px_1fr] items-center gap-2">
                <span className="text-sm text-slate-600">Subject</span>
                <input
                  value={mailSubject}
                  onChange={(e) => setMailSubject(e.target.value)}
                  className="rounded border border-slate-200 px-3 py-2 text-sm"
                  placeholder="Subject"
                />
              </div>
              <div className="grid grid-cols-[100px_1fr] items-start gap-2">
                <span className="pt-2 text-sm text-slate-600">Message</span>
                <textarea
                  value={mailBody}
                  onChange={(e) => setMailBody(e.target.value)}
                  rows={8}
                  className="rounded border border-slate-200 px-3 py-2 text-sm"
                  placeholder="Write your message…"
                />
              </div>
              {mailHint ? <p className="text-xs text-slate-500">{mailHint}</p> : null}
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-lg border border-slate-200 px-4 py-2 text-sm"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={openMailClient}
                  className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white"
                >
                  <Mail className="h-4 w-4" />
                  Send mail
                </button>
              </div>
            </div>
          ) : null}

          {!loading && !error && data && mode === 'profile' && !data.profile ? (
            <p className="text-sm text-slate-500">Profile view is not enabled for this user.</p>
          ) : null}
          {!loading && !error && data && mode === 'biography' && !data.references ? (
            <p className="text-sm text-slate-500">References view is not enabled for this user.</p>
          ) : null}
        </div>
      </div>
    </div>
  );
}
