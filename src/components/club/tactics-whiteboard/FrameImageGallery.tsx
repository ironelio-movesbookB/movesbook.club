import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { secondaryAction } from './WhiteboardLayout';

export type SharedFrameImage = { url: string; name: string };
type FrameImage = File | SharedFrameImage;

export function useFrameImageUrl(image: FrameImage | undefined) {
  const file = image && !('url' in image) ? image : undefined;
  const [local, setLocal] = useState<{ file: File; url: string }>();

  useEffect(() => {
    if (!file) return;
    const url = URL.createObjectURL(file);
    setLocal({ file, url });
    return () => URL.revokeObjectURL(url);
  }, [file]);

  return image && 'url' in image ? image.url : local && local.file === file ? local.url : undefined;
}

export default function FrameImageGallery({
  images, linkUrl, onMove, onDelete, onClose,
}: {
  images: readonly FrameImage[];
  linkUrl?: string;
  onMove?: (from: number, to: number) => void;
  onDelete?: (index: number) => void;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [index, setIndex] = useState(0);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const selectedIndex = Math.min(index, images.length - 1);
  const image = images[selectedIndex];
  const url = useFrameImageUrl(image);
  const atFirst = selectedIndex === 0;
  const atLast = selectedIndex === images.length - 1;
  const navigationClass = `${secondaryAction} min-w-10 px-1.5 disabled:opacity-40`;

  useEffect(() => { dialog.current?.showModal(); }, []);

  function browse(offset: number) {
    setIndex(Math.max(0, Math.min(images.length - 1, selectedIndex + offset)));
  }

  function move(offset: number) {
    const next = selectedIndex + offset;
    if (next < 0 || next >= images.length) return;
    onMove?.(selectedIndex, next);
    setIndex(next);
  }

  function remove() {
    onDelete?.(selectedIndex);
    setConfirmDelete(false);
    if (images.length === 1) dialog.current?.close();
    else setIndex(Math.min(selectedIndex, images.length - 2));
  }

  return (
    <dialog
      ref={dialog}
      aria-label="Frame picture gallery"
      onClose={onClose}
      onCancel={(event) => {
        if (!confirmDelete) return;
        event.preventDefault();
        setConfirmDelete(false);
      }}
      onKeyDown={(event) => {
        if (confirmDelete || (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight')) return;
        event.preventDefault();
        browse(event.key === 'ArrowLeft' ? -1 : 1);
      }}
      className="m-auto max-h-[92dvh] w-[min(95vw,58rem)] max-w-none rounded-xl bg-white p-3 text-slate-900 shadow-xl backdrop:bg-black/60 sm:p-5"
    >
      <div className="mb-3 grid grid-cols-[minmax(0,1fr)_auto_auto] items-start gap-2 sm:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]">
        <div className="min-w-0">
          <h3 className="break-all text-base font-semibold">{image?.name}</h3>
          <p aria-live="polite" className="text-sm text-slate-600">Picture {selectedIndex + 1} of {images.length}</p>
        </div>
        {linkUrl && (
          <a href={linkUrl} target="_blank" rel="noopener noreferrer" className={secondaryAction}>
            Open link
          </a>
        )}
        <form method="dialog" className="col-start-3 justify-self-end">
          <button type="submit" className={secondaryAction}><X size={16} aria-hidden="true" /> Close</button>
        </form>
      </div>
      <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-1 sm:gap-3">
        <button type="button" aria-label="Previous picture" className={navigationClass} disabled={atFirst || confirmDelete} onClick={() => browse(-1)}>
          <ChevronLeft size={24} aria-hidden="true" />
        </button>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {url ? <img src={url} alt={image.name} className="mx-auto max-h-[64dvh] max-w-full object-contain" /> : <div />}
        <button type="button" aria-label="Next picture" className={navigationClass} disabled={atLast || confirmDelete} onClick={() => browse(1)}>
          <ChevronRight size={24} aria-hidden="true" />
        </button>
      </div>
      {onMove && !confirmDelete && (
        <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" className={`${secondaryAction} disabled:opacity-40`} disabled={atFirst} onClick={() => move(-1)}>
            Move backward
          </button>
          <button type="button" className={`${secondaryAction} disabled:opacity-40`} disabled={atLast} onClick={() => move(1)}>
            Move forward
          </button>
          <button type="button" className={`${secondaryAction} text-red-700`} onClick={() => setConfirmDelete(true)}>
            Delete picture
          </button>
        </div>
      )}
      {confirmDelete && (
        <div role="group" aria-label="Confirm picture deletion" className="mt-3 rounded-md border border-red-200 bg-red-50 p-3">
          <p className="mb-2 break-all text-sm text-red-800">Remove “{image.name}” from this saved frame?</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={secondaryAction} autoFocus onClick={() => setConfirmDelete(false)}>Cancel</button>
            <button type="button" className="rounded-md bg-red-700 px-3 py-2 text-sm font-semibold text-white" onClick={remove}>
              Confirm delete
            </button>
          </div>
        </div>
      )}
    </dialog>
  );
}
