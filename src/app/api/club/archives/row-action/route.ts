import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { findExistingTable } from '@/lib/club/legacyTableLookup';
import { getClubAuthContext } from '@/lib/procedures';
import { verifyOperatorPassword } from '@/lib/procedures/operatorAuth';

export const dynamic = 'force-dynamic';

type ArchiveAction = 'delete' | 'update';

type Body = {
  archiveType?: string;
  id?: string;
  action?: ArchiveAction;
  adminPassword?: string;
  patch?: Record<string, unknown>;
};

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function dateOnly(value: unknown): string | null {
  const raw = text(value).slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(raw) ? raw : null;
}

function numberOrNull(value: unknown): number | null {
  if (value === '' || value == null) return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

async function requirePassword(userId: string, password: string | undefined) {
  if (!password?.trim()) return 'Enter the Club Admin password.';
  if (!(await verifyOperatorPassword(userId, password))) return 'Invalid password.';
  return null;
}

async function clubMemberIds(clubId: string): Promise<Set<string>> {
  const rows = await prisma.clubMember.findMany({
    where: { clubId },
    select: { memberId: true },
  });
  return new Set(rows.map((row) => row.memberId));
}

async function rowUserId(table: string, id: string): Promise<string | null> {
  const rows = await prisma.$queryRawUnsafe<{ user_id: bigint | number | string | null }[]>(
    `SELECT user_id FROM \`${table}\` WHERE id = ? LIMIT 1`,
    id,
  );
  const userId = rows[0]?.user_id;
  return userId == null ? null : String(userId);
}

async function assertClubMemberRow(clubId: string, table: string, id: string) {
  const userId = await rowUserId(table, id);
  if (!userId) return 'Record not found.';
  const members = await clubMemberIds(clubId);
  if (!members.has(userId)) return 'Record not found.';
  return null;
}

function changed(count: unknown) {
  return Number(count) > 0;
}

export async function POST(request: NextRequest) {
  try {
    const auth = await getClubAuthContext(request);
    if ('error' in auth) return auth.error;

    const body = (await request.json().catch(() => null)) as Body | null;
    const archiveType = text(body?.archiveType);
    const id = text(body?.id);
    const action = body?.action;
    if (!archiveType || !id || (action !== 'delete' && action !== 'update')) {
      return NextResponse.json({ error: 'Archive row and action are required.' }, { status: 400 });
    }

    const passwordError = await requirePassword(auth.ctx.userId, body?.adminPassword);
    if (passwordError) {
      return NextResponse.json({ error: passwordError }, { status: 403 });
    }

    const patch = body?.patch ?? {};
    const clubId = auth.ctx.club.id;

    if (archiveType === 'subscriptions' || archiveType === 'affiliations') {
      const table = await findExistingTable(['club_member_subscriptions', 'club_member_subscription']);
      if (!table) return NextResponse.json({ error: 'Subscription table is missing.' }, { status: 404 });
      const count =
        action === 'delete'
          ? await prisma.$executeRawUnsafe(
              `UPDATE \`${table}\` SET delete_status = 1 WHERE id = ? AND club_id = ?`,
              id,
              clubId,
            )
          : await prisma.$executeRawUnsafe(
              `UPDATE \`${table}\`
               SET subscription_name = COALESCE(?, subscription_name),
                   start_date = COALESCE(?, start_date),
                   end_date = COALESCE(?, end_date),
                   amount = COALESCE(?, amount)
               WHERE id = ? AND club_id = ?`,
              text(patch.service) || null,
              dateOnly(patch.insertDate),
              dateOnly(patch.expirationDate),
              numberOrNull(patch.value),
              id,
              clubId,
            );
      if (!changed(count)) return NextResponse.json({ error: 'Record not found.' }, { status: 404 });
      return NextResponse.json({ success: true });
    }

    if (archiveType === 'reservations') {
      const table = await findExistingTable(['reservations']);
      if (!table) return NextResponse.json({ error: 'Reservations table is missing.' }, { status: 404 });
      const count =
        action === 'delete'
          ? await prisma.$executeRawUnsafe(
              `DELETE FROM \`${table}\` WHERE id = ? AND club_id = ?`,
              id,
              clubId,
            )
          : await prisma.$executeRawUnsafe(
              `UPDATE \`${table}\`
               SET course_name = COALESCE(?, course_name),
                   date = COALESCE(?, date)
               WHERE id = ? AND club_id = ?`,
              text(patch.service) || text(patch.course) || null,
              dateOnly(patch.insertDate),
              id,
              clubId,
            );
      if (!changed(count)) return NextResponse.json({ error: 'Record not found.' }, { status: 404 });
      return NextResponse.json({ success: true });
    }

    if (archiveType === 'credits') {
      const table = await findExistingTable(['insert_credits', 'insert_credit']);
      if (!table) return NextResponse.json({ error: 'Credit table is missing.' }, { status: 404 });
      const ownershipError = await assertClubMemberRow(clubId, table, id);
      if (ownershipError) return NextResponse.json({ error: ownershipError }, { status: 404 });
      const count =
        action === 'delete'
          ? await prisma.$executeRawUnsafe(`DELETE FROM \`${table}\` WHERE id = ?`, id)
          : await prisma.$executeRawUnsafe(
              `UPDATE \`${table}\`
               SET credit_available = COALESCE(?, credit_available),
                   last_annotations = COALESCE(?, last_annotations)
               WHERE id = ?`,
              numberOrNull(patch.value),
              numberOrNull(patch.paid),
              id,
            );
      if (!changed(count)) return NextResponse.json({ error: 'Record not found.' }, { status: 404 });
      return NextResponse.json({ success: true });
    }

    if (archiveType === 'accesses') {
      const table = await findExistingTable(['club_access_controls']);
      if (!table) return NextResponse.json({ error: 'Access table is missing.' }, { status: 404 });
      const ownershipError = await assertClubMemberRow(clubId, table, id);
      if (ownershipError) return NextResponse.json({ error: ownershipError }, { status: 404 });
      const count =
        action === 'delete'
          ? await prisma.$executeRawUnsafe(`DELETE FROM \`${table}\` WHERE id = ?`, id)
          : await prisma.$executeRawUnsafe(
              `UPDATE \`${table}\`
               SET outcome = COALESCE(?, outcome),
                   date = COALESCE(?, date)
               WHERE id = ?`,
              text(patch.casual) || text(patch.outcome) || null,
              dateOnly(patch.insertDate),
              id,
            );
      if (!changed(count)) return NextResponse.json({ error: 'Record not found.' }, { status: 404 });
      return NextResponse.json({ success: true });
    }

    if (archiveType === 'marketing-contacts') {
      const table = await findExistingTable(['club_setting_contacts', 'club_setting_contact']);
      if (!table) return NextResponse.json({ error: 'Contacts table is missing.' }, { status: 404 });
      const count =
        action === 'delete'
          ? await prisma.$executeRawUnsafe(
              `DELETE FROM \`${table}\` WHERE id = ? AND club_id = ?`,
              id,
              clubId,
            )
          : await prisma.$executeRawUnsafe(
              `UPDATE \`${table}\`
               SET name = COALESCE(?, name),
                   email = COALESCE(?, email)
               WHERE id = ? AND club_id = ?`,
              text(patch.name) || null,
              text(patch.casual) || null,
              id,
              clubId,
            );
      if (!changed(count)) return NextResponse.json({ error: 'Record not found.' }, { status: 404 });
      return NextResponse.json({ success: true });
    }

    if (archiveType === 'product-sales-unified' && !id.startsWith('proc-')) {
      const table = await findExistingTable(['archive_seles', 'archive_sele']);
      if (!table) return NextResponse.json({ error: 'Purchase table is missing.' }, { status: 404 });
      const ownershipError = await assertClubMemberRow(clubId, table, id);
      if (ownershipError) return NextResponse.json({ error: ownershipError }, { status: 404 });
      const count =
        action === 'delete'
          ? await prisma.$executeRawUnsafe(
              `UPDATE \`${table}\` SET delete_status = 1 WHERE id = ? AND delete_status = 0`,
              id,
            )
          : await prisma.$executeRawUnsafe(
              `UPDATE \`${table}\`
               SET total_amount = COALESCE(?, total_amount),
                   purchase_date = COALESCE(?, purchase_date),
                   sector = COALESCE(?, sector)
               WHERE id = ? AND delete_status = 0`,
              numberOrNull(patch.value),
              dateOnly(patch.insertDate),
              text(patch.casual) || null,
              id,
            );
      if (!changed(count)) return NextResponse.json({ error: 'Record not found.' }, { status: 404 });
      return NextResponse.json({ success: true });
    }

    return NextResponse.json({ error: 'This archive row cannot be changed here.' }, { status: 400 });
  } catch (error) {
    console.error('POST club archive row action:', error);
    return NextResponse.json({ error: 'Could not update this record.' }, { status: 500 });
  }
}
