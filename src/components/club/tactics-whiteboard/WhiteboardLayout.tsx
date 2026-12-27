import type { ReactNode } from 'react';
import Link from 'next/link';
import { ChevronRight, Goal } from 'lucide-react';
import { COACHES_PATH, WHITEBOARD_PATH } from './stories';

export const primaryAction = 'inline-flex min-h-10 items-center justify-center gap-2 rounded-md bg-violet-700 px-4 py-2 text-sm font-semibold text-white hover:bg-violet-800';
export const secondaryAction = 'inline-flex min-h-10 items-center justify-center gap-2 rounded-md border border-gray-300 bg-white px-3 py-2 text-sm font-semibold text-gray-800 hover:bg-gray-50';

export function PlaceholderAction({ icon, label }: { icon: ReactNode; label: string }) {
  return (
    <button type="button" disabled className={`${secondaryAction} cursor-not-allowed !bg-gray-50 !text-gray-500`}>
      {icon}<span>{label}</span><span className="sr-only"> (coming later)</span>
    </button>
  );
}

export default function WhiteboardLayout({
  title, description, actions, children, coachPhoto, editorLabelAction, editor = false,
}: {
  title: string;
  description?: string;
  actions?: ReactNode;
  editorLabelAction?: ReactNode;
  coachPhoto?: { src: string; name: string };
  children: ReactNode;
  editor?: boolean;
}) {
  return (
    <div className="min-h-screen bg-[#f7f6fa] text-slate-900">
      <div className="mx-auto max-w-[1320px] px-4 pb-8 pt-5 sm:px-7 sm:pt-8 lg:px-10">
        <nav aria-label="Breadcrumb" className="mb-4 flex flex-wrap items-center gap-2 text-sm text-slate-600">
          <Link href={COACHES_PATH} className="font-medium text-violet-800 hover:underline">Staff / Coaches</Link>
          <ChevronRight aria-hidden="true" size={14} />
          {editor ? (
            <Link href={WHITEBOARD_PATH} className="font-medium text-violet-800 hover:underline">Tactical Actions</Link>
          ) : <span aria-current="page">Tactical Actions</span>}
        </nav>

        <header className="mb-5 flex flex-wrap items-end justify-between gap-4 rounded-xl border border-[#ded4ef] bg-[#ebe3f6] p-4 sm:p-6">
          <div className={`flex min-w-0 gap-3 sm:gap-4 ${coachPhoto ? 'items-center' : 'items-start'}`}>
            {coachPhoto && (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={coachPhoto.src}
                alt={`${coachPhoto.name}, coach`}
                width={80}
                height={80}
                className="h-16 w-16 shrink-0 rounded-md border border-slate-200 bg-white object-cover sm:h-20 sm:w-20"
              />
            )}
            <div className="hidden rounded-lg bg-violet-700 p-2.5 text-white sm:block">
              <Goal size={24} aria-hidden="true" />
            </div>
            <div>
              {editor && (
                <div className="mb-1 flex flex-wrap items-center gap-x-3 gap-y-1">
                  <p className="text-sm font-semibold text-violet-800">Tactical Actions</p>
                  {editorLabelAction}
                </div>
              )}
              <h1 className="text-2xl font-bold leading-tight tracking-tight sm:text-3xl">{title}</h1>
              {description && <p className="mt-1.5 max-w-xl text-sm leading-relaxed text-slate-700">{description}</p>}
            </div>
          </div>
          <div className="flex flex-wrap gap-2">{actions}</div>
        </header>

        {children}
      </div>
    </div>
  );
}
