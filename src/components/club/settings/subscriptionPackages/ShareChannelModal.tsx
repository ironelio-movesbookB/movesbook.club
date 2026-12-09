'use client';

import { useState } from 'react';
import { Facebook, Mail, MessageCircle, Send, Smartphone, X } from 'lucide-react';
import {
  buildFacebookShareUrl,
  buildSmsShareUrl,
  buildTelegramSharePickerUrl,
  buildWhatsAppShareUrl,
  FACEBOOK_SHARE_NOTICE,
  openExternalShareUrl,
} from '@/utils/socialShareUrls';
import ShareScopeChoice, { shareScopeTitle, type ShareScope } from './ShareScopeChoice';

export type ShareChannel = 'whatsapp' | 'telegram' | 'facebook' | 'mail' | 'sms';

const CHANNEL_LABEL: Record<ShareChannel, string> = {
  whatsapp: 'WhatsApp',
  telegram: 'Telegram',
  facebook: 'Facebook',
  mail: 'Mail',
  sms: 'SMS',
};

type Props = {
  /** Course shown in the table: written in the message. */
  typologyName: string;
  /** Number of courses with Special Packages (for the "all the courses" choice). */
  coursesCount: number;
  onClose: () => void;
  /** Creates the shareable link: only the course shown, or all the courses. */
  createLink: (scope: ShareScope) => Promise<{ link: string; clubName?: string }>;
  /** Mails the link from the server (Mail tile). */
  mailLink: (email: string, link: string, scope: ShareScope) => Promise<void>;
  onSent: (notice: string) => void;
};

/**
 * "Share" of the Subscription Packages table: same tiles as "Send the payment link"
 * (member debt payment). The link opens the Special Packages of the course shown.
 */
export default function ShareChannelModal({ typologyName, coursesCount, onClose, createLink, mailLink, onSent }: Props) {
  const [scope, setScope] = useState<ShareScope>('current');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [busy, setBusy] = useState<ShareChannel | null>(null);
  const [error, setError] = useState('');

  const title = shareScopeTitle(scope, typologyName);

  const choose = async (channel: ShareChannel) => {
    if (busy) return;
    setError('');
    if (channel === 'mail' && !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(email.trim())) {
      setError('Enter a valid email address for Mail.');
      return;
    }
    // Open the share tab now: browsers block windows opened after an await.
    const popup =
      channel === 'whatsapp' || channel === 'telegram' || channel === 'facebook'
        ? window.open('about:blank', '_blank')
        : null;
    setBusy(channel);
    try {
      const { link, clubName } = await createLink(scope);
      const sender = clubName?.trim() || 'Our club';
      const message = `${sender}: ${title}. Open this link to see them: ${link}`;
      const goTo = (url: string) => {
        if (popup && !popup.closed) popup.location.href = url;
        else openExternalShareUrl(url);
      };

      if (channel === 'mail') await mailLink(email.trim(), link, scope);
      if (channel === 'whatsapp') goTo(buildWhatsAppShareUrl(phone, message));
      if (channel === 'telegram') goTo(buildTelegramSharePickerUrl(link, message));
      if (channel === 'facebook') {
        await navigator.clipboard?.writeText(message).catch(() => undefined);
        goTo(buildFacebookShareUrl(link));
      }
      if (channel === 'sms') window.location.href = buildSmsShareUrl(phone, message);

      onSent(
        channel === 'mail'
          ? `Link mailed to ${email.trim()}.`
          : `Link shared by ${CHANNEL_LABEL[channel]}.${channel === 'facebook' ? ` ${FACEBOOK_SHARE_NOTICE}` : ''}`
      );
    } catch (err) {
      if (popup && !popup.closed) popup.close();
      setError(err instanceof Error ? err.message : 'Could not share the link.');
    } finally {
      setBusy(null);
    }
  };

  const tile =
    'flex flex-col items-center justify-center rounded-lg border-2 border-gray-200 p-3 transition-all disabled:cursor-not-allowed disabled:opacity-50';

  return (
    <div className="fixed inset-0 z-[120] flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true">
      <div className="relative w-full max-w-md rounded-xl border border-gray-200 bg-white p-6 shadow-2xl">
        <button
          type="button"
          onClick={onClose}
          disabled={Boolean(busy)}
          className="absolute right-3 top-3 rounded p-1 text-gray-500 hover:bg-gray-100 disabled:opacity-50"
          aria-label="Close"
        >
          <X className="h-5 w-5" />
        </button>
        <h3 className="pr-8 text-lg font-bold text-gray-900">Share the link</h3>
        <div className="mt-3">
          <ShareScopeChoice
            value={scope}
            onChange={setScope}
            courseName={typologyName}
            coursesCount={coursesCount}
            disabled={Boolean(busy)}
          />
        </div>
        <p className="mt-3 text-sm text-gray-600">How do you want to send the link of the {title}?</p>

        <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2">
          <label className="text-xs font-semibold text-gray-700">
            Email (Mail)
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="mt-1 w-full rounded border border-gray-400 px-2 py-1.5 text-sm font-normal text-gray-900"
              placeholder="name@example.com"
            />
          </label>
          <label className="text-xs font-semibold text-gray-700">
            Phone (WhatsApp, SMS)
            <input
              type="tel"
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

        {busy ? <p className="mt-3 text-sm text-gray-600">Creating the link…</p> : null}
        {error ? <p className="mt-3 text-sm text-red-600">{error}</p> : null}
        <p className="mt-4 text-xs text-gray-500">
          The link is read-only and valid for 30 days.{' '}
          {scope === 'all'
            ? 'It opens on the course shown; the other courses with Special Packages can be browsed with the arrows.'
            : 'It shows only this course.'}
        </p>
      </div>
    </div>
  );
}
