import { NextRequest, NextResponse } from 'next/server';
import { verifyPassword } from '@/lib/auth';
import { getClubAuthContext } from '@/lib/procedures';
import {
  addExistingCoachByCredentials,
  ClubCoachError,
  workspaceFromContext,
} from '@/lib/club/clubCoachService';
import { addExistingInstructorByCredentials } from '@/lib/club/clubStaffService';
import { coachErrorResponse } from '@/lib/club/clubCoachApi';

export const dynamic = 'force-dynamic';

export type CoachOrInstructorListTarget = 'coaches' | 'instructors';

/**
 * Same idea as Archive of Users → “Add an existing user of Movesbook”:
 * club/team admin enters username + password, then chooses which list:
 * Personal Trainers & Coaches, or Instructors.
 */
export async function POST(request: NextRequest) {
  try {
    const auth = await getClubAuthContext(request);
    if ('error' in auth) return auth.error;
    const body = (await request.json().catch(() => ({}))) as {
      username?: string;
      password?: string;
      listTarget?: string;
    };
    const username = String(body.username ?? '').trim();
    const password = String(body.password ?? '');
    const listTarget = String(body.listTarget ?? 'coaches').trim() as CoachOrInstructorListTarget;
    if (!username || !password) {
      return NextResponse.json({ error: 'Username and password are required' }, { status: 400 });
    }
    if (listTarget !== 'coaches' && listTarget !== 'instructors') {
      return NextResponse.json(
        { error: 'Choose Personal Trainers & Coaches or Instructors' },
        { status: 400 },
      );
    }

    if (listTarget === 'instructors') {
      const staff = await addExistingInstructorByCredentials(auth.ctx, username, password);
      return NextResponse.json({ staff, listTarget }, { status: 201 });
    }

    const ws = workspaceFromContext(auth.ctx);
    const coach = await addExistingCoachByCredentials(ws, username, (hash) =>
      verifyPassword(password, hash),
    );
    return NextResponse.json({ coach, listTarget }, { status: 201 });
  } catch (error) {
    if (error instanceof ClubCoachError) {
      return coachErrorResponse(error, 'POST /api/club/coaches/add-existing:');
    }
    if (error instanceof Error) {
      const message = error.message;
      const status =
        message === 'User not found'
          ? 404
          : message === 'Invalid password'
            ? 401
            : message.includes('already')
              ? 409
              : message.includes('Only coach') ||
                  message.includes('required') ||
                  message.includes('Choose')
                ? 400
                : 500;
      if (status === 500) console.error('POST /api/club/coaches/add-existing:', error);
      return NextResponse.json({ error: message }, { status });
    }
    return coachErrorResponse(error, 'POST /api/club/coaches/add-existing:');
  }
}
