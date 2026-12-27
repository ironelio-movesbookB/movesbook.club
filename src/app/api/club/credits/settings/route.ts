import { NextRequest, NextResponse } from 'next/server';
import {
  getOrCreateClubCreditSettings,
  updateClubCreditSettings,
} from '@/lib/club/promocodes/clubPromocodeService';
import { requireClubAdmin, serviceErrorResponse } from '@/lib/club/promocodes/clubPromocodeAuth';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  try {
    const auth = await requireClubAdmin(request);
    if ('error' in auth) return auth.error;

    const settings = await getOrCreateClubCreditSettings(auth.clubId);
    return NextResponse.json({ settings });
  } catch (error) {
    return serviceErrorResponse(error, 'GET /api/club/credits/settings');
  }
}

export async function PUT(request: NextRequest) {
  try {
    const auth = await requireClubAdmin(request);
    if ('error' in auth) return auth.error;

    const body = await request.json().catch(() => ({}));
    const patch: Parameters<typeof updateClubCreditSettings>[1] = {};
    const stringFields = ['creditMode', 'subscriptionTiersJson'] as const;
    for (const key of stringFields) {
      if (typeof body[key] === 'string') (patch as Record<string, string>)[key] = body[key];
    }
    const numberFields = [
      'percentEveryCredits',
      'percentDiscountValue',
      'moneyPerCredit',
      'creditSenderOnRegister',
      'creditReceiverOnRegister',
      'creditSenderOnFriendOfFriend',
      'creditMembership',
      'creditSubscription',
    ] as const;
    for (const key of numberFields) {
      if (typeof body[key] === 'number' && Number.isFinite(body[key])) {
        (patch as Record<string, number>)[key] = body[key];
      }
    }
    const boolFields = [
      'useForMembership',
      'useForSubscriptions',
      'useForServices',
      'useForProducts',
      'useForSpecialAccounts',
    ] as const;
    for (const key of boolFields) {
      if (typeof body[key] === 'boolean') (patch as Record<string, boolean>)[key] = body[key];
    }

    const settings = await updateClubCreditSettings(auth.clubId, patch);
    return NextResponse.json({ settings });
  } catch (error) {
    return serviceErrorResponse(error, 'PUT /api/club/credits/settings');
  }
}