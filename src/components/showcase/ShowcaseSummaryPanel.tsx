'use client';

import { useEffect, useState } from 'react';
import {
  BookOpen,
  Eye,
  ExternalLink,
  Mail,
  User,
  UserPlus,
  X,
} from 'lucide-react';
import { showcaseSportIcon, showcaseSportLabel } from '@/lib/showcase/showcaseSports';
import ShowcaseVisitorModal from '@/components/showcase/ShowcaseVisitorModal';
import ProfileReferencesReadOnly from '@/components/admin/ProfileReferencesReadOnly';

type SummaryPayload = {
  kind: string;
  displayName: string;
  username: string;
  fullName: string;
  photoUrl: string | null;
  country: string | null;
  locality: string | null;
  sport: string | null;
  linkUrl: string | null;
  allowVisitors: {
    profile: boolean;
    biography: boolean;
    friendship: boolean;
    mail: boolean;
  };
  referencesPreview: { title: string; html: string; level: string | null } | null;
};

type DetailMode = 'profile' | 'biography' | 'mail';

function ActionBtn({
  enabled,
  onClick,
  children,
}: {
  enabled: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      disabled={!enabled}
      onClick={onClick}
      className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
        enabled
          ? 'bg-slate-800 text-white hover:bg-slate-700'
          : 'cursor-not-allowed bg-slate-100 text-slate-400'
      }`}
    >
      {children}
    </button>
  );
}

function TextLink({
  enabled,
  onClick,
  children,
}: {
  enabled: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      disabled={!enabled}
      onClick={onClick}
      className={`text-sm font-medium transition ${
        enabled ? 'text-red-600 hover:text-red-700 hover:underline' : 'cursor-not-allowed text-slate-400'
      }`}
    >
      {children}
    </button>
  );
}

export default function ShowcaseSummaryPanel({
  userId,
  entityId,
  fallback,
  onClose,
}: {
  userId: string;
  entityId?: string | null;
  fallback?: {
    displayName?: string;
    photoUrl?: string | null;
    country?: string | null;
    locality?: string | null;
    sport?: string | null;
    linkUrl?: string | null;
    allowVisitors?: {
      profile?: boolean;
      biography?: boolean;
      mail?: boolean;
    };
  };
  onClose: () => void;
}) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [data, setData] = useState<SummaryPayload | null>(null);
  const [detail, setDetail] = useState<DetailMode | null>(null);
  const [showFullRefs, setShowFullRefs] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      setError('');
      try {
        const qs = entityId ? `?entityId=${encodeURIComponent(entityId)}` : '';
        const res = await fetch(
          `/api/public/showcase/visitor/${encodeURIComponent(userId)}${qs}`,
        );
        const json = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(json.error || 'Failed to load');
        if (!cancelled) {
          setData({
            kind: json.kind || 'athlete',
            displayName: json.displayName || fallback?.displayName || '',
            username: json.summary?.username || json.profile?.username || '',
            fullName:
              json.summary?.fullName ||
              (json.profile?.mode === 'person'
                ? [json.profile.firstName, json.profile.surname].filter(Boolean).join(' ')
                : json.profile?.officialName) ||
              json.displayName ||
              '',
            photoUrl: json.photoUrl || fallback?.photoUrl || null,
            country: json.summary?.country ?? json.profile?.country ?? fallback?.country ?? null,
            locality:
              json.summary?.locality ??
              json.profile?.city ??
              fallback?.locality ??
              null,
            sport: json.summary?.sport ?? fallback?.sport ?? null,
            linkUrl: json.summary?.linkUrl ?? fallback?.linkUrl ?? null,
            allowVisitors: {
              profile:
                json.allowVisitors?.profile !== false &&
                fallback?.allowVisitors?.profile !== false,
              biography:
                json.allowVisitors?.biography !== false &&
                fallback?.allowVisitors?.biography !== false,
              friendship: false,
              mail:
                json.allowVisitors?.mail !== false &&
                fallback?.allowVisitors?.mail !== false,
            },
            referencesPreview: json.references || json.summary?.referencesPreview || null,
          });
        }
      } catch (e) {
        if (!cancelled) {
          // Fallback panel from banner card data when API fails (e.g. curated-only)
          setData({
            kind: 'athlete',
            displayName: fallback?.displayName || '',
            username: '',
            fullName: fallback?.displayName || '',
            photoUrl: fallback?.photoUrl || null,
            country: fallback?.country || null,
            locality: fallback?.locality || null,
            sport: fallback?.sport || null,
            linkUrl: fallback?.linkUrl || null,
            allowVisitors: {
              profile: fallback?.allowVisitors?.profile !== false,
              biography: fallback?.allowVisitors?.biography !== false,
              friendship: false,
              mail: fallback?.allowVisitors?.mail !== false,
            },
            referencesPreview: null,
          });
          setError(e instanceof Error ? e.message : '');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [userId, entityId, fallback]);

  const sportIcon = data?.sport ? showcaseSportIcon(data.sport) : '';
  const sportIsImage = sportIcon.startsWith('/');
  const canProfile = Boolean(data?.allowVisitors.profile);
  const canBio = Boolean(data?.allowVisitors.biography);
  const canMail = Boolean(data?.allowVisitors.mail);
  const canFriendship = false;

  return (
    <>
      <div className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-[1px]">
        <div className="w-full max-w-xl overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
          <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50 px-5 py-3">
            <h2 className="text-sm font-semibold text-slate-900">User summary</h2>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-200 hover:text-slate-800"
              aria-label="Close"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="space-y-4 p-5">
            {loading ? <p className="text-sm text-slate-500">Loading…</p> : null}

            {!loading && data ? (
              <>
                <div className="grid gap-4 sm:grid-cols-[7.5rem_1fr]">
                  <div className="flex flex-col items-center gap-2">
                    <div className="flex h-28 w-28 items-center justify-center overflow-hidden rounded-2xl border border-slate-200 bg-slate-100">
                      {data.photoUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={data.photoUrl}
                          alt=""
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <div className="px-2 text-center text-[10px] font-medium uppercase tracking-wide text-slate-400">
                          No image available
                        </div>
                      )}
                    </div>
                    <div className="flex w-full flex-col gap-1.5">
                      <ActionBtn enabled={canProfile} onClick={() => setDetail('profile')}>
                        <span className="inline-flex items-center gap-1">
                          <User className="h-3.5 w-3.5" /> Profile
                        </span>
                      </ActionBtn>
                      <ActionBtn enabled={canBio} onClick={() => setDetail('biography')}>
                        <span className="inline-flex items-center gap-1">
                          <BookOpen className="h-3.5 w-3.5" /> Biography
                        </span>
                      </ActionBtn>
                    </div>
                  </div>

                  <div className="space-y-2.5">
                    <div>
                      <div className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                        User name
                      </div>
                      <div className="rounded-lg border border-amber-100 bg-amber-50 px-3 py-2 text-sm font-medium text-slate-800">
                        {data.username || data.displayName || '—'}
                      </div>
                    </div>
                    <div>
                      <div className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                        Full name
                      </div>
                      <div className="rounded-lg border border-amber-100 bg-amber-50 px-3 py-2 text-sm font-medium text-slate-800">
                        {data.fullName || data.displayName || '—'}
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
                      <div>
                        <span className="font-medium text-slate-700">Country: </span>
                        <span className="font-semibold text-red-600">
                          {data.country || '—'}
                        </span>
                        {data.locality ? (
                          <span className="text-slate-500"> · {data.locality}</span>
                        ) : null}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 text-sm">
                      {sportIcon ? (
                        sportIsImage ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={sportIcon} alt="" className="h-6 w-6 object-contain" />
                        ) : (
                          <span className="text-lg leading-none">{sportIcon}</span>
                        )
                      ) : null}
                      <div>
                        <span className="font-medium text-slate-700">Sport: </span>
                        <span className="italic text-sky-700">
                          {data.sport ? showcaseSportLabel(data.sport) : '—'}
                        </span>
                      </div>
                    </div>
                    {data.linkUrl ? (
                      <button
                        type="button"
                        onClick={() =>
                          window.open(data.linkUrl!, '_blank', 'noopener,noreferrer')
                        }
                        className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-700 hover:text-slate-900 hover:underline"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                        Website address
                      </button>
                    ) : null}
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-end gap-4 border-t border-slate-100 pt-3">
                  <TextLink enabled={canFriendship} onClick={() => undefined}>
                    <span className="inline-flex items-center gap-1">
                      <UserPlus className="h-3.5 w-3.5" /> Ask for friendship
                    </span>
                  </TextLink>
                  <TextLink enabled={canMail} onClick={() => setDetail('mail')}>
                    <span className="inline-flex items-center gap-1">
                      <Mail className="h-3.5 w-3.5" /> Send a mail
                    </span>
                  </TextLink>
                </div>

                <div className="border-t border-slate-100 pt-3">
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <div className="text-sm font-semibold text-slate-900">References</div>
                    <button
                      type="button"
                      disabled={!canBio || !data.referencesPreview}
                      onClick={() => setShowFullRefs((v) => !v)}
                      className={`inline-flex items-center gap-1 text-xs font-medium ${
                        canBio && data.referencesPreview
                          ? 'text-slate-700 hover:underline'
                          : 'cursor-not-allowed text-slate-400'
                      }`}
                    >
                      <Eye className="h-3.5 w-3.5" />
                      {showFullRefs ? 'Hide' : 'View full page'}
                    </button>
                  </div>
                  <div
                    className={`max-h-40 overflow-auto rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm text-slate-700 ${
                      !canBio ? 'opacity-50' : ''
                    }`}
                  >
                    {canBio && data.referencesPreview?.html ? (
                      showFullRefs ? (
                        <ProfileReferencesReadOnly
                          referencesHtml={data.referencesPreview.html}
                          referencesLevel={data.referencesPreview.level}
                          emptyMessage="No references have been added yet."
                        />
                      ) : (
                        <div
                          className="line-clamp-4 prose prose-sm max-w-none"
                          dangerouslySetInnerHTML={{
                            __html: data.referencesPreview.html.slice(0, 600),
                          }}
                        />
                      )
                    ) : (
                      <p className="text-slate-400">
                        {canBio
                          ? 'No references have been added yet.'
                          : 'Biography / references not enabled for visitors.'}
                      </p>
                    )}
                  </div>
                </div>

                {error ? (
                  <p className="text-xs text-amber-700">
                    Showing card details (full VIP payload unavailable).
                  </p>
                ) : null}
              </>
            ) : null}
          </div>
        </div>
      </div>

      {detail ? (
        <ShowcaseVisitorModal
          userId={userId}
          entityId={entityId}
          mode={detail}
          onClose={() => setDetail(null)}
        />
      ) : null}
    </>
  );
}
