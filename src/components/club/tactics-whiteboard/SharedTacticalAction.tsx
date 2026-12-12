'use client';

import { useState } from 'react';
import Link from 'next/link';
import { User } from 'lucide-react';
import SimpleFooter from '@/components/SimpleFooter';
import SubjectHtml from '@/components/subjects/SubjectHtml';
import RecordingPlayback from './RecordingPlayback';
import type { TacticalPlaybackFrame } from './RecordingFrames';
import TacticalRoleLegend from './TacticalRoleLegend';
import type { TacticalPlayer } from '@/lib/club/tacticalActionTypes';
import { primaryAction, secondaryAction } from './WhiteboardLayout';

export default function SharedTacticalAction({
  branding, name, title, subtitle, coachName, description, documentHtml, videoUrl, frames, teamCount, players,
}: {
  branding: { name: string; logoUrl: string | null; coachPhotoUrl: string | null } | null;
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
      <header className="border-b border-slate-200 bg-white">
        <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 px-3 py-2 sm:gap-4 sm:px-4">
          <Link href="/" aria-label="Movesbook home" className="rounded focus-visible:outline focus-visible:outline-2 focus-visible:outline-violet-700">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/sidelogo.png" alt="" width={44} height={44} className="h-8 w-8 object-contain sm:h-11 sm:w-11" />
          </Link>
          <div className="flex min-w-0 flex-col items-center justify-center gap-2 sm:flex-row sm:gap-4">
            {branding && (
              <div className="flex min-w-0 items-center justify-center gap-2 sm:gap-3">
                {branding.logoUrl && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={branding.logoUrl} alt="" width={48} height={48}
                    className="h-9 w-9 shrink-0 rounded-full object-contain sm:h-12 sm:w-12" />
                )}
                <p className="min-w-0 break-words text-center text-base font-bold leading-tight sm:text-2xl">{branding.name}</p>
              </div>
            )}
            {coachName && (
              <div className="flex min-w-0 flex-col items-center gap-0.5 text-center text-xs font-medium text-slate-700">
                {branding?.coachPhotoUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={branding.coachPhotoUrl} alt="" width={40} height={40}
                    className="h-8 w-8 rounded-full object-cover sm:h-10 sm:w-10" />
                ) : (
                  <span className="flex h-8 w-8 items-center justify-center rounded-full bg-slate-100 sm:h-10 sm:w-10">
                    <User size={19} aria-hidden="true" />
                  </span>
                )}
                <p className="min-w-0 break-words">{coachName}</p>
              </div>
            )}
          </div>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/sidelogo.png" alt="" width={44} height={44} className="h-8 w-8 object-contain sm:h-11 sm:w-11" />
        </div>
      </header>
      <main className="mx-auto max-w-5xl space-y-4 px-4 py-6 sm:px-6">
        {documentHtml && (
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
        )}
        <section id="shared-whiteboard" aria-label="Tactical plan" hidden={showDocument} className="space-y-4">
          <header>
            {name && name !== title && <p className="mb-1 break-words text-sm font-semibold text-violet-800">{name}</p>}
            <h1 className="break-words text-2xl font-bold sm:text-3xl">{title}</h1>
            {subtitle && subtitle !== title && <p className="mt-1 break-words text-sm text-slate-700">{subtitle}</p>}
          </header>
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
        {documentHtml && (
          <section id="shared-document" aria-label="Technical document" hidden={!showDocument}
            className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm sm:p-5">
            <h2 className="mb-3 break-words text-xl font-bold">{title}</h2>
            {showDocument && <SubjectHtml html={documentHtml} className="min-w-0 overflow-x-auto break-words" />}
          </section>
        )}
      </main>
      <SimpleFooter />
    </div>
  );
}
