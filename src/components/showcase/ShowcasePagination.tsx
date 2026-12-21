'use client';

import { ChevronLeft, ChevronRight, ChevronsLeft } from 'lucide-react';

export const SHOWCASE_PAGE_SIZES = [6, 12, 24] as const;
export type ShowcasePageSize = (typeof SHOWCASE_PAGE_SIZES)[number];

const PAGE_SIZE_LABELS: Record<ShowcasePageSize, string> = {
  6: '6 (2 rows)',
  12: '12 (4 rows)',
  24: '24 (8 rows)',
};

function visiblePageNumbers(page: number, totalPages: number): number[] {
  if (totalPages <= 7) {
    return Array.from({ length: totalPages }, (_, i) => i + 1);
  }
  const pages = new Set<number>([1, totalPages, page]);
  for (let d = 1; d <= 2; d++) {
    if (page - d >= 1) pages.add(page - d);
    if (page + d <= totalPages) pages.add(page + d);
  }
  return Array.from(pages).sort((a, b) => a - b);
}

type Props = {
  page: number;
  totalPages: number;
  pageSize: ShowcasePageSize;
  onPageChange: (page: number) => void;
  onPageSizeChange: (size: ShowcasePageSize) => void;
  /** When true, only render the page-size select (for toolbars). */
  sizeSelectOnly?: boolean;
  /** When true, only render Home / Prev / numbers / Next. */
  buttonsOnly?: boolean;
  className?: string;
  sizeSelectClassName?: string;
};

export function ShowcasePageSizeSelect({
  pageSize,
  onPageSizeChange,
  className = '',
}: {
  pageSize: ShowcasePageSize;
  onPageSizeChange: (size: ShowcasePageSize) => void;
  className?: string;
}) {
  return (
    <label className={`text-sm text-slate-600 ${className}`}>
      <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500">
        Users per page
      </span>
      <select
        value={pageSize}
        onChange={(e) => onPageSizeChange(Number(e.target.value) as ShowcasePageSize)}
        className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 outline-none focus:ring-2 focus:ring-slate-100"
      >
        {SHOWCASE_PAGE_SIZES.map((n) => (
          <option key={n} value={n}>
            {PAGE_SIZE_LABELS[n]}
          </option>
        ))}
      </select>
    </label>
  );
}

export default function ShowcasePagination({
  page,
  totalPages,
  pageSize,
  onPageChange,
  onPageSizeChange,
  sizeSelectOnly,
  buttonsOnly,
  className = '',
  sizeSelectClassName = '',
}: Props) {
  if (sizeSelectOnly) {
    return (
      <ShowcasePageSizeSelect
        pageSize={pageSize}
        onPageSizeChange={onPageSizeChange}
        className={sizeSelectClassName}
      />
    );
  }

  const nums = visiblePageNumbers(page, totalPages);
  const btn =
    'inline-flex items-center justify-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40';
  const active =
    'inline-flex min-w-[2rem] items-center justify-center rounded-lg bg-slate-900 px-2.5 py-1.5 text-xs font-semibold text-white';

  return (
    <div className={`flex flex-wrap items-center justify-between gap-3 ${className}`}>
      {!buttonsOnly ? (
        <ShowcasePageSizeSelect
          pageSize={pageSize}
          onPageSizeChange={onPageSizeChange}
          className={sizeSelectClassName}
        />
      ) : (
        <span className="text-xs text-slate-500">
          Page {page} of {totalPages}
        </span>
      )}

      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          className={btn}
          disabled={page <= 1}
          onClick={() => onPageChange(1)}
          title="First page"
        >
          <ChevronsLeft className="h-3.5 w-3.5" />
          Home
        </button>
        <button
          type="button"
          className={btn}
          disabled={page <= 1}
          onClick={() => onPageChange(page - 1)}
          title="Previous page"
        >
          <ChevronLeft className="h-3.5 w-3.5" />
          Prev
        </button>
        {nums.map((n, i) => {
          const prev = nums[i - 1];
          const gap = prev != null && n - prev > 1;
          return (
            <span key={n} className="inline-flex items-center gap-1.5">
              {gap ? <span className="px-0.5 text-slate-400">…</span> : null}
              <button
                type="button"
                className={n === page ? active : btn}
                onClick={() => onPageChange(n)}
                aria-current={n === page ? 'page' : undefined}
              >
                {n}
              </button>
            </span>
          );
        })}
        <button
          type="button"
          className={btn}
          disabled={page >= totalPages}
          onClick={() => onPageChange(page + 1)}
          title="Next page"
        >
          Next
          <ChevronRight className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}

export function paginateItems<T>(items: T[], page: number, pageSize: number): T[] {
  const start = (Math.max(1, page) - 1) * pageSize;
  return items.slice(start, start + pageSize);
}

export function totalPagesFor(count: number, pageSize: number): number {
  return Math.max(1, Math.ceil(Math.max(0, count) / pageSize));
}
