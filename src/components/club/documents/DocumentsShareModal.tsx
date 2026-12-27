'use client';

import { useEffect, useId, useState } from 'react';
import { Facebook, Mail, MessageCircle, Send, Smartphone, X } from 'lucide-react';
import { getAuthHeaders } from '@/lib/club/servicePurchasesClient';
import {
  buildFacebookShareUrl,
  buildSmsShareUrl,
  buildTelegramSharePickerUrl,
  buildWhatsAppShareUrl,
  ensureShareLinkInMessage,
  FACEBOOK_SHARE_NOTICE,
  openExternalShareUrl,
} from '@/utils/socialShareUrls';

type ShareChannel = 'whatsapp' | 'telegram' | 'facebook' | 'mail' | 'sms';

const CHANNEL_LABEL: Record<ShareChannel, string> = {
  whatsapp: 'WhatsApp',
  telegram: 'Telegram',
  facebook: 'Facebook',
  mail: 'Mail',
  sms: 'SMS',
};

type Props = {
  open: boolean;
  title: string;
  url: string;
  defaultMessage: string;
  onClose: () => void;
  onSent: (notice: string) => void;
};

/** Documents Share: operator message, then the usual WhatsApp / Telegram / Facebook / Mail / SMS tiles. */
export default function DocumentsShareModal({
  open,
  title,
  url,
  defaultMessage,
  onClose,
  onSent,
}: Props) {
  const titleId = useId();
  const [message, setMessage] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [busy, setBusy] = useState<ShareChannel | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setMessage(defaultMessage);
    setEmail('');
    setPhone('');
    setBusy(null);
    setError('');
  }, [open, defaultMessage]);

  if (!open) return null;

  const choose = async (channel: ShareChannel) => {
    if (busy) return;
    const text = ensureShareLinkInMessage(message, url);
    if (!text) {
      setError('Type a message to share.');
      return;
    }
    if (channel === 'mail' && !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(email.trim())) {
      setError('Enter a valid email address for Mail.');
      return;
    }

    const popup =
      channel === 'whatsapp' || channel === 'telegram' || channel === 'facebook'
        ? window.open('about:blank', '_blank')
        : null;
    if (popup) popup.opener = null;

    setBusy(channel);
    setError('');
    try {
      if (channel === 'mail') {
        const res = await fetch('/api/send-email', {
          method: 'POST',
          headers: getAuthHeaders(),
          body: JSON.stringify({
            email: email.trim(),
            subject: title,
            message: text,
          }),
        });
        const result = await res.json().catch(() => ({}));
        if (!res.ok || result.success === false) {
          throw new Error(typeof result.error === 'string' ? result.error : 'Failed to send email');
        }
        onSent(`Mail sent to ${email.trim()}.`);
        onClose();
        return;
      }

      const goTo = (destination: string) => {
        if (popup && !popup.closed) popup.location.href = destination;
        else openExternalShareUrl(destination);
      };

      if (channel === 'whatsapp') goTo(buildWhatsAppShareUrl(phone, text));
      if (channel === 'telegram') goTo(buildTelegramSharePickerUrl(url, text));
      if (channel === 'facebook') {
        await navigator.clipboard?.writeText(text).catch(() => undefined);
        goTo(buildFacebookShareUrl(url));
      }
      if (channel === 'sms') window.location.href = buildSmsShareUrl(phone, text);

      onSent(
        `Shared by ${CHANNEL_LABEL[channel]}.${channel === 'facebook' ? ` ${FACEBOOK_SHARE_NOTICE}` : ''}`,
      );
      onClose();
    } catch (err) {
      if (popup && !popup.closed) popup.close();
      setError(err instanceof Error ? err.message : 'Could not share.');
    } finally {
      setBusy(null);
    }
  };

  const tile =
    'flex flex-col items-center justify-center rounded-lg border-2 border-gray-200 p-3 transition-all disabled:cursor-not-allowed disabled:opacity-50';

  return (
    <div
      className="fixed inset-0 z-[120] flex items-center justify-center bg-black/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
    >
      <div className="relative max-h-[calc(100dvh-2rem)] w-full max-w-md overflow-y-auto rounded-xl border border-gray-200 bg-white p-6 shadow-2xl">
        <button
          type="button"
          onClick={onClose}
          disabled={Boolean(busy)}
          className="absolute right-3 top-3 rounded p-1 text-gray-500 hover:bg-gray-100 disabled:opacity-50"
          aria-label="Close"
        >
          <X className="h-5 w-5" />
        </button>
        <h2 id={titleId} className="pr-8 text-lg font-bold text-gray-900">
          Share
        </h2>
        <p className="mt-1 text-sm text-gray-600">{title}</p>

        <label className="mt-4 block text-xs font-semibold text-gray-700">
          Message
          <textarea
            value={message}
            onChange={(event) => setMessage(event.target.value)}
            disabled={Boolean(busy)}
            rows={5}
            className="mt-1 w-full rounded border border-gray-400 px-2 py-1.5 text-sm font-normal text-gray-900"
          />
        </label>

        <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2">
          <label className="text-xs font-semibold text-gray-700">
            Email (Mail)
            <input
              type="email"
              value={email}
              disabled={Boolean(busy)}
              onChange={(event) => setEmail(event.target.value)}
              className="mt-1 w-full rounded border border-gray-400 px-2 py-1.5 text-sm font-normal text-gray-900"
              placeholder="name@example.com"
            />
          </label>
          <label className="text-xs font-semibold text-gray-700">
            Phone (WhatsApp, SMS)
            <input
              type="tel"
              value={phone}
              disabled={Boolean(busy)}
              onChange={(event) => setPhone(event.target.value)}
              className="mt-1 w-full rounded border border-gray-400 px-2 py-1.5 text-sm font-normal text-gray-900"
              placeholder="+39..."
            />
          </label>
        </div>

        <div className="mt-4 grid grid-cols-3 gap-3 sm:grid-cols-5">
          <button
            type="button"
            disabled={Boolean(busy)}
            onClick={() => void choose('whatsapp')}
            className={`${tile} hover:border-green-500 hover:bg-green-50`}
          >
            <MessageCircle className="mb-1 h-7 w-7 text-green-600" />
            <span className="text-xs font-medium text-gray-700">WhatsApp</span>
          </button>
          <button
            type="button"
            disabled={Boolean(busy)}
            onClick={() => void choose('telegram')}
            className={`${tile} hover:border-blue-500 hover:bg-blue-50`}
          >
            <Send className="mb-1 h-7 w-7 text-blue-600" />
            <span className="text-xs font-medium text-gray-700">Telegram</span>
          </button>
          <button
            type="button"
            disabled={Boolean(busy)}
            onClick={() => void choose('facebook')}
            className={`${tile} hover:border-blue-700 hover:bg-blue-50`}
          >
            <Facebook className="mb-1 h-7 w-7 text-blue-700" />
            <span className="text-xs font-medium text-gray-700">Facebook</span>
          </button>
          <button
            type="button"
            disabled={Boolean(busy)}
            onClick={() => void choose('mail')}
            className={`${tile} hover:border-amber-500 hover:bg-amber-50`}
          >
            <Mail className="mb-1 h-7 w-7 text-amber-600" />
            <span className="text-xs font-medium text-gray-700">Mail</span>
          </button>
          <button
            type="button"
            disabled={Boolean(busy)}
            onClick={() => void choose('sms')}
            className={`${tile} hover:border-teal-600 hover:bg-teal-50`}
          >
            <Smartphone className="mb-1 h-7 w-7 text-teal-700" />
            <span className="text-xs font-medium text-gray-700">SMS</span>
          </button>
        </div>

        {busy ? (
          <p role="status" className="mt-3 text-sm text-gray-600">
            Sharing…
          </p>
        ) : null}
        {error ? (
          <p role="alert" className="mt-3 text-sm text-red-600">
            {error}
          </p>
        ) : null}
      </div>
    </div>
  );
}
