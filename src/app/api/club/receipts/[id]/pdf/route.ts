import { NextRequest, NextResponse } from 'next/server';
import { getClubAuthContext } from '@/lib/procedures/clubAuth';
import { buildReceiptPdf, loadReceiptPdfData, receiptPdfFilename } from '@/lib/procedures/receiptPdfMail';

export const dynamic = 'force-dynamic';

/** PDF of one receipt of the current club, shown inline (eye button of the receipts archives). */
export async function GET(request: NextRequest, { params }: { params: { id: string } }) {
  try {
    const auth = await getClubAuthContext(request);
    if ('error' in auth) return auth.error;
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
    console.error('GET receipt pdf:', error);
    return NextResponse.json({ error: 'Could not build the PDF' }, { status: 500 });
  }
}
