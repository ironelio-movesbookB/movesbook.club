'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import {
  Copy,
  Eye,
  FilePlus2,
  FileText,
  Link2,
  Mail,
  Pencil,
  Share2,
  Sparkles,
  Trash2,
  Upload,
  Wand2,
  X,
} from 'lucide-react';
import ShareModal from '@/components/ShareModal';
import DocumentsShareModal from '@/components/club/documents/DocumentsShareModal';
import DocumentsInstructAiModal from '@/components/club/documents/DocumentsInstructAiModal';
import PromocodeConfirmModal from '@/components/promocodes/PromocodeConfirmModal';
import { useClubWorkspace } from '@/contexts/ClubWorkspaceContext';
import { getAuthHeaders } from '@/lib/club/servicePurchasesClient';
import {
  DOCUMENT_CATEGORIES,
  DOCUMENT_TYPE_FILTERS,
  type DocumentCategory,
  type DocumentSourceKey,
  type DocumentTypeFilter,
} from '@/lib/club/clubDocumentsFolder';

type GenerateSource = {
  key: DocumentSourceKey;
  label: string;
  ready: boolean;
};

type FolderItem = {
  id: string;
  title: string;
  type: string;
  category?: DocumentCategory;
  visible: boolean;
  editable: boolean;
  deletable: boolean;
  duplicatable: boolean;
  publicUrl: string;
  filePath?: string;
  fileName?: string;
  updatedAt?: string;
  sourceKeys?: DocumentSourceKey[];
};

type AddMode = 'menu' | 'html' | 'pdf' | 'generate' | null;

export default function ClubDocumentsFolderPage() {
  const { selectedClubId } = useClubWorkspace();
  const [clubId, setClubId] = useState(selectedClubId || '');
  const [clubName, setClubName] = useState('');
  const [workspaceKind, setWorkspaceKind] = useState<'club' | 'team'>('club');
  const [canEdit, setCanEdit] = useState(false);
  const [category, setCategory] = useState<DocumentCategory>('management');
  const [typeFilter, setTypeFilter] = useState<DocumentTypeFilter>('all');
  const [pageShared, setPageShared] = useState(false);
  const [pageSharedByCategory, setPageSharedByCategory] = useState<
    Partial<Record<DocumentCategory, boolean>>
  >({});
  const [sharedPageUrl, setSharedPageUrl] = useState('');
  const [openPageMenu, setOpenPageMenu] = useState(false);
  const [page, setPage] = useState(1);
  const [pageInput, setPageInput] = useState('1');
  const [pageSize, setPageSize] = useState<10 | 20 | 50>(10);
  const [items, setItems] = useState<FolderItem[]>([]);
  const [generateSources, setGenerateSources] = useState<GenerateSource[]>([]);
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [addMode, setAddMode] = useState<AddMode>(null);
  const [newTitle, setNewTitle] = useState('');
  const [pdfFile, setPdfFile] = useState<File | null>(null);
  const [selectedSources, setSelectedSources] = useState<DocumentSourceKey[]>([]);
  const [selectedDocIds, setSelectedDocIds] = useState<string[]>([]);
  const [instructAiOpen, setInstructAiOpen] = useState(false);
  const [aiInstruction, setAiInstruction] = useState('');
  const [aiError, setAiError] = useState('');
  const [aiSaving, setAiSaving] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [mailOpen, setMailOpen] = useState(false);
  const [shareUrl, setShareUrl] = useState('');
  const [shareTitle, setShareTitle] = useState('Share document');
  const [mailDoc, setMailDoc] = useState<FolderItem | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<FolderItem | null>(null);
  const [linkTarget, setLinkTarget] = useState<{ title: string; url: string } | null>(null);
  const [linkCopied, setLinkCopied] = useState(false);

  useEffect(() => {
    setClubId(selectedClubId || localStorage.getItem('selectedClub') || '');
  }, [selectedClubId]);

  const load = useCallback(async () => {
    if (!clubId) {
      setLoading(false);
      setError('Select a club first.');
      return;
    }
    try {
      setLoading(true);
      setError('');
      const params = new URLSearchParams();
      if (search) params.set('search', search);
      params.set('folder', category);
      params.set('type', typeFilter);
      const qs = `?${params.toString()}`;
      const res = await fetch(
        `/api/clubs/${encodeURIComponent(clubId)}/documents-folder${qs}`,
        { headers: getAuthHeaders() },
      );
      const data = (await res.json()) as {
        error?: string;
        clubName?: string;
        workspaceKind?: 'club' | 'team';
        canEdit?: boolean;
        pageShared?: boolean;
        pageSharedByCategory?: Partial<Record<DocumentCategory, boolean>>;
        sharedPageUrl?: string;
        items?: FolderItem[];
        generateSources?: GenerateSource[];
      };
      if (!res.ok) throw new Error(data.error || 'Failed to load documents');
      setClubName(data.clubName || '');
      setWorkspaceKind(data.workspaceKind === 'team' ? 'team' : 'club');
      setCanEdit(Boolean(data.canEdit));
      setPageShared(Boolean(data.pageShared));
      setPageSharedByCategory(data.pageSharedByCategory || {});
      setSharedPageUrl(data.sharedPageUrl || '');
      setItems(data.items || []);
      setGenerateSources(data.generateSources || []);
      setSelectedDocIds([]);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load');
    } finally {
      setLoading(false);
    }
  }, [clubId, search, category, typeFilter]);

  useEffect(() => {
    void load();
  }, [load]);

  const selectedDocs = useMemo(
    () => items.filter((item) => selectedDocIds.includes(item.id)),
    [items, selectedDocIds],
  );

  const toggleSelectDoc = (id: string) => {
    setSelectedDocIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  const totalPages = Math.max(1, Math.ceil(items.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const pageItems = items.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  useEffect(() => {
    setPage(1);
    setPageInput('1');
    setOpenPageMenu(false);
  }, [category, search, typeFilter, pageSize, clubId]);

  useEffect(() => {
    setPageInput(String(currentPage));
  }, [currentPage]);

  const goToPage = (next: number) => {
    const safe = Math.min(totalPages, Math.max(1, next));
    setPage(safe);
    setPageInput(String(safe));
  };

  const openDocumentsPage = (folder: DocumentCategory | 'all') => {
    if (!clubId) return;
    const path = `/club/documents/shared?clubId=${encodeURIComponent(clubId)}&folder=${encodeURIComponent(folder)}`;
    setOpenPageMenu(false);
    window.open(absoluteUrl(path), '_blank', 'noopener,noreferrer');
  };

  const toggleSelectAllVisible = () => {
    if (pageItems.length === 0) return;
    const pageIds = pageItems.map((item) => item.id);
    const allSelected = pageIds.every((id) => selectedDocIds.includes(id));
    if (allSelected) {
      setSelectedDocIds((prev) => prev.filter((id) => !pageIds.includes(id)));
      return;
    }
    setSelectedDocIds((prev) => [...new Set([...prev, ...pageIds])]);
  };

  const entityWord = workspaceKind === 'team' ? 'Team' : 'Club';

  const absoluteUrl = useCallback((path: string) => {
    if (typeof window === 'undefined') return path;
    try {
      return new URL(path, window.location.origin).toString();
    } catch {
      return path;
    }
  }, []);

  const togglePageShared = async () => {
    if (!canEdit || !clubId) return;
    try {
      setBusy(true);
      setMessage('');
      const next = !pageShared;
      const res = await fetch(`/api/clubs/${encodeURIComponent(clubId)}/documents-folder`, {
        method: 'PATCH',
        headers: getAuthHeaders(),
        body: JSON.stringify({ pageShared: next, category }),
      });
      const data = (await res.json()) as { error?: string; sharedPageUrl?: string };
      if (!res.ok) throw new Error(data.error || 'Failed to update share');
      setPageShared(next);
      setPageSharedByCategory((prev) => ({ ...prev, [category]: next }));
      if (data.sharedPageUrl) setSharedPageUrl(data.sharedPageUrl);
      setMessage(
        next
          ? 'Shared ON — public page lists Visible documents only. Use “Open shared page” to verify.'
          : 'Shared OFF — public Documents page returns unavailable. Single-document Get links still work.',
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to update share');
    } finally {
      setBusy(false);
    }
  };

  const saveAiInstruction = async () => {
    if (!canEdit || !clubId || selectedDocs.length === 0) return;
    try {
      setAiSaving(true);
      setAiError('');
      const res = await fetch(`/api/clubs/${encodeURIComponent(clubId)}/documents-folder`, {
        method: 'PATCH',
        headers: getAuthHeaders(),
        body: JSON.stringify({
          category,
          aiInstruction: {
            documentIds: selectedDocs.map((d) => d.id),
            documentTitles: selectedDocs.map((d) => d.title),
            instruction: aiInstruction.trim(),
          },
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error || 'Failed to save AI instruction');
      setInstructAiOpen(false);
      setAiInstruction('');
      setMessage(
        `AI instruction saved for ${selectedDocs.length} selected document${selectedDocs.length === 1 ? '' : 's'}.`,
      );
    } catch (e) {
      setAiError(e instanceof Error ? e.message : 'Failed to save AI instruction');
    } finally {
      setAiSaving(false);
    }
  };

  const toggleVisible = async (item: FolderItem) => {
    if (!canEdit || !clubId) return;
    try {
      setBusy(true);
      const res = await fetch(
        `/api/clubs/${encodeURIComponent(clubId)}/documents-folder/${encodeURIComponent(item.id)}`,
        {
          method: 'PATCH',
          headers: getAuthHeaders(),
          body: JSON.stringify({ visible: !item.visible }),
        },
      );
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error || 'Failed to update');
      setItems((prev) =>
        prev.map((row) => (row.id === item.id ? { ...row, visible: !row.visible } : row)),
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to update');
    } finally {
      setBusy(false);
    }
  };

  const duplicateDoc = async (item: FolderItem) => {
    if (!canEdit || !clubId) return;
    try {
      setBusy(true);
      const res = await fetch(
        `/api/clubs/${encodeURIComponent(clubId)}/documents-folder/${encodeURIComponent(item.id)}?action=duplicate`,
        { method: 'PATCH', headers: getAuthHeaders() },
      );
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error || 'Duplicate failed');
      setMessage(`Duplicated “${item.title}”.`);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Duplicate failed');
    } finally {
      setBusy(false);
    }
  };

  const deleteDoc = async (item: FolderItem) => {
    if (!canEdit || !clubId || !item.deletable) return;
    try {
      setBusy(true);
      const res = await fetch(
        `/api/clubs/${encodeURIComponent(clubId)}/documents-folder/${encodeURIComponent(item.id)}`,
        { method: 'DELETE', headers: getAuthHeaders() },
      );
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error || 'Delete failed');
      setMessage(`Deleted “${item.title}”.`);
      setDeleteTarget(null);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Delete failed');
    } finally {
      setBusy(false);
    }
  };

  const openGetLink = (item: FolderItem) => {
    setLinkCopied(false);
    setLinkTarget({ title: item.title, url: absoluteUrl(item.publicUrl) });
  };

  const copyGetLink = async () => {
    if (!linkTarget) return;
    try {
      await navigator.clipboard.writeText(linkTarget.url);
      setLinkCopied(true);
      setMessage('Link copied to clipboard.');
    } catch {
      try {
        const input = document.getElementById(
          'documents-get-link-input',
        ) as HTMLInputElement | null;
        input?.select();
        document.execCommand('copy');
        setLinkCopied(true);
        setMessage('Link copied to clipboard.');
      } catch {
        setError('Could not copy. Select the link and copy manually.');
      }
    }
  };

  const openShare = (item: FolderItem) => {
    setMailDoc(item);
    setShareTitle(item.title);
    setShareUrl(absoluteUrl(item.publicUrl));
    setShareOpen(true);
  };

  const openMail = (item: FolderItem) => {
    setMailDoc(item);
    setShareTitle(item.title);
    setShareUrl(absoluteUrl(item.publicUrl));
    setMailOpen(true);
  };

  const createHtml = async () => {
    if (!canEdit || !clubId) return;
    const title = newTitle.trim();
    if (!title) {
      setError('Enter a document title.');
      return;
    }
    try {
      setBusy(true);
      setError('');
      const res = await fetch(`/api/clubs/${encodeURIComponent(clubId)}/documents-folder`, {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({ mode: 'html', title, category }),
      });
      const data = (await res.json()) as { error?: string; document?: { id: string } };
      if (!res.ok) throw new Error(data.error || 'Create failed');
      setAddMode(null);
      setNewTitle('');
      setMessage('Document created. Opening editor…');
      if (data.document?.id) {
        window.location.href = `/club/documents-editor?clubId=${encodeURIComponent(clubId)}&docId=${encodeURIComponent(data.document.id)}`;
        return;
      }
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Create failed');
    } finally {
      setBusy(false);
    }
  };

  const createPdf = async () => {
    if (!canEdit || !clubId || !pdfFile) {
      setError('Choose a PDF file.');
      return;
    }
    try {
      setBusy(true);
      setError('');
      const form = new FormData();
      form.set('mode', 'pdf');
      form.set('file', pdfFile);
      form.set('category', category);
      if (newTitle.trim()) form.set('title', newTitle.trim());
      const token =
        typeof window !== 'undefined' ? localStorage.getItem('token') : null;
      const res = await fetch(`/api/clubs/${encodeURIComponent(clubId)}/documents-folder`, {
        method: 'POST',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        body: form,
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error || 'Upload failed');
      setAddMode(null);
      setNewTitle('');
      setPdfFile(null);
      setMessage('PDF uploaded.');
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Upload failed');
    } finally {
      setBusy(false);
    }
  };

  const createGenerated = async () => {
    if (!canEdit || !clubId) return;
    if (selectedSources.length === 0) {
      setError('Select at least one section.');
      return;
    }
    try {
      setBusy(true);
      setError('');
      const res = await fetch(`/api/clubs/${encodeURIComponent(clubId)}/documents-folder`, {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({
          mode: 'generate',
          sourceKeys: selectedSources,
          title: newTitle.trim() || undefined,
          category,
        }),
      });
      const data = (await res.json()) as {
        error?: string;
        updated?: boolean;
        document?: { id: string };
      };
      if (!res.ok) throw new Error(data.error || 'Generate failed');
      setAddMode(null);
      setNewTitle('');
      setSelectedSources([]);
      setMessage(
        data.updated
          ? 'PDF updated — the existing document for these sections was refreshed (no duplicate).'
          : 'PDF generated and saved in the Documents folder.',
      );
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Generate failed');
    } finally {
      setBusy(false);
    }
  };

  const editHref = useCallback(
    (item: FolderItem) => {
      if (!clubId) return '#';
      if (item.type === 'builtin-rules') {
        return `/club/documents-editor?clubId=${encodeURIComponent(clubId)}&tab=rules`;
      }
      if (item.type === 'builtin-privacy') {
        return `/club/documents-editor?clubId=${encodeURIComponent(clubId)}&tab=privacy-policy`;
      }
      return `/club/documents-editor?clubId=${encodeURIComponent(clubId)}&docId=${encodeURIComponent(item.id)}`;
    },
    [clubId],
  );

  const typeLabel = useMemo(
    () =>
      ({
        'builtin-rules': 'Rules',
        'builtin-privacy': 'Privacy',
        html: 'Document',
        pdf: 'PDF',
        generated: 'Generated',
      }) as Record<string, string>,
    [],
  );

  const sourceLabelByKey = useMemo(() => {
    const map = new Map<string, string>();
    for (const src of generateSources) map.set(src.key, src.label);
    return map;
  }, [generateSources]);

  const pageRef = useRef<HTMLDivElement>(null);
  const tipAnchorRef = useRef<HTMLElement | null>(null);
  const includedTipOpenRef = useRef(false);
  const [includedTip, setIncludedTip] = useState<{
    labels: string[];
    left: number;
    top: number;
  } | null>(null);

  const closeIncludedTip = useCallback(() => {
    includedTipOpenRef.current = false;
    tipAnchorRef.current = null;
    setIncludedTip(null);
  }, []);

  const placeIncludedTip = useCallback((labels: string[], anchor: HTMLElement) => {
    if (!includedTipOpenRef.current) return;
    if (!anchor.isConnected) {
      closeIncludedTip();
      return;
    }
    const rect = anchor.getBoundingClientRect();
    const width = 224;
    const height = 36 + labels.length * 18;
    const left = Math.min(Math.max(8, rect.left), window.innerWidth - width - 8);
    const below = rect.bottom + 6;
    const top = below + height > window.innerHeight - 8 ? Math.max(8, rect.top - height - 6) : below;
    setIncludedTip({ labels, left, top });
  }, [closeIncludedTip]);

  const openIncludedTip = (labels: string[], anchor: HTMLElement) => {
    includedTipOpenRef.current = true;
    tipAnchorRef.current = anchor;
    placeIncludedTip(labels, anchor);
  };

  const includedTipOpen = includedTip !== null;
  useEffect(() => {
    if (!includedTipOpen) return;
    const place = () => {
      if (!includedTipOpenRef.current) return;
      const anchor = tipAnchorRef.current;
      if (!anchor || !includedTip) return;
      placeIncludedTip(includedTip.labels, anchor);
    };
    const onPointerDown = (event: PointerEvent) => {
      const anchor = tipAnchorRef.current;
      if (anchor && event.target instanceof Node && anchor.contains(event.target)) return;
      closeIncludedTip();
    };
    window.addEventListener('scroll', place, true);
    window.addEventListener('resize', place);
    document.addEventListener('pointerdown', onPointerDown);
    return () => {
      window.removeEventListener('scroll', place, true);
      window.removeEventListener('resize', place);
      document.removeEventListener('pointerdown', onPointerDown);
    };
  }, [includedTipOpen, includedTip, placeIncludedTip, closeIncludedTip]);

  const renderFolderTitle = (item: FolderItem) => {
    const keys = item.sourceKeys || [];
    if (item.type !== 'generated' || keys.length === 0) {
      return item.title;
    }
    const labels = keys.map((key) => sourceLabelByKey.get(key) || key);
    const countMatch = item.title.match(/^(.*)\((\d+)\)\s*$/);
    const countText = countMatch?.[2] ?? String(keys.length);
    const prefix = countMatch ? countMatch[1] : `${item.title} `;
    return (
      <span className="inline">
        {prefix}
        <button
          type="button"
          className="cursor-help rounded px-0.5 font-semibold text-teal-800 underline decoration-dotted underline-offset-2 outline-none focus-visible:ring-2 focus-visible:ring-teal-600"
          aria-label={`Includes ${labels.length} document${labels.length === 1 ? '' : 's'}`}
          onMouseEnter={(event) => openIncludedTip(labels, event.currentTarget)}
          onMouseLeave={() => closeIncludedTip()}
          onFocus={(event) => openIncludedTip(labels, event.currentTarget)}
          onBlur={() => closeIncludedTip()}
        >
          ({countText})
        </button>
      </span>
    );
  };

  return (
    <div ref={pageRef} className="mx-auto w-full max-w-6xl px-3 py-4 sm:px-4 sm:py-6 lg:px-6">
      <section className="overflow-visible rounded-md border border-gray-200 bg-white shadow-sm">
        <div className="border-b border-gray-200 bg-gray-50 px-4 py-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0">
              <p className="text-sm text-gray-500">
                Club&apos;s management / General settings
              </p>
              <h1 className="mt-0.5 text-xl font-semibold text-gray-950">Documents</h1>
              <p className="mt-1 text-sm text-gray-600">
                Rules, Privacy Policy, PDFs, and generated reports for this{' '}
                {entityWord.toLowerCase()}
                {clubName ? (
                  <>
                    {' '}
                    · <span className="font-medium text-gray-800">{clubName}</span>
                  </>
                ) : null}
              </p>
            </div>
          </div>
          <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            {canEdit ? (
              <button
                type="button"
                onClick={() => {
                  setAddMode('menu');
                  setError('');
                  setNewTitle('');
                  setPdfFile(null);
                  setSelectedSources([]);
                }}
                className="inline-flex h-9 shrink-0 items-center gap-2 self-start rounded-md bg-red-700 px-3 text-sm font-semibold uppercase tracking-wide text-white hover:bg-red-800"
              >
                <FilePlus2 className="h-4 w-4" />
                + Add document
              </button>
            ) : (
              <span />
            )}
            <div className="flex flex-wrap items-center gap-2 sm:justify-end">
              {DOCUMENT_CATEGORIES.map((cat) => {
                const active = category === cat.key;
                return (
                  <button
                    key={cat.key}
                    type="button"
                    onClick={() => {
                      setCategory(cat.key);
                      setTypeFilter('all');
                      setMessage('');
                      setError('');
                    }}
                    className={`inline-flex h-9 items-center rounded-md border px-3 text-sm font-semibold ${
                      active
                        ? 'border-red-700 bg-white text-red-700'
                        : 'border-red-300 bg-white text-red-600 hover:border-red-500'
                    }`}
                  >
                    {cat.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <div className="grid gap-0 border-b border-gray-200 md:grid-cols-[1fr_auto] md:items-center">
          <div className="flex flex-wrap items-center gap-3 px-4 py-3">
            <span className="text-sm font-medium text-gray-700">Public page</span>
            <button
              type="button"
              role="switch"
              aria-checked={pageShared}
              disabled={!canEdit || busy}
              onClick={() => void togglePageShared()}
              className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition disabled:opacity-50 ${
                pageShared ? 'bg-teal-700' : 'bg-gray-300'
              }`}
              title="Turn the public Documents page on or off"
            >
              <span
                className={`inline-block h-5 w-5 rounded-full bg-white shadow transition ${
                  pageShared ? 'translate-x-6' : 'translate-x-1'
                }`}
              />
            </button>
            <span
              className={`text-sm font-semibold ${
                pageShared ? 'text-teal-800' : 'text-gray-500'
              }`}
            >
              {pageShared ? 'Shared' : 'Not shared'}
            </span>
            <span className="hidden text-sm text-gray-500 sm:inline">
              · Visible docs only on the public list
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2 border-t border-gray-100 px-4 py-3 md:border-t-0 md:justify-end">
            {sharedPageUrl ? (
              <>
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setOpenPageMenu((open) => !open)}
                    className="inline-flex h-9 items-center rounded-md border border-gray-300 bg-white px-3 text-sm font-semibold text-gray-800 hover:bg-gray-50"
                    aria-expanded={openPageMenu}
                    aria-haspopup="menu"
                  >
                    Open page
                  </button>
                  {openPageMenu ? (
                    <div
                      role="menu"
                      className="absolute right-0 z-20 mt-1 w-56 rounded-md border border-gray-200 bg-white py-1 shadow-lg"
                    >
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => openDocumentsPage(category)}
                        className="block w-full px-3 py-2 text-left text-sm text-gray-800 hover:bg-gray-50"
                      >
                        Current section
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => openDocumentsPage('all')}
                        className="block w-full px-3 py-2 text-left text-sm text-gray-800 hover:bg-gray-50"
                      >
                        All the sections
                      </button>
                      <div className="my-1 border-t border-gray-100" />
                      {DOCUMENT_CATEGORIES.map((cat) => (
                        <button
                          key={cat.key}
                          type="button"
                          role="menuitem"
                          onClick={() => openDocumentsPage(cat.key)}
                          className="block w-full px-3 py-2 text-left text-sm text-gray-800 hover:bg-gray-50"
                        >
                          {cat.label}
                          {pageSharedByCategory[cat.key] ? '' : ' · not shared'}
                        </button>
                      ))}
                    </div>
                  ) : null}
                </div>
                <button
                  type="button"
                  disabled={!pageShared}
                  onClick={() => {
                    setMailDoc(null);
                    setShareTitle('Documents');
                    setShareUrl(absoluteUrl(sharedPageUrl));
                    setShareOpen(true);
                  }}
                  className="inline-flex h-9 items-center gap-1.5 rounded-md border border-gray-300 bg-white px-3 text-sm font-semibold text-gray-800 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-40"
                  title={
                    pageShared
                      ? 'Share the public Documents page'
                      : 'Turn Shared on before sharing the page'
                  }
                >
                  <Share2 className="h-4 w-4" />
                  Share
                </button>
              </>
            ) : null}
            {canEdit ? (
              <button
                type="button"
                onClick={() => {
                  setAiError('');
                  setAiInstruction('');
                  setInstructAiOpen(true);
                }}
                disabled={selectedDocs.length === 0}
                className="inline-flex h-9 items-center gap-1.5 rounded-md border border-red-300 bg-white px-3 text-sm font-semibold text-red-700 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-40"
                title={
                  selectedDocs.length
                    ? 'Instruct AI using the selected documents'
                    : 'Select one or more documents first'
                }
              >
                <Sparkles className="h-4 w-4" />
                Instruct AI
              </button>
            ) : null}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 border-b border-gray-200 px-4 py-3">
          <input
            type="search"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') setSearch(searchInput.trim());
            }}
            placeholder="Search documents…"
            className="min-w-[200px] h-9 flex-1 rounded-md border border-gray-300 px-3 text-sm"
          />
          <button
            type="button"
            onClick={() => setSearch(searchInput.trim())}
            className="inline-flex h-9 items-center rounded-md bg-gray-900 px-3 text-sm font-semibold text-white hover:bg-gray-800"
          >
            Search
          </button>
          {DOCUMENT_TYPE_FILTERS.map((filter) => {
            const active = typeFilter === filter.key;
            return (
              <button
                key={filter.key}
                type="button"
                onClick={() => setTypeFilter(filter.key)}
                className={`inline-flex h-9 items-center rounded-md px-3 text-sm font-semibold ${filter.className} ${
                  active ? 'ring-2 ring-offset-1 ring-gray-900' : 'opacity-90'
                }`}
              >
                {filter.label}
              </button>
            );
          })}
          {search ? (
            <button
              type="button"
              onClick={() => {
                setSearch('');
                setSearchInput('');
              }}
              className="inline-flex h-9 items-center rounded-md border border-gray-300 bg-white px-3 text-sm font-semibold text-gray-700 hover:bg-gray-50"
            >
              Clear
            </button>
          ) : null}
        </div>

        <div className="px-4 py-3">
          {message ? <p className="mb-3 text-sm text-teal-700">{message}</p> : null}
          {error ? <p className="mb-3 text-sm text-red-600">{error}</p> : null}

          <div className="mb-3 flex flex-wrap items-center gap-3 text-sm">
            <label className="flex items-center gap-2 text-gray-700">
              Records
              <select
                value={pageSize}
                onChange={(event) => setPageSize(Number(event.target.value) as 10 | 20 | 50)}
                className="rounded border border-gray-300 px-2 py-1"
                aria-label="Records to show for each page"
              >
                <option value={10}>10</option>
                <option value={20}>20</option>
                <option value={50}>50</option>
              </select>
            </label>
            <div className="flex items-center gap-1">
              <button
                type="button"
                disabled={currentPage <= 1}
                onClick={() => goToPage(currentPage - 1)}
                className="rounded border border-gray-300 px-2 py-1 disabled:opacity-40"
              >
                Prev
              </button>
              <label className="flex items-center gap-1 text-gray-700">
                Page
                <input
                  type="number"
                  min={1}
                  max={totalPages}
                  value={pageInput}
                  onChange={(event) => setPageInput(event.target.value)}
                  onBlur={() => goToPage(Number(pageInput) || 1)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') goToPage(Number(pageInput) || 1);
                  }}
                  className="w-14 rounded border border-gray-300 px-2 py-1"
                  aria-label="Page number to open"
                />
                <span className="text-gray-500">/ {totalPages}</span>
              </label>
              <button
                type="button"
                disabled={currentPage >= totalPages}
                onClick={() => goToPage(currentPage + 1)}
                className="rounded border border-gray-300 px-2 py-1 disabled:opacity-40"
              >
                Next
              </button>
            </div>
            <span className="text-gray-500">
              {items.length} document{items.length === 1 ? '' : 's'}
            </span>
          </div>

          {loading ? (
            <p className="py-8 text-center text-sm text-gray-500">Loading…</p>
          ) : (
            <div className="overflow-x-auto rounded-md border border-gray-300">
              <table className="w-full min-w-[36rem] table-fixed border-separate border-spacing-0 text-sm">
            <thead className="bg-teal-800 text-white">
              <tr>
                <th className="w-10 border border-gray-300 px-3 py-2 text-center">
                  <input
                    type="checkbox"
                    checked={
                      pageItems.length > 0 &&
                      pageItems.every((item) => selectedDocIds.includes(item.id))
                    }
                    disabled={pageItems.length === 0}
                    onChange={toggleSelectAllVisible}
                    title="Select all for Instruct AI"
                    aria-label="Select all documents for Instruct AI"
                  />
                </th>
                <th className="border border-gray-300 px-3 py-2 text-left">Title</th>
                <th className="w-28 border border-gray-300 px-3 py-2 text-left">Type</th>
                <th className="w-20 border border-gray-300 px-3 py-2 text-center">Visible</th>
                <th className="w-72 border border-gray-300 px-3 py-2 text-left">Options</th>
              </tr>
            </thead>
            <tbody>
              {items.length === 0 ? (
                <tr>
                  <td colSpan={5} className="border border-gray-300 px-3 py-8 text-center text-gray-500">
                    No documents found.
                  </td>
                </tr>
              ) : (
                pageItems.map((item) => (
                  <tr key={item.id} className="bg-white hover:bg-teal-50">
                    <td className="border border-gray-300 px-3 py-2 text-center">
                      <input
                        type="checkbox"
                        checked={selectedDocIds.includes(item.id)}
                        onChange={() => toggleSelectDoc(item.id)}
                        title="Select for Instruct AI"
                        aria-label={`Select for Instruct AI: ${item.title}`}
                      />
                    </td>
                    <td className="overflow-hidden border border-gray-300 px-3 py-2 font-medium text-gray-900">
                      <div className="break-words">{renderFolderTitle(item)}</div>
                    </td>
                    <td className="whitespace-nowrap border border-gray-300 px-3 py-2 text-gray-700">
                      {typeLabel[item.type] || item.type}
                    </td>
                    <td className="border border-gray-300 px-3 py-2 text-center">
                      <input
                        type="checkbox"
                        checked={item.visible}
                        disabled={!canEdit || busy}
                        onChange={() => void toggleVisible(item)}
                        title="Visible on the shared Documents page"
                        aria-label={`Visible: ${item.title}`}
                      />
                    </td>
                    <td className="border border-gray-300 px-3 py-2">
                      <div className="flex flex-nowrap items-center gap-1 text-gray-600">
                        <Link
                          href={item.publicUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          title="Preview"
                          className="rounded p-1.5 hover:bg-blue-50 hover:text-blue-700"
                        >
                          <Eye className="h-4 w-4" />
                        </Link>
                        {item.editable && canEdit ? (
                          <Link
                            href={editHref(item)}
                            title="Edit"
                            className="rounded p-1.5 hover:bg-teal-50 hover:text-teal-800"
                          >
                            <Pencil className="h-4 w-4" />
                          </Link>
                        ) : null}
                        {item.filePath ? (
                          <a
                            href={item.filePath}
                            target="_blank"
                            rel="noopener noreferrer"
                            download={item.fileName || undefined}
                            title={item.fileName ? `Download PDF: ${item.fileName}` : 'Download PDF'}
                            className="rounded p-1.5 hover:bg-blue-50 hover:text-blue-700"
                          >
                            <FileText className="h-4 w-4" />
                          </a>
                        ) : null}
                        {canEdit && item.duplicatable ? (
                          <button
                            type="button"
                            title="Duplicate"
                            disabled={busy}
                            onClick={() => void duplicateDoc(item)}
                            className="rounded p-1.5 hover:bg-gray-100 disabled:opacity-40"
                          >
                            <Copy className="h-4 w-4" />
                          </button>
                        ) : null}
                        <button
                          type="button"
                          title="Get link"
                          onClick={() => openGetLink(item)}
                          className="rounded p-1.5 hover:bg-gray-100"
                        >
                          <Link2 className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          title="Share"
                          onClick={() => openShare(item)}
                          className="rounded p-1.5 hover:bg-gray-100"
                        >
                          <Share2 className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          title="Send by mail"
                          onClick={() => openMail(item)}
                          className="rounded p-1.5 hover:bg-gray-100"
                        >
                          <Mail className="h-4 w-4" />
                        </button>
                        {canEdit && item.deletable ? (
                          <button
                            type="button"
                            title="Delete"
                            disabled={busy}
                            onClick={() => setDeleteTarget(item)}
                            className="rounded p-1.5 text-red-600 hover:bg-red-50 disabled:opacity-40"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                ))
              )}
              </tbody>
              </table>
            </div>
          )}

          {!canEdit ? (
            <p className="mt-3 text-sm text-amber-700">
              Only the {entityWord.toLowerCase()} admin can add or edit documents in this folder.
            </p>
          ) : null}
        </div>
      </section>

      {addMode ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-lg rounded-lg bg-white p-5 shadow-xl">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-lg font-semibold text-gray-900">
                {addMode === 'menu'
                  ? 'Add document'
                  : addMode === 'html'
                    ? 'New document'
                    : addMode === 'pdf'
                      ? 'Load a PDF'
                      : 'Generate a PDF automatically'}
              </h2>
              <button
                type="button"
                onClick={() => setAddMode(null)}
                className="rounded p-1 text-gray-500 hover:bg-gray-100"
                aria-label="Close"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {addMode === 'menu' ? (
              <div className="space-y-2">
                <button
                  type="button"
                  onClick={() => setAddMode('html')}
                  className="flex w-full items-center gap-3 rounded border border-gray-300 px-3 py-3 text-left hover:bg-gray-50"
                >
                  <FileText className="h-5 w-5 text-red-700" />
                  <span>
                    <span className="block font-semibold text-gray-900">A — New document</span>
                    <span className="text-xs text-gray-600">
                      Type a title and edit content like Privacy Policy
                    </span>
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setAddMode('pdf')}
                  className="flex w-full items-center gap-3 rounded border border-gray-300 px-3 py-3 text-left hover:bg-gray-50"
                >
                  <Upload className="h-5 w-5 text-red-700" />
                  <span>
                    <span className="block font-semibold text-gray-900">B — Load a PDF</span>
                    <span className="text-xs text-gray-600">Upload an existing PDF file</span>
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setAddMode('generate')}
                  className="flex w-full items-center gap-3 rounded border border-gray-300 px-3 py-3 text-left hover:bg-gray-50"
                >
                  <Wand2 className="h-5 w-5 text-red-700" />
                  <span>
                    <span className="block font-semibold text-gray-900">
                      C — Generate a PDF automatically
                    </span>
                    <span className="text-xs text-gray-600">
                      Build a downloadable PDF from Courses, services, staff, members, and more
                    </span>
                  </span>
                </button>
              </div>
            ) : null}

            {addMode === 'html' ? (
              <div className="space-y-3">
                <label className="block text-sm font-medium text-gray-700">
                  Title
                  <input
                    value={newTitle}
                    onChange={(e) => setNewTitle(e.target.value)}
                    className="mt-1 w-full rounded border border-gray-300 px-3 py-2 text-sm"
                    placeholder="Document title"
                  />
                </label>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setAddMode('menu')}
                    className="rounded border border-gray-300 px-3 py-1.5 text-sm"
                  >
                    Back
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void createHtml()}
                    className="rounded bg-red-700 px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-50"
                  >
                    Create &amp; edit
                  </button>
                </div>
              </div>
            ) : null}

            {addMode === 'pdf' ? (
              <div className="space-y-3">
                <label className="block text-sm font-medium text-gray-700">
                  Title (optional)
                  <input
                    value={newTitle}
                    onChange={(e) => setNewTitle(e.target.value)}
                    className="mt-1 w-full rounded border border-gray-300 px-3 py-2 text-sm"
                    placeholder="Defaults to file name"
                  />
                </label>
                <label className="block text-sm font-medium text-gray-700">
                  PDF file
                  <input
                    type="file"
                    accept="application/pdf,.pdf"
                    className="mt-1 block w-full text-sm"
                    onChange={(e) => setPdfFile(e.target.files?.[0] || null)}
                  />
                </label>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setAddMode('menu')}
                    className="rounded border border-gray-300 px-3 py-1.5 text-sm"
                  >
                    Back
                  </button>
                  <button
                    type="button"
                    disabled={busy || !pdfFile}
                    onClick={() => void createPdf()}
                    className="rounded bg-red-700 px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-50"
                  >
                    Upload PDF
                  </button>
                </div>
              </div>
            ) : null}

            {addMode === 'generate' ? (
              <div className="space-y-3">
                <label className="block text-sm font-medium text-gray-700">
                  Title (optional)
                  <input
                    value={newTitle}
                    onChange={(e) => setNewTitle(e.target.value)}
                    className="mt-1 w-full rounded border border-gray-300 px-3 py-2 text-sm"
                    placeholder="Defaults from selected sections"
                  />
                </label>
                <p className="text-xs text-gray-600">
                  Select one or more sections. The PDF is built from the related settings data (for
                  example Courses from typology subscription + list prices). An HTML preview is kept
                  for editing. Generated files stay in this Documents folder for sharing and future AI
                  use.
                </p>
                <div className="max-h-64 space-y-2 overflow-y-auto rounded border border-gray-200 p-2">
                  {generateSources.map((src) => {
                    const checked = selectedSources.includes(src.key);
                    const disabled = !src.ready;
                    return (
                      <label
                        key={src.key}
                        className={`flex items-start gap-2 rounded px-2 py-1.5 ${
                          disabled
                            ? 'cursor-not-allowed opacity-50'
                            : 'cursor-pointer hover:bg-gray-50'
                        }`}
                      >
                        <input
                          type="checkbox"
                          className="mt-0.5"
                          checked={checked}
                          disabled={disabled || busy}
                          onChange={() =>
                            setSelectedSources((prev) =>
                              checked ? prev.filter((k) => k !== src.key) : [...prev, src.key],
                            )
                          }
                        />
                        <span className="text-sm text-gray-800">
                          {src.label}
                          {disabled ? ' (coming soon)' : ''}
                        </span>
                      </label>
                    );
                  })}
                </div>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setAddMode('menu')}
                    className="rounded border border-gray-300 px-3 py-1.5 text-sm"
                  >
                    Back
                  </button>
                  <button
                    type="button"
                    disabled={busy || selectedSources.length === 0}
                    onClick={() => void createGenerated()}
                    className="rounded bg-red-700 px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-50"
                  >
                    Generate
                  </button>
                </div>
              </div>
            ) : null}
          </div>
        </div>
      ) : null}

      <DocumentsShareModal
        open={shareOpen}
        onClose={() => {
          setShareOpen(false);
          setMailDoc(null);
        }}
        title={shareTitle}
        url={shareUrl}
        defaultMessage={
          mailDoc
            ? `Document: ${mailDoc.title}\n\n${shareUrl}`
            : `Documents for the club and for users.\n\n${shareUrl}`
        }
        onSent={(notice) => {
          setError('');
          setMessage(notice);
        }}
      />

      <ShareModal
        open={mailOpen}
        onClose={() => {
          setMailOpen(false);
          setMailDoc(null);
        }}
        title={shareTitle}
        url={shareUrl}
        description={
          mailDoc
            ? `Document: ${mailDoc.title}`
            : 'Documents for the club and for users.'
        }
        hidePost
        emailOnly
        openMailOnShow
      />

      <DocumentsInstructAiModal
        open={instructAiOpen}
        docs={selectedDocs.map((d) => ({ id: d.id, title: d.title }))}
        instruction={aiInstruction}
        saving={aiSaving}
        error={aiError}
        onInstructionChange={setAiInstruction}
        onClose={() => {
          if (aiSaving) return;
          setInstructAiOpen(false);
          setAiError('');
        }}
        onSave={() => void saveAiInstruction()}
      />

      <PromocodeConfirmModal
        open={deleteTarget !== null}
        title="Delete document"
        message={
          deleteTarget
            ? `Delete “${deleteTarget.title}”? This cannot be undone.`
            : ''
        }
        confirmLabel="Delete"
        cancelLabel="Cancel"
        destructive
        loading={busy}
        onClose={() => {
          if (!busy) setDeleteTarget(null);
        }}
        onConfirm={() => {
          if (deleteTarget) void deleteDoc(deleteTarget);
        }}
      />

      {linkTarget ? (
        <div
          className="fixed inset-0 z-[110] flex items-center justify-center bg-black/55 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="documents-get-link-title"
          onClick={() => setLinkTarget(null)}
        >
          <div
            className="w-full max-w-lg border border-gray-400 bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="border-b border-gray-300 bg-[#7b0a26] px-4 py-3 text-lg font-semibold text-white">
              <h2 id="documents-get-link-title">Get link</h2>
            </div>
            <div className="space-y-3 px-4 py-5">
              <p className="text-sm text-gray-700">
                Share this link to open only{' '}
                <span className="font-semibold">{linkTarget.title}</span> (works in a private
                window, no login).
              </p>
              <input
                id="documents-get-link-input"
                readOnly
                value={linkTarget.url}
                onFocus={(e) => e.currentTarget.select()}
                className="w-full rounded border border-gray-300 bg-gray-50 px-3 py-2 text-sm text-gray-900"
              />
              {linkCopied ? (
                <p className="text-sm text-teal-700">Copied to clipboard.</p>
              ) : null}
            </div>
            <div className="flex flex-wrap justify-end gap-2 border-t border-gray-200 bg-gray-50 px-4 py-3">
              <button
                type="button"
                onClick={() => setLinkTarget(null)}
                className="rounded border border-gray-300 bg-gray-100 px-4 py-2 text-sm font-semibold text-gray-950 hover:bg-gray-200"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => void copyGetLink()}
                className="inline-flex items-center gap-2 rounded border border-gray-400 bg-white px-4 py-2 text-sm font-semibold text-gray-900 hover:bg-gray-50"
              >
                <Copy className="h-4 w-4" />
                Copy
              </button>
              <a
                href={linkTarget.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 rounded border border-[#7b0a26] bg-[#7b0a26] px-4 py-2 text-sm font-semibold text-white hover:bg-[#5c081d]"
              >
                <Eye className="h-4 w-4" />
                Open
              </a>
            </div>
          </div>
        </div>
      ) : null}
      {includedTip && pageRef.current
        ? createPortal(
            <div
              role="tooltip"
              className="pointer-events-none fixed z-[80] w-56 rounded-md border border-gray-300 bg-white px-3 py-2 text-left text-xs font-normal text-gray-800 shadow-lg"
              style={{ left: includedTip.left, top: includedTip.top }}
            >
              <span className="mb-1 block font-semibold text-gray-900">Included documents</span>
              <ul className="list-disc space-y-0.5 pl-4">
                {includedTip.labels.map((label) => (
                  <li key={label}>{label}</li>
                ))}
              </ul>
            </div>,
            pageRef.current,
          )
        : null}
    </div>
  );
}
