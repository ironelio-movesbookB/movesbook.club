import { NextResponse } from 'next/server';
import { loginMobileUser } from '@/lib/app-settings/mobileAuth';

export const dynamic = 'force-dynamic';

/**
 * Mobile app (FitAI Coach) login: { identifier, password } → website JWT.
 * Same accounts as the desktop site (forwards to /api/auth/login).
 */
export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const identifier = typeof body.identifier === 'string' ? body.identifier.trim() : '';
  const password = String(body.password || '');

  if (!identifier || !password) {
    return NextResponse.json(
      { error: 'Email/username and password are required' },
      { status: 400 }
    );
  }

  try {
    const result = await loginMobileUser(req, identifier, password);
    return NextResponse.json(result.body, { status: result.status });
  } catch (err) {
    console.error('[app-mobile login]', err);
    return NextResponse.json({ error: 'Login failed.' }, { status: 500 });
  }
}
