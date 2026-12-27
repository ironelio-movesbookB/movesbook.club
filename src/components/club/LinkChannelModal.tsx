'use client';

import { useEffect, useId, useState, type ReactNode } from 'react';
import { Facebook, Mail, MessageCircle, Send, Smartphone, X } from 'lucide-react';
import {
  buildFacebookShareUrl,
  buildSmsShareUrl,
  buildTelegramSharePickerUrl,
  buildWhatsAppShareUrl,
  FACEBOOK_SHARE_NOTICE,
  openExternalShareUrl,
} from '@/utils/socialShareUrls';

export type LinkChannel = 'whatsapp' | 'telegram' | 'facebook' | 'mail' | 'sms';

type LinkChannelCopy = {
  title: string;
  question: string;
  email: string;
  phone: string;
  invalidEmail: string;
  mailFailed: string;
  mailed: (email: string) => string;
  sentBy: (channel: string) => string;
  failed: string;
  creating: string;
  close: string;
  footer: string;
};

type Props = {
  open: boolean;
  initialEmail?: string;
  initialPhone?: string;
  copy: LinkChannelCopy;
  onClose: () => void;
  sendLink: (channel: LinkChannel, email: string) => Promise<{ url: string; message: string; emailed?: boolean; notice?: string }>;
  onSent: (notice: string) => void;
  recipientPicker?: ReactNode;
  selectedRecipients?: { count: number; emails: string[] };
};

const CHANNEL_LABEL: Record<LinkChannel, string> = {
  whatsapp: 'WhatsApp',
  telegram: 'Telegram',
  facebook: 'Facebook',
  mail: 'Mail',
  sms: 'SMS',
};

export default function LinkChannelModal({
  open, initialEmail = '', initialPhone = '', copy: t, onClose, sendLink, onSent, recipientPicker, selectedRecipients,
}: Props) {
  const titleId = useId();
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [busy, setBusy] = useState<LinkChannel | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setError('');
    setBusy(null);
  }, [open]);

  useEffect(() => {
    if (open) setEmail(initialEmail);
  }, [open, initialEmail]);

  useEffect(() => {
    if (open) setPhone(initialPhone);
  }, [open, initialPhone]);

  if (!open) return null;

  const allowExternal = !selectedRecipients || selectedRecipients.count === 1;
  const mailDisabled = selectedRecipients?.emails.length === 0;

  async function choose(channel: LinkChannel) {
    if (busy || (channel === 'mail' ? mailDisabled : !allowExternal)) return;
    setError('');
    if (channel === 'mail' && !selectedRecipients && !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(email.trim())) {
      setError(t.invalidEmail);
      return;
    }

    // Reserve the tab during the click so browsers allow the external share after the request.
    const popup = channel === 'whatsapp' || channel === 'telegram' || channel === 'facebook'
      ? window.open('about:blank', '_blank')
      : null;
    if (popup) popup.opener = null;

    setBusy(channel);
    try {
      const { url, message, emailed, notice } = await sendLink(channel, email.trim());
      const goTo = (destination: string) => {
        if (popup && !popup.closed) popup.location.href = destination;
        else openExternalShareUrl(destination);
      };

      if (channel === 'mail' && !emailed) throw new Error(t.mailFailed);
      if (channel === 'whatsapp') goTo(buildWhatsAppShareUrl(phone, message));
      if (channel === 'telegram') goTo(buildTelegramSharePickerUrl(url, message));
      if (channel === 'facebook') {
        await navigator.clipboard?.writeText(message).catch(() => undefined);
        goTo(buildFacebookShareUrl(url));
      }
      if (channel === 'sms') window.location.href = buildSmsShareUrl(phone, message);

      const defaultNotice = channel === 'mail'
        ? t.mailed(email.trim())
        : `${t.sentBy(CHANNEL_LABEL[channel])}${channel === 'facebook' ? ` ${FACEBOOK_SHARE_NOTICE}` : ''}`;
      onSent(notice ?? defaultNotice);
    } catch (err) {
      if (popup && !popup.closed) popup.close();
      setError(err instanceof Error ? err.message : t.failed);
    } finally {
      setBusy(null);
    }
  }

  const tile =
    'flex flex-col items-center justify-center rounded-lg border-2 border-gray-200 p-3 transition-all disabled:cursor-not-allowed disabled:opacity-50';

  return (
    <div className="fixed inset-0 z-[120] flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true" aria-labelledby={titleId}>
      <div className="relative max-h-[calc(100dvh-2rem)] w-full max-w-md overflow-y-auto rounded-xl border border-gray-200 bg-white p-6 shadow-2xl">
        <button
          type="button"
          onClick={onClose}
          disabled={Boolean(busy)}
          className="absolute right-3 top-3 rounded p-1 text-gray-500 hover:bg-gray-100 disabled:opacity-50"
          aria-label={t.close}
        >
          <X className="h-5 w-5" />
        </button>
        <h3 id={titleId} className="pr-8 text-lg font-bold text-gray-900">{t.title}</h3>
        <p className="mt-1 text-sm text-gray-600">{t.question}</p>
        {recipientPicker && <fieldset disabled={Boolean(busy)}>{recipientPicker}</fieldset>}

        <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2">
          <label className="text-xs font-semibold text-gray-700">
            {t.email}
            <input
              type={selectedRecipients ? 'text' : 'email'}
              disabled={Boolean(busy)}
              readOnly={Boolean(selectedRecipients)}
              value={selectedRecipients ? selectedRecipients.emails.join(', ') : email}
              onChange={(e) => setEmail(e.target.value)}
              className="mt-1 w-full rounded border border-gray-400 px-2 py-1.5 text-sm font-normal text-gray-900"
              placeholder="name@example.com"
            />
          </label>
          <label className="text-xs font-semibold text-gray-700">
            {t.phone}
            <input
              type="tel"
              disabled={Boolean(busy) || !allowExternal}
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="mt-1 w-full rounded border border-gray-400 px-2 py-1.5 text-sm font-normal text-gray-900"
              placeholder="+39..."
            />
          </label>
        </div>

        <div className="mt-4 grid grid-cols-3 gap-3 sm:grid-cols-5">
          <button
            type="button"
            disabled={Boolean(busy) || !allowExternal}
            onClick={() => void choose('whatsapp')}
            className={`${tile} hover:border-green-500 hover:bg-green-50`}
          >
            <MessageCircle className="mb-1 h-7 w-7 text-green-600" />
            <span className="text-xs font-medium text-gray-700">WhatsApp</span>
          </button>
          <button
            type="button"
            disabled={Boolean(busy) || !allowExternal}
            onClick={() => void choose('telegram')}
            className={`${tile} hover:border-blue-500 hover:bg-blue-50`}
          >
            <Send className="mb-1 h-7 w-7 text-blue-600" />
            <span className="text-xs font-medium text-gray-700">Telegram</span>
          </button>
          <button
            type="button"
            disabled={Boolean(busy) || !allowExternal}
            onClick={() => void choose('facebook')}
            className={`${tile} hover:border-blue-700 hover:bg-blue-50`}
          >
            <Facebook className="mb-1 h-7 w-7 text-blue-700" />
            <span className="text-xs font-medium text-gray-700">Facebook</span>
          </button>
          <button
            type="button"
            disabled={Boolean(busy) || mailDisabled}
            onClick={() => void choose('mail')}
            className={`${tile} hover:border-amber-500 hover:bg-amber-50`}
          >
            <Mail className="mb-1 h-7 w-7 text-amber-600" />
            <span className="text-xs font-medium text-gray-700">Mail</span>
          </button>
          <button
            type="button"
            disabled={Boolean(busy) || !allowExternal}
            onClick={() => void choose('sms')}
            className={`${tile} hover:border-teal-600 hover:bg-teal-50`}
          >
            <Smartphone className="mb-1 h-7 w-7 text-teal-700" />
            <span className="text-xs font-medium text-gray-700">SMS</span>
          </button>
        </div>

        {busy ? <p role="status" className="mt-3 text-sm text-gray-600">{t.creating}</p> : null}
        {error ? <p role="alert" className="mt-3 text-sm text-red-600">{error}</p> : null}
        <p className="mt-4 text-xs text-gray-500">{t.footer}</p>
      </div>
    </div>
  );
}
