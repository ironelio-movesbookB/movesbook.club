import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getMemberClubContext } from '@/lib/club/memberSelfService';
import { buildReceiptPdf, loadReceiptPdfData, receiptPdfFilename } from '@/lib/procedures/receiptPdfMail';

export const dynamic = 'force-dynamic';

/** PDF of one of the member's own receipts. */
export async function GET(request: NextRequest, { params }: { params: { clubId: string; id: string } }) {
  try {
    const auth = await getMemberClubContext(request, params.clubId);
    if ('error' in auth) return auth.error;
    const own = await prisma.procedureReceipt.findFirst({
      where: { id: params.id, clubId: auth.ctx.club.id, memberId: auth.ctx.userId },
      select: { id: true },
    });
    if (!own) return NextResponse.json({ error: 'Receipt not found' }, { status: 404 });
    const data = await loadReceiptPdfData(params.id, auth.ctx.club.id);
    if (!data) return NextResponse.json({ error: 'Receipt not found' }, { status: 404 });
    const pdf = await buildReceiptPdf(data);
    return new NextResponse(new Uint8Array(pdf), {
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `inline; filename="${receiptPdfFilename(data)}"`,
        'Cache-Control': 'no-store',
      },
    });
  } catch (error) {
    console.error('GET member receipt pdf:', error);
    return NextResponse.json({ error: 'Could not build the PDF' }, { status: 500 });
  }
}
