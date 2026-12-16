import { randomBytes } from 'crypto';
import { NextRequest } from 'next/server';
import bcrypt from 'bcryptjs';
import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { POST as websiteRegister } from '@/app/api/auth/register/route';
import { POST as websiteLogin } from '@/app/api/auth/login/route';

/**
 * Mobile app (FitAI Coach) accounts.
 *
 * Mobile accounts ARE website accounts (`users_new`): signup/login forward to the
 * desktop `/api/auth/register` and `/api/auth/login` handlers, so one account works
 * in the app and on the desktop site. Accounts created from the app are saved with
 * registrationMode "mobile" (table `user_registration_meta`), which is how
 * Super Admin → Movesbook Apps → Mobile users lists them separately.
 *
 * The app's sport ids (CMS catalog, not website sports) are kept in
 * `app_mobile_user_meta`.
 *
 * `app_mobile_users` is the former separate mobile-only table. Its rows are moved
 * into website accounts by `migrateLegacyMobileUsers` (Super Admin button) or one
 * by one when such a user logs in from the app.
 */

/* ------------------------------------------------------------------ */
/* User types                                                          */
/* ------------------------------------------------------------------ */

export const MOBILE_USER_TYPES = ['athlete', 'coaches', 'teams', 'clubs', 'groups'] as const;

/** Mobile user-type ids → website registration ids. */
const MOBILE_TO_WEB_TYPE: Record<string, string> = {
  athlete: 'athlete',
  coach: 'coach',
  coaches: 'coach',
  team: 'team',
  teams: 'team',
  club: 'club',
  clubs: 'club',
  group: 'group',
  groups: 'group',
};

/** Website UserType enum values per mobile type (for filtering the Mobile users list). */
const WEB_TYPES_BY_MOBILE: Record<string, string[]> = {
  athlete: ['ATHLETE'],
  coaches: ['COACH'],
  teams: ['TEAM', 'TEAM_MANAGER'],
  clubs: ['CLUB', 'CLUB_TRAINER', 'CLUB_COADMIN', 'CLUB_OPERATOR', 'CLUB_COLLABORATOR'],
  groups: ['GROUP', 'GROUP_ADMIN'],
};

/** Website UserType enum → mobile user-type id. */
function toMobileUserType(webType: string): string {
  const t = String(webType || '').toUpperCase();
  for (const [mobile, webTypes] of Object.entries(WEB_TYPES_BY_MOBILE)) {
    if (webTypes.includes(t)) return mobile;
  }
  return 'athlete';
}

/* ------------------------------------------------------------------ */
/* Tables                                                              */
/* ------------------------------------------------------------------ */

let tablesEnsured = false;

/** Tables this module reads/writes besides users_new (created at runtime, external to Prisma). */
async function ensureTables(): Promise<void> {
  if (tablesEnsured) return;
  // Same definition as in /api/auth/register (it creates it lazily on first signup).
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS user_registration_meta (
      userId VARCHAR(191) NOT NULL PRIMARY KEY,
      registrationMode VARCHAR(20) NOT NULL DEFAULT 'desk',
      updatedAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    )`);
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS app_mobile_user_meta (
      user_id VARCHAR(191) NOT NULL PRIMARY KEY,
      sports TEXT NULL,
      updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    ) DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
  tablesEnsured = true;
}

async function saveSports(userId: string, sports: string[]): Promise<void> {
  await ensureTables();
  const json = JSON.stringify(sports);
  await prisma.$executeRaw`
    INSERT INTO app_mobile_user_meta (user_id, sports) VALUES (${userId}, ${json})
    ON DUPLICATE KEY UPDATE sports = VALUES(sports)`;
}

async function loadSports(userId: string): Promise<string[]> {
  await ensureTables();
  const rows = await prisma.$queryRaw<{ sports: string | null }[]>`
    SELECT sports FROM app_mobile_user_meta WHERE user_id = ${userId} LIMIT 1`;
  return parseSports(rows[0]?.sports ?? null);
}

function parseSports(raw: string | null): string[] {
  if (!raw) return [];
  try {
    const list = JSON.parse(raw);
    return Array.isArray(list) ? list.map((s) => String(s || '').trim()).filter(Boolean) : [];
  } catch {
    return [];
  }
}

function normalizeSports(input: { sports?: string[] | string; sport?: string }): string[] {
  const raw = Array.isArray(input.sports)
    ? input.sports
    : typeof input.sports === 'string' && input.sports.trim()
      ? input.sports.split(/[,|]/)
      : typeof input.sport === 'string' && input.sport.trim()
        ? [input.sport]
        : [];
  return Array.from(new Set(raw.map((s) => String(s || '').trim().toLowerCase()).filter(Boolean)));
}

/* ------------------------------------------------------------------ */
/* Calling the website handlers                                        */
/* ------------------------------------------------------------------ */

type WebResult = { status: number; body: Record<string, any> };

/** Call a website route handler with a JSON body, keeping the caller's headers (host, IP, UA). */
async function callWebsite(
  handler: (req: NextRequest) => Promise<Response>,
  original: Request,
  path: string,
  payload: Record<string, unknown>,
): Promise<WebResult> {
  const headers = new Headers(original.headers);
  headers.set('content-type', 'application/json');
  headers.delete('content-length');
  const req = new NextRequest(new URL(path, original.url), {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });
  const res = await handler(req);
  const body = (await res.json().catch(() => ({}))) as Record<string, any>;
  return { status: res.status, body };
}

/* ------------------------------------------------------------------ */
/* Signup / login                                                      */
/* ------------------------------------------------------------------ */

export type MobileUser = {
  id: string;
  name: string;
  username: string;
  email: string;
  /** Mobile id: athlete | coaches | teams | clubs | groups */
  userType: string;
  /** Website UserType enum value (ATHLETE, COACH, TEAM, CLUB, GROUP, …) */
  webUserType: string;
  country: string;
  sports: string[];
};

type WebUser = {
  id: string;
  name?: string | null;
  username: string;
  email: string;
  userType: string;
  country?: string | null;
};

function toMobileUser(u: WebUser, sports: string[], fallbackCountry = ''): MobileUser {
  return {
    id: u.id,
    name: u.name || '',
    username: u.username,
    email: u.email,
    userType: toMobileUserType(u.userType),
    webUserType: u.userType,
    country: u.country || fallbackCountry,
    sports,
  };
}

export type MobileAuthResult = { status: number; body: Record<string, unknown> };

export type MobileRegisterInput = {
  name: string;
  username: string;
  email: string;
  password: string;
  userType: string;
  country: string;
  sports?: string[] | string;
  sport?: string;
  firstName?: string;
  surname?: string;
  gender?: string;
  birthdate?: string;
  language?: string;
};

export async function registerMobileUser(
  original: Request,
  input: MobileRegisterInput,
): Promise<MobileAuthResult> {
  const sports = normalizeSports(input);
  if (!sports.length) {
    return { status: 400, body: { error: 'At least one sport is required.' } };
  }
  const country = input.country.trim().toUpperCase();
  const { status, body } = await callWebsite(websiteRegister, original, '/api/auth/register', {
    name: input.name.trim(),
    firstName: input.firstName?.trim() || undefined,
    surname: input.surname?.trim() || undefined,
    username: input.username.trim().toLowerCase(),
    email: input.email.trim().toLowerCase(),
    password: input.password,
    userType: MOBILE_TO_WEB_TYPE[input.userType.trim().toLowerCase()] || 'athlete',
    gender: input.gender?.trim() || undefined,
    birthdate: input.birthdate || undefined,
    country,
    language: input.language || 'en',
    // No subscription version from the app: the account is active right away.
    registrationMode: 'mobile',
  });

  if (status >= 400 || !body.token || !body.user) {
    return { status: status >= 400 ? status : 500, body: { error: body.error || 'Registration failed.' } };
  }

  await saveSports(body.user.id, sports);
  return {
    status: 200,
    body: {
      token: body.token,
      accessToken: body.token,
      user: toMobileUser(body.user as WebUser, sports, country),
      message: 'Account created.',
    },
  };
}

export async function loginMobileUser(
  original: Request,
  identifier: string,
  password: string,
): Promise<MobileAuthResult> {
  let result = await callWebsite(websiteLogin, original, '/api/auth/login', { identifier, password });

  // Not a website account yet? It may still be in the old mobile-only table: move it, then retry.
  if (result.status === 401 && (await migrateLegacyOnLogin(original, identifier, password))) {
    result = await callWebsite(websiteLogin, original, '/api/auth/login', { identifier, password });
  }

  const { status, body } = result;
  if (status >= 400 || !body.token || !body.user) {
    return {
      status: status >= 400 ? status : 500,
      // Keep website hints (e.g. waiting for activation/payment) for the app to show.
      body: { error: body.error || 'Login failed.', ...(body.code ? { code: body.code } : {}) },
    };
  }

  const user = body.user as WebUser;
  return {
    status: 200,
    body: {
      token: body.token,
      accessToken: body.token,
      user: toMobileUser(user, await loadSports(user.id)),
    },
  };
}

/* ------------------------------------------------------------------ */
/* Former mobile-only accounts (app_mobile_users) → website accounts   */
/* ------------------------------------------------------------------ */

type LegacyRow = {
  id: string;
  name: string;
  username: string;
  email: string;
  password_hash: string;
  user_type: string;
  country: string;
  sports: string | null;
  first_name: string | null;
  surname: string | null;
  gender: string | null;
  created_at: Date;
};

async function legacyTableExists(): Promise<boolean> {
  const rows = await prisma.$queryRaw<unknown[]>`SHOW TABLES LIKE 'app_mobile_users'`;
  return rows.length > 0;
}

export async function countLegacyMobileUsers(): Promise<number> {
  if (!(await legacyTableExists())) return 0;
  const rows = await prisma.$queryRaw<{ n: bigint }[]>`SELECT COUNT(*) AS n FROM app_mobile_users`;
  return Number(rows[0]?.n ?? 0);
}

/**
 * Create the website account for one former mobile-only account, keeping its
 * password hash, sports and registration date, then remove the old row.
 * Uses the website registration (with a throwaway password) so the account gets
 * the same default settings, sports, periods and sections as any signup.
 */
async function migrateLegacyRow(
  original: Request,
  row: LegacyRow,
): Promise<{ ok: true } | { ok: false; reason: string }> {
  const { status, body } = await callWebsite(websiteRegister, original, '/api/auth/register', {
    name: row.name,
    firstName: row.first_name || undefined,
    surname: row.surname || undefined,
    username: row.username,
    email: row.email,
    password: randomBytes(24).toString('hex'),
    userType: MOBILE_TO_WEB_TYPE[row.user_type] || 'athlete',
    gender: row.gender || undefined,
    country: row.country,
    language: 'en',
    registrationMode: 'mobile',
  });
  if (status >= 400 || !body.user?.id) {
    return {
      ok: false,
      reason:
        status === 409
          ? 'A website account already uses this username or email.'
          : String(body.error || 'Registration failed.'),
    };
  }

  const userId = String(body.user.id);
  // Same bcrypt hash → the user keeps their password.
  await prisma.user.update({
    where: { id: userId },
    data: { password: row.password_hash, createdAt: row.created_at },
  });
  await saveSports(userId, parseSports(row.sports));
  await prisma.$executeRaw`DELETE FROM app_mobile_users WHERE id = ${row.id}`;
  return { ok: true };
}

async function migrateLegacyOnLogin(original: Request, identifier: string, password: string) {
  try {
    if (!(await legacyTableExists())) return false;
    const value = identifier.trim().toLowerCase();
    const rows = await prisma.$queryRaw<LegacyRow[]>`
      SELECT * FROM app_mobile_users WHERE email = ${value} OR username = ${value} LIMIT 1`;
    const row = rows[0];
    if (!row || !(await bcrypt.compare(password, row.password_hash))) return false;
    const result = await migrateLegacyRow(original, row);
    if (!result.ok) console.warn(`[app-mobile] could not migrate ${row.username}: ${result.reason}`);
    return result.ok;
  } catch (err) {
    console.error('[app-mobile] legacy login migration failed', err);
    return false;
  }
}

export type LegacyMigrationReport = {
  migrated: number;
  failed: { username: string; email: string; reason: string }[];
  remaining: number;
};

/** Super Admin: move every former mobile-only account into a website account. */
export async function migrateLegacyMobileUsers(original: Request): Promise<LegacyMigrationReport> {
  const report: LegacyMigrationReport = { migrated: 0, failed: [], remaining: 0 };
  if (!(await legacyTableExists())) return report;

  const rows = await prisma.$queryRaw<LegacyRow[]>`SELECT * FROM app_mobile_users ORDER BY created_at ASC`;
  for (const row of rows) {
    try {
      const result = await migrateLegacyRow(original, row);
      if (result.ok) report.migrated += 1;
      else report.failed.push({ username: row.username, email: row.email, reason: result.reason });
    } catch (err) {
      report.failed.push({
        username: row.username,
        email: row.email,
        reason: err instanceof Error ? err.message : 'Migration failed.',
      });
    }
  }
  report.remaining = await countLegacyMobileUsers();
  // Nothing left: the old table is no longer needed.
  if (report.remaining === 0) await prisma.$executeRawUnsafe('DROP TABLE IF EXISTS app_mobile_users');
  return report;
}

/* ------------------------------------------------------------------ */
/* Super Admin → Movesbook Apps → Mobile users (read-only list)        */
/* ------------------------------------------------------------------ */

export type MobileUserListItem = MobileUser & {
  firstName: string | null;
  surname: string | null;
  gender: string | null;
  createdAt: string;
};

export type MobileUserList = {
  total: number;
  page: number;
  pageSize: number;
  users: MobileUserListItem[];
  /** Count per mobile user type (ignores the type filter, keeps search). */
  countsByType: Record<string, number>;
  /** Former mobile-only accounts still waiting to be moved into website accounts. */
  legacyPending: number;
};

type ListRow = {
  id: string;
  name: string;
  username: string;
  email: string;
  userType: string;
  country: string | null;
  firstName: string | null;
  surname: string | null;
  gender: string | null;
  createdAt: Date;
  sports: string | null;
};

/** Website accounts registered from the mobile app. Never returns password hashes. */
export async function listMobileUsers(opts: {
  q?: string;
  type?: string;
  page?: number;
  pageSize?: number;
}): Promise<MobileUserList> {
  await ensureTables();
  const page = Math.max(1, Math.floor(opts.page || 1));
  const pageSize = Math.min(100, Math.max(1, Math.floor(opts.pageSize || 25)));
  const q = (opts.q || '').trim();
  const webTypes = WEB_TYPES_BY_MOBILE[opts.type || ''] || null;

  const fromSql = Prisma.sql`
    FROM users_new u
    JOIN user_registration_meta m ON m.userId = u.id AND m.registrationMode = 'mobile'
    LEFT JOIN app_mobile_user_meta s ON s.user_id = u.id`;
  const searchSql = q
    ? Prisma.sql`(u.name LIKE ${`%${q}%`} OR u.username LIKE ${`%${q}%`} OR u.email LIKE ${`%${q}%`})`
    : Prisma.sql`1 = 1`;
  const typeSql = webTypes ? Prisma.sql`u.userType IN (${Prisma.join(webTypes)})` : Prisma.sql`1 = 1`;

  const [countRows, typeRows, rows, legacyPending] = await Promise.all([
    prisma.$queryRaw<{ n: bigint }[]>`SELECT COUNT(*) AS n ${fromSql} WHERE ${searchSql} AND ${typeSql}`,
    prisma.$queryRaw<{ userType: string; n: bigint }[]>`
      SELECT u.userType AS userType, COUNT(*) AS n ${fromSql} WHERE ${searchSql} GROUP BY u.userType`,
    prisma.$queryRaw<ListRow[]>`
      SELECT u.id, u.name, u.username, u.email, u.userType, u.country, u.firstName, u.surname,
             u.gender, u.createdAt, s.sports
      ${fromSql}
      WHERE ${searchSql} AND ${typeSql}
      ORDER BY u.createdAt DESC
      LIMIT ${pageSize} OFFSET ${(page - 1) * pageSize}`,
    countLegacyMobileUsers(),
  ]);

  const countsByType: Record<string, number> = Object.fromEntries(MOBILE_USER_TYPES.map((t) => [t, 0]));
  for (const r of typeRows) {
    const t = toMobileUserType(r.userType);
    countsByType[t] = (countsByType[t] || 0) + Number(r.n);
  }

  return {
    total: Number(countRows[0]?.n ?? 0),
    page,
    pageSize,
    countsByType,
    legacyPending,
    users: rows.map((r) => ({
      ...toMobileUser(r, parseSports(r.sports)),
      firstName: r.firstName,
      surname: r.surname,
      gender: r.gender,
      createdAt: new Date(r.createdAt).toISOString(),
    })),
  };
}
