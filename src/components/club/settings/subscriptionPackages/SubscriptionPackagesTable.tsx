'use client';

import { useEffect, useState } from 'react';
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
import { Check, Copy, Flag, GripVertical, Loader2, MapPin, MoveHorizontal, Trophy, UserCog, Users, X } from 'lucide-react';
import { authFetch, formatMoney, type PackageService, type PackageTableRow, type SubscriptionReference } from './types';
import StatusToast, { type Toast } from './StatusToast';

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

type TableResponse = { services: PackageService[]; packages: PackageTableRow[]; banner?: ClubBanner | null };

type Props = {
  /** Authenticated club view (editable column order + Get link) or public shared view. */
  mode: 'club' | 'shared';
  fromPricelistId?: string | null;
  shareData?: string;
  shareToken?: string;
};

/** "All subscription packages" table. Legacy: clubsetting_subscription_packages.ctp */
export default function SubscriptionPackagesTable({ mode, fromPricelistId, shareData, shareToken }: Props) {
  const editable = mode === 'club';
  const [services, setServices] = useState<PackageService[]>([]);
  const [packages, setPackages] = useState<PackageTableRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [activePackageId, setActivePackageId] = useState<string | null>(null);
  const [popupService, setPopupService] = useState<{ service: PackageService; top: number; left: number } | null>(null);
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [shareLink, setShareLink] = useState<string | null>(null);
  const [reordering, setReordering] = useState(false);
  const [toast, setToast] = useState<Toast | null>(null);
  const [banner, setBanner] = useState<ClubBanner | null>(null);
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
      setPopupService(null);
      setImageUrl(null);
      setVideoUrl(null);
      setShareLink(null);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  const currency = services.find((s) => s.currencyCode)?.currencyCode || 'EUR';
  const activePackage = packages.find((p) => p.id === activePackageId) ?? null;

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

  const generateLink = async () => {
    setToast({ type: 'info', message: 'Generating shareable link...' });
    try {
      const response = await authFetch<{ link: string }>('/api/club/settings/subscription-packages', {
        method: 'POST',
        body: JSON.stringify({ action: 'share-link' })
      });
      setShareLink(response.link);
      setToast({ type: 'success', message: 'Shareable link generated' });
    } catch (e) {
      setToast({ type: 'error', message: e instanceof Error ? `Error generating link: ${e.message}` : 'Error generating link' });
    }
  };

  const openServicePopup = (event: React.MouseEvent<HTMLElement>, service: PackageService) => {
    event.stopPropagation();
    const rect = event.currentTarget.getBoundingClientRect();
    const panelWidth = 320;
    let left = rect.right + 10;
    if (left + panelWidth > window.innerWidth) left = Math.max(8, rect.left - panelWidth - 10);
    setPopupService({ service, top: Math.max(8, rect.top - 80), left });
  };

  return (
    <div className="p-4 lg:p-6">
      <StatusToast toast={toast} onClose={() => setToast(null)} />
      {mode === 'shared' && banner && <ClubBannerHeader banner={banner} />}
      <section className="rounded-md border border-gray-200 bg-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-t-md bg-[#0060c0] px-4 py-2 text-sm font-bold text-white">
          <span>Subscription Packages</span>
          {editable && (
            <span className="flex items-center gap-5">
              <button type="button" onClick={generateLink} className="hover:underline">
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
                      <SortableContext items={services.map((s) => s.id)} strategy={horizontalListSortingStrategy}>
                        <tr className="bg-gray-100">
                          <th className="sticky left-0 top-0 z-30 min-w-[170px] bg-gray-100 px-3 py-3 text-center font-bold text-red-600 shadow-[2px_0_4px_-2px_rgba(0,0,0,0.25)]">
                            Special Packages
                          </th>
                          <th className="sticky top-0 z-20 min-w-[150px] bg-gray-100 px-3 py-3 text-center font-bold text-red-600">
                            Subscription
                            <br />
                            of reference
                          </th>
                          <th className="sticky top-0 z-20 min-w-[110px] bg-gray-100 px-3 py-3 text-center font-bold text-red-600">
                            Total cost
                          </th>
                          {services.map((service) => (
                            <ServiceHeader
                              key={service.id}
                              service={service}
                              editable={editable && !reordering}
                              onImageClick={openServicePopup}
                            />
                          ))}
                        </tr>
                      </SortableContext>
                    </DndContext>
                  </thead>
                  <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleRowDragEnd}>
                    <SortableContext items={packages.map((p) => p.id)} strategy={verticalListSortingStrategy}>
                      <tbody>
                        {packages.length === 0 ? (
                          <tr>
                            <td colSpan={services.length + 3} className="px-4 py-8 text-center text-gray-500">
                              No subscription packages found with &quot;put_table&quot; enabled.
                            </td>
                          </tr>
                        ) : (
                          packages.map((pkg) => (
                            <PackageRow
                              key={pkg.id}
                              pkg={pkg}
                              services={services}
                              currency={currency}
                              active={pkg.id === activePackageId}
                              draggable={editable && !reordering && packages.length > 1}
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

      {popupService && (
        <ServicePopup
          {...popupService}
          onClose={() => setPopupService(null)}
          onImage={(url) => {
            setPopupService(null);
            setImageUrl(url);
          }}
          onVideo={(url) => {
            setPopupService(null);
            setVideoUrl(url);
          }}
        />
      )}

      {imageUrl && (
        <Overlay onClose={() => setImageUrl(null)} dark>
          <div className="relative max-h-[90vh] max-w-[90vw] bg-white p-2" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              onClick={() => setImageUrl(null)}
              className="absolute -top-10 right-0 text-3xl font-bold text-white hover:text-red-500"
              aria-label="Close"
            >
              &times;
            </button>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={imageUrl} alt="Service" className="max-h-[85vh] min-w-[150px] rounded-md object-contain" />
          </div>
        </Overlay>
      )}

      {videoUrl && (
        <Overlay onClose={() => setVideoUrl(null)}>
          <div
            className="relative w-[90vw] max-w-3xl rounded-lg bg-black p-10"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setVideoUrl(null)}
              className="absolute right-2 top-2 rounded bg-black/40 px-2 text-2xl font-bold text-white hover:bg-red-600"
              aria-label="Close"
            >
              &times;
            </button>
            <VideoPlayer url={videoUrl} />
          </div>
        </Overlay>
      )}

      {shareLink && <ShareLinkModal link={shareLink} onClose={() => setShareLink(null)} />}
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
          `${pkg.totalCost.toFixed(2)} ${currency}`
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

function ServiceHeader({
  service,
  editable,
  onImageClick
}: {
  service: PackageService;
  editable: boolean;
  onImageClick: (event: React.MouseEvent<HTMLElement>, service: PackageService) => void;
}) {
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
      {service.imageUrl && (
        <button type="button" onClick={(e) => onImageClick(e, service)} className="inline-block">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={service.imageUrl}
            alt={service.serviceName}
            className="mx-auto mt-1 h-12 w-[60px] object-contain transition hover:scale-110 hover:shadow-md"
          />
        </button>
      )}
      {service.showCost && service.actualCost && (
        <div className="mt-1 text-[13px] font-bold text-red-600">
          Cost <span className="line-through">{service.actualCost} {service.currencyCode}</span>
        </div>
      )}
    </th>
  );
}

function ServicePopup({
  service,
  top,
  left,
  onClose,
  onImage,
  onVideo
}: {
  service: PackageService;
  top: number;
  left: number;
  onClose: () => void;
  onImage: (url: string) => void;
  onVideo: (url: string) => void;
}) {
  useEffect(() => {
    const onClick = () => onClose();
    const timer = window.setTimeout(() => document.addEventListener('click', onClick), 0);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('click', onClick);
    };
  }, [onClose]);

  const images = [service.image1Url, service.image2Url].filter(Boolean) as string[];

  return (
    <div
      className="fixed z-[9999] min-w-[200px] rounded-md border-2 border-gray-300 bg-white p-4 shadow-xl"
      style={{ top, left }}
      onClick={(e) => e.stopPropagation()}
    >
      <div className="mb-2 flex items-center justify-between gap-4 border-b border-gray-200 pb-2">
        <span className="text-sm font-bold text-gray-800">{service.serviceName || 'Service Details'}</span>
        <button type="button" onClick={onClose} className="text-xl font-bold leading-none text-gray-400 hover:text-red-600" aria-label="Close">
          &times;
        </button>
      </div>
      <div className="flex items-center gap-3">
        {images.length > 0 && (
          <div className="flex items-center gap-2">
            {images.map((src) => (
              <button key={src} type="button" onClick={() => onImage(src)} title="Click to view larger image">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={src} alt={service.serviceName} className="h-16 w-[75px] rounded border border-gray-300 object-cover transition hover:scale-105" />
              </button>
            ))}
          </div>
        )}
        <div className={images.length > 0 ? 'border-l border-gray-300 pl-3' : ''}>
          {service.videoUrl ? (
            <button
              type="button"
              onClick={() => onVideo(service.videoUrl)}
              className="whitespace-nowrap rounded bg-blue-600 px-4 py-2 text-xs text-white hover:bg-blue-700"
            >
              View Video
            </button>
          ) : (
            <span className="whitespace-nowrap text-xs italic text-gray-400">No link</span>
          )}
        </div>
      </div>
    </div>
  );
}

function Overlay({ children, onClose, dark = false }: { children: React.ReactNode; onClose: () => void; dark?: boolean }) {
  return (
    <div
      className={`fixed inset-0 z-[10001] flex items-center justify-center p-5 ${dark ? 'bg-black/90' : 'bg-black/70'}`}
      onClick={onClose}
    >
      {children}
    </div>
  );
}

/** YouTube links become embeds; direct mp4/webm/ogg play natively; other http(s) links load in an iframe. */
function VideoPlayer({ url }: { url: string }) {
  const trimmed = url.trim();
  if (/\.(mp4|webm|ogg)(\?.*)?$/i.test(trimmed)) {
    return <video src={trimmed} controls autoPlay className="max-h-[70vh] w-full rounded-md" />;
  }
  const src = toYouTubeEmbed(trimmed) ?? (/^https?:\/\//i.test(trimmed) ? trimmed : null);
  if (!src) return <p className="text-center text-white">Invalid video link.</p>;
  return (
    <div className="relative w-full overflow-hidden rounded-md pb-[56.25%]">
      <iframe
        src={src}
        className="absolute inset-0 h-full w-full border-0"
        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
        allowFullScreen
      />
    </div>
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

function ShareLinkModal({ link, onClose }: { link: string; onClose: () => void }) {
  const [message, setMessage] = useState('');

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
          <p>Share this link with anyone to let them view this subscription packages table:</p>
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
          <p className="text-gray-500">This link will expire in 30 days.</p>
        </div>
      </div>
    </div>
  );
}
