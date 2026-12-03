import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ImageIcon, Link2, Paperclip, X } from 'lucide-react';
import { isHttpUrl } from '@/lib/news/ogpSponsors';
import { MAX_ATTACHMENT_BYTES } from '@/lib/periodizationAttachments';
import { primaryAction, secondaryAction } from './WhiteboardLayout';

const imageTypes = ['image/jpeg', 'image/jpg', 'image/png', 'image/gif', 'image/webp'];

export type SavedFrameAttachment =
  | { kind: 'image'; file: File }
  | { kind: 'link'; url: string };

function ImagePreview({ file, onClose }: { file: File; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [src, setSrc] = useState('');

  useEffect(() => {
    const url = URL.createObjectURL(file);
    const element = dialog.current;
    setSrc(url);
    element?.showModal();
    return () => URL.revokeObjectURL(url);
  }, [file]);

  return (
    <dialog
      ref={dialog}
      aria-label="Frame image attachment"
      onClose={onClose}
      className="m-auto w-[min(90vw,56rem)] max-w-none rounded-xl bg-white p-4 text-slate-900 shadow-xl backdrop:bg-black/60"
    >
      <div className="mb-3 flex items-center justify-between gap-2">
        <h3 className="min-w-0 break-all text-base font-semibold">{file.name}</h3>
        <form method="dialog">
          <button type="submit" className={secondaryAction}><X size={16} /> Close</button>
        </form>
      </div>
      {/* The attachment is a browser-local file. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {src && <img src={src} alt={file.name} className="mx-auto max-h-[72dvh] w-auto max-w-full object-contain" />}
    </dialog>
  );
}

export default function FrameAttachment({
  attachment, onChange,
}: {
  attachment?: SavedFrameAttachment;
  onChange?: (attachment: SavedFrameAttachment | undefined) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [link, setLink] = useState('');
  const [error, setError] = useState('');
  const [checking, setChecking] = useState(false);
  const imageRequest = useRef(0);

  useEffect(() => () => { imageRequest.current++; }, []);

  function closeEditor() {
    imageRequest.current++;
    setChecking(false);
    setLink('');
    setError('');
    setEditing(false);
  }

  async function attachImage(file: File) {
    if (!imageTypes.includes(file.type) || !file.size || file.size > MAX_ATTACHMENT_BYTES) {
      setError('Choose a JPEG, PNG, GIF or WebP image up to 10 MB.');
      return;
    }

    const request = ++imageRequest.current;
    setChecking(true);
    setError('');
    const url = URL.createObjectURL(file);
    try {
      const image = new Image();
      image.src = url;
      await image.decode();
      if (request === imageRequest.current) {
        onChange?.({ kind: 'image', file });
        closeEditor();
      }
    } catch {
      if (request === imageRequest.current) setError('This image could not be opened.');
    } finally {
      URL.revokeObjectURL(url);
      if (request === imageRequest.current) setChecking(false);
    }
  }

  function attachLink(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const url = link.trim();
    if (!/^https?:\/\//i.test(url) || !isHttpUrl(url)) {
      setError('Enter a valid HTTP or HTTPS URL.');
      return;
    }
    onChange?.({ kind: 'link', url: new URL(url).href });
    closeEditor();
  }

  if (!attachment && !onChange) return null;

  return (
    <div className="mt-1 grid gap-2">
      <div className="flex flex-wrap items-center gap-2">
        {attachment?.kind === 'image' && (
          <button type="button" className={secondaryAction} onClick={() => setPreviewOpen(true)}>
            <ImageIcon size={16} /> Open image
          </button>
        )}
        {attachment?.kind === 'link' && (
          <a className={secondaryAction} href={attachment.url} target="_blank" rel="noopener noreferrer">
            <Link2 size={16} /> Open link
          </a>
        )}
        {attachment && (
          <span className="min-w-0 break-all text-sm text-slate-600">
            {attachment.kind === 'image' ? attachment.file.name : new URL(attachment.url).hostname}
          </span>
        )}
        {onChange && !editing && (
          <button
            type="button"
            className={secondaryAction}
            onClick={() => {
              setLink(attachment?.kind === 'link' ? attachment.url : '');
              setEditing(true);
            }}
          >
            <Paperclip size={16} /> {attachment ? 'Replace attachment' : 'Add attachment'}
          </button>
        )}
        {onChange && attachment && (
          <button type="button" className={secondaryAction} onClick={() => { closeEditor(); onChange(undefined); }}>
            Remove attachment
          </button>
        )}
      </div>
      {onChange && editing && (
        <div className="grid gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3">
          <label className="grid min-w-0 gap-1 text-sm font-medium text-slate-700">
            Image
            <input
              type="file"
              accept={imageTypes.join(',')}
              disabled={checking}
              className="w-full text-sm"
              onChange={(event) => {
                const file = event.currentTarget.files?.[0];
                event.currentTarget.value = '';
                if (file) void attachImage(file);
              }}
            />
          </label>
          <form onSubmit={attachLink} noValidate className="flex flex-wrap items-end gap-2">
            <label className="grid min-w-0 flex-1 basis-56 gap-1 text-sm font-medium text-slate-700">
              Web URL
              <input
                type="url"
                value={link}
                onChange={(event) => setLink(event.target.value)}
                placeholder="https://example.com"
                disabled={checking}
                className="w-full rounded-md border border-slate-300 bg-white px-2 py-2"
              />
            </label>
            <button type="submit" className={primaryAction} disabled={checking}>Attach link</button>
            <button type="button" className={secondaryAction} onClick={closeEditor}>Cancel</button>
          </form>
          {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
        </div>
      )}
      {previewOpen && attachment?.kind === 'image' && (
        <ImagePreview file={attachment.file} onClose={() => setPreviewOpen(false)} />
      )}
    </div>
  );
}
