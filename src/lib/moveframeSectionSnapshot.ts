/**
 * Snapshot workout-section labels onto a moveframe at plan-creation time.
 * Personal Tools edits/deletes must not create gaps in existing workout history.
 */

export type SectionSnapshotFields = {
  sectionNameSnapshot: string | null;
  sectionCodeSnapshot: string | null;
  sectionColorSnapshot: string | null;
};

export function sectionSnapshotFromRow(section: {
  name?: string | null;
  code?: string | null;
  color?: string | null;
} | null | undefined): SectionSnapshotFields {
  if (!section) {
    return {
      sectionNameSnapshot: null,
      sectionCodeSnapshot: null,
      sectionColorSnapshot: null,
    };
  }
  return {
    sectionNameSnapshot: section.name?.trim() || null,
    sectionCodeSnapshot: section.code?.trim() || null,
    sectionColorSnapshot: section.color?.trim() || null,
  };
}

/** Prefer live section relation; fall back to creation-time snapshot. */
export function resolveMoveframeSectionLabel(mf: {
  section?: { name?: string | null; code?: string | null; color?: string | null } | null;
  sectionNameSnapshot?: string | null;
  sectionCodeSnapshot?: string | null;
  sectionColorSnapshot?: string | null;
}): { name: string; code: string; color: string } {
  return {
    name: mf.section?.name || mf.sectionNameSnapshot || 'Section',
    code: mf.section?.code || mf.sectionCodeSnapshot || '',
    color: mf.section?.color || mf.sectionColorSnapshot || '#9CA3AF',
  };
}
