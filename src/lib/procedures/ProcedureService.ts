import { Prisma, ProcedureRecordStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { findExistingTable } from "@/lib/club/legacyTableLookup";
import {
  getProcedureDefinition,
  getProcedureDirection,
  procedureTypologyFor,
} from "./registry";
import { procedureSubscriber } from "./subscriberOverride";
import { paginated, parsePagination } from "./pagination";
import { verifyOperatorPassword } from "./operatorAuth";
import {
  applyCardCreditPayment,
  applyVoucherCreditPayment,
  restoreCardCreditPayment,
} from "./insertCreditService";
import {
  ensureDefaultInstallment,
  applyPaymentToInstallments,
  reversePaymentOnInstallments,
  adjustInstallmentsForRecordTotalChange,
} from "./installmentService";
import { PROCEDURE_TYPE_CODES } from "./types";
import { createNumberedReceipt } from "@/lib/procedures/receiptNumbering";
import { updateTaxDocumentCounter } from "@/lib/club/otherSettingsReader";
import { mailReceiptPdfInBackground } from "./receiptPdfMail";
import {
  forgetMemberSettingsDeadlines,
  forgetMemberSettingsFirstPaid,
  memberSettingsKeyForLabel,
  MEMBER_SETTINGS_RECORD_SOURCE,
} from "@/lib/club/memberSettingsDeadlineLinks";
import type {
  AddProcedurePaymentInput,
  ClubAuthContext,
  CreateProcedureRecordInput,
  ListQuery,
  ProcedurePaymentDto,
  ProcedureReceiptDto,
  ProcedureRecordDto,
  ExpenseRecurrenceInterval,
} from "./types";
import { decimalToNumber } from "./types";

function formatUserName(user: {
  firstName: string | null;
  surname: string | null;
  name: string;
  username: string;
}): string {
  return (
    [user.firstName, user.surname].filter(Boolean).join(" ").trim() ||
    user.name ||
    user.username
  );
}

function toDateOnly(value: string): Date {
  return new Date(`${value.slice(0, 10)}T00:00:00.000Z`);
}

async function memberIdsMatchingSearch(search: string): Promise<string[]> {
  const q = search.trim();
  if (!q) return [];
  const users = await prisma.user.findMany({
    where: {
      OR: [
        { name: { contains: q } },
        { firstName: { contains: q } },
        { surname: { contains: q } },
        { username: { contains: q } },
      ],
    },
    select: { id: true },
    take: 300,
  });
  return users.map((u) => u.id);
}

async function recordListFilterExtras(query: ListQuery): Promise<{
  whereExtras: Prisma.ProcedureRecordWhereInput;
  orderBy: Prisma.ProcedureRecordOrderByWithRelationInput;
}> {
  const whereExtras: Prisma.ProcedureRecordWhereInput = {};
  if (query.fromDate || query.toDate) {
    whereExtras.recordDate = {
      ...(query.fromDate ? { gte: toDateOnly(query.fromDate) } : {}),
      ...(query.toDate ? { lte: toDateOnly(query.toDate) } : {}),
    };
  }
  const search = query.search?.trim();
  if (search) {
    const memberIds = await memberIdsMatchingSearch(search);
    whereExtras.OR = [
      { notes: { contains: search } },
      ...(memberIds.length > 0 ? [{ memberId: { in: memberIds } }] : []),
    ];
  }
  const orderBy: Prisma.ProcedureRecordOrderByWithRelationInput =
    query.orderBy === "old" ? { recordDate: "asc" } : { recordDate: "desc" };
  return { whereExtras, orderBy };
}

function buildPaymentCreateData(data: {
  procedureRecordId: string;
  amount: number;
  balanceAfter: number;
  paymentDate: Date;
  operatorId: string | null;
  payMode: string | null;
  notes: string | null;
}): Prisma.ProcedurePaymentUncheckedCreateInput {
  return data as Prisma.ProcedurePaymentUncheckedCreateInput;
}

function readBalanceAfter(payment: unknown): number | null {
  const value = (payment as { balanceAfter?: Prisma.Decimal | null })
    .balanceAfter;
  return value != null ? decimalToNumber(value) : null;
}

function roundMoney(value: number): number {
  return Math.round(value * 100) / 100;
}

function addExpenseRecurrenceDate(
  anchorDate: string,
  interval: ExpenseRecurrenceInterval,
  occurrence: number,
): string {
  const date = toDateOnly(anchorDate);
  if (interval.endsWith("d")) {
    date.setUTCDate(
      date.getUTCDate() + Number(interval.slice(0, -1)) * occurrence,
    );
    return date.toISOString().slice(0, 10);
  }

  const anchorDay = date.getUTCDate();
  const months = Number(interval.slice(0, -1)) * occurrence;
  const targetMonth = new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + months, 1),
  );
  const lastDay = new Date(
    Date.UTC(targetMonth.getUTCFullYear(), targetMonth.getUTCMonth() + 1, 0),
  ).getUTCDate();
  targetMonth.setUTCDate(Math.min(anchorDay, lastDay));
  return targetMonth.toISOString().slice(0, 10);
}

function isJsonObject(
  value: Prisma.JsonValue | undefined | null,
): value is Prisma.JsonObject {
  return (
    value !== null &&
    value !== undefined &&
    typeof value === "object" &&
    !Array.isArray(value)
  );
}

function readExpenseRecurrence(metadata: Prisma.JsonValue | null): {
  enabled: boolean;
  interval: ExpenseRecurrenceInterval;
  remaining: number;
  anchorDate: string;
  nextOccurrenceDate: string;
  nextOccurrenceNumber: number;
} | null {
  if (!isJsonObject(metadata)) return null;
  const recurrence = metadata.expenseRecurrence;
  if (!isJsonObject(recurrence)) return null;
  const {
    enabled,
    interval,
    remaining,
    anchorDate,
    nextOccurrenceDate,
    nextOccurrenceNumber,
  } = recurrence;
  if (
    enabled !== true ||
    typeof interval !== "string" ||
    !["7d", "14d", "15d", "1m", "2m", "3m"].includes(interval) ||
    typeof remaining !== "number" ||
    !Number.isInteger(remaining) ||
    remaining < 1 ||
    typeof anchorDate !== "string" ||
    typeof nextOccurrenceDate !== "string" ||
    typeof nextOccurrenceNumber !== "number" ||
    !Number.isInteger(nextOccurrenceNumber) ||
    nextOccurrenceNumber < 2
  ) {
    return null;
  }
  return {
    enabled,
    interval: interval as ExpenseRecurrenceInterval,
    remaining,
    anchorDate,
    nextOccurrenceDate,
    nextOccurrenceNumber,
  };
}

function metaString(
  metadata: Record<string, unknown> | null | undefined,
  key: string,
): string {
  const value = metadata?.[key];
  return value != null ? String(value).trim() : "";
}

function receiptMemberName(
  memberId: string,
  metadata: Record<string, unknown> | null | undefined,
  nameById: Map<string, string>,
): string {
  const shopCustomerName = metaString(metadata, "shopCustomerName");
  if (shopCustomerName) return shopCustomerName;
  const taxDocument = metadata?.taxDocument;
  if (
    taxDocument &&
    typeof taxDocument === "object" &&
    !Array.isArray(taxDocument)
  ) {
    const displayName = metaString(
      taxDocument as Record<string, unknown>,
      "memberDisplayName",
    );
    if (displayName) return displayName;
  }
  const subscriber = procedureSubscriber(metadata);
  if (subscriber) return subscriber.name;
  return nameById.get(memberId) ?? memberId;
}

async function loadUserNames(ids: string[]): Promise<Map<string, string>> {
  const profiles = await loadUserProfiles(ids);
  return new Map(Array.from(profiles.entries()).map(([id, p]) => [id, p.name]));
}

async function loadUserProfiles(
  ids: string[],
): Promise<Map<string, { name: string; image: string | null }>> {
  const unique = Array.from(new Set(ids.filter(Boolean) as string[]));
  if (unique.length === 0) return new Map();
  const users = await prisma.user.findMany({
    where: { id: { in: unique } },
    select: {
      id: true,
      firstName: true,
      surname: true,
      name: true,
      username: true,
      image: true,
    },
  });
  return new Map(
    users.map((u) => [
      u.id,
      {
        name: formatUserName(u),
        image: u.image?.trim() || null,
      },
    ]),
  );
}

async function getLegacyUserId(userId: string): Promise<string | null> {
  const fromId = userId.match(/^legacy_(\d+)(?:_|$)/);
  if (fromId?.[1]) return fromId[1];

  const mappingTable = await findExistingTable(["legacy_id_mappings"]);
  if (!mappingTable) return null;

  const rows = await prisma.$queryRawUnsafe<{ legacy_id: number | string }[]>(
    `SELECT legacy_id
     FROM \`${mappingTable}\`
     WHERE new_id = ?
       AND legacy_table = 'users'
     ORDER BY legacy_id DESC
     LIMIT 1`,
    userId,
  );

  return rows[0]?.legacy_id != null ? String(rows[0].legacy_id) : null;
}

async function getOtherSetting(
  clubId: string,
  key: string,
  userId?: string,
): Promise<string> {
  const TABLE_NAME = "club_reader_other_settings";
  const JSON_TABLE_NAME = "club_other_settings";

  try {
    const tableName = await findExistingTable([TABLE_NAME]);
    if (tableName && userId) {
      const legacyUserId = await getLegacyUserId(userId);
      const userIds = Array.from(
        new Set([userId, legacyUserId].filter(Boolean) as string[]),
      );
      const userPlaceholders = userIds.map(() => "?").join(",");

      const rows = await prisma.$queryRawUnsafe<Record<string, unknown>[]>(
        `SELECT \`${key}\` AS val
         FROM \`${tableName}\`
         WHERE club_user_id IN (${userPlaceholders})
           AND club_id = ?
         ORDER BY id DESC LIMIT 1`,
        ...userIds,
        clubId,
      );
      const val = rows?.[0]?.val != null ? String(rows[0].val) : "";
      if (val) return val;
    }
  } catch {
    /* table may not exist */
  }
  try {
    const jsonTable = await findExistingTable([JSON_TABLE_NAME]);
    if (jsonTable) {
      const rows = await prisma.$queryRawUnsafe<{ settings_json: string }[]>(
        `SELECT settings_json FROM \`${jsonTable}\` ORDER BY id DESC LIMIT 1`,
      );
      if (rows?.[0]?.settings_json) {
        const json = JSON.parse(rows[0].settings_json);
        const mapping: Record<string, string> = {
          operator_pass_status: "operatorPassStatus",
          form_pay_deadline_status: "formPayDeadlineStatus",
        };
        const jsKey = mapping[key];
        if (jsKey && json[jsKey] != null) return String(json[jsKey]);
      }
    }
  } catch {
    /* fall through */
  }
  return "";
}

function isPasswordEnabledSetting(value: string): boolean {
  const normalised = value.trim().toLowerCase();
  return (
    normalised === "yes" ||
    normalised === "y" ||
    normalised === "1" ||
    normalised === "t" ||
    normalised === "true"
  );
}

async function assertOperatorPassword(
  procedureTypeCode: string,
  operatorId: string | null | undefined,
  password: string | null | undefined,
  clubId?: string,
  userId?: string,
  requirePasswordOverride = false,
): Promise<void> {
  const requiresPassword =
    procedureTypeCode === PROCEDURE_TYPE_CODES.SERVICE_SALE ||
    procedureTypeCode === PROCEDURE_TYPE_CODES.PRODUCT_SALE ||
    procedureTypeCode === PROCEDURE_TYPE_CODES.EXPENSE;
  let passwordRequired = requiresPassword || requirePasswordOverride;
  if (clubId) {
    const setting = await getOtherSetting(
      clubId,
      "operator_pass_status",
      userId,
    );
    passwordRequired =
      isPasswordEnabledSetting(setting ?? "") || requirePasswordOverride;
  }
  const trimmed = password?.trim();
  if (!trimmed) {
    if (passwordRequired) throw new Error("Operator password is required");
    return;
  }
  if (!operatorId) throw new Error("Operator is required");
  const ok = await verifyOperatorPassword(operatorId, trimmed);
  if (!ok) throw new Error("Operator password is incorrect");
}

function mergeMetadata(
  existing: Record<string, unknown> | null | undefined,
  patch: Record<string, unknown>,
): Record<string, unknown> {
  return { ...(existing ?? {}), ...patch };
}

export class ProcedureService {
  async getProcedureTypeByCode(code: string) {
    const existing = await prisma.procedureType.findFirst({
      where: { code, isActive: true },
    });
    if (existing) return existing;

    const def = getProcedureDefinition(code);
    if (!def) return null;

    return prisma.procedureType.upsert({
      where: { code },
      update: {
        name: def.name,
        description: def.form.subtitle,
        isActive: true,
      },
      create: {
        code,
        name: def.name,
        description: def.form.subtitle,
        isActive: true,
      },
    });
  }

  async createRecord(
    ctx: ClubAuthContext,
    procedureTypeCode: string,
    input: CreateProcedureRecordInput,
  ) {
    const procedureType = await this.getProcedureTypeByCode(procedureTypeCode);
    if (!procedureType) throw new Error("Unknown procedure type");
    const receiptAllowed =
      procedureTypeCode !== PROCEDURE_TYPE_CODES.MEMBER_CREDIT;

    const deadlineStatus = await getOtherSetting(
      ctx.club.id,
      "form_pay_deadline_status",
      ctx.userId,
    );
    const skipDeadlines = deadlineStatus === "No" && !input.forceDeadline;

    const totalAmount = skipDeadlines ? 0 : roundMoney(input.totalAmount);
    const initialPayment = skipDeadlines
      ? 0
      : roundMoney(input.initialPayment ?? 0);
    if (initialPayment > totalAmount)
      throw new Error("Initial payment exceeds total amount");

    const balanceAmount = roundMoney(totalAmount - initialPayment);
    // PHP allowed “operator” to be empty on some screens. We treat `undefined` as “use current user”,
    // but preserve an explicit `null` so procedureRecord.operatorId can be null.
    const operatorId =
      input.operatorId === undefined ? ctx.userId : input.operatorId;
    await assertOperatorPassword(
      procedureTypeCode,
      operatorId,
      input.operatorPassword,
      ctx.club.id,
      ctx.userId,
    );

    const recordDate = toDateOnly(input.recordDate);
    const paymentDate = input.paymentDate
      ? toDateOnly(input.paymentDate)
      : recordDate;
    // An explicit null means "no expiration"; only an omitted dueDate inherits the payment date.
    const dueDate =
      input.dueDate === undefined
        ? paymentDate
        : input.dueDate
          ? toDateOnly(input.dueDate)
          : null;

    const baseMetadata = mergeMetadata(input.metadata ?? null, {
      ...(input.paymentType ? { paymentType: input.paymentType } : {}),
      ...(receiptAllowed && input.taxDoc != null
        ? { taxDoc: input.taxDoc }
        : {}),
      ...(receiptAllowed && input.taxDocument
        ? { taxDocument: input.taxDocument }
        : {}),
    });
    const recurrence = input.expenseRecurrence;
    if (
      recurrence &&
      (procedureTypeCode !== PROCEDURE_TYPE_CODES.EXPENSE ||
        !Number.isInteger(recurrence.repeatCount) ||
        recurrence.repeatCount < 1 ||
        recurrence.repeatCount > 1000 ||
        !["7d", "14d", "15d", "1m", "2m", "3m"].includes(recurrence.interval))
    ) {
      throw new Error("Invalid expense recurrence settings");
    }
    const metadata = recurrence
      ? mergeMetadata(baseMetadata, {
          expenseRecurrence: {
            enabled: true,
            interval: recurrence.interval,
            remaining: recurrence.repeatCount,
            anchorDate: input.recordDate,
            nextOccurrenceNumber: 2,
            nextOccurrenceDate: addExpenseRecurrenceDate(
              input.recordDate,
              recurrence.interval,
              1,
            ),
          },
        })
      : baseMetadata;

    const created = await prisma.$transaction(async (tx) => {
      const record = await tx.procedureRecord.create({
        data: {
          procedureTypeId: procedureType.id,
          clubId: ctx.club.id,
          memberId: input.memberId,
          operatorId,
          totalAmount,
          paidAmount: initialPayment,
          balanceAmount,
          recordDate,
          dueDate,
          notes: input.notes ?? null,
          metadata: metadata as Prisma.InputJsonValue,
          status: ProcedureRecordStatus.ACTIVE,
        },
      });

      let paymentId: string | null = null;
      if (initialPayment > 0) {
        if (!operatorId) throw new Error("Operator is required");
        const payment = await tx.procedurePayment.create({
          data: buildPaymentCreateData({
            procedureRecordId: record.id,
            amount: initialPayment,
            balanceAfter: balanceAmount,
            paymentDate,
            operatorId,
            payMode: input.payMode ?? null,
            notes: input.notes ?? null,
          }),
        });
        paymentId = payment.id;
      }

      let receiptId: string | null = null;
      if (receiptAllowed && input.createReceipt && initialPayment > 0) {
        const documentType = input.receiptDocumentType ?? "Invoice";
        const { result: receipt } = await createNumberedReceipt(
          { userId: ctx.userId, clubId: ctx.club.id },
          { documentType, requestedNumber: input.receiptNumber, receiptDate: paymentDate },
          (documentNumber) =>
            tx.procedureReceipt.create({
              data: {
                procedureRecordId: record.id,
                procedurePaymentId: paymentId,
                clubId: ctx.club.id,
                memberId: input.memberId,
                operatorId,
                documentType,
                documentNumber,
                amount: totalAmount,
                paymentAmount: initialPayment,
                annotations: input.receiptAnnotations ?? input.notes ?? null,
                serviceName: input.serviceName ?? null,
                receiptDate: paymentDate,
              },
            }),
        );
        receiptId = receipt.id;
      }

      if (!skipDeadlines) {
        await ensureDefaultInstallment(
          record.id,
          totalAmount,
          initialPayment,
          paymentDate.toISOString().slice(0, 10),
          dueDate?.toISOString().slice(0, 10) ?? null,
          input.notes ?? null,
          tx,
        );
      }

      if (initialPayment > 0 && input.payMode === "card") {
        await applyCardCreditPayment(
          ctx.club.id,
          input.memberId,
          initialPayment,
          operatorId,
        );
      }

      return { recordId: record.id, paymentId, receiptId };
    }, { maxWait: 15000, timeout: 45000 });
    mailReceiptPdfInBackground(created.receiptId);
    return created;
  }

  async addPayment(
    ctx: ClubAuthContext,
    procedureTypeCode: string,
    recordId: string,
    input: AddProcedurePaymentInput,
  ) {
    const procedureType = await this.getProcedureTypeByCode(procedureTypeCode);
    if (!procedureType) throw new Error("Unknown procedure type");
    const receiptAllowed =
      procedureTypeCode !== PROCEDURE_TYPE_CODES.MEMBER_CREDIT &&
      input.payMode !== "credit_voucher";

    const amount = roundMoney(input.amount);
    if (amount <= 0) throw new Error("Payment amount must be greater than 0");

    const record = await prisma.procedureRecord.findFirst({
      where: {
        id: recordId,
        clubId: ctx.club.id,
        procedureTypeId: procedureType.id,
        status: ProcedureRecordStatus.ACTIVE,
      },
    });
    if (!record) throw new Error("Record not found");

    const currentBalance = decimalToNumber(record.balanceAmount);
    // Other to-be-verified payments on this record already reserve part of the balance.
    let reservedPending = 0;
    if (input.deferSettlement) {
      const { ensurePaymentVerificationColumn } = await import(
        "@/lib/procedures/paymentVerification"
      );
      await ensurePaymentVerificationColumn();
      const pending = await prisma.$queryRawUnsafe<
        Array<{ total: bigint | number | null }>
      >(
        `SELECT COALESCE(SUM(amount), 0) AS total FROM procedure_payments
         WHERE procedureRecordId = ? AND toBeVerified = 1`,
        record.id,
      );
      reservedPending = Number(pending[0]?.total ?? 0);
    }
    const available = roundMoney(currentBalance - reservedPending);
    if (amount > available)
      throw new Error("Payment exceeds remaining balance");

    const operatorId = input.operatorId ?? ctx.userId;
    if (!input.skipOperatorPassword) {
      await assertOperatorPassword(
        procedureTypeCode,
        operatorId,
        input.operatorPassword,
        ctx.club.id,
        ctx.userId,
        input.requireOperatorPassword,
      );
    }

    const paymentDate = toDateOnly(input.paymentDate);
    const newPaid = roundMoney(decimalToNumber(record.paidAmount) + amount);
    const newBalance = roundMoney(currentBalance - amount);

    const existingMetadata =
      (record.metadata as Record<string, unknown> | null) ?? null;
    const metadata = mergeMetadata(existingMetadata, {
      ...(input.paymentType ? { paymentType: input.paymentType } : {}),
      ...(receiptAllowed && input.taxDoc != null
        ? { taxDoc: input.taxDoc }
        : {}),
      ...(receiptAllowed && input.taxDocument
        ? { taxDocument: input.taxDocument }
        : {}),
    });

    // Deferred path: store the payment only; balances and receipt wait for confirm.
    if (input.deferSettlement) {
      const payment = await prisma.procedurePayment.create({
        data: buildPaymentCreateData({
          procedureRecordId: record.id,
          amount,
          balanceAfter: newBalance,
          paymentDate,
          operatorId,
          payMode: input.payMode ?? null,
          notes: input.notes ?? null,
        }),
      });
      return {
        paymentId: payment.id,
        receiptId: null,
        balanceAmount: currentBalance,
        deferred: true as const,
      };
    }

    // Commit payment first so a receipt failure cannot roll back the tracked payment.
    const paymentResult = await prisma.$transaction(async (tx) => {
      const requestedVoucher = Math.min(
        amount,
        roundMoney(input.creditVoucherAmount ?? 0),
      );
      if (input.payMode === "credit_voucher" && requestedVoucher > 0) {
        await applyVoucherCreditPayment(
          ctx.club.id,
          record.memberId,
          requestedVoucher,
          operatorId,
          tx,
        );
      }

      const payment = await tx.procedurePayment.create({
        data: buildPaymentCreateData({
          procedureRecordId: record.id,
          amount,
          balanceAfter: newBalance,
          paymentDate,
          operatorId,
          payMode: input.payMode ?? null,
          notes: input.notes ?? null,
        }),
      });

      await tx.procedureRecord.update({
        where: { id: record.id },
        data: {
          paidAmount: newPaid,
          balanceAmount: newBalance,
          operatorId,
          notes: input.notes ?? record.notes,
          dueDate: input.debtExpire
            ? toDateOnly(input.debtExpire)
            : record.dueDate,
          metadata: metadata as Prisma.InputJsonValue,
        },
      });

      // Keep deadline rows in sync with the record (oldest open installment first).
      await applyPaymentToInstallments(
        record.id,
        amount,
        tx,
        input.installmentId,
      );

      if (input.payMode === "card") {
        await applyCardCreditPayment(
          ctx.club.id,
          record.memberId,
          amount,
          operatorId,
        );
      }

      return { paymentId: payment.id, balanceAmount: newBalance };
    });

    let receiptId: string | null = null;
    let receiptCreationFailed = false;
    // Only create receipt when explicitly requested at Confirm (tagged from tax modal).
    if (receiptAllowed && input.createReceipt) {
      try {
        const documentType =
          input.receiptDocumentType ??
          (input.taxDocument && typeof input.taxDocument === "object"
            ? String(
                (input.taxDocument as { documentType?: string }).documentType ??
                  "Invoice",
              )
            : "Invoice");
        const { result: receipt } = await createNumberedReceipt(
          { userId: ctx.userId, clubId: ctx.club.id },
          { documentType, requestedNumber: input.receiptNumber, receiptDate: paymentDate },
          (documentNumber) =>
            prisma.procedureReceipt.create({
              data: {
                procedureRecordId: record.id,
                procedurePaymentId: paymentResult.paymentId,
                clubId: ctx.club.id,
                memberId: record.memberId,
                operatorId,
                documentType,
                documentNumber,
                amount: decimalToNumber(record.totalAmount),
                paymentAmount: amount,
                annotations: input.receiptAnnotations ?? input.notes ?? null,
                serviceName: input.serviceName ?? null,
                receiptDate: paymentDate,
              },
            }),
        );
        receiptId = receipt.id;
      } catch (receiptError) {
        receiptCreationFailed = true;
        console.error(
          "addPayment: receipt create failed (payment was saved):",
          receiptError,
        );
      }
    }
    mailReceiptPdfInBackground(receiptId);

    return {
      paymentId: paymentResult.paymentId,
      receiptId,
      receiptCreationFailed,
      balanceAmount: paymentResult.balanceAmount,
    };
  }

  /**
   * Apply deferred settlement: update balances/installments and create the
   * pending receipt after the operator confirms a to-be-verified payment.
   */
  async applyDeferredPaymentSettlement(paymentId: string) {
    const payment = await prisma.procedurePayment.findUnique({
      where: { id: paymentId },
      include: {
        procedureRecord: {
          select: {
            id: true,
            clubId: true,
            memberId: true,
            paidAmount: true,
            balanceAmount: true,
            totalAmount: true,
            status: true,
          },
        },
      },
    });
    if (!payment?.procedureRecord) throw new Error("Payment not found");
    const record = payment.procedureRecord;
    if (record.status !== ProcedureRecordStatus.ACTIVE) {
      throw new Error("Record not found");
    }

    const {
      ensurePaymentVerificationColumn,
      loadToBeVerifiedPaymentIds,
    } = await import("@/lib/procedures/paymentVerification");
    await ensurePaymentVerificationColumn();
    const pending = await loadToBeVerifiedPaymentIds([payment.id]);
    if (!pending.has(payment.id)) {
      return { paymentId: payment.id, receiptId: null, alreadyApplied: true };
    }

    const {
      loadMoneyTransferEnvelope,
      clearDeferredMoneyTransferFlags,
    } = await import("@/lib/procedures/moneyTransferStorage");
    const envelope = await loadMoneyTransferEnvelope(payment.id);

    // Non-MT "to be verified" rows (e.g. cheque) already settled balances at create time.
    if (!envelope?.deferredSettlement) {
      return { paymentId: payment.id, receiptId: null, alreadyApplied: true };
    }

    const amount = roundMoney(decimalToNumber(payment.amount));
    const currentBalance = decimalToNumber(record.balanceAmount);
    if (amount > currentBalance + 0.001) {
      throw new Error("Payment exceeds remaining balance");
    }
    const newPaid = roundMoney(decimalToNumber(record.paidAmount) + amount);
    const newBalance = roundMoney(currentBalance - amount);
    const operatorId = payment.operatorId;

    const { setPaymentToBeVerified } = await import(
      "@/lib/procedures/paymentVerification"
    );

    await prisma.$transaction(async (tx) => {
      await tx.procedureRecord.update({
        where: { id: record.id },
        data: {
          paidAmount: newPaid,
          balanceAmount: newBalance,
          operatorId: operatorId ?? undefined,
        },
      });
      await tx.procedurePayment.update({
        where: { id: payment.id },
        data: { balanceAfter: newBalance },
      });
      await applyPaymentToInstallments(record.id, amount, tx);
      // Clear grey flag in the same commit so a retry cannot double-apply balances.
      await setPaymentToBeVerified(payment.id, false, tx);
      if (payment.payMode === "card" && operatorId) {
        await applyCardCreditPayment(
          record.clubId,
          record.memberId,
          amount,
          operatorId,
        );
      }
    });

    let receiptId: string | null = null;
    const pendingReceipt = envelope.pendingReceipt;
    if (pendingReceipt) {
      try {
        const paymentDate = payment.paymentDate;
        const documentType = pendingReceipt.documentType || "Invoice";
        const documentNumber =
          pendingReceipt.documentNumber ||
          `${paymentDate.getUTCFullYear()}-${String(payment.id).slice(-6)}`;
        const receipt = await prisma.procedureReceipt.create({
          data: {
            procedureRecordId: record.id,
            procedurePaymentId: payment.id,
            clubId: record.clubId,
            memberId: record.memberId,
            operatorId: operatorId ?? record.memberId,
            documentType,
            documentNumber,
            amount: decimalToNumber(record.totalAmount),
            paymentAmount: amount,
            annotations: pendingReceipt.annotations ?? payment.notes ?? null,
            serviceName: pendingReceipt.serviceName ?? null,
            receiptDate: paymentDate,
          },
        });
        receiptId = receipt.id;
        try {
          await updateTaxDocumentCounter(
            {
              userId: operatorId ?? record.memberId,
              clubId: record.clubId,
            },
            documentType,
            documentNumber,
          );
        } catch (counterError) {
          console.error(
            "applyDeferredPaymentSettlement: tax counter update failed:",
            counterError,
          );
        }
      } catch (receiptError) {
        console.error(
          "applyDeferredPaymentSettlement: receipt create failed:",
          receiptError,
        );
      }
    }
    mailReceiptPdfInBackground(receiptId);
    await clearDeferredMoneyTransferFlags(payment.id);

    return { paymentId: payment.id, receiptId, alreadyApplied: false };
  }

  async softDeleteRecord(
    ctx: ClubAuthContext,
    procedureTypeCode: string,
    recordId: string,
  ) {
    const procedureType = await this.getProcedureTypeByCode(procedureTypeCode);
    if (!procedureType) throw new Error("Unknown procedure type");

    const deleted = await prisma.$transaction(async (tx) => {
      const record = await tx.procedureRecord.findFirst({
        where: {
          id: recordId,
          clubId: ctx.club.id,
          procedureTypeId: procedureType.id,
          status: ProcedureRecordStatus.ACTIVE,
        },
        select: {
          memberId: true,
          metadata: true,
          totalAmount: true,
          paidAmount: true,
          balanceAmount: true,
        },
      });
      if (!record) throw new Error("Record not found");
      if (
        procedureTypeCode === PROCEDURE_TYPE_CODES.EXPENSE &&
        decimalToNumber(record.paidAmount) > 0 &&
        decimalToNumber(record.balanceAmount) > 0
      ) {
        throw new Error("Deletion is not possible, expense in pending");
      }

      const payments = await tx.procedurePayment.findMany({
        where: { procedureRecordId: recordId },
        select: {
          amount: true,
          payMode: true,
          cancelledAt: true,
          reversalOfId: true,
          notes: true,
        },
      });
      const originalPayments = payments.filter(
        (payment) => !payment.cancelledAt && !payment.reversalOfId,
      );
      const activePaidAmount = roundMoney(
        originalPayments.reduce(
          (sum, payment) => sum + decimalToNumber(payment.amount),
          0,
        ),
      );
      const cardPaidAmount = roundMoney(
        originalPayments
          .filter((payment) => payment.payMode === "card")
          .reduce((sum, payment) => sum + decimalToNumber(payment.amount), 0),
      );
      const voucherPaidAmount = roundMoney(
        originalPayments
          .filter((payment) => payment.payMode === "credit_voucher")
          .reduce((sum, payment) => sum + decimalToNumber(payment.amount), 0),
      );

      const updated = await tx.procedureRecord.updateMany({
        where: {
          id: recordId,
          clubId: ctx.club.id,
          procedureTypeId: procedureType.id,
          status: ProcedureRecordStatus.ACTIVE,
        },
        data: {
          status: ProcedureRecordStatus.DELETED,
          paidAmount: 0,
          balanceAmount: record.totalAmount,
        },
      });
      if (updated.count !== 1) throw new Error("Record not found");

      if (activePaidAmount > 0) {
        await reversePaymentOnInstallments(recordId, activePaidAmount, tx);
      }
      if (cardPaidAmount > 0) {
        await restoreCardCreditPayment(
          ctx.club.id,
          record.memberId,
          cardPaidAmount,
          ctx.userId,
          tx,
        );
      }
      if (voucherPaidAmount > 0) {
        await restoreCardCreditPayment(
          ctx.club.id,
          record.memberId,
          voucherPaidAmount,
          ctx.userId,
          tx,
        );
      }
      await tx.procedurePayment.deleteMany({
        where: { procedureRecordId: recordId },
      });
      return { ...record, payments };
    });

    const source = (deleted.metadata as Record<string, unknown> | null)?.source;
    if (source === MEMBER_SETTINGS_RECORD_SOURCE) {
      try {
        await forgetMemberSettingsDeadlines({
          clubId: ctx.club.id,
          memberUserId: deleted.memberId,
          recordId,
        });
      } catch (error) {
        console.error(
          "softDeleteRecord: Member Settings link not reset",
          error,
        );
      }
      const paidKeysToClear = new Set(
        deleted.payments
          .filter(
            (payment) =>
              !payment.cancelledAt &&
              !payment.reversalOfId &&
              memberSettingsKeyForLabel(payment.notes),
          )
          .map((payment) => memberSettingsKeyForLabel(payment.notes)!),
      );
      for (const key of paidKeysToClear) {
        try {
          await forgetMemberSettingsFirstPaid({
            clubId: ctx.club.id,
            memberUserId: deleted.memberId,
            recordId,
            key,
          });
        } catch (error) {
          console.error(
            "softDeleteRecord: Member Settings Paid tick not reset",
            error,
          );
        }
      }
    }
  }

  async updateRecord(
    ctx: ClubAuthContext,
    procedureTypeCode: string,
    recordId: string,
    input: {
      recordDate?: string;
      dueDate?: string | null;
      expenseExpirationDate?: string | null;
      notes?: string;
      operatorId?: string;
      totalAmount?: number;
      adjustInstallments?: boolean;
      activateRecurrent?: boolean;
    },
  ) {
    const procedureType = await this.getProcedureTypeByCode(procedureTypeCode);
    if (!procedureType) throw new Error("Unknown procedure type");

    const record = await prisma.procedureRecord.findFirst({
      where: {
        id: recordId,
        clubId: ctx.club.id,
        procedureTypeId: procedureType.id,
        status: ProcedureRecordStatus.ACTIVE,
      },
    });
    if (!record) throw new Error("Record not found");
    if (
      procedureTypeCode === PROCEDURE_TYPE_CODES.EXPENSE &&
      decimalToNumber(record.balanceAmount) <= 0
    ) {
      throw new Error("A fully paid expense cannot be edited.");
    }

    const data: Record<string, unknown> = {};
    let totalAmountDifference = 0;
    if (input.recordDate) data.recordDate = toDateOnly(input.recordDate);
    if (input.dueDate !== undefined)
      data.dueDate = input.dueDate ? toDateOnly(input.dueDate) : null;
    if (
      procedureTypeCode === PROCEDURE_TYPE_CODES.EXPENSE &&
      (input.expenseExpirationDate !== undefined || input.activateRecurrent)
    ) {
      const metadata =
        record.metadata &&
        typeof record.metadata === "object" &&
        !Array.isArray(record.metadata)
          ? (record.metadata as Record<string, Prisma.JsonValue>)
          : {};
      const nextMetadata = { ...metadata };
      if (input.expenseExpirationDate !== undefined) {
        const expirationDate = input.expenseExpirationDate || null;
        nextMetadata.expenseExpirationDate = expirationDate;
        data.dueDate = expirationDate ? toDateOnly(expirationDate) : null;
      }
      if (input.activateRecurrent) {
        if (nextMetadata.expenseRecurrence !== undefined) {
          nextMetadata.recurrentActivated = true;
        }
        delete nextMetadata.isRecurringOccurrence;
      }
      data.metadata = {
        ...nextMetadata,
      } as Prisma.InputJsonValue;
    }
    if (input.notes !== undefined) data.notes = input.notes;
    if (input.operatorId) data.operatorId = input.operatorId;
    if (input.totalAmount !== undefined) {
      if (
        procedureTypeCode === PROCEDURE_TYPE_CODES.EXPENSE &&
        (!Number.isFinite(input.totalAmount) ||
          input.totalAmount < 0 ||
          input.totalAmount < decimalToNumber(record.paidAmount))
      ) {
        throw new Error(
          "Payment to do cannot be less than the amount already paid.",
        );
      }
      const diff = input.totalAmount - decimalToNumber(record.totalAmount);
      totalAmountDifference = diff;
      data.totalAmount = input.totalAmount;
      data.balanceAmount =
        procedureTypeCode === PROCEDURE_TYPE_CODES.EXPENSE
          ? Math.max(0, decimalToNumber(record.balanceAmount) + diff)
          : decimalToNumber(record.balanceAmount) + diff;
    }

    await prisma.$transaction(async (tx) => {
      await tx.procedureRecord.update({
        where: { id: recordId },
        data: data as Prisma.ProcedureRecordUpdateInput,
      });
      if (
        procedureTypeCode === PROCEDURE_TYPE_CODES.EXPENSE &&
        input.adjustInstallments !== false
      ) {
        await adjustInstallmentsForRecordTotalChange(
          recordId,
          totalAmountDifference,
          tx,
        );
      }
    });

    return { success: true };
  }

  async updatePayment(
    ctx: ClubAuthContext,
    procedureTypeCode: string,
    paymentId: string,
    input: { paymentDate?: string; notes?: string; operatorId?: string },
  ) {
    const procedureType = await this.getProcedureTypeByCode(procedureTypeCode);
    if (!procedureType) throw new Error("Unknown procedure type");

    const payment = await prisma.procedurePayment.findFirst({
      where: { id: paymentId },
      include: {
        procedureRecord: { select: { procedureTypeId: true, clubId: true } },
      },
    });
    if (
      !payment ||
      payment.procedureRecord.clubId !== ctx.club.id ||
      payment.procedureRecord.procedureTypeId !== procedureType.id
    ) {
      throw new Error("Payment not found");
    }
    if (payment.cancelledAt || payment.reversalOfId) {
      throw new Error("Cancelled payments and reversals cannot be edited");
    }

    const data: Record<string, unknown> = {};
    if (input.paymentDate) data.paymentDate = toDateOnly(input.paymentDate);
    if (input.notes !== undefined) data.notes = input.notes;
    if (input.operatorId) data.operatorId = input.operatorId;

    const updated = await prisma.procedurePayment.updateMany({
      where: { id: paymentId, cancelledAt: null, reversalOfId: null },
      data: data as Prisma.ProcedurePaymentUpdateInput,
    });
    if (updated.count !== 1) {
      throw new Error("Cancelled payments and reversals cannot be edited");
    }

    return { success: true };
  }

  async cancelPayment(
    ctx: ClubAuthContext,
    procedureTypeCode: string,
    paymentId: string,
  ) {
    const procedureType = await this.getProcedureTypeByCode(procedureTypeCode);
    if (!procedureType) throw new Error("Unknown procedure type");

    const payment = await prisma.procedurePayment.findFirst({
      where: { id: paymentId },
      include: {
        procedureRecord: {
          select: {
            procedureTypeId: true,
            clubId: true,
            memberId: true,
            totalAmount: true,
            paidAmount: true,
            balanceAmount: true,
          },
        },
      },
    });
    if (
      !payment ||
      payment.procedureRecord.clubId !== ctx.club.id ||
      payment.procedureRecord.procedureTypeId !== procedureType.id
    ) {
      throw new Error("Payment not found");
    }
    if (payment.cancelledAt)
      throw new Error("Payment has already been cancelled");
    if (payment.reversalOfId)
      throw new Error("A reversal transaction cannot be cancelled");

    const amount = roundMoney(decimalToNumber(payment.amount));
    if (amount <= 0) throw new Error("Only original payments can be cancelled");
    const record = payment.procedureRecord;
    const total = decimalToNumber(record.totalAmount);
    const newPaid = roundMoney(
      Math.max(0, decimalToNumber(record.paidAmount) - amount),
    );
    const newBalance = roundMoney(
      Math.min(total, decimalToNumber(record.balanceAmount) + amount),
    );
    const cancellationDate = new Date();

    await prisma.$transaction(async (tx) => {
      const marked = await tx.procedurePayment.updateMany({
        where: { id: paymentId, cancelledAt: null, reversalOfId: null },
        data: { cancelledAt: cancellationDate },
      });
      if (marked.count !== 1)
        throw new Error("Payment has already been cancelled");

      const updatedRecord = await tx.procedureRecord.updateMany({
        where: {
          id: payment.procedureRecordId,
          paidAmount: record.paidAmount,
          balanceAmount: record.balanceAmount,
        },
        data: { paidAmount: newPaid, balanceAmount: newBalance },
      });
      if (updatedRecord.count !== 1) {
        throw new Error(
          "Payment state changed. Refresh the archive and try again.",
        );
      }

      await reversePaymentOnInstallments(payment.procedureRecordId, amount, tx);
      await tx.procedurePayment.create({
        data: {
          procedureRecordId: payment.procedureRecordId,
          amount: -amount,
          balanceAfter: newBalance,
          paymentDate: toDateOnly(cancellationDate.toISOString()),
          operatorId: ctx.userId,
          payMode: payment.payMode,
          notes: "Cancellation reversal",
          reversalOfId: payment.id,
        },
      });
      if (payment.payMode === "card") {
        await restoreCardCreditPayment(
          ctx.club.id,
          payment.procedureRecord.memberId,
          amount,
          ctx.userId,
          tx,
        );
      }
      if (payment.payMode === "credit_voucher") {
        await restoreCardCreditPayment(
          ctx.club.id,
          payment.procedureRecord.memberId,
          amount,
          ctx.userId,
          tx,
        );
      }
    });

    return { success: true };
  }

  async deletePayment(
    ctx: ClubAuthContext,
    procedureTypeCode: string,
    paymentId: string,
  ) {
    const procedureType = await this.getProcedureTypeByCode(procedureTypeCode);
    if (!procedureType) throw new Error("Unknown procedure type");

    const payment = await prisma.procedurePayment.findFirst({
      where: { id: paymentId },
      include: {
        procedureRecord: {
          select: {
            procedureTypeId: true,
            clubId: true,
            memberId: true,
            totalAmount: true,
            paidAmount: true,
            balanceAmount: true,
            metadata: true,
          },
        },
      },
    });
    if (
      !payment ||
      payment.procedureRecord.clubId !== ctx.club.id ||
      payment.procedureRecord.procedureTypeId !== procedureType.id
    ) {
      throw new Error("Payment not found");
    }

    if (payment.reversalOfId) {
      throw new Error(
        "A reversal transaction can only be deleted with its cancelled payment",
      );
    }

    if (payment.cancelledAt) {
      await prisma.$transaction(async (tx) => {
        const reversal = await tx.procedurePayment.findFirst({
          where: { reversalOfId: paymentId },
        });
        if (!reversal) throw new Error("Cancellation reversal not found");
        const originalAmount = roundMoney(decimalToNumber(payment.amount));
        if (roundMoney(decimalToNumber(reversal.amount)) !== -originalAmount) {
          throw new Error(
            "Cancellation reversal does not match the original payment",
          );
        }
        await tx.procedurePayment.delete({ where: { id: reversal.id } });
        await tx.procedurePayment.delete({ where: { id: paymentId } });
      });
      return { success: true };
    }

    // Removing an uncancelled payment restores its amount to the record and deadlines.
    const record = payment.procedureRecord;
    const amount = roundMoney(decimalToNumber(payment.amount));
    if (amount <= 0) throw new Error("Only original payments can be deleted");
    const total = decimalToNumber(record.totalAmount);
    await prisma.$transaction(async (tx) => {
      const deleted = await tx.procedurePayment.deleteMany({
        where: { id: paymentId, cancelledAt: null, reversalOfId: null },
      });
      if (deleted.count !== 1) {
        throw new Error(
          "Payment state changed. Refresh the archive and try again.",
        );
      }
      const updatedRecord = await tx.procedureRecord.updateMany({
        where: {
          id: payment.procedureRecordId,
          paidAmount: record.paidAmount,
          balanceAmount: record.balanceAmount,
        },
        data: {
          paidAmount: roundMoney(
            Math.max(0, decimalToNumber(record.paidAmount) - amount),
          ),
          balanceAmount: roundMoney(
            Math.min(total, decimalToNumber(record.balanceAmount) + amount),
          ),
        },
      });
      if (updatedRecord.count !== 1) {
        throw new Error(
          "Payment state changed. Refresh the archive and try again.",
        );
      }
      await reversePaymentOnInstallments(payment.procedureRecordId, amount, tx);
      if (payment.payMode === "card") {
        await restoreCardCreditPayment(
          ctx.club.id,
          record.memberId,
          amount,
          ctx.userId,
          tx,
        );
      }
      if (payment.payMode === "credit_voucher") {
        await restoreCardCreditPayment(
          ctx.club.id,
          record.memberId,
          amount,
          ctx.userId,
          tx,
        );
      }
    });

    const source = (record.metadata as Record<string, unknown> | null)?.source;
    const installmentKey = memberSettingsKeyForLabel(payment.notes);
    if (source === MEMBER_SETTINGS_RECORD_SOURCE && installmentKey) {
      try {
        await forgetMemberSettingsFirstPaid({
          clubId: ctx.club.id,
          memberUserId: record.memberId,
          recordId: payment.procedureRecordId,
          key: installmentKey,
        });
      } catch (error) {
        console.error(
          "deletePayment: member Settings Paid tick not reset",
          error,
        );
      }
    }

    return { success: true };
  }

  /** Duplicate document numbers are allowed (legacy data already has them) but must be flagged. */
  async checkDuplicateDocument(
    ctx: ClubAuthContext,
    documentType: string,
    documentNumber: string,
    excludeReceiptId?: string,
  ): Promise<boolean> {
    const trimmedNumber = documentNumber.trim();
    if (!trimmedNumber) return false;

    const count = await prisma.procedureReceipt.count({
      where: {
        clubId: ctx.club.id,
        documentType,
        documentNumber: trimmedNumber,
        ...(excludeReceiptId ? { id: { not: excludeReceiptId } } : {}),
      },
    });

    return count > 0;
  }

  /** Keys of `documentType::documentNumber` pairs that appear on more than one receipt for the club. */
  async getDuplicateDocumentKeys(clubId: string): Promise<Set<string>> {
    const groups = await prisma.procedureReceipt.groupBy({
      by: ["documentType", "documentNumber"],
      where: { clubId, documentNumber: { not: null } },
      _count: { id: true },
    });

    const keys = new Set<string>();
    for (const g of groups) {
      const number = (g.documentNumber ?? "").trim();
      if (!number) continue;
      if (g._count.id > 1) keys.add(`${g.documentType ?? ""}::${number}`);
    }
    return keys;
  }

  async updateReceipt(
    ctx: ClubAuthContext,
    procedureTypeCode: string,
    receiptId: string,
    input: {
      documentType?: string;
      documentNumber?: string;
      annotations?: string;
      confirmDuplicate?: boolean;
    },
  ) {
    const procedureType = await this.getProcedureTypeByCode(procedureTypeCode);
    if (!procedureType) throw new Error("Unknown procedure type");

    const receipt = await prisma.procedureReceipt.findFirst({
      where: { id: receiptId },
      include: {
        procedureRecord: { select: { procedureTypeId: true, clubId: true } },
      },
    });
    if (
      !receipt ||
      receipt.procedureRecord.clubId !== ctx.club.id ||
      receipt.procedureRecord.procedureTypeId !== procedureType.id
    ) {
      throw new Error("Receipt not found");
    }

    const nextDocumentType =
      input.documentType !== undefined
        ? input.documentType
        : (receipt.documentType ?? "");
    const nextDocumentNumber =
      input.documentNumber !== undefined
        ? input.documentNumber
        : (receipt.documentNumber ?? "");

    if (!input.confirmDuplicate) {
      const isDuplicate = await this.checkDuplicateDocument(
        ctx,
        nextDocumentType,
        nextDocumentNumber,
        receiptId,
      );
      if (isDuplicate) {
        const error = new Error("Duplicate document number") as Error & {
          duplicate?: boolean;
        };
        error.duplicate = true;
        throw error;
      }
    }

    const data: Record<string, unknown> = {};
    if (input.documentType !== undefined)
      data.documentType = input.documentType;
    if (input.documentNumber !== undefined)
      data.documentNumber = input.documentNumber;
    if (input.annotations !== undefined) data.annotations = input.annotations;

    await prisma.procedureReceipt.update({
      where: { id: receiptId },
      data: data as Prisma.ProcedureReceiptUpdateInput,
    });

    return { success: true };
  }

  async deleteReceipt(
    ctx: ClubAuthContext,
    procedureTypeCode: string,
    receiptId: string,
  ) {
    const procedureType = await this.getProcedureTypeByCode(procedureTypeCode);
    if (!procedureType) throw new Error("Unknown procedure type");

    const receipt = await prisma.procedureReceipt.findFirst({
      where: { id: receiptId },
      include: {
        procedureRecord: { select: { procedureTypeId: true, clubId: true } },
      },
    });
    if (
      !receipt ||
      receipt.procedureRecord.clubId !== ctx.club.id ||
      receipt.procedureRecord.procedureTypeId !== procedureType.id
    ) {
      throw new Error("Receipt not found");
    }

    await prisma.procedureReceipt.delete({ where: { id: receiptId } });

    return { success: true };
  }

  async getExpenseCategoryAverage(
    ctx: ClubAuthContext,
    expenseId: string,
    beforeDate: string,
  ) {
    const procedureType = await this.getProcedureTypeByCode(
      PROCEDURE_TYPE_CODES.EXPENSE,
    );
    if (!procedureType) throw new Error("Unknown procedure type");

    const records = await prisma.procedureRecord.findMany({
      where: {
        clubId: ctx.club.id,
        procedureTypeId: procedureType.id,
        status: ProcedureRecordStatus.ACTIVE,
        recordDate: { lte: toDateOnly(beforeDate) },
        metadata: { path: "$.expenseId", equals: expenseId },
      },
      orderBy: [{ recordDate: "desc" }, { createdAt: "desc" }],
      take: 12,
      select: { totalAmount: true },
    });
    const average =
      records.length > 0
        ? roundMoney(
            records.reduce(
              (sum, record) => sum + decimalToNumber(record.totalAmount),
              0,
            ) / records.length,
          )
        : null;

    return { average, count: records.length };
  }

  async processDueExpenseRecurrences(now = new Date()) {
    const procedureType = await this.getProcedureTypeByCode(
      PROCEDURE_TYPE_CODES.EXPENSE,
    );
    if (!procedureType) throw new Error("Unknown procedure type");

    const candidates = await prisma.procedureRecord.findMany({
      where: {
        procedureTypeId: procedureType.id,
        status: ProcedureRecordStatus.ACTIVE,
        metadata: {
          path: "$.expenseRecurrence.enabled",
          equals: true,
        },
      },
      select: { id: true, clubId: true, memberId: true },
      orderBy: { recordDate: "asc" },
    });
    const today = now.toISOString().slice(0, 10);
    let created = 0;

    for (const candidate of candidates) {
      const deadlineStatus = await getOtherSetting(
        candidate.clubId,
        "form_pay_deadline_status",
        candidate.memberId,
      );
      const skipDeadlines = deadlineStatus === "No";
      const createdForRoot = await prisma.$transaction(async (tx) => {
        await tx.$queryRaw<Array<{ id: string }>>`
          SELECT id
          FROM procedure_records
          WHERE id = ${candidate.id}
          FOR UPDATE
        `;

        const root = await tx.procedureRecord.findUnique({
          where: { id: candidate.id },
        });
        if (
          !root ||
          root.status !== ProcedureRecordStatus.ACTIVE ||
          root.procedureTypeId !== procedureType.id
        ) {
          return 0;
        }

        const recurrence = readExpenseRecurrence(root.metadata);
        if (!recurrence || recurrence.nextOccurrenceDate > today) {
          return 0;
        }

        const totalAmount = skipDeadlines
          ? 0
          : roundMoney(decimalToNumber(root.totalAmount));
        const rootMetadata = isJsonObject(root.metadata) ? root.metadata : {};
        let remaining = recurrence.remaining;
        let nextOccurrenceDate = recurrence.nextOccurrenceDate;
        let nextOccurrenceNumber = recurrence.nextOccurrenceNumber;
        let rootCreated = 0;

        while (remaining > 0 && nextOccurrenceDate <= today) {
          const occurrenceDate = toDateOnly(nextOccurrenceDate);
          const occurrenceMetadata: Record<string, unknown> = {
            ...rootMetadata,
            isRecurringOccurrence: true,
            recurrenceRootId: root.id,
            recurrenceNumber: nextOccurrenceNumber,
          };
          delete occurrenceMetadata.expenseRecurrence;
          delete occurrenceMetadata.expenseInvoice;
          delete occurrenceMetadata.taxDocument;
          occurrenceMetadata.taxDoc = false;

          const record = await tx.procedureRecord.create({
            data: {
              procedureTypeId: root.procedureTypeId,
              clubId: root.clubId,
              memberId: root.memberId,
              operatorId: root.operatorId,
              totalAmount,
              paidAmount: 0,
              balanceAmount: totalAmount,
              recordDate: occurrenceDate,
              dueDate: occurrenceDate,
              notes: root.notes,
              metadata: occurrenceMetadata as Prisma.InputJsonValue,
              status: ProcedureRecordStatus.ACTIVE,
            },
          });

          if (!skipDeadlines) {
            await ensureDefaultInstallment(
              record.id,
              totalAmount,
              0,
              nextOccurrenceDate,
              nextOccurrenceDate,
              root.notes,
              tx,
            );
          }

          remaining -= 1;
          rootCreated += 1;
          nextOccurrenceNumber += 1;
          nextOccurrenceDate =
            remaining > 0
              ? addExpenseRecurrenceDate(
                  recurrence.anchorDate,
                  recurrence.interval,
                  nextOccurrenceNumber - 1,
                )
              : nextOccurrenceDate;
        }

        const nextMetadata: Record<string, unknown> = {
          ...rootMetadata,
          expenseRecurrence: {
            ...recurrence,
            enabled: remaining > 0,
            remaining,
            nextOccurrenceNumber,
            nextOccurrenceDate,
          },
        };
        await tx.procedureRecord.update({
          where: { id: root.id },
          data: { metadata: nextMetadata as Prisma.InputJsonValue },
        });
        return rootCreated;
      });
      created += createdForRoot;
    }

    return { checked: candidates.length, created };
  }

  async listRecords(
    ctx: ClubAuthContext,
    procedureTypeCode: string,
    query: ListQuery,
    options: { onlyWithBalance?: boolean } = {},
  ) {
    const procedureType = await this.getProcedureTypeByCode(procedureTypeCode);
    if (!procedureType) throw new Error("Unknown procedure type");

    const { page, pageSize, skip } = parsePagination(query);
    const { whereExtras, orderBy } = await recordListFilterExtras(query);
    const where: Prisma.ProcedureRecordWhereInput = {
      clubId: ctx.club.id,
      procedureTypeId: procedureType.id,
      procedureType: { code: procedureTypeCode },
      status: query.includeDeleted
        ? { in: [ProcedureRecordStatus.ACTIVE, ProcedureRecordStatus.DELETED] }
        : ProcedureRecordStatus.ACTIVE,
      ...(query.memberId ? { memberId: query.memberId } : {}),
      ...(query.recordIds && query.recordIds.length > 0
        ? { id: { in: query.recordIds } }
        : query.recordId
          ? { id: query.recordId }
          : {}),
      ...(options.onlyWithBalance ? { balanceAmount: { gt: 0 } } : {}),
      ...whereExtras,
    };

    const [total, rows] = await Promise.all([
      prisma.procedureRecord.count({ where }),
      prisma.procedureRecord.findMany({
        where,
        orderBy,
        skip,
        take: pageSize,
        include: {
          payments: {
            select: { paymentDate: true },
            orderBy: { paymentDate: "desc" },
            take: 1,
          },
        },
      }),
    ]);

    const profileById = await loadUserProfiles(
      rows.flatMap(
        (r) => [r.memberId, r.operatorId].filter(Boolean) as string[],
      ),
    );

    const items: ProcedureRecordDto[] = rows.map((row) => ({
      id: row.id,
      procedureTypeCode,
      clubId: row.clubId,
      memberId: row.memberId,
      memberName:
        procedureTypeCode === PROCEDURE_TYPE_CODES.EXPENSE
          ? ctx.club.name
          : procedureSubscriber(row.metadata)?.name ||
            metaString(row.metadata as Record<string, unknown> | null, "shopCustomerName") ||
            (profileById.get(row.memberId)?.name ?? row.memberId),
      memberImage: profileById.get(row.memberId)?.image ?? null,
      operatorId: row.operatorId,
      operatorName: row.operatorId
        ? (profileById.get(row.operatorId)?.name ?? "-")
        : "-",
      totalAmount: decimalToNumber(row.totalAmount),
      paidAmount: decimalToNumber(row.paidAmount),
      balanceAmount: decimalToNumber(row.balanceAmount),
      recordDate: row.recordDate.toISOString().slice(0, 10),
      dueDate: row.dueDate ? row.dueDate.toISOString().slice(0, 10) : null,
      createdAt: row.createdAt.toISOString(),
      notes: row.notes,
      metadata: (row.metadata as Record<string, unknown> | null) ?? null,
      recordStatus: row.status,
      lastPaymentDate:
        row.payments[0]?.paymentDate.toISOString().slice(0, 10) ?? null,
    }));

    // Unpaid pay links overlay "Pending by …" on Last payment.
    try {
      const { pendingOnlineLabelsForRecords } = await import(
        "@/lib/club/memberOnlinePayments"
      );
      const pending = await pendingOnlineLabelsForRecords(
        ctx.club.id,
        items.map((item) => item.id),
      );
      for (const item of items) {
        const label = pending.get(item.id);
        if (label) item.lastPaymentDate = label;
      }
    } catch {
      /* Online-payment table may be missing. */
    }

    return paginated(items, total, page, pageSize);
  }

  async listPayments(
    ctx: ClubAuthContext,
    procedureTypeCode: string,
    query: ListQuery,
  ) {
    const procedureType = await this.getProcedureTypeByCode(procedureTypeCode);
    if (!procedureType) throw new Error("Unknown procedure type");

    const { page, pageSize, skip } = parsePagination(query);
    const search = query.search?.trim();
    const memberIds = search ? await memberIdsMatchingSearch(search) : [];
    const where: Prisma.ProcedurePaymentWhereInput = {
      procedureRecord: {
        clubId: ctx.club.id,
        procedureTypeId: procedureType.id,
        procedureType: { code: procedureTypeCode },
        status: ProcedureRecordStatus.ACTIVE,
        ...(query.memberId ? { memberId: query.memberId } : {}),
        ...(query.recordIds && query.recordIds.length > 0
          ? { id: { in: query.recordIds } }
          : query.recordId
            ? { id: query.recordId }
            : {}),
        ...(procedureTypeCode === PROCEDURE_TYPE_CODES.EXPENSE &&
        query.expenseName?.trim()
          ? {
              metadata: {
                path: "$.expenseName",
                equals: query.expenseName.trim(),
              },
            }
          : {}),
      },
      ...(query.fromDate || query.toDate
        ? {
            paymentDate: {
              ...(query.fromDate ? { gte: toDateOnly(query.fromDate) } : {}),
              ...(query.toDate ? { lte: toDateOnly(query.toDate) } : {}),
            },
          }
        : {}),
      ...(search
        ? {
            OR: [
              { notes: { contains: search } },
              ...(memberIds.length > 0
                ? [{ procedureRecord: { memberId: { in: memberIds } } }]
                : []),
            ],
          }
        : {}),
    };

    const [total, rows] = await Promise.all([
      prisma.procedurePayment.count({ where }),
      prisma.procedurePayment.findMany({
        where,
        orderBy:
          query.orderBy === "old"
            ? [{ paymentDate: "asc" }, { createdAt: "asc" }]
            : [{ paymentDate: "desc" }, { createdAt: "desc" }],
        skip,
        take: pageSize,
        include: {
          procedureRecord: {
            select: {
              memberId: true,
              metadata: true,
              totalAmount: true,
              balanceAmount: true,
            },
          },
        },
      }),
    ]);

    const nameById = await loadUserNames(
      rows.flatMap(
        (r) =>
          [r.procedureRecord.memberId, r.operatorId].filter(
            Boolean,
          ) as string[],
      ),
    );

    const items: ProcedurePaymentDto[] = rows.map((row) => {
      const metadata =
        (row.procedureRecord.metadata as Record<string, unknown> | null) ??
        null;
      const def = getProcedureDefinition(procedureTypeCode);
      const primaryKey = def?.metadataKeys.primary ?? "serviceName";
      return {
        id: row.id,
        procedureRecordId: row.procedureRecordId,
        cancelledAt: row.cancelledAt?.toISOString() ?? null,
        reversalOfId: row.reversalOfId,
        memberId: row.procedureRecord.memberId,
        memberName:
          procedureSubscriber(metadata)?.name ||
          metaString(metadata, "shopCustomerName") ||
          (nameById.get(row.procedureRecord.memberId) ??
            row.procedureRecord.memberId),
        amount: decimalToNumber(row.amount),
        paymentDate: row.paymentDate.toISOString().slice(0, 10),
        operatorId: row.operatorId,
        operatorName: row.operatorId
          ? (nameById.get(row.operatorId) ?? "-")
          : "-",
        payMode: row.payMode,
        notes: row.notes,
        serviceName: metaString(metadata, primaryKey) || null,
        typology: procedureTypologyFor(procedureTypeCode, metadata),
        direction:
          procedureTypeCode === PROCEDURE_TYPE_CODES.EXPENSE &&
          metaString(metadata, "expenseDirection") === "IN"
            ? "IN"
            : getProcedureDirection(procedureTypeCode),
        balanceAfter: readBalanceAfter(row),
        originalDebt: decimalToNumber(row.procedureRecord.totalAmount),
        residualDebt: decimalToNumber(row.procedureRecord.balanceAmount),
      };
    });

    return paginated(items, total, page, pageSize);
  }

  async listReceipts(
    ctx: ClubAuthContext,
    procedureTypeCode: string,
    query: ListQuery,
  ) {
    const procedureType = await this.getProcedureTypeByCode(procedureTypeCode);
    if (!procedureType) throw new Error("Unknown procedure type");

    const { page, pageSize, skip } = parsePagination(query);
    const search = query.search?.trim();
    const memberIds = search ? await memberIdsMatchingSearch(search) : [];
    const where: Prisma.ProcedureReceiptWhereInput = {
      clubId: ctx.club.id,
      ...(query.memberId ? { memberId: query.memberId } : {}),
      procedureRecord: {
        procedureTypeId: procedureType.id,
        procedureType: { code: procedureTypeCode },
        status: ProcedureRecordStatus.ACTIVE,
        ...(query.recordIds && query.recordIds.length > 0
          ? { id: { in: query.recordIds } }
          : query.recordId
            ? { id: query.recordId }
            : {}),
      },
      ...(query.fromDate || query.toDate
        ? {
            receiptDate: {
              ...(query.fromDate ? { gte: toDateOnly(query.fromDate) } : {}),
              ...(query.toDate ? { lte: toDateOnly(query.toDate) } : {}),
            },
          }
        : {}),
      ...(search
        ? {
            OR: [
              { annotations: { contains: search } },
              { documentNumber: { contains: search } },
              { serviceName: { contains: search } },
              ...(memberIds.length > 0
                ? [{ memberId: { in: memberIds } }]
                : []),
            ],
          }
        : {}),
    };

    const [total, rows] = await Promise.all([
      prisma.procedureReceipt.count({ where }),
      prisma.procedureReceipt.findMany({
        where,
        orderBy:
          query.orderBy === "old"
            ? { receiptDate: "asc" }
            : { receiptDate: "desc" },
        skip,
        take: pageSize,
        include: {
          procedureRecord: { select: { metadata: true, balanceAmount: true } },
          procedurePayment: { select: { payMode: true } },
        },
      }),
    ]);

    const nameById = await loadUserNames(
      rows.flatMap(
        (r) => [r.memberId, r.operatorId].filter(Boolean) as string[],
      ),
    );
    const receiptMemberIds = Array.from(
      new Set(rows.map((r) => r.memberId).filter(Boolean)),
    );
    const emailById = new Map<string, string>();
    if (receiptMemberIds.length > 0) {
      const users = await prisma.user.findMany({
        where: { id: { in: receiptMemberIds } },
        select: { id: true, email: true },
      });
      for (const u of users) {
        const email = u.email?.trim();
        if (email) emailById.set(u.id, email);
      }
    }

    const def = getProcedureDefinition(procedureTypeCode);
    const primaryKey = def?.metadataKeys.primary ?? "serviceName";
    const duplicateKeys = await this.getDuplicateDocumentKeys(ctx.club.id);

    const items: ProcedureReceiptDto[] = rows.map((row) => {
      const metadata =
        (row.procedureRecord.metadata as Record<string, unknown> | null) ??
        null;
      const documentNumber = (row.documentNumber ?? "").trim();
      const subscriber = procedureSubscriber(metadata);
      return {
        id: row.id,
        procedureRecordId: row.procedureRecordId,
        procedurePaymentId: row.procedurePaymentId,
        memberId: row.memberId,
        memberName: receiptMemberName(row.memberId, metadata, nameById),
        memberEmail: subscriber?.email?.trim() || emailById.get(row.memberId) || null,
        documentType: row.documentType,
        documentNumber: row.documentNumber,
        amount: decimalToNumber(row.amount),
        paymentAmount: decimalToNumber(row.paymentAmount),
        residualDebt: decimalToNumber(row.procedureRecord.balanceAmount),
        serviceName:
          row.serviceName || metaString(metadata, primaryKey) || null,
        receiptDate: row.receiptDate.toISOString().slice(0, 10),
        annotations: row.annotations,
        typology: procedureTypologyFor(procedureTypeCode, metadata),
        operatorName: row.operatorId
          ? (nameById.get(row.operatorId) ?? "-")
          : "-",
        payMode: row.procedurePayment?.payMode ?? null,
        isDuplicate: documentNumber
          ? duplicateKeys.has(`${row.documentType ?? ""}::${documentNumber}`)
          : false,
      };
    });

    return paginated(items, total, page, pageSize);
  }
}

export const procedureService = new ProcedureService();
