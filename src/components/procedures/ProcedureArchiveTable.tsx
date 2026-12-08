'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { Column, Member } from './types';
import { registerArchiveSnapshot } from '@/lib/club/archives/archiveShareSelection';
import ArchiveSortHeader from '@/components/procedures/ArchiveSortHeader';
import {
  isColumnSortable,
  nextArchiveSort,
  sortArchiveRows,
  type ArchiveSortState,
} from '@/components/procedures/archiveColumnSort';

type Props = {
  columns: Column[];
  rows: Member[];
  selectedId?: string | null;
  onRowClick?: (row: Member) => void;
  onRowDoubleClick?: (row: Member) => void;
  loading?: boolean;
  emptyMessage?: string;
  /** Multi-select checkboxes (Archive of Deadlines → pay more). */
  selectable?: boolean;
  /** When true, all rows with an id can be selected (alias for selectOnlyOpenRest=false). */
  selectableAll?: boolean;
  selectedIds?: Set<string>;
  onToggleSelect?: (row: Member) => void;
  onToggleSelectAll?: (checked: boolean) => void;
  /**
   * When selectable: only rows with Rest > 0 can be checked (deadline pay flow).
   * Set false for archives where every row is selectable (e.g. Cash movements).
   */
  selectOnlyOpenRest?: boolean;
  /**
   * Optional controlled sort. When `onSortChange` is set, the table does not
   * reorder rows itself (parent / API should). Otherwise sorts the current page client-side.
   */
  sort?: ArchiveSortState | null;
  /** Initial client sort when uncontrolled (e.g. Date desc = record creation / Most recent). */
  defaultSort?: ArchiveSortState | null;
  onSortChange?: (next: ArchiveSortState) => void;
  /** Extra classes on each data row (e.g. status text color). */
  getRowClassName?: (row: Member) => string;
  /** Grid lines around every cell (header and body). */
  bordered?: boolean;
};

const ACTION_KEYS = new Set(['view', 'edit', 'delete', 'options']);
/** Button columns left out of the shared snapshot. */
const NON_SHARED_KEYS = new Set(['print']);

export default function ProcedureArchiveTable({
  columns,
  rows,
  selectedId,
  onRowClick,
  onRowDoubleClick,
  loading,
  emptyMessage = 'No records found.',
  selectable,
  selectableAll = false,
  selectedIds,
  onToggleSelect,
  onToggleSelectAll,
  selectOnlyOpenRest = true,
  sort: controlledSort,
  defaultSort = null,
  onSortChange,
  getRowClassName,
  bordered = false,
}: Props) {
  const cellBorder = bordered ? 'border border-gray-300' : '';
  const [internalSort, setInternalSort] = useState<ArchiveSortState | null>(
    defaultSort ?? null,
  );
  const sort = controlledSort !== undefined ? controlledSort : internalSort;
  const clientSort = !onSortChange;

  const displayRows = useMemo(
    () => (clientSort ? sortArchiveRows(rows, sort) : rows),
    [clientSort, rows, sort],
  );

  function handleSort(key: keyof Member) {
    const next = nextArchiveSort(sort, key);
    if (onSortChange) onSortChange(next);
    else setInternalSort(next);
  }

  const rowIsCheckable = (r: Member) =>
    Boolean(r.id) &&
    (selectableAll || !selectOnlyOpenRest || (r.rest ?? 0) > 0);
  const selectableRows = displayRows.filter(rowIsCheckable);
  const allSelectableChecked =
    selectableRows.length > 0 &&
    selectableRows.every((r) => r.id && selectedIds?.has(r.id));

  // Wide archives scroll sideways, so the trailing action columns are pinned to the right edge as
  // a single cell and stay reachable without scrolling.
  let actionCount = 0;
  for (let i = columns.length - 1; i >= 0; i -= 1) {
    if (!ACTION_KEYS.has(String(columns[i]!.key))) break;
    actionCount += 1;
  }
  const dataColumns =
    actionCount > 0 ? columns.slice(0, columns.length - actionCount) : columns;
  const actionColumns =
    actionCount > 0 ? columns.slice(columns.length - actionCount) : [];

  const colSpan =
    dataColumns.length +
    (actionColumns.length > 0 ? 1 : 0) +
    (selectable ? 1 : 0);
  const pinActions = actionColumns.length > 0;

  const tableRef = useRef<HTMLTableElement>(null);
  const sharedColumns = dataColumns.filter((col) => !NON_SHARED_KEYS.has(String(col.key)));
  const sharedKeys = JSON.stringify(sharedColumns.map((col) => String(col.key)));
  const sharedHeaders = JSON.stringify(sharedColumns.map((col) => String(col.header)));
  useEffect(() => {
    const keys = JSON.parse(sharedKeys) as string[];
    const headers = JSON.parse(sharedHeaders) as string[];
    return registerArchiveSnapshot(() => {
      const table = tableRef.current;
      if (!table || !selectedIds || selectedIds.size === 0) return null;
      const rows: string[][] = [];
      const rowIds: string[] = [];
      table.querySelectorAll<HTMLTableRowElement>('tbody tr[data-row-id]').forEach((tr) => {
        const id = tr.dataset.rowId ?? '';
        if (!selectedIds.has(id)) return;
        rowIds.push(id);
        rows.push(
          keys.map((key) => {
            const cell = tr.querySelector<HTMLElement>(`td[data-col="${CSS.escape(key)}"]`);
            return (cell?.textContent ?? '').replace(/\s+/g, ' ').trim();
          }),
        );
      });
      if (rows.length === 0) return null;
      const emails = [
        ...new Set(
          displayRows
            .filter((row) => row.id && selectedIds.has(row.id) && row.email?.trim())
            .map((row) => String(row.email).trim()),
        ),
      ];
      return {
        columns: headers,
        rows,
        rowIds,
        ...(emails.length > 0 ? { emails } : {}),
      };
    });
  }, [selectedIds, sharedKeys, sharedHeaders, displayRows]);

  // border-collapse breaks position:sticky on th/td — always use separate borders when pinning.
  const tableLayout =
    bordered || pinActions ? 'border-separate border-spacing-0' : '';
  // Keep Options (and other action cols) glued to the visible right edge while data cols scroll.
  const stickyHead =
    'sticky right-0 z-30 bg-teal-800 shadow-[-8px_0_8px_-6px_rgba(0,0,0,0.35)]';
  const stickyCellBase =
    'sticky right-0 z-20 shadow-[-8px_0_8px_-6px_rgba(0,0,0,0.18)]';

  return (
    <div
      className={`relative border rounded-lg overflow-x-auto overscroll-x-contain ${
        bordered ? 'border-gray-300' : ''
      }`}
    >
      <table
        ref={tableRef}
        className={`w-max min-w-full text-sm ${tableLayout}`}
        style={
          pinActions
            ? { borderCollapse: 'separate', borderSpacing: 0 }
            : undefined
        }
      >
        <thead className="bg-teal-800 text-white">
          <tr>
            {selectable && (
              <th className={`px-2 py-2 w-10 ${cellBorder}`}>
                <input
                  type="checkbox"
                  checked={allSelectableChecked}
                  disabled={loading || selectableRows.length === 0}
                  onChange={(e) => onToggleSelectAll?.(e.target.checked)}
                  aria-label={
                    selectOnlyOpenRest && !selectableAll
                      ? 'Select all with Rest > 0'
                      : 'Select all'
                  }
                  onClick={(e) => e.stopPropagation()}
                />
              </th>
            )}
            {dataColumns.map((col) => {
              const sortable = isColumnSortable(col.key, col.sortable);
              const active = sort?.key === col.key;
              return (
                <th
                  key={String(col.key)}
                  className={`px-3 py-2 text-left whitespace-nowrap ${cellBorder}`}
                >
                  <ArchiveSortHeader
                    label={col.header}
                    sortable={sortable}
                    active={active}
                    direction={active ? sort!.dir : 'asc'}
                    onSort={() => handleSort(col.key)}
                  />
                </th>
              );
            })}
            {pinActions && (
              <th
                className={`${stickyHead} px-3 py-2 text-left whitespace-nowrap ${
                  bordered ? cellBorder : 'border-l border-teal-700'
                }`}
                style={{ position: 'sticky', right: 0 }}
              >
                <span className="flex items-center gap-4">
                  {actionColumns.map((col) => (
                    <span key={String(col.key)}>{col.header}</span>
                  ))}
                </span>
              </th>
            )}
          </tr>
        </thead>
        <tbody>
          {loading ? (
            <tr>
              <td
                colSpan={Math.max(colSpan, 1)}
                className={`px-3 py-8 text-center text-gray-500 ${cellBorder}`}
              >
                Loading...
              </td>
            </tr>
          ) : displayRows.length === 0 ? (
            <tr>
              <td
                colSpan={Math.max(colSpan, 1)}
                className={`px-3 py-8 text-center text-gray-500 ${cellBorder}`}
              >
                {emptyMessage}
              </td>
            </tr>
          ) : (
            displayRows.map((row) => {
              const isSelected = selectedId && row.id === selectedId;
              const isChecked = Boolean(row.id && selectedIds?.has(row.id));
              const canCheck = rowIsCheckable(row);
              const isExpense = row.procedureType === "expense";
              const expenseDirection = row.expenseDirection ?? row.direction;
              const isRecurringExpense =
                isExpense && (row.isRecurrent || row.isRecurringOccurrence);
              const isOutgoingExpense = expenseDirection === 'OUT';
              const isIncomingExpense = expenseDirection === 'IN';
              const rowBg = isRecurringExpense
                ? 'bg-gray-100'
                : isChecked
                  ? 'bg-amber-50'
                  : isSelected
                    ? 'bg-amber-100'
                    : isOutgoingExpense
                      ? 'bg-red-50'
                      : row.isDuplicate
                        ? 'bg-red-100'
                        : 'bg-white';
              const rowHover = isRecurringExpense
                ? 'hover:bg-gray-200'
                : isChecked || isSelected
                  ? 'hover:bg-amber-200'
                  : isOutgoingExpense
                    ? 'hover:bg-red-100'
                    : row.isDuplicate
                      ? 'hover:bg-red-200'
                      : 'hover:bg-teal-50';
              const actionHover = isRecurringExpense
                ? 'group-hover:bg-gray-200'
                : isChecked || isSelected
                  ? 'group-hover:bg-amber-200'
                  : isOutgoingExpense
                    ? 'group-hover:bg-red-100'
                    : row.isDuplicate
                      ? 'group-hover:bg-red-200'
                      : 'group-hover:bg-teal-50';
              const statusClass = getRowClassName?.(row) ?? '';
              const cellTextClass = isIncomingExpense
                ? 'text-[#0b5d3c] font-semibold'
                : isOutgoingExpense
                  ? 'text-red-800'
                  : isRecurringExpense
                  ? 'text-gray-500'
                  : row.isDuplicate
                    ? 'text-red-800'
                    : statusClass || 'text-gray-800';
              return (
                <tr
                  key={row.id ?? `${row.name}-${row.insertDate}`}
                  data-row-id={row.id ?? undefined}
                  className={`group ${bordered ? '' : 'border-t'} cursor-pointer ${rowBg} ${rowHover} ${
                    isIncomingExpense
                      ? 'text-[#0b5d3c] font-semibold'
                      : isOutgoingExpense
                        ? 'text-red-800'
                        : isRecurringExpense
                          ? 'text-gray-500'
                          : row.isDuplicate
                        ? 'text-red-800'
                        : ''
                  } ${statusClass}`}
                  onClick={() => onRowClick?.(row)}
                  onDoubleClick={() => onRowDoubleClick?.(row)}
                >
                  {selectable && (
                    <td
                      className={`px-2 py-2 ${cellBorder}`}
                      onClick={(e) => e.stopPropagation()}
                    >
                      <input
                        type="checkbox"
                        checked={isChecked}
                        disabled={!canCheck}
                        onChange={() =>
                          row.id && canCheck && onToggleSelect?.(row)
                        }
                        aria-label={`Select ${row.name ?? row.id}`}
                      />
                    </td>
                  )}
                  {dataColumns.map((col) => (
                    <td
                      key={String(col.key)}
                      data-col={String(col.key)}
                      className={`px-3 py-2 whitespace-nowrap ${cellBorder} ${cellTextClass}`}
                    >
                      {col.render
                        ? col.render(row[col.key], row)
                        : ((row[col.key] as React.ReactNode) ?? '-')}
                    </td>
                  ))}
                  {pinActions && (
                    <td
                      className={`${stickyCellBase} px-3 py-2 whitespace-nowrap ${cellTextClass} ${
                        bordered ? cellBorder : 'border-l border-gray-200'
                      } ${rowBg} ${actionHover}`}
                      style={{ position: 'sticky', right: 0 }}
                      onClick={(e) => e.stopPropagation()}
                    >
                      <span className="flex items-center gap-4">
                        {actionColumns.map((col) => (
                          <span key={String(col.key)}>
                            {col.render
                              ? col.render(row[col.key], row)
                              : ((row[col.key] as React.ReactNode) ?? '-')}
                          </span>
                        ))}
                      </span>
                    </td>
                  )}
                </tr>
              );
            })
          )}
        </tbody>
      </table>
    </div>
  );
}
