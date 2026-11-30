import { Prisma, ProcedureRecordStatus } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { procedureService } from '@/lib/procedures';
import { createInstallment, listInstallments, updateInstallment } from '@/lib/procedures/installmentService';
import { PROCEDURE_TYPE_CODES, type ClubAuthContext } from '@/lib/procedures/types';
import {
  paymentPlanDates,
  paymentPlanTotal,
  type WorkGroupPaymentPlan,
} from '@/lib/club/clubWorkGroup.constants';
import { WorkGroupError, getWorkGroup } from '@/lib/club/clubWorkGroupService';
import type { CoachWorkspace } from '@/lib/club/clubCoachService';

export const WORK_GROUP_SUBSCRIPTION_SOURCE = 'work_group';

export type WorkGroupDeadlineStatus = 'paid' | 'expired' | 'pending';

export type WorkGroupDeadlineBadge = {
  installmentId: string;
  recordId: string;
  date: string;
  cost: number;
  paid: number;
  rest: number;
  status: WorkGroupDeadlineStatus;
  showStatusAtCallUp: boolean;
};

export type WorkGroupMemberSubscription = {
  memberId: string;
  recordId: string | null;
  planId: string | null;
  startDate: string;
  endDate: string;
  toPay: number;
  paid: number;
  rest: number;
  deadlines: WorkGroupDeadlineBadge[];
};

function roundMoney(value: number): number {
  return Math.round(value * 100) / 100;
}

function todayIso(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

function toDateOnly(value: string): Date {
  return new Date(`${value.slice(0, 10)}T00:00:00.000Z`);
}

function deadlineStatus(expireDate: string | null, rest: number): WorkGroupDeadlineStatus {
  if (rest <= 0.005) return 'paid';
  const day = (expireDate || todayIso()).slice(0, 10);
  if (day < todayIso()) return 'expired';
  return 'pending';
}

function metaOf(raw: unknown): Record<string, unknown> {
  return raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
}

async function procedureTypeId(): Promise<string> {
  const type = await procedureService.getProcedureTypeByCode(PROCEDURE_TYPE_CODES.COURSE_SUBSCRIPTION);
  if (!type) throw new WorkGroupError('Course subscription procedure type is missing', 500);
  return type.id;
}

async function findActiveRecord(clubId: string, groupId: string, memberId: string) {
  const typeId = await procedureTypeId();
  const rows = await prisma.procedureRecord.findMany({
    where: {
      clubId,
      memberId,
      procedureTypeId: typeId,
      status: ProcedureRecordStatus.ACTIVE,
    },
    orderBy: { createdAt: 'desc' },
    take: 20,
  });
  return (
    rows.find((row) => {
      const meta = metaOf(row.metadata);
      return meta.workGroupId === groupId && meta.source === WORK_GROUP_SUBSCRIPTION_SOURCE;
    }) ?? null
  );
}

function planFromGroup(group: Awaited<ReturnType<typeof getWorkGroup>>, planId: string): WorkGroupPaymentPlan {
  const plan = group.paymentPlans.find((p) => p.id === planId);
  if (!plan) throw new WorkGroupError('Select a deadlines-of-payment record first', 400);
  return plan;
}

async function badgesForRecord(
  recordId: string,
  showStatusAtCallUp: boolean,
): Promise<WorkGroupDeadlineBadge[]> {
  const installments = await listInstallments(recordId);
  return installments.map((row) => {
    const paid = roundMoney(row.paid);
    const rest = roundMoney(row.balance);
    const cost = roundMoney(paid + rest);
    return {
      installmentId: row.id,
      recordId,
      date: (row.expireDate || row.paymentDate).slice(0, 10),
      cost,
      paid,
      rest,
      status: deadlineStatus(row.expireDate, rest),
      showStatusAtCallUp,
    };
  });
}

export async function listWorkGroupMemberSubscriptions(
  ws: CoachWorkspace,
  groupId: string,
): Promise<WorkGroupMemberSubscription[]> {
  const group = await getWorkGroup(ws, groupId);
  const typeId = await procedureTypeId();
  const memberIds = group.members.map((m) => m.id);
  if (memberIds.length === 0) return [];

  const records = await prisma.procedureRecord.findMany({
    where: {
      clubId: ws.id,
      memberId: { in: memberIds },
      procedureTypeId: typeId,
      status: ProcedureRecordStatus.ACTIVE,
    },
    orderBy: { createdAt: 'desc' },
  });

  const byMember = new Map<string, (typeof records)[number]>();
  for (const row of records) {
    const meta = metaOf(row.metadata);
    if (meta.workGroupId !== groupId || meta.source !== WORK_GROUP_SUBSCRIPTION_SOURCE) continue;
    if (!byMember.has(row.memberId)) byMember.set(row.memberId, row);
  }

  const out: WorkGroupMemberSubscription[] = [];
  for (const member of group.members) {
    const record = byMember.get(member.id) ?? null;
    if (!record) {
      out.push({
        memberId: member.id,
        recordId: null,
        planId: null,
        startDate: '',
        endDate: '',
        toPay: 0,
        paid: 0,
        rest: 0,
        deadlines: [],
      });
      continue;
    }
    const meta = metaOf(record.metadata);
    const showStatusAtCallUp = Boolean(meta.showStatusAtCallUp);
    const deadlines = await badgesForRecord(record.id, showStatusAtCallUp);
    const toPay = roundMoney(Number(record.totalAmount));
    const paid = roundMoney(Number(record.paidAmount));
    const rest = roundMoney(Number(record.balanceAmount));
    out.push({
      memberId: member.id,
      recordId: record.id,
      planId: typeof meta.workGroupPlanId === 'string' ? meta.workGroupPlanId : null,
      startDate: record.recordDate.toISOString().slice(0, 10),
      endDate: record.dueDate ? record.dueDate.toISOString().slice(0, 10) : '',
      toPay,
      paid,
      rest,
      deadlines,
    });
  }
  return out;
}

async function replaceInstallmentsFromPlan(
  recordId: string,
  plan: WorkGroupPaymentPlan,
  tx: Prisma.TransactionClient,
) {
  await tx.procedureInstallment.deleteMany({ where: { procedureRecordId: recordId } });
  const dates = paymentPlanDates(plan);
  for (const date of dates) {
    await createInstallment(
      {
        procedureRecordId: recordId,
        balance: plan.costEach,
        paid: 0,
        paymentDate: date,
        expireDate: date,
        description: `Deadline ${formatDeadlineLabel(date)}`,
      },
      tx,
    );
  }
}

function formatDeadlineLabel(ymd: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(ymd);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : ymd;
}

/** Load the selected payment-plan deadlines onto a member (creates/replaces archive deadlines). */
export async function assignSelectedPlanToMember(
  ctx: ClubAuthContext,
  ws: CoachWorkspace,
  groupId: string,
  memberId: string,
  planId: string,
): Promise<WorkGroupMemberSubscription> {
  const group = await getWorkGroup(ws, groupId);
  if (!group.members.some((m) => m.id === memberId)) {
    throw new WorkGroupError('Athlete is not in this group', 400);
  }
  const plan = planFromGroup(group, planId);
  const dates = paymentPlanDates(plan);
  if (dates.length === 0) throw new WorkGroupError('The selected plan has no deadlines', 400);

  const total = paymentPlanTotal(plan);
  const startDate = dates[0];
  const endDate = dates[dates.length - 1];
  const typeId = await procedureTypeId();
  const existing = await findActiveRecord(ws.id, groupId, memberId);

  const recordId = await prisma.$transaction(async (tx) => {
    if (existing) {
      await tx.procedureRecord.update({
        where: { id: existing.id },
        data: {
          totalAmount: total,
          paidAmount: 0,
          balanceAmount: total,
          recordDate: toDateOnly(startDate),
          dueDate: toDateOnly(endDate),
          metadata: {
            ...metaOf(existing.metadata),
            source: WORK_GROUP_SUBSCRIPTION_SOURCE,
            workGroupId: groupId,
            workGroupPlanId: plan.id,
            courseName: group.name,
            showStatusAtCallUp: plan.showStatusAtCallUp,
            typology: 'Subscription',
            area: group.category,
            sectionCourse: group.name,
          } as Prisma.InputJsonValue,
        },
      });
      await replaceInstallmentsFromPlan(existing.id, plan, tx);
      return existing.id;
    }

    const created = await tx.procedureRecord.create({
      data: {
        procedureTypeId: typeId,
        clubId: ws.id,
        memberId,
        operatorId: ctx.userId,
        totalAmount: total,
        paidAmount: 0,
        balanceAmount: total,
        recordDate: toDateOnly(startDate),
        dueDate: toDateOnly(endDate),
        notes: null,
        metadata: {
          source: WORK_GROUP_SUBSCRIPTION_SOURCE,
          workGroupId: groupId,
          workGroupPlanId: plan.id,
          courseName: group.name,
          showStatusAtCallUp: plan.showStatusAtCallUp,
          typology: 'Subscription',
          area: group.category,
          sectionCourse: group.name,
        } as Prisma.InputJsonValue,
        status: ProcedureRecordStatus.ACTIVE,
      },
    });
    await replaceInstallmentsFromPlan(created.id, plan, tx);
    return created.id;
  });

  const list = await listWorkGroupMemberSubscriptions(ws, groupId);
  const row = list.find((r) => r.memberId === memberId);
  if (!row?.recordId) throw new WorkGroupError('Failed to create deadlines', 500);
  void recordId;
  return row;
}

/** Create a custom installment plan for one athlete (Create new). */
export async function createCustomPlanForMember(
  ctx: ClubAuthContext,
  ws: CoachWorkspace,
  groupId: string,
  memberId: string,
  input: {
    recurrenceMonths: 1 | 2 | 3;
    count: number;
    costEach: number;
    firstDate: string;
    showStatusAtCallUp: boolean;
  },
): Promise<WorkGroupMemberSubscription> {
  const plan: WorkGroupPaymentPlan = {
    id: `custom-${Date.now()}`,
    recurrenceMonths: input.recurrenceMonths,
    count: input.count,
    costEach: input.costEach,
    firstDate: input.firstDate,
    showStatusAtCallUp: input.showStatusAtCallUp,
  };
  // Temporarily inject into group-like assign by mutating through assign with synthetic plan
  const group = await getWorkGroup(ws, groupId);
  if (!group.members.some((m) => m.id === memberId)) {
    throw new WorkGroupError('Athlete is not in this group', 400);
  }
  const dates = paymentPlanDates(plan);
  if (dates.length === 0) throw new WorkGroupError('Enter a valid first deadline', 400);
  const total = paymentPlanTotal(plan);
  const startDate = dates[0];
  const endDate = dates[dates.length - 1];
  const typeId = await procedureTypeId();
  const existing = await findActiveRecord(ws.id, groupId, memberId);

  await prisma.$transaction(async (tx) => {
    let recordId = existing?.id;
    if (!recordId) {
      const created = await tx.procedureRecord.create({
        data: {
          procedureTypeId: typeId,
          clubId: ws.id,
          memberId,
          operatorId: ctx.userId,
          totalAmount: total,
          paidAmount: 0,
          balanceAmount: total,
          recordDate: toDateOnly(startDate),
          dueDate: toDateOnly(endDate),
          notes: null,
          metadata: {
            source: WORK_GROUP_SUBSCRIPTION_SOURCE,
            workGroupId: groupId,
            workGroupPlanId: plan.id,
            courseName: group.name,
            showStatusAtCallUp: plan.showStatusAtCallUp,
            typology: 'Subscription',
            area: group.category,
            sectionCourse: group.name,
          } as Prisma.InputJsonValue,
          status: ProcedureRecordStatus.ACTIVE,
        },
      });
      recordId = created.id;
    } else {
      await tx.procedureRecord.update({
        where: { id: recordId },
        data: {
          totalAmount: total,
          paidAmount: 0,
          balanceAmount: total,
          recordDate: toDateOnly(startDate),
          dueDate: toDateOnly(endDate),
          metadata: {
            ...metaOf(existing!.metadata),
            source: WORK_GROUP_SUBSCRIPTION_SOURCE,
            workGroupId: groupId,
            workGroupPlanId: plan.id,
            courseName: group.name,
            showStatusAtCallUp: plan.showStatusAtCallUp,
            typology: 'Subscription',
            area: group.category,
            sectionCourse: group.name,
          } as Prisma.InputJsonValue,
        },
      });
    }
    await replaceInstallmentsFromPlan(recordId, plan, tx);
  });

  const list = await listWorkGroupMemberSubscriptions(ws, groupId);
  const row = list.find((r) => r.memberId === memberId);
  if (!row) throw new WorkGroupError('Failed to create deadlines', 500);
  return row;
}

export async function markWorkGroupDeadlinePaid(
  ctx: ClubAuthContext,
  ws: CoachWorkspace,
  groupId: string,
  installmentId: string,
): Promise<WorkGroupMemberSubscription> {
  const installment = await prisma.procedureInstallment.findFirst({
    where: { id: installmentId },
    include: { procedureRecord: true },
  });
  if (!installment) throw new WorkGroupError('Deadline not found', 404);
  const record = installment.procedureRecord;
  const meta = metaOf(record.metadata);
  if (record.clubId !== ws.id || meta.workGroupId !== groupId) {
    throw new WorkGroupError('Deadline not found', 404);
  }
  const rest = roundMoney(Number(installment.balance));
  if (rest <= 0.005) {
    const list = await listWorkGroupMemberSubscriptions(ws, groupId);
    const row = list.find((r) => r.memberId === record.memberId);
    if (!row) throw new WorkGroupError('Athlete subscription not found', 404);
    return row;
  }

  await procedureService.addPayment(ctx, PROCEDURE_TYPE_CODES.COURSE_SUBSCRIPTION, record.id, {
    amount: rest,
    paymentDate: todayIso(),
    installmentId,
    createReceipt: false,
  });

  const list = await listWorkGroupMemberSubscriptions(ws, groupId);
  const row = list.find((r) => r.memberId === record.memberId);
  if (!row) throw new WorkGroupError('Athlete subscription not found', 404);
  return row;
}

export async function updateWorkGroupDeadline(
  ctx: ClubAuthContext,
  ws: CoachWorkspace,
  groupId: string,
  installmentId: string,
  input: { cost: number; date: string; showStatusAtCallUp?: boolean },
): Promise<WorkGroupMemberSubscription> {
  void ctx;
  const installment = await prisma.procedureInstallment.findFirst({
    where: { id: installmentId },
    include: { procedureRecord: true },
  });
  if (!installment) throw new WorkGroupError('Deadline not found', 404);
  const record = installment.procedureRecord;
  const meta = metaOf(record.metadata);
  if (record.clubId !== ws.id || meta.workGroupId !== groupId) {
    throw new WorkGroupError('Deadline not found', 404);
  }

  const paid = roundMoney(Number(installment.paid));
  const cost = roundMoney(input.cost);
  if (cost < paid) {
    throw new WorkGroupError('Cost cannot be less than the amount already paid', 400);
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date)) {
    throw new WorkGroupError('Enter a valid deadline date', 400);
  }

  const rest = roundMoney(cost - paid);
  await updateInstallment(installmentId, record.id, {
    balance: rest,
    paid,
    paymentDate: input.date,
    expireDate: input.date,
  });

  const installments = await listInstallments(record.id);
  const total = roundMoney(installments.reduce((sum, row) => sum + row.paid + row.balance, 0));
  const paidTotal = roundMoney(installments.reduce((sum, row) => sum + row.paid, 0));
  const dates = installments.map((row) => (row.expireDate || row.paymentDate).slice(0, 10)).sort();

  await prisma.procedureRecord.update({
    where: { id: record.id },
    data: {
      totalAmount: total,
      paidAmount: paidTotal,
      balanceAmount: roundMoney(total - paidTotal),
      recordDate: dates[0] ? toDateOnly(dates[0]) : record.recordDate,
      dueDate: dates[dates.length - 1] ? toDateOnly(dates[dates.length - 1]) : record.dueDate,
      metadata: {
        ...meta,
        ...(input.showStatusAtCallUp !== undefined
          ? { showStatusAtCallUp: input.showStatusAtCallUp }
          : {}),
      } as Prisma.InputJsonValue,
    },
  });

  const list = await listWorkGroupMemberSubscriptions(ws, groupId);
  const row = list.find((r) => r.memberId === record.memberId);
  if (!row) throw new WorkGroupError('Athlete subscription not found', 404);
  return row;
}
