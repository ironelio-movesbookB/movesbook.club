'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { Share2 } from 'lucide-react';
import QRCode from 'qrcode';
import ShareModal from '@/components/ShareModal';
import LinkChannelModal from '@/components/club/LinkChannelModal';
import { qrImageUrl } from '@/lib/club/sponsors/sponsorClient';

type Props = {
  title: string;
  description: string;
  /** Site-relative path of the public page. */
  path: string;
  qrFileName: string;
  /** Build QR codes in the browser when the link grants access to private content. */
  localQr?: boolean;
  onShare?: (url: string) => void;
  /**
   * Receipt / archive-style share: WhatsApp + Telegram + Email
   * (no Facebook). Uses ShareModal instead of LinkChannelModal.
   */
  mailShareOnly?: boolean;
  /** Alias of mailShareOnly (preferred name in archive_receipts feedback). */
  hideSocial?: boolean;
  /** Prefill Share → Email To (member address). */
  defaultMailTo?: string;
  /** Extra controls shown above the buttons (e.g. a filter that changes `path`). */
  children?: ReactNode;
};

const LINK_COPY = {
  title: 'Share this page',
  question: 'How would you like to send the link?',
  email: 'Email',
  phone: 'Phone',
  invalidEmail: 'Enter a valid email address.',
  mailFailed: 'Could not send the email.',
  mailed: (email: string) => `Link sent to ${email}.`,
  sentBy: (channel: string) => `Opened ${channel} with the invite message.`,
  failed: 'Could not share the link.',
  creating: 'Preparing…',
  close: 'Close',
  footer: 'The message includes the page link.',
};

/** Top banner with a public page link: open, copy, download QR, share, QR preview. */
export default function PublicLinkBanner({
  title,
  description,
  path,
  qrFileName,
  localQr = false,
  onShare,
  mailShareOnly = false,
  hideSocial = false,
  defaultMailTo = '',
  children,
}: Props) {
  const useMailShare = mailShareOnly || hideSocial;
  const [url, setUrl] = useState('');
  const [copied, setCopied] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [channelOpen, setChannelOpen] = useState(false);
  const [shareNotice, setShareNotice] = useState('');
  const [qrData, setQrData] = useState<{ url: string; src: string }>();

  useEffect(() => {
    setUrl(`${window.location.origin}${path}`);
  }, [path]);

  useEffect(() => {
    if (!localQr || !url) return;
    let cancelled = false;
    void QRCode.toDataURL(url, { width: 600, margin: 4 })
      .then((src) => {
        if (!cancelled) setQrData({ url, src });
      })
      .catch(() => {
        if (!cancelled) setQrData({ url, src: '' });
      });
    return () => {
      cancelled = true;
    };
  }, [localQr, url]);

  const qrSrc = localQr ? (qrData?.url === url ? qrData.src : '') : url && qrImageUrl(url);

  const inviteMessage = (pageUrl: string) =>
    `${title}\n\n${description}\n\n${pageUrl}`.trim();

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      window.prompt('Copy the link', url);
    }
  };

  const downloadQr = async () => {
    if (localQr) {
      if (!qrSrc) return;
      const link = document.createElement('a');
      link.href = qrSrc;
      link.download = `${qrFileName}.png`;
      link.click();
      return;
    }
    const src = qrImageUrl(url, 600);
    try {
      const blob = await (await fetch(src)).blob();
      const href = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = href;
      a.download = `${qrFileName}.png`;
      a.click();
      URL.revokeObjectURL(href);
    } catch {
      window.open(src, '_blank', 'noopener');
    }
  };

  const openShare = () => {
    if (onShare) {
      onShare(url);
      return;
    }
    if (useMailShare) setShareOpen(true);
    else setChannelOpen(true);
  };

  return (
    <>
      <div className="flex flex-col gap-4 rounded-xl bg-gradient-to-r from-blue-700 to-indigo-700 p-5 text-white shadow md:flex-row md:items-center">
        <div className="min-w-0 flex-1">
          <h2 className="text-lg font-bold">{title}</h2>
          <p className="mt-1 text-sm text-blue-100">{description}</p>
          {children ? <div className="mt-3">{children}</div> : null}
          {shareNotice ? <p className="mt-2 text-sm text-green-200">{shareNotice}</p> : null}
          <div className="mt-3 flex flex-wrap gap-2">
            <a
              href={path}
              target="_blank"
              rel="noopener noreferrer"
              className="rounded-md bg-white px-3 py-1.5 text-sm font-semibold text-blue-800 hover:bg-blue-50"
            >
              Open page
            </a>
            <button
              type="button"
              onClick={copy}
              className="rounded-md border border-white/60 px-3 py-1.5 text-sm font-semibold hover:bg-white/10"
            >
              {copied ? 'Link copied' : 'Copy link'}
            </button>
            <button
              type="button"
              onClick={downloadQr}
              disabled={!qrSrc}
              className="rounded-md border border-white/60 px-3 py-1.5 text-sm font-semibold hover:bg-white/10 disabled:opacity-50"
            >
              Download QR
            </button>
            <button
              type="button"
              onClick={openShare}
              disabled={!url}
              className="inline-flex items-center gap-1.5 rounded-md bg-white px-3 py-1.5 text-sm font-semibold text-gray-900 hover:bg-blue-50 disabled:opacity-50"
            >
              <Share2 className="h-4 w-4" />
              Share
            </button>
          </div>
        </div>
        {qrSrc ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={qrSrc} alt="QR code" className="h-28 w-28 shrink-0 rounded-lg bg-white p-1.5" />
        ) : localQr && qrData?.url === url ? (
          <p role="status" className="text-sm text-blue-100">
            QR code unavailable
          </p>
        ) : null}
      </div>

      {useMailShare ? (
        <ShareModal
          open={shareOpen}
          onClose={() => setShareOpen(false)}
          title={title}
          description={description}
          url={url}
          hidePost
          hideFacebook
          showEmail
          defaultMailTo={defaultMailTo}
        />
      ) : !onShare ? (
        <LinkChannelModal
          open={channelOpen}
          initialEmail={defaultMailTo}
          copy={LINK_COPY}
          onClose={() => setChannelOpen(false)}
          onSent={(notice) => {
            setChannelOpen(false);
            setShareNotice(notice);
          }}
          sendLink={async (channel, email) => {
            const message = inviteMessage(url);
            if (channel === 'mail') {
              const res = await fetch('/api/send-email', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ email, subject: title, message }),
              });
              const data = (await res.json().catch(() => ({}))) as { success?: boolean; error?: string };
              if (!res.ok || !data.success) throw new Error(data.error || LINK_COPY.mailFailed);
              return { url, message, emailed: true };
            }
            return { url, message };
          }}
        />
      ) : null}
    </>
  );
}