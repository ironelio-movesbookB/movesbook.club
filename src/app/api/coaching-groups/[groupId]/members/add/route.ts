import { NextRequest, NextResponse } from 'next/server';
import { PrismaClient } from '@prisma/client';
import { verifyToken, verifyPassword } from '@/lib/auth';
import {
  adminAsMemberConfirmResponse,
  isAddableMemberUserType,
  isAdminAddableMemberUserType,
  NOT_ADDABLE_MEMBER_USER_TYPE_ERROR,
} from '@/lib/club/memberArchiveStatus';
import {
  assertMemberSlotAvailable,
  incrementCoachMembersAddedLifetime,
} from '@/lib/club/assertMemberSlotAvailable';

const prisma = new PrismaClient();

export async function POST(
  request: NextRequest,
  { params }: { params: { groupId: string } }
) {
  try {
    const token = request.headers.get('authorization')?.replace('Bearer ', '');
    
    if (!token) {
      return NextResponse.json(
        { error: 'Unauthorized' },
        { status: 401 }
      );
    }

    const decoded = verifyToken(token);
    if (!decoded || !decoded.userId) {
      return NextResponse.json(
        { error: 'Invalid token' },
        { status: 401 }
      );
    }

    const userId = decoded.userId;
    const groupId = params.groupId;
    const body = await request.json();
    const { username, password, confirmAdminAsMember } = body as {
      username?: string;
      password?: string;
      confirmAdminAsMember?: boolean;
    };

    if (!username || !password) {
      return NextResponse.json(
        { error: 'Username and password are required' },
        { status: 400 }
      );
    }

    // Verify user is coach of this coaching group
    const coachingGroup = await prisma.coachingGroup.findFirst({
      where: {
        id: groupId,
        coachId: userId
      }
    });

    if (!coachingGroup) {
      return NextResponse.json(
        { error: 'Coaching group not found or access denied' },
        { status: 404 }
      );
    }

    // Find user by username
    const userToAdd = await prisma.user.findUnique({
      where: {
        username: username
      }
    });

    if (!userToAdd) {
      return NextResponse.json(
        { error: 'User not found' },
        { status: 404 }
      );
    }

    if (!isAddableMemberUserType(userToAdd.userType)) {
      return NextResponse.json(
        { error: NOT_ADDABLE_MEMBER_USER_TYPE_ERROR },
        { status: 400 },
      );
    }

    // Verify password
    const isPasswordValid = await verifyPassword(password, userToAdd.password);
    if (!isPasswordValid) {
      return NextResponse.json(
        { error: 'Invalid password' },
        { status: 401 }
      );
    }

    if (isAdminAddableMemberUserType(userToAdd.userType) && !confirmAdminAsMember) {
      return NextResponse.json(adminAsMemberConfirmResponse(), { status: 409 });
    }

    // Check if user is already a member
    const existingMember = await prisma.coachingGroupMember.findFirst({
      where: {
        coachingGroupId: groupId,
        athleteId: userToAdd.id
      }
    });

    if (existingMember) {
      return NextResponse.json(
        { error: 'User is already a member of this coaching group' },
        { status: 409 }
      );
    }

    const slotGate = await assertMemberSlotAvailable({
      adminUserId: userId,
      kind: 'coach',
      entityId: userId,
    });
    if (!slotGate.ok) {
      return NextResponse.json({ error: slotGate.error }, { status: slotGate.status });
    }

    // Add user to coaching group
    const groupMember = await prisma.coachingGroupMember.create({
      data: {
        coachingGroupId: groupId,
        athleteId: userToAdd.id,
        role: 'athlete'
      },
      include: {
        athlete: {
          select: {
            id: true,
            name: true,
            username: true,
            email: true,
            userType: true
          }
        }
      }
    });

    await incrementCoachMembersAddedLifetime(userId);

    return NextResponse.json({
      success: true,
      member: {
        id: groupMember.id,
        athlete: groupMember.athlete,
        role: groupMember.role,
        joinedAt: groupMember.joinedAt
      }
    });
  } catch (error: any) {
    console.error('Error adding coaching group member:', error);
    return NextResponse.json(
      { error: error.message || 'Internal server error' },
      { status: 500 }
    );
  }
}

