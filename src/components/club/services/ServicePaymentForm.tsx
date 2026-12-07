"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import { Eye, EyeOff, Printer, ScanLine, X } from "lucide-react";
import ProcedureFormSection, {
  procedureHighlightInputClass,
  procedureInputClass,
  procedureReadonlyInputClass,
} from "@/components/procedures/ProcedureFormLayout";
import TaxDocumentModal, {
  type TaxDocumentFormValues,
} from "@/components/procedures/TaxDocumentModal";
import {
  createInstallment,
  deleteInstallment,
  fetchInstallments,
  updateInstallment,
  type InstallmentRow,
} from "@/lib/club/archives/clubArchiveClient";
import { PROCEDURE_TYPE_CODES } from "@/lib/procedures/types";
import { clubApiFetch, formatEuro } from "@/lib/club/servicePurchasesClient";
import type {
  ServiceSaleFormOptions,
  ServiceSalePayment,
  ServiceSalePurchase,
} from "@/lib/club/serviceSaleClient";
import AdminPasswordConfirmModal from "@/components/club/AdminPasswordConfirmModal";
import PaymentModeSelect from "@/components/club/PaymentModeSelect";
import PayModeAlert from "@/components/club/PayModeAlert";
import PaymentLinkChannelModal, {
  type PaymentLinkChannel,
  type PaymentLinkResult,
} from "@/components/club/PaymentLinkChannelModal";
import {
  blockedPayModesFor,
  deskPaymentFormOptions,
  EXTERNAL_VERIFY_METHODS,
  PAY_BY_LINK_METHOD,
  PAY_LINK_METHODS,
  PAYMENT_TYPE_OPTIONS,
  SHARE_ONLINE_PAY_MODES,
} from "@/lib/procedures/payModes";
import { useClubDefaultPaymentMethods } from "@/hooks/useClubDefaultPaymentMethods";
import { useClubEnabledPaymentMethods } from "@/lib/club/useClubEnabledPaymentMethods";
import { resolvePublicImageUrl } from "@/lib/profileImageUrl";
import { fetchMemberCreditReceiptPreview } from "@/lib/club/memberCreditReceiptClient";
import { printAcceptanceReceipt } from "@/components/procedures/printAcceptanceReceipt";
import { SIGNED_RECEIPT_DOCUMENT_TYPE } from "@/lib/procedures/taxDocumentDefaults";
import ProductCountPopup from "@/components/club/products/ProductCountPopup";
import { displaySellingNumber } from "@/lib/shop/sellingNumber";

const SHARE_PAY_EXTRA_OPTIONS = SHARE_ONLINE_PAY_MODES.map((value) => ({
  value,
  label: PAYMENT_TYPE_OPTIONS.find((option) => option.value === value)?.label ?? value,
}));

export type PaymentDistribution = {
  installmentId: string;
  /** When paying multiple archive records, the procedure record id to charge. */
  recordId?: string;
  amount: number;
  newPaid: number;
  newBalance: number;
};

export type ServicePaymentSubmitValues = {
  amountPaid: number;
  paymentDate: string;
  description: string;
  payMode: string;
  paymentType: "D" | "B";
  taxDoc: boolean;
  operatorId: string;
  operatorPassword: string;
  requireOperatorPassword: boolean;
  debtTotal: number;
  debtExpire: string;
  payWith: number;
  restGive: number;
  taxDocument?: TaxDocumentFormValues;
  createReceipt: boolean;
  receiptNumber?: string;
  receiptAnnotations?: string;
  receiptDocumentType?: string;
  distributions: PaymentDistribution[];
  /** True when paying multiple archive deadline records at once. */
  multiRecord?: boolean;
};

type Props = {
  purchase: ServiceSalePurchase;
  /** Extra open deadlines (same member) from archive multi-select. */
  extraPurchases?: ServiceSalePurchase[];
  payments: ServiceSalePayment[];
  options: ServiceSaleFormOptions;
  procedureType?: string;
  saving?: boolean;
  error?: string;
  success?: string;
  onSubmit: (values: ServicePaymentSubmitValues) => Promise<void | boolean>;
  onCancel?: () => void;
  onAddToRecordTotal?: (amount: number, adminPassword: string) => Promise<void>;
  operatorPassStatus?: string;
  notEnterCustData?: boolean;
  /** When true, hide the receipt/tax document UI and never create receipts. */
  disableReceipt?: boolean;
  /** Selected procedure record ids (for scoping Historical / Payments / Receipts tabs). */
  onSelectedRecordIdsChange?: (recordIds: string[]) => void;
  onUploadExpenseInvoice?: (file: File) => Promise<void>;
  onRemoveExpenseInvoice?: () => Promise<void>;
  onUploadMemberCreditReceipt?: (file: File) => Promise<void>;
  /** Pay Mode preselected when the form opens (e.g. the shop order's payment method). */
  defaultPayMode?: string;
};

function formatDisplayDate(iso: string | null | undefined): string {
  if (!iso) return "-";
  const d = new Date(`${iso.slice(0, 10)}T00:00:00`);
  return d.toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function toYmd(iso: string | null | undefined): string {
  if (!iso) return "";
  const trimmed = iso.trim();
  // Prefer ISO YYYY-MM-DD
  const isoMatch = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (isoMatch) return `${isoMatch[1]}-${isoMatch[2]}-${isoMatch[3]}`;
  // DD/MM/YYYY
  const dmy = trimmed.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (dmy) {
    return `${dmy[3]}-${dmy[2].padStart(2, "0")}-${dmy[1].padStart(2, "0")}`;
  }
  const parsed = Date.parse(trimmed);
  if (!Number.isNaN(parsed)) {
    const d = new Date(parsed);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  }
  return "";
}

/** Accepts "12,5" or "12.50": comma becomes a dot, at most 2 decimals. */
function normalizeDecimalInput(raw: string): string {
  const cleaned = raw.replace(/,/g, ".").replace(/[^\d.]/g, "");
  const dot = cleaned.indexOf(".");
  if (dot < 0) return cleaned;
  const whole = cleaned.slice(0, dot) || "0";
  const decimals = cleaned.slice(dot + 1).replace(/\./g, "").slice(0, 2);
  return `${whole}.${decimals}`;
}

function formatAmountPaidInput(
  value: number,
  isMemberCreditPayment: boolean,
): string {
  const rounded = Math.round(value * 100) / 100;
  if (isMemberCreditPayment && Number.isInteger(rounded))
    return rounded.toFixed(1);
  return String(rounded);
}

/**
 * Numeric sort value: expire/due calendar day + time-of-day from createdAt.
 * Oldest deadlines sort first.
 */
function deadlineSortTimestamp(
  expireDate: string | null | undefined,
  paymentDate: string | null | undefined,
  createdAt: string | null | undefined,
): number {
  const day = toYmd(expireDate) || toYmd(paymentDate);
  let dayMs = Number.MAX_SAFE_INTEGER;
  if (day) {
    const parsed = Date.parse(`${day}T00:00:00`);
    if (!Number.isNaN(parsed)) dayMs = parsed;
  }

  let timeMs = 0;
  if (createdAt && !Number.isNaN(Date.parse(createdAt))) {
    const t = new Date(createdAt);
    timeMs =
      t.getHours() * 3_600_000 +
      t.getMinutes() * 60_000 +
      t.getSeconds() * 1_000 +
      t.getMilliseconds();
  }
  return dayMs + timeMs;
}

function compareDeadlinesOldestFirst(
  a: {
    expireDate: string | null | undefined;
    paymentDate: string | null | undefined;
    createdAt?: string | null;
    id: string;
  },
  b: {
    expireDate: string | null | undefined;
    paymentDate: string | null | undefined;
    createdAt?: string | null;
    id: string;
  },
): number {
  const diff =
    deadlineSortTimestamp(a.expireDate, a.paymentDate, a.createdAt) -
    deadlineSortTimestamp(b.expireDate, b.paymentDate, b.createdAt);
  if (diff !== 0) return diff;
  return a.id.localeCompare(b.id);
}

/** Expire date for ordering/display (expireDate, else paymentDate). */
function effectiveExpireDate(
  expireDate: string | null | undefined,
  paymentDate: string | null | undefined,
): string {
  return toYmd(expireDate) || toYmd(paymentDate);
}

function formatDeadlineWhen(
  expireDate: string | null | undefined,
  paymentDate: string | null | undefined,
  createdAt: string | null | undefined,
): string {
  const day = formatDisplayDate(
    effectiveExpireDate(expireDate, paymentDate) || null,
  );
  if (createdAt && !Number.isNaN(Date.parse(createdAt))) {
    const t = new Date(createdAt).toLocaleTimeString("en-GB", {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
    return `${day} · ${t}`;
  }
  return day;
}

export default function ServicePaymentForm({
  purchase,
  extraPurchases = [],
  payments,
  options,
  procedureType = "service_sale",
  saving,
  error,
  success,
  onSubmit,
  onCancel,
  onAddToRecordTotal,
  operatorPassStatus = "Yes",
  notEnterCustData = false,
  disableReceipt = false,
  onSelectedRecordIdsChange,
  onUploadExpenseInvoice,
  onRemoveExpenseInvoice,
  onUploadMemberCreditReceipt,
  defaultPayMode,
}: Props) {
  const isMemberCreditPayment = procedureType === "member_credit";
  const isExpensePayment = procedureType === "expense";
  const isProductSale =
    procedureType === "product_sale" ||
    String(purchase.typology || "").toUpperCase() === "PURCHASE PRODUCTS";
  const showTaxDocument = !disableReceipt && !isExpensePayment && !isMemberCreditPayment;
  const sectionLabel = isProductSale
    ? purchase.sectorName || "Shop"
    : `${purchase.sectorName}-${purchase.serviceName}`;
  const multiDeadlineMode = extraPurchases.length > 0;
  const allPurchases = useMemo(
    () => [purchase, ...extraPurchases.filter((p) => p.id !== purchase.id)],
    [purchase, extraPurchases],
  );
  const totalRest = useMemo(
    () => allPurchases.reduce((sum, p) => sum + Math.max(0, p.rest), 0),
    [allPurchases],
  );

  const [installments, setInstallments] = useState<InstallmentRow[]>([]);
  const [selectedInstallmentIds, setSelectedInstallmentIds] = useState<
    Set<string>
  >(new Set());
  const [installmentError, setInstallmentError] = useState("");
  const [paymentType, setPaymentType] = useState<"D" | "B">("D");
  const [debtTotal, setDebtTotal] = useState(
    String(totalRest || purchase.rest),
  );
  const [debtExpire, setDebtExpire] = useState(purchase.expireDate ?? "");
  const [description, setDescription] = useState(purchase.notes);
  const [amountPaid, setAmountPaid] = useState(
    procedureType === "member_credit" ? "0.0" : "0",
  );
  const amountPaidTouchedRef = useRef(false);
  const [payMode, setPayMode] = useState(defaultPayMode || "cash");
  const appliedDefaultPayMode = useRef(Boolean(defaultPayMode));
  const blockedPayModes = useMemo(
    () => blockedPayModesFor([procedureType, ...allPurchases.map((p) => p.typology)]),
    [procedureType, allPurchases],
  );
  useEffect(() => {
    if (blockedPayModes.includes(payMode)) setPayMode("cash");
  }, [blockedPayModes, payMode]);
  const [linkRequest, setLinkRequest] = useState<{
    amountEur: number;
    lines: { recordId: string; amount: number }[];
  } | null>(null);
  const [stripeEnabled, setStripeEnabled] = useState(false);
  const defaultPaymentMethods = useClubDefaultPaymentMethods();
  const enabledMethods = useClubEnabledPaymentMethods();
  const usesDeskCatalog =
    procedureType === "product_sale" ||
    procedureType === "member_debt" ||
    procedureType === "service_sale";
  const [taxDoc, setTaxDoc] = useState(showTaxDocument);
  const [paymentDate, setPaymentDate] = useState(() =>
    new Date().toISOString().slice(0, 10),
  );
  const [operatorId, setOperatorId] = useState(
    options.currentOperatorId ?? options.operators[0]?.id ?? "",
  );
  const [operatorPassword, setOperatorPassword] = useState("");
  const isPasswordEnabled = (() => {
    const v = operatorPassStatus.trim().toLowerCase();
    return v === "yes" || v === "y" || v === "1" || v === "true" || v === "t";
  })();
  const [passwordRequired, setPasswordRequired] = useState(isPasswordEnabled);
  const [showPassword, setShowPassword] = useState(false);
  const prevPassStatus = useRef(operatorPassStatus);

  useEffect(() => {
    clubApiFetch<{ settings?: { stripeEnabled?: boolean } }>(
      "/api/club/settings/member-payment-methods",
    )
      .then((data) => setStripeEnabled(Boolean(data.settings?.stripeEnabled)))
      .catch(() => setStripeEnabled(false));
  }, []);

  // Apply ?payMode= from Open payment form once (Orders payment method → Pay Mode).
  useEffect(() => {
    if (!defaultPayMode || appliedDefaultPayMode.current) return;
    setPayMode(defaultPayMode);
    appliedDefaultPayMode.current = true;
  }, [defaultPayMode]);

  useEffect(() => {
    if (usesDeskCatalog) {
      // Before settings load, deskPaymentFormOptions only has POS / voucher / pay-by-link.
      // Do not fall back to POS and wipe Bank transfer (or other settings-based modes).
      if (!Array.isArray(enabledMethods)) {
        if (defaultPayMode && payMode !== defaultPayMode) setPayMode(defaultPayMode);
        return;
      }
      const choices = deskPaymentFormOptions({
        enabledMethods,
        stripeEnabled,
        includeCollectOnSite: false,
      }).map((option) => option.value);
      if (choices.includes(payMode)) return;
      if (defaultPayMode && choices.includes(defaultPayMode)) {
        setPayMode(defaultPayMode);
        return;
      }
      setPayMode(choices[0] ?? "cash");
      return;
    }
    if (!enabledMethods) return;
    const choices: string[] = stripeEnabled
      ? [...enabledMethods, "stripe"]
      : [...enabledMethods];
    if (!isExpensePayment) choices.push(PAY_BY_LINK_METHOD);
    if (choices.includes(payMode)) return;
    if (defaultPayMode && choices.includes(defaultPayMode)) {
      setPayMode(defaultPayMode);
      return;
    }
    setPayMode(choices[0] ?? "");
  }, [
    usesDeskCatalog,
    enabledMethods,
    stripeEnabled,
    payMode,
    isExpensePayment,
    defaultPayMode,
  ]);

  useEffect(() => {
    if (prevPassStatus.current !== operatorPassStatus) {
      prevPassStatus.current = operatorPassStatus;
      setPasswordRequired(isPasswordEnabled);
    }
  }, [operatorPassStatus, isPasswordEnabled]);
  const [payWith, setPayWith] = useState("0");
  const [calculatedRestGive, setCalculatedRestGive] = useState<number | null>(null);
  const [taxModalOpen, setTaxModalOpen] = useState(false);
  const [taxDocument, setTaxDocument] = useState<TaxDocumentFormValues | null>(
    null,
  );
  const [invoiceBusy, setInvoiceBusy] = useState(false);
  const [invoiceError, setInvoiceError] = useState("");
  const [invoicePreviewOpen, setInvoicePreviewOpen] = useState(false);
  const invoiceInputRef = useRef<HTMLInputElement>(null);
  const [memberReceiptBusy, setMemberReceiptBusy] = useState(false);
  const [memberReceiptError, setMemberReceiptError] = useState("");
  const [memberReceiptPreviewUrl, setMemberReceiptPreviewUrl] = useState("");
  const memberReceiptInputRef = useRef<HTMLInputElement>(null);
  const [modifyOpen, setModifyOpen] = useState(false);
  const [modifySaving, setModifySaving] = useState(false);
  const [modifyError, setModifyError] = useState("");
  const [modifyForm, setModifyForm] = useState({
    balance: "",
    paid: "",
    paymentDate: "",
    expireDate: "",
    description: "",
  });
  const [newFormOpen, setNewFormOpen] = useState(false);
  const [newFormSaving, setNewFormSaving] = useState(false);
  const [newForm, setNewForm] = useState({
    balance: "",
    expireDate: new Date().toISOString().slice(0, 10),
    description: "",
  });
  const [showAdminPasswordModal, setShowAdminPasswordModal] = useState(false);
  const [verifiedAdminPassword, setVerifiedAdminPassword] = useState("");
  const [pendingAction, setPendingAction] = useState<
    "new" | "delete" | "modify" | null
  >(null);
  /** Which "new" flow triggered the admin-password gate: split the selected deadline, or add an independent one. */
  const [newAction, setNewAction] = useState<"divide" | "add">("add");

  useEffect(() => {
    if (multiDeadlineMode) {
      setInstallments([]);
      return;
    }
    fetchInstallments(procedureType, purchase.id)
      .then(setInstallments)
      .catch(() => setInstallments([]));
  }, [procedureType, purchase.id, multiDeadlineMode]);

  const todayYmd = useMemo(() => new Date().toISOString().slice(0, 10), []);

  useEffect(() => {
    if (!multiDeadlineMode) return;
    setSelectedInstallmentIds(
      new Set(allPurchases.filter((p) => p.rest > 0).map((p) => p.id)),
    );
  }, [multiDeadlineMode, allPurchases]);

  const paidAmount = Number(amountPaid) || 0;
  const payWithAmount = Number(payWith) || 0;
  const restGive = calculatedRestGive ?? 0;

  type DeadlineListRow = {
    id: string;
    balance: number;
    paymentDate: string | null;
    expireDate: string | null;
    createdAt: string | null;
    paid: number;
    disabled: boolean;
    label?: string;
    recordId: string;
    sellingNumber?: string;
    productCount?: number;
    purchaseLines?: ServiceSalePurchase["purchaseLines"];
  };

  const installmentRows = useMemo((): DeadlineListRow[] => {
    let rows: DeadlineListRow[];
    if (multiDeadlineMode) {
      rows = allPurchases
        .filter((p) => p.rest > 0)
        .map((p) => ({
          id: p.id,
          balance: p.rest,
          paymentDate: p.paydate,
          expireDate: p.paydate,
          createdAt: p.createdAt ?? null,
          paid: p.pay,
          disabled: false,
          label:
            String(p.typology || '').toUpperCase() === 'PURCHASE PRODUCTS'
              ? `${p.sectorName || 'Shop'} · Selling`
              : `${p.sectorName}-${p.serviceName}`,
          recordId: p.id,
          sellingNumber:
            String(p.typology || '').toUpperCase() === 'PURCHASE PRODUCTS'
              ? displaySellingNumber(p.sellingNumber || p.serviceName) || '-'
              : undefined,
          productCount: p.productCount,
          purchaseLines: p.purchaseLines,
        }));
    } else if (installments.length > 0) {
      rows = installments.map((row) => ({
        id: row.id,
        balance: row.balance,
        paymentDate: row.paymentDate,
        expireDate: row.expireDate,
        createdAt: row.createdAt ?? null,
        paid: row.paid,
        disabled: false,
        recordId: purchase.id,
      }));
    } else {
      // One deadline from the live record (including discounted total / rest 0).
      // Never fall back to payment snapshots — those keep the pre-discount Cost/Rest.
      rows = [
        {
          id: "current",
          balance: purchase.rest,
          paymentDate: purchase.paydate,
          expireDate: purchase.paydate,
          createdAt: purchase.createdAt ?? null,
          paid: purchase.pay,
          disabled: purchase.rest <= 0,
          recordId: purchase.id,
        },
      ];
    }
    // Client: list chronologically — oldest deadline at the top (date, then time).
    return [...rows].sort(compareDeadlinesOldestFirst);
  }, [multiDeadlineMode, allPurchases, installments, payments, purchase]);

  /** The sum of rests for the records listed in the "Deadlines total" list. */
  const listedTotalRest = useMemo(
    () => installmentRows.reduce((sum, r) => sum + Math.max(0, r.balance), 0),
    [installmentRows],
  );
  const overallNewRest =
    Math.round(Math.max(0, listedTotalRest - paidAmount) * 100) / 100;

  const expiredDeadlinesStats = useMemo(() => {
    // We want to look at ALL possible deadlines to find which ones are expired.
    const expired = installmentRows.filter((r) => {
      const dateStr = effectiveExpireDate(r.expireDate, r.paymentDate);
      return dateStr && dateStr < todayYmd && r.balance > 0;
    });

    const sum = expired.reduce((acc, r) => acc + r.balance, 0);
    // The debt runs from the day it first fell due, so several expired deadlines report the oldest.
    const oldestDate = expired.reduce((oldest, r) => {
      const dateStr = effectiveExpireDate(r.expireDate, r.paymentDate);
      if (!dateStr) return oldest;
      return !oldest || dateStr < oldest ? dateStr : oldest;
    }, "");

    return { sum, oldestDate };
  }, [installmentRows, todayYmd]);

  useEffect(() => {
    // If there are expired deadlines, auto-fill the Debt section with their sum and oldest date.
    if (expiredDeadlinesStats.sum > 0) {
      setDebtTotal(String(expiredDeadlinesStats.sum.toFixed(2)));
      setDebtExpire(expiredDeadlinesStats.oldestDate);
    } else {
      // Fallback to previous logic if nothing is expired.
      setDebtTotal(String((totalRest || purchase.rest).toFixed(2)));
      // Left empty when the record has no expiration, so paying cannot invent one.
      setDebtExpire(purchase.expireDate ?? "");
    }

    // Proactively select the expired installments
    const expiredIds = installmentRows
      .filter((r) => {
        const dateStr = effectiveExpireDate(r.expireDate, r.paymentDate);
        return dateStr && dateStr < todayYmd && r.balance > 0;
      })
      .map((r) => r.id);

    if (expiredIds.length > 0 && !isExpensePayment) {
      setSelectedInstallmentIds(new Set(expiredIds));
    }
  }, [
    expiredDeadlinesStats,
    totalRest,
    purchase.rest,
    purchase.expireDate,
    todayYmd,
    installmentRows,
    isExpensePayment,
  ]);

  useEffect(() => {
    if (!onSelectedRecordIdsChange) return;
    const fromSelection = Array.from(selectedInstallmentIds)
      .map((id) => installmentRows.find((r) => r.id === id)?.recordId)
      .filter((id): id is string => Boolean(id));
    const uniqueSelected = Array.from(new Set(fromSelection));
    if (uniqueSelected.length > 0) {
      onSelectedRecordIdsChange(uniqueSelected);
      return;
    }
    // Nothing checked → all deadlines currently listed on this form.
    const listed = Array.from(
      new Set(installmentRows.map((r) => r.recordId).filter(Boolean)),
    );
    onSelectedRecordIdsChange(listed.length > 0 ? listed : [purchase.id]);
  }, [
    selectedInstallmentIds,
    installmentRows,
    purchase.id,
    onSelectedRecordIdsChange,
  ]);

  const selectedTotalValue = useMemo(() => {
    return installmentRows
      .filter((r) => selectedInstallmentIds.has(r.id))
      .reduce((sum, r) => sum + Math.max(0, r.balance + r.paid), 0);
  }, [installmentRows, selectedInstallmentIds]);

  const selectedTotalRest = useMemo(() => {
    return installmentRows
      .filter((r) => selectedInstallmentIds.has(r.id))
      .reduce((sum, r) => sum + Math.max(0, r.balance), 0);
  }, [installmentRows, selectedInstallmentIds]);

  function computeTotalRestForIds(ids: Set<string>): number {
    return installmentRows
      .filter((r) => ids.has(r.id))
      .reduce((sum, r) => sum + Math.max(0, r.balance), 0);
  }

  // Auto-fill Amount paid to the full selected rest when selection changes.
  useEffect(() => {
    amountPaidTouchedRef.current = false;
    setAmountPaid(
      selectedTotalRest > 0
        ? formatAmountPaidInput(selectedTotalRest, isMemberCreditPayment)
        : formatAmountPaidInput(0, isMemberCreditPayment),
    );
    setPayWith("0");
    setCalculatedRestGive(null);
  }, [selectedTotalRest, isMemberCreditPayment]);

  const nextRests = useMemo(() => {
    // Waterfall from Amount paid: oldest expire (then time) first.
    const sorted = [...installmentRows]
      .filter((r) => selectedInstallmentIds.has(r.id))
      .sort(compareDeadlinesOldestFirst);
    let remaining = Math.round(paidAmount * 100) / 100;
    return sorted.map((r) => {
      const paidHere = Math.round(Math.min(remaining, r.balance) * 100) / 100;
      remaining = Math.round(Math.max(0, remaining - paidHere) * 100) / 100;
      return {
        id: r.id,
        recordId: r.recordId,
        label: r.label
          ? `${r.label} · ${formatDeadlineWhen(r.expireDate, r.paymentDate, r.createdAt)}`
          : formatDeadlineWhen(r.expireDate, r.paymentDate, r.createdAt),
        newRest: Math.round(Math.max(0, r.balance - paidHere) * 100) / 100,
        paidHere,
        paid: r.paid,
        balance: r.balance,
      };
    });
  }, [installmentRows, selectedInstallmentIds, paidAmount]);

  const restAfterTotal = useMemo(
    () =>
      Math.round(
        nextRests.reduce((sum, row) => sum + Math.max(0, row.newRest), 0) * 100,
      ) / 100,
    [nextRests],
  );

  function buildWaterfallDistributions(amount: number): PaymentDistribution[] {
    const sorted = [...installmentRows]
      .filter((r) => selectedInstallmentIds.has(r.id))
      .sort(compareDeadlinesOldestFirst);
    let remaining = Math.round(amount * 100) / 100;
    const distributions: PaymentDistribution[] = [];
    for (const row of sorted) {
      if (remaining <= 0) break;
      const paidHere = Math.round(Math.min(remaining, row.balance) * 100) / 100;
      if (paidHere <= 0) continue;
      remaining = Math.round((remaining - paidHere) * 100) / 100;
      distributions.push({
        installmentId: row.id,
        recordId: row.recordId,
        amount: paidHere,
        newPaid: Math.round((row.paid + paidHere) * 100) / 100,
        newBalance: Math.round(Math.max(0, row.balance - paidHere) * 100) / 100,
      });
    }
    return distributions;
  }

  function clampAmountPaid(raw: string): string {
    const cleaned = normalizeDecimalInput(raw);
    if (cleaned === "") return "";
    const n = Number(cleaned);
    if (!Number.isFinite(n) || n < 0) return "0";
    const max = selectedTotalRest;
    if (n > max) return String(Number(max.toFixed(2)));
    return cleaned;
  }

  function handleAmountPaidBlur(raw: string) {
    setAmountPaid(
      formatAmountPaidInput(
        Number(clampAmountPaid(raw)),
        isMemberCreditPayment,
      ),
    );
    setCalculatedRestGive(null);
  }

  function handleAmountPaidChange(raw: string) {
    amountPaidTouchedRef.current = true;
    setAmountPaid(clampAmountPaid(raw));
    setCalculatedRestGive(null);
  }

  function handlePayWithChange(raw: string) {
    setPayWith(normalizeDecimalInput(raw));
    setCalculatedRestGive(null);
  }

  function calculateRestToGive() {
    const tendered = Number(payWith);
    if (!Number.isFinite(tendered) || tendered < 0) {
      setInstallmentError("Enter a valid Pay with amount before calculating.");
      setCalculatedRestGive(null);
      return;
    }
    setInstallmentError("");
    setCalculatedRestGive(
      Math.round(Math.max(0, tendered - paidAmount) * 100) / 100,
    );
  }

  async function reloadInstallments() {
    const rows = await fetchInstallments(procedureType, purchase.id);
    setInstallments(rows);
  }

  function handleDivideInstallment() {
    // Divide always needs exactly one existing deadline selected — that's what gets split.
    if (selectedInstallmentIds.size !== 1) {
      setInstallmentError("Select exactly one deadline to divide.");
      return;
    }
    setInstallmentError("");
    setNewAction("divide");
    setPendingAction("new");
    setShowAdminPasswordModal(true);
  }

  function handleAddNewInstallment() {
    // Add new: always allowed — creates an independent deadline, not derived from the selection.
    setInstallmentError("");
    setNewAction("add");
    setPendingAction("new");
    setShowAdminPasswordModal(true);
  }

  function openNewFormAfterAdminAuth() {
    if (newAction === "add") {
      const selectedId = firstSelectedId();
      const selectedRow =
        selectedId && selectedId !== "current"
          ? installments.find((r) => r.id === selectedId)
          : null;
      if (selectedRow) {
        // Reply the selected deadline's own content — this creates a brand new deadline from scratch,
        // it does not touch or divide the one it was copied from.
        setNewForm({
          balance: String(selectedRow.balance),
          expireDate: selectedRow.expireDate?.slice(0, 10) ?? todayYmd,
          description: selectedRow.description ?? (description || sectionLabel),
        });
        setNewFormOpen(true);
        return;
      }
    }
    setNewForm({
      balance: "",
      expireDate: todayYmd,
      description: description || sectionLabel,
    });
    setNewFormOpen(true);
  }

  async function performNewInstallment() {
    setInstallmentError("");
    const deadlineValue = Number(newForm.balance) || 0;
    if (deadlineValue <= 0) {
      setInstallmentError("Deadline amount must be greater than 0.");
      return;
    }
    setNewFormSaving(true);
    try {
      if (newAction === "divide") {
        const selectedId = firstSelectedId();
        const selectedRow = selectedId
          ? installmentRows.find((r) => r.id === selectedId)
          : null;
        if (selectedRow && selectedId && selectedId !== "current") {
          // Divide: split the amount off the selected deadline's own rest — total owed stays the same.
          if (deadlineValue > selectedRow.balance + 0.001) {
            setInstallmentError(
              `Divide amount cannot exceed the selected deadline's rest (${formatEuro(selectedRow.balance)}).`,
            );
            setNewFormSaving(false);
            return;
          }
          await updateInstallment(procedureType, purchase.id, selectedId, {
            balance:
              Math.round((selectedRow.balance - deadlineValue) * 100) / 100,
          });
        }
      } else if (onAddToRecordTotal) {
        // Add new: no value limit — bump record total/rest by the new deadline amount.
        await onAddToRecordTotal(deadlineValue, verifiedAdminPassword);
      }
      await createInstallment(procedureType, purchase.id, {
        balance: deadlineValue,
        paid: 0,
        paymentDate: new Date().toISOString().slice(0, 10),
        expireDate: newForm.expireDate || null,
        description: newForm.description || null,
      });
      setNewFormOpen(false);
      setSelectedInstallmentIds(new Set());
      await reloadInstallments();
    } catch (e) {
      setInstallmentError(
        e instanceof Error ? e.message : "Failed to create installment",
      );
    } finally {
      setNewFormSaving(false);
    }
  }

  function firstSelectedId(): string | null {
    return selectedInstallmentIds.size === 1
      ? Array.from(selectedInstallmentIds)[0]
      : null;
  }

  function handleDeleteInstallment() {
    const id = firstSelectedId();
    if (!id || id === "current") return;
    setPendingAction("delete");
    setShowAdminPasswordModal(true);
  }

  async function performDeleteInstallment() {
    const id = firstSelectedId();
    if (!id || id === "current") return;
    setInstallmentError("");
    try {
      await deleteInstallment(procedureType, purchase.id, id);
      setSelectedInstallmentIds(new Set());
      await reloadInstallments();
    } catch (e) {
      setInstallmentError(
        e instanceof Error ? e.message : "Failed to delete installment",
      );
    }
  }

  function handleModifyInstallment() {
    const id = firstSelectedId();
    if (!id || id === "current") {
      setInstallmentError("Select exactly one saved installment to modify.");
      return;
    }
    const row = installments.find((r) => r.id === id);
    if (!row) return;
    setInstallmentError("");
    setModifyError("");
    setModifyForm({
      balance: String(row.balance + row.paid),
      paid: String(row.paid),
      paymentDate: row.paymentDate.slice(0, 10),
      expireDate: row.expireDate?.slice(0, 10) ?? "",
      description: row.description ?? "",
    });
    setPendingAction("modify");
    setShowAdminPasswordModal(true);
  }

  async function handleSaveModifyInstallment(e: React.FormEvent) {
    e.preventDefault();
    const id = firstSelectedId();
    if (!id || id === "current") return;

    const deadlineTotal = Number(modifyForm.balance) || 0;
    const currentPaid = Number(modifyForm.paid) || 0;
    const isExpenseDeadline = procedureType === PROCEDURE_TYPE_CODES.EXPENSE;
    if (
      deadlineTotal < currentPaid ||
      (isExpenseDeadline && deadlineTotal <= currentPaid)
    ) {
      setModifyError(
        isExpenseDeadline
          ? "Deadline total must be greater than the amount already paid."
          : "Deadline total cannot be less than the amount already paid.",
      );
      return;
    }

    const row = installments.find((r) => r.id === id);
    const oldDeadlineTotal = row ? row.balance + row.paid : deadlineTotal;
    const delta = Math.round((deadlineTotal - oldDeadlineTotal) * 100) / 100;
    const otherTotal = installments
      .filter((r) => r.id !== id)
      .reduce((sum, r) => sum + r.balance + r.paid, 0);
    const newGrandTotal = otherTotal + deadlineTotal;

    setModifySaving(true);
    setModifyError("");
    setInstallmentError("");
    try {
      // Keep the parent record total in sync when a deadline is edited upward or downward.
      if (onAddToRecordTotal && Math.abs(delta) > 0.005) {
        await onAddToRecordTotal(delta, verifiedAdminPassword);
      } else if (delta > 0.001 && !onAddToRecordTotal) {
        setModifyError(
          `Total of all deadlines (€${newGrandTotal.toFixed(2)}) would exceed original cost (€${purchase.value.toFixed(2)}).`,
        );
        setModifySaving(false);
        return;
      }

      const newRest = Math.round((deadlineTotal - currentPaid) * 100) / 100;
      await updateInstallment(procedureType, purchase.id, id, {
        balance: newRest,
        paid: currentPaid,
        paymentDate: modifyForm.paymentDate,
        expireDate: modifyForm.expireDate || null,
        description: modifyForm.description || null,
        activateRecurrent: isExpenseDeadline,
      });
      // Close immediately after successful save (even if reload fails).
      setModifyOpen(false);
      setModifyError("");
      try {
        await reloadInstallments();
      } catch {
        /* list refresh is secondary to closing the form */
      }
    } catch (err) {
      setModifyError(
        err instanceof Error ? err.message : "Failed to update installment",
      );
    } finally {
      setModifySaving(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setInstallmentError("");

    if (isMemberCreditPayment && !description.trim()) {
      setInstallmentError("Description is required for a member or employee payment.");
      return;
    }
    if (selectedInstallmentIds.size === 0) {
      setInstallmentError("Select at least one deadline to pay.");
      return;
    }
    if (paidAmount <= 0) {
      setInstallmentError(
        "Enter Amount paid greater than 0 (this is the value written to Archive of Payments).",
      );
      return;
    }
    if (paidAmount > selectedTotalRest) {
      setInstallmentError(
        `Amount paid cannot exceed selected Rest total (${selectedTotalRest.toFixed(2)}).`,
      );
      return;
    }
    if (!isExpensePayment && payWithAmount > 0 && payWithAmount + 0.0001 < paidAmount) {
      setInstallmentError("Pay with cannot be less than Amount paid.");
      return;
    }
    if (!payMode) {
      setInstallmentError("Please select pay mode.");
      return;
    }
    if (!operatorId) {
      setInstallmentError("Please select an operator.");
      return;
    }
    if (passwordRequired && !operatorPassword.trim()) {
      setInstallmentError("Please enter the operator password.");
      return;
    }
    if (!isExpensePayment && payWithAmount > 0 && calculatedRestGive === null) {
      setInstallmentError("Click Calc to calculate the rest to give.");
      return;
    }

    // Rebuild waterfall at submit time from the typed Amount paid (never from selected total).
    const distributions = buildWaterfallDistributions(paidAmount);
    const distributedSum =
      Math.round(distributions.reduce((s, d) => s + d.amount, 0) * 100) / 100;

    if (distributions.length === 0) {
      setInstallmentError(
        "No amount to distribute across the selected deadlines.",
      );
      return;
    }
    if (Math.abs(distributedSum - paidAmount) > 0.02) {
      setInstallmentError(
        `Distribution mismatch: Amount paid ${paidAmount.toFixed(2)} vs allocated ${distributedSum.toFixed(2)}.`,
      );
      return;
    }

    const needsSendModule =
      procedureType !== "expense" &&
      (PAY_LINK_METHODS.includes(payMode) ||
        EXTERNAL_VERIFY_METHODS.includes(payMode));
    if (needsSendModule) {
      if (!purchase.userId) {
        setInstallmentError(
          "This selling has no member. Pick a member before sharing a payment link.",
        );
        return;
      }
      const totals = new Map<string, number>();
      for (const row of distributions) {
        const recordId = row.recordId || purchase.id;
        totals.set(recordId, Math.round(((totals.get(recordId) ?? 0) + row.amount) * 100) / 100);
      }
      setLinkRequest({
        amountEur: paidAmount,
        lines: [...totals.entries()].map(([recordId, amount]) => ({
          recordId,
          amount,
        })),
      });
      return;
    }

    const saved = await onSubmit({
      amountPaid: paidAmount,
      paymentDate,
      description,
      payMode,
      paymentType,
      taxDoc,
      operatorId,
      operatorPassword,
      requireOperatorPassword: passwordRequired,
      debtTotal: Number(debtTotal) || totalRest || purchase.value,
      debtExpire,
      payWith: payWithAmount,
      restGive,
      taxDocument: showTaxDocument ? (taxDocument ?? undefined) : undefined,
      // Receipt is only tagged in the modal; real save happens on Confirm.
      createReceipt: showTaxDocument && Boolean(taxDoc),
      receiptNumber: taxDocument?.documentNumber || undefined,
      receiptAnnotations: taxDocument?.causal || undefined,
      receiptDocumentType: taxDocument?.documentType || undefined,
      distributions,
      multiRecord: multiDeadlineMode,
    });

    // Close the form after a successful save.
    if (saved !== false) onCancel?.();
  }

  async function sendPaymentLink(
    channel: PaymentLinkChannel,
    email: string,
  ): Promise<PaymentLinkResult> {
    if (!linkRequest) throw new Error("Nothing to send");
    const desc =
      description.trim() ||
      `${purchase.sectorName} ${purchase.serviceName}`.trim();
    return clubApiFetch<PaymentLinkResult>("/api/club/member-online-payments", {
      method: "POST",
      body: JSON.stringify({
        memberUserId: purchase.userId,
        amountEur: linkRequest.amountEur,
        description: desc,
        payMode,
        procedureType,
        operatorId,
        paymentDate,
        lines: linkRequest.lines,
        channel,
        email,
        // Tax doc ticked → always ask for a receipt when the member pays (modal optional).
        receipt:
          showTaxDocument && taxDoc
            ? {
                documentType: taxDocument?.documentType || undefined,
                documentNumber: taxDocument?.documentNumber || undefined,
                annotations: taxDocument?.causal || description.trim() || undefined,
                serviceName: purchase.serviceName,
              }
            : null,
      }),
    });
  }

  async function handleExpenseInvoiceUpload(file: File | undefined) {
    if (!file) return;
    if (!onUploadExpenseInvoice) {
      setInvoiceError(
        "Invoice upload is unavailable. Please refresh and try again.",
      );
      return;
    }
    setInvoiceBusy(true);
    setInvoiceError("");
    try {
      await onUploadExpenseInvoice(file);
    } catch (err) {
      setInvoiceError(
        err instanceof Error ? err.message : "Invoice upload failed.",
      );
    } finally {
      setInvoiceBusy(false);
      if (invoiceInputRef.current) invoiceInputRef.current.value = "";
    }
  }

  async function handleExpenseInvoiceRemove() {
    if (!onRemoveExpenseInvoice) {
      setInvoiceError(
        "Invoice removal is unavailable. Please refresh and try again.",
      );
      return;
    }
    setInvoiceBusy(true);
    setInvoiceError("");
    try {
      await onRemoveExpenseInvoice();
    } catch (err) {
      setInvoiceError(
        err instanceof Error ? err.message : "Invoice removal failed.",
      );
    } finally {
      setInvoiceBusy(false);
    }
  }

  async function handleMemberReceiptUpload(file: File | undefined) {
    if (!file) return;
    if (!onUploadMemberCreditReceipt) {
      setMemberReceiptError("Receipt upload is unavailable. Please refresh and try again.");
      return;
    }
    setMemberReceiptBusy(true);
    setMemberReceiptError("");
    try {
      await onUploadMemberCreditReceipt(file);
      setMemberReceiptPreviewUrl("");
    } catch (err) {
      setMemberReceiptError(
        err instanceof Error ? err.message : "Receipt upload failed.",
      );
    } finally {
      setMemberReceiptBusy(false);
      if (memberReceiptInputRef.current) memberReceiptInputRef.current.value = "";
    }
  }

  async function openMemberReceiptPreview() {
    try {
      const url = await fetchMemberCreditReceiptPreview(purchase.id);
      setMemberReceiptPreviewUrl((previous) => {
        if (previous) URL.revokeObjectURL(previous);
        return url;
      });
    } catch (err) {
      setMemberReceiptError(
        err instanceof Error ? err.message : "Could not open the receipt.",
      );
    }
  }

  const selectedInstallmentId = firstSelectedId();
  const selectedDivideRow =
    installmentRows.find(
      (row) => row.id === selectedInstallmentId && row.id !== "current",
    ) ?? null;
  const selectedRest =
    installmentRows.find((row) => row.id === selectedInstallmentId)?.balance ?? 0;
  const selectedFullyPaid = selectedRest <= 0;
  /** Divide only applies to one saved deadline with Rest > 0. */
  const canDivideDeadline =
    !multiDeadlineMode &&
    selectedInstallmentIds.size === 1 &&
    Boolean(selectedDivideRow) &&
    !selectedFullyPaid;
  /** Add new is independent of the selection — it creates a deadline from scratch. */
  const canAddNewDeadline = !multiDeadlineMode;
  const canModifyDeadline =
    !multiDeadlineMode &&
    Boolean(selectedInstallmentId) &&
    selectedInstallmentId !== "current" &&
    selectedInstallmentIds.size === 1 &&
    !selectedFullyPaid;
  /** When Rest = 0, Divide/Modify off; Delete (admin password) and Add new stay on. */
  const canDeleteDeadline =
    !multiDeadlineMode &&
    Boolean(selectedInstallmentId) &&
    selectedInstallmentId !== "current" &&
    selectedInstallmentIds.size === 1;
  const hasPayableRest = totalRest > 0;
  const memberImageUrl = resolvePublicImageUrl(purchase.memberImage);
  const isInvoicePdf =
    purchase.expenseInvoice?.name.toLowerCase().endsWith(".pdf") ?? false;
  const [memberImageBroken, setMemberImageBroken] = useState(false);

  useEffect(() => {
    setMemberImageBroken(false);
  }, [purchase.memberImage, purchase.id]);

  return (
    <>
      <form onSubmit={handleSubmit} className="space-y-4">
        {multiDeadlineMode && (
          <div className="flex items-center gap-3 rounded border border-teal-200 bg-teal-50 px-3 py-2 text-sm text-teal-900">
            <div className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-full border border-teal-300 bg-teal-100">
              {memberImageUrl && !memberImageBroken ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={memberImageUrl}
                  alt={purchase.memberName}
                  className="h-full w-full object-cover"
                  onError={() => setMemberImageBroken(true)}
                />
              ) : (
                <span className="text-[9px] font-semibold leading-tight text-teal-700">
                  NO
                  <br />
                  IMG
                </span>
              )}
            </div>
            <p className="min-w-0">
              Paying{" "}
              <strong>{allPurchases.filter((p) => p.rest > 0).length}</strong>{" "}
              open deadlines for <strong>{purchase.memberName}</strong>{" "}
              (combined rest {formatEuro(totalRest)}).
            </p>
          </div>
        )}
        {!hasPayableRest && !multiDeadlineMode && (
          <div className="rounded border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
            No open rest to pay. You can still use <strong>Add new</strong>{" "}
            (admin password) to add more debt with any amount.
          </div>
        )}
        <ProcedureFormSection title="Deadlines">
          <div className="flex flex-col md:flex-row gap-4">
            <div className="flex-1 border border-gray-200 rounded-sm p-3 bg-white max-h-56 overflow-y-auto">
              <p className="text-sm font-medium text-red-700 mb-2">
                Deadlines total
              </p>
              <ul className="space-y-3 text-sm">
                {installmentRows.map((row) => (
                  <li
                    key={row.id}
                    className="border-b border-gray-200 pb-2 last:border-0"
                  >
                    <label className="flex items-start gap-2">
                      <input
                        type="checkbox"
                        checked={selectedInstallmentIds.has(row.id)}
                        disabled={
                          (row.disabled && row.id !== "current") ||
                          (isExpensePayment && row.balance <= 0)
                        }
                        onChange={() => {
                          const next = new Set(selectedInstallmentIds);
                          if (next.has(row.id)) {
                            next.delete(row.id);
                          } else {
                            next.add(row.id);
                          }
                          setInstallmentError("");
                          setSelectedInstallmentIds(next);

                          // Immediately sync "Amount paid" to the selected Rest sum.
                          // (Avoid edge cases where effects run after a user interaction.)
                          const nextTotalRest = computeTotalRestForIds(next);
                          amountPaidTouchedRef.current = false;
                          setAmountPaid(
                            nextTotalRest > 0
                              ? formatAmountPaidInput(
                                  nextTotalRest,
                                  isMemberCreditPayment,
                                )
                              : formatAmountPaidInput(0, isMemberCreditPayment),
                          );
                          setPayWith("0");
                        }}
                        className="mt-1"
                      />
                      <span
                        className={row.balance <= 0 ? "opacity-60" : undefined}
                      >
                        {multiDeadlineMode || row.label ? (
                          <>
                            {row.sellingNumber ? (
                              <span className="font-semibold text-red-600">
                                {row.label || `${sectionLabel} · Selling`}{" "}
                                <ProductCountPopup
                                  count={row.productCount ?? 0}
                                  lines={row.purchaseLines ?? []}
                                />
                              </span>
                            ) : (
                              <span className="font-semibold text-red-600">
                                {row.label || sectionLabel}
                              </span>
                            )}
                            <div className="mt-0.5 text-gray-700">
                              Expire date of{" "}
                              <span className="text-blue-500">
                                {formatDeadlineWhen(
                                  row.expireDate,
                                  row.paymentDate,
                                  row.createdAt,
                                )}
                              </span>{" "}
                              of {formatEuro(row.balance + row.paid)} Rest{" "}
                              <span className="text-red-600">
                                {formatEuro(row.balance)}
                              </span>
                            </div>
                          </>
                        ) : isProductSale ? (
                          <>
                            Purchase in section{" "}
                            <strong className="text-red-600">{sectionLabel}</strong>
                            {" · "}
                            <span className="font-semibold text-red-600">
                              No. of selling{" "}
                              <ProductCountPopup
                                count={purchase.productCount ?? 0}
                                lines={purchase.purchaseLines ?? []}
                              />
                            </span>
                            <ul className="mt-1 ml-2 text-gray-600">
                              <li>
                                Expire date of{" "}
                                <span className="text-blue-500">
                                  {formatDeadlineWhen(
                                    row.expireDate,
                                    row.paymentDate,
                                    row.createdAt,
                                  )}
                                </span>{" "}
                                of {formatEuro(row.balance + row.paid)} Rest{" "}
                                <span className="text-red-600">
                                  {formatEuro(row.balance)}
                                </span>
                              </li>
                            </ul>
                          </>
                        ) : (
                          <>
                            Purchase service in section{" "}
                            <strong className="text-red-600">
                              {sectionLabel}
                            </strong>
                            <ul className="mt-1 ml-2 text-gray-600">
                              <li>
                                Expire date of{" "}
                                <span className="text-blue-500">
                                  {formatDeadlineWhen(
                                    row.expireDate,
                                    row.paymentDate,
                                    row.createdAt,
                                  )}
                                </span>{" "}
                                of {formatEuro(row.balance + row.paid)} Rest{" "}
                                <span className="text-red-600">
                                  {formatEuro(row.balance)}
                                </span>
                              </li>
                            </ul>
                          </>
                        )}
                      </span>
                    </label>
                  </li>
                ))}
                {installmentRows.length === 0 && (
                  <li className="text-gray-500">
                    No deadlines yet. Use Add new to add one.
                  </li>
                )}
              </ul>
            </div>
            {!multiDeadlineMode && (
              <div className="flex flex-col gap-2 md:w-28">
                <button
                  type="button"
                  onClick={handleDivideInstallment}
                  disabled={!canDivideDeadline}
                  className="min-h-[34px] rounded-sm bg-[#07966f] px-3 py-1.5 text-sm font-semibold text-white hover:bg-[#087b5d] disabled:cursor-not-allowed disabled:bg-gray-300 disabled:text-gray-500"
                >
                  Divide deadlines
                </button>
                <button
                  type="button"
                  onClick={handleModifyInstallment}
                  disabled={!canModifyDeadline}
                  className="min-h-[34px] rounded-sm bg-[#1389c7] px-3 py-1.5 text-sm font-semibold text-white hover:bg-[#0877b1] disabled:cursor-not-allowed disabled:bg-gray-300 disabled:text-gray-500"
                >
                  Modify
                </button>
                <button
                  type="button"
                  onClick={handleDeleteInstallment}
                  disabled={!canDeleteDeadline}
                  className="min-h-[34px] rounded-sm bg-[#d32f2f] px-3 py-1.5 text-sm font-semibold text-white hover:bg-[#b71c1c] disabled:cursor-not-allowed disabled:bg-gray-300 disabled:text-gray-500"
                >
                  Delete
                </button>
                <button
                  type="button"
                  onClick={handleAddNewInstallment}
                  disabled={!canAddNewDeadline}
                  className="mt-2 min-h-[34px] rounded-sm bg-[#087d58] px-3 py-1.5 text-sm font-semibold text-white hover:bg-[#066647] disabled:cursor-not-allowed disabled:bg-gray-300 disabled:text-gray-500"
                >
                  Add new
                </button>
              </div>
            )}
          </div>
          <p className="text-xs text-gray-500 mt-1">
            Selected total:{" "}
            <strong className={selectedTotalValue > 0 ? "text-red-700" : ""}>
              {formatEuro(selectedTotalValue)}
            </strong>
          </p>
          <p className="text-[11px] text-gray-500 mt-0.5">
            Remaining rest:{" "}
            <strong className={selectedTotalRest > 0 ? "text-red-700" : ""}>
              {formatEuro(selectedTotalRest)}
            </strong>
          </p>
          {installmentError && (
            <p className="text-red-600 text-xs mt-2">{installmentError}</p>
          )}
        </ProcedureFormSection>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <ProcedureFormSection title="Type of payment">
            <div className="flex gap-6 text-sm">
              <label className="flex items-center gap-2">
                <input
                  type="radio"
                  name="paymentType"
                  value="D"
                  checked={paymentType === "D"}
                  onChange={() => setPaymentType("D")}
                />
                Down payment
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="radio"
                  name="paymentType"
                  value="B"
                  checked={paymentType === "B"}
                  onChange={() => setPaymentType("B")}
                />
                Balance
              </label>
            </div>
          </ProcedureFormSection>

          <ProcedureFormSection title="Debt">
            <div className="grid grid-cols-2 gap-3 text-sm">
              <label className="block">
                <span className="text-gray-600">Total</span>
                <input
                  type="number"
                  step="0.01"
                  className={`mt-1 ${procedureHighlightInputClass}`}
                  style={{ backgroundColor: "#d3f07b" }}
                  value={debtTotal}
                  onChange={(e) => setDebtTotal(e.target.value)}
                />
              </label>
              <label className="block">
                <span className="text-gray-600">Expired</span>
                <input
                  type="date"
                  className={`mt-1 ${procedureHighlightInputClass}`}
                  style={{ backgroundColor: "#d3f07b" }}
                  value={debtExpire}
                  onChange={(e) => setDebtExpire(e.target.value)}
                />
              </label>
            </div>
          </ProcedureFormSection>
        </div>

        <label className="block text-sm">
          <span className="text-gray-600">
            Description{isMemberCreditPayment ? " *" : ""}
          </span>
          <textarea
            className={`mt-1 ${procedureInputClass}`}
            rows={2}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Enter description"
            required={isMemberCreditPayment}
          />
        </label>

        <div className="rounded border border-gray-300 p-4 space-y-4">
          {/*
            Labels and controls live in two separate grid rows so a long/wrapping
            label (e.g. the "Amount paid" hint) can never push its control out of
            line with the controls in the other columns.
          */}
          <div>
            <div className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-2 lg:grid-cols-4">

              <label
                htmlFor="servicePaymentAmountPaid"
                className="mb-1 block min-w-0 text-gray-600"
              >
                Amount paid
                {selectedTotalRest > 0 && (
                  <span className="ml-1 font-normal text-gray-400">
                    (type e.g. 3 — max {formatEuro(selectedTotalRest)}; oldest
                    first)
                  </span>
                )}
              </label>
              <label
                htmlFor="servicePaymentPayMode"
                className="mb-1 block min-w-0 text-gray-600"
              >
                Pay mode
              </label>
              {isExpensePayment || isMemberCreditPayment ? (
                <span className="mb-1 block min-w-0 text-gray-600">
                  {isExpensePayment ? "Invoice" : "Signed receipt"}
                </span>
              ) : (
                <>
                  <span className="mb-1 block min-w-0" aria-hidden>
                    &nbsp;
                  </span>
                  <span className="mb-1 block min-w-0" aria-hidden>
                    &nbsp;
                  </span>
                </>
              )}
            </div>
            <div className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
              <input
                id="servicePaymentAmountPaid"
                type="text"
                inputMode="decimal"
                autoComplete="off"
                className={`h-10 min-w-0 ${procedureHighlightInputClass}`}
                style={{ backgroundColor: "#fff984" }}
                value={amountPaid}
                onChange={(e) => handleAmountPaidChange(e.target.value)}
                onBlur={(e) => handleAmountPaidBlur(e.target.value)}
              />
              <PaymentModeSelect
                id="servicePaymentPayMode"
                className={`h-10 min-w-0 ${procedureInputClass}`}
                value={payMode}
                onChange={setPayMode}
                defaultPaymentMethods={defaultPaymentMethods}
                allowedMethods={enabledMethods}
                disabledMethods={blockedPayModes}
                deskCatalog={
                  procedureType === "product_sale" ||
                  procedureType === "member_debt" ||
                  procedureType === "service_sale"
                }
                stripeEnabled={stripeEnabled}
                extraOptions={
                  procedureType === "product_sale" ||
                  procedureType === "member_debt" ||
                  procedureType === "service_sale"
                    ? []
                    : [
                        ...SHARE_PAY_EXTRA_OPTIONS,
                        ...(stripeEnabled
                          ? [{ value: "stripe", label: "Stripe" }]
                          : []),
                      ]
                }
                payByLink={!isExpensePayment}
              />
              {isExpensePayment ? (
                <div className="min-w-0 space-y-2 lg:col-span-2">
                  <input
                    ref={invoiceInputRef}
                    type="file"
                    accept=".jpg,.jpeg,.png,.gif,.bmp,.webp,.doc,.docx,.odt,.pages,.txt,.rtf,.md,.pdf,.html,.xhtml,image/jpeg,image/png,image/gif,image/bmp,image/webp,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.oasis.opendocument.text,application/vnd.apple.pages,text/plain,text/rtf,text/markdown,text/html,application/xhtml+xml"
                    className="hidden"
                    disabled={invoiceBusy || saving}
                    onChange={(event) => {
                      void handleExpenseInvoiceUpload(
                        event.currentTarget.files?.[0],
                      );
                    }}
                  />
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => invoiceInputRef.current?.click()}
                      disabled={invoiceBusy || saving}
                      className="h-9 rounded bg-gray-200 px-3 text-sm hover:bg-gray-300 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {invoiceBusy
                        ? "Saving invoice..."
                        : purchase.expenseInvoice
                          ? "Load new"
                          : "Load invoice"}
                    </button>
                    {purchase.expenseInvoice && (
                      <button
                        type="button"
                        onClick={() => void handleExpenseInvoiceRemove()}
                        disabled={invoiceBusy || saving}
                        aria-label="Remove invoice"
                        className="inline-flex h-9 items-center gap-1 rounded border border-gray-300 px-3 text-sm text-red-700 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        <X className="h-4 w-4" />
                        Remove
                      </button>
                    )}
                  </div>
                  {purchase.expenseInvoice ? (
                    <div className="max-w-sm">
                      {isInvoicePdf ? (
                        <iframe
                          key={purchase.expenseInvoice.url}
                          src={purchase.expenseInvoice.url}
                          title={`PDF preview: ${purchase.expenseInvoice.name}`}
                          className="h-40 w-full rounded border border-gray-300 bg-white"
                        />
                      ) : (
                        <button
                          type="button"
                          onClick={() => setInvoicePreviewOpen(true)}
                          className="block w-full overflow-hidden rounded border border-gray-300 bg-gray-50 text-left"
                          aria-label="Open invoice picture preview"
                        >
                          <Image
                            src={purchase.expenseInvoice.url}
                            alt={`Invoice: ${purchase.expenseInvoice.name}`}
                            width={480}
                            height={320}
                            unoptimized
                            className="h-40 w-full object-contain"
                          />
                        </button>
                      )}
                      <p className="mt-1 break-all text-xs text-gray-600">
                        {purchase.expenseInvoice.name}
                      </p>
                      {isInvoicePdf ? (
                        <button
                          type="button"
                          onClick={() => setInvoicePreviewOpen(true)}
                          className="text-xs text-gray-500 underline"
                        >
                          Open PDF preview
                        </button>
                      ) : (
                        <p className="text-xs text-gray-500">
                          Select the picture to enlarge it.
                        </p>
                      )}
                    </div>
                  ) : (
                    <p className="text-xs text-amber-700">
                      Suggested: attach an invoice for your records. You can save the payment without one.
                    </p>
                  )}
                  {invoiceError && (
                    <p role="alert" className="text-sm text-red-600">
                      {invoiceError}
                    </p>
                  )}
                </div>
              ) : isMemberCreditPayment ? (
                <div className="min-w-0 space-y-2 lg:col-span-2">
                  <input
                    ref={memberReceiptInputRef}
                    type="file"
                    accept=".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp"
                    className="hidden"
                    disabled={memberReceiptBusy || saving}
                    onChange={(event) =>
                      void handleMemberReceiptUpload(event.currentTarget.files?.[0])
                    }
                  />
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => memberReceiptInputRef.current?.click()}
                      disabled={memberReceiptBusy || saving}
                      className="h-9 rounded bg-gray-200 px-3 text-sm hover:bg-gray-300 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {memberReceiptBusy
                        ? "Uploading receipt..."
                        : purchase.memberCreditReceiptDocument
                          ? "Replace receipt"
                          : "Load signed receipt"}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (!description.trim()) {
                          setMemberReceiptError("Description is required for a member or employee payment.");
                          return;
                        }
                        const receiptAmount = paidAmount;
                        if (receiptAmount <= 0) {
                          setMemberReceiptError("Enter an amount received greater than zero.");
                          return;
                        }
                        setMemberReceiptError("");
                        setMemberReceiptError("");
                        const opened = printAcceptanceReceipt({
                          clubName: options.clubName,
                          clubAddress: options.clubAddress,
                          clubCity: options.clubCity,
                          clubVatNumber: options.clubVatNumber,
                          recipientName: purchase.memberName,
                          amount: receiptAmount,
                          language: options.receiptLanguage,
                          paymentDate,
                          description,
                          detail: purchase.serviceName,
                          notes: description,
                          payMode,
                          operatorName:
                            options.operators.find((operator) => operator.id === operatorId)?.name,
                          typology: purchase.typology,
                          totalAmount: purchase.value,
                          residualAmount: Math.max(
                            0,
                            totalRest - receiptAmount,
                          ),
                        });
                        if (!opened) {
                          setMemberReceiptError("Could not open the receipt print dialog. Please try again.");
                        }
                      }}
                      className="h-9 rounded bg-teal-700 px-3 text-sm font-medium text-white hover:bg-teal-800"
                    >
                      Generate receipt
                    </button>
                    <button
                      type="button"
                      disabled
                      title="Document scanning will be available later"
                      className="inline-flex h-9 cursor-not-allowed items-center gap-2 rounded border border-gray-300 bg-gray-100 px-3 text-sm text-gray-500"
                    >
                      <ScanLine className="h-4 w-4" aria-hidden="true" />
                      Scan document
                    </button>
                    {purchase.memberCreditReceiptDocument && (
                      <button
                        type="button"
                        onClick={() => void openMemberReceiptPreview()}
                        className="h-9 rounded border border-gray-300 bg-white px-3 text-sm hover:bg-gray-100"
                      >
                        View uploaded receipt
                      </button>
                    )}
                  </div>
                  {memberReceiptError && (
                    <p role="alert" className="text-sm text-red-600">
                      {memberReceiptError}
                    </p>
                  )}
                  {memberReceiptPreviewUrl && purchase.memberCreditReceiptDocument && (
                    <div className="overflow-hidden rounded border border-gray-300 bg-white">
                      {purchase.memberCreditReceiptDocument.contentType === "application/pdf" ? (
                        <iframe
                          src={memberReceiptPreviewUrl}
                          title="Signed receipt preview"
                          className="h-40 w-full"
                        />
                      ) : (
                        <Image
                          src={memberReceiptPreviewUrl}
                          alt="Signed receipt preview"
                          width={480}
                          height={320}
                          unoptimized
                          className="h-40 w-full object-contain"
                        />
                      )}
                    </div>
                  )}
                </div>
              ) : showTaxDocument ? (
                <div className="flex h-10 min-w-0 items-center gap-2">
                  <input
                    type="checkbox"
                    checked={taxDoc}
                    onChange={(e) => {
                      // Keep the drafted tax document when unticked so re-checking restores it.
                      setTaxDoc(e.target.checked);
                    }}
                  />
                  <span>Tax doc</span>
                  {taxDocument && (
                    <span className="text-xs text-teal-700">
                      · receipt ready at Confirm
                    </span>
                  )}
                </div>
              ) : (
                <div
                  className="flex h-10 min-w-0 items-center gap-2 text-gray-400"
                  aria-hidden
                >
                  -
                </div>
              )}
              {!isExpensePayment && !isMemberCreditPayment && (
                <div className="min-w-0">
                  {showTaxDocument ? (
                    <button
                      type="button"
                      onClick={() => setTaxModalOpen(true)}
                      disabled={!taxDoc}
                      className="h-10 rounded bg-gray-200 px-3 text-sm hover:bg-gray-300 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      Open form
                    </button>
                  ) : (
                    <span className="text-xs text-gray-500" aria-hidden>
                      -
                    </span>
                  )}
                </div>
              )}
            </div>
            {!isExpensePayment && <PayModeAlert className="mt-2" />}
          </div>

          <div className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
            <label className="flex min-w-0 flex-col">
              <span className="mb-1 block min-h-[1.25rem] text-gray-600">
                Date
              </span>
              <input
                type="date"
                className={`h-10 ${procedureHighlightInputClass}`}
                style={{ backgroundColor: "#fff984" }}
                value={paymentDate}
                onChange={(e) => setPaymentDate(e.target.value)}
              />
            </label>
            <label className="flex min-w-0 flex-col">
              <span className="mb-1 block min-h-[1.25rem] text-gray-600">
                Operator
              </span>
              <select
                className={`h-10 ${procedureInputClass}`}
                value={operatorId}
                onChange={(e) => setOperatorId(e.target.value)}
              >
                <option value="">select</option>
                {options.operators.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name}
                  </option>
                ))}
              </select>
            </label>
            <div className="flex min-w-0 flex-col">
              <span className="mb-1 block min-h-[1.25rem]" aria-hidden>
                &nbsp;
              </span>
              <div className="flex h-10 items-center gap-2">
                <input
                  type="checkbox"
                  checked={passwordRequired}
                  disabled={isPasswordEnabled}
                  onChange={(e) => setPasswordRequired(e.target.checked)}
                />
                <span>Password</span>
              </div>
            </div>
            <div className="relative flex min-w-0 flex-col">
              <span className="mb-1 block min-h-[1.25rem]" aria-hidden>
                &nbsp;
              </span>
              {passwordRequired ? (
                <div className="relative">
                  <input
                    type={showPassword ? "text" : "password"}
                    className={`h-10 ${procedureInputClass}`}
                    value={operatorPassword}
                    onChange={(e) => setOperatorPassword(e.target.value)}
                    placeholder="Password"
                  />
                  <button
                    type="button"
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-500"
                    onClick={() => setShowPassword((v) => !v)}
                    tabIndex={-1}
                  >
                    {showPassword ? (
                      <EyeOff className="h-4 w-4" />
                    ) : (
                      <Eye className="h-4 w-4" />
                    )}
                  </button>
                </div>
              ) : (
                <div className="h-10" aria-hidden />
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-2 lg:grid-cols-3">
            {!isExpensePayment && (
              <div className="flex min-w-0 flex-col">
                <label htmlFor="servicePaymentPayWith" className="mb-1 block min-h-[1.25rem] text-gray-600">
                  Pay with €
                </label>
                <div className="flex min-w-0 gap-2">
                  <input
                    id="servicePaymentPayWith"
                    type="number"
                    min="0"
                    step="0.01"
                    className={`h-10 min-w-0 flex-1 ${procedureHighlightInputClass}`}
                    value={payWith}
                    onChange={(e) => handlePayWithChange(e.target.value)}
                  />
                  <button
                    type="button"
                    onClick={calculateRestToGive}
                    disabled={saving}
                    className="h-10 shrink-0 rounded border border-red-700 px-3 text-sm font-medium text-red-700 hover:bg-red-50 disabled:opacity-50"
                  >
                    Calc -&gt;
                  </button>
                </div>
              </div>
            )}
            {!isExpensePayment && (
              <label className="flex min-w-0 flex-col">
                <span className="mb-1 block min-h-[1.25rem] text-gray-600">
                  Rest to give
                </span>
                <div
                  className={`flex h-10 items-center rounded-md border border-gray-300 px-3 ${procedureInputClass}`}
                  style={{ backgroundColor: "#d3f07b" }}
                  aria-live="polite"
                >
                  {calculatedRestGive === null ? "—" : formatEuro(calculatedRestGive)}
                </div>
              </label>
            )}
            <label className="flex min-w-0 flex-col">
              <span className="mb-1 block min-h-[1.25rem] text-gray-600">
                {isExpensePayment ? "Rest after" : "Rest after payment"}
              </span>
              <div
                className={`flex h-10 items-center rounded-md border border-gray-300 px-3 ${procedureInputClass}`}
                style={{ backgroundColor: "#d3f07b" }}
              >
                {formatEuro(isExpensePayment ? restAfterTotal : restGive)}
              </div>
            </label>
          </div>

          {nextRests.some((r) => r.paidHere > 0) && (
            <div className="text-sm text-gray-600 space-y-1">
              {nextRests
                .filter((r) => r.paidHere > 0)
                .map((r) => (
                  <p key={r.id}>
                    <span className="font-medium">{r.label}</span> — Pay{" "}
                    <strong className="text-teal-700">
                      {formatEuro(r.paidHere)}
                    </strong>
                    {" · "}Rest after:{" "}
                    <strong className="text-red-600">
                      {formatEuro(r.newRest)}
                    </strong>
                  </p>
                ))}
            </div>
          )}
        </div>

        {error && <p className="text-red-600 text-sm">{error}</p>}
        {installmentError && (
          <p className="text-red-600 text-sm">{installmentError}</p>
        )}
        {success && <p className="text-green-700 text-sm">{success}</p>}

        <div className="flex justify-center gap-3">
          <button
            type="submit"
            disabled={
              saving ||
              Boolean(linkRequest) ||
              invoiceBusy ||
              !hasPayableRest ||
              selectedInstallmentIds.size === 0 ||
              paidAmount <= 0
            }
            className="px-6 py-2 bg-red-700 text-white rounded hover:bg-red-800 disabled:opacity-50"
          >
            {saving ? "Saving..." : "Confirm"}
          </button>
          {onCancel && (
            <button
              type="button"
              onClick={onCancel}
              className="px-6 py-2 bg-gray-200 text-gray-800 rounded hover:bg-gray-300"
            >
              Exit
            </button>
          )}
        </div>
      </form>

      <PaymentLinkChannelModal
        open={Boolean(linkRequest)}
        memberUserId={purchase.userId}
        memberName={purchase.memberName}
        amountEur={linkRequest?.amountEur ?? 0}
        onClose={() => setLinkRequest(null)}
        sendLink={sendPaymentLink}
        onSent={(notice) => {
          setLinkRequest(null);
          window.alert(notice);
          onCancel?.();
        }}
      />

      {showTaxDocument && (
        <TaxDocumentModal
          open={taxModalOpen}
          memberName={purchase.memberName}
          defaultCausal={description}
          defaultTotal={paidAmount}
          defaultPaid={paidAmount}
          defaultResidual={overallNewRest}
          initial={
            taxDocument
              ? {
                  ...taxDocument,
                  // Always sync receipt Total / Paid to current Amount paid when opening.
                  total: paidAmount,
                  paid: paidAmount,
                  residualTotal: overallNewRest,
                }
              : isMemberCreditPayment
                ? {
                    documentType: SIGNED_RECEIPT_DOCUMENT_TYPE,
                    heading: "",
                  }
                : undefined
          }
          hideMemberName={notEnterCustData}
          onClose={() => setTaxModalOpen(false)}
          onSave={(values) => {
            setTaxDocument(values);
            setTaxDoc(true);
          }}
        />
      )}

      {isExpensePayment && invoicePreviewOpen && purchase.expenseInvoice && (
        <div
          className="fixed inset-0 z-[130] flex items-center justify-center bg-black/80 p-4"
          role="dialog"
          aria-modal="true"
          aria-label={`Invoice picture: ${purchase.expenseInvoice.name}`}
          onClick={() => setInvoicePreviewOpen(false)}
        >
          <button
            type="button"
            onClick={() => setInvoicePreviewOpen(false)}
            className="absolute right-5 top-5 rounded-full bg-white/90 p-2 text-gray-900 hover:bg-white"
            aria-label="Close invoice preview"
          >
            <X className="h-6 w-6" />
          </button>
          {isInvoicePdf ? (
            <iframe
              src={purchase.expenseInvoice.url}
              title={`PDF preview: ${purchase.expenseInvoice.name}`}
              className="h-[90vh] w-[90vw] max-w-5xl rounded bg-white"
              onClick={(event) => event.stopPropagation()}
            />
          ) : (
            <Image
              src={purchase.expenseInvoice.url}
              alt={`Invoice: ${purchase.expenseInvoice.name}`}
              width={1600}
              height={1200}
              unoptimized
              className="max-h-[90vh] w-auto max-w-[95vw] object-contain"
              onClick={(event) => event.stopPropagation()}
            />
          )}
        </div>
      )}

      {modifyOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <form
            onSubmit={handleSaveModifyInstallment}
            className="bg-white rounded-lg shadow-lg w-full max-w-md p-5 space-y-3 text-sm"
          >
            <h3 className="text-lg font-medium text-gray-900">
              Modify deadline
            </h3>
            {modifyError ? (
              <p className="text-red-600 text-xs">{modifyError}</p>
            ) : null}
            <label className="block">
              <span className="text-gray-600">Deadline</span>
              <input
                type="number"
                step="0.01"
                min={
                  (Number(modifyForm.paid) || 0) +
                  (procedureType === PROCEDURE_TYPE_CODES.EXPENSE ? 0.01 : 0)
                }
                className={`mt-1 ${procedureInputClass}`}
                value={modifyForm.balance}
                onChange={(e) =>
                  setModifyForm((f) => ({ ...f, balance: e.target.value }))
                }
                required
              />
            </label>
            <label className="block">
              <span className="text-gray-600">Paid</span>
              <input
                type="number"
                step="0.01"
                className={`mt-1 ${procedureReadonlyInputClass}`}
                disabled
                value={modifyForm.paid}
              />
            </label>
            <label className="block">
              <span className="text-gray-600">Payment date</span>
              <input
                type="date"
                className={`mt-1 ${procedureReadonlyInputClass}`}
                disabled
                value={modifyForm.paymentDate}
              />
            </label>
            <label className="block">
              <span className="text-gray-600">Expiration date</span>
              <input
                type="date"
                className={`mt-1 ${procedureInputClass}`}
                style={{ backgroundColor: "#d3f07b" }}
                value={modifyForm.expireDate}
                onChange={(e) =>
                  setModifyForm((f) => ({ ...f, expireDate: e.target.value }))
                }
              />
            </label>
            <label className="block">
              <span className="text-gray-600">Description</span>
              <textarea
                className={`mt-1 ${procedureInputClass}`}
                rows={2}
                value={modifyForm.description}
                onChange={(e) =>
                  setModifyForm((f) => ({ ...f, description: e.target.value }))
                }
              />
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  setModifyOpen(false);
                  setModifyError("");
                }}
                className="px-4 py-2 bg-gray-200 rounded hover:bg-gray-300"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={modifySaving}
                className="px-4 py-2 bg-red-700 text-white rounded hover:bg-red-800 disabled:opacity-50"
              >
                {modifySaving ? "Saving..." : "Save"}
              </button>
            </div>
          </form>
        </div>
      )}

      {newFormOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void performNewInstallment();
            }}
            className="bg-white rounded-lg shadow-lg w-full max-w-md p-5 space-y-3 text-sm"
          >
            <h3 className="text-lg font-medium text-gray-900">
              {newAction === "add" ? "Add new deadline" : "Divide deadline"}
            </h3>
            <p className="text-xs text-gray-500">
              {newAction === "add"
                ? "A brand new, independent deadline — amount may exceed current rest; record total will increase by this value."
                : `Split this amount off the selected deadline's rest${
                    selectedDivideRow
                      ? ` (max ${formatEuro(selectedDivideRow.balance)})`
                      : ""
                  } into a new deadline — the total owed stays the same.`}
            </p>
            <label className="block">
              <span className="text-gray-600">Deadline</span>
              <input
                type="number"
                step="0.01"
                min="0.01"
                max={
                  newAction === "divide" && selectedDivideRow
                    ? selectedDivideRow.balance
                    : undefined
                }
                className={`mt-1 ${procedureInputClass}`}
                value={newForm.balance}
                onChange={(e) =>
                  setNewForm((f) => ({ ...f, balance: e.target.value }))
                }
                required
              />
            </label>
            <label className="block">
              <span className="text-gray-600">Expiration date</span>
              <input
                type="date"
                className={`mt-1 ${procedureInputClass}`}
                style={{ backgroundColor: "#d3f07b" }}
                value={newForm.expireDate}
                onChange={(e) =>
                  setNewForm((f) => ({ ...f, expireDate: e.target.value }))
                }
              />
            </label>
            <label className="block">
              <span className="text-gray-600">Description</span>
              <textarea
                className={`mt-1 ${procedureInputClass}`}
                rows={2}
                value={newForm.description}
                onChange={(e) =>
                  setNewForm((f) => ({ ...f, description: e.target.value }))
                }
              />
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setNewFormOpen(false)}
                className="px-4 py-2 bg-gray-200 rounded hover:bg-gray-300"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={newFormSaving}
                className="px-4 py-2 bg-red-700 text-white rounded hover:bg-red-800 disabled:opacity-50"
              >
                {newFormSaving ? "Saving..." : "Save"}
              </button>
            </div>
          </form>
        </div>
      )}

      <AdminPasswordConfirmModal
        isOpen={showAdminPasswordModal}
        onClose={() => {
          setShowAdminPasswordModal(false);
          setPendingAction(null);
        }}
        onVerified={(password) => {
          setVerifiedAdminPassword(password);
          setShowAdminPasswordModal(false);
          if (pendingAction === "delete") void performDeleteInstallment();
          if (pendingAction === "new") openNewFormAfterAdminAuth();
          if (pendingAction === "modify") {
            setModifyOpen(true);
          }
          setPendingAction(null);
        }}
      />
    </>
  );
}
