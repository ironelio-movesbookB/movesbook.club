import { NextResponse } from 'next/server';
import { loginMobileUser } from '@/lib/app-settings/mobileAuth';

export const dynamic = 'force-dynamic';

/** Mobile app (FitAI Coach) end-user login: { identifier, password } → JWT. */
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
    const result = await loginMobileUser(identifier, password);
    return NextResponse.json({
      token: result.token,
      accessToken: result.token,
      user: result.user,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Login failed.';
    const isAuth = message.toLowerCase().includes('invalid');
    return NextResponse.json(
      { error: isAuth ? message : 'Login failed.' },
      { status: isAuth ? 401 : 500 }
    );
  }
}
