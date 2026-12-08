'use client';

import Link from 'next/link';
import ShareModal from '@/components/ShareModal';
import {
  BarChart3,
  ClipboardList,
  LayoutList,
  Mail,
  PanelLeft,
  Send,
  Share2,
  Trash2,
} from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { clubApiFetch } from '@/lib/club/servicePurchasesClient';
import { takeArchiveSnapshot } from '@/lib/club/archives/archiveShareSelection';

type Props = {
  /** Page selector row (prev / numbers / next + page-size). */
  pagination?: ReactNode;
  /** Number of checked rows — enables Delete selected when > 0. */
  selectedCount?: number;
  onDeleteSelected?: () => void;
  /** Optional control shown beside Print, such as an archive-specific paid filter. */
  paginationTrailing?: ReactNode;
  /** Optional title used in mail / share copy. */
  shareTitle?: string;
  /** When set, the Statistics button navigates here. Otherwise it stays disabled. */
  statisticsHref?: string;
  /** When set, the Statistics button calls this (used if no href is given). */
  onStatisticsClick?: () => void;
  /** Replaces the default "mail the page link" Send data action (e.g. receipt PDFs). */
  onSendData?: () => void;
  sendDataTitle?: string;
  /** Replaces the default "share the current page" action. */
  onShare?: () => void;
  shareButtonTitle?: string;
  /** When set, the two view buttons switch the member-photo layout. */
  photoMode?: 'with' | 'without';
  onPhotoModeChange?: (mode: 'with' | 'without') => void;
};

const inactiveBtn =
  'inline-flex items-center gap-1.5 rounded px-2 py-1.5 text-[12px] font-medium text-gray-400 cursor-not-allowed opacity-70';
const activeBtn =
  'inline-flex items-center gap-1.5 rounded px-2 py-1.5 text-[12px] font-medium text-gray-800 hover:bg-gray-100';

function handlePrint() {
  window.print();
}

/**
 * Legacy-style archive chrome:
 * Send msg / Send data / Share · Totals / Statistics / Delete
 * + page selector · Print · with/without photo
 *
 * Send data and Share create a public read-only page of the checked rows.
 */
export default function ArchiveActionsBar({
  pagination,
  selectedCount = 0,
  onDeleteSelected,
  shareTitle,
  paginationTrailing,
  statisticsHref,
  onStatisticsClick,
  onSendData,
  sendDataTitle,
  onShare,
  shareButtonTitle,
  photoMode,
  onPhotoModeChange,
}: Props) {
  const [shareUrl, setShareUrl] = useState<string | null>(null);
  const [shareMailTo, setShareMailTo] = useState('');
  const [sharing, setSharing] = useState(false);
  const [shareError, setShareError] = useState('');
  const statisticsEnabled = Boolean(statisticsHref || onStatisticsClick);
  const canDelete = selectedCount > 0 && typeof onDeleteSelected === 'function';

  const shareSelected = async () => {
    setShareError('');
    const snapshot = takeArchiveSnapshot();
    if (!snapshot) {
      setShareError('Check one or more records to share them.');
      return;
    }
    setSharing(true);
    try {
      const title =
        shareTitle?.trim() ||
        document.querySelector('main h1, h1')?.textContent?.trim() ||
        'Archive';
      const data = await clubApiFetch<{ url: string }>('/api/club/archive-shares', {
        method: 'POST',
        body: JSON.stringify({ title, ...snapshot }),
      });
      // ShareModal validates a single address; use the first selected member email.
      setShareMailTo(snapshot.emails?.[0]?.trim() || '');
      setShareUrl(data.url);
    } catch (error) {
      setShareError(error instanceof Error ? error.message : 'Could not create the share link');
    } finally {
      setSharing(false);
    }
  };

  return (
    <div className="mb-3 no-print">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-200 pb-2">
        <div className="flex flex-wrap items-center gap-1">
          <button type="button" disabled className={inactiveBtn} title="Not available yet">
            <Mail className="h-3.5 w-3.5" />
            Send msg
          </button>
          <button
            type="button"
            className={activeBtn}
            onClick={() => (onSendData ? onSendData() : void shareSelected())}
            title={sendDataTitle ?? 'Send the checked records by mail (read-only link)'}
          >
            <Send className="h-3.5 w-3.5" />
            Send data
          </button>
          <button
            type="button"
            disabled={sharing}
            className={activeBtn}
            onClick={() => (onShare ? onShare() : void shareSelected())}
            title={shareButtonTitle ?? 'Share the checked records with a read-only link'}
          >
            <Share2 className="h-3.5 w-3.5" />
            {sharing ? 'Sharing…' : 'Share'}
          </button>
          {shareError ? <span className="text-[12px] text-red-600">{shareError}</span> : null}
        </div>
        <div className="flex flex-wrap items-center gap-1">
          <button type="button" disabled className={inactiveBtn} title="Not available yet">
            <ClipboardList className="h-3.5 w-3.5" />
            Totals
          </button>
          {statisticsEnabled && statisticsHref ? (
            <Link href={statisticsHref} className={activeBtn} title="Open statistics">
              <BarChart3 className="h-3.5 w-3.5" />
              Statistics
            </Link>
          ) : statisticsEnabled ? (
            <button
              type="button"
              className={activeBtn}
              onClick={onStatisticsClick}
              title="Open statistics"
            >
              <BarChart3 className="h-3.5 w-3.5" />
              Statistics
            </button>
          ) : (
            <button type="button" disabled className={inactiveBtn} title="Not available yet">
              <BarChart3 className="h-3.5 w-3.5" />
              Statistics
            </button>
          )}
          <button
            type="button"
            disabled={!canDelete}
            className={
              canDelete
                ? 'inline-flex items-center gap-1.5 rounded px-2 py-1.5 text-[12px] font-medium text-red-700 hover:bg-red-50'
                : inactiveBtn
            }
            onClick={() => {
              if (!canDelete) return;
              onDeleteSelected?.();
            }}
            title={
              canDelete
                ? `Delete ${selectedCount} selected`
                : 'Select one or more rows to delete'
            }
          >
            <Trash2 className="h-3.5 w-3.5" />
            Delete
          </button>
        </div>
      </div>

      <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 flex-1">{pagination}</div>
        <div className="flex items-center gap-2">
          {paginationTrailing}
          <button
            type="button"
            onClick={handlePrint}
            className="rounded bg-gray-700 px-4 py-1.5 text-[13px] font-semibold text-white hover:bg-gray-800"
          >
            Print
          </button>
          <div className="flex items-center gap-1">
            <button
              type="button"
              disabled={!onPhotoModeChange}
              aria-pressed={photoMode === 'with'}
              title={
                onPhotoModeChange
                  ? 'Show the member picture on every row'
                  : 'Photo layout (not available yet)'
              }
              onClick={() => onPhotoModeChange?.('with')}
              className={`rounded p-1.5 ${
                !onPhotoModeChange
                  ? 'cursor-not-allowed border-2 border-yellow-400 bg-white text-gray-400'
                  : photoMode === 'with'
                    ? 'border-2 border-yellow-400 bg-white text-gray-900'
                    : 'border border-gray-300 bg-white text-gray-700 hover:bg-gray-100'
              }`}
              aria-label="With photo"
            >
              <PanelLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              disabled={!onPhotoModeChange}
              aria-pressed={photoMode === 'without'}
              title={
                onPhotoModeChange ? 'Hide the member picture' : 'Photo layout (not available yet)'
              }
              onClick={() => onPhotoModeChange?.('without')}
              className={`rounded p-1.5 ${
                !onPhotoModeChange
                  ? 'cursor-not-allowed border border-gray-300 bg-white text-gray-400'
                  : photoMode === 'without'
                    ? 'border-2 border-yellow-400 bg-white text-gray-900'
                    : 'border border-gray-300 bg-white text-gray-700 hover:bg-gray-100'
              }`}
              aria-label="Without photo"
            >
              <LayoutList className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>

      <ShareModal
        open={Boolean(shareUrl)}
        onClose={() => {
          setShareUrl(null);
          setShareMailTo('');
        }}
        title="Share the checked records"
        description="Anyone with this link can view these records (read only)."
        url={shareUrl ?? undefined}
        hidePost
        hideFacebook
        showEmail
        defaultMailTo={shareMailTo}
        gridOnly
      />
    </div>
  );
}
