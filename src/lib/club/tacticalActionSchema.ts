import { ensureDbColumn } from '@/lib/ensureDbColumn';
import { prisma } from '@/lib/prisma';

let schemaReady: Promise<void> | undefined;

async function initializeSchema() {
  const [table] = await prisma.$queryRaw<{ present: bigint }[]>`
    SELECT COUNT(*) AS present
    FROM INFORMATION_SCHEMA.TABLES
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'tactical_actions'
  `;

  if (!Number(table?.present)) {
    await prisma.$executeRaw`
      CREATE TABLE IF NOT EXISTS tactical_actions (
        id VARCHAR(36) NOT NULL,
        workspaceKind VARCHAR(10) NOT NULL,
        workspaceId VARCHAR(191) NOT NULL,
        coachId VARCHAR(191) NOT NULL,
        coachName VARCHAR(255) NOT NULL,
        name VARCHAR(160) NOT NULL,
        title VARCHAR(160) NOT NULL,
        subtitle VARCHAR(255) NOT NULL,
        description TEXT NOT NULL,
        createdAt DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        revision VARCHAR(36) NOT NULL,
        media JSON NOT NULL,
        documentHtml LONGTEXT NULL,
        PRIMARY KEY (id),
        INDEX tactical_actions_workspace_idx (workspaceKind, workspaceId, createdAt),
        INDEX tactical_actions_coach_idx (workspaceKind, workspaceId, coachId, createdAt)
      ) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci
    `;
  }

  await ensureDbColumn('tactical_actions', 'documentHtml LONGTEXT NULL');
}

export function ensureTacticalActionSchema(): Promise<void> {
  // Share initialization across concurrent requests. A failed attempt can be retried.
  schemaReady ??= initializeSchema().catch((error: unknown) => {
    schemaReady = undefined;
    throw error;
  });
  return schemaReady;
}
