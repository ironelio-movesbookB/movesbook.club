import { ProcedureRecordStatus } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { procedureService } from '@/lib/procedures';
import { listInstallmentsForRecords } from '@/lib/procedures/installmentService';
import { PROCEDURE_TYPE_CODES, decimalToNumber } from '@/lib/procedures/types';
import { WORK_GROUP_SUBSCRIPTION_SOURCE } from '@/lib/club/workGroupSubscriptionService';
import {
  subscriptionStatusLabel,
  type SubscriptionGridRow,
} from '@/lib/club/subscriptionArchiveFilters';
import type { CoachWorkspace } from '@/lib/club/clubCoachService';

function metaOf(raw: unknown): Record<string, unknown> {
  return raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
}

function str(v: unknown): string {
  return typeof v === 'string' ? v : v == null ? '' : String(v);
}

/** Course / work-group subscriptions for the shared Manage Subscriptions grid. */
export async function listSubscriptionGridRows(
  ws: CoachWorkspace,
  opts?: { workGroupId?: string },
): Promise<SubscriptionGridRow[]> {
  const type = await procedureService.getProcedureTypeByCode(PROCEDURE_TYPE_CODES.COURSE_SUBSCRIPTION);
  if (!type) return [];

  const records = await prisma.procedureRecord.findMany({
    where: {
      clubId: ws.id,
      procedureTypeId: type.id,
      status: ProcedureRecordStatus.ACTIVE,
    },
    include: {
      member: { select: { id: true, firstName: true, surname: true, name: true, image: true } },
    },
    orderBy: { recordDate: 'desc' },
    take: 2000,
  });

  const filtered = records.filter((row) => {
    const meta = metaOf(row.metadata);
    if (opts?.workGroupId) {
      return meta.workGroupId === opts.workGroupId && meta.source === WORK_GROUP_SUBSCRIPTION_SOURCE;
    }
    return true;
  });

  const installmentsByRecord = await listInstallmentsForRecords(filtered.map((r) => r.id));

  return filtered.map((row) => {
    const meta = metaOf(row.metadata);
    const toPay = decimalToNumber(row.totalAmount as never);
    const paid = decimalToNumber(row.paidAmount as never);
    const rest = decimalToNumber(row.balanceAmount as never);
    const installments = installmentsByRecord.get(row.id) ?? [];
    const memberName =
      [row.member.firstName, row.member.surname].filter(Boolean).join(' ').trim() ||
      row.member.name ||
      row.member.id;
    const startDate = row.recordDate.toISOString().slice(0, 10);
    const endDate = row.dueDate ? row.dueDate.toISOString().slice(0, 10) : '';
    const base = {
      id: row.id,
      image: row.member.image ?? null,
      name: memberName,
      typology: str(meta.typology) || 'Subscription',
      area: str(meta.area),
      sectionCourse: str(meta.sectionCourse) || str(meta.courseName),
      startDate,
      endDate,
      toPay,
      paid,
      rest,
      installment: installments.length ? String(installments.length) : '—',
      contract: str(meta.contract),
      vendor: str(meta.vendor) || str(meta.instructorName),
      status: '',
      memberId: row.memberId,
      workGroupId: typeof meta.workGroupId === 'string' ? meta.workGroupId : null,
    };
    return { ...base, status: subscriptionStatusLabel(base) };
  });
}
