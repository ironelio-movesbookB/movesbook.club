import { randomUUID } from 'crypto';
import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { ProcedureService } from '@/lib/procedures/ProcedureService';
import { ensureDefaultInstallment } from '@/lib/procedures/installmentService';
import { PROCEDURE_TYPE_CODES } from '@/lib/procedures/types';
import { fetchProcedureCustomerOptions, fetchSingleUserOptions } from '@/lib/procedures/clubMembers';
import type { ShopWorkspace } from './auth';
import { personName } from './auth';
import {
  formatProductSectors,
  isHardwareProductSector,
  productInSector,
  productSectors,
  sellingArchiveSector,
  sellingPerformedBy,
} from './sectors';
import { nextSellingNumber } from './nextSellingNumber';
import { findPublicOrg, publicOrgCard } from '@/lib/club/publicOrg';
import { resolvePublicImageUrl } from '@/lib/profileImageUrl';
import { toMediaApiPath } from '@/lib/uploadMediaUrl';
import { createMemberOnlinePayment, type MemberOnlineProvider } from '@/lib/club/memberOnlinePayments';
import { memberGatewayReady } from '@/lib/club/memberPaymentMethods';
import { loadStoredMemberPaymentMethods } from '@/lib/club/memberPaymentMethodsStore';
import { getMemberPaymentMode } from '@/lib/payments/paymentSettings';
import {
  normalizePaymentTypeValue,
  payModeLabel,
  payModeTone,
  RECURRING_ONLY_PAY_MODES,
} from '@/lib/procedures/payModes';
import { ensurePaymentVerificationColumn, setPaymentToBeVerified } from '@/lib/procedures/paymentVerification';
import { sendIonosEmail } from '@/lib/ionosEmail';
import { invoiceMailCopy } from '@/lib/procedures/invoiceMailI18n';
import { resolveInvoiceSenderLanguage } from '@/lib/procedures/receiptPdfMail';

export type ShopHeaderMode = 'logo' | 'banner';

export function shopHeaderMode(value: unknown): ShopHeaderMode {
  return value === 'banner' ? 'banner' : 'logo';
}

export type ShopPaymentMethod = 'onsite' | 'bank_transfer' | 'online';

/** The club's own card or PayPal account, when one is connected for the current site mode. */
async function shopOnlineProvider(workspaceId: string): Promise<MemberOnlineProvider | null> {
  const stored = await loadStoredMemberPaymentMethods(workspaceId);
  const siteMode = await getMemberPaymentMode();
  if (memberGatewayReady(stored, 'stripe', siteMode)) return 'stripe';
  if (memberGatewayReady(stored, 'paypal', siteMode)) return 'paypal';
  return null;
}

export async function shopOnlinePaymentReady(workspaceId: string): Promise<boolean> {
  return Boolean(await shopOnlineProvider(workspaceId).catch(() => null));
}

/** Without any method switched on the shop would take no orders, so paying on site stays available. */
function shopPaymentMethods(
  settings: { onsitePaymentEnabled: boolean; bankTransferEnabled: boolean; onlinePaymentEnabled: boolean },
  onlineReady: boolean,
) {
  const online = settings.onlinePaymentEnabled && onlineReady;
  const bankTransfer = settings.bankTransferEnabled;
  return { onsite: settings.onsitePaymentEnabled || (!online && !bankTransfer), bankTransfer, online };
}

export type ShopLineInput = { productId: string; quantity: number };

export type ShopBuyerInput = {
  memberUserId?: string | null;
  customerId?: string | null;
  firstName?: string;
  surname?: string;
  email?: string;
  phone?: string;
  taxCode?: string;
  paid?: boolean;
};

const procedureService = new ProcedureService();

function money(value: Prisma.Decimal | number | string | null | undefined) {
  const n = Number(value ?? 0);
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : 0;
}

function slugify(value: string) {
  const base = value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return base || 'shop';
}

function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

type SaleStatus = 'PENDING' | 'COMPLETED' | 'CANCELLED';

function statusOut(status: SaleStatus): 'pending' | 'completed' | 'cancelled' {
  if (status === 'COMPLETED') return 'completed';
  if (status === 'CANCELLED') return 'cancelled';
  return 'pending';
}

function statusIn(status: string): SaleStatus {
  if (status === 'completed' || status === 'COMPLETED') return 'COMPLETED';
  if (status === 'cancelled' || status === 'CANCELLED') return 'CANCELLED';
  return 'PENDING';
}

let shopProductExtraColumnsReady: Promise<void> | null = null;

/** Ensure hardware product columns exist when Prisma push has not run yet. */
export function ensureShopProductExtraColumns(): Promise<void> {
  shopProductExtraColumnsReady ??= (async () => {
    const needed = [
      { name: 'uponRequest', sql: 'ADD COLUMN `uponRequest` BOOLEAN NOT NULL DEFAULT false' },
      { name: 'infoLink', sql: 'ADD COLUMN `infoLink` VARCHAR(500) NULL' },
      {
        name: 'movesbookCompatible',
        sql: "ADD COLUMN `movesbookCompatible` VARCHAR(32) NOT NULL DEFAULT ''",
      },
    ] as const;
    for (const col of needed) {
      const rows = await prisma.$queryRawUnsafe<{ n: bigint | number }[]>(
        `SELECT COUNT(*) AS n FROM information_schema.COLUMNS
         WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'shop_products' AND COLUMN_NAME = ?`,
        col.name,
      );
      if (Number(rows[0]?.n ?? 0) === 0) {
        await prisma.$executeRawUnsafe(`ALTER TABLE \`shop_products\` ${col.sql}`);
      }
    }
    // Hardware can combine "ID cards,ID readers,Other Devices" (> 32 chars).
    const sectorCol = await prisma.$queryRawUnsafe<{ CHARACTER_MAXIMUM_LENGTH: number | null }[]>(
      `SELECT CHARACTER_MAXIMUM_LENGTH FROM information_schema.COLUMNS
       WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'shop_products' AND COLUMN_NAME = 'sector'`,
    );
    const sectorLen = Number(sectorCol[0]?.CHARACTER_MAXIMUM_LENGTH ?? 0);
    if (sectorLen > 0 && sectorLen < 96) {
      await prisma.$executeRawUnsafe(
        `ALTER TABLE \`shop_products\` MODIFY COLUMN \`sector\` VARCHAR(96) NOT NULL DEFAULT 'Shop'`,
      );
    }
  })().catch((error) => {
    shopProductExtraColumnsReady = null;
    throw error;
  });
  return shopProductExtraColumnsReady;
}

function movesbookCompatibleOf(value: unknown): '' | 'compatible' | 'not_yet' {
  const raw = String(value ?? '').trim().toLowerCase();
  if (raw === 'compatible' || raw === 'yes' || raw === 'true' || raw === '1') return 'compatible';
  if (raw === 'not_yet' || raw === 'not-yet' || raw === 'no' || raw === 'false') return 'not_yet';
  return '';
}

export function productDto(row: {
  id: string;
  workspaceId: string;
  name: string;
  description: string;
  price: Prisma.Decimal;
  vatRate: Prisma.Decimal;
  quantity: number;
  uponRequest?: boolean | null;
  infoLink?: string | null;
  movesbookCompatible?: string | null;
  imageUrl: string | null;
  isVisible: boolean;
  hideFromShop: boolean;
  allowMultipleUnits: boolean;
  allowNonMembers: boolean;
  sector?: string | null;
  createdAt: Date;
  updatedAt: Date;
}) {
  return {
    id: row.id,
    clubId: row.workspaceId,
    name: row.name,
    description: row.description,
    price: money(row.price),
    vatRate: money(row.vatRate),
    quantity: row.quantity,
    uponRequest: Boolean(row.uponRequest),
    infoLink: row.infoLink?.trim() || '',
    movesbookCompatible: movesbookCompatibleOf(row.movesbookCompatible),
    imageUrl: row.imageUrl ?? '',
    isVisible: row.isVisible,
    hideFromShop: row.hideFromShop,
    allowMultipleUnits: row.allowMultipleUnits,
    allowNonMembers: row.allowNonMembers,
    sector: row.sector || 'Shop',
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

type SaleItem = {
  productId: string | null;
  name: string;
  unitPrice: number;
  quantity: number;
};

type SaleRow = {
  id: string;
  orderNumber: string;
  workspaceId: string;
  customerId: string | null;
  memberUserId: string | null;
  customerName: string;
  customerEmail: string;
  status: SaleStatus;
  paid: boolean;
  paidAmount: number;
  restAmount: number;
  paymentMethod: string;
  source: string;
  sector: string;
  operatorName: string;
  subtotal: number;
  discount: number;
  procedureRecordId: string | null;
  receiptNumber: string | null;
  invoiceNumber: string | null;
  createdAt: Date;
  items: SaleItem[];
  customer: SaleParty;
};

type SaleParty = {
  firstName: string;
  surname: string;
  email: string;
  phone: string;
  taxCode: string;
  address: string;
  city: string;
  province: string;
  postalCode: string;
  dateOfBirth: string;
  photoUrl: string;
};

export function orderDto(
  row: SaleRow,
  shop?: { slug: string; name: string } | null,
) {
  const subtotal = money(row.subtotal);
  const discount = money(row.discount);
  const productCount = row.items.reduce((sum, item) => sum + item.quantity, 0);
  return {
    id: row.id,
    orderNumber: row.orderNumber,
    clubId: row.workspaceId,
    clubSlug: shop?.slug ?? '',
    clubName: shop?.name ?? '',
    customerId: row.customerId,
    memberUserId: row.memberUserId,
    customerName: row.customerName,
    customerEmail: row.customerEmail,
    items: row.items.map((item) => ({
      productId: item.productId ?? '',
      name: item.name,
      price: money(item.unitPrice),
      quantity: item.quantity,
      // Filled in listOrders from shop_products (order metadata does not store imageUrl).
      imageUrl: '',
    })),
    subtotal,
    discount,
    total: money(subtotal - discount),
    paidAmount: money(row.paidAmount),
    restAmount: money(row.restAmount),
    productCount,
    firstProduct: row.items[0]?.name || '-',
    performedBy: sellingPerformedBy(row.source),
    sector: sellingArchiveSector(row.source, row.sector),
    operatorName: sellingPerformedBy(row.source) === 'Member' ? '-' : row.operatorName || '-',
    status: statusOut(row.status),
    paid: row.paid,
    paymentStatus: row.paid ? 'paid' : 'unpaid',
    paymentMethod: row.paymentMethod,
    source: row.source,
    procedureRecordId: row.procedureRecordId,
    receiptNumber: row.receiptNumber,
    invoiceNumber: row.invoiceNumber,
    orderDate: row.createdAt.toISOString().slice(0, 10),
    customer: row.customer
      ? {
          firstName: row.customer.firstName,
          surname: row.customer.surname,
          email: row.customer.email,
          phone: row.customer.phone,
          taxCode: row.customer.taxCode,
          address: row.customer.address,
          city: row.customer.city,
          province: row.customer.province,
          postalCode: row.customer.postalCode,
          dateOfBirth: row.customer.dateOfBirth,
          photoUrl: row.customer.photoUrl,
        }
      : null,
    createdAt: row.createdAt.toISOString(),
  };
}

export async function ensureShopSettings(workspace: ShopWorkspace) {
  const existing = await prisma.shopSettings.findUnique({
    where: {
      workspaceKind_workspaceId: {
        workspaceKind: workspace.kind,
        workspaceId: workspace.id,
      },
    },
  });
  if (existing) return existing;

  let slug = slugify(workspace.name);
  for (let n = 0; n < 20; n += 1) {
    const candidate = n === 0 ? slug : `${slug}-${n + 1}`;
    const taken = await prisma.shopSettings.findUnique({ where: { slug: candidate } });
    if (!taken) {
      slug = candidate;
      break;
    }
  }

  return prisma.shopSettings.create({
    data: {
      workspaceKind: workspace.kind,
      workspaceId: workspace.id,
      slug,
      displayName: workspace.name,
      shopDescription: '',
      shopActive: true,
    },
  });
}

export function settingsDto(
  row: Awaited<ReturnType<typeof ensureShopSettings>>,
  workspace: ShopWorkspace,
) {
  return {
    clubId: workspace.id,
    shopName: row.displayName?.trim() || workspace.name,
    shopDescription: row.shopDescription ?? '',
    shopActive: row.shopActive,
    orderEmailsEnabled: row.orderEmailsEnabled,
    headerMode: shopHeaderMode(row.headerMode),
    onsitePaymentEnabled: row.onsitePaymentEnabled,
    bankTransferEnabled: row.bankTransferEnabled,
    bankTransferDetails: row.bankTransferDetails ?? '',
    onlinePaymentEnabled: row.onlinePaymentEnabled,
    shopAlert: row.shopAlert ?? '',
    afterSalesInfo: row.afterSalesInfo ?? '',
    slug: row.slug,
    publicPath: `/our-shop/shop/${row.slug}`,
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function listProducts(workspace: ShopWorkspace) {
  await ensureShopProductExtraColumns();
  const rows = await prisma.shopProduct.findMany({
    where: { workspaceKind: workspace.kind, workspaceId: workspace.id },
    orderBy: { name: 'asc' },
  });
  return rows.map(productDto);
}

export async function findProduct(workspace: ShopWorkspace, id: string) {
  return prisma.shopProduct.findFirst({
    where: { id, workspaceKind: workspace.kind, workspaceId: workspace.id },
  });
}

export async function saveProduct(
  workspace: ShopWorkspace,
  input: {
    id?: string;
    name: string;
    description?: string;
    price: number;
    vatRate: number;
    quantity: number;
    uponRequest?: boolean;
    infoLink?: string;
    movesbookCompatible?: string;
    imageUrl?: string;
    isVisible?: boolean;
    hideFromShop?: boolean;
    allowMultipleUnits?: boolean;
    allowNonMembers?: boolean;
    sector?: string;
  },
) {
  await ensureShopProductExtraColumns();
  const hideFromShop = input.hideFromShop ?? input.isVisible === false;
  const uponRequest = Boolean(input.uponRequest);
  const data = {
    name: input.name.trim(),
    description: (input.description ?? '').trim(),
    price: money(input.price),
    vatRate: money(input.vatRate),
    quantity: uponRequest ? 0 : Math.max(0, Math.floor(input.quantity)),
    uponRequest,
    infoLink: input.infoLink?.trim() || null,
    movesbookCompatible: movesbookCompatibleOf(input.movesbookCompatible),
    imageUrl: input.imageUrl?.trim() || null,
    hideFromShop,
    isVisible: !hideFromShop,
    allowMultipleUnits: input.allowMultipleUnits ?? true,
    allowNonMembers: input.allowNonMembers ?? true,
    sector: formatProductSectors(input.sector),
  };
  if (!data.name) throw new Error('Enter a product name.');

  if (input.id) {
    const existing = await prisma.shopProduct.findFirst({
      where: { id: input.id, workspaceKind: workspace.kind, workspaceId: workspace.id },
    });
    if (!existing) throw new Error('This product could not be found.');
    const saved = await prisma.shopProduct.update({ where: { id: existing.id }, data });
    return productDto(saved);
  }

  const saved = await prisma.shopProduct.create({
    data: { ...data, workspaceKind: workspace.kind, workspaceId: workspace.id },
  });
  return productDto(saved);
}

export async function duplicateProduct(workspace: ShopWorkspace, id: string) {
  await ensureShopProductExtraColumns();
  const existing = await prisma.shopProduct.findFirst({
    where: { id, workspaceKind: workspace.kind, workspaceId: workspace.id },
  });
  if (!existing) throw new Error('This product could not be found.');
  const saved = await prisma.shopProduct.create({
    data: {
      workspaceKind: workspace.kind,
      workspaceId: workspace.id,
      name: `${existing.name} (copy)`.slice(0, 200),
      description: existing.description,
      price: existing.price,
      vatRate: existing.vatRate,
      quantity: existing.quantity,
      uponRequest: existing.uponRequest,
      infoLink: existing.infoLink,
      movesbookCompatible: existing.movesbookCompatible,
      imageUrl: existing.imageUrl,
      isVisible: existing.isVisible,
      hideFromShop: existing.hideFromShop,
      allowMultipleUnits: existing.allowMultipleUnits,
      allowNonMembers: existing.allowNonMembers,
      sector: existing.sector,
    },
  });
  return productDto(saved);
}

export async function deleteProduct(workspace: ShopWorkspace, id: string) {
  const existing = await prisma.shopProduct.findFirst({
    where: { id, workspaceKind: workspace.kind, workspaceId: workspace.id },
  });
  if (!existing) throw new Error('This product could not be found.');
  await prisma.shopProduct.delete({ where: { id: existing.id } });
}

async function nextOrderNumber(workspace: ShopWorkspace) {
  const procedureType = await procedureService.getProcedureTypeByCode(PROCEDURE_TYPE_CODES.PRODUCT_SALE);
  return nextSellingNumber(workspace.id, procedureType?.id);
}

function extractTaxCodes(raw: string | null | undefined) {
  if (!raw) return [];
  const found: string[] = [];
  const walk = (value: unknown) => {
    if (!value || typeof value !== 'object') return;
    if (Array.isArray(value)) {
      value.forEach(walk);
      return;
    }
    for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
      if (typeof child === 'string' && /fiscal|tax.?code|codice/i.test(key) && child.trim()) {
        found.push(child.trim());
      } else if (child && typeof child === 'object') {
        walk(child);
      }
    }
  };
  try {
    walk(JSON.parse(raw));
  } catch {
    return [];
  }
  return found;
}

function normalizeTaxCode(value: string) {
  return value.trim().toLowerCase().replace(/\s+/g, '');
}

type OwnerExtrasBundle = { ownerJson: string; contactsJson: string };

async function ownerExtrasByUser(userIds: string[]) {
  if (!userIds.length) return new Map<string, OwnerExtrasBundle>();
  const extras = await prisma.userProfileExtras.findMany({
    where: { userId: { in: userIds } },
    select: { userId: true, ownerJson: true, contactsJson: true },
  });
  return new Map(
    extras.map((row) => [
      row.userId,
      { ownerJson: row.ownerJson, contactsJson: row.contactsJson },
    ]),
  );
}

function ownerJsonOf(extras: OwnerExtrasBundle | undefined) {
  return extras?.ownerJson ?? '';
}

function phoneFromContactsJson(raw: string | null | undefined) {
  try {
    const parsed = JSON.parse(String(raw || '{}')) as Record<string, unknown>;
    const prefix = typeof parsed.phonePrefix === 'string' ? parsed.phonePrefix.trim() : '';
    const number = typeof parsed.phoneNumber === 'string' ? parsed.phoneNumber.trim() : '';
    if (!number) return '';
    return prefix ? `${prefix} ${number}`.trim() : number;
  } catch {
    return '';
  }
}

function formatBirthdate(value: Date | string | null | undefined) {
  if (!value) return '';
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toISOString().slice(0, 10);
}

async function ownerTaxCodesByUser(userIds: string[]) {
  const extras = await ownerExtrasByUser(userIds);
  return new Map(
    [...extras.entries()].map(([userId, bundle]) => [
      userId,
      extractTaxCodes(bundle.ownerJson).map(normalizeTaxCode),
    ]),
  );
}

export type RecognizedShopMember = {
  userId: string;
  name: string;
  firstName: string;
  surname: string;
  email: string;
  photoUrl: string | null;
  memberType: string;
  taxCode: string;
  phone?: string;
  residenceAddress?: string;
  city?: string;
  province?: string;
  cap?: string;
  dateOfBirth?: string;
};

function contactFromOwnerJson(raw: string | null | undefined) {
  try {
    const parsed = JSON.parse(String(raw || '{}')) as Record<string, unknown>;
    const address =
      parsed.address && typeof parsed.address === 'object' && !Array.isArray(parsed.address)
        ? (parsed.address as Record<string, unknown>)
        : {};
    const personal =
      parsed.personal && typeof parsed.personal === 'object' && !Array.isArray(parsed.personal)
        ? (parsed.personal as Record<string, unknown>)
        : {};
    const login =
      parsed.login && typeof parsed.login === 'object' && !Array.isArray(parsed.login)
        ? (parsed.login as Record<string, unknown>)
        : {};
    const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '');
    return {
      firstName: text(login.firstName),
      surname: text(login.lastName),
      email: text(login.email),
      phone: text(address.mobile1) || text(address.phone) || text(address.mobile2),
      residenceAddress: text(address.address),
      city: text(address.city),
      province: text(address.province),
      cap: text(address.zipCode),
      dateOfBirth: text(personal.dateOfBirth),
      photoUrl: text(parsed.photoUrl),
    };
  } catch {
    return {
      firstName: '',
      surname: '',
      email: '',
      phone: '',
      residenceAddress: '',
      city: '',
      province: '',
      cap: '',
      dateOfBirth: '',
      photoUrl: '',
    };
  }
}

function memberTypeFromRole(role: string | null | undefined) {
  const value = String(role ?? '').trim();
  return value || 'Member';
}

export async function findMemberByTaxCode(
  workspace: ShopWorkspace,
  taxCode: string,
): Promise<RecognizedShopMember | null> {
  const needle = normalizeTaxCode(taxCode);
  if (!needle) return null;

  if (workspace.kind === 'club') {
    const members = await prisma.clubMember.findMany({
      where: { clubId: workspace.id },
      include: {
        member: {
          select: {
            id: true,
            email: true,
            name: true,
            firstName: true,
            surname: true,
            image: true,
            birthdate: true,
          },
        },
        profile: { select: { profileJson: true } },
      },
      take: 2000,
    });
    const extrasByUser = await ownerExtrasByUser(members.map((row) => row.member.id));
    for (const row of members) {
      const extras = extrasByUser.get(row.member.id);
      const owner = contactFromOwnerJson(ownerJsonOf(extras));
      const codes = [
        ...extractTaxCodes(row.profile?.profileJson).map(normalizeTaxCode),
        ...extractTaxCodes(ownerJsonOf(extras)).map(normalizeTaxCode),
      ];
      if (codes.includes(needle)) {
        return {
          userId: row.member.id,
          name: personName(row.member),
          firstName:
            row.member.firstName?.trim() ||
            owner.firstName ||
            personName(row.member).split(/\s+/)[0] ||
            '',
          surname:
            row.member.surname?.trim() ||
            owner.surname ||
            personName(row.member).split(/\s+/).slice(1).join(' ') ||
            '',
          email: row.member.email || owner.email,
          photoUrl:
            resolvePublicImageUrl(row.member.image) ||
            resolvePublicImageUrl(owner.photoUrl) ||
            null,
          memberType: memberTypeFromRole(row.role),
          taxCode: needle,
          phone: owner.phone || phoneFromContactsJson(extras?.contactsJson),
          residenceAddress: owner.residenceAddress,
          city: owner.city,
          province: owner.province,
          cap: owner.cap,
          dateOfBirth: owner.dateOfBirth || formatBirthdate(row.member.birthdate),
        };
      }
    }
    return null;
  }

  const members = await prisma.teamMember.findMany({
    where: { teamId: workspace.id },
    include: {
      athlete: {
        select: {
          id: true,
          email: true,
          name: true,
          firstName: true,
          surname: true,
          image: true,
          birthdate: true,
        },
      },
      profile: { select: { profileJson: true } },
    },
    take: 2000,
  });
  const extrasByUser = await ownerExtrasByUser(members.map((row) => row.athlete.id));
  for (const row of members) {
    const extras = extrasByUser.get(row.athlete.id);
    const owner = contactFromOwnerJson(ownerJsonOf(extras));
    const codes = [
      ...extractTaxCodes(row.profile?.profileJson).map(normalizeTaxCode),
      ...extractTaxCodes(ownerJsonOf(extras)).map(normalizeTaxCode),
    ];
    if (codes.includes(needle)) {
      return {
        userId: row.athlete.id,
        name: personName(row.athlete),
        firstName:
          row.athlete.firstName?.trim() ||
          owner.firstName ||
          personName(row.athlete).split(/\s+/)[0] ||
          '',
        surname:
          row.athlete.surname?.trim() ||
          owner.surname ||
          personName(row.athlete).split(/\s+/).slice(1).join(' ') ||
          '',
        email: row.athlete.email || owner.email,
        photoUrl:
          resolvePublicImageUrl(row.athlete.image) ||
          resolvePublicImageUrl(owner.photoUrl) ||
          null,
        memberType: memberTypeFromRole(row.role),
        taxCode: needle,
        phone: owner.phone || phoneFromContactsJson(extras?.contactsJson),
        residenceAddress: owner.residenceAddress,
        city: owner.city,
        province: owner.province,
        cap: owner.cap,
        dateOfBirth: owner.dateOfBirth || formatBirthdate(row.athlete.birthdate),
      };
    }
  }
  return null;
}

async function publicShopWorkspace(slug: string): Promise<ShopWorkspace | null> {
  const settings = await prisma.shopSettings.findUnique({ where: { slug } });
  if (!settings || !settings.shopActive) return null;
  const org = await loadOrg(settings.workspaceKind, settings.workspaceId);
  if (!org) return null;
  return {
    userId: org.adminId,
    userType: settings.workspaceKind === 'team' ? 'TEAM' : 'CLUB',
    kind: settings.workspaceKind === 'team' ? 'team' : 'club',
    id: org.id,
    name: org.name,
    adminId: org.adminId,
    canManage: true,
  };
}

function recognizedFromUser(args: {
  user: {
    id: string;
    email: string;
    name: string | null;
    firstName: string | null;
    surname: string | null;
    image: string | null;
    birthdate?: Date | string | null;
  };
  role: string | null | undefined;
  ownerJson: string | null | undefined;
  contactsJson?: string | null | undefined;
  profileJson: string | null | undefined;
}): RecognizedShopMember {
  const owner = contactFromOwnerJson(args.ownerJson);
  const codes = [
    ...extractTaxCodes(args.profileJson).map(normalizeTaxCode),
    ...extractTaxCodes(args.ownerJson).map(normalizeTaxCode),
  ].filter(Boolean);
  return {
    userId: args.user.id,
    name: personName(args.user),
    firstName:
      args.user.firstName?.trim() ||
      owner.firstName ||
      personName(args.user).split(/\s+/)[0] ||
      '',
    surname:
      args.user.surname?.trim() ||
      owner.surname ||
      personName(args.user).split(/\s+/).slice(1).join(' ') ||
      '',
    email: args.user.email || owner.email,
    photoUrl:
      resolvePublicImageUrl(args.user.image) ||
      resolvePublicImageUrl(owner.photoUrl) ||
      null,
    memberType: memberTypeFromRole(args.role),
    taxCode: codes[0] || '',
    phone: owner.phone || phoneFromContactsJson(args.contactsJson),
    residenceAddress: owner.residenceAddress,
    city: owner.city,
    province: owner.province,
    cap: owner.cap,
    dateOfBirth: owner.dateOfBirth || formatBirthdate(args.user.birthdate),
  };
}

/** Public checkout: resolve username/email + password to a current shop member. */
export async function findMemberByCredentials(
  workspace: ShopWorkspace,
  username: string,
  password: string,
): Promise<RecognizedShopMember | null> {
  const ident = username.trim();
  const pass = String(password || '');
  if (!ident || !pass) return null;

  const { verifyPassword } = await import('@/lib/auth');
  const user = await prisma.user.findFirst({
    where: {
      OR: [{ email: ident }, { username: ident }, { name: ident }],
    },
    select: {
      id: true,
      email: true,
      name: true,
      firstName: true,
      surname: true,
      image: true,
      birthdate: true,
      password: true,
    },
  });
  if (!user?.password || !(await verifyPassword(pass, user.password))) return null;

  if (workspace.kind === 'club') {
    const row = await prisma.clubMember.findFirst({
      where: { clubId: workspace.id, memberId: user.id },
      include: { profile: { select: { profileJson: true } } },
    });
    if (!row) return null;
    const extras = (await ownerExtrasByUser([user.id])).get(user.id);
    return recognizedFromUser({
      user,
      role: row.role,
      ownerJson: extras?.ownerJson,
      contactsJson: extras?.contactsJson,
      profileJson: row.profile?.profileJson,
    });
  }

  const row = await prisma.teamMember.findFirst({
    where: { teamId: workspace.id, athleteId: user.id },
    include: { profile: { select: { profileJson: true } } },
  });
  if (!row) return null;
  const extras = (await ownerExtrasByUser([user.id])).get(user.id);
  return recognizedFromUser({
    user,
    role: row.role,
    ownerJson: extras?.ownerJson,
    contactsJson: extras?.contactsJson,
    profileJson: row.profile?.profileJson,
  });
}

/** Public checkout: resolve a tax code to the member card without placing an order. */
export async function recognizePublicShopMember(slug: string, taxCode: string) {
  const workspace = await publicShopWorkspace(slug);
  if (!workspace) return null;
  return findMemberByTaxCode(workspace, taxCode);
}

/** Public checkout: resolve username/password to the member card without placing an order. */
export async function recognizePublicShopMemberByCredentials(
  slug: string,
  username: string,
  password: string,
) {
  const workspace = await publicShopWorkspace(slug);
  if (!workspace) return null;
  return findMemberByCredentials(workspace, username, password);
}

async function customerNameOf(input: ShopBuyerInput, memberName?: string) {
  if (memberName) return memberName;
  const name = [input.firstName, input.surname].filter(Boolean).join(' ').trim();
  return name || 'Customer';
}

async function assertWorkspaceMember(workspace: ShopWorkspace, userId: string) {
  if (workspace.kind === 'club') {
    const row = await prisma.clubMember.findFirst({
      where: { clubId: workspace.id, memberId: userId },
      select: { id: true },
    });
    if (row) return;
    const options = await fetchProcedureCustomerOptions(workspace.id);
    if (!options.some((option) => option.id === userId)) {
      throw new Error('The selected member is not in this club.');
    }
    return;
  }
  const row = await prisma.teamMember.findFirst({
    where: { teamId: workspace.id, athleteId: userId },
    select: { id: true },
  });
  if (!row) throw new Error('The selected member is not in this team.');
}

async function resolveBuyer(workspace: ShopWorkspace, input: ShopBuyerInput) {
  if (input.memberUserId) {
    await assertWorkspaceMember(workspace, input.memberUserId);
    const user = await prisma.user.findUnique({
      where: { id: input.memberUserId },
      select: { id: true, email: true, name: true, firstName: true, surname: true },
    });
    if (!user) throw new Error('The selected member could not be found.');
    return {
      memberUserId: user.id,
      customerId: input.customerId ?? null,
      name: personName(user),
      email: user.email,
    };
  }

  const name = await customerNameOf(input);
  if (name === 'Customer' && !input.email && !input.taxCode) {
    throw new Error('Choose a member or enter their name.');
  }
  return {
    memberUserId: null,
    customerId: null,
    name,
    email: (input.email ?? '').trim(),
  };
}

async function pricedLines(workspace: ShopWorkspace, items: ShopLineInput[], nonMember: boolean) {
  if (!items.length) throw new Error('Add at least one product.');
  const ids = items.map((item) => item.productId);
  const products = await prisma.shopProduct.findMany({
    where: { id: { in: ids }, workspaceKind: workspace.kind, workspaceId: workspace.id },
  });
  const byId = new Map(products.map((product) => [product.id, product]));
  return items.map((item) => {
    const product = byId.get(item.productId);
    const quantity = Math.floor(Number(item.quantity));
    if (!product) throw new Error('One of the products is no longer available.');
    if (!Number.isInteger(quantity) || quantity < 1) throw new Error('Enter a valid quantity.');
    if (!product.allowMultipleUnits && quantity > 1) {
      throw new Error(`${product.name} can only be ordered one at a time.`);
    }
    if (nonMember && !product.allowNonMembers) {
      throw new Error(`${product.name} is available to members only.`);
    }
    if (product.quantity < quantity) {
      throw new Error(`${product.name} does not have enough stock.`);
    }
    return { product, quantity, unitPrice: money(product.price) };
  });
}

async function writeDeadline(
  workspace: ShopWorkspace,
  order: {
    id: string;
    orderNumber: string;
    customerEmail?: string;
    discount?: number;
    source?: string;
    paymentMethod?: string;
    customer?: Partial<SaleParty> | null;
  },
  memberUserId: string | null,
  customerName: string,
  total: number,
  lines: Awaited<ReturnType<typeof pricedLines>>,
) {
  const memberId = memberUserId || workspace.adminId;
  const productName = lines.map((line) => line.product.name).join(', ').slice(0, 180) || 'Shop';
  const sectorName = [...new Set(lines.flatMap((line) => productSectors(line.product.sector)))].join(' - ') || 'Shop';
  const id = randomUUID();
  const customer = order.customer
    ? {
        firstName: order.customer.firstName ?? '',
        surname: order.customer.surname ?? '',
        email: order.customer.email ?? order.customerEmail ?? '',
        phone: order.customer.phone ?? '',
        taxCode: order.customer.taxCode ?? '',
        address: order.customer.address ?? '',
        city: order.customer.city ?? '',
        province: order.customer.province ?? '',
        postalCode: order.customer.postalCode ?? '',
        dateOfBirth: order.customer.dateOfBirth ?? '',
        photoUrl: order.customer.photoUrl ?? '',
      }
    : null;
  const metadata = {
    productName,
    shopOrderId: id,
    sectorName,
    sector: sectorName,
    productCount: lines.reduce((sum, line) => sum + line.quantity, 0),
    products: lines.map((line) => ({
      productId: line.product.id,
      name: line.product.name,
      quantity: line.quantity,
      price: line.unitPrice,
    })),
    sellingNumber: order.orderNumber,
    customerName,
    customerEmail: order.customerEmail ?? '',
    discount: money(order.discount ?? 0),
    source: order.source ?? 'staff',
    paymentMethod: order.paymentMethod ?? 'pickup',
    ...(customer ? { customer } : {}),
    ...(memberUserId ? {} : { shopCustomerName: customerName }),
  };
  return writeDeadlineDirect(workspace, { ...order, id }, memberId, total, productName, metadata);
}

async function writeDeadlineDirect(
  workspace: ShopWorkspace,
  order: { id: string; orderNumber: string },
  memberId: string,
  total: number,
  productName: string,
  metadata: Record<string, unknown>,
) {
  const procedureType = await procedureService.getProcedureTypeByCode(PROCEDURE_TYPE_CODES.PRODUCT_SALE);
  if (!procedureType) return null;
  const totalAmount = money(total);
  const recordDate = new Date(`${todayIso()}T00:00:00.000Z`);
  try {
    const record = await prisma.procedureRecord.create({
      data: {
        id: order.id,
        procedureTypeId: procedureType.id,
        clubId: workspace.id,
        memberId,
        operatorId: workspace.userId || workspace.adminId,
        totalAmount,
        paidAmount: 0,
        balanceAmount: totalAmount,
        recordDate,
        dueDate: recordDate,
        notes: `Shop order ${order.orderNumber}`,
        metadata: metadata as Prisma.InputJsonValue,
        status: 'ACTIVE',
      },
    });
    return record.id;
  } catch (error) {
    console.error('Shop order was saved, but the deadline archive was not updated:', error);
    console.error('The selling could not be saved to the deadline archive:', error);
    return null;
  }
}

async function createOneOrder(
  workspace: ShopWorkspace,
  lines: Awaited<ReturnType<typeof pricedLines>>,
  buyer: Awaited<ReturnType<typeof resolveBuyer>>,
  options: {
    paid: boolean;
    source: string;
    paymentMethod: string;
    discount?: number;
    customer?: Partial<SaleParty> | null;
  },
) {
  const subtotal = money(lines.reduce((sum, line) => sum + line.unitPrice * line.quantity, 0));
  const discount = Math.min(subtotal, money(options.discount ?? 0));
  const total = money(subtotal - discount);
  const orderNumber = await nextOrderNumber(workspace);
  const customerParty: SaleParty = {
    firstName: options.customer?.firstName ?? '',
    surname: options.customer?.surname ?? '',
    email: options.customer?.email ?? buyer.email ?? '',
    phone: options.customer?.phone ?? '',
    taxCode: options.customer?.taxCode ?? '',
    address: options.customer?.address ?? '',
    city: options.customer?.city ?? '',
    province: options.customer?.province ?? '',
    postalCode: options.customer?.postalCode ?? '',
    dateOfBirth: options.customer?.dateOfBirth ?? '',
    photoUrl: options.customer?.photoUrl ?? '',
  };
  if (!customerParty.firstName && !customerParty.surname) {
    const parts = buyer.name.trim().split(/\s+/).filter(Boolean);
    customerParty.firstName = parts[0] || '';
    customerParty.surname = parts.slice(1).join(' ');
  }

  await prisma.$transaction(async (tx) => {
    for (const line of lines) {
      const updated = await tx.shopProduct.updateMany({
        where: { id: line.product.id, quantity: { gte: line.quantity } },
        data: { quantity: { decrement: line.quantity } },
      });
      if (updated.count !== 1) throw new Error(`${line.product.name} does not have enough stock.`);
    }
  });

  const procedureRecordId = await writeDeadline(
    workspace,
    {
      id: randomUUID(),
      orderNumber,
      customerEmail: buyer.email,
      discount,
      source: options.source,
      paymentMethod: options.paymentMethod,
      customer: customerParty,
    },
    buyer.memberUserId,
    buyer.name,
    total,
    lines,
  );
  if (!procedureRecordId) {
    for (const line of lines) {
      await prisma.shopProduct.update({
        where: { id: line.product.id },
        data: { quantity: { increment: line.quantity } },
      });
    }
    throw new Error('The selling could not be saved to the deadline archive.');
  }

  const sale: SaleRow = {
    id: procedureRecordId,
    orderNumber,
    workspaceId: workspace.id,
    customerId: null,
    memberUserId: buyer.memberUserId,
    customerName: buyer.name,
    customerEmail: buyer.email,
    status: 'PENDING',
    paid: false,
    paidAmount: 0,
    restAmount: total,
    paymentMethod: options.paymentMethod,
    source: options.source,
    sector: [...new Set(lines.flatMap((line) => productSectors(line.product.sector)))].join(' - ') || 'Shop',
    operatorName: '-',
    subtotal,
    discount,
    procedureRecordId,
    receiptNumber: null,
    invoiceNumber: null,
    createdAt: new Date(),
    items: lines.map((line) => ({
      productId: line.product.id,
      name: line.product.name,
      unitPrice: line.unitPrice,
      quantity: line.quantity,
    })),
    customer: customerParty,
  };
  return sale;
}

export async function createStaffOrders(
  workspace: ShopWorkspace,
  input: {
    items: ShopLineInput[];
    paid?: boolean;
    discount?: number;
    buyer?: ShopBuyerInput;
    buyers?: ShopBuyerInput[];
  },
) {
  const many = input.buyers && input.buyers.length > 0;
  const buyers = many ? input.buyers! : [input.buyer ?? {}];
  const stockCheck = await pricedLines(workspace, input.items, false);
  for (const line of stockCheck) {
    if (line.product.quantity < line.quantity * buyers.length) {
      throw new Error(`${line.product.name} does not have enough stock for every customer.`);
    }
  }
  const created = [];
  for (const buyerInput of buyers) {
    const buyer = await resolveBuyer(workspace, buyerInput);
    const lines = await pricedLines(workspace, input.items, !buyer.memberUserId);
    const order = await createOneOrder(workspace, lines, buyer, {
      paid: false,
      source: many ? 'multi' : 'staff',
      paymentMethod: 'pickup',
      discount: input.discount,
    });
    created.push(order);
  }
  const settings = await ensureShopSettings(workspace);
  return created.map((order) =>
    orderDto(order, { slug: settings.slug, name: settings.displayName || workspace.name }),
  );
}

export async function createPublicOrder(
  slug: string,
  input: {
    userType: 'affiliated' | 'non-affiliated';
    customerDetails: {
      taxCode?: string;
      surname?: string;
      name?: string;
      email?: string;
      telephone?: string;
      residenceAddress?: string;
      city?: string;
      province?: string;
      cap?: string;
      dateOfBirth?: string;
    };
    /** Affiliated checkout via username/password (re-checked on order). */
    credentials?: { username?: string; password?: string } | null;
    items: ShopLineInput[];
    paymentMethod?: ShopPaymentMethod;
  },
) {
  const settings = await prisma.shopSettings.findUnique({ where: { slug } });
  if (!settings || !settings.shopActive) throw new Error('This shop is currently closed.');
  const org = await loadOrg(settings.workspaceKind, settings.workspaceId);
  if (!org) throw new Error('This shop could not be found.');
  const paymentMethod = input.paymentMethod ?? 'onsite';
  const onlineProvider =
    paymentMethod === 'online' && settings.onlinePaymentEnabled
      ? await shopOnlineProvider(org.id).catch(() => null)
      : null;
  const allowed = shopPaymentMethods(settings, Boolean(onlineProvider));
  if (
    (paymentMethod === 'onsite' && !allowed.onsite) ||
    (paymentMethod === 'bank_transfer' && !allowed.bankTransfer) ||
    (paymentMethod === 'online' && !allowed.online)
  ) {
    throw new Error('This payment method is not available in this shop.');
  }
  const workspace: ShopWorkspace = {
    userId: org.adminId,
    userType: settings.workspaceKind === 'team' ? 'TEAM' : 'CLUB',
    kind: settings.workspaceKind === 'team' ? 'team' : 'club',
    id: org.id,
    name: org.name,
    adminId: org.adminId,
    canManage: true,
  };

  let buyer: Awaited<ReturnType<typeof resolveBuyer>>;
  let customer: Partial<SaleParty>;
  if (input.userType === 'affiliated') {
    const username = input.credentials?.username?.trim() ?? '';
    const password = input.credentials?.password ?? '';
    const taxCode = input.customerDetails.taxCode?.trim() ?? '';
    const member = username
      ? await findMemberByCredentials(workspace, username, password)
      : taxCode
        ? await findMemberByTaxCode(workspace, taxCode)
        : null;
    if (!member) {
      throw new Error(
        username
          ? 'Could not recognize this member with the username and password.'
          : taxCode
            ? 'No member matches this tax code.'
            : 'Recognize the affiliated member before placing the order.',
      );
    }
    buyer = { memberUserId: member.userId, customerId: null, name: member.name, email: member.email };
    customer = {
      firstName: input.customerDetails.name?.trim() || member.firstName,
      surname: input.customerDetails.surname?.trim() || member.surname,
      email: input.customerDetails.email?.trim() || member.email,
      phone: input.customerDetails.telephone?.trim() || '',
      taxCode: member.taxCode || taxCode,
      address: input.customerDetails.residenceAddress?.trim() || '',
      city: input.customerDetails.city?.trim() || '',
      province: input.customerDetails.province?.trim() || '',
      postalCode: input.customerDetails.cap?.trim() || '',
      dateOfBirth: input.customerDetails.dateOfBirth?.trim() || '',
      photoUrl: member.photoUrl || '',
    };
  } else {
    buyer = await resolveBuyer(workspace, {
      firstName: input.customerDetails.name,
      surname: input.customerDetails.surname,
      email: input.customerDetails.email,
      phone: input.customerDetails.telephone,
      taxCode: input.customerDetails.taxCode,
    });
    customer = {
      firstName: input.customerDetails.name?.trim() || '',
      surname: input.customerDetails.surname?.trim() || '',
      email: input.customerDetails.email?.trim() || '',
      phone: input.customerDetails.telephone?.trim() || '',
      taxCode: input.customerDetails.taxCode?.trim() || '',
      address: input.customerDetails.residenceAddress?.trim() || '',
      city: input.customerDetails.city?.trim() || '',
      province: input.customerDetails.province?.trim() || '',
      postalCode: input.customerDetails.cap?.trim() || '',
      dateOfBirth: input.customerDetails.dateOfBirth?.trim() || '',
      photoUrl: '',
    };
  }

  const lines = await pricedLines(workspace, input.items, input.userType !== 'affiliated');
  const order = await createOneOrder(workspace, lines, buyer, {
    paid: false,
    source: 'online',
    paymentMethod: paymentMethod === 'onsite' ? 'pickup' : paymentMethod,
    customer,
  });
  const shopName = settings.displayName || org.name;
  const total = money(order.subtotal - order.discount);

  let onlinePaymentId: string | null = null;
  if (onlineProvider && order.procedureRecordId && total > 0) {
    const description = `${shopName} order ${order.orderNumber}`.slice(0, 255);
    const link = await createMemberOnlinePayment({
      entityId: org.id,
      entityName: shopName,
      memberUserId: buyer.memberUserId || workspace.adminId,
      memberName: buyer.name,
      createdByUserId: workspace.adminId,
      provider: onlineProvider,
      amountEur: total,
      description,
      settlement: [
        {
          procedureType: PROCEDURE_TYPE_CODES.PRODUCT_SALE,
          recordId: order.procedureRecordId,
          amount: total,
          payMode: onlineProvider === 'paypal' ? 'paypal' : 'credit_card',
          operatorId: workspace.adminId,
          paymentDate: todayIso(),
          description,
        },
      ],
    });
    onlinePaymentId = link.id;
  }

  return {
    order: orderDto(order, { slug: settings.slug, name: shopName }),
    onlinePaymentId,
  };
}

async function loadOrg(kind: string, id: string) {
  if (kind === 'team') {
    return prisma.team.findUnique({
      where: { id },
      select: { id: true, name: true, adminId: true },
    });
  }
  return prisma.club.findUnique({
    where: { id },
    select: { id: true, name: true, adminId: true },
  });
}

async function viewerIsMember(kind: string, workspaceId: string, userId: string) {
  if (kind === 'team') {
    const [team, member] = await Promise.all([
      prisma.team.findUnique({ where: { id: workspaceId }, select: { adminId: true } }),
      prisma.teamMember.findFirst({
        where: { teamId: workspaceId, athleteId: userId },
        select: { id: true },
      }),
    ]);
    return team?.adminId === userId || Boolean(member);
  }
  const [club, staff, member] = await Promise.all([
    prisma.club.findUnique({ where: { id: workspaceId }, select: { adminId: true } }),
    prisma.clubStaff.findFirst({
      where: { clubId: workspaceId, userId },
      select: { id: true },
    }),
    prisma.clubMember.findFirst({
      where: { clubId: workspaceId, memberId: userId },
      select: { id: true },
    }),
  ]);
  return club?.adminId === userId || Boolean(staff) || Boolean(member);
}

export async function getPublicShop(
  slug: string,
  viewerUserId?: string | null,
  sectorFilter?: string | null,
) {
  const settings = await prisma.shopSettings.findUnique({ where: { slug } });
  if (!settings) return null;
  const org = await loadOrg(settings.workspaceKind, settings.workspaceId);
  if (!org) return null;
  const isMember = viewerUserId
    ? await viewerIsMember(settings.workspaceKind, settings.workspaceId, viewerUserId)
    : false;
  const products = await prisma.shopProduct.findMany({
    where: {
      workspaceKind: settings.workspaceKind,
      workspaceId: settings.workspaceId,
      isVisible: true,
      hideFromShop: false,
      quantity: { gt: 0 },
    },
    orderBy: { name: 'asc' },
  });
  const sector = String(sectorFilter ?? '').trim();
  const listed = sector
    ? products.filter((product) => productInSector(product.sector, sector))
    : products.filter((product) => !isHardwareProductSector(product.sector));
  const publicOrg = await findPublicOrg(org.id);
  const card = publicOrg ? publicOrgCard(publicOrg) : null;
  let bannerUrl = card?.bannerUrl ?? null;
  try {
    const rows = await prisma.$queryRawUnsafe<Array<{ cover_path: string | null }>>(
      `SELECT cover_path FROM org_websites WHERE workspace_id = ? LIMIT 1`,
      org.id,
    );
    const cover = rows[0]?.cover_path?.trim();
    if (cover) bannerUrl = toMediaApiPath(cover) || bannerUrl;
  } catch {
    /* Website cover table may not exist yet for every club. */
  }
  if (!bannerUrl && org.adminId) {
    const admin = await prisma.user
      .findUnique({ where: { id: org.adminId }, select: { profileBanner: true } })
      .catch(() => null);
    const profileBanner = admin?.profileBanner?.trim();
    if (profileBanner) {
      bannerUrl = resolvePublicImageUrl(profileBanner) || toMediaApiPath(profileBanner) || bannerUrl;
    }
  }
  return {
    club: {
      id: org.id,
      slug: settings.slug,
      name: settings.displayName?.trim() || org.name,
      description: settings.shopDescription ?? '',
      logoUrl: card?.logoUrl ?? null,
      bannerUrl,
      headerMode: shopHeaderMode(settings.headerMode),
    },
    alert: settings.shopAlert ?? '',
    afterSalesInfo: settings.afterSalesInfo ?? '',
    bankTransferDetails: settings.bankTransferEnabled ? settings.bankTransferDetails ?? '' : '',
    paymentMethods: shopPaymentMethods(
      settings,
      settings.onlinePaymentEnabled && Boolean(await shopOnlineProvider(org.id).catch(() => null)),
    ),
    shopActive: settings.shopActive,
    sector: sector || null,
    viewer: { isMember },
    products: listed.map(productDto),
  };
}

function metaOf(value: Prisma.JsonValue | null): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  return value as Record<string, unknown>;
}

function textOf(value: unknown) {
  return typeof value === 'string' ? value : '';
}

function partyOf(meta: Record<string, unknown>, fallbackName: string, fallbackEmail: string): SaleParty {
  const stored = meta.customer;
  const raw =
    stored && typeof stored === 'object' && !Array.isArray(stored)
      ? (stored as Record<string, unknown>)
      : null;
  const parts = fallbackName.trim().split(/\s+/).filter(Boolean);
  return {
    firstName: textOf(raw?.firstName) || (raw ? '' : parts[0] || ''),
    surname: textOf(raw?.surname) || (raw ? '' : parts.slice(1).join(' ')),
    email: textOf(raw?.email) || fallbackEmail,
    phone: textOf(raw?.phone),
    taxCode: textOf(raw?.taxCode),
    address: textOf(raw?.address),
    city: textOf(raw?.city),
    province: textOf(raw?.province),
    postalCode: textOf(raw?.postalCode),
    dateOfBirth: textOf(raw?.dateOfBirth),
    photoUrl: textOf(raw?.photoUrl),
  };
}

async function loadSales(workspace: ShopWorkspace): Promise<SaleRow[]> {
  const procedureType = await procedureService.getProcedureTypeByCode(PROCEDURE_TYPE_CODES.PRODUCT_SALE);
  if (!procedureType) return [];
  const records = await prisma.procedureRecord.findMany({
    where: { procedureTypeId: procedureType.id, clubId: workspace.id },
    orderBy: { createdAt: 'desc' },
    take: 500,
  });
  if (records.length === 0) return [];
  const memberIds = [...new Set(records.map((record) => record.memberId))];
  const operatorIds = [...new Set(records.map((record) => record.operatorId).filter(Boolean))];
  const peopleIds = [...new Set([...memberIds, ...operatorIds])];
  const [users, receipts] = await Promise.all([
    prisma.user.findMany({
      where: { id: { in: peopleIds } },
      select: { id: true, email: true, name: true, firstName: true, surname: true, image: true },
    }),
    prisma.procedureReceipt.findMany({
      where: { procedureRecordId: { in: records.map((record) => record.id) } },
      select: { procedureRecordId: true, documentType: true, documentNumber: true },
    }),
  ]);
  const usersById = new Map(users.map((user) => [user.id, user]));
  return records.map((record) => {
    const meta = metaOf(record.metadata);
    const products = Array.isArray(meta.products) ? meta.products : [];
    const items: SaleItem[] = products.flatMap((entry) => {
      if (!entry || typeof entry !== 'object') return [];
      const line = entry as Record<string, unknown>;
      const name = textOf(line.name);
      if (!name) return [];
      return [{
        productId: textOf(line.productId) || null,
        name,
        unitPrice: money(line.price as number),
        quantity: Math.max(0, Math.floor(Number(line.quantity) || 0)),
      }];
    });
    const discount = money(meta.discount as number);
    const subtotal = money(items.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0) || money(record.totalAmount) + discount);
    const settled = money(record.balanceAmount) <= 0 && money(record.paidAmount) > 0;
    const user = usersById.get(record.memberId);
    const operator = record.operatorId ? usersById.get(record.operatorId) : undefined;
    const guestName = textOf(meta.shopCustomerName) || textOf(meta.customerName);
    const ownMember = Boolean(user && user.id !== workspace.adminId);
    // Guest online orders park the row on the club admin; staff/member sales keep the real member id.
    const guestSale = Boolean(guestName) && !ownMember && textOf(meta.source) === 'online';
    const fallbackName = guestName || (user ? personName(user) : 'Customer');
    const fallbackEmail = textOf(meta.customerEmail) || user?.email || '';
    const party = partyOf(meta, fallbackName, fallbackEmail);
    if (!party.photoUrl && ownMember && user) {
      party.photoUrl = resolvePublicImageUrl(user.image) || '';
    }
    const editedName = meta.customer
      ? [party.surname, party.firstName].filter(Boolean).join(' ').trim()
      : '';
    const receipt = receipts.find((row) => row.procedureRecordId === record.id && row.documentType === 'Receipt');
    const invoice = receipts.find((row) => row.procedureRecordId === record.id && row.documentType === 'Invoice');
    return {
      id: record.id,
      orderNumber: textOf(meta.sellingNumber) || record.id.slice(-6),
      workspaceId: workspace.id,
      customerId: null,
      memberUserId: guestSale ? null : user?.id ?? null,
      customerName: editedName || fallbackName,
      customerEmail: party.email || fallbackEmail,
      status:
        record.status === 'DELETED'
          ? 'CANCELLED'
          : settled || textOf(meta.orderStatus) === 'completed'
            ? 'COMPLETED'
            : 'PENDING',
      paid: settled,
      paidAmount: money(record.paidAmount),
      restAmount: money(record.balanceAmount),
      paymentMethod: textOf(meta.paymentMethod) || 'pickup',
      source: textOf(meta.source) || 'staff',
      sector: textOf(meta.sector) || textOf(meta.sectorName) || 'Shop',
      operatorName: operator ? personName(operator) : '-',
      subtotal,
      discount,
      procedureRecordId: record.id,
      receiptNumber: receipt?.documentNumber ?? null,
      invoiceNumber: invoice?.documentNumber ?? (textOf(meta.invoiceNumber) || null),
      createdAt: record.createdAt,
      items,
      customer: party,
    };
  });
}

export async function listOrders(workspace: ShopWorkspace) {
  const settings = await ensureShopSettings(workspace);
  const rows = await loadSales(workspace);
  const productIds = [
    ...new Set(rows.flatMap((row) => row.items.map((item) => item.productId).filter(Boolean) as string[])),
  ];
  const productNames = [...new Set(rows.flatMap((row) => row.items.map((item) => item.name).filter(Boolean)))];
  const catalog =
    productIds.length || productNames.length
      ? await prisma.shopProduct.findMany({
          where: {
            workspaceId: workspace.id,
            OR: [
              ...(productIds.length ? [{ id: { in: productIds } }] : []),
              ...(productNames.length ? [{ name: { in: productNames } }] : []),
            ],
          },
          select: { id: true, name: true, imageUrl: true },
        })
      : [];
  const imageById = new Map(
    catalog.map((product) => [product.id, (product.imageUrl || '').trim()] as const),
  );
  const imageByName = new Map(
    catalog.map(
      (product) => [product.name.trim().toLowerCase(), (product.imageUrl || '').trim()] as const,
    ),
  );
  const shop = { slug: settings.slug, name: settings.displayName || workspace.name };
  return rows.map((row) => {
    const dto = orderDto(row, shop);
    return {
      ...dto,
      items: dto.items.map((item) => ({
        ...item,
        imageUrl:
          (item.productId && imageById.get(item.productId)) ||
          imageByName.get(String(item.name || '').trim().toLowerCase()) ||
          '',
      })),
    };
  });
}

export async function updateOrder(
  workspace: ShopWorkspace,
  orderId: string,
  input: {
    status?: string;
    paid?: boolean;
    discount?: number;
    paymentMethod?: string;
    items?: ShopLineInput[];
    customer?: {
      firstName?: string;
      surname?: string;
      email?: string;
      phone?: string;
      taxCode?: string;
      address?: string;
      city?: string;
      province?: string;
      postalCode?: string;
      dateOfBirth?: string;
    };
  },
) {
  const sales = await loadSales(workspace);
  const existing = sales.find((sale) => sale.id === orderId);
  if (!existing) throw new Error('This order could not be found.');

  const locked = existing.status === 'COMPLETED' || existing.status === 'CANCELLED';
  const status = input.status ? statusIn(input.status) : existing.status;
  if (existing.status === 'COMPLETED' && status !== 'COMPLETED') {
    throw new Error('A completed order can only change the email and the payment method.');
  }
  const discount = locked || input.discount == null ? money(existing.discount) : money(input.discount);
  let items = existing.items;

  if (!locked && input.items && input.items.length > 0) {
    items = await replaceOrderLines(workspace, existing, input.items);
  }

  // Rule 1: total after discount cannot be less than amount already paid.
  if (!locked && input.discount != null) {
    const nextSubtotal = money(
      (locked ? existing.items : items).reduce(
        (sum, item) => sum + item.unitPrice * item.quantity,
        0,
      ),
    );
    const nextTotal = money(nextSubtotal - discount);
    const alreadyPaid = money(existing.paidAmount);
    if (nextTotal + 0.005 < alreadyPaid) {
      throw new Error(
        `Discount too high: total cannot be less than the amount already paid (${alreadyPaid.toFixed(2)} €).`,
      );
    }
  }

  if (status === 'CANCELLED' && existing.status !== 'CANCELLED') {
    if (existing.paid) throw new Error('This selling is already paid. Use the payment archive to reverse it.');
    for (const item of items) {
      if (!item.productId) continue;
      await prisma.shopProduct.update({
        where: { id: item.productId },
        data: { quantity: { increment: item.quantity } },
      });
    }
    await prisma.procedureRecord.updateMany({
      where: { id: existing.id, clubId: workspace.id },
      data: { status: 'DELETED' },
    });
  } else if (existing.status !== 'CANCELLED') {
    const customer =
      locked && input.customer
        ? { ...existing.customer, email: input.customer.email ?? existing.customer.email }
        : input.customer;
    const customerName =
      customer && !locked
        ? [customer.surname, customer.firstName].filter(Boolean).join(' ').trim()
        : existing.customerName;
    await saveSaleDetails(workspace, existing, {
      items: locked ? existing.items : items,
      discount,
      customerName,
      customerEmail: customer?.email?.trim() ?? existing.customerEmail,
      paymentMethod: input.paymentMethod || existing.paymentMethod,
      customer,
      orderStatus: status === 'COMPLETED' ? 'completed' : 'pending',
    });
  }

  const settings = await ensureShopSettings(workspace);
  const updated = (await loadSales(workspace)).find((sale) => sale.id === orderId) ?? existing;
  return orderDto(updated, { slug: settings.slug, name: settings.displayName || workspace.name });
}

async function saveSaleDetails(
  workspace: ShopWorkspace,
  existing: SaleRow,
  patch: {
    items: SaleItem[];
    discount: number;
    customerName: string;
    customerEmail: string;
    paymentMethod: string;
    customer?: {
      firstName?: string;
      surname?: string;
      email?: string;
      phone?: string;
      taxCode?: string;
      address?: string;
      city?: string;
      province?: string;
      postalCode?: string;
      dateOfBirth?: string;
    };
    orderStatus: 'pending' | 'completed';
  },
) {
  const record = await prisma.procedureRecord.findFirst({
    where: { id: existing.id, clubId: workspace.id, status: 'ACTIVE' },
  });
  if (!record) return;
  const meta = metaOf(record.metadata);
  const subtotal = money(patch.items.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0));
  const total = money(subtotal - patch.discount);
  const alreadyPaid = money(record.paidAmount);
  const party = patch.customer
    ? {
        firstName: patch.customer.firstName?.trim() || '',
        surname: patch.customer.surname?.trim() || '',
        email: patch.customer.email?.trim() || patch.customerEmail,
        phone: patch.customer.phone?.trim() || '',
        taxCode: patch.customer.taxCode?.trim() || '',
        address: patch.customer.address?.trim() || '',
        city: patch.customer.city?.trim() || '',
        province: patch.customer.province?.trim() || '',
        postalCode: patch.customer.postalCode?.trim() || '',
        dateOfBirth: patch.customer.dateOfBirth?.trim() || '',
      }
    : null;
  const customerName =
    party && [party.surname, party.firstName].filter(Boolean).join(' ').trim()
      ? [party.surname, party.firstName].filter(Boolean).join(' ').trim()
      : patch.customerName;
  const balanceAmount = Math.max(0, money(total - alreadyPaid));
  await prisma.procedureRecord.update({
    where: { id: record.id },
    data: {
      totalAmount: total,
      balanceAmount,
      metadata: {
        ...meta,
        productName: patch.items.map((item) => item.name).join(', ').slice(0, 180) || 'Shop',
        productCount: patch.items.reduce((sum, item) => sum + item.quantity, 0),
        products: patch.items.map((item) => ({
          productId: item.productId,
          name: item.name,
          quantity: item.quantity,
          price: item.unitPrice,
        })),
        discount: patch.discount,
        customerName,
        customerEmail: party?.email || patch.customerEmail,
        paymentMethod: patch.paymentMethod,
        orderStatus: patch.orderStatus,
        ...(party ? { customer: party } : {}),
        ...(existing.memberUserId ? {} : { shopCustomerName: customerName }),
      } as Prisma.InputJsonValue,
    },
  });

  // Rule 2: keep deadline installment(s) on the new discounted total (do not treat a
  // discount as a payment — that would inflate "paid" and leave Cost stuck on the old total).
  await syncShopInstallmentsToTotal(record.id, total, alreadyPaid, balanceAmount);
}

/** Resize shop deadline rows to match record total/paid/rest after a discount or line edit. */
async function syncShopInstallmentsToTotal(
  recordId: string,
  total: number,
  alreadyPaid: number,
  balanceAmount: number,
) {
  const rows = await prisma.procedureInstallment.findMany({
    where: { procedureRecordId: recordId },
    orderBy: [
      { expireDate: 'asc' },
      { paymentDate: 'asc' },
      { createdAt: 'asc' },
    ],
  });
  if (rows.length === 0) {
    const record = await prisma.procedureRecord.findUnique({
      where: { id: recordId },
      select: { recordDate: true, dueDate: true },
    });
    if (!record) return;
    const paymentDate = record.recordDate.toISOString().slice(0, 10);
    await ensureDefaultInstallment(
      recordId,
      total,
      alreadyPaid,
      paymentDate,
      record.dueDate ? record.dueDate.toISOString().slice(0, 10) : paymentDate,
    );
    return;
  }

  if (rows.length === 1) {
    await prisma.procedureInstallment.update({
      where: { id: rows[0].id },
      data: {
        paid: alreadyPaid,
        balance: balanceAmount,
      },
    });
    return;
  }

  // Several deadlines: keep paid as-is on each row; shrink open balances oldest-first to the new rest.
  let remainingRest = balanceAmount;
  let remainingPaid = alreadyPaid;
  for (let i = 0; i < rows.length; i += 1) {
    const row = rows[i];
    const isLast = i === rows.length - 1;
    const rowPaid = money(row.paid as number);
    const nextPaid = isLast
      ? remainingPaid
      : Math.min(rowPaid, remainingPaid);
    const nextBalance = isLast
      ? remainingRest
      : Math.min(money(row.balance as number), remainingRest);
    remainingPaid = money(remainingPaid - nextPaid);
    remainingRest = money(remainingRest - nextBalance);
    if (
      Math.abs(rowPaid - nextPaid) > 0.005 ||
      Math.abs(money(row.balance as number) - nextBalance) > 0.005
    ) {
      await prisma.procedureInstallment.update({
        where: { id: row.id },
        data: { paid: nextPaid, balance: nextBalance },
      });
    }
  }
}

async function replaceOrderLines(
  workspace: ShopWorkspace,
  existing: { memberUserId: string | null; items: SaleItem[] },
  items: ShopLineInput[],
) {
  for (const item of existing.items) {
    if (!item.productId) continue;
    await prisma.shopProduct.update({
      where: { id: item.productId },
      data: { quantity: { increment: item.quantity } },
    });
  }
  try {
    const lines = await pricedLines(workspace, items, !existing.memberUserId);
    await prisma.$transaction(async (tx) => {
      for (const line of lines) {
        const updated = await tx.shopProduct.updateMany({
          where: { id: line.product.id, quantity: { gte: line.quantity } },
          data: { quantity: { decrement: line.quantity } },
        });
        if (updated.count !== 1) throw new Error(`${line.product.name} does not have enough stock.`);
      }
    });
    return lines.map((line) => ({
      productId: line.product.id,
      name: line.product.name,
      unitPrice: line.unitPrice,
      quantity: line.quantity,
    }));
  } catch (error) {
    for (const item of existing.items) {
      if (!item.productId) continue;
      await prisma.shopProduct.update({
        where: { id: item.productId },
        data: { quantity: { decrement: item.quantity } },
      });
    }
    throw error;
  }
}

export async function issueOrderDocument(
  workspace: ShopWorkspace,
  orderId: string,
  kind: 'receipt' | 'invoice',
) {
  const order = (await loadSales(workspace)).find((sale) => sale.id === orderId);
  if (!order) throw new Error('This order could not be found.');
  if (!order.paid) throw new Error('Pay this selling in the payment form before a receipt is issued.');
  const number = `${kind === 'invoice' ? 'INV' : 'REC'}-${order.orderNumber}`;
  if (order.procedureRecordId) {
    const existing = await prisma.procedureReceipt.findFirst({
      where: {
        procedureRecordId: order.procedureRecordId,
        documentType: kind === 'invoice' ? 'Invoice' : 'Receipt',
      },
    });
    if (!existing) {
      const payment = await prisma.procedurePayment.findFirst({
        where: { procedureRecordId: order.procedureRecordId },
        orderBy: { createdAt: 'desc' },
      });
      try {
        await prisma.procedureReceipt.create({
          data: {
            procedureRecordId: order.procedureRecordId,
            procedurePaymentId: payment?.id,
            clubId: workspace.id,
            memberId: order.memberUserId || workspace.adminId,
            operatorId: workspace.adminId,
            documentType: kind === 'invoice' ? 'Invoice' : 'Receipt',
            documentNumber: number,
            amount: money(order.subtotal) - money(order.discount),
            paymentAmount: money(order.subtotal) - money(order.discount),
            annotations: `Shop order ${order.orderNumber}`,
            serviceName: 'Shop',
            receiptDate: new Date(`${todayIso()}T00:00:00.000Z`),
          },
        });
      } catch (error) {
        console.error('Shop document number was saved, but the cash-desk receipt was not:', error);
      }
    }
  }

  const data = kind === 'invoice' ? { invoiceNumber: number } : { receiptNumber: number };
  return { documentNumber: number, documentType: kind };
}

/**
 * Pay ALL now: invoice + email immediately for desk methods paid on the spot
 * (Cash / Card=POS / Cheque). Red/blue methods never reach payOrderInFull.
 */
const INSTANT_INVOICE_PAY_MODES = ['cash', 'cheque', 'pos', 'credit_voucher'];

function escapeHtml(value: string) {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

async function orderRecipientEmail(order: SaleRow) {
  if (order.customerEmail.trim()) return order.customerEmail.trim();
  if (!order.memberUserId) return '';
  const user = await prisma.user.findUnique({ where: { id: order.memberUserId }, select: { email: true } });
  return user?.email?.trim() || '';
}

/** Creates the order invoice (once) and emails it. Returns the address used, or '' when there is none. */
async function sendOrderInvoice(workspace: ShopWorkspace, orderId: string, payMode: string) {
  const { documentNumber } = await issueOrderDocument(workspace, orderId, 'invoice');
  const order = (await loadSales(workspace)).find((sale) => sale.id === orderId);
  if (!order) return { invoiceNumber: documentNumber, emailedTo: '' };
  const to = await orderRecipientEmail(order);
  if (!to) return { invoiceNumber: documentNumber, emailedTo: '' };

  const settings = await ensureShopSettings(workspace);
  const seller = settings.displayName || workspace.name;
  const total = money(order.subtotal) - money(order.discount);
  const euro = (value: number) => `€${money(value).toFixed(2)}`;
  const lang = await resolveInvoiceSenderLanguage({
    operatorUserId: workspace.userId || workspace.adminId,
    clubId: workspace.id,
  });
  const t = invoiceMailCopy(lang);
  const invoiceLabel = t.localizeDocumentType('Invoice');
  const rows = order.items
    .map(
      (item) =>
        `<tr><td>${escapeHtml(item.name)}</td><td align="center">${item.quantity}</td><td align="right">${euro(item.unitPrice)}</td><td align="right">${euro(item.unitPrice * item.quantity)}</td></tr>`,
    )
    .join('');
  await sendIonosEmail({
    to,
    subject: t.invoiceFrom(documentNumber, seller),
    text: [
      `${invoiceLabel} ${documentNumber} - ${seller}`,
      `${t.order} ${order.orderNumber}, ${todayIso()}`,
      ...order.items.map((item) => `${item.name} x ${item.quantity}: ${euro(item.unitPrice * item.quantity)}`),
      money(order.discount) > 0 ? `${t.discount}: -${euro(order.discount)}` : '',
      `${t.totalPaid}: ${euro(total)} (${payModeLabel(payMode)})`,
    ]
      .filter(Boolean)
      .join('\n'),
    html: `<h2>${escapeHtml(t.invoiceTitle(documentNumber))}</h2>
<p><strong>${escapeHtml(seller)}</strong><br>${escapeHtml(t.order)} ${escapeHtml(order.orderNumber)} · ${todayIso()}<br>${escapeHtml(t.customer)}: ${escapeHtml(order.customerName)}</p>
<table cellpadding="6" cellspacing="0" border="1" style="border-collapse:collapse">
<tr><th align="left">${escapeHtml(t.product)}</th><th>${escapeHtml(t.qty)}</th><th align="right">${escapeHtml(t.unitPrice)}</th><th align="right">${escapeHtml(t.total)}</th></tr>
${rows}
</table>
${money(order.discount) > 0 ? `<p>${escapeHtml(t.discount)}: -${euro(order.discount)}</p>` : ''}
<p><strong>${escapeHtml(t.totalPaid)}: ${euro(total)}</strong> (${escapeHtml(payModeLabel(payMode))})</p>`,
  });
  return { invoiceNumber: documentNumber, emailedTo: to };
}

/**
 * Pays the whole rest of the order for black desk methods only (Cash / Cheque / POS…).
 * Red (PayPal, STRIPE, SATISPAY…) and blue (Bank transfer…) must use the send-link
 * module — payment is archived only after the member pays / is verified.
 */
export async function payOrderInFull(workspace: ShopWorkspace, orderId: string, paymentMethod: string) {
  const raw = paymentMethod.replace(/-/g, '_').trim();
  const payMode =
    raw === 'pay_with_link'
      ? 'pay_by_link'
      : raw === 'pos' || raw === 'credit_voucher' || raw === 'stripe'
        ? raw
        : normalizePaymentTypeValue(raw);
  if (!payMode) throw new Error('Select the payment method used before paying.');
  if (RECURRING_ONLY_PAY_MODES.includes(payMode as (typeof RECURRING_ONLY_PAY_MODES)[number])) {
    throw new Error(`${payModeLabel(payMode)} cannot be used to pay a purchase of products.`);
  }
  const tone = payModeTone(payMode);
  if (tone === 'link' || tone === 'external') {
    throw new Error(
      `${payModeLabel(payMode)} is a ${tone === 'link' ? 'red' : 'blue'} method. Use Pay ALL to open the send-link module — do not archive the payment until the member pays.`,
    );
  }
  const order = (await loadSales(workspace)).find((sale) => sale.id === orderId);
  if (!order) throw new Error('This order could not be found.');
  if (order.status === 'CANCELLED') throw new Error('A cancelled order cannot be paid.');
  if (!order.procedureRecordId) throw new Error('This selling has no deadline to pay.');
  const rest = money(order.restAmount);
  if (rest <= 0) throw new Error('Nothing is left to pay on this order.');

  // Keep the selected method on the payment row (Cheque stays Cheque; POS stays POS — not Cash).
  const archiveMode = payMode;
  await procedureService.addPayment(
    { userId: workspace.userId, club: { id: workspace.id, name: workspace.name } },
    PROCEDURE_TYPE_CODES.PRODUCT_SALE,
    order.procedureRecordId,
    {
      amount: rest,
      paymentDate: todayIso(),
      payMode: archiveMode,
      operatorId: workspace.userId,
      notes: `Shop order ${order.orderNumber}`,
      skipOperatorPassword: true,
    },
  );

  const record = await prisma.procedureRecord.findUnique({ where: { id: order.procedureRecordId } });
  if (record) {
    await prisma.procedureRecord.update({
      where: { id: record.id },
      data: {
        metadata: {
          ...metaOf(record.metadata),
          paymentMethod: archiveMode,
          invoiceOnConfirmPaymentId: null,
        } as Prisma.InputJsonValue,
      },
    });
  }

  const invoiceNow = INSTANT_INVOICE_PAY_MODES.includes(archiveMode);
  const sent = invoiceNow
    ? await sendOrderInvoice(workspace, orderId, archiveMode).catch((error) => {
        console.error('Shop order paid, but the invoice email failed:', error);
        return { invoiceNumber: null, emailedTo: '' };
      })
    : { invoiceNumber: null, emailedTo: '' };
  return {
    paid: rest,
    payMode: archiveMode,
    invoice: invoiceNow ? ('sent' as const) : ('deferred' as const),
    ...sent,
  };
}

/** After a "To be verified" payment is confirmed: invoice and mail the shop order it paid, once. */
export async function sendShopInvoiceForConfirmedPayment(paymentId: string) {
  const payment = await prisma.procedurePayment.findUnique({
    where: { id: paymentId },
    select: { procedureRecordId: true, payMode: true },
  });
  if (!payment) return;
  const record = await prisma.procedureRecord.findUnique({ where: { id: payment.procedureRecordId } });
  if (!record) return;
  const meta = metaOf(record.metadata);
  if (textOf(meta.invoiceOnConfirmPaymentId) !== paymentId) return;

  const club = await prisma.club.findUnique({
    where: { id: record.clubId },
    select: { id: true, name: true, adminId: true },
  });
  const team = club
    ? null
    : await prisma.team.findUnique({ where: { id: record.clubId }, select: { id: true, name: true, adminId: true } });
  const owner = club ?? team;
  if (!owner) return;
  const workspace: ShopWorkspace = {
    userId: owner.adminId,
    userType: '',
    kind: club ? 'club' : 'team',
    id: owner.id,
    name: owner.name,
    adminId: owner.adminId,
    canManage: true,
  };
  await sendOrderInvoice(workspace, record.id, payment.payMode || textOf(meta.paymentMethod));
  await prisma.procedureRecord.update({
    where: { id: record.id },
    data: { metadata: { ...meta, invoiceOnConfirmPaymentId: null } as Prisma.InputJsonValue },
  });
}

export async function listCustomers(workspace: ShopWorkspace) {
  const { members } = await listBuyers(workspace);
  return members.map((member) => {
    const parts = member.name.trim().split(/\s+/);
    return {
      id: member.id,
      firstName: parts[0] || member.name,
      surname: parts.slice(1).join(' '),
      email: member.email,
      phone: '',
      taxCode: member.taxCode,
      photoUrl: member.photoUrl ?? null,
    };
  });
}

export async function createCustomer(
  _workspace: ShopWorkspace,
  _input: {
    firstName: string;
    surname?: string;
    email?: string;
    phone?: string;
    taxCode?: string;
    photoUrl?: string;
  },
) {
  throw new Error('Customers are the club members. Add the person from the club member list.');
}

export async function listBuyers(workspace: ShopWorkspace) {
  const asMember = (id: string, name: string, email = '', photoUrl: string | null = null) => ({
    id,
    name,
    email,
    taxCode: '',
    photoUrl,
    kind: 'member' as const,
  });

  if (workspace.kind === 'club') {
    const options = await fetchProcedureCustomerOptions(workspace.id);
    return {
      members: options.map((member) => asMember(member.id, member.name, '', member.image ?? null)),
      customers: [],
    };
  }

  const rows = await prisma.teamMember.findMany({
    where: { teamId: workspace.id },
    include: {
      athlete: {
        select: {
          id: true,
          email: true,
          username: true,
          name: true,
          firstName: true,
          surname: true,
          image: true,
        },
      },
    },
    take: 500,
  });
  const teamMembers = rows.map((row) =>
    asMember(row.athlete.id, personName(row.athlete), row.athlete.email, row.athlete.image),
  );
  if (teamMembers.length > 0) return { members: teamMembers, customers: [] };

  const fallback = await fetchSingleUserOptions();
  return {
    members: fallback.map((member) => asMember(member.id, member.name, '', member.image ?? null)),
    customers: [],
  };
}

export async function shopSummary(workspace: ShopWorkspace) {
  const [products, sales, customers] = await Promise.all([
    prisma.shopProduct.count({
      where: { workspaceKind: workspace.kind, workspaceId: workspace.id },
    }),
    loadSales(workspace),
    workspace.kind === 'club'
      ? prisma.clubMember.count({ where: { clubId: workspace.id } })
      : prisma.teamMember.count({ where: { teamId: workspace.id } }),
  ]);
  const openSales = sales.filter((sale) => sale.status !== 'CANCELLED');
  const revenue = openSales
    .filter((sale) => sale.paid)
    .reduce((sum, sale) => sum + sale.subtotal - sale.discount, 0);
  return { products, orders: openSales.length, customers, revenue: money(revenue) };
}
