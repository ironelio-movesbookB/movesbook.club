/** Text of the checked rows of the archive table on screen, used by the Share button. */
export type ArchiveSnapshot = {
  columns: string[];
  rows: string[][];
  /** Selected row ids in the same order as `rows` (receipts, payments, …). */
  rowIds?: string[];
  /** Member emails found on the selected rows (for Share → Email To). */
  emails?: string[];
};

let current: (() => ArchiveSnapshot | null) | null = null;

export function registerArchiveSnapshot(getter: () => ArchiveSnapshot | null): () => void {
  current = getter;
  return () => {
    if (current === getter) current = null;
  };
}

export function takeArchiveSnapshot(): ArchiveSnapshot | null {
  return current?.() ?? null;
}
