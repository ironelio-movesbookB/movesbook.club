import { NextRequest, NextResponse } from 'next/server';
import { getClubAuthContext } from '@/lib/procedures/clubAuth';
import { clubAdminLanguage } from '@/lib/club/clubAdminLanguage';

export const dynamic = 'force-dynamic';

/** Club / team owner's language (profile), used for operator messages that must ignore the top UI language. */
export async function GET(request: NextRequest) {
  try {
    const auth = await getClubAuthContext(request);
    if ('error' in auth) return auth.error;
    return NextResponse.json({ language: await clubAdminLanguage(auth.ctx.club.id) });
  } catch (error) {
    console.error('GET club admin language:', error);
    return NextResponse.json({ language: 'en' });
  }
}
