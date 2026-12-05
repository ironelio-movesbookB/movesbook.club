import { NextRequest, NextResponse } from 'next/server';
import { resolveSponsorWorkspace, sponsorErrorResponse } from '@/lib/club/sponsors/sponsorApi';
import {
  AdvSpaceError,
  getActiveAdvSpaceCapacity,
  getAdvSpaceSettings,
  listAdvSpaceArchiveDeadlines,
  listAdvSpacePurchases,
  purchaseAdvSpace,
} from '@/lib/club/advSpaces/advSpaceService';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const auth = await resolveSponsorWorkspace(request);
  if ('error' in auth) return auth.error;
  try {
    const [settings, purchases, capacity, deadlines] = await Promise.all([
      getAdvSpaceSettings(),
      listAdvSpacePurchases(auth.ws),
      getActiveAdvSpaceCapacity(auth.ws),
      listAdvSpaceArchiveDeadlines(auth.ws),
    ]);
    return NextResponse.json({
      settings: {
        packages: settings.packages.filter((p) => p.enabled),
        purchaseHtml: settings.purchaseHtml,
      },
      purchases,
      capacity,
      /** OUT installments for Expense Planned / archive (not org_sponsors). */
      deadlines,
    });
  } catch (error) {
    return sponsorErrorResponse(error, 'GET /api/club/adv-spaces');
  }
}

export async function POST(request: NextRequest) {
  const auth = await resolveSponsorWorkspace(request);
  if ('error' in auth) return auth.error;
  try {
    const body = await request.json().catch(() => ({}));
    const purchase = await purchaseAdvSpace(auth.ws, {
      spaces: Number(body?.spaces),
      deadlinesCount: body?.deadlinesCount != null ? Number(body.deadlinesCount) : 1,
    });
    return NextResponse.json({ purchase });
  } catch (error) {
    if (error instanceof AdvSpaceError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    return sponsorErrorResponse(error, 'POST /api/club/adv-spaces');
  }
}
