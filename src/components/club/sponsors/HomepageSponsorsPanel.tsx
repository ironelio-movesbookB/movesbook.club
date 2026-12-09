'use client';

import { useEffect, useMemo, useState } from 'react';
import type { SponsorSlotItem } from '@/lib/club/sponsors/sponsorSlotTypes';
import { useSponsorViews } from '@/components/club/sponsors/SponsorSlot';
import { getAuthHeaders } from '@/lib/club/servicePurchasesClient';

type Props = {
  /** When set, load placements for this org only; otherwise merge all memberships (athlete). */
  orgId?: string | null;
  /** Max sponsors visible at once (1 or 2). Athlete merge uses the API value. */
  slots?: 1 | 2;
  compact?: boolean;
  className?: string;
  /** Dark header like MY PAGE banner column. */
  variant?: 'banner' | 'sidebar';
};

function useHomepageSponsors(orgId?: string | null) {
  const [items, setItems] = useState<SponsorSlotItem[]>([]);
  const [slots, setSlots] = useState<1 | 2>(1);

  useEffect(() => {
    let cancelled = false;
    const run = async () => {
      try {
        if (orgId) {
          const res = await fetch(
            `/api/public/sponsors/placements?org=${encodeURIComponent(orgId)}&sections=user_homepage`,
          );
          const d = res.ok ? await res.json() : { items: [], slots: 1 };
          if (!cancelled) {
            setItems(d.items ?? []);
            setSlots(d.slots === 2 ? 2 : 1);
          }
          return;
        }
        const res = await fetch('/api/athlete/homepage-sponsors', {
          headers: getAuthHeaders(),
        });
        const d = res.ok ? await res.json() : { items: [], slots: 1 };
        if (!cancelled) {
          setItems(d.items ?? []);
          setSlots(d.slots === 2 ? 2 : 1);
        }
      } catch {
        if (!cancelled) {
          setItems([]);
          setSlots(1);
        }
      }
    };
    void run();
    return () => {
      cancelled = true;
    };
  }, [orgId]);

  return { items, slots };
}

function SponsorCard({ item, compact, solo }: { item: SponsorSlotItem; compact?: boolean; solo?: boolean }) {
  const body = item.embedHtml ? (
    <div
      className={`sponsor-embed overflow-hidden ${compact ? 'min-h-[72px] text-[11px]' : 'min-h-[96px] text-xs'}`}
      // Sponsor-admin pasted embed (iframe/HTML). Only club/team operators can set this field.
      dangerouslySetInnerHTML={{ __html: item.embedHtml }}
    />
  ) : item.imageUrl ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={item.imageUrl}
      alt={item.name}
      className={
        compact
          ? 'h-14 w-full object-contain bg-white'
          : item.kind === 'banner'
            ? `w-full rounded object-cover${solo ? ' max-h-40' : ''}`
            : `mx-auto max-w-full object-contain${solo ? ' h-24' : ' h-16'}`
      }
    />
  ) : (
    <div className="flex h-14 items-center justify-center bg-gray-200 text-[10px] text-gray-500">
      {item.name}
    </div>
  );

  if (item.clickUrl) {
    return (
      <a
        href={item.clickUrl}
        target="_blank"
        rel="noopener noreferrer sponsored"
        title={item.name}
        className={`block overflow-hidden rounded border border-gray-200 p-2 ${solo ? 'bg-black/80 text-white' : 'bg-white/90'}`}
      >
        {body}
        <div className={`mt-1 truncate text-[11px] font-medium ${solo ? 'text-blue-200' : 'text-blue-700'}`}>{item.name}</div>
      </a>
    );
  }
  return (
    <div
      title={item.name}
      className={`overflow-hidden rounded border border-gray-200 p-2 ${solo ? 'bg-black/80 text-white' : 'bg-white/90'}`}
    >
      {body}
      <div className="mt-1 truncate text-[11px] font-medium text-gray-800">{item.name}</div>
    </div>
  );
}

/** User Homepage SPONSORED rotator (1 or 2 at a time, per-sponsor delay). */
export default function HomepageSponsorsPanel({
  orgId,
  slots: slotsProp,
  compact,
  className = '',
  variant = 'sidebar',
}: Props) {
  const loaded = useHomepageSponsors(orgId ?? null);
  const items = loaded.items;
  const slots = slotsProp ?? loaded.slots;
  useSponsorViews(items);

  const [tick, setTick] = useState(0);
  const delayMs = useMemo(() => {
    if (items.length === 0) return 5000;
    const delays = items.map((i) => Math.max(1, Number(i.delaySec) || 5));
    return Math.round((delays.reduce((a, b) => a + b, 0) / delays.length) * 1000);
  }, [items]);

  useEffect(() => {
    if (items.length <= slots) return;
    const id = window.setInterval(() => setTick((t) => t + 1), delayMs);
    return () => window.clearInterval(id);
  }, [items.length, slots, delayMs]);

  const start = items.length <= slots ? 0 : (tick * slots) % items.length;
  const visible: SponsorSlotItem[] = [];
  for (let i = 0; i < Math.min(slots, items.length); i += 1) {
    if (items.length === 0) break;
    visible.push(items[(start + i) % items.length]!);
  }

  const soloOnHomepage = items.length === 1 && visible.length === 1;

  if (items.length === 0 && variant !== 'banner') return null;

  const bodyClass = soloOnHomepage
    ? 'flex flex-1 flex-col items-center justify-center bg-black p-3'
    : variant === 'banner'
      ? 'flex-1 space-y-2 overflow-y-auto bg-[#e8e8e8] p-2'
      : 'flex-1 space-y-2 overflow-y-auto border-b border-gray-300 bg-white p-3';

  return (
    <div className={className}>
      {variant === 'banner' ? (
        <div className="bg-[#222] px-2 py-2 text-center text-xs font-bold tracking-widest text-white">
          SPONSORED
        </div>
      ) : (
        <div className="bg-gray-900 px-3 py-2 text-xs font-bold tracking-wide text-white">SPONSORED</div>
      )}
      <div className={bodyClass}>
        {visible.length === 0 ? (
          <div className="flex h-16 items-center justify-center text-[11px] text-gray-500">—</div>
        ) : (
          visible.map((item) => (
            <div
              key={`${item.id}-${item.section}-${item.imageUrl ?? ''}`}
              className={soloOnHomepage ? 'w-full max-w-md' : undefined}
            >
              <SponsorCard item={item} compact={compact} solo={soloOnHomepage} />
            </div>
          ))
        )}
      </div>
    </div>
  );
}
