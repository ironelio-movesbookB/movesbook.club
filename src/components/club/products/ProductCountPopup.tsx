'use client';

import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { formatEuro } from '@/lib/club/servicePurchasesClient';

export type ProductCountLine = {
  name: string;
  quantity: number;
  /** Unit price when available (Orders / product sales). */
  price?: number;
};

export default function ProductCountPopup({
  count,
  lines,
  label,
}: {
  count?: number;
  lines: ProductCountLine[];
  /** Custom trigger text (e.g. order number). Defaults to the product count. */
  label?: string;
}) {
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const totalQty = count ?? lines.reduce((sum, line) => sum + line.quantity, 0);
  const trigger = label ?? String(totalQty);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [open]);

  if (!label && !totalQty && lines.length === 0) return <span>-</span>;

  const dialog =
    open && mounted
      ? createPortal(
          <div
            className="fixed inset-0 z-[100] flex items-center justify-center bg-black/40 p-4"
            role="dialog"
            aria-modal="true"
            aria-label="Products purchased"
            onClick={() => setOpen(false)}
          >
            <div
              className="max-h-[80vh] w-full max-w-2xl overflow-auto rounded-lg bg-white p-4 shadow-xl"
              onClick={(event) => event.stopPropagation()}
            >
              <div className="mb-3 flex items-center justify-between gap-3">
                <h3 className="text-sm font-semibold text-gray-900">Products purchased</h3>
                <button
                  type="button"
                  className="text-sm text-gray-500 hover:text-gray-800"
                  onClick={() => setOpen(false)}
                >
                  Close
                </button>
              </div>

              {lines.length === 0 ? (
                <p className="text-sm text-gray-600">No product lines were stored for this selling.</p>
              ) : (
                <table className="w-full border-collapse text-sm text-gray-800">
                  <thead>
                    <tr className="border-b border-gray-200 text-left text-xs uppercase tracking-wide text-gray-500">
                      <th className="pb-2 pr-3 font-semibold">Product</th>
                      <th className="pb-2 px-3 font-semibold text-right whitespace-nowrap">Unit price</th>
                      <th className="pb-2 px-3 font-semibold text-right whitespace-nowrap">Qty</th>
                      <th className="pb-2 pl-3 font-semibold text-right whitespace-nowrap">Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {lines.map((line, index) => {
                      const unit = Number(line.price);
                      const hasPrice = Number.isFinite(unit);
                      const lineTotal = hasPrice ? unit * line.quantity : null;
                      return (
                        <tr key={`${line.name}-${index}`} className="border-b border-gray-100 last:border-0">
                          <td className="py-2 pr-3 align-top">{line.name}</td>
                          <td className="py-2 px-3 text-right tabular-nums whitespace-nowrap align-top">
                            {hasPrice ? formatEuro(unit) : '—'}
                          </td>
                          <td className="py-2 px-3 text-right tabular-nums whitespace-nowrap align-top">
                            × {line.quantity}
                          </td>
                          <td className="py-2 pl-3 text-right font-medium tabular-nums whitespace-nowrap align-top">
                            {lineTotal != null ? formatEuro(lineTotal) : '—'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>
          </div>,
          document.body,
        )
      : null;

  return (
    <>
      <button
        type="button"
        className="font-semibold text-teal-800 underline"
        onClick={() => setOpen(true)}
      >
        {trigger}
      </button>
      {dialog}
    </>
  );
}
