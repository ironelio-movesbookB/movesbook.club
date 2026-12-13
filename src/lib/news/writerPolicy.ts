import { prisma } from '@/lib/prisma';
import { verifyPassword } from '@/lib/auth';
import { isClubAccountUserType } from '@/utils/dashboardRouting';
import { readPcuSettingsForScope } from '@/lib/admin/userPcuSettings';
import { parseSuperAdminSnapshotFromOtherInfos } from '@/lib/staffSuperAdminSettings';

/**
 * "Writer Verification Required" (Movesbook News add / edit).
 *
 * The writer defaults to the creator: the username is filled in and only the password is typed.
 * The ONLY other writers that can be typed and validated are:
 * - the Club Admin (admin of a club the creator belongs to, as staff or member);
 * - the subjects ticked in the article's "Editable Options":
 *     editableAdmin        → Movesbook admins (super admins, ADMIN users, Movesbook co-admins)
 *     editableOperators    → Movesbook operators (staff accounts, not translators) enabled in
 *                            Super Admin → Operators ("Allow operator to publish articles")
 *     editableTranslators  → Movesbook translators (staff accounts with a translator role),
 *                            only for languages other than the original
 *     editableUsers        → other registered users enabled in their PCU
 *                            ("Enable user to edit the articles")
 */

export type EditableOptions = {
  editableAdmin: boolean;
  editableOperators: boolean;
  editableUsers: boolean;
  editableTranslators: boolean;
};

/** Accepts the form booleans or the stored 'Y' / 'N' values. */
export function parseEditableOptions(src: Record<string, unknown> | null | undefined): EditableOptions {
  const on = (v: unknown) => v === true || v === 'Y' || v === 'y' || v === 'true';
  return {
    editableAdmin: on(src?.editableAdmin),
    editableOperators: on(src?.editableOperators),
    editableUsers: on(src?.editableUsers),
    editableTranslators: on(src?.editableTranslators),
  };
}

export type WriterIdentity =
  | { kind: 'super_admin'; id: string; username: string; image: null }
  | {
      kind: 'user';
      id: string;
      username: string;
      userType: string;
      superAdminId: string | null;
      image: string | null;
      /** PCU (Super Admin → user) "Enable user to edit the articles". */
      canEditArticles: boolean;
    }
  | {
      kind: 'staff';
      id: string;
      username: string;
      staffKind: 'OPERATOR' | 'CO_ADMIN';
      roleLabel: string | null;
      image: string | null;
      /** Super Admin → Operators → "Allow operator to publish articles". */
      canPublishArticles: boolean;
    };

/** Operator permission key saved by the Operators → super-admin settings page. */
export const OPERATOR_PUBLISH_ARTICLES_PERM = 'Allow operator to publish articles';

/** ON unless a super admin explicitly switched it off for this operator. */
function staffCanPublishArticles(otherInfos: string | null | undefined): boolean {
  return parseSuperAdminSnapshotFromOtherInfos(otherInfos)?.postPerms?.[OPERATOR_PUBLISH_ARTICLES_PERM] !== false;
}

/** ON unless Movesbook staff explicitly switched it off in the user's PCU. */
async function userCanEditArticles(userId: string): Promise<boolean> {
  const settings = await prisma.userSettings.findUnique({
    where: { userId },
    select: { adminSettings: true },
  });
  return readPcuSettingsForScope(settings?.adminSettings, null)?.publishing?.enableEditArticles !== false;
}

async function userIdentity(user: {
  id: string;
  username: string;
  userType: unknown;
  superAdminId: string | null;
  image: string | null;
}): Promise<WriterIdentity> {
  return {
    kind: 'user',
    id: user.id,
    username: user.username,
    userType: String(user.userType),
    superAdminId: user.superAdminId ?? null,
    image: user.image ?? null,
    canEditArticles: await userCanEditArticles(user.id),
  };
}

function staffIdentity(staff: {
  id: string;
  username: string;
  kind: 'OPERATOR' | 'CO_ADMIN';
  roleLabel: string | null;
  imageUrl: string | null;
  otherInfos: string | null;
}): WriterIdentity {
  return {
    kind: 'staff',
    id: staff.id,
    username: staff.username,
    staffKind: staff.kind,
    roleLabel: staff.roleLabel ?? null,
    image: staff.imageUrl ?? null,
    canPublishArticles: staffCanPublishArticles(staff.otherInfos),
  };
}

export type CreatorContext = {
  /** users_new id, super_admins id or staff_accounts id of the creator. */
  creatorId: string;
  /** Linked super admin id when the creator is a users_new row of a super admin. */
  creatorSuperAdminId: string | null;
  ownUsername: string | null;
  /** Club Admin(s) of the creator's clubs, other than the creator. */
  clubAdmins: Array<{ id: string; username: string }>;
};

export const WRITER_NOT_ALLOWED_ERROR =
  'This writer is not allowed: the writer must be you, your Club Admin, or a user enabled in "Editable Options".';

/** Translator role on a Movesbook staff account (same matching as the admin "editors" logins). */
export function isTranslatorRole(roleLabel: string | null | undefined): boolean {
  const r = (roleLabel ?? '').trim().toLowerCase();
  return r === 'translators' || r.includes('translator');
}

function sameName(a: string | null | undefined, b: string | null | undefined): boolean {
  const x = (a ?? '').trim().toLowerCase();
  return x !== '' && x === (b ?? '').trim().toLowerCase();
}

/** The creator (token userId) and the Club Admin(s) of the clubs they belong to. */
export async function getCreatorContext(tokenUserId: string): Promise<CreatorContext | null> {
  const user = await prisma.user.findUnique({
    where: { id: tokenUserId },
    select: { id: true, username: true, userType: true, superAdminId: true },
  });

  if (!user) {
    const superAdmin = await prisma.superAdmin.findUnique({
      where: { id: tokenUserId },
      select: { id: true, username: true, isActive: true },
    });
    if (superAdmin?.isActive) {
      return { creatorId: superAdmin.id, creatorSuperAdminId: superAdmin.id, ownUsername: superAdmin.username, clubAdmins: [] };
    }
    const staff = await prisma.staffAccount.findUnique({
      where: { id: tokenUserId },
      select: { id: true, username: true },
    });
    if (staff) return { creatorId: staff.id, creatorSuperAdminId: null, ownUsername: staff.username, clubAdmins: [] };
    return null;
  }

  const [staffRows, memberRows] = await Promise.all([
    prisma.clubStaff.findMany({ where: { userId: user.id }, select: { clubId: true } }),
    prisma.clubMember.findMany({ where: { memberId: user.id }, select: { clubId: true } }),
  ]);
  const clubIds = [...new Set([...staffRows, ...memberRows].map((r) => r.clubId))];
  let clubAdmins: Array<{ id: string; username: string }> = [];
  // A club account is its own Club Admin (already the default writer).
  if (clubIds.length > 0 && !isClubAccountUserType(String(user.userType))) {
    const clubs = await prisma.club.findMany({
      where: { id: { in: clubIds } },
      select: { adminId: true },
    });
    const adminIds = [...new Set(clubs.map((c) => c.adminId).filter((id) => id && id !== user.id))];
    if (adminIds.length > 0) {
      clubAdmins = await prisma.user.findMany({
        where: { id: { in: adminIds } },
        select: { id: true, username: true },
      });
    }
  }

  return {
    creatorId: user.id,
    creatorSuperAdminId: user.superAdminId ?? null,
    ownUsername: user.username,
    clubAdmins,
  };
}

/** Find the writer account by username (or email) — no password check. */
export async function findWriterByUsername(raw: string): Promise<WriterIdentity | null> {
  const username = raw.trim();
  if (!username) return null;
  const lower = username.toLowerCase();

  const superAdmin = await prisma.superAdmin.findFirst({
    where: {
      OR: [{ email: username }, { username }, { email: lower }, { username: lower }],
      isActive: true,
    },
    select: { id: true, username: true },
  });
  if (superAdmin) return { kind: 'super_admin', id: superAdmin.id, username: superAdmin.username, image: null };

  const user = await prisma.user.findFirst({
    where: { OR: [{ username: lower }, { email: lower }] },
    select: { id: true, username: true, userType: true, superAdminId: true, image: true },
  });
  if (user) return userIdentity(user);

  const staff = await prisma.staffAccount.findFirst({
    where: { OR: [{ username }, { email: username }, { username: lower }, { email: lower }] },
    select: { id: true, username: true, kind: true, roleLabel: true, imageUrl: true, otherInfos: true },
  });
  if (staff) return staffIdentity(staff);
  return null;
}

/** Find the writer account and check the password (super admin, user, or Movesbook staff). */
export async function findWriterByCredentials(
  rawUsername: string,
  rawPassword: string,
): Promise<WriterIdentity | null> {
  const username = rawUsername.trim();
  const password = rawPassword.trim();
  if (!username || !password) return null;
  const lower = username.toLowerCase();

  const superAdmin = await prisma.superAdmin.findFirst({
    where: {
      OR: [{ email: username }, { username }, { email: lower }, { username: lower }],
      isActive: true,
    },
    select: { id: true, username: true, password: true },
  });
  if (superAdmin && (await verifyPassword(password, superAdmin.password))) {
    return { kind: 'super_admin', id: superAdmin.id, username: superAdmin.username, image: null };
  }

  const user = await prisma.user.findFirst({
    where: { OR: [{ username: lower }, { email: lower }] },
    select: { id: true, username: true, userType: true, superAdminId: true, image: true, password: true },
  });
  if (user && (await verifyPassword(password, user.password))) {
    return userIdentity(user);
  }

  const staff = await prisma.staffAccount.findFirst({
    where: { OR: [{ username }, { email: username }, { username: lower }, { email: lower }] },
    select: {
      id: true,
      username: true,
      kind: true,
      roleLabel: true,
      imageUrl: true,
      otherInfos: true,
      password: true,
    },
  });
  if (staff && (await verifyPassword(password, staff.password))) {
    return staffIdentity(staff);
  }
  return null;
}

/** Whether this writer is the creator, the creator's Club Admin, or enabled by Editable Options. */
export function isWriterAllowed(
  writer: WriterIdentity,
  creator: CreatorContext,
  options: EditableOptions,
): boolean {
  // 1. The creator (default writer).
  if (writer.id === creator.creatorId) return true;
  if (creator.creatorSuperAdminId && writer.kind === 'super_admin' && writer.id === creator.creatorSuperAdminId) {
    return true;
  }
  if (writer.kind === 'user' && creator.creatorSuperAdminId && writer.superAdminId === creator.creatorSuperAdminId) {
    return true;
  }

  // 2. The Club Admin of the creator's club(s).
  if (writer.kind === 'user' && creator.clubAdmins.some((a) => a.id === writer.id)) return true;

  // 3. Subjects ticked in Editable Options.
  return editableOptionAccess(writer, options) !== null;
}

/**
 * Which Editable Options checkbox (if any) enables this account:
 * 'full' for admins / operators / registered users, 'translations' for translators
 * ("edit in the other languages"), null when no ticked option covers it.
 */
export function editableOptionAccess(
  account: WriterIdentity,
  options: EditableOptions,
): 'full' | 'translations' | null {
  if (options.editableAdmin) {
    if (account.kind === 'super_admin') return 'full';
    if (account.kind === 'user' && (account.userType === 'ADMIN' || account.superAdminId)) return 'full';
    if (account.kind === 'staff' && account.staffKind === 'CO_ADMIN') return 'full';
  }
  // Operators: only those enabled in Super Admin → Operators ("Allow operator to publish articles").
  if (
    options.editableOperators &&
    account.kind === 'staff' &&
    account.staffKind === 'OPERATOR' &&
    !isTranslatorRole(account.roleLabel) &&
    account.canPublishArticles
  ) {
    return 'full';
  }
  // Registered users: only those enabled in their PCU ("Enable user to edit the articles").
  if (options.editableUsers && account.kind === 'user' && account.canEditArticles) return 'full';
  if (options.editableTranslators && account.kind === 'staff' && isTranslatorRole(account.roleLabel)) {
    return 'translations';
  }
  return null;
}

/** The logged-in account (token userId): super admin, users_new user, or Movesbook staff account. */
export async function findAccountById(id: string): Promise<WriterIdentity | null> {
  const user = await prisma.user.findUnique({
    where: { id },
    select: { id: true, username: true, userType: true, superAdminId: true, image: true },
  });
  if (user) return userIdentity(user);
  const superAdmin = await prisma.superAdmin.findUnique({
    where: { id },
    select: { id: true, username: true, isActive: true },
  });
  if (superAdmin?.isActive) return { kind: 'super_admin', id: superAdmin.id, username: superAdmin.username, image: null };
  const staff = await prisma.staffAccount.findUnique({
    where: { id },
    select: { id: true, username: true, kind: true, roleLabel: true, imageUrl: true, otherInfos: true },
  });
  if (staff) return staffIdentity(staff);
  return null;
}

/** True when the username is the creator's own (case-insensitive). */
export function isCreatorUsername(creator: CreatorContext, username: string | null | undefined): boolean {
  return sameName(creator.ownUsername, username);
}
