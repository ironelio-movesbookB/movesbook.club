import { NextRequest, NextResponse } from 'next/server';
import { faqAdminGuard, faqServerError } from '@/lib/faqs/faqApiAuth';
import { listFaqsLinkedToPage } from '@/lib/faqs/faqService';

export const dynamic = 'force-dynamic';

/** FAQs linked to a page URL (Pages Linked popup → 📖 button): ?url= */
export async function GET(request: NextRequest) {
  const denied = await faqAdminGuard(request);
  if (denied) return denied;
  try {
    const url = (request.nextUrl.searchParams.get('url') ?? '').slice(0, 1000);
    const data = await listFaqsLinkedToPage(url);
    return NextResponse.json({ success: true, ...data });
  } catch (error) {
    return faqServerError('linked', error);
  }
}
