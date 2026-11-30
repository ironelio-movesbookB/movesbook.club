'use client';

import { useEffect, useState } from 'react';
import { ExternalLink, Globe, Link2, MapPin, Share2 } from 'lucide-react';
import { resolvePublicImageUrl } from '@/lib/profileImageUrl';
import type { PublicMemberContactsPayload } from '@/lib/club/memberProfileTypes';

function hrefForContactUrl(raw: string): string {
  const v = String(raw || '').trim();
  if (!v) return '#';
  if (/^(https?:|mailto:|tel:|sms:)/i.test(v)) return v;
  if (v.includes('@') && !v.includes(' ') && !/^www\./i.test(v)) {
    return `mailto:${v}`;
  }
  return `https://${v}`;
}

export default function SharedMemberContactsPage({ params }: { params: { id: string } }) {
  const [contact, setContact] = useState<PublicMemberContactsPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    fetch(`/api/members/${encodeURIComponent(params.id)}/public-contacts`)
      .then(async (res) => {
        const payload = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(typeof payload.error === 'string' ? payload.error : 'Not found');
        }
        return payload.contact as PublicMemberContactsPayload;
      })
      .then((data) => {
        if (!cancelled) setContact(data);
      })
      .catch((e) => {
        if (!cancelled) setError(e instanceof Error ? e.message : 'Failed to load contacts');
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
        Loading contacts…
      </div>
    );
  }

  if (error || !contact) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 p-6">
        <p className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {error || 'Contacts not found'}
        </p>
      </div>
    );
  }

  const avatarSrc = resolvePublicImageUrl(contact.image);

  return (
    <div className="min-h-screen bg-gradient-to-b from-sky-50 to-white px-4 py-10">
      <div className="mx-auto w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <p className="flex items-center justify-center gap-1.5 text-center text-xs font-semibold uppercase tracking-wide text-slate-500">
          <Share2 className="h-3.5 w-3.5" aria-hidden />
          Public contacts
        </p>

        <div className="mt-5 flex flex-col items-center text-center">
          <div className="flex h-20 w-20 items-center justify-center overflow-hidden rounded-full bg-gradient-to-br from-sky-500 to-blue-700 text-2xl font-bold text-white">
            {avatarSrc ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={avatarSrc} alt="" className="h-full w-full object-cover" />
            ) : (
              contact.displayName.charAt(0).toUpperCase()
            )}
          </div>
          <h1 className="mt-4 text-2xl font-bold text-slate-900" translate="no">
            {contact.displayName}
          </h1>
          <p className="mt-1 text-sm text-slate-600" translate="no">
            @{contact.username}
          </p>
        </div>

        {contact.links.length === 0 ? (
          <p className="mt-8 rounded-lg border border-amber-100 bg-amber-50 px-3 py-3 text-center text-sm text-amber-900">
            No public contact links are shared yet.
          </p>
        ) : (
          <ul className="mt-8 space-y-3 text-sm text-slate-800">
            {contact.links.map((link) => {
              const href = hrefForContactUrl(link.url);
              const Icon =
                link.key === 'googleMap' ? MapPin : link.key === 'myWebsite' || link.key === 'blogSite' ? Globe : Link2;
              return (
                <li
                  key={link.key}
                  className="rounded-lg border border-slate-100 bg-slate-50 px-3 py-2.5"
                >
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                    {link.label}
                  </p>
                  <a
                    href={href}
                    target="_blank"
                    rel="noreferrer"
                    className="mt-1 flex items-start gap-2 break-all text-sky-700 hover:underline"
                    translate="no"
                  >
                    <Icon className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" aria-hidden />
                    <span className="min-w-0 flex-1">{link.url}</span>
                    <ExternalLink className="mt-0.5 h-3.5 w-3.5 shrink-0 opacity-60" aria-hidden />
                  </a>
                </li>
              );
            })}
          </ul>
        )}

        <p className="mt-6 text-center text-[11px] text-slate-400">
          View only · Movesbook public contacts
        </p>
      </div>
    </div>
  );
}
