'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { closestCenter, DndContext, DragEndEvent, PointerSensor, useSensor, useSensors } from '@dnd-kit/core';
import {
  arrayMove,
  horizontalListSortingStrategy,
  SortableContext,
  useSortable,
  verticalListSortingStrategy
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Copy,
  Flag,
  GripVertical,
  Info,
  Loader2,
  MapPin,
  MoveHorizontal,
  Trophy,
  UserCog,
  Users,
  X
} from 'lucide-react';
import { authFetch, formatMoney, type PackageService, type PackageTableRow, type SubscriptionReference } from './types';
import StatusToast, { type Toast } from './StatusToast';
import ShareChannelModal from './ShareChannelModal';
import ShareScopeChoice, { shareScopeTitle, type ShareScope } from './ShareScopeChoice';
import { openServiceLinkPopup, serviceLink } from '@/lib/serviceLink';

/** Club banner of the shared view (same as the hero of the club website). */
type ClubBanner = {
  name: string;
  logoUrl: string | null;
  coverUrl: string | null;
  location: string;
  sports: string[];
  foundedYear: number;
  members: number;
  staff: number;
  sitePath: string;
  siteAvailable: boolean;
  labels: { members: string; staff: string; since: string };
};

type TableResponse = {
  services: PackageService[];
  packages: PackageTableRow[];
  /** Courses whose Special Services never used by their packages are hidden. */
  hideUnusedTypologyIds?: string[];
  banner?: ClubBanner | null;
};

type Props = {
  /** Authenticated club view (editable column order + Get link) or public shared view. */
  mode: 'club' | 'shared';
  fromPricelistId?: string | null;
  shareData?: string;
  shareToken?: string;
  /** Course (typology) to show first; else the course of fromPricelistId, else the first one. */
  initialTypologyId?: string | null;
};

type TypologyTab = { id: string; name: string };

/** Adds the course shown to a shareable link, so the link opens on the same course. */
function linkWithTypology(link: string, typologyId: string): string {
  if (!typologyId) return link;
  const url = new URL(link);
  url.searchParams.set('typologyId', typologyId);
  return url.toString();
}

/** "All subscription packages" table. Legacy: clubsetting_subscription_packages.ctp */
export default function SubscriptionPackagesTable({ mode, fromPricelistId, shareData, shareToken, initialTypologyId }: Props) {
  const editable = mode === 'club';
  const [services, setServices] = useState<PackageService[]>([]);
  const [packages, setPackages] = useState<PackageTableRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [activePackageId, setActivePackageId] = useState<string | null>(null);
  const [getLinkOpen, setGetLinkOpen] = useState(false);
  const [reordering, setReordering] = useState(false);
  const [toast, setToast] = useState<Toast | null>(null);
  const [banner, setBanner] = useState<ClubBanner | null>(null);
  const [selectedTypologyId, setSelectedTypologyId] = useState<string | null>(initialTypologyId || null);
  const [shareOpen, setShareOpen] = useState(false);
  const [hideUnusedIds, setHideUnusedIds] = useState<Set<string>>(new Set());
  const [savingHideUnused, setSavingHideUnused] = useState(false);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }));

  useEffect(() => {
    let cancelled = false;
    const request =
      mode === 'shared'
        ? fetch(
            `/api/public/shared-subscription-packages?data=${encodeURIComponent(shareData ?? '')}&token=${encodeURIComponent(shareToken ?? '')}`
          ).then(async (r) => {
            const body = await r.json().catch(() => null);
            if (!r.ok) throw new Error(body?.error || 'Invalid or expired link.');
            return body as TableResponse;
          })
        : authFetch<TableResponse>('/api/club/settings/subscription-packages');
    request
      .then((data) => {
        if (cancelled) return;
        setServices(data.services ?? []);
        setPackages(data.packages ?? []);
        setHideUnusedIds(new Set(data.hideUnusedTypologyIds ?? []));
        setBanner(data.banner ?? null);
      })
      .catch((e) => !cancelled && setLoadError(e instanceof Error ? e.message : 'Unable to load.'))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [mode, shareData, shareToken]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setGetLinkOpen(false);
      setShareOpen(false);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  const currency = services.find((s) => s.currencyCode)?.currencyCode || 'EUR';

  /** Only the courses that have Special Packages, in alphabetical order. */
  const typologies = useMemo<TypologyTab[]>(() => {
    const byId = new Map<string, string>();
    for (const pkg of packages) {
      if (!byId.has(pkg.typologyId)) byId.set(pkg.typologyId, pkg.typologyName || 'Other');
    }
    return [...byId.entries()]
      .map(([id, name]) => ({ id, name }))
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base', numeric: true }));
  }, [packages]);

  const currentTypology = useMemo<TypologyTab | null>(() => {
    if (typologies.length === 0) return null;
    const chosen = typologies.find((t) => t.id === selectedTypologyId);
    if (chosen) return chosen;
    const fromPricelist = fromPricelistId ? packages.find((p) => p.listpriceId === fromPricelistId) : undefined;
    return typologies.find((t) => t.id === fromPricelist?.typologyId) ?? typologies[0];
  }, [typologies, selectedTypologyId, fromPricelistId, packages]);

  const visiblePackages = useMemo(
    () => (currentTypology ? packages.filter((p) => p.typologyId === currentTypology.id) : []),
    [packages, currentTypology]
  );

  const hideUnused = Boolean(currentTypology && hideUnusedIds.has(currentTypology.id));

  /** Special Service columns of the current course: without the ones no package uses, if the operator chose so. */
  const shownServices = useMemo(() => {
    if (!hideUnused) return services;
    const used = new Set(visiblePackages.flatMap((p) => p.serviceIds));
    return services.filter((s) => used.has(s.id));
  }, [services, visiblePackages, hideUnused]);
  const unusedCount = useMemo(() => {
    const used = new Set(visiblePackages.flatMap((p) => p.serviceIds));
    return services.filter((s) => !used.has(s.id)).length;
  }, [services, visiblePackages]);

  const toggleHideUnused = async (hide: boolean) => {
    if (!currentTypology) return;
    const typologyId = currentTypology.id;
    const apply = (value: boolean) =>
      setHideUnusedIds((prev) => {
        const next = new Set(prev);
        if (value) next.add(typologyId);
        else next.delete(typologyId);
        return next;
      });
    apply(hide);
    setSavingHideUnused(true);
    try {
      await authFetch('/api/club/settings/subscription-packages', {
        method: 'PUT',
        body: JSON.stringify({ typologyId, hideUnusedServices: hide })
      });
      setToast({
        type: 'success',
        message: hide
          ? `Special Services never used in "${currentTypology.name}" are now hidden`
          : `All Special Services are shown again in "${currentTypology.name}"`
      });
    } catch (e) {
      apply(!hide);
      setToast({ type: 'error', message: e instanceof Error ? e.message : 'Failed to save the option.' });
    } finally {
      setSavingHideUnused(false);
    }
  };

  const moveTypology = (step: number) => {
    if (!currentTypology || typologies.length < 2) return;
    const index = typologies.findIndex((t) => t.id === currentTypology.id);
    const next = typologies[(index + step + typologies.length) % typologies.length];
    setSelectedTypologyId(next.id);
    setActivePackageId(null);
  };

  const activePackage = visiblePackages.find((p) => p.id === activePackageId) ?? null;

  const handleColumnDragEnd = async (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const previous = services;
    const oldIndex = services.findIndex((s) => s.id === active.id);
    const newIndex = services.findIndex((s) => s.id === over.id);
    const next = arrayMove(services, oldIndex, newIndex);
    setServices(next);
    setReordering(true);
    try {
      const response = await authFetch<{ count?: number }>('/api/club/settings/subscription-packages', {
        method: 'PUT',
        body: JSON.stringify({ serviceOrders: next.map((s, index) => ({ id: s.id, orderPosition: index + 1 })) })
      });
      const count = response.count ?? 0;
      setToast({
        type: 'success',
        message: `Service order updated successfully (${count} ${count === 1 ? 'service' : 'services'})`
      });
    } catch {
      setServices(previous);
      setToast({ type: 'error', message: 'Failed to update order. Changes reverted.' });
    } finally {
      setReordering(false);
    }
  };

  /** Row drag & drop: vertical order of the packages, saved for the club. */
  const handleRowDragEnd = async (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const previous = packages;
    const next = arrayMove(
      packages,
      packages.findIndex((p) => p.id === active.id),
      packages.findIndex((p) => p.id === over.id)
    );
    setPackages(next);
    setReordering(true);
    try {
      await authFetch('/api/club/settings/subscription-packages', {
        method: 'PUT',
        body: JSON.stringify({ packageOrders: next.map((p) => p.id) })
      });
      setToast({ type: 'success', message: 'Package order updated successfully' });
    } catch {
      setPackages(previous);
      setToast({ type: 'error', message: 'Failed to update order. Changes reverted.' });
    } finally {
      setReordering(false);
    }
  };

  /**
   * "Share" / "Get link": signed link of only the course shown (the server keeps the course in the signature,
   * so the link cannot be changed to show the others) or of all the courses (opening on the course shown).
   */
  const createShareLink = async (scope: ShareScope) => {
    const typologyId = currentTypology?.id ?? '';
    const response = await authFetch<{ link: string; clubName?: string }>('/api/club/settings/subscription-packages', {
      method: 'POST',
      body: JSON.stringify({ action: 'share-link', scope, typologyId: scope === 'current' ? typologyId : '' })
    });
    return { link: linkWithTypology(response.link, typologyId), clubName: response.clubName };
  };

  const mailShareLink = async (email: string, link: string, scope: ShareScope) => {
    await authFetch('/api/club/settings/subscription-packages', {
      method: 'POST',
      body: JSON.stringify({
        action: 'share-mail',
        email,
        link,
        typologyName: scope === 'all' ? 'all the courses' : currentTypology?.name ?? ''
      })
    });
  };

  return (
    <div className="p-4 lg:p-6">
      <StatusToast toast={toast} onClose={() => setToast(null)} />
      {mode === 'shared' && banner && <ClubBannerHeader banner={banner} />}
      <section className="rounded-md border border-gray-200 bg-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-t-md bg-[#0060c0] px-4 py-2 text-sm font-bold text-white">
          <span>Subscription Packages</span>
          {currentTypology && (
            <span className="flex items-center gap-3">
              {typologies.length > 1 && (
                <button
                  type="button"
                  onClick={() => moveTypology(-1)}
                  className="rounded p-0.5 text-yellow-300 hover:bg-white/15"
                  aria-label="Previous course"
                  title={`Previous course (${typologies.length} courses with Special Packages)`}
                >
                  <ArrowLeft className="h-5 w-5" strokeWidth={3} />
                </button>
              )}
              <span>
                Special Packages of <span className="text-yellow-300">{currentTypology.name}</span>
                {typologies.length > 1 && (
                  <span className="ml-2 text-xs font-normal text-white/80">
                    ({typologies.findIndex((t) => t.id === currentTypology.id) + 1}/{typologies.length})
                  </span>
                )}
              </span>
              {typologies.length > 1 && (
                <button
                  type="button"
                  onClick={() => moveTypology(1)}
                  className="rounded p-0.5 text-yellow-300 hover:bg-white/15"
                  aria-label="Next course"
                  title={`Next course (${typologies.length} courses with Special Packages)`}
                >
                  <ArrowRight className="h-5 w-5" strokeWidth={3} />
                </button>
              )}
            </span>
          )}
          {editable && (
            <span className="flex items-center gap-5">
              <button type="button" onClick={() => setShareOpen(true)} className="text-yellow-300 hover:underline">
                Share
              </button>
              <button type="button" onClick={() => setGetLinkOpen(true)} className="hover:underline">
                Get link
              </button>
              {fromPricelistId && (
                <Link
                  href={`/club/settings/typology_subscription/pricelist/package/${encodeURIComponent(fromPricelistId)}`}
                  className="hover:underline"
                >
                  Return
                </Link>
              )}
            </span>
          )}
        </div>

        <div className="p-4">
          {loading ? (
            <div className="flex h-60 items-center justify-center">
              <Loader2 className="h-5 w-5 animate-spin text-gray-500" />
            </div>
          ) : loadError ? (
            <p className="py-10 text-center text-red-600">{loadError}</p>
          ) : services.length === 0 ? (
            <p className="py-10 text-center text-gray-500">No special services available.</p>
          ) : (
            // One scroll area for both directions: the header row stays on top and the
            // "Special Packages" column stays on the left while scrolling (many services / packages).
            <div className={`max-h-[700px] overflow-auto rounded border border-gray-200 ${reordering ? 'pointer-events-none opacity-70' : ''}`}>
              <div>
                <table className="w-full border-separate border-spacing-0 text-sm [&_td]:border-b [&_td]:border-r [&_td]:border-gray-300 [&_th]:border-b [&_th]:border-r [&_th]:border-gray-300">
                  <thead>
                    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleColumnDragEnd}>
                      <SortableContext items={shownServices.map((s) => s.id)} strategy={horizontalListSortingStrategy}>
                        <tr className="bg-gray-100">
                          <th className="sticky left-0 top-0 z-30 min-w-[170px] bg-gray-100 px-3 py-3 text-center font-bold text-red-600 shadow-[2px_0_4px_-2px_rgba(0,0,0,0.25)]">
                            Special Packages
                          </th>
                          <th className="sticky top-0 z-20 min-w-[150px] bg-gray-100 px-3 py-3 text-center font-bold text-red-600">
                            Subscription
                            <br />
                            of reference
                            <span className="block text-xs font-normal">included in the package</span>
                          </th>
                          <th className="sticky top-0 z-20 min-w-[110px] bg-gray-100 px-3 py-3 text-center font-bold text-red-600">
                            Total cost
                          </th>
                          {shownServices.map((service) => (
                            <ServiceHeader
                              key={service.id}
                              service={service}
                              editable={editable && !reordering}
                            />
                          ))}
                        </tr>
                      </SortableContext>
                    </DndContext>
                  </thead>
                  <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleRowDragEnd}>
                    <SortableContext items={visiblePackages.map((p) => p.id)} strategy={verticalListSortingStrategy}>
                      <tbody>
                        {visiblePackages.length === 0 ? (
                          <tr>
                            <td colSpan={shownServices.length + 3} className="px-4 py-8 text-center text-gray-500">
                              No subscription packages found with &quot;put_table&quot; enabled.
                            </td>
                          </tr>
                        ) : (
                          visiblePackages.map((pkg) => (
                            <PackageRow
                              key={pkg.id}
                              pkg={pkg}
                              services={shownServices}
                              currency={currency}
                              active={pkg.id === activePackageId}
                              draggable={editable && !reordering && visiblePackages.length > 1}
                              onSelect={() => setActivePackageId(pkg.id)}
                            />
                          ))
                        )}
                      </tbody>
                    </SortableContext>
                  </DndContext>
                </table>
              </div>
            </div>
          )}

          {!loading && !loadError && visiblePackages.length > 0 && (
            <div className="mt-3 space-y-2 text-sm">
              <p className="flex items-center gap-2 text-red-600">
                <Info className="h-4 w-4 shrink-0" />
                Click on a Special Package to read its features below
              </p>
              {editable && (
                <label
                  className={`inline-flex cursor-pointer items-center gap-2 text-red-600 ${savingHideUnused ? 'opacity-60' : ''}`}
                  title={
                    unusedCount > 0
                      ? `${unusedCount} Special ${unusedCount === 1 ? 'Service is' : 'Services are'} not available in any Special Package of this course`
                      : 'Every Special Service is available in at least one Special Package of this course'
                  }
                >
                  <input
                    type="checkbox"
                    checked={hideUnused}
                    disabled={savingHideUnused || !currentTypology}
                    onChange={(e) => toggleHideUnused(e.target.checked)}
                    className="h-4 w-4 cursor-pointer accent-red-600"
                  />
                  Hide to the users the Special Services never used in the current Course
                  {unusedCount > 0 && <span className="text-gray-500">({unusedCount})</span>}
                </label>
              )}
            </div>
          )}

          <div className="mt-8 rounded-md border border-gray-200 bg-gray-50 p-5">
            <h3 className="border-b-2 border-blue-600 pb-2 font-semibold text-gray-800">
              Package Features{activePackage ? ` - ${activePackage.packageName || activePackage.subscriptionName}` : ''}
            </h3>
            {activePackage?.packageFeature ? (
              <div
                className="package-feature-html mt-3 p-2 text-sm text-gray-800"
                dangerouslySetInnerHTML={{ __html: renderMediaEmbeds(activePackage.packageFeature) }}
              />
            ) : (
              <p className="py-10 text-center italic text-gray-400">
                {activePackage
                  ? 'No features available for this package'
                  : 'Please click a package name to show its features'}
              </p>
            )}
          </div>
        </div>
      </section>

      {/* Tailwind preflight resets editor HTML (headings, lists, links); restore it for the features box. */}
      <style>{`
        .package-feature-html h1 { font-size: 2em; font-weight: 700; margin: 0.67em 0; }
        .package-feature-html h2 { font-size: 1.5em; font-weight: 700; margin: 0.75em 0; }
        .package-feature-html h3 { font-size: 1.25em; font-weight: 700; margin: 0.8em 0; }
        .package-feature-html h4 { font-size: 1.1em; font-weight: 700; margin: 0.9em 0; }
        .package-feature-html h5, .package-feature-html h6 { font-size: 1em; font-weight: 700; margin: 1em 0; }
        .package-feature-html p { margin: 0.5em 0; }
        .package-feature-html a { color: #2563eb; text-decoration: underline; }
        .package-feature-html ul { list-style: disc; padding-left: 1.5em; }
        .package-feature-html ol { list-style: decimal; padding-left: 1.5em; }
        .package-feature-html blockquote { border-left: 4px solid #ccc; padding-left: 1em; font-style: italic; margin: 0.75em 0; }
        .package-feature-html figure { margin: 0.75em 0; }
        .package-feature-html img { max-width: 100%; height: auto; }
        .package-feature-html table { width: 100%; border-collapse: collapse; }
        .package-feature-html td, .package-feature-html th { border: 1px solid #d1d5db; padding: 0.5em; }
        .package-feature-html .media-embed { position: relative; width: 100%; max-width: 640px; padding-bottom: 56.25%; }
        .package-feature-html .media-embed iframe { position: absolute; inset: 0; width: 100%; height: 100%; border: 0; }
      `}</style>

      {getLinkOpen && (
        <ShareLinkModal
          courseName={currentTypology?.name ?? ''}
          coursesCount={typologies.length}
          createLink={async (scope) => (await createShareLink(scope)).link}
          onClose={() => setGetLinkOpen(false)}
        />
      )}

      {shareOpen && (
        <ShareChannelModal
          typologyName={currentTypology?.name ?? ''}
          coursesCount={typologies.length}
          onClose={() => setShareOpen(false)}
          createLink={createShareLink}
          mailLink={mailShareLink}
          onSent={(message) => {
            setShareOpen(false);
            setToast({ type: 'success', message });
          }}
        />
      )}
    </div>
  );
}

/**
 * Banner of the club, as on its website (/site/<slug>). The logo and the name open the
 * website's sponsors section in a new tab, only when the club has published its website.
 */
function ClubBannerHeader({ banner }: { banner: ClubBanner }) {
  const siteHref = `${banner.sitePath}#sponsors`;
  const linkTo = (content: React.ReactNode, className: string) =>
    banner.siteAvailable ? (
      <a href={siteHref} target="_blank" rel="noopener noreferrer" className={className} title={banner.name}>
        {content}
      </a>
    ) : (
      content
    );
  const stats: Array<{ Icon: typeof Users; value: string; label: string }> = [
    { Icon: Users, value: banner.members.toLocaleString(), label: banner.labels.members },
    { Icon: UserCog, value: banner.staff.toLocaleString(), label: banner.labels.staff },
    { Icon: Flag, value: String(banner.foundedYear), label: banner.labels.since }
  ];
  return (
    <header
      className="mb-4 overflow-hidden rounded-md bg-gradient-to-br from-indigo-900 via-indigo-800 to-sky-700 text-white shadow-sm"
      style={
        banner.coverUrl
          ? {
              backgroundImage: `linear-gradient(rgba(15,23,42,.55), rgba(15,23,42,.75)), url(${banner.coverUrl})`,
              backgroundSize: 'cover',
              backgroundPosition: 'center'
            }
          : undefined
      }
    >
      <div className="mx-auto max-w-6xl px-5 py-12 md:py-16">
        {banner.logoUrl
          ? linkTo(
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={banner.logoUrl}
                alt={banner.name}
                className={`mb-5 h-24 w-24 rounded-full bg-white object-contain p-1 shadow-lg ${
                  banner.siteAvailable ? 'transition hover:scale-105' : ''
                }`}
              />,
              'inline-block'
            )
          : null}
        <h1 className="text-4xl font-extrabold md:text-6xl">{linkTo(banner.name, 'hover:underline')}</h1>
        <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-white/90">
          {banner.location ? (
            <span className="inline-flex items-center gap-1.5">
              <MapPin className="h-4 w-4" />
              {banner.location}
            </span>
          ) : null}
          {banner.sports.length ? (
            <span className="inline-flex items-center gap-1.5">
              <Trophy className="h-4 w-4" />
              {banner.sports.join(' · ')}
            </span>
          ) : null}
        </div>
        <div className="mt-8 flex flex-wrap gap-3">
          {stats.map(({ Icon, value, label }) => (
            <div key={label} className="flex items-center gap-3 rounded-xl bg-white/15 px-4 py-2.5 backdrop-blur">
              <Icon className="h-5 w-5" />
              <div>
                <div className="text-lg font-extrabold leading-none">{value}</div>
                <div className="text-xs text-white/80">{label}</div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </header>
  );
}

function PackageRow({
  pkg,
  services,
  currency,
  active,
  draggable,
  onSelect
}: {
  pkg: PackageTableRow;
  services: PackageService[];
  currency: string;
  active: boolean;
  draggable: boolean;
  onSelect: () => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: pkg.id,
    disabled: !draggable
  });
  const selected = new Set(pkg.serviceIds);
  /** What the subscription + the included Special Services would cost one by one (same total as the Subscription package tab). */
  const theoreticalCost =
    (pkg.reference.cost || 0) +
    services
      .filter((s) => selected.has(s.id))
      .reduce((sum, s) => sum + (Number(String(s.cost || s.actualCost || '').replace(',', '.')) || 0), 0);

  return (
    <tr
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={isDragging ? 'relative z-20 bg-blue-50 opacity-90 shadow-lg' : 'hover:bg-gray-50'}
    >
      <td
        onClick={onSelect}
        className={`sticky left-0 z-10 cursor-pointer px-3 py-5 text-center text-base font-bold shadow-[2px_0_4px_-2px_rgba(0,0,0,0.25)] transition ${
          active ? 'bg-blue-50 text-blue-600' : 'bg-white hover:bg-blue-50 hover:text-blue-600'
        }`}
      >
        <div className="flex items-center justify-center gap-2">
          {draggable && (
            <button
              type="button"
              onClick={(e) => e.stopPropagation()}
              className="cursor-grab text-gray-500 hover:text-gray-800 active:cursor-grabbing"
              aria-label={`Drag to move ${pkg.packageName || pkg.subscriptionName}`}
              title="Drag to change the order of the packages"
              {...attributes}
              {...listeners}
            >
              <GripVertical className="h-5 w-5" />
            </button>
          )}
          <span>{pkg.packageName || pkg.subscriptionName}</span>
        </div>
      </td>
      <td className="px-3 py-3 text-center">
        <ReferenceCell reference={pkg.reference} currency={currency} />
      </td>
      <td className="px-3 py-5 text-center text-lg font-bold text-[#52a962]">
        {pkg.totalCost != null ? (
          <>
            {`${pkg.totalCost.toFixed(2)} ${currency}`}
            {theoreticalCost > pkg.totalCost && (
              <span className="mt-1 block text-xs font-normal text-red-600">
                instead of <span className="line-through">{formatMoney(theoreticalCost, currency)}</span>
              </span>
            )}
          </>
        ) : (
          <span className="text-sm font-normal text-gray-400" title="Type the package cost in the Subscription package tab">
            —
          </span>
        )}
      </td>
      {services.map((service) => (
        <td key={service.id} className="bg-white px-3 py-4 text-center">
          {selected.has(service.id) ? (
            <div className="flex flex-col items-center gap-1">
              <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[#2ebd6b] text-white">
                <Check className="h-5 w-5" strokeWidth={3} />
              </span>
              <span className="text-xs text-gray-800">{service.serviceName}</span>
            </div>
          ) : (
            <span
              className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-[#f2474b] text-white"
              aria-label={`${service.serviceName} not included`}
            >
              <X className="h-5 w-5" strokeWidth={3} />
            </span>
          )}
        </td>
      ))}
    </tr>
  );
}

/** Name, cost (with discount), duration and accesses of the list price the package is built on. */
function ReferenceCell({ reference, currency }: { reference: SubscriptionReference; currency: string }) {
  const months = reference.durationMonths;
  const days = reference.relatedDays;
  const accesses =
    reference.maxAccesses != null
      ? `max ${reference.maxAccesses} accesses`
      : reference.accesses != null
        ? `${reference.accesses} ${reference.accesses === 1 ? 'access' : 'accesses'}${
            days != null ? ` / ${days} ${days === 1 ? 'day' : 'days'}` : ''
          }`
        : '';
  return (
    <div className="space-y-0.5 leading-tight">
      <div className="font-bold text-gray-900">{reference.subscriptionName}</div>
      <div className="font-bold text-gray-900">{formatMoney(reference.cost, currency)}</div>
      {months != null && (
        <div className="font-semibold text-gray-900">
          {months} {months === 1 ? 'month' : 'months'}
        </div>
      )}
      {accesses && <div className="text-xs font-semibold text-red-600">{accesses}</div>}
    </div>
  );
}

function ServiceHeader({ service, editable }: { service: PackageService; editable: boolean }) {
  const link = serviceLink(service.videoUrl);
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: service.id,
    disabled: !editable
  });

  return (
    <th
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={`sticky top-0 min-w-[150px] px-3 py-3 text-center align-middle ${
        isDragging ? 'z-30 border-2 border-dashed border-blue-500 bg-blue-50 opacity-80' : 'z-20 bg-gray-100 hover:bg-gray-200'
      }`}
    >
      {editable && (
        <button
          type="button"
          className="absolute right-1 top-1 flex h-6 w-6 cursor-grab items-center justify-center rounded-full bg-white/90 text-blue-600 opacity-70 shadow-sm hover:opacity-100 active:cursor-grabbing"
          aria-label={`Drag to reorder ${service.serviceName}`}
          {...attributes}
          {...listeners}
        >
          <MoveHorizontal className="h-4 w-4" />
        </button>
      )}
      <div className={`text-[13px] font-bold leading-tight text-gray-800 ${editable ? 'px-5' : ''}`}>{service.serviceName}</div>
      {service.imageUrl &&
        (link ? (
          <button
            type="button"
            onClick={() => openServiceLinkPopup(link)}
            className="inline-block"
            title={`Open ${link}`}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={service.imageUrl}
              alt=""
              className="mx-auto mt-1 h-12 w-[60px] cursor-pointer object-contain transition hover:scale-110 hover:shadow-md"
            />
          </button>
        ) : (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={service.imageUrl} alt="" className="mx-auto mt-1 h-12 w-[60px] object-contain" />
        ))}
      {service.showCost && service.actualCost && (
        <div className="mt-1 text-[13px] font-bold text-red-600">
          Cost <span className="line-through">{service.actualCost} {service.currencyCode}</span>
        </div>
      )}
    </th>
  );
}

function escapeAttr(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/**
 * CKEditor "Insert media" saves <oembed url="..."></oembed>, which browsers don't render.
 * YouTube URLs become an embedded player built from the parsed video id; anything else becomes a link.
 */
function renderMediaEmbeds(html: string): string {
  return html.replace(/<oembed\s+url\s*=\s*"([^"]*)"\s*>\s*<\/oembed>/gi, (_match, rawUrl: string) => {
    const url = rawUrl.replace(/&amp;/g, '&');
    const embed = toYouTubeEmbed(url);
    if (embed) {
      return `<div class="media-embed"><iframe src="${escapeAttr(embed)}" allow="accelerometer; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowfullscreen></iframe></div>`;
    }
    return /^https?:\/\//i.test(url)
      ? `<a href="${escapeAttr(url)}" target="_blank" rel="noopener noreferrer">${escapeAttr(url)}</a>`
      : '';
  });
}

function toYouTubeEmbed(url: string): string | null {
  try {
    const u = new URL(/^www\./i.test(url) ? `https://${url}` : url);
    const host = u.hostname.toLowerCase().replace(/^(www|m)\./, '');
    let videoId = '';
    if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
      const embedMatch = u.pathname.match(/^\/(?:embed|shorts)\/([^/]+)/);
      videoId = embedMatch?.[1] ?? u.searchParams.get('v') ?? '';
    } else if (host === 'youtu.be') {
      videoId = u.pathname.split('/')[1] ?? '';
    }
    if (!/^[\w-]{6,20}$/.test(videoId)) return null;
    const params = new URLSearchParams();
    const list = u.searchParams.get('list');
    if (list) params.set('list', list);
    let start = u.searchParams.get('start');
    const t = u.searchParams.get('t');
    if (!start && t) {
      const m = t.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/i);
      const seconds = /^\d+$/.test(t)
        ? Number(t)
        : m
          ? Number(m[1] ?? 0) * 3600 + Number(m[2] ?? 0) * 60 + Number(m[3] ?? 0)
          : 0;
      if (seconds > 0) start = String(seconds);
    }
    if (start) params.set('start', start);
    const qs = params.toString();
    return `https://www.youtube.com/embed/${encodeURIComponent(videoId)}${qs ? `?${qs}` : ''}`;
  } catch {
    return null;
  }
}

/** "Get link": choose what the link includes, create it, then copy it. */
function ShareLinkModal({
  courseName,
  coursesCount,
  createLink,
  onClose
}: {
  courseName: string;
  coursesCount: number;
  createLink: (scope: ShareScope) => Promise<string>;
  onClose: () => void;
}) {
  const [scope, setScope] = useState<ShareScope>('current');
  const [link, setLink] = useState('');
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const create = async () => {
    setCreating(true);
    setError('');
    try {
      setLink(await createLink(scope));
    } catch (e) {
      setError(e instanceof Error ? `Error generating link: ${e.message}` : 'Error generating link');
    } finally {
      setCreating(false);
    }
  };

  const changeScope = (next: ShareScope) => {
    setScope(next);
    setLink('');
    setMessage('');
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setMessage('Link copied to clipboard!');
    } catch {
      setMessage('Failed to copy. Please select and copy manually.');
    }
    window.setTimeout(() => setMessage(''), 2000);
  };

  return (
    <div className="fixed inset-0 z-[10005] flex items-center justify-center bg-black/70 p-4" onClick={onClose}>
      <div className="w-full max-w-xl rounded-lg bg-white shadow-xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-gray-200 px-5 py-4">
          <h3 className="text-lg font-semibold text-gray-800">Shareable Link</h3>
          <button type="button" onClick={onClose} className="text-2xl font-bold text-gray-400 hover:text-red-600" aria-label="Close">
            &times;
          </button>
        </div>
        <div className="space-y-3 p-5 text-sm">
          <ShareScopeChoice
            value={scope}
            onChange={changeScope}
            courseName={courseName}
            coursesCount={coursesCount}
            disabled={creating}
          />
          {!link ? (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={create}
                disabled={creating}
                className="inline-flex items-center gap-2 rounded-md bg-blue-600 px-4 py-2 font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
              >
                {creating && <Loader2 className="h-4 w-4 animate-spin" />}
                Create the link
              </button>
            </div>
          ) : (
          <>
          <p>Share this link with anyone to let them view the {shareScopeTitle(scope, courseName)}:</p>
          <div className="flex">
            <input
              readOnly
              value={link}
              onFocus={(e) => e.currentTarget.select()}
              autoFocus
              className="min-w-0 flex-1 rounded-l-md border border-r-0 border-gray-300 bg-gray-50 px-3 py-2 text-gray-700"
            />
            <button
              type="button"
              onClick={copy}
              className="inline-flex items-center gap-1 rounded-r-md bg-blue-600 px-4 py-2 text-white hover:bg-blue-700"
            >
              <Copy className="h-4 w-4" />
              Copy
            </button>
          </div>
          <p className="h-5 text-right text-green-600">{message}</p>
          </>
          )}
          {error && <p className="text-red-600">{error}</p>}
          <p className="text-gray-500">This link will expire in 30 days.</p>
        </div>
      </div>
    </div>
  );
}
