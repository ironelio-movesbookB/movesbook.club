'use client';

import { Suspense, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Sparkles } from 'lucide-react';
import ClubDocumentViewShell from '@/components/club/documents/ClubDocumentViewShell';
import DocumentsInstructAiModal from '@/components/club/documents/DocumentsInstructAiModal';
import { getAuthHeaders } from '@/lib/club/servicePurchasesClient';
import {
  DOCUMENT_CATEGORIES,
  parseDocumentCategory,
  type DocumentCategory,
} from '@/lib/club/clubDocumentsFolder';

type SharedItem = {
  id: string;
  title: string;
  type: string;
  category?: DocumentCategory;
  categoryLabel?: string;
  publicUrl: string;
  filePath?: string;
};

function ClubDocumentsSharedContent() {
  const searchParams = useSearchParams();
  const clubId = searchParams?.get('clubId') || '';
  const folderParam = searchParams?.get('folder') || '';
  const allSections = folderParam === 'all';
  const category = allSections ? 'all' : parseDocumentCategory(folderParam);
  const [clubName, setClubName] = useState('');
  const [categoryLabel, setCategoryLabel] = useState('Documents');
  const [logoUrl, setLogoUrl] = useState<string | null>(null);
  const [bannerUrl, setBannerUrl] = useState<string | null>(null);
  const [items, setItems] = useState<SharedItem[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [instructOpen, setInstructOpen] = useState(false);
  const [instruction, setInstruction] = useState('');
  const [aiError, setAiError] = useState('');
  const [aiSaving, setAiSaving] = useState(false);
  const [message, setMessage] = useState('');

  useEffect(() => {
    if (!clubId) {
      setLoading(false);
      setError('Missing club.');
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        setLoading(true);
        const res = await fetch(
          `/api/clubs/${encodeURIComponent(clubId)}/documents-folder/public?folder=${encodeURIComponent(category)}`,
        );
        const data = (await res.json()) as {
          error?: string;
          clubName?: string;
          categoryLabel?: string;
          logoUrl?: string | null;
          bannerUrl?: string | null;
          items?: SharedItem[];
        };
        if (cancelled) return;
        if (!res.ok) {
          setError(data.error || 'Documents page is not available');
          return;
        }
        setClubName(data.clubName || '');
        setCategoryLabel(data.categoryLabel || 'Documents');
        setLogoUrl(data.logoUrl || null);
        setBannerUrl(data.bannerUrl || null);
        const nextItems = data.items || [];
        setItems(nextItems);
        setSelectedIds(nextItems.map((item) => item.id));
      } catch {
        if (!cancelled) setError('Failed to load documents');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [clubId, category, allSections]);

  const selectedDocs = useMemo(
    () => items.filter((item) => selectedIds.includes(item.id)),
    [items, selectedIds],
  );

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  const saveInstruction = async () => {
    if (selectedDocs.length === 0 || !instruction.trim()) return;
    setAiSaving(true);
    setAiError('');
    try {
      const token =
        typeof window !== 'undefined' ? localStorage.getItem('token') : null;
      if (token && clubId) {
        const res = await fetch(`/api/clubs/${encodeURIComponent(clubId)}/documents-folder`, {
          method: 'PATCH',
          headers: getAuthHeaders(),
          body: JSON.stringify({
            category: allSections
              ? selectedDocs[0]?.category || 'management'
              : category,
            aiInstruction: {
              documentIds: selectedDocs.map((d) => d.id),
              documentTitles: selectedDocs.map((d) => d.title),
              instruction: instruction.trim(),
            },
          }),
        });
        const data = (await res.json()) as { error?: string };
        if (!res.ok) throw new Error(data.error || 'Failed to save AI instruction');
      } else if (typeof window !== 'undefined') {
        const key = `mb_docs_ai_${clubId}_${allSections ? 'all' : category}`;
        window.sessionStorage.setItem(
          key,
          JSON.stringify({
            clubId,
            category,
            documentIds: selectedDocs.map((d) => d.id),
            documentTitles: selectedDocs.map((d) => d.title),
            instruction: instruction.trim(),
            savedAt: new Date().toISOString(),
          }),
        );
      }
      setInstructOpen(false);
      setInstruction('');
      setMessage(
        `AI instruction ready for ${selectedDocs.length} selected document${selectedDocs.length === 1 ? '' : 's'}.`,
      );
    } catch (e) {
      setAiError(e instanceof Error ? e.message : 'Failed to save AI instruction');
    } finally {
      setAiSaving(false);
    }
  };

  if (loading) return <p className="p-6 text-sm text-gray-500">Loading…</p>;

  if (error) {
    const notShared = /not shared/i.test(error);
    return (
      <div className="mx-auto w-full max-w-5xl px-4 py-10">
        <div
          className={`rounded border px-4 py-6 text-sm ${
            notShared
              ? 'border-amber-300 bg-amber-50 text-amber-900'
              : 'border-red-300 bg-red-50 text-red-700'
          }`}
        >
          <p className="font-semibold">
            {notShared ? 'Documents page is not shared' : 'Unable to open Documents'}
          </p>
          <p className="mt-2">
            {notShared
              ? 'An admin must turn Shared ON in General settings → Documents for this folder. Individual Get link URLs still work for single documents.'
              : error}
          </p>
        </div>
      </div>
    );
  }

  return (
    <ClubDocumentViewShell
      clubName={clubName}
      logoUrl={logoUrl}
      bannerUrl={bannerUrl}
      title="Documents"
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-gray-600">
          Only documents marked Visible are listed here
          {categoryLabel ? (
            <>
              {' '}
              · <span className="font-medium text-gray-800">{categoryLabel}</span>
            </>
          ) : null}
          .
        </p>
        <button
          type="button"
          onClick={() => {
            setAiError('');
            setInstruction('');
            setInstructOpen(true);
          }}
          disabled={selectedDocs.length === 0}
          className="inline-flex items-center gap-1.5 rounded-md border border-red-300 bg-white px-3 py-1.5 text-sm font-semibold text-red-700 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-40"
          title="Instruct AI using the selected documents"
        >
          <Sparkles className="h-4 w-4" />
          Instruct AI
        </button>
      </div>
      {message ? <p className="mb-3 text-sm text-teal-700">{message}</p> : null}
      {items.length === 0 ? (
        <p className="rounded border border-dashed border-gray-300 bg-white p-8 text-sm text-gray-500">
          No visible documents.
        </p>
      ) : (
        <div className="space-y-4">
          {(allSections
            ? DOCUMENT_CATEGORIES.map((entry) => ({
                key: entry.key,
                label: entry.label,
                rows: items.filter((item) => item.category === entry.key),
              })).filter((group) => group.rows.length > 0)
            : [{ key: 'section', label: '', rows: items }]
          ).map((group) => (
            <div key={group.key}>
              {group.label ? (
                <h2 className="mb-2 text-sm font-semibold text-gray-800">{group.label}</h2>
              ) : null}
              <ul className="divide-y divide-gray-200 rounded border border-gray-300 bg-white">
                {group.rows.map((item) => (
                  <li key={item.id} className="flex items-center gap-3 px-4 py-3">
                    <input
                      type="checkbox"
                      checked={selectedIds.includes(item.id)}
                      onChange={() => toggleSelect(item.id)}
                      aria-label={`Select for Instruct AI: ${item.title}`}
                    />
                    <Link
                      href={item.publicUrl}
                      className="flex min-w-0 flex-1 items-center justify-between gap-3 text-sm font-medium text-teal-800 hover:underline"
                    >
                      <span className="truncate">{item.title}</span>
                      <span className="shrink-0 text-xs uppercase text-gray-500">{item.type}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}

      <DocumentsInstructAiModal
        open={instructOpen}
        docs={selectedDocs.map((d) => ({ id: d.id, title: d.title }))}
        instruction={instruction}
        saving={aiSaving}
        error={aiError}
        onInstructionChange={setInstruction}
        onClose={() => {
          if (aiSaving) return;
          setInstructOpen(false);
          setAiError('');
        }}
        onSave={() => void saveInstruction()}
      />
    </ClubDocumentViewShell>
  );
}

export default function ClubDocumentsSharedPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-gray-500">Loading…</p>}>
      <ClubDocumentsSharedContent />
    </Suspense>
  );
}
