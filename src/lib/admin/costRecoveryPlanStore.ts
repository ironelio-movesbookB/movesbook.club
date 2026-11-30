import { prisma } from '@/lib/prisma';
import {
  COST_RECOVERY_VERSIONS,
  emptyCostRecoveryVersionPlans,
  sanitizeCostRecoveryPlan,
  sanitizeCostRecoveryVersionPlans,
  type CostRecoveryCaseId,
  type CostRecoveryPlan,
  type CostRecoveryVersion,
  type CostRecoveryVersionPlans,
} from '@/lib/admin/costRecoveryTypes';

let tableEnsured = false;

/** Same table as the `CostRecoveryPlan` Prisma model, so it works before `prisma db push` is run. */
async function ensureTable(): Promise<void> {
  if (tableEnsured) return;
  await prisma.$executeRawUnsafe(
    `CREATE TABLE IF NOT EXISTS \`cost_recovery_plans\` (
      \`version\` VARCHAR(20) NOT NULL,
      \`data\` LONGTEXT NOT NULL,
      \`updatedAt\` DATETIME(3) NOT NULL,
      PRIMARY KEY (\`version\`)
    ) DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  );
  tableEnsured = true;
}

export async function loadCostRecoveryPlans(): Promise<
  Record<CostRecoveryVersion, CostRecoveryVersionPlans>
> {
  await ensureTable();
  const rows = await prisma.$queryRawUnsafe<Array<{ version: string; data: string }>>(
    'SELECT `version`, `data` FROM `cost_recovery_plans`',
  );
  const byVersion = new Map(rows.map((r) => [r.version, r.data]));
  return Object.fromEntries(
    COST_RECOVERY_VERSIONS.map((v) => {
      const raw = byVersion.get(v.id);
      if (!raw) return [v.id, emptyCostRecoveryVersionPlans()];
      try {
        return [v.id, sanitizeCostRecoveryVersionPlans(JSON.parse(raw))];
      } catch {
        return [v.id, emptyCostRecoveryVersionPlans()];
      }
    }),
  ) as Record<CostRecoveryVersion, CostRecoveryVersionPlans>;
}

async function loadVersionPlans(version: CostRecoveryVersion): Promise<CostRecoveryVersionPlans> {
  await ensureTable();
  const rows = await prisma.$queryRawUnsafe<Array<{ data: string }>>(
    'SELECT `data` FROM `cost_recovery_plans` WHERE `version` = ? LIMIT 1',
    version,
  );
  if (!rows[0]?.data) return emptyCostRecoveryVersionPlans();
  try {
    return sanitizeCostRecoveryVersionPlans(JSON.parse(rows[0].data));
  } catch {
    return emptyCostRecoveryVersionPlans();
  }
}

/** Saves one simulation case; keeps the other case for that version intact. */
export async function saveCostRecoveryPlan(
  version: CostRecoveryVersion,
  caseId: CostRecoveryCaseId,
  plan: unknown,
): Promise<CostRecoveryPlan> {
  await ensureTable();
  const current = await loadVersionPlans(version);
  const clean = sanitizeCostRecoveryPlan(plan);
  const next: CostRecoveryVersionPlans = { ...current, [caseId]: clean };
  await prisma.$executeRawUnsafe(
    'INSERT INTO `cost_recovery_plans` (`version`, `data`, `updatedAt`) VALUES (?, ?, NOW(3)) ' +
      'ON DUPLICATE KEY UPDATE `data` = VALUES(`data`), `updatedAt` = NOW(3)',
    version,
    JSON.stringify(next),
  );
  return clean;
}
