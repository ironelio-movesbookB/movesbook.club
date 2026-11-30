'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  type MemberAutofillDocKey,
  type MemberAutofillSettings,
} from '@/lib/club/memberAutofill.shared';

type PaymentOption = { value: string; label: string };

type Loaded = {
  org: { id: string; name: string; kind: string };
  settings: MemberAutofillSettings;
  paymentOptions: PaymentOption[];
  clubDefaultPayments: string[];
};

type DocState = Partial<Record<MemberAutofillDocKey, string | { front?: string; back?: string }>>;

function StatusDot({ filled }: { filled: boolean }) {
  return (
    <span
      className={`inline-block h-2.5 w-2.5 shrink-0 rounded-full ${
        filled ? 'bg-green-500' : 'bg-red-500'
      }`}
      aria-hidden
    />
  );
}

function SectionCard({
  title,
  filled,
  children,
}: {
  title: string;
  filled: boolean;
  children: React.ReactNode;
}) {
  return (
    <section className="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm">
      <div className="flex items-center gap-2 bg-slate-800 px-3 py-2 text-sm font-semibold text-white">
        <StatusDot filled={filled} />
        <span>{title}</span>
      </div>
      <div className="space-y-3 p-3 sm:p-4">{children}</div>
    </section>
  );
}

function Field({
  label,
  children,
  required,
}: {
  label: string;
  children: React.ReactNode;
  required?: boolean;
}) {
  return (
    <label className="block text-sm">
      <span className="mb-1 block font-semibold text-gray-800">
        {label}
        {required ? <span className="text-red-600"> *</span> : null}
      </span>
      {children}
    </label>
  );
}

const inputClass =
  'w-full rounded-lg border border-gray-400 bg-[#fffde7] px-3 py-2.5 text-base text-gray-900 focus:border-blue-600 focus:outline-none focus:ring-1 focus:ring-blue-600';

export default function MemberAutofillPublicPage({ orgId }: { orgId: string }) {
  const [data, setData] = useState<Loaded | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [doneMessage, setDoneMessage] = useState('');

  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [firstName, setFirstName] = useState('');
  const [surname, setSurname] = useState('');
  const [gender, setGender] = useState('');
  const [nationality, setNationality] = useState('');
  /** Full phone as typed (prefix + national number). Split only on submit. */
  const [phone, setPhone] = useState('');
  const [privacyDataTreatments, setPrivacyDataTreatments] = useState(false);
  const [privacyThirdParty, setPrivacyThirdParty] = useState(false);
  const [paymentMethods, setPaymentMethods] = useState<string[]>([]);
  const [documents, setDocuments] = useState<DocState>({});
  const [uploadingKey, setUploadingKey] = useState('');

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');
    fetch(`/api/public/member-autofill/${encodeURIComponent(orgId)}`)
      .then(async (res) => {
        const json = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(json.error || 'Not found');
        return json as Loaded;
      })
      .then((payload) => {
        if (cancelled) return;
        setData(payload);
        if (payload.clubDefaultPayments?.length) {
          setPaymentMethods(payload.clubDefaultPayments.slice(0, 5));
        }
      })
      .catch((e) => {
        if (!cancelled) setError(e instanceof Error ? e.message : 'Failed to load');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [orgId]);

  const personalFilled = Boolean(
    username.trim() &&
      email.trim() &&
      password.trim().length >= 6 &&
      firstName.trim() &&
      surname.trim() &&
      gender &&
      nationality.trim() &&
      phone.trim().replace(/\s+/g, '').length >= 6,
  );
  const privacyFilled = privacyDataTreatments;
  const paymentsFilled = paymentMethods.length > 0;

  const docsOk = useMemo(() => {
    if (!data?.settings.enableDocuments) return true;
    for (const doc of data.settings.documents) {
      if (!doc.enabled || !doc.mandatory) continue;
      const val = documents[doc.key];
      if (doc.key === 'identityDocument' || doc.key === 'residencePermit') {
        const sides =
          typeof val === 'object' && val ? (val as { front?: string; back?: string }) : null;
        if (!sides?.front?.trim() || !sides?.back?.trim()) return false;
        continue;
      }
      if (typeof val !== 'string' || !val.trim()) return false;
    }
    return true;
  }, [data, documents]);

  const canConfirm = personalFilled && privacyFilled && paymentsFilled && docsOk && !submitting;

  function splitPhone(raw: string): { phonePrefix: string; phoneNumber: string } {
    const cleaned = raw.trim().replace(/[\s()-]/g, '');
    const match = cleaned.match(/^(\+\d{1,4})(.*)$/);
    if (match) {
      return {
        phonePrefix: match[1],
        phoneNumber: match[2].replace(/\D/g, '') || match[2],
      };
    }
    return { phonePrefix: '+39', phoneNumber: cleaned.replace(/\D/g, '') || cleaned };
  }

  const uploadFile = async (key: MemberAutofillDocKey, file: File, side?: 'front' | 'back') => {
    setUploadingKey(side ? `${key}-${side}` : key);
    setError('');
    try {
      const form = new FormData();
      form.append('file', file);
      const res = await fetch(`/api/public/member-autofill/${encodeURIComponent(orgId)}/upload`, {
        method: 'POST',
        body: form,
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || 'Upload failed');
      const url = String(json.url || '');
      setDocuments((prev) => {
        if (key === 'identityDocument' || key === 'residencePermit') {
          const cur =
            typeof prev[key] === 'object' && prev[key] ? (prev[key] as { front?: string; back?: string }) : {};
          return {
            ...prev,
            [key]: { ...cur, [side || 'front']: url },
          };
        }
        return { ...prev, [key]: url };
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Upload failed');
    } finally {
      setUploadingKey('');
    }
  };

  const togglePayment = (value: string) => {
    setPaymentMethods((prev) => {
      if (prev.includes(value)) return prev.filter((v) => v !== value);
      if (prev.length >= 5) return prev;
      return [...prev, value];
    });
  };

  const submit = async () => {
    if (!canConfirm) return;
    setSubmitting(true);
    setError('');
    try {
      const { phonePrefix, phoneNumber } = splitPhone(phone);
      if (!phoneNumber) {
        setError('Phone is mandatory');
        setSubmitting(false);
        return;
      }
      const res = await fetch(`/api/public/member-autofill/${encodeURIComponent(orgId)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username,
          email,
          password,
          firstName,
          surname,
          gender,
          nationality,
          phonePrefix,
          phoneNumber,
          privacyDataTreatments,
          privacyThirdParty,
          paymentMethods,
          documents,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || 'Submit failed');
      setDoneMessage(
        typeof json.message === 'string'
          ? json.message
          : 'Profile submitted successfully.',
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Submit failed');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 p-6 text-sm text-gray-600">
        Loading…
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 p-6">
        <p className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {error}
        </p>
      </div>
    );
  }

  if (!data) return null;

  if (doneMessage) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-gradient-to-b from-sky-50 to-white p-6">
        <div className="w-full max-w-md rounded-2xl border border-emerald-200 bg-white p-6 text-center shadow-sm">
          <h1 className="text-xl font-bold text-emerald-800">Thank you</h1>
          <p className="mt-3 text-sm text-gray-700">{doneMessage}</p>
          <p className="mt-2 text-xs text-gray-500">{data.org.name}</p>
        </div>
      </div>
    );
  }

  const enabledDocs = data.settings.enableDocuments
    ? data.settings.documents.filter((d) => d.enabled)
    : [];

  return (
    <div className="min-h-screen bg-gradient-to-b from-sky-50 to-white pb-28">
      <header className="sticky top-0 z-20 border-b border-sky-100 bg-white/95 px-4 py-3 backdrop-blur">
        <p className="text-xs font-semibold uppercase tracking-wide text-sky-700">
          Autofill member profile
        </p>
        <h1 className="text-lg font-bold text-slate-900" translate="no">
          {data.org.name}
        </h1>
        {data.settings.displayText ? (
          <p className="mt-1 text-sm text-slate-600">{data.settings.displayText}</p>
        ) : null}
      </header>

      <main className="mx-auto flex w-full max-w-lg flex-col gap-4 px-3 py-4 sm:px-4">
        <SectionCard title="Personal data" filled={personalFilled}>
          <Field label="Username" required>
            <input className={inputClass} value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" />
          </Field>
          <Field label="Mail" required>
            <input className={inputClass} type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
          </Field>
          <Field label="Password" required>
            <input className={inputClass} type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" />
          </Field>
          <Field label="Name" required>
            <input className={inputClass} value={firstName} onChange={(e) => setFirstName(e.target.value)} autoComplete="given-name" />
          </Field>
          <Field label="Surname" required>
            <input className={inputClass} value={surname} onChange={(e) => setSurname(e.target.value)} autoComplete="family-name" />
          </Field>
          <Field label="Gender" required>
            <select className={inputClass} value={gender} onChange={(e) => setGender(e.target.value)}>
              <option value="">Select…</option>
              <option value="Male">Male</option>
              <option value="Female">Female</option>
              <option value="Other">Other</option>
            </select>
          </Field>
          <Field label="Nationality" required>
            <input className={inputClass} value={nationality} onChange={(e) => setNationality(e.target.value)} />
          </Field>
          <Field label="Phone" required>
            <input
              className={inputClass}
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              onInput={(e) => setPhone((e.target as HTMLInputElement).value)}
              inputMode="tel"
              autoComplete="tel"
              placeholder="+39 333 1234567"
            />
          </Field>
        </SectionCard>

        <SectionCard title="Privacy" filled={privacyFilled}>
          <label className="flex items-start gap-2 text-sm text-gray-800">
            <input
              type="checkbox"
              className="mt-1"
              checked={privacyDataTreatments}
              onChange={(e) => setPrivacyDataTreatments(e.target.checked)}
            />
            <span>User authorizes data treatments *</span>
          </label>
          <label className="flex items-start gap-2 text-sm text-gray-800">
            <input
              type="checkbox"
              className="mt-1"
              checked={privacyThirdParty}
              onChange={(e) => setPrivacyThirdParty(e.target.checked)}
            />
            <span>User authorizes Club&apos;s admin to furnish personal data to third party firms</span>
          </label>
        </SectionCard>

        <SectionCard title="Type of payments" filled={paymentsFilled}>
          <p className="text-xs text-gray-500">Select up to 5 payment types you accept. *</p>
          <p className="text-xs font-semibold text-gray-700">Selected: {paymentMethods.length}/5</p>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {data.paymentOptions.map((opt) => (
              <label key={opt.value} className="flex items-center gap-2 text-sm text-gray-800">
                <input
                  type="checkbox"
                  checked={paymentMethods.includes(opt.value)}
                  onChange={() => togglePayment(opt.value)}
                />
                <span>{opt.label}</span>
              </label>
            ))}
          </div>
        </SectionCard>

        {enabledDocs.length > 0 ? (
          <SectionCard title="Documents requested" filled={docsOk}>
            <ul className="space-y-4">
              {enabledDocs.map((doc) => {
                const isSides = doc.key === 'identityDocument' || doc.key === 'residencePermit';
                const current = documents[doc.key];
                return (
                  <li key={doc.key} className="rounded-lg border border-gray-200 bg-slate-50 p-3">
                    <p className="text-sm font-semibold text-gray-900">
                      {doc.label}
                      {doc.mandatory ? <span className="text-red-600"> *</span> : null}
                    </p>
                    {isSides ? (
                      <div className="mt-2 grid gap-2 sm:grid-cols-2">
                        {(['front', 'back'] as const).map((side) => (
                          <div key={side}>
                            <p className="mb-1 text-xs capitalize text-gray-600">{side}</p>
                            <input
                              type="file"
                              accept="image/*,application/pdf"
                              className="block w-full text-xs"
                              disabled={Boolean(uploadingKey)}
                              onChange={(e) => {
                                const f = e.target.files?.[0];
                                if (f) void uploadFile(doc.key, f, side);
                              }}
                            />
                            {typeof current === 'object' && current?.[side] ? (
                              <p className="mt-1 truncate text-[11px] text-emerald-700">Uploaded</p>
                            ) : null}
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="mt-2">
                        <input
                          type="file"
                          accept="image/*,application/pdf"
                          className="block w-full text-xs"
                          disabled={Boolean(uploadingKey)}
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) void uploadFile(doc.key, f);
                          }}
                        />
                        {typeof current === 'string' && current ? (
                          <p className="mt-1 truncate text-[11px] text-emerald-700">Uploaded</p>
                        ) : null}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
            {uploadingKey ? (
              <p className="text-xs text-sky-700">Uploading…</p>
            ) : null}
          </SectionCard>
        ) : null}

        {error ? (
          <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
            {error}
          </p>
        ) : null}
      </main>

      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-gray-200 bg-white/95 p-3 backdrop-blur">
        <div className="mx-auto flex w-full max-w-lg flex-col gap-1">
          {!canConfirm ? (
            <p className="text-center text-[11px] text-gray-500">
              Fill mandatory fields
              {data.settings.enableDocuments ? ' and mandatory documents' : ''} to enable Confirm.
            </p>
          ) : null}
          <button
            type="button"
            disabled={!canConfirm}
            onClick={() => void submit()}
            className="w-full rounded-xl bg-blue-700 py-3 text-base font-bold text-white shadow hover:bg-blue-800 disabled:cursor-not-allowed disabled:bg-gray-300"
          >
            {submitting ? 'Sending…' : 'Confirm'}
          </button>
        </div>
      </div>
    </div>
  );
}
