import { NextRequest, NextResponse } from 'next/server';
import { verifyToken } from '@/lib/auth';
import {
  findWriterByCredentials,
  getCreatorContext,
  isTranslatorRole,
  isWriterAllowed,
  parseEditableOptions,
  WRITER_NOT_ALLOWED_ERROR,
  type WriterIdentity,
} from '@/lib/news/writerPolicy';

function writerTypeLabel(w: WriterIdentity): string {
  if (w.kind === 'super_admin') return 'Admin';
  if (w.kind === 'staff') {
    if (w.staffKind === 'CO_ADMIN') return 'Co-admin';
    return isTranslatorRole(w.roleLabel) ? 'Translator' : 'Operator';
  }
  switch (w.userType) {
    case 'ADMIN':
      return 'Sub-Admin';
    case 'CLUB_TRAINER':
      return 'Operator';
    case 'ATHLETE':
      return 'Athlete';
    case 'COACH':
      return 'Coach';
    default:
      return 'User';
  }
}

/**
 * POST /api/news/verify-writer
 * Body: { username, password, editableAdmin?, editableOperators?, editableUsers?, editableTranslators? }
 * Valid only for the creator, the creator's Club Admin, or subjects ticked in Editable Options.
 */
export async function POST(request: NextRequest) {
  try {
    const authHeader = request.headers.get('authorization');
    if (!authHeader) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const token = authHeader.replace('Bearer ', '');
    const decoded = verifyToken(token);
    if (!decoded || !decoded.userId) {
      return NextResponse.json({ error: 'Invalid token' }, { status: 401 });
    }

    const body = await request.json();
    const username = typeof body?.username === 'string' ? body.username.trim() : '';
    const password = typeof body?.password === 'string' ? body.password.trim() : '';

    if (!username || !password) {
      return NextResponse.json(
        { error: 'Username and password are required' },
        { status: 400 }
      );
    }

    const writer = await findWriterByCredentials(username, password);
    if (!writer) {
      return NextResponse.json(
        {
          success: false,
          verified: false,
          error: 'Invalid credentials. Please check your username and password.',
        },
        { status: 401 }
      );
    }

    const creator = await getCreatorContext(decoded.userId);
    if (!creator || !isWriterAllowed(writer, creator, parseEditableOptions(body))) {
      return NextResponse.json(
        { success: false, verified: false, error: WRITER_NOT_ALLOWED_ERROR },
        { status: 403 }
      );
    }

    return NextResponse.json({
      success: true,
      verified: true,
      user: {
        id: writer.id,
        username: writer.username,
        type: writerTypeLabel(writer),
        image: writer.image,
      },
    });
  } catch (error: any) {
    console.error('Error verifying writer:', error);
    return NextResponse.json(
      { error: 'Failed to verify writer', details: error.message },
      { status: 500 }
    );
  }
}
