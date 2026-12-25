import { withSelectedClubId } from '@/lib/club/servicePurchasesClient';

export type PackageService = {
  id: string;
  sectorId: string;
  sectorName: string;
  serviceName: string;
  cost: string;
  actualCost: string;
  currencyCode: string;
  imageUrl: string | null;
  image1Url: string | null;
  image2Url: string | null;
  videoUrl: string;
  showCost: boolean;
  orderPosition: number;
};

/** The list price a package is built on ("Subscription of reference"). */
export type SubscriptionReference = {
  subscriptionName: string;
  /** Cost with the discount applied (while the discount is valid). */
  cost: number;
  durationMonths: number | null;
  accesses: number | null;
  relatedDays: number | null;
  maxAccesses: number | null;
};

export type ListpriceSummary = {
  id: string;
  typologyId: string;
  typologyName: string;
  subscriptionName: string;
  cost: string;
  discount: string;
  expiryDate: string;
  reference: SubscriptionReference;
};

export type PackageDetail = {
  id: string | null;
  listpriceId: string;
  /** Which of the 3 Special Packages of the list price (1, 2, 3). */
  slot: number;
  packageName: string;
  putTable: boolean;
  serviceIds: string[];
  packageFeature: string;
  packageCost: string;
};

export type PackageDetailResponse = {
  listprice: ListpriceSummary;
  pricelistOptions: { id: string; label: string }[];
  package: PackageDetail;
  /** The 3 Special Packages of the list price, for the package selector. */
  slots: PackageSlotSummary[];
  services: PackageService[];
};

export type PackageSlotSummary = { slot: number; exists: boolean; packageName: string; putTable: boolean };

/** Special Packages a single list price (subscription) can have. */
export const MAX_PACKAGE_SLOTS = 3;

export type PackageTableRow = {
  id: string;
  listpriceId: string;
  packageName: string;
  typologyId: string;
  typologyName: string;
  subscriptionName: string;
  packageFeature: string;
  /** Package cost typed by the operator; null when not set yet. */
  totalCost: number | null;
  reference: SubscriptionReference;
  serviceIds: string[];
};

/** "81" / "81.50" followed by "€" (EUR) or the currency code. */
export function formatMoney(value: number, currency: string): string {
  const amount = Number.isInteger(value) ? String(value) : value.toFixed(2);
  return currency === 'EUR' ? `${amount}€` : `${amount} ${currency}`;
}

export async function authFetch<T>(url: string, init: RequestInit = {}): Promise<T> {
  const token = typeof window !== 'undefined' ? localStorage.getItem('token') : null;
  // Send the club selected in "My Clubs": without it the API falls back to the newest club of the owner.
  const response = await fetch(withSelectedClubId(url), {
    ...init,
    headers: {
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(init.headers ?? {})
    }
  });
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new Error(data?.error || 'Request failed');
  return data as T;
}
