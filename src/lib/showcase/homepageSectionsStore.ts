import { prisma } from '@/lib/prisma';

export type HomepageSectionsState = {
  showProfiles: boolean;
  showTestimonials: boolean;
};

const DEFAULT: HomepageSectionsState = {
  showProfiles: true,
  showTestimonials: true,
};

let tableEnsured = false;

async function ensureTable(): Promise<void> {
  if (tableEnsured) return;
  await prisma.$executeRawUnsafe(
    `CREATE TABLE IF NOT EXISTS \`homepage_section_settings\` (
      \`id\` VARCHAR(32) NOT NULL,
      \`data\` LONGTEXT NOT NULL,
      \`updatedAt\` DATETIME(3) NOT NULL,
      PRIMARY KEY (\`id\`)
    ) DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  );
  tableEnsured = true;
}

function sanitize(raw: unknown): HomepageSectionsState {
  const o = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  return {
    showProfiles: o.showProfiles !== false,
    showTestimonials: o.showTestimonials !== false,
  };
}

export async function loadHomepageSections(): Promise<HomepageSectionsState> {
  try {
    await ensureTable();
    const rows = await prisma.$queryRawUnsafe<Array<{ data: string }>>(
      'SELECT `data` FROM `homepage_section_settings` WHERE `id` = ? LIMIT 1',
      'default',
    );
    if (!rows[0]?.data) return { ...DEFAULT };
    return sanitize(JSON.parse(rows[0].data));
  } catch {
    return { ...DEFAULT };
  }
}

export async function saveHomepageSections(
  patch: Partial<HomepageSectionsState>,
): Promise<HomepageSectionsState> {
  await ensureTable();
  const current = await loadHomepageSections();
  const next = sanitize({ ...current, ...patch });
  const data = JSON.stringify(next);
  const updatedAt = new Date();
  await prisma.$executeRawUnsafe(
    `INSERT INTO \`homepage_section_settings\` (\`id\`, \`data\`, \`updatedAt\`)
     VALUES (?, ?, ?)
     ON DUPLICATE KEY UPDATE \`data\` = VALUES(\`data\`), \`updatedAt\` = VALUES(\`updatedAt\`)`,
    'default',
    data,
    updatedAt,
  );
  return next;
}
