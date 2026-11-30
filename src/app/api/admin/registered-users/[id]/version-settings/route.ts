import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireAdmin } from '@/lib/adminAuth';
import {
  copyVersionSettingsToUser,
  getUserVersionSettings,
  saveUserVersionSettings,
} from '@/lib/admin/versionSettingsStore';
import {
  addManualMemberSlotsToUser,
  clampPcuEditableLimits,
  getPcuLimitUsage,
  getPcuMemberSlotsGranted,
} from '@/lib/admin/pcuMemberSlots';
import type { SubscriptionEditData } from '@/types/adminSubscriptionSettings';

export const dynamic = 'force-dynamic';

async function withUsagePayload(userId: string) {
  const versionSettings = await getUserVersionSettings(userId);
  if (!versionSettings) return null;
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { userType: true },
  });
  const limitUsage = await getPcuLimitUsage(userId, user?.userType ?? versionSettings.userType);
  const memberSlots = await getPcuMemberSlotsGranted(userId);
  return { versionSettings, limitUsage, memberSlots };
}

/** GET — PCU copy of the user's version settings (created from the purchased version if missing). */
export async function GET(request: NextRequest, { params }: { params: { id: string } }) {
  const auth = await requireAdmin(request);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }
  try {
    const payload = await withUsagePayload(params.id);
    if (!payload) {
      return NextResponse.json({ error: 'No version settings for this user' }, { status: 404 });
    }
    return NextResponse.json({ ok: true, ...payload });
  } catch (error) {
    console.error('pcu version-settings GET', error);
    return NextResponse.json({ error: 'Could not load version settings' }, { status: 500 });
  }
}

/**
 * PUT — Movesbook staff edits the user's copy.
 * Body:
 * - `{ data }` — save editable fields (1st/renewal allotments stay locked; red limits floored)
 * - `{ copyFromVersionId }` — re-copy a version (keeps cumulative slot grant)
 * - `{ addManualSlots }` — add N to Total available slots
 */
export async function PUT(request: NextRequest, { params }: { params: { id: string } }) {
  const auth = await requireAdmin(request);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const body = (await request.json().catch(() => null)) as {
    data?: SubscriptionEditData;
    copyFromVersionId?: number;
    addManualSlots?: number;
  } | null;
  if (!body) {
    return NextResponse.json({ error: 'Invalid payload' }, { status: 400 });
  }

  try {
    if (body.addManualSlots != null) {
      const result = await addManualMemberSlotsToUser(
        params.id,
        body.addManualSlots,
        auth.adminUserId,
      );
      if ('error' in result) {
        return NextResponse.json({ error: result.error }, { status: result.status });
      }
      const payload = await withUsagePayload(params.id);
      return NextResponse.json({ ok: true, ...payload, granted: result.granted });
    }

    if (body.copyFromVersionId != null) {
      const user = await prisma.user.findUnique({
        where: { id: params.id },
        select: { userType: true },
      });
      if (!user) return NextResponse.json({ error: 'User not found' }, { status: 404 });
      await copyVersionSettingsToUser(
        params.id,
        Number(body.copyFromVersionId),
        user.userType,
        auth.adminUserId,
      );
      const payload = await withUsagePayload(params.id);
      return NextResponse.json({ ok: true, ...payload });
    }

    if (!body.data?.settings) {
      return NextResponse.json({ error: 'Invalid version settings' }, { status: 400 });
    }

    const current = await getUserVersionSettings(params.id);
    if (!current) {
      return NextResponse.json({ error: 'No version settings for this user' }, { status: 404 });
    }

    const user = await prisma.user.findUnique({
      where: { id: params.id },
      select: { userType: true },
    });

    // 1th / renewal allotments are read-only on PCU — keep server values.
    // memberSlotsGranted only changes via Add manually / renewal / first copy.
    const locked: SubscriptionEditData = {
      ...body.data,
      settings: {
        ...body.data.settings,
        usersAvailableFirstSubscription: current.data.settings.usersAvailableFirstSubscription,
        usersAvailableRenewal: current.data.settings.usersAvailableRenewal,
        memberSlotsGranted: current.data.settings.memberSlotsGranted,
        membersAddedLifetime: current.data.settings.membersAddedLifetime,
      },
    };

    const clamped = await clampPcuEditableLimits(
      params.id,
      user?.userType ?? current.userType,
      locked,
    );

    const versionSettings = await saveUserVersionSettings(params.id, clamped, auth.adminUserId);
    if (!versionSettings) {
      return NextResponse.json({ error: 'No version settings for this user' }, { status: 404 });
    }
    const payload = await withUsagePayload(params.id);
    return NextResponse.json({ ok: true, ...payload });
  } catch (error) {
    console.error('pcu version-settings PUT', error);
    return NextResponse.json({ error: 'Could not save version settings' }, { status: 500 });
  }
}
