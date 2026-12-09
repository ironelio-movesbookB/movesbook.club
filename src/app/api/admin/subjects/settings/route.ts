import { NextRequest, NextResponse } from 'next/server';
import { subjectAdminGuard, subjectServerError } from '@/lib/subjects/subjectApiAuth';
import { getViewSettings, saveViewSettings } from '@/lib/subjects/subjectService';

export const dynamic = 'force-dynamic';

/** "Modality Of View" (PHP admins/subject_settings). */
export async function GET(request: NextRequest) {
  const denied = await subjectAdminGuard(request);
  if (denied) return denied;
  try {
    return NextResponse.json({ success: true, settings: await getViewSettings() });
  } catch (error) {
    return subjectServerError('settings get', error);
  }
}

export async function PUT(request: NextRequest) {
  const denied = await subjectAdminGuard(request);
  if (denied) return denied;
  try {
    const settings = await saveViewSettings(await request.json().catch(() => null));
    return NextResponse.json({ success: true, settings });
  } catch (error) {
    return subjectServerError('settings save', error);
  }
}
