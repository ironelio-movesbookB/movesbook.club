import { NextRequest, NextResponse } from 'next/server';
import { verifyToken } from '@/lib/auth';
import {
  CLUB_DOCUMENT_PDF_MAX_BYTES,
  DOCUMENT_CATEGORIES,
  DOCUMENT_GENERATE_SOURCES,
  addDocumentsAiInstruction,
  clubDocumentFileHref,
  createHtmlDocument,
  createPdfDocument,
  documentPublicHref,
  documentsPagePublicHref,
  getDocumentsFolder,
  isCategoryShared,
  listDocumentsFolderItems,
  parseDocumentCategory,
  setCategoryPageShared,
  upsertGeneratedDocument,
  type DocumentSourceKey,
  type DocumentTypeFilter,
} from '@/lib/club/clubDocumentsFolder';
import { generateDocumentsBundle } from '@/lib/club/clubDocumentsGenerate';
import {
  canAccessDocumentsEntity,
  saveDocumentsFolder,
} from '@/lib/club/clubDocumentsFolderAccess';
import {
  removeClubDocumentPdfIfUnreferenced,
  writeClubDocumentPdf,
} from '@/lib/club/clubDocumentsFiles';
import { parseClubDescriptionMeta } from '@/lib/club/clubSidebarLabel';
import { resolveEntityLogoUrl } from '@/lib/entity/entityLogo';

export const dynamic = 'force-dynamic';

function getUserId(request: NextRequest): string | null {
  const token = request.headers.get('authorization')?.replace('Bearer ', '');
  if (!token) return null;
  return verifyToken(token)?.userId ?? null;
}

function isSourceKey(value: string): value is DocumentSourceKey {
  return DOCUMENT_GENERATE_SOURCES.some((s) => s.key === value);
}

/** List documents folder (+ page share flag, generate source catalog). */
export async function GET(
  request: NextRequest,
  { params }: { params: { clubId: string } },
) {
  const userId = getUserId(request);
  if (!userId) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const access = await canAccessDocumentsEntity(params.clubId, userId);
  if (!access.ok) {
    return NextResponse.json({ error: 'Club not found or access denied' }, { status: 404 });
  }

  const search = request.nextUrl.searchParams.get('search') || '';
  const category = parseDocumentCategory(request.nextUrl.searchParams.get('folder'));
  const typeRaw = request.nextUrl.searchParams.get('type') || 'all';
  const typeFilter = (
    ['all', 'documents', 'pdf', 'generated'].includes(typeRaw) ? typeRaw : 'all'
  ) as DocumentTypeFilter;
  const folder = getDocumentsFolder(access.description);
  const items = listDocumentsFolderItems(access.description, {
    search,
    category,
    typeFilter,
  });
  const meta = parseClubDescriptionMeta(access.description);
  const pageShared = isCategoryShared(folder, category);

  return NextResponse.json({
    clubId: params.clubId,
    clubName: access.entityName,
    workspaceKind: access.kind,
    canEdit: access.isAdmin,
    category,
    categories: DOCUMENT_CATEGORIES,
    pageShared,
    pageSharedByCategory: folder.pageSharedByCategory,
    sharedPageUrl: documentsPagePublicHref(params.clubId, category),
    logoUrl: resolveEntityLogoUrl(meta.logoUrl),
    generateSources: DOCUMENT_GENERATE_SOURCES,
    items: items.map((item) => ({
      ...item,
      publicUrl: documentPublicHref(params.clubId, item.id),
    })),
  });
}

/**
 * Create a document:
 * - JSON `{ mode: 'html', title, contentHtml? }`
 * - JSON `{ mode: 'generate', sourceKeys: string[], title? }`
 * - multipart: `mode=pdf`, `file`, optional `title`
 *
 * Or PATCH-like via JSON `{ pageShared: boolean }` on this same route with method PATCH below.
 */
export async function POST(
  request: NextRequest,
  { params }: { params: { clubId: string } },
) {
  const userId = getUserId(request);
  if (!userId) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const access = await canAccessDocumentsEntity(params.clubId, userId);
  if (!access.ok || !access.isAdmin) {
    return NextResponse.json({ error: 'Only the club admin can edit documents' }, { status: 403 });
  }

  const folder = getDocumentsFolder(access.description);
  const contentType = request.headers.get('content-type') || '';

  try {
    if (contentType.includes('multipart/form-data')) {
      const form = await request.formData();
      const mode = String(form.get('mode') || 'pdf');
      if (mode !== 'pdf') {
        return NextResponse.json({ error: 'Unsupported multipart mode' }, { status: 400 });
      }
      const file = form.get('file');
      if (!(file instanceof File)) {
        return NextResponse.json({ error: 'PDF file is required' }, { status: 400 });
      }
      if (file.size === 0) {
        return NextResponse.json({ error: 'The file is empty' }, { status: 400 });
      }
      if (file.size > CLUB_DOCUMENT_PDF_MAX_BYTES) {
        return NextResponse.json({ error: 'PDF cannot be larger than 15MB' }, { status: 400 });
      }
      const originalName = file.name || 'document.pdf';
      const ext = (originalName.split('.').pop() || '').toLowerCase();
      if (ext !== 'pdf' && file.type !== 'application/pdf') {
        return NextResponse.json({ error: 'Only PDF files are allowed' }, { status: 400 });
      }
      const written = await writeClubDocumentPdf(
        Buffer.from(await file.arrayBuffer()),
        originalName,
      );
      const title = String(form.get('title') || '').trim();
      const category = parseDocumentCategory(form.get('category') || form.get('folder'));
      const created = createPdfDocument(
        folder,
        title,
        written.filePath,
        originalName,
        category,
      );
      await saveDocumentsFolder(access.kind, params.clubId, created.folder, access.description);
      return NextResponse.json({
        ok: true,
        document: {
          ...created.doc,
          filePath: clubDocumentFileHref(created.doc.filePath) || created.doc.filePath,
          publicUrl: documentPublicHref(params.clubId, created.doc.id),
        },
      });
    }

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
    }
    const payload = (body || {}) as {
      mode?: string;
      title?: string;
      contentHtml?: string;
      sourceKeys?: string[];
      category?: string;
      folder?: string;
    };
    const mode = payload.mode || 'html';
    const category = parseDocumentCategory(payload.category || payload.folder);

    if (mode === 'html') {
      const created = createHtmlDocument(
        folder,
        String(payload.title || '').trim() || 'Untitled document',
        typeof payload.contentHtml === 'string' ? payload.contentHtml : '',
        category,
      );
      await saveDocumentsFolder(access.kind, params.clubId, created.folder, access.description);
      return NextResponse.json({
        ok: true,
        document: {
          ...created.doc,
          publicUrl: documentPublicHref(params.clubId, created.doc.id),
        },
      });
    }

    if (mode === 'generate') {
      const sourceKeys = (payload.sourceKeys || []).filter(isSourceKey);
      if (sourceKeys.length === 0) {
        return NextResponse.json(
          { error: 'Select at least one section to generate' },
          { status: 400 },
        );
      }
      const generated = await generateDocumentsBundle({
        sourceKeys,
        adminUserId: access.adminId,
        entityId: params.clubId,
        entityName: access.entityName,
        kind: access.kind,
        description: access.description,
      });
      const title = String(payload.title || '').trim() || generated.title;
      const written = await writeClubDocumentPdf(generated.pdfBuffer, generated.fileName);

      // Same sections + folder category → update existing generated doc (no duplicates).
      const upserted = upsertGeneratedDocument(
        folder,
        title,
        generated.html,
        sourceKeys,
        { filePath: written.filePath, fileName: written.fileName },
        category,
      );
      await saveDocumentsFolder(access.kind, params.clubId, upserted.folder, access.description);
      for (const oldPath of upserted.orphanFilePaths) {
        const stillUsed = upserted.folder.items.some((item) => item.filePath === oldPath);
        await removeClubDocumentPdfIfUnreferenced(oldPath, stillUsed);
      }
      return NextResponse.json({
        ok: true,
        updated: upserted.updated,
        document: {
          ...upserted.doc,
          filePath: clubDocumentFileHref(upserted.doc.filePath) || upserted.doc.filePath,
          publicUrl: documentPublicHref(params.clubId, upserted.doc.id),
        },
      });
    }

    return NextResponse.json({ error: 'Unknown mode' }, { status: 400 });
  } catch (error) {
    console.error('POST /api/clubs/[clubId]/documents-folder:', error);
    return NextResponse.json({ error: 'Failed to create document' }, { status: 500 });
  }
}

/** Update Documents page share flag. */
export async function PATCH(
  request: NextRequest,
  { params }: { params: { clubId: string } },
) {
  const userId = getUserId(request);
  if (!userId) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const access = await canAccessDocumentsEntity(params.clubId, userId);
  if (!access.ok || !access.isAdmin) {
    return NextResponse.json({ error: 'Only the club admin can edit documents' }, { status: 403 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
  }
  const payload = (body || {}) as {
    pageShared?: boolean;
    category?: string;
    folder?: string;
    aiInstruction?: {
      documentIds?: string[];
      documentTitles?: string[];
      instruction?: string;
    };
  };
  const category = parseDocumentCategory(payload.category || payload.folder);
  let folder = getDocumentsFolder(access.description);

  if (payload.aiInstruction) {
    const documentIds = Array.isArray(payload.aiInstruction.documentIds)
      ? payload.aiInstruction.documentIds.map(String).filter(Boolean)
      : [];
    const instruction = String(payload.aiInstruction.instruction || '').trim();
    if (documentIds.length === 0 || !instruction) {
      return NextResponse.json(
        { error: 'Select documents and enter an AI instruction' },
        { status: 400 },
      );
    }
    folder = addDocumentsAiInstruction(folder, {
      category,
      documentIds,
      documentTitles: Array.isArray(payload.aiInstruction.documentTitles)
        ? payload.aiInstruction.documentTitles.map(String)
        : [],
      instruction,
    });
    await saveDocumentsFolder(access.kind, params.clubId, folder, access.description);
    return NextResponse.json({
      ok: true,
      saved: true,
      category,
      documentCount: documentIds.length,
    });
  }

  if (typeof payload.pageShared === 'boolean') {
    folder = setCategoryPageShared(folder, category, payload.pageShared);
    await saveDocumentsFolder(access.kind, params.clubId, folder, access.description);
    return NextResponse.json({
      ok: true,
      pageShared: payload.pageShared,
      category,
      sharedPageUrl: documentsPagePublicHref(params.clubId, category),
    });
  }

  return NextResponse.json({ error: 'Nothing to update' }, { status: 400 });
}
