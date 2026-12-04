'use client';

import { useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { Goal, User } from 'lucide-react';
import SimpleFooter from '@/components/SimpleFooter';
import { DEFAULT_HERO_BANNER_URL } from '@/lib/profileBannerSequence';
import RecordingPlayback from './RecordingPlayback';
import type { TacticalPlaybackFrame } from './RecordingFrames';
import TacticalRoleLegend from './TacticalRoleLegend';
import type { TacticalPlayer } from '@/lib/club/tacticalActionTypes';
import { primaryAction, secondaryAction } from './WhiteboardLayout';

const CKEditor = dynamic(() => import('@/components/news/CKEditor'), { ssr: false });

export default function SharedTacticalAction({
  branding, name, title, subtitle, coachName, description, documentHtml, videoUrl, frames, teamCount, players,
}: {
  branding: { name: string; logoUrl: string | null; bannerUrl: string | null; coachPhotoUrl: string | null } | null;
  name: string;
  title: string;
  subtitle: string;
  coachName: string;
  description: string;
  documentHtml?: string | null;
  videoUrl: string;
  frames: TacticalPlaybackFrame[];
  teamCount: 1 | 2;
  players: Pick<TacticalPlayer, 'role'>[];
}) {
  const [showDocument, setShowDocument] = useState(false);
  return (
    <div className="min-h-screen bg-[#f7f6fa] text-slate-900">
      <header>
        <div className="bg-gradient-to-r from-slate-950 via-violet-950 to-indigo-950 text-white">
          <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-2.5 sm:px-6">
            <Link href="/" className="flex shrink-0 items-center gap-2 text-sm font-bold">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/sidelogo.png" alt="" width={32} height={32} className="h-8 w-8 object-contain" />
              Movesbook
            </Link>
            <div className="flex min-w-0 items-center gap-2 text-sm">
              {branding?.coachPhotoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={branding.coachPhotoUrl} alt={`Photo of ${coachName}`} width={36} height={36}
                  className="h-9 w-9 shrink-0 rounded-full border border-white/50 bg-white object-cover" />
              ) : (
                <User size={28} aria-hidden="true" className="shrink-0 text-violet-200" />
              )}
              <span className="truncate">{coachName}</span>
            </div>
          </div>
        </div>
        {branding && (
          <div className="relative isolate flex min-h-36 items-end overflow-hidden bg-slate-800 sm:min-h-56 lg:min-h-72">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={branding.bannerUrl || DEFAULT_HERO_BANNER_URL} alt=""
              className="absolute inset-0 -z-20 h-full w-full object-cover" />
            <div aria-hidden="true" className="absolute inset-0 -z-10 bg-gradient-to-t from-black/75 to-transparent" />
            <div className="mx-auto flex w-full max-w-7xl items-end gap-3 px-4 py-4 text-white sm:px-6 sm:py-5">
              {branding.logoUrl && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={branding.logoUrl} alt={`${branding.name} logo`} width={72} height={72}
                  className="h-12 w-12 shrink-0 rounded-md bg-white p-1 object-contain sm:h-[72px] sm:w-[72px]" />
              )}
              <p className="break-words text-base font-semibold sm:text-xl">{branding.name}</p>
            </div>
          </div>
        )}
      </header>
      <main className="mx-auto max-w-5xl space-y-4 px-4 py-6 sm:px-6">
        <div role="group" aria-label="Tactical Action views" className="flex flex-wrap gap-2">
          <button type="button" className={showDocument ? secondaryAction : primaryAction}
            aria-pressed={!showDocument} aria-controls="shared-whiteboard" onClick={() => setShowDocument(false)}>
            Tactical plan
          </button>
          <button type="button" className={showDocument ? primaryAction : secondaryAction}
            aria-pressed={showDocument} aria-controls="shared-document" onClick={() => setShowDocument(true)}>
            Technical document
          </button>
        </div>
        <section id="shared-whiteboard" aria-label="Tactical plan" hidden={showDocument} className="space-y-4">
          <header className="flex gap-3 rounded-xl border border-[#ded4ef] bg-[#ebe3f6] p-4 sm:p-6">
            <span className="h-fit rounded-lg bg-violet-700 p-2.5 text-white"><Goal size={24} aria-hidden="true" /></span>
            <div className="min-w-0">
              <p className="mb-1 text-sm font-semibold text-violet-800">Tactical Actions</p>
              <h1 className="break-words text-2xl font-bold sm:text-3xl">{title}</h1>
              {subtitle && <p className="mt-1 break-words text-sm text-slate-700">{subtitle}</p>}
            </div>
          </header>
          <dl className="grid gap-3 rounded-xl border border-slate-200 bg-white p-4 text-sm sm:grid-cols-2">
            {([
              ['Tactical Action Name', name], ['Title', title], ['Subtitle', subtitle], ['Coach', coachName],
            ] as const).map(([label, value]) => (
              <div key={label} className="min-w-0">
                <dt className="mb-1 font-semibold">{label}</dt>
                <dd className="min-h-9 break-words rounded-md border border-slate-200 px-2.5 py-2 text-slate-700">{value || '—'}</dd>
              </div>
            ))}
          </dl>
          <div className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm sm:p-5">
            <h2 className="mb-3 text-base font-bold">Football pitch</h2>
            {description && (
              <div className="mb-3">
                <h3 className="mb-1 text-sm font-semibold">Video description</h3>
                <p className="whitespace-pre-wrap break-words rounded-md border border-slate-200 p-2 text-sm text-slate-700">{description}</p>
              </div>
            )}
            <RecordingPlayback videoUrl={videoUrl} frames={frames} visible={!showDocument} />
            <div className="mt-3"><TacticalRoleLegend teamCount={teamCount} players={players} /></div>
          </div>
        </section>
        <section id="shared-document" aria-label="Technical document" hidden={!showDocument}
          className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm sm:p-5">
          <h2 className="mb-3 break-words text-xl font-bold">{title}</h2>
          {showDocument && (documentHtml
            ? <CKEditor value={documentHtml} readOnly onChange={() => {}} />
            : <p className="text-sm text-slate-600">No technical document is attached to this plan.</p>)}
        </section>
      </main>
      <SimpleFooter />
    </div>
  );
}
