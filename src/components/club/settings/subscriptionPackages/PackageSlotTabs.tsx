'use client';

import { CheckCircle2 } from 'lucide-react';
import type { PackageSlotSummary } from './types';

const SLOT_LABEL = ['Package one', 'Package two', 'Package three'];

export function packageSlotLabel(slot: number): string {
  return SLOT_LABEL[slot - 1] ?? `Package ${slot}`;
}

/** Adds `?slot=` (2, 3) to a list price page link; package 1 keeps the plain link. */
export function withPackageSlot(href: string, slot: number): string {
  return slot > 1 ? `${href}${href.includes('?') ? '&' : '?'}slot=${slot}` : href;
}

/**
 * The 3 Special Packages a subscription (list price) can have. Each one has its own name, cost, services
 * and features, and is shown in "All subscription packages" when its own checkbox is ticked.
 */
export default function PackageSlotTabs({
  slots,
  active,
  onSelect
}: {
  slots: PackageSlotSummary[];
  active: number;
  onSelect: (slot: number) => void;
}) {
  return (
    <div className="px-4 pt-4">
      <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-gray-600">
        Special Packages of this subscription (up to {slots.length})
      </p>
      <div className="grid gap-2 sm:grid-cols-3" role="tablist" aria-label="Special Packages of this subscription">
        {slots.map((item) => {
          const selected = item.slot === active;
          return (
            <button
              key={item.slot}
              type="button"
              role="tab"
              aria-selected={selected}
              onClick={() => !selected && onSelect(item.slot)}
              className={`flex min-w-0 flex-col items-start rounded-md border-2 px-3 py-2 text-left transition ${
                selected ? 'border-red-600 bg-red-50' : 'border-gray-200 bg-white hover:border-gray-400'
              }`}
            >
              <span className={`text-sm font-bold ${selected ? 'text-red-700' : 'text-gray-800'}`}>
                {packageSlotLabel(item.slot)}
              </span>
              <span className="w-full truncate text-xs text-gray-600" title={item.packageName || undefined}>
                {item.packageName || (item.exists ? 'No name yet' : 'Empty')}
              </span>
              <span
                className={`mt-1 inline-flex items-center gap-1 text-[11px] font-semibold ${
                  item.putTable ? 'text-green-700' : 'text-gray-400'
                }`}
              >
                {item.putTable && <CheckCircle2 className="h-3.5 w-3.5" />}
                {item.putTable ? 'In "Subscription packages"' : 'Not in "Subscription packages"'}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
