import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ImageIcon, Paperclip } from 'lucide-react';
import { isHttpUrl } from '@/lib/news/ogpSponsors';
import { MAX_ATTACHMENT_BYTES } from '@/lib/periodizationAttachments';
import FrameImageGallery, { useFrameImageUrl, type SharedFrameImage } from './FrameImageGallery';
import { primaryAction, secondaryAction } from './WhiteboardLayout';

const imageTypes = ['image/jpeg', 'image/jpg', 'image/png', 'image/gif', 'image/webp'];

export type SavedFrameAttachment =
  | { kind: 'images'; files: File[]; linkUrl?: string }
  | { kind: 'link'; url: string };

export type SharedFrameImages = { kind: 'shared-images'; images: SharedFrameImage[]; linkUrl?: string };

export function getFrameAttachmentLink(attachment?: SavedFrameAttachment | SharedFrameImages) {
  const url = attachment?.kind === 'link' ? attachment.url : attachment?.linkUrl;
  return url && isHttpUrl(url) ? url : undefined;
}

export default function FrameAttachment({
  attachment, onChange,
}: {
  attachment?: SavedFrameAttachment | SharedFrameImages;
  onChange?: (attachment: SavedFrameAttachment | undefined) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [galleryOpen, setGalleryOpen] = useState(false);
  const [link, setLink] = useState('');
  const [error, setError] = useState('');
  const [checking, setChecking] = useState(false);
  const imageRequest = useRef(0);
  const images = attachment?.kind === 'images' ? attachment.files
    : attachment?.kind === 'shared-images' ? attachment.images : [];
  const firstImageUrl = useFrameImageUrl(images[0]);
  const linkUrl = getFrameAttachmentLink(attachment);

  useEffect(() => () => { imageRequest.current++; }, []);

  function closeEditor() {
    imageRequest.current++;
    setChecking(false);
    setLink('');
    setError('');
    setEditing(false);
  }

  async function addImages(files: File[]) {
    if (!files.length) return;
    if (files.some((file) => !imageTypes.includes(file.type) || !file.size || file.size > MAX_ATTACHMENT_BYTES)) {
      setError('Choose JPEG, PNG, GIF or WebP pictures up to 10 MB each.');
      return;
    }

    const request = ++imageRequest.current;
    setChecking(true);
    setError('');
    try {
      for (const file of files) {
        const url = URL.createObjectURL(file);
        try {
          const image = new Image();
          image.src = url;
          await image.decode();
        } finally {
          URL.revokeObjectURL(url);
        }
        if (request !== imageRequest.current) return;
      }

      const alreadyAttached = attachment?.kind === 'images' ? attachment.files : [];
      onChange?.({ kind: 'images', files: [...alreadyAttached, ...files], linkUrl });
      closeEditor();
    } catch {
      if (request === imageRequest.current) setError('One or more of these pictures could not be opened.');
    } finally {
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
    const linkUrl = new URL(url).href;
    if (linkUrl.length > 2048) {
      setError('Enter a URL of 2,048 characters or fewer.');
      return;
    }
    onChange?.(attachment?.kind === 'images'
      ? { ...attachment, linkUrl }
      : { kind: 'link', url: linkUrl });
    closeEditor();
  }

  function movePicture(from: number, to: number) {
    if (!onChange || attachment?.kind !== 'images') return;
    const files = [...attachment.files];
    [files[from], files[to]] = [files[to], files[from]];
    onChange({ ...attachment, files });
  }

  function deletePicture(index: number) {
    if (!onChange || attachment?.kind !== 'images') return;
    const files = attachment.files.filter((_, position) => position !== index);
    onChange(files.length
      ? { ...attachment, files }
      : linkUrl ? { kind: 'link', url: linkUrl } : undefined);
  }

  if (!attachment && !onChange) return null;

  return (
    <div className="mt-1 grid gap-2">
      <div className="flex flex-wrap items-center gap-2">
        {images.length > 0 && (
          <button
            type="button"
            aria-label={`Open picture gallery (${images.length} ${images.length === 1 ? 'picture' : 'pictures'})`}
            disabled={checking}
            onClick={() => setGalleryOpen(true)}
            className={secondaryAction}
          >
            {firstImageUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={firstImageUrl} alt="" width={40} height={32} className="h-8 w-10 rounded object-cover" />
            ) : <ImageIcon size={16} aria-hidden="true" />}
            {images.length} {images.length === 1 ? 'picture' : 'pictures'}
          </button>
        )}
        {linkUrl && (
          <span className="min-w-0 break-all text-sm text-slate-600">{new URL(linkUrl).hostname}</span>
        )}
        {onChange && !editing && (
          <button
            type="button"
            className={secondaryAction}
            onClick={() => {
              setLink(linkUrl ?? '');
              setEditing(true);
            }}
          >
            <Paperclip size={16} /> {attachment ? 'Edit attachments' : 'Add attachment'}
          </button>
        )}
        {onChange && linkUrl && (
          <button
            type="button"
            className={secondaryAction}
            onClick={() => {
              closeEditor();
              onChange(attachment?.kind === 'images' ? { kind: 'images', files: attachment.files } : undefined);
            }}
          >
            Remove link
          </button>
        )}
      </div>
      {onChange && editing && (
        <div className="grid gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3">
          <label className="grid min-w-0 gap-1 text-sm font-medium text-slate-700">
            Pictures
            <input
              type="file"
              multiple
              accept={imageTypes.join(',')}
              disabled={checking}
              className="w-full text-sm font-normal"
              onChange={(event) => {
                const files = Array.from(event.currentTarget.files ?? []);
                event.currentTarget.value = '';
                void addImages(files);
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
                className="w-full rounded-md border border-slate-300 bg-white px-2 py-2 text-sm font-normal"
              />
            </label>
            <button type="submit" className={primaryAction} disabled={checking}>{linkUrl ? 'Update link' : 'Attach link'}</button>
          </form>
          <button type="button" className={`${secondaryAction} w-fit`} onClick={closeEditor}>Cancel</button>
          {checking && <p role="status" className="text-sm text-slate-600">Checking pictures…</p>}
          {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
        </div>
      )}
      {galleryOpen && images.length > 0 && (
        <FrameImageGallery
          images={images}
          linkUrl={linkUrl}
          onMove={onChange && attachment?.kind === 'images' ? movePicture : undefined}
          onDelete={onChange && attachment?.kind === 'images' ? deletePicture : undefined}
          onClose={() => setGalleryOpen(false)}
        />
      )}
    </div>
  );
}
