'use client';

import { useMemo, useState } from 'react';
import { Search } from 'lucide-react';

export default function SharedArchiveTable({ columns, rows }: { columns: string[]; rows: string[][] }) {
  const [query, setQuery] = useState('');
  const visible = useMemo(() => {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    if (words.length === 0) return rows;
    return rows.filter((row) => {
      const text = row.join(' ').toLowerCase();
      return words.every((word) => text.includes(word));
    });
  }, [query, rows]);

  return (
    <div className="p-4">
      <label className="mb-3 flex max-w-sm items-center gap-2 rounded border border-gray-300 px-3 py-2">
        <Search className="h-4 w-4 text-gray-500" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search"
          className="w-full text-sm outline-none"
        />
      </label>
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
              visible.map((row, rowIndex) => (
                <tr key={rowIndex} className="border-t text-gray-800">
                  {columns.map((_, index) => (
                    <td key={index} className="whitespace-nowrap px-3 py-2">
                      {row[index] || '-'}
                    </td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
