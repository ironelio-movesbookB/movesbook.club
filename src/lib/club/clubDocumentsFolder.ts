import {
  parseClubDescriptionMeta,
  type ClubDescriptionMeta,
} from '@/lib/club/clubSidebarLabel';
import { getClubLegalDocuments } from '@/lib/club/clubLegalDocuments';
import { sanitizeRichHtml } from '@/lib/sanitizeRichHtml';
import { toMediaApiPath } from '@/lib/uploadMediaUrl';

/** Stored under public/uploads/club_documents/ */
export const CLUB_DOCUMENTS_UPLOAD_SUBDIR = 'club_documents';
export const CLUB_DOCUMENT_PDF_MAX_BYTES = 15 * 1024 * 1024;

/** Browser URL for a stored club document PDF (via /api/media for production). */
export function clubDocumentFileHref(filePath: string | null | undefined): string | undefined {
  if (!filePath?.trim()) return undefined;
  return toMediaApiPath(filePath) || filePath;
}

export type DocumentSourceKey =
  | 'courses-listprices'
  | 'courses-timetables'
  | 'services'
  | 'products-catalog'
  | 'staff'
  | 'members'
  | 'not-members'
  | 'members-pending'
  | 'members-archived'
  | 'common-rules';

export const DOCUMENT_GENERATE_SOURCES: ReadonlyArray<{
  key: DocumentSourceKey;
  label: string;
  ready: boolean;
}> = [
  { key: 'courses-listprices', label: 'Courses and their listprices', ready: true },
  { key: 'courses-timetables', label: 'Courses and the timetables', ready: true },
  { key: 'services', label: 'List of Services available', ready: true },
  { key: 'products-catalog', label: 'Catalog of products', ready: true },
  { key: 'staff', label: 'List of Staff', ready: true },
  { key: 'members', label: 'List of Members', ready: true },
  { key: 'not-members', label: 'List of Not-members', ready: true },
  { key: 'members-pending', label: 'List of Members in pending', ready: true },
  { key: 'members-archived', label: 'List of Members archived', ready: true },
  { key: 'common-rules', label: 'Common rules for the Members', ready: true },
];

export type ClubFolderDocumentType = 'html' | 'pdf' | 'generated';

/** Four document folders (tabs). Existing docs without a category stay in Management. */
export type DocumentCategory = 'management' | 'training' | 'nutrition' | 'social';

export const DOCUMENT_CATEGORIES: ReadonlyArray<{
  key: DocumentCategory;
  label: string;
}> = [
  { key: 'management', label: 'Management' },
  { key: 'training', label: 'Training' },
  { key: 'nutrition', label: 'Nutrition' },
  { key: 'social', label: 'Social & others' },
];

export type DocumentTypeFilter = 'all' | 'documents' | 'pdf' | 'generated';

export const DOCUMENT_TYPE_FILTERS: ReadonlyArray<{
  key: DocumentTypeFilter;
  label: string;
  className: string;
}> = [
  { key: 'documents', label: 'Documents', className: 'bg-amber-400 text-amber-950 hover:bg-amber-500' },
  { key: 'pdf', label: 'PDF', className: 'bg-sky-600 text-white hover:bg-sky-700' },
  { key: 'generated', label: 'PDF Generated', className: 'bg-red-800 text-white hover:bg-red-900' },
  { key: 'all', label: 'ALL', className: 'bg-gray-500 text-white hover:bg-gray-600' },
];

export function parseDocumentCategory(value: unknown): DocumentCategory {
  if (value === 'training' || value === 'nutrition' || value === 'social') return value;
  return 'management';
}

export function documentMatchesTypeFilter(
  type: DocumentsFolderListItem['type'] | ClubFolderDocumentType,
  filter: DocumentTypeFilter,
): boolean {
  if (filter === 'all') return true;
  if (filter === 'documents') {
    return type === 'html' || type === 'builtin-rules' || type === 'builtin-privacy';
  }
  if (filter === 'pdf') return type === 'pdf';
  return type === 'generated';
}

export type ClubFolderDocument = {
  id: string;
  title: string;
  type: ClubFolderDocumentType;
  /** Which of the 4 folders this document belongs to. */
  category: DocumentCategory;
  contentHtml?: string;
  filePath?: string;
  fileName?: string;
  visible: boolean;
  sourceKeys?: DocumentSourceKey[];
  createdAt: string;
  updatedAt: string;
};

export type DocumentsAiInstruction = {
  id: string;
  category: DocumentCategory;
  documentIds: string[];
  documentTitles: string[];
  instruction: string;
  createdAt: string;
};

export type ClubDocumentsFolderState = {
  /**
   * Legacy global share flag (Management). Prefer pageSharedByCategory.
   * Kept so older clubs keep working until they toggle per folder.
   */
  pageShared: boolean;
  /** Per-folder public page share. */
  pageSharedByCategory: Record<DocumentCategory, boolean>;
  /** Visibility for built-in Rules / Privacy Policy rows (Management only). */
  builtinVisible: {
    rules: boolean;
    privacyPolicy: boolean;
  };
  items: ClubFolderDocument[];
  /** Saved Instruct AI notes scoped to selected documents. */
  aiInstructions: DocumentsAiInstruction[];
};

export type DocumentsFolderListItem = {
  id: string;
  title: string;
  type: 'builtin-rules' | 'builtin-privacy' | ClubFolderDocumentType;
  category: DocumentCategory;
  visible: boolean;
  editable: boolean;
  deletable: boolean;
  duplicatable: boolean;
  filePath?: string;
  fileName?: string;
  updatedAt?: string;
  sourceKeys?: DocumentSourceKey[];
};

export const BUILTIN_RULES_ID = 'builtin-rules';
export const BUILTIN_PRIVACY_ID = 'builtin-privacy';

function newId(): string {
  const c = globalThis.crypto;
  if (c && typeof c.randomUUID === 'function') {
    return `doc_${c.randomUUID().replace(/-/g, '')}`;
  }
  return `doc_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`;
}

function emptyPageSharedByCategory(): Record<DocumentCategory, boolean> {
  return {
    management: false,
    training: false,
    nutrition: false,
    social: false,
  };
}

export function defaultDocumentsFolder(): ClubDocumentsFolderState {
  return {
    pageShared: false,
    pageSharedByCategory: emptyPageSharedByCategory(),
    builtinVisible: { rules: true, privacyPolicy: true },
    items: [],
    aiInstructions: [],
  };
}

export function isCategoryShared(
  folder: ClubDocumentsFolderState,
  category: DocumentCategory,
): boolean {
  if (folder.pageSharedByCategory?.[category]) return true;
  // Legacy: global pageShared maps to Management only.
  return category === 'management' && Boolean(folder.pageShared);
}

export function getDocumentsFolder(
  description: string | null | undefined,
): ClubDocumentsFolderState {
  const meta = parseClubDescriptionMeta(description);
  const raw = meta.documentsFolder;
  const base = defaultDocumentsFolder();
  if (!raw || typeof raw !== 'object') return base;
  const legacyShared = Boolean(raw.pageShared);
  const rawShared = (raw as { pageSharedByCategory?: Partial<Record<DocumentCategory, boolean>> })
    .pageSharedByCategory;
  const pageSharedByCategory = emptyPageSharedByCategory();
  for (const cat of DOCUMENT_CATEGORIES) {
    if (typeof rawShared?.[cat.key] === 'boolean') {
      pageSharedByCategory[cat.key] = Boolean(rawShared[cat.key]);
    } else if (cat.key === 'management' && legacyShared) {
      pageSharedByCategory.management = true;
    }
  }
  const rawAi = (raw as { aiInstructions?: DocumentsAiInstruction[] }).aiInstructions;
  return {
    pageShared: legacyShared || pageSharedByCategory.management,
    pageSharedByCategory,
    builtinVisible: {
      rules: raw.builtinVisible?.rules !== false,
      privacyPolicy: raw.builtinVisible?.privacyPolicy !== false,
    },
    items: Array.isArray(raw.items)
      ? raw.items
          .filter((item) => Boolean(item?.id && item?.title))
          .map((item) => ({
            id: String(item.id),
            title: String(item.title || 'Untitled').trim() || 'Untitled',
            type:
              item.type === 'pdf' || item.type === 'generated' || item.type === 'html'
                ? item.type
                : 'html',
            category: parseDocumentCategory(
              (item as { category?: unknown }).category,
            ),
            contentHtml: typeof item.contentHtml === 'string' ? item.contentHtml : '',
            filePath: typeof item.filePath === 'string' ? item.filePath : undefined,
            fileName: typeof item.fileName === 'string' ? item.fileName : undefined,
            visible: item.visible !== false,
            sourceKeys: Array.isArray(item.sourceKeys)
              ? (item.sourceKeys.filter(Boolean) as DocumentSourceKey[])
              : undefined,
            createdAt: String(item.createdAt || new Date().toISOString()),
            updatedAt: String(item.updatedAt || item.createdAt || new Date().toISOString()),
          }))
      : [],
    aiInstructions: Array.isArray(rawAi)
      ? rawAi
          .filter((row) => row && Array.isArray(row.documentIds) && typeof row.instruction === 'string')
          .map((row) => ({
            id: String(row.id || newId()),
            category: parseDocumentCategory(row.category),
            documentIds: row.documentIds.map(String),
            documentTitles: Array.isArray(row.documentTitles)
              ? row.documentTitles.map(String)
              : [],
            instruction: String(row.instruction || '').trim(),
            createdAt: String(row.createdAt || new Date().toISOString()),
          }))
      : [],
  };
}

export function mergeDocumentsFolderForSave(
  existingDescription: string | null | undefined,
  folder: ClubDocumentsFolderState,
): string {
  const prev = parseClubDescriptionMeta(existingDescription);
  const meta: ClubDescriptionMeta = {
    ...prev,
    createdViaForm: prev.createdViaForm ?? true,
    documentsFolder: {
      pageShared: Boolean(folder.pageSharedByCategory.management || folder.pageShared),
      pageSharedByCategory: { ...folder.pageSharedByCategory },
      builtinVisible: {
        rules: folder.builtinVisible.rules !== false,
        privacyPolicy: folder.builtinVisible.privacyPolicy !== false,
      },
      items: folder.items.map((item) => ({
        id: item.id,
        title: item.title,
        type: item.type,
        category: item.category,
        contentHtml: item.contentHtml || '',
        filePath: item.filePath,
        fileName: item.fileName,
        visible: item.visible !== false,
        sourceKeys: item.sourceKeys,
        createdAt: item.createdAt,
        updatedAt: item.updatedAt,
      })),
      aiInstructions: folder.aiInstructions,
    },
  };
  return JSON.stringify(meta);
}

export function listDocumentsFolderItems(
  description: string | null | undefined,
  opts?: {
    search?: string;
    sharedOnly?: boolean;
    category?: DocumentCategory;
    typeFilter?: DocumentTypeFilter;
  },
): DocumentsFolderListItem[] {
  const folder = getDocumentsFolder(description);
  const search = (opts?.search || '').trim().toLowerCase();
  const sharedOnly = Boolean(opts?.sharedOnly);
  const category = opts?.category ? parseDocumentCategory(opts.category) : null;
  const typeFilter = opts?.typeFilter || 'all';

  const builtin: DocumentsFolderListItem[] =
    !category || category === 'management'
      ? [
          {
            id: BUILTIN_RULES_ID,
            title: 'Rules of the Club/Team',
            type: 'builtin-rules',
            category: 'management',
            visible: folder.builtinVisible.rules,
            editable: true,
            deletable: false,
            duplicatable: true,
            updatedAt: undefined,
          },
          {
            id: BUILTIN_PRIVACY_ID,
            title: 'Privacy Policy',
            type: 'builtin-privacy',
            category: 'management',
            visible: folder.builtinVisible.privacyPolicy,
            editable: true,
            deletable: false,
            duplicatable: true,
            updatedAt: undefined,
          },
        ]
      : [];

  const custom: DocumentsFolderListItem[] = folder.items
    .filter((item) => !category || item.category === category)
    .map((item) => ({
      id: item.id,
      title: item.title,
      type: item.type,
      category: item.category,
      visible: item.visible,
      editable: item.type !== 'pdf',
      deletable: true,
      duplicatable: true,
      filePath: clubDocumentFileHref(item.filePath) || item.filePath,
      fileName: item.fileName,
      updatedAt: item.updatedAt,
      sourceKeys: item.sourceKeys,
    }));

  let rows = [...builtin, ...custom];
  if (sharedOnly) rows = rows.filter((r) => r.visible);
  if (search) rows = rows.filter((r) => r.title.toLowerCase().includes(search));
  rows = rows.filter((r) => documentMatchesTypeFilter(r.type, typeFilter));
  rows.sort((a, b) => a.title.localeCompare(b.title, undefined, { sensitivity: 'base' }));
  return rows;
}

export function findFolderDocument(
  folder: ClubDocumentsFolderState,
  docId: string,
): ClubFolderDocument | null {
  return folder.items.find((item) => item.id === docId) ?? null;
}

export function createHtmlDocument(
  folder: ClubDocumentsFolderState,
  title: string,
  contentHtml = '',
  category: DocumentCategory = 'management',
): { folder: ClubDocumentsFolderState; doc: ClubFolderDocument } {
  const now = new Date().toISOString();
  const doc: ClubFolderDocument = {
    id: newId(),
    title: title.trim() || 'Untitled document',
    type: 'html',
    category: parseDocumentCategory(category),
    contentHtml: sanitizeRichHtml(contentHtml),
    visible: true,
    createdAt: now,
    updatedAt: now,
  };
  return { folder: { ...folder, items: [...folder.items, doc] }, doc };
}

export function createPdfDocument(
  folder: ClubDocumentsFolderState,
  title: string,
  filePath: string,
  fileName: string,
  category: DocumentCategory = 'management',
): { folder: ClubDocumentsFolderState; doc: ClubFolderDocument } {
  const now = new Date().toISOString();
  const doc: ClubFolderDocument = {
    id: newId(),
    title: title.trim() || fileName.replace(/\.pdf$/i, '') || 'PDF document',
    type: 'pdf',
    category: parseDocumentCategory(category),
    filePath,
    fileName,
    visible: true,
    createdAt: now,
    updatedAt: now,
  };
  return { folder: { ...folder, items: [...folder.items, doc] }, doc };
}

export function createGeneratedDocument(
  folder: ClubDocumentsFolderState,
  title: string,
  contentHtml: string,
  sourceKeys: DocumentSourceKey[],
  pdf?: { filePath: string; fileName: string },
  category: DocumentCategory = 'management',
): { folder: ClubDocumentsFolderState; doc: ClubFolderDocument } {
  const now = new Date().toISOString();
  const doc: ClubFolderDocument = {
    id: newId(),
    title: title.trim() || 'Generated document',
    type: 'generated',
    category: parseDocumentCategory(category),
    contentHtml: sanitizeRichHtml(contentHtml),
    filePath: pdf?.filePath,
    fileName: pdf?.fileName,
    sourceKeys,
    visible: true,
    createdAt: now,
    updatedAt: now,
  };
  return { folder: { ...folder, items: [...folder.items, doc] }, doc };
}

/** Stable fingerprint for generated-doc identity (order-independent). */
export function sourceKeysFingerprint(keys: DocumentSourceKey[]): string {
  return [...new Set(keys.filter(Boolean))].sort().join('|');
}

function sameSourceKeys(
  a: DocumentSourceKey[] | undefined,
  b: DocumentSourceKey[],
): boolean {
  if (!a?.length || !b.length) return false;
  return sourceKeysFingerprint(a) === sourceKeysFingerprint(b);
}

/**
 * Generate once per section set + folder category:
 * if a generated doc with the same sourceKeys already exists, update it
 * (no duplicate rows). Returns previous PDF path when replaced.
 */
export function upsertGeneratedDocument(
  folder: ClubDocumentsFolderState,
  title: string,
  contentHtml: string,
  sourceKeys: DocumentSourceKey[],
  pdf?: { filePath: string; fileName: string },
  category: DocumentCategory = 'management',
): {
  folder: ClubDocumentsFolderState;
  doc: ClubFolderDocument;
  updated: boolean;
  /** Old PDF paths no longer referenced after this upsert (primary replace + collapsed duplicates). */
  orphanFilePaths: string[];
} {
  const cat = parseDocumentCategory(category);
  const keys = [...new Set(sourceKeys.filter(Boolean))] as DocumentSourceKey[];
  const matches = folder.items
    .map((item, index) => ({ item, index }))
    .filter(
      ({ item }) =>
        item.type === 'generated' &&
        parseDocumentCategory(item.category) === cat &&
        sameSourceKeys(item.sourceKeys, keys),
    )
    .sort((a, b) =>
      String(b.item.updatedAt || '').localeCompare(String(a.item.updatedAt || '')),
    );

  if (matches.length === 0) {
    const created = createGeneratedDocument(
      folder,
      title,
      contentHtml,
      keys,
      pdf,
      cat,
    );
    return { ...created, updated: false, orphanFilePaths: [] };
  }

  const primary = matches[0]!;
  const now = new Date().toISOString();
  const nextTitle = title.trim() || primary.item.title || 'Generated document';
  const doc: ClubFolderDocument = {
    ...primary.item,
    title: nextTitle,
    contentHtml: sanitizeRichHtml(contentHtml),
    filePath: pdf?.filePath ?? primary.item.filePath,
    fileName: pdf?.fileName ?? primary.item.fileName,
    sourceKeys: keys,
    updatedAt: now,
  };

  // Keep one row for this source set; drop older duplicates from prior generates.
  const dropped = matches.slice(1).map((m) => m.item);
  const dropIds = new Set(dropped.map((item) => item.id));
  const items = folder.items
    .filter((item) => !dropIds.has(item.id))
    .map((item) => (item.id === doc.id ? doc : item));

  const orphanCandidates = [
    primary.item.filePath,
    ...dropped.map((item) => item.filePath),
  ].filter((path): path is string => Boolean(path) && path !== doc.filePath);
  const orphanFilePaths = [...new Set(orphanCandidates)];

  return {
    folder: { ...folder, items },
    doc,
    updated: true,
    orphanFilePaths,
  };
}

export function setCategoryPageShared(
  folder: ClubDocumentsFolderState,
  category: DocumentCategory,
  shared: boolean,
): ClubDocumentsFolderState {
  const cat = parseDocumentCategory(category);
  const pageSharedByCategory = {
    ...folder.pageSharedByCategory,
    [cat]: shared,
  };
  return {
    ...folder,
    pageSharedByCategory,
    pageShared: pageSharedByCategory.management,
  };
}

export function addDocumentsAiInstruction(
  folder: ClubDocumentsFolderState,
  params: {
    category: DocumentCategory;
    documentIds: string[];
    documentTitles: string[];
    instruction: string;
  },
): ClubDocumentsFolderState {
  const instruction = params.instruction.trim();
  if (!instruction || params.documentIds.length === 0) return folder;
  const entry: DocumentsAiInstruction = {
    id: newId(),
    category: parseDocumentCategory(params.category),
    documentIds: params.documentIds.map(String),
    documentTitles: params.documentTitles.map(String),
    instruction,
    createdAt: new Date().toISOString(),
  };
  return {
    ...folder,
    aiInstructions: [...(folder.aiInstructions || []), entry],
  };
}

export function duplicateFolderDocument(
  description: string | null | undefined,
  docId: string,
): {
  folder: ClubDocumentsFolderState;
  doc: ClubFolderDocument;
  /** Original PDF path to copy on the server (do not share the same file). */
  sourceFilePath?: string;
} | null {
  const folder = getDocumentsFolder(description);
  const legal = getClubLegalDocuments(description);
  const now = new Date().toISOString();

  if (docId === BUILTIN_RULES_ID) {
    return createHtmlDocument(
      folder,
      'Rules of the Club/Team (copy)',
      legal.rulesHtml,
      'management',
    );
  }
  if (docId === BUILTIN_PRIVACY_ID) {
    return createHtmlDocument(
      folder,
      'Privacy Policy (copy)',
      legal.privacyPolicyHtml,
      'management',
    );
  }

  const source = findFolderDocument(folder, docId);
  if (!source) return null;
  const doc: ClubFolderDocument = {
    ...source,
    id: newId(),
    title: `${source.title} (copy)`,
    category: source.category || 'management',
    // Clear path until the API copies the bytes to a new file.
    filePath: undefined,
    createdAt: now,
    updatedAt: now,
  };
  return {
    folder: { ...folder, items: [...folder.items, doc] },
    doc,
    sourceFilePath: source.filePath,
  };
}

export function updateFolderDocument(
  folder: ClubDocumentsFolderState,
  docId: string,
  patch: Partial<
    Pick<ClubFolderDocument, 'title' | 'contentHtml' | 'visible' | 'filePath' | 'fileName'>
  >,
): ClubDocumentsFolderState | null {
  const idx = folder.items.findIndex((item) => item.id === docId);
  if (idx < 0) return null;
  const prev = folder.items[idx]!;
  const next: ClubFolderDocument = {
    ...prev,
    title: typeof patch.title === 'string' ? patch.title.trim() || prev.title : prev.title,
    contentHtml:
      typeof patch.contentHtml === 'string'
        ? sanitizeRichHtml(patch.contentHtml)
        : prev.contentHtml,
    visible: typeof patch.visible === 'boolean' ? patch.visible : prev.visible,
    filePath: typeof patch.filePath === 'string' ? patch.filePath : prev.filePath,
    fileName: typeof patch.fileName === 'string' ? patch.fileName : prev.fileName,
    updatedAt: new Date().toISOString(),
  };
  const items = folder.items.slice();
  items[idx] = next;
  return { ...folder, items };
}

export function deleteFolderDocument(
  folder: ClubDocumentsFolderState,
  docId: string,
): { folder: ClubDocumentsFolderState; removed: ClubFolderDocument } | null {
  const removed = findFolderDocument(folder, docId);
  if (!removed) return null;
  return {
    folder: { ...folder, items: folder.items.filter((item) => item.id !== docId) },
    removed,
  };
}

export function setBuiltinVisible(
  folder: ClubDocumentsFolderState,
  which: 'rules' | 'privacyPolicy',
  visible: boolean,
): ClubDocumentsFolderState {
  return {
    ...folder,
    builtinVisible: { ...folder.builtinVisible, [which]: visible },
  };
}

export function documentPublicHref(entityId: string, docId: string): string {
  return `/club/documents/view/${encodeURIComponent(docId)}?clubId=${encodeURIComponent(entityId)}`;
}

export function documentsPagePublicHref(
  entityId: string,
  category: DocumentCategory | 'all' = 'management',
): string {
  const folder = category === 'all' ? 'all' : parseDocumentCategory(category);
  return `/club/documents/shared?clubId=${encodeURIComponent(entityId)}&folder=${encodeURIComponent(folder)}`;
}

export function sourceLabel(key: DocumentSourceKey): string {
  return DOCUMENT_GENERATE_SOURCES.find((s) => s.key === key)?.label || key;
}
