import { NextRequest, NextResponse } from 'next/server';
import { UserType } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { generateToken, hashPassword } from '@/lib/auth';
import { registerWithClubPromocode } from '@/lib/club/promocodes/clubPromocodeService';
import { serviceErrorResponse } from '@/lib/club/promocodes/clubPromocodeAuth';

export const dynamic = 'force-dynamic';

/**
 * Public signup + club promocode apply in one step.
 * Creates an ATHLETE account, then places the user in the club as pending with credits earned.
 * Payment self-claims are ignored — unpaid → pending until club payment/approval settles.
 */
export async function POST(request: NextRequest) {
  let createdUserId: string | null = null;
  try {
    const body = await request.json().catch(() => ({}));
    const clubId = typeof body.clubId === 'string' ? body.clubId.trim() : '';
    const code = typeof body.code === 'string' ? body.code.trim() : '';
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const username = typeof body.username === 'string' ? body.username.trim() : '';
    const password = typeof body.password === 'string' ? body.password : '';
    const firstName = typeof body.firstName === 'string' ? body.firstName.trim() : '';
    const surname = typeof body.surname === 'string' ? body.surname.trim() : '';
    const locality = typeof body.locality === 'string' ? body.locality.trim() : '';

    if (!clubId || !code) {
      return NextResponse.json({ error: 'clubId and code are required' }, { status: 400 });
    }
    if (!email || !username || password.length < 6) {
      return NextResponse.json(
        { error: 'email, username and password (min 6 chars) are required' },
        { status: 400 },
      );
    }

    const club = await prisma.club.findUnique({
      where: { id: clubId },
      select: { id: true, name: true },
    });
    if (!club) {
      return NextResponse.json({ error: 'Club not found' }, { status: 404 });
    }

    const existingEmail = await prisma.user.findUnique({ where: { email }, select: { id: true } });
    if (existingEmail) {
      return NextResponse.json(
        { error: 'Email already registered. Log in and apply the code instead.' },
        { status: 409 },
      );
    }
    const existingUsername = await prisma.user.findUnique({
      where: { username },
      select: { id: true },
    });
    if (existingUsername) {
      return NextResponse.json({ error: 'Username already taken' }, { status: 409 });
    }

    const hashed = await hashPassword(password);
    const displayName = [firstName, surname].filter(Boolean).join(' ') || username;

    const user = await prisma.user.create({
      data: {
        email,
        username,
        password: hashed,
        name: displayName,
        firstName: firstName || null,
        surname: surname || null,
        userType: UserType.ATHLETE,
        country: locality || null,
      },
      select: { id: true, email: true, username: true, userType: true },
    });
    createdUserId = user.id;

    const result = await registerWithClubPromocode({
      clubId,
      code,
      receiverUserId: user.id,
      locality: locality || null,
      // Guests cannot self-mark payment; always pending until club settles.
      paidMembership: false,
      paidSubscription: false,
      subscriptionLabel:
        typeof body.subscriptionLabel === 'string' ? body.subscriptionLabel : null,
    });

    const token = generateToken(user.id, user.email, user.username, String(user.userType));

    return NextResponse.json(
      {
        ok: true,
        user: { id: user.id, email: user.email, username: user.username, userType: user.userType },
        token,
        club: { id: club.id, name: club.name },
        role: result.role,
        ledger: result.ledger,
      },
      { status: 201 },
    );
  } catch (error) {
    if (createdUserId) {
      await prisma.user.delete({ where: { id: createdUserId } }).catch(() => undefined);
    }
    return serviceErrorResponse(error, 'POST /api/club/credits/register-signup');
  }
}
