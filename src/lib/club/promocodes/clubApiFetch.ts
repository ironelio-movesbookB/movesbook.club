'use client';

import { useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';

export type ClubPromocodeRow = {
  id: string;
  code: string;
  usableBy: string;
  usageLimit?: number | null;
  validFrom: string;
  validTo: string;
  subscriptionIds: string;
  expeditionName: string | null;
  enabled: boolean;
  usedCount: number;
  inviteCount: number;
  createdAt: string;
  createdByUserId?: string | null;
};

export type ClubPromocodeApplyRow = {
  id: string;
  clubId: string;
  promocodeId: string;
  contactType: string;
  senderUserId: string | null;
  secondarySenderId?: string | null;
  receiverUserId: string | null;
  receiverEmail: string | null;
  registeredAt: string | null;
  locality: string | null;
  subscriptionLabel: string | null;
  earnedJson: string;
  assignedCredits: number;
  paymentJson: string;
  status: string;
  createdAt: string;
  promocode?: { code: string; expeditionName: string | null; subscriptionIds: string };
};

export type ClubCreditSettingsRow = {
  id: string;
  clubId: string;
  creditMode: string;
  percentEveryCredits: number;
  percentDiscountValue: number;
  moneyPerCredit: number;
  creditSenderOnRegister: number;
  creditReceiverOnRegister: number;
  creditSenderOnFriendOfFriend: number;
  creditMembership: number;
  creditSubscription: number;
  subscriptionTiersJson: string;
  useForMembership: boolean;
  useForSubscriptions: boolean;
  useForServices: boolean;
  useForProducts: boolean;
  useForSpecialAccounts: boolean;
};

export type ClubCreditPart = { earned: number; assigned: boolean };

export type ClubCreditDisplayShape = {
  registration: ClubCreditPart;
  membership: ClubCreditPart;
  subscription: ClubCreditPart;
  assignedTotal: number;
};

export type ClubPromoMonthStats = {
  month: number;
  invites: number;
  registrations: number;
  byClub: number;
  males: number;
  females: number;
  ageUnder18: number;
  age18to35: number;
  age36to50: number;
  age51to65: number;
  ageOver65: number;
};

export type ClubPromoStatisticsResult = {
  year: number;
  invites: number;
  registrations: number;
  success: number;
  months: ClubPromoMonthStats[];
};

export function resolveClubId(explicit?: string | null): string {
  if (explicit?.trim()) return explicit.trim();
  if (typeof window === 'undefined') return '';
  return localStorage.getItem('selectedClub') || '';
}

export function appendClubId(url: string, clubId?: string | null): string {
  const id = resolveClubId(clubId);
  if (!id) return url;
  if (url.includes('clubId=')) return url;
  const sep = url.includes('?') ? '&' : '?';
  return `${url}${sep}clubId=${encodeURIComponent(id)}`;
}

function resolveBearerToken(): string | null {
  if (typeof window === 'undefined') return null;
  const direct = localStorage.getItem('token')?.trim();
  if (direct) return direct;
  const admin = localStorage.getItem('adminToken')?.trim();
  if (admin) return admin;
  try {
    const raw = localStorage.getItem('adminUser');
    if (raw) {
      const parsed = JSON.parse(raw) as { token?: string; accessToken?: string };
      const t = parsed?.token ?? parsed?.accessToken;
      if (typeof t === 'string' && t.trim()) return t.trim();
    }
  } catch {
    /* ignore */
  }
  return null;
}

export async function authFetch<T>(
  url: string,
  init: RequestInit = {},
  clubId?: string | null,
): Promise<T> {
  const token = resolveBearerToken();
  const finalUrl = appendClubId(url, clubId);
  const headers: HeadersInit = {
    ...(init.body ? { 'Content-Type': 'application/json' } : {}),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(init.headers ?? {}),
  };
  const response = await fetch(finalUrl, { ...init, headers });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message = typeof data.error === 'string' ? data.error : `Request failed (${response.status})`;
    throw new Error(message);
  }
  return data as T;
}

/** Client hook: query `clubId` or `selectedClub` from localStorage. */
export function useClubPromoClubId(): string {
  const searchParams = useSearchParams();
  const fromQuery = searchParams?.get('clubId') || '';
  const [clubId, setClubId] = useState(fromQuery);

  useEffect(() => {
    const q = searchParams?.get('clubId') || '';
  const stored = typeof window !== 'undefined' ? localStorage.getItem('selectedClub') || '' : '';
    setClubId(q || stored);
  }, [searchParams]);

  return clubId;
}

export function parseApplyCredits(apply: ClubPromocodeApplyRow): ClubCreditDisplayShape {
  let earned = { registration: 0, membership: 0, subscription: 0 };
  try {
    const parsed = JSON.parse(apply.earnedJson || '{}') as Record<string, number>;
    earned = {
      registration: Number(parsed.registration) || 0,
      membership: Number(parsed.membership) || 0,
      subscription: Number(parsed.subscription) || 0,
    };
  } catch {
    /* keep zeros */
  }
  let payment = { membershipPaid: false, subscriptionPaid: false };
  try {
    const parsed = JSON.parse(apply.paymentJson || '{}') as {
      membershipPaid?: boolean;
      subscriptionPaid?: boolean;
    };
    payment = {
      membershipPaid: Boolean(parsed.membershipPaid),
      subscriptionPaid: Boolean(parsed.subscriptionPaid),
    };
  } catch {
    /* keep defaults */
  }
  const paidSomething = payment.membershipPaid || payment.subscriptionPaid;
  return {
    registration: { earned: earned.registration, assigned: paidSomething },
    membership: { earned: earned.membership, assigned: payment.membershipPaid },
    subscription: { earned: earned.subscription, assigned: payment.subscriptionPaid },
    assignedTotal: apply.assignedCredits ?? 0,
  };
}

export const MONTH_SHORT = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;