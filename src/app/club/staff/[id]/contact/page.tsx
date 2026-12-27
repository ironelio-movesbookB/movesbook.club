'use client';

import { useEffect, useState } from 'react';
import { Mail, Phone, User, Youtube } from 'lucide-react';
import { resolvePublicImageUrl } from '@/lib/profileImageUrl';

type StaffContact = {
  id: string;
  name: string;
  firstName: string | null;
  surname: string | null;
  email: string;
  username: string;
  image: string | null;
  staffTypeLabel: string;
  employmentAreas: string;
  phone: string;
  phonePrefix: string;
  telegramAccount: string | null;
  youtubeChannelUrl: string | null;
  country: string | null;
  clubName: string | null;
};

export default function ClubStaffContactPage({ params }: { params: { id: string } }) {
  const [contact, setContact] = useState<StaffContact | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    fetch(`/api/club/staff/${encodeURIComponent(params.id)}/contact`)
      .then(async (res) => {
        const payload = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(typeof payload.error === 'string' ? payload.error : 'Not found');
        }
        return payload.contact as StaffContact;
      })
      .then((data) => {
        if (!cancelled) setContact(data);
      })
      .catch((e) => {
        if (!cancelled) setError(e instanceof Error ? e.message : 'Failed to load contact');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [params.id]);

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 p-6 text-sm text-gray-500">
        Loading contact…
      </div>
    );
  }

  if (error || !contact) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 p-6">
        <p className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {error || 'Staff contact not found'}
        </p>
      </div>
    );
  }

  const avatarSrc = resolvePublicImageUrl(contact.image);
  const phone =
    [contact.phonePrefix, contact.phone].map((v) => String(v || '').trim()).filter(Boolean).join(' ') ||
    '';
  const displayName =
    contact.name ||
    [contact.firstName, contact.surname].filter(Boolean).join(' ').trim() ||
    contact.username;

  return (
    <div className="min-h-screen bg-gradient-to-b from-slate-100 to-white px-4 py-10">
      <div className="mx-auto w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <p className="text-center text-xs font-semibold uppercase tracking-wide text-slate-500">
          Staff contact
          {contact.clubName ? (
            <>
              {' · '}
              <span translate="no">{contact.clubName}</span>
            </>
          ) : null}
        </p>

        <div className="mt-5 flex flex-col items-center text-center">
          <div className="flex h-24 w-24 items-center justify-center overflow-hidden rounded-full bg-gradient-to-br from-sky-500 to-indigo-600 text-3xl font-bold text-white">
            {avatarSrc ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={avatarSrc} alt="" className="h-full w-full object-cover" />
            ) : (
              displayName.charAt(0).toUpperCase()
            )}
          </div>
          <h1 className="mt-4 text-2xl font-bold text-slate-900" translate="no">
            {displayName}
          </h1>
          <p className="mt-1 text-sm text-slate-600" translate="no">
            @{contact.username}
          </p>
          <span className="mt-3 inline-block rounded-full bg-sky-100 px-3 py-1 text-xs font-semibold text-sky-900">
            {contact.staffTypeLabel}
          </span>
          {contact.employmentAreas ? (
            <p className="mt-2 text-sm text-slate-600" translate="no">
              {contact.employmentAreas}
            </p>
          ) : null}
        </div>

        <ul className="mt-8 space-y-3 text-sm text-slate-800">
          {contact.email ? (
            <li className="flex items-center gap-3 rounded-lg border border-slate-100 bg-slate-50 px-3 py-2.5">
              <Mail className="h-4 w-4 shrink-0 text-slate-500" />
              <a href={`mailto:${contact.email}`} className="break-all text-sky-700 hover:underline" translate="no">
                {contact.email}
              </a>
            </li>
          ) : null}
          {phone ? (
            <li className="flex items-center gap-3 rounded-lg border border-slate-100 bg-slate-50 px-3 py-2.5">
              <Phone className="h-4 w-4 shrink-0 text-slate-500" />
              <a href={`tel:${phone.replace(/\s+/g, '')}`} className="text-sky-700 hover:underline" translate="no">
                {phone}
              </a>
            </li>
          ) : null}
          {contact.telegramAccount ? (
            <li className="flex items-center gap-3 rounded-lg border border-slate-100 bg-slate-50 px-3 py-2.5">
              <User className="h-4 w-4 shrink-0 text-slate-500" />
              <span translate="no">{contact.telegramAccount}</span>
            </li>
          ) : null}
          {contact.youtubeChannelUrl ? (
            <li className="flex items-center gap-3 rounded-lg border border-slate-100 bg-slate-50 px-3 py-2.5">
              <Youtube className="h-4 w-4 shrink-0 text-slate-500" />
              <a
                href={contact.youtubeChannelUrl}
                target="_blank"
                rel="noreferrer"
                className="break-all text-sky-700 hover:underline"
                translate="no"
              >
                {contact.youtubeChannelUrl}
              </a>
            </li>
          ) : null}
          {contact.country ? (
            <li className="rounded-lg border border-slate-100 bg-slate-50 px-3 py-2.5 text-slate-700" translate="no">
              {contact.country}
            </li>
          ) : null}
        </ul>

        <p className="mt-6 text-center text-[11px] text-slate-400">View only · Movesbook staff contact</p>
      </div>
    </div>
  );
}
