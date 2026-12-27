import { NextRequest, NextResponse } from 'next/server';
import { mkdir, writeFile } from 'fs/promises';
import { existsSync } from 'fs';
import { join } from 'path';
import { randomUUID } from 'crypto';
import { prisma } from '@/lib/prisma';
import { getServerPublicDir } from '@/lib/serverPublicDir';
import { addDocumentExpiryReceipt } from '@/lib/club/documentExpiry/receiptStore';
import { readDocumentExpirySettings } from '@/lib/club/documentExpiry/settingsStore';
import {
  daysUntilDue,
  verifyDocumentRenewalToken,
} from '@/lib/club/documentExpiry/renewalToken';
import { labelForCheckKind } from '@/lib/club/documentExpiry/checkKinds';
import { DOCUMENT_EXPIRY_EVENT_OPTIONS } from '@/lib/club/documentExpiry/types';

export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ token: string }> };

function documentLabel(type: string): string {
  return (
    labelForCheckKind(type) ||
    DOCUMENT_EXPIRY_EVENT_OPTIONS.find((o) => o.key === type)?.label ||
    type
  );
}

export async function GET(_request: NextRequest, context: Ctx) {
  const { token } = await context.params;
  const payload = verifyDocumentRenewalToken(token);
  if (!payload) {
    return NextResponse.json({ error: 'Invalid or expired link' }, { status: 400 });
  }
  const user = await prisma.user.findUnique({
    where: { id: payload.memberId },
    select: { id: true, firstName: true, surname: true, name: true },
  });
  const club = await prisma.club.findUnique({
    where: { id: payload.clubId },
    select: { id: true, name: true },
  });
  const settings = readDocumentExpirySettings(payload.clubId);
  const firstName =
    String(user?.firstName || '').trim() ||
    String(user?.name || '').trim().split(/\s+/)[0] ||
    'Member';
  const surname = String(user?.surname || '').trim();
  return NextResponse.json({
    clubName: club?.name || 'Club',
    memberName: `${surname} ${firstName}`.trim(),
    documentType: payload.documentType,
    documentLabel: documentLabel(String(payload.documentType)),
    dueBy: payload.dueBy,
    daysLeft: daysUntilDue(payload.dueBy),
    membershipPaymentOnly: payload.documentType === 'membership',
    alertsEnabled: settings.alertsEnabled,
  });
}

export async function POST(request: NextRequest, context: Ctx) {
  const { token } = await context.params;
  const payload = verifyDocumentRenewalToken(token);
  if (!payload) {
    return NextResponse.json({ error: 'Invalid or expired link' }, { status: 400 });
  }
  if (payload.documentType === 'membership') {
    return NextResponse.json(
      { error: 'Membership renewal uses the payment link, not a file upload.' },
      { status: 400 },
    );
  }

  const form = await request.formData().catch(() => null);
  if (!form) {
    return NextResponse.json({ error: 'Expected multipart form' }, { status: 400 });
  }
  const file = form.get('file');
  if (!(file instanceof File) || file.size <= 0) {
    return NextResponse.json({ error: 'File required' }, { status: 400 });
  }
  if (file.size > 12 * 1024 * 1024) {
    return NextResponse.json({ error: 'File too large (max 12MB)' }, { status: 400 });
  }

  const ext = (() => {
    const name = String(file.name || '');
    const m = name.match(/\.([a-zA-Z0-9]+)$/);
    return m ? m[1].toLowerCase() : 'bin';
  })();
  const allowed = new Set(['pdf', 'jpg', 'jpeg', 'png', 'webp', 'gif', 'heic']);
  if (!allowed.has(ext)) {
    return NextResponse.json({ error: 'Allowed: PDF or image' }, { status: 400 });
  }

  const uploadDir = join(
    getServerPublicDir(),
    'uploads',
    'document-renewals',
    payload.clubId,
  );
  if (!existsSync(uploadDir)) {
    await mkdir(uploadDir, { recursive: true });
  }
  const fileName = `${payload.memberId}_${payload.documentType}_${Date.now()}_${randomUUID().slice(0, 8)}.${ext}`;
  const buffer = Buffer.from(await file.arrayBuffer());
  await writeFile(join(uploadDir, fileName), buffer);
  const fileUrl = `/uploads/document-renewals/${payload.clubId}/${fileName}`;

  const user = await prisma.user.findUnique({
    where: { id: payload.memberId },
    select: { firstName: true, surname: true, name: true },
  });
  const memberName =
    [user?.surname, user?.firstName || user?.name].filter(Boolean).join(' ') || 'Member';

  const receipt = addDocumentExpiryReceipt(payload.clubId, {
    memberId: payload.memberId,
    memberName,
    documentType: payload.documentType,
    fileUrl,
    receivedAt: new Date().toISOString(),
  });

  return NextResponse.json({
    ok: true,
    receiptId: receipt.id,
    message:
      'Document received. Your profile date will update after club verification.',
  });
}
