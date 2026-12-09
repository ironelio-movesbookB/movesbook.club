import { NextRequest, NextResponse } from 'next/server';
import { subjectAdminGuard, subjectServerError } from '@/lib/subjects/subjectApiAuth';
import { listSubjectsLinkedToPage } from '@/lib/subjects/subjectService';

export const dynamic = 'force-dynamic';

/** Subjects linked to a page URL (Pages Linked popup → 📖 button): ?url= */
export async function GET(request: NextRequest) {
  const denied = await subjectAdminGuard(request);
  if (denied) return denied;
  try {
    const url = (request.nextUrl.searchParams.get('url') ?? '').slice(0, 1000);
    const data = await listSubjectsLinkedToPage(url);
    return NextResponse.json({ success: true, ...data });
  } catch (error) {
    return subjectServerError('linked', error);
  }
}
