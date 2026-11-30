import { STATS_CLUB_ACCOUNTS_COLOR, STATS_KIND_COLORS } from '@/lib/admin/statisticsKinds';

/** One grid per subscription version. */
export type CostRecoveryVersion = 'base' | 'premium' | 'professional';

export const COST_RECOVERY_VERSIONS: Array<{ id: CostRecoveryVersion; label: string; accent: string }> = [
  { id: 'base', label: 'Base', accent: '#ffffff' },
  { id: 'premium', label: 'Premium', accent: '#ffe600' },
  { id: 'professional', label: 'Professional', accent: '#ff9d00' },
];

/** Columns of the grid (types of users). */
export type CostRecoveryType = 'athletes' | 'coaches' | 'teams' | 'clubs' | 'clubAccounts';

export const COST_RECOVERY_TYPES: Array<{
  id: CostRecoveryType;
  label: string;
  color: string;
  text: string;
}> = [
  { id: 'athletes', label: 'Athletes', color: STATS_KIND_COLORS.single, text: '#ffe600' },
  { id: 'coaches', label: 'Coaches', color: STATS_KIND_COLORS.coaches, text: '#1f1f1f' },
  { id: 'teams', label: 'Teams', color: STATS_KIND_COLORS.teams, text: '#ffe600' },
  { id: 'clubs', label: 'Clubs', color: STATS_KIND_COLORS.clubs, text: '#ffe600' },
  { id: 'clubAccounts', label: 'Club accounts', color: STATS_CLUB_ACCOUNTS_COLOR, text: '#ffe600' },
];

/** Languages supported by Movesbook, in the order of the grid. */
export const COST_RECOVERY_LANGUAGES: Array<{ code: string; label: string; color: string }> = [
  { code: 'it', label: 'Italian', color: '#1f3f8f' },
  { code: 'en', label: 'English', color: '#33dd22' },
  { code: 'fr', label: 'French', color: '#3f6f1f' },
  { code: 'de', label: 'German', color: '#e03030' },
  { code: 'es', label: 'Spanish', color: '#2f8fe8' },
  { code: 'pt', label: 'Portuguese', color: '#e8d5bd' },
  { code: 'ru', label: 'Russian', color: '#ff8a1f' },
  { code: 'zh', label: 'Chinese', color: '#fff27a' },
  { code: 'hi', label: 'Hindi', color: '#9b3fe0' },
  { code: 'ar', label: 'Arab', color: '#1f2fe0' },
  { code: 'ja', label: 'Japanese', color: '#f03fd0' },
  { code: 'id', label: 'Indonesian', color: '#ffffff' },
];

export type CostRecoveryCell = { n: number; eur: number };

/** Real data: version → language → type. */
export type CostRecoveryReal = Record<
  CostRecoveryVersion,
  Record<string, Record<CostRecoveryType, CostRecoveryCell>>
>;

/** What the Super Admin types for one version: cost per subscription and planned N° per language. */
export type CostRecoveryPlan = {
  costs: Record<CostRecoveryType, number>;
  planN: Record<string, Record<CostRecoveryType, number>>;
};

/** Two simulation copies of the grid per version (Plan/Cost only; Real is shared). */
export type CostRecoveryCaseId = 'case1' | 'case2';

export const COST_RECOVERY_CASES: Array<{ id: CostRecoveryCaseId; label: string }> = [
  { id: 'case1', label: 'CASE 1' },
  { id: 'case2', label: 'CASE 2' },
];

export type CostRecoveryVersionPlans = Record<CostRecoveryCaseId, CostRecoveryPlan>;

export type CostRecoveryPayload = {
  real: CostRecoveryReal;
  plans: Record<CostRecoveryVersion, CostRecoveryVersionPlans>;
};

export function isCostRecoveryVersion(value: unknown): value is CostRecoveryVersion {
  return value === 'base' || value === 'premium' || value === 'professional';
}

export function isCostRecoveryCaseId(value: unknown): value is CostRecoveryCaseId {
  return value === 'case1' || value === 'case2';
}

export function emptyTypeRecord<T>(make: () => T): Record<CostRecoveryType, T> {
  return Object.fromEntries(COST_RECOVERY_TYPES.map((t) => [t.id, make()])) as Record<
    CostRecoveryType,
    T
  >;
}

export function emptyCostRecoveryPlan(): CostRecoveryPlan {
  return {
    costs: emptyTypeRecord(() => 0),
    planN: Object.fromEntries(
      COST_RECOVERY_LANGUAGES.map((l) => [l.code, emptyTypeRecord(() => 0)]),
    ),
  };
}

/** Keeps only known languages/types; costs ≥ 0 (cents), planned N° whole numbers ≥ 0. */
export function sanitizeCostRecoveryPlan(raw: unknown): CostRecoveryPlan {
  const plan = emptyCostRecoveryPlan();
  const src = (raw && typeof raw === 'object' ? raw : {}) as Partial<{
    costs: Record<string, unknown>;
    planN: Record<string, Record<string, unknown>>;
  }>;
  for (const t of COST_RECOVERY_TYPES) {
    const cost = Number(src.costs?.[t.id]);
    plan.costs[t.id] = Number.isFinite(cost) && cost > 0 ? Math.round(cost * 100) / 100 : 0;
    for (const l of COST_RECOVERY_LANGUAGES) {
      const n = Number(src.planN?.[l.code]?.[t.id]);
      plan.planN[l.code]![t.id] = Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
    }
  }
  return plan;
}

export function emptyCostRecoveryVersionPlans(): CostRecoveryVersionPlans {
  return { case1: emptyCostRecoveryPlan(), case2: emptyCostRecoveryPlan() };
}

/**
 * Accepts either the new `{ case1, case2 }` shape or the legacy single-plan
 * `{ costs, planN }` (treated as CASE 1, CASE 2 empty).
 */
export function sanitizeCostRecoveryVersionPlans(raw: unknown): CostRecoveryVersionPlans {
  const out = emptyCostRecoveryVersionPlans();
  if (!raw || typeof raw !== 'object') return out;
  const src = raw as Record<string, unknown>;
  if ('case1' in src || 'case2' in src) {
    out.case1 = sanitizeCostRecoveryPlan(src.case1);
    out.case2 = sanitizeCostRecoveryPlan(src.case2);
    return out;
  }
  if ('costs' in src || 'planN' in src) {
    out.case1 = sanitizeCostRecoveryPlan(src);
  }
  return out;
}
