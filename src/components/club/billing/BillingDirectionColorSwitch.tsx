'use client';

import { ArrowLeftRight } from 'lucide-react';
import { useBillingDirectionColors } from '@/components/club/billing/useBillingDirectionColors';

/** Toggle Issued ↔ Received color mapping (shared preference with invoices). */
export default function BillingDirectionColorSwitch({
  issuedLabel = 'Issued',
  receivedLabel = 'Received',
}: {
  issuedLabel?: string;
  receivedLabel?: string;
}) {
  const { directionColors, toggleDirectionColors } = useBillingDirectionColors();

  return (
    <button
      type="button"
      onClick={toggleDirectionColors}
      title="Switch Issued and Received colors"
      className="inline-flex items-center gap-2 rounded border border-gray-300 bg-white px-2.5 py-1.5 text-sm font-medium text-gray-800 hover:bg-gray-50"
    >
      <ArrowLeftRight className="h-3.5 w-3.5" />
      Switch colors
      <span className="inline-flex items-center gap-1.5 pl-1">
        <span
          className="rounded px-1.5 py-0.5 text-[10px] font-bold text-white"
          style={{ backgroundColor: directionColors.outgoing }}
        >
          {issuedLabel}
        </span>
        <span
          className="rounded px-1.5 py-0.5 text-[10px] font-bold text-white"
          style={{ backgroundColor: directionColors.incoming }}
        >
          {receivedLabel}
        </span>
      </span>
    </button>
  );
}
