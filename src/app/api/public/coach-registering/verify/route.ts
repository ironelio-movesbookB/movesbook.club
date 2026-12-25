import { NextRequest, NextResponse } from 'next/server';
import { generateToken, verifyPassword, verifyToken } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { coachRegistrationProfile } from '@/lib/club/clubCoachService';
import { coachErrorResponse } from '@/lib/club/clubCoachApi';

export const dynamic = 'force-dynamic';

const coachUserSelect = {
  id: true,
  email: true,
  username: true,
  name: true,
  userType: true,
  password: true,
  country: true,
  image: true,
} as const;

function publicCoachUser(user: {
  id: string;
  email: string;
  username: string;
  name: string;
  userType: string;
  country: string | null;
  image: string | null;
}) {
  return {
    id: user.id,
    email: user.email,
    username: user.username,
    name: user.name,
    userType: user.userType,
    country: user.country,
    image: user.image,
  };
}

async function coachFromToken(request: NextRequest) {
  const token = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '');
  const decoded = token ? verifyToken(token) : null;
  if (!decoded?.userId) return null;
  const user = await prisma.user.findUnique({
    where: { id: String(decoded.userId) },
    select: coachUserSelect,
  });
  if (!user || String(user.userType).toUpperCase() !== 'COACH') return null;
  return { token: token as string, user };
}

/** Already logged-in coach: return the registration fields stored on that account. */
export async function GET(request: NextRequest) {
  try {
    const session = await coachFromToken(request);
    if (!session) {
      return NextResponse.json({ error: 'Log in or create your coach account first' }, { status: 401 });
    }
    const profile = await coachRegistrationProfile(session.user.id);
    return NextResponse.json({ user: publicCoachUser(session.user), profile });
  } catch (error) {
    return coachErrorResponse(error, 'GET /api/public/coach-registering/verify:');
  }
}

/** Username or email + password. Confirms a real coach account and returns the data to fill the form. */
export async function POST(request: NextRequest) {
  try {
    const body = (await request.json().catch(() => ({}))) as { identifier?: unknown; password?: unknown };
    const identifier = String(body.identifier ?? '').trim();
    const password = String(body.password ?? '');
    if (!identifier || !password) {
      return NextResponse.json({ error: 'Enter your username or email and password' }, { status: 400 });
    }

    const user = await prisma.user.findFirst({
      where: {
        OR: [
          { email: identifier },
          { username: identifier },
          { email: identifier.toLowerCase() },
          { username: identifier.toLowerCase() },
        ],
      },
      select: coachUserSelect,
    });
    if (!user || !(await verifyPassword(password, user.password))) {
      return NextResponse.json({ error: 'Invalid username or password' }, { status: 401 });
    }
    if (String(user.userType).toUpperCase() !== 'COACH') {
      return NextResponse.json({ error: 'Only coach accounts can register with this link.' }, { status: 403 });
    }

    const token = generateToken(user.id, user.email, user.username, user.userType);
    const profile = await coachRegistrationProfile(user.id);
    return NextResponse.json({ token, user: publicCoachUser(user), profile });
  } catch (error) {
    return coachErrorResponse(error, 'POST /api/public/coach-registering/verify:');
  }
}
