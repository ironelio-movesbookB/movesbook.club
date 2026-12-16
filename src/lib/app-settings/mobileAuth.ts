import { randomUUID } from 'crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { prisma } from '@/lib/prisma';

/**
 * Mobile app (FitAI Coach) end-user accounts, stored in MySQL `app_mobile_users`.
 * Separate from the website's users table. Created at runtime (listed as an
 * external table in prisma.config.ts).
 */

const JWT_SECRET =
  process.env.MOBILE_JWT_SECRET || process.env.JWT_SECRET || 'fitai-mobile-dev-secret';

const TOKEN_TTL = '30d';

export type MobileJwtPayload = {
  sub: string;
  username: string;
  email: string;
};

type MobileUserRow = {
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
};

export type PublicMobileUser = {
  id: string;
  name: string;
  username: string;
  email: string;
  userType: string;
  country: string;
  sports: string[];
};

let tableEnsured = false;

export async function ensureMobileUsersTable(): Promise<void> {
  if (tableEnsured) return;
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS app_mobile_users (
      id VARCHAR(36) NOT NULL PRIMARY KEY,
      name VARCHAR(255) NOT NULL,
      username VARCHAR(100) NOT NULL,
      email VARCHAR(255) NOT NULL,
      password_hash VARCHAR(255) NOT NULL,
      user_type VARCHAR(20) NOT NULL DEFAULT 'athlete',
      country VARCHAR(8) NOT NULL DEFAULT 'US',
      sports TEXT NULL,
      first_name VARCHAR(255) NULL,
      surname VARCHAR(255) NULL,
      gender VARCHAR(50) NULL,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      UNIQUE KEY uq_app_mobile_users_username (username),
      UNIQUE KEY uq_app_mobile_users_email (email)
    ) DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
  tableEnsured = true;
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

export function publicUser(row: MobileUserRow): PublicMobileUser {
  return {
    id: row.id,
    name: row.name,
    username: row.username,
    email: row.email,
    userType: row.user_type,
    country: row.country,
    sports: parseSports(row.sports),
  };
}

export function signMobileToken(user: Pick<MobileUserRow, 'id' | 'username' | 'email'>) {
  const payload: MobileJwtPayload = { sub: user.id, username: user.username, email: user.email };
  return jwt.sign(payload, JWT_SECRET, { expiresIn: TOKEN_TTL });
}

export function verifyMobileToken(token: string): MobileJwtPayload | null {
  try {
    return jwt.verify(token, JWT_SECRET) as MobileJwtPayload;
  } catch {
    return null;
  }
}

async function findOne(where: { identifier?: string; id?: string }): Promise<MobileUserRow | null> {
  await ensureMobileUsersTable();
  const rows = where.id
    ? await prisma.$queryRaw<MobileUserRow[]>`SELECT * FROM app_mobile_users WHERE id = ${where.id} LIMIT 1`
    : await prisma.$queryRaw<MobileUserRow[]>`
        SELECT * FROM app_mobile_users WHERE email = ${where.identifier} OR username = ${where.identifier} LIMIT 1`;
  return rows[0] ?? null;
}

export async function findMobileUserById(id: string) {
  return findOne({ id });
}

const ALLOWED_TYPES = ['athlete', 'coaches', 'teams', 'clubs', 'groups'] as const;
type UserType = (typeof ALLOWED_TYPES)[number];

function normalizeUserType(raw?: string): UserType {
  const v = (raw || 'athlete').trim().toLowerCase();
  const mapped =
    v === 'coach' ? 'coaches' : v === 'club' ? 'clubs' : v === 'team' ? 'teams' : v === 'group' ? 'groups' : v;
  return (ALLOWED_TYPES as readonly string[]).includes(mapped) ? (mapped as UserType) : 'athlete';
}

export async function registerMobileUser(input: {
  name: string;
  username: string;
  email: string;
  password: string;
  userType?: string;
  country?: string;
  sports?: string[] | string;
  sport?: string;
  firstName?: string;
  surname?: string;
  gender?: string;
}) {
  await ensureMobileUsersTable();
  const username = input.username.trim().toLowerCase();
  const email = input.email.trim().toLowerCase();

  const existing = await prisma.$queryRaw<{ email: string }[]>`
    SELECT email FROM app_mobile_users WHERE email = ${email} OR username = ${username} LIMIT 1`;
  if (existing.length) {
    const field = existing[0].email === email ? 'email' : 'username';
    throw new Error(`An account with that ${field} already exists.`);
  }

  const country = (input.country || '').trim().toUpperCase();
  if (!country || country.length < 2) {
    throw new Error('Country is required.');
  }

  const sportsRaw = Array.isArray(input.sports)
    ? input.sports
    : typeof input.sports === 'string' && input.sports.trim()
      ? input.sports.split(/[,|]/)
      : typeof input.sport === 'string' && input.sport.trim()
        ? [input.sport]
        : [];
  const sports = Array.from(
    new Set(sportsRaw.map((s) => String(s || '').trim().toLowerCase()).filter(Boolean))
  );
  if (!sports.length) {
    throw new Error('At least one sport is required.');
  }

  const row: MobileUserRow = {
    id: randomUUID(),
    name: input.name.trim(),
    username,
    email,
    password_hash: await bcrypt.hash(input.password, 10),
    user_type: normalizeUserType(input.userType),
    country,
    sports: JSON.stringify(sports),
    first_name: input.firstName?.trim() || null,
    surname: input.surname?.trim() || null,
    gender: input.gender?.trim() || null,
  };

  try {
    await prisma.$executeRaw`
      INSERT INTO app_mobile_users
        (id, name, username, email, password_hash, user_type, country, sports, first_name, surname, gender)
      VALUES
        (${row.id}, ${row.name}, ${row.username}, ${row.email}, ${row.password_hash}, ${row.user_type},
         ${row.country}, ${row.sports}, ${row.first_name}, ${row.surname}, ${row.gender})`;
  } catch (err) {
    // Race with a concurrent signup for the same email/username.
    if (/Duplicate entry/i.test(String(err))) {
      throw new Error('An account with that email or username already exists.');
    }
    throw err;
  }

  return { token: signMobileToken(row), user: publicUser(row) };
}

export async function loginMobileUser(identifier: string, password: string) {
  const user = await findOne({ identifier: identifier.trim().toLowerCase() });
  if (!user || !(await bcrypt.compare(password, user.password_hash))) {
    throw new Error('Invalid email/username or password.');
  }
  return { token: signMobileToken(user), user: publicUser(user) };
}
