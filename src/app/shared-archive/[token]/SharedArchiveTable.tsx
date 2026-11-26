'use client';

import { useMemo, useState } from 'react';
import { Printer, Search } from 'lucide-react';

type Props = {
  shareToken: string;
  columns: string[];
  rows: string[][];
  /** Parallel public paths (e.g. /club-receipts/<token>) for receipt shares. */
  rowLinks?: string[];
  /** Parallel selected archive row ids (receipt ids when this is a receipts share). */
  rowIds?: string[];
};

export default function SharedArchiveTable({
  shareToken,
  columns,
  rows,
  rowLinks = [],
  rowIds = [],
}: Props) {
  const [query, setQuery] = useState('');
  const visible = useMemo(() => {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    if (words.length === 0) {
      return rows.map((row, index) => ({ row, index }));
    }
    return rows
      .map((row, index) => ({ row, index }))
      .filter(({ row }) => {
        const text = row.join(' ').toLowerCase();
        return words.every((word) => text.includes(word));
      });
  }, [query, rows]);

  const openRow = (index: number) => {
    const link = rowLinks[index]?.trim() || '';
    if (link) {
      window.open(link, '_blank', 'noopener,noreferrer');
      return;
    }
    const id = rowIds[index]?.trim() || '';
    if (!id) return;
    window.open(
      `/api/public/shared-archive/${encodeURIComponent(shareToken)}/receipt?id=${encodeURIComponent(id)}&redirect=1`,
      '_blank',
      'noopener,noreferrer',
    );
  };

  return (
    <div className="p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 no-print">
        <label className="flex max-w-sm flex-1 items-center gap-2 rounded border border-gray-300 px-3 py-2">
          <Search className="h-4 w-4 text-gray-500" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search"
            className="w-full text-sm outline-none"
          />
        </label>
        <button
          type="button"
          onClick={() => window.print()}
          className="inline-flex items-center gap-1.5 rounded bg-gray-800 px-3 py-2 text-sm font-semibold text-white hover:bg-gray-900"
        >
          <Printer className="h-4 w-4" />
          Print PDF
        </button>
      </div>
      <div className="overflow-x-auto rounded-lg border">
        <table className="w-max min-w-full text-sm">
          <thead className="bg-teal-800 text-white">
            <tr>
              {columns.map((column, index) => (
                <th key={index} className="whitespace-nowrap px-3 py-2 text-left">
                  {column}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {visible.length === 0 ? (
              <tr>
                <td colSpan={Math.max(columns.length, 1)} className="px-3 py-8 text-center text-gray-500">
                  No records found.
                </td>
              </tr>
            ) : (
              visible.map(({ row, index }) => {
                const clickable = Boolean(rowLinks[index]?.trim() || rowIds[index]?.trim());
                return (
                  <tr
                    key={index}
                    className={`border-t text-gray-800 ${clickable ? 'cursor-pointer hover:bg-teal-50' : ''}`}
                    onClick={() => {
                      if (clickable) openRow(index);
                    }}
                    title={clickable ? 'Open receipt' : undefined}
                  >
                    {columns.map((_, colIndex) => (
                      <td key={colIndex} className="whitespace-nowrap px-3 py-2">
                        {row[colIndex] || '-'}
                      </td>
                    ))}
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
      <style jsx global>{`
        @media print {
          .no-print {
            display: none !important;
          }
          body {
            background: white !important;
          }
        }
      `}</style>
    </div>
  );
}
