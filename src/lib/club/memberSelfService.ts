import { NextRequest, NextResponse } from 'next/server';
import { verifyToken } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { listReservationsArchive } from '@/lib/club/archives/clubArchiveService';
import { payModeLabel } from '@/lib/procedures/payModes';
import { PROCEDURE_TYPE_CODES } from '@/lib/procedures/types';

/** Member logged in, looking at his own administrative data in one club. */
export type MemberClubContext = {
  userId: string;
  username: string;
  club: { id: string; name: string; adminId: string };
};

export const MEMBER_ADMIN_SECTIONS = [
  'profile',
  'memberships',
  'subscriptions',
  'bookings',
  'services',
  'products',
  'deadlines',
  'payments',
  'receipts',
  'events',
] as const;

export type MemberAdminSection = (typeof MEMBER_ADMIN_SECTIONS)[number];

export function isMemberAdminSection(value: unknown): value is MemberAdminSection {
  return (MEMBER_ADMIN_SECTIONS as readonly string[]).includes(String(value));
}

export type MemberSectionColumn = { key: string; header: string; money?: boolean; date?: boolean };
export type MemberSectionRow = Record<string, string | number | null>;
export type MemberSectionData = {
  section: MemberAdminSection;
  columns: MemberSectionColumn[];
  rows: MemberSectionRow[];
};

/** The member must belong to the club; staff accounts use the club archives instead. */
export async function getMemberClubContext(
  request: NextRequest,
  clubId: string,
): Promise<{ ctx: MemberClubContext } | { error: NextResponse }> {
  const token = request.headers.get('authorization')?.replace('Bearer ', '');
  const decoded = token ? verifyToken(token) : null;
  if (!decoded?.userId) return { error: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }) };
  const userId = String(decoded.userId);
  const [club, membership, user] = await Promise.all([
    prisma.club.findUnique({ where: { id: clubId }, select: { id: true, name: true, adminId: true } }),
    prisma.clubMember.findUnique({ where: { clubId_memberId: { clubId, memberId: userId } }, select: { id: true } }),
    prisma.user.findUnique({ where: { id: userId }, select: { username: true } }),
  ]);
  if (!club || !user) return { error: NextResponse.json({ error: 'Club not found' }, { status: 404 }) };
  if (!membership) {
    return { error: NextResponse.json({ error: 'You are not a member of this club' }, { status: 403 }) };
  }
  return { ctx: { userId, username: user.username, club: { id: club.id, name: club.name, adminId: club.adminId } } };
}

function money(value: unknown): number {
  return Math.round(Number(value ?? 0) * 100) / 100;
}

function day(value: Date | null | undefined): string | null {
  return value ? value.toISOString().slice(0, 10) : null;
}

function metaText(metadata: unknown, keys: string[]): string {
  if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) return '';
  const meta = metadata as Record<string, unknown>;
  for (const key of keys) {
    const value = String(meta[key] ?? '').trim();
    if (value) return value;
  }
  return '';
}

const DETAIL_KEYS = [
  'serviceName',
  'productName',
  'membershipName',
  'courseName',
  'eventName',
  'debtLabel',
  'expenseName',
];

const TYPE_LABEL: Record<string, string> = {
  service_sale: 'Service',
  product_sale: 'Product',
  membership: 'Membership',
  course_subscription: 'Subscription',
  member_debt: 'Debt',
  member_credit: 'Credit',
  event_subscription: 'Event',
  expense: 'Expense',
};

/** Types the member pays to the club (credits and expenses are paid by the club). */
const PAYABLE_TYPES = [
  PROCEDURE_TYPE_CODES.SERVICE_SALE,
  PROCEDURE_TYPE_CODES.PRODUCT_SALE,
  PROCEDURE_TYPE_CODES.MEMBERSHIP,
  PROCEDURE_TYPE_CODES.COURSE_SUBSCRIPTION,
  PROCEDURE_TYPE_CODES.MEMBER_DEBT,
  PROCEDURE_TYPE_CODES.EVENT_SUBSCRIPTION,
] as string[];

const RECORD_COLUMNS: MemberSectionColumn[] = [
  { key: 'detail', header: 'Detail' },
  { key: 'date', header: 'Date', date: true },
  { key: 'expireDate', header: 'Expiration Date', date: true },
  { key: 'total', header: 'Cost', money: true },
  { key: 'paid', header: 'Paid', money: true },
  { key: 'rest', header: 'Rest', money: true },
  { key: 'notes', header: 'Notes' },
];

async function recordRows(ctx: MemberClubContext, code: string): Promise<MemberSectionRow[]> {
  const records = await prisma.procedureRecord.findMany({
    where: { clubId: ctx.club.id, memberId: ctx.userId, procedureType: { code } },
    orderBy: { recordDate: 'desc' },
    take: 500,
  });
  return records.map((r) => ({
    id: r.id,
    detail: metaText(r.metadata, DETAIL_KEYS) || TYPE_LABEL[code] || '-',
    date: day(r.recordDate),
    expireDate: day(r.dueDate),
    total: money(r.totalAmount),
    paid: money(r.paidAmount),
    rest: money(r.balanceAmount),
    notes: r.notes ?? '',
  }));
}

export async function memberSectionData(
  ctx: MemberClubContext,
  section: MemberAdminSection,
): Promise<MemberSectionData> {
  switch (section) {
    case 'profile': {
      const [user, membership] = await Promise.all([
        prisma.user.findUnique({
          where: { id: ctx.userId },
          select: { firstName: true, surname: true, username: true, email: true },
        }),
        prisma.clubMember.findUnique({
          where: { clubId_memberId: { clubId: ctx.club.id, memberId: ctx.userId } },
          select: { joinedAt: true, membershipType: true, role: true },
        }),
      ]);
      return {
        section,
        columns: [
          { key: 'label', header: 'Field' },
          { key: 'value', header: 'Value' },
        ],
        rows: [
          { label: 'Name', value: [user?.firstName, user?.surname].filter(Boolean).join(' ') || '-' },
          { label: 'Username', value: user?.username ?? '-' },
          { label: 'Email', value: user?.email ?? '-' },
          { label: 'Club', value: ctx.club.name },
          { label: 'Member since', value: day(membership?.joinedAt) ?? '-' },
          { label: 'Membership type', value: membership?.membershipType || '-' },
          { label: 'Role', value: membership?.role || '-' },
        ],
      };
    }
    case 'memberships':
      return { section, columns: RECORD_COLUMNS, rows: await recordRows(ctx, PROCEDURE_TYPE_CODES.MEMBERSHIP) };
    case 'subscriptions':
      return {
        section,
        columns: RECORD_COLUMNS,
        rows: await recordRows(ctx, PROCEDURE_TYPE_CODES.COURSE_SUBSCRIPTION),
      };
    case 'services':
      return { section, columns: RECORD_COLUMNS, rows: await recordRows(ctx, PROCEDURE_TYPE_CODES.SERVICE_SALE) };
    case 'products':
      return { section, columns: RECORD_COLUMNS, rows: await recordRows(ctx, PROCEDURE_TYPE_CODES.PRODUCT_SALE) };
    case 'events':
      return {
        section,
        columns: RECORD_COLUMNS,
        rows: await recordRows(ctx, PROCEDURE_TYPE_CODES.EVENT_SUBSCRIPTION),
      };
    case 'bookings': {
      const result = await listReservationsArchive(
        { userId: ctx.club.adminId, club: { id: ctx.club.id, name: ctx.club.name }, workspaceKind: 'club' },
        { page: 1, pageSize: 1000, memberId: ctx.userId },
      ).catch(() => ({ items: [] as Record<string, unknown>[] }));
      return {
        section,
        columns: [
          { key: 'course', header: 'Course / Section' },
          { key: 'date', header: 'Date', date: true },
          { key: 'status', header: 'Status' },
        ],
        rows: result.items
          .filter((row) => String(row.userId ?? '') === ctx.userId)
          .map((row) => ({
            id: String(row.id ?? ''),
            course: String(row.course ?? '-'),
            date: String(row.insertDate ?? '') || null,
            status: String(row.status ?? '-'),
          })),
      };
    }
    case 'deadlines': {
      const installments = await prisma.procedureInstallment.findMany({
        where: {
          procedureRecord: {
            clubId: ctx.club.id,
            memberId: ctx.userId,
            status: 'ACTIVE',
            procedureType: { code: { in: PAYABLE_TYPES } },
          },
        },
        include: { procedureRecord: { include: { procedureType: { select: { code: true } } } } },
        orderBy: [{ expireDate: 'asc' }, { paymentDate: 'asc' }],
        take: 500,
      });
      return {
        section,
        columns: [
          { key: 'typology', header: 'Typology' },
          { key: 'detail', header: 'Detail' },
          { key: 'expireDate', header: 'Deadline', date: true },
          { key: 'value', header: 'Value', money: true },
          { key: 'paid', header: 'Paid', money: true },
          { key: 'rest', header: 'Rest', money: true },
          { key: 'notes', header: 'Notes' },
        ],
        rows: installments.map((i) => {
          const code = i.procedureRecord.procedureType.code;
          return {
            id: i.id,
            recordId: i.procedureRecordId,
            procedureType: code,
            typology: TYPE_LABEL[code] ?? code,
            detail: metaText(i.procedureRecord.metadata, DETAIL_KEYS) || '-',
            expireDate: day(i.expireDate ?? i.paymentDate),
            value: money(Number(i.paid) + Number(i.balance)),
            paid: money(i.paid),
            rest: money(i.balance),
            notes: i.description ?? '',
          };
        }),
      };
    }
    case 'payments': {
      const payments = await prisma.procedurePayment.findMany({
        where: { cancelledAt: null, procedureRecord: { clubId: ctx.club.id, memberId: ctx.userId } },
        include: { procedureRecord: { include: { procedureType: { select: { code: true } } } } },
        orderBy: { paymentDate: 'desc' },
        take: 500,
      });
      return {
        section,
        columns: [
          { key: 'typology', header: 'Typology' },
          { key: 'detail', header: 'Detail' },
          { key: 'date', header: 'Date', date: true },
          { key: 'amount', header: 'Payment', money: true },
          { key: 'rest', header: 'Rest after', money: true },
          { key: 'payMode', header: 'Pay mode' },
          { key: 'notes', header: 'Notes' },
        ],
        rows: payments.map((p) => {
          const code = p.procedureRecord.procedureType.code;
          return {
            id: p.id,
            typology: TYPE_LABEL[code] ?? code,
            detail: metaText(p.procedureRecord.metadata, DETAIL_KEYS) || '-',
            date: day(p.paymentDate),
            amount: money(p.amount),
            rest: p.balanceAfter == null ? null : money(p.balanceAfter),
            payMode: p.payMode ? payModeLabel(p.payMode) : '-',
            notes: p.notes ?? '',
          };
        }),
      };
    }
    case 'receipts': {
      const receipts = await prisma.procedureReceipt.findMany({
        where: { clubId: ctx.club.id, memberId: ctx.userId },
        orderBy: { receiptDate: 'desc' },
        take: 500,
      });
      return {
        section,
        columns: [
          { key: 'document', header: 'Document' },
          { key: 'number', header: 'No. of document' },
          { key: 'date', header: 'Date', date: true },
          { key: 'detail', header: 'Detail' },
          { key: 'paid', header: 'Payment', money: true },
          { key: 'annotations', header: 'Annotations' },
        ],
        rows: receipts.map((r) => ({
          id: r.id,
          document: r.documentType ?? 'Receipt',
          number: r.documentNumber ?? '',
          date: day(r.receiptDate),
          detail: r.serviceName ?? '-',
          paid: money(r.paymentAmount),
          annotations: r.annotations ?? '',
        })),
      };
    }
  }
}
