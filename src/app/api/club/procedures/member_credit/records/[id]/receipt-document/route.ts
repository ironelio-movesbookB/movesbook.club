import { randomUUID } from 'crypto';
import { existsSync } from 'fs';
import { mkdir, readFile, unlink, writeFile } from 'fs/promises';
import { join } from 'path';
import { NextRequest, NextResponse } from 'next/server';
import { Prisma } from '@prisma/client';
import { getClubAuthContext } from '@/lib/procedures';
import { prisma } from '@/lib/prisma';

export const dynamic = 'force-dynamic';

type RouteContext = { params: { id: string } };

const MAX_FILE_BYTES = 15 * 1024 * 1024;
const FILE_TYPES: Record<string, string> = {
  'application/pdf': 'pdf',
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

function metadataObject(value: Prisma.JsonValue | null): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function safeFilePath(storageKey: unknown, clubId: string, recordId: string): string | null {
  if (typeof storageKey !== 'string' || !/^[0-9a-f-]+\.(jpg|png|webp|pdf)$/i.test(storageKey)) {
    return null;
  }
  return join(
    process.cwd(),
    'private_uploads',
    'member-credit-receipts',
    clubId,
    recordId,
    storageKey,
  );
}

async function findRecord(id: string, clubId: string) {
  return prisma.procedureRecord.findFirst({
    where: {
      id,
      clubId,
      procedureType: { code: 'member_credit' },
      status: 'ACTIVE',
    },
    select: { id: true, clubId: true, metadata: true },
  });
}

function documentFromMetadata(
  metadata: Record<string, unknown>,
  clubId: string,
  recordId: string,
) {
  const document = metadata.memberCreditReceiptDocument;
  if (!document || typeof document !== 'object') return null;
  const value = document as Record<string, unknown>;
  if (
    typeof value.name !== 'string' ||
    typeof value.storageKey !== 'string' ||
    typeof value.contentType !== 'string'
  ) return null;
  if (!safeFilePath(value.storageKey, clubId, recordId)) return null;
  return {
    name: value.name,
    contentType: value.contentType,
    storageKey: value.storageKey,
    url: `/api/club/procedures/member_credit/records/${encodeURIComponent(recordId)}/receipt-document`,
  };
}

export async function GET(request: NextRequest, { params }: RouteContext) {
  try {
    const auth = await getClubAuthContext(request);
    if ('error' in auth) return auth.error;

    const record = await findRecord(params.id, auth.ctx.club.id);
    if (!record) return NextResponse.json({ error: 'Member credit not found' }, { status: 404 });
    const document = documentFromMetadata(
      metadataObject(record.metadata),
      record.clubId,
      record.id,
    );
    if (!document) return NextResponse.json({ error: 'Receipt document not found' }, { status: 404 });

    const filePath = safeFilePath(document.storageKey, record.clubId, record.id);
    if (!filePath || !existsSync(filePath)) {
      return NextResponse.json({ error: 'Receipt document file is missing' }, { status: 404 });
    }
    return new NextResponse(await readFile(filePath), {
      headers: {
        'Content-Type': document.contentType,
        'Content-Disposition': `inline; filename*=UTF-8''${encodeURIComponent(document.name)}`,
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch (error) {
    console.error('GET member credit receipt document:', error);
    return NextResponse.json({ error: 'Failed to load receipt document' }, { status: 500 });
  }
}

export async function POST(request: NextRequest, { params }: RouteContext) {
  try {
    const auth = await getClubAuthContext(request);
    if ('error' in auth) return auth.error;

    const record = await findRecord(params.id, auth.ctx.club.id);
    if (!record) return NextResponse.json({ error: 'Member credit not found' }, { status: 404 });

    const formData = await request.formData();
    const file = formData.get('file');
    if (!(file instanceof File) || file.size === 0) {
      return NextResponse.json({ error: 'Select a signed receipt file' }, { status: 400 });
    }
    const extension = FILE_TYPES[file.type];
    if (!extension) {
      return NextResponse.json(
        { error: 'Receipt must be a PDF, JPG, PNG, or WebP file' },
        { status: 400 },
      );
    }
    if (file.size > MAX_FILE_BYTES) {
      return NextResponse.json({ error: 'Receipt file must be 15 MB or smaller' }, { status: 400 });
    }

    const storageKey = `${randomUUID()}.${extension}`;
    const directory = join(
      process.cwd(),
      'private_uploads',
      'member-credit-receipts',
      record.clubId,
      record.id,
    );
    await mkdir(directory, { recursive: true });
    const filePath = join(directory, storageKey);
    await writeFile(filePath, Buffer.from(await file.arrayBuffer()));

    const metadata = metadataObject(record.metadata);
    const previousDocument = metadata.memberCreditReceiptDocument;
    const name =
      file.name.split(/[\\/]/).pop()?.replace(/[\u0000-\u001f\u007f]/g, '').trim() ||
      `receipt.${extension}`;
    const storedDocument = {
      name: name.slice(0, 160),
      contentType: file.type,
      storageKey,
      url: `/api/club/procedures/member_credit/records/${encodeURIComponent(record.id)}/receipt-document`,
    };

    try {
      await prisma.procedureRecord.update({
        where: { id: record.id },
        data: {
          metadata: {
            ...metadata,
            memberCreditReceiptDocument: storedDocument,
          } as Prisma.InputJsonValue,
        },
      });
    } catch (error) {
      await unlink(filePath);
      throw error;
    }

    const previousPath = safeFilePath(
      previousDocument && typeof previousDocument === 'object'
        ? (previousDocument as Record<string, unknown>).storageKey
        : null,
      record.clubId,
      record.id,
    );
    if (previousPath && previousPath !== filePath && existsSync(previousPath)) {
      await unlink(previousPath);
    }

    return NextResponse.json({
      document: {
        name: storedDocument.name,
        url: storedDocument.url,
        contentType: storedDocument.contentType,
      },
    });
  } catch (error) {
    console.error('POST member credit receipt document:', error);
    return NextResponse.json({ error: 'Failed to save receipt document' }, { status: 500 });
  }
}