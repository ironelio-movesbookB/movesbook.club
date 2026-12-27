import { NextRequest, NextResponse } from 'next/server';
import { getArchiveShare } from '@/lib/club/archives/archiveShares';
import { getOrCreateReceiptShareToken, receiptSharePath } from '@/lib/procedures/receiptShares';
import { registrationOrigin } from '@/lib/registration/registrationFlow';

export const dynamic = 'force-dynamic';

type RouteContext = { params: Promise<{ token: string }> };

/**
 * Public helper for shared receipt archives: resolve a stored receipt id to its
 * public club-receipts page (creates the stable share token if needed).
 */
export async function GET(request: NextRequest, context: RouteContext) {
  try {
    const { token } = await context.params;
    const share = await getArchiveShare(token);
    if (!share) return NextResponse.json({ error: 'Share not found' }, { status: 404 });

    const receiptId = request.nextUrl.searchParams.get('id')?.trim() ?? '';
    if (!receiptId) return NextResponse.json({ error: 'id is required' }, { status: 400 });

    const allowed =
      share.rowIds.includes(receiptId) ||
      /receipt/i.test(share.title);
    if (!allowed && share.rowIds.some(Boolean)) {
      return NextResponse.json({ error: 'Receipt not in this share' }, { status: 403 });
    }

    const receiptToken = await getOrCreateReceiptShareToken(receiptId, share.clubId);
    if (!receiptToken) return NextResponse.json({ error: 'Receipt not found' }, { status: 404 });

    const path = receiptSharePath(receiptToken);
    const wantsRedirect = request.nextUrl.searchParams.get('redirect') === '1';
    if (wantsRedirect) {
      return NextResponse.redirect(`${registrationOrigin(request)}${path}`);
    }
    return NextResponse.json({ path, url: `${registrationOrigin(request)}${path}` });
  } catch (error) {
    console.error('GET public shared-archive receipt:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
