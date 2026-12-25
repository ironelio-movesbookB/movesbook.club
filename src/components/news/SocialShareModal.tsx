'use client';

import { useState, useEffect } from 'react';
import { X, Link2, MessageCircle, Send, Facebook, Mail } from 'lucide-react';
import { getAuthHeaders } from '@/lib/club/servicePurchasesClient';
import {
  buildTelegramSharePickerUrl,
  buildWhatsAppShareUrl,
  ensureShareLinkInMessage,
  FACEBOOK_SHARE_NOTICE,
  openExternalShareUrl,
  shareViaFacebook,
} from '@/utils/socialShareUrls';

interface SocialShareModalProps {
  isOpen: boolean;
  onClose: () => void;
  articleUrl: string;
  articleTitle: string;
  articleImage?: string | null;
  /** Modal heading (default: Share this article) */
  heading?: string;
  /** Raise z-index above workout plan overlays */
  elevated?: boolean;
  onPostToMovesbook?: () => void;
  /** Hide the Facebook tile (e.g. invitation links). */
  showFacebook?: boolean;
  /**
   * Show a Mail tile. Opens the Movesbook Send mail box (To + message via
   * the configured email service), not a mailto: draft in the local mail client.
   */
  mailSubject?: string;
}

export default function SocialShareModal({
  isOpen,
  onClose,
  articleUrl,
  articleTitle,
  articleImage,
  heading = 'Share this article',
  elevated = false,
  onPostToMovesbook,
  showFacebook = true,
  mailSubject,
}: SocialShareModalProps) {
  const [copied, setCopied] = useState(false);
  const [mailOpen, setMailOpen] = useState(false);
  const [mailTo, setMailTo] = useState('');
  const [mailSubjectValue, setMailSubjectValue] = useState('');
  const [mailMessage, setMailMessage] = useState('');
  const [mailSending, setMailSending] = useState(false);
  const [mailError, setMailError] = useState('');

  useEffect(() => {
    if (!isOpen) {
      setCopied(false);
      setMailOpen(false);
      setMailTo('');
      setMailSubjectValue('');
      setMailMessage('');
      setMailError('');
      setMailSending(false);
    }
  }, [isOpen]);

  useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = 'unset';
    }
    return () => {
      document.body.style.overflow = 'unset';
    };
  }, [isOpen]);

  if (!isOpen) return null;

  const overlayZ = elevated ? 'z-[10000000]' : 'z-[9999]';
  const panelZ = elevated ? 'z-[10000001]' : 'z-[10000]';

  const shareText = ensureShareLinkInMessage(
    articleTitle.trim() || 'Check this out on Movesbook',
    articleUrl
  );

  const handleWhatsApp = () => {
    if (!articleUrl) return;
    openExternalShareUrl(buildWhatsAppShareUrl(undefined, shareText));
  };

  const handleTelegram = () => {
    if (!articleUrl) return;
    openExternalShareUrl(buildTelegramSharePickerUrl(articleUrl, shareText));
  };

  const handleFacebook = async () => {
    if (!articleUrl) return;
    const fb = await shareViaFacebook(articleUrl, shareText);
    if (fb.copiedToClipboard) {
      alert(FACEBOOK_SHARE_NOTICE);
    }
  };

  const handleMail = () => {
    if (!articleUrl) return;
    setMailError('');
    setMailTo('');
    setMailSubjectValue(mailSubject ?? articleTitle);
    setMailMessage(shareText);
    setMailOpen(true);
  };

  const handleSendMail = async () => {
    const to = mailTo.trim();
    const message = mailMessage.trim();
    if (!to || !message) {
      setMailError('Enter email and message.');
      return;
    }
    if (!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(to)) {
      setMailError('Enter a valid email address.');
      return;
    }
    setMailSending(true);
    setMailError('');
    try {
      const res = await fetch('/api/send-email', {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({
          email: to,
          subject: mailSubjectValue.trim() || mailSubject || articleTitle,
          message,
        }),
      });
      const result = await res.json().catch(() => ({}));
      if (!res.ok || result.success === false) {
        throw new Error(
          typeof result.error === 'string' ? result.error : 'Failed to send email',
        );
      }
      setMailOpen(false);
      onClose();
      window.alert('Email sent successfully.');
    } catch (e: unknown) {
      setMailError(e instanceof Error ? e.message : 'Error sending email');
    } finally {
      setMailSending(false);
    }
  };

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(articleUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch (err) {
      console.error('Failed to copy:', err);
    }
  };

  return (
    <>
      <div
        className={`fixed inset-0 bg-black bg-opacity-50 ${overlayZ} transition-opacity`}
        onClick={onClose}
      />
      <div className={`fixed inset-0 ${panelZ} flex items-center justify-center p-4 pointer-events-none`}>
        <div
          className="bg-white rounded-xl shadow-2xl w-full max-w-md border border-gray-200 relative pointer-events-auto"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="p-6">
            <div className="flex items-center justify-between mb-6">
              <h3 className="text-xl font-bold text-gray-900">
                {heading}
              </h3>
              <button
                onClick={onClose}
                className="p-2 hover:bg-gray-100 rounded-lg transition-colors"
                aria-label="Close modal"
              >
                <X className="w-5 h-5 text-gray-600" />
              </button>
            </div>

            <div className="grid grid-cols-3 gap-4 mb-6">
              <button
                onClick={handleWhatsApp}
                className="flex flex-col items-center justify-center p-4 border-2 border-gray-200 rounded-lg hover:border-green-500 hover:bg-green-50 transition-all group"
              >
                <MessageCircle className="w-8 h-8 text-green-600 mb-2" />
                <span className="text-sm font-medium text-gray-700 group-hover:text-green-700">
                  WhatsApp
                </span>
              </button>

              <button
                onClick={handleTelegram}
                className="flex flex-col items-center justify-center p-4 border-2 border-gray-200 rounded-lg hover:border-blue-500 hover:bg-blue-50 transition-all group"
              >
                <Send className="w-8 h-8 text-blue-600 mb-2" />
                <span className="text-sm font-medium text-gray-700 group-hover:text-blue-700">
                  Telegram
                </span>
              </button>

              {mailSubject !== undefined && (
                <button
                  onClick={handleMail}
                  className="flex flex-col items-center justify-center p-4 border-2 border-gray-200 rounded-lg hover:border-amber-500 hover:bg-amber-50 transition-all group"
                >
                  <Mail className="w-8 h-8 text-amber-600 mb-2" />
                  <span className="text-sm font-medium text-gray-700 group-hover:text-amber-700">
                    Mail
                  </span>
                </button>
              )}

              {showFacebook && (
                <button
                  onClick={handleFacebook}
                  className="flex flex-col items-center justify-center p-4 border-2 border-gray-200 rounded-lg hover:border-blue-700 hover:bg-blue-50 transition-all group"
                >
                  <Facebook className="w-8 h-8 text-blue-700 mb-2" />
                  <span className="text-sm font-medium text-gray-700 group-hover:text-blue-800">
                    Facebook
                  </span>
                </button>
              )}
            </div>

            <div className="border-t border-gray-200 pt-4 space-y-2">
              <button
                onClick={handleCopyLink}
                className="w-full flex items-center gap-3 px-4 py-3 text-left text-gray-700 bg-gray-50 hover:bg-gray-100 rounded-lg transition-colors"
              >
                <Link2 className="w-5 h-5 text-gray-600" />
                <span className="font-medium">
                  {copied ? 'Link copied!' : 'Get link'}
                </span>
              </button>

              {onPostToMovesbook && (
                <button
                  onClick={(e) => {
                    e.preventDefault();
                    onPostToMovesbook();
                  }}
                  className="w-full flex items-center gap-3 px-4 py-3 text-left text-gray-700 bg-gray-50 hover:bg-gray-100 rounded-lg transition-colors"
                >
                  <span className="text-xl">📝</span>
                  <span className="font-medium">Post on Movesbook</span>
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {mailOpen ? (
        <div className={`fixed inset-0 ${elevated ? 'z-[10000002]' : 'z-[10001]'} flex items-center justify-center bg-black/40 p-4`}>
          <div className="relative w-full max-w-md rounded-xl bg-white p-6 shadow-xl">
            <button
              type="button"
              onClick={() => setMailOpen(false)}
              disabled={mailSending}
              className="absolute right-3 top-3 text-gray-400 hover:text-black disabled:opacity-50"
              aria-label="Close"
            >
              <X className="h-5 w-5" />
            </button>
            <h2 className="mb-1 text-lg font-semibold text-gray-900">Send mail</h2>
            <p className="mb-4 text-xs text-gray-500">
              Mail is sent from Movesbook using the configured email service.
            </p>
            <label className="mb-2 block text-sm font-medium text-gray-700">Mail address</label>
            <input
              type="email"
              autoFocus
              value={mailTo}
              onChange={(e) => setMailTo(e.target.value)}
              placeholder="name@example.com"
              className="mb-3 w-full rounded border border-gray-400 px-3 py-2 text-sm text-gray-900"
              autoComplete="email"
            />
            <label className="mb-2 block text-sm font-medium text-gray-700">
              Subject (optional)
            </label>
            <input
              type="text"
              value={mailSubjectValue}
              onChange={(e) => setMailSubjectValue(e.target.value)}
              className="mb-3 w-full rounded border border-gray-400 px-3 py-2 text-sm text-gray-900"
            />
            <label className="mb-2 block text-sm font-medium text-gray-700">Message</label>
            <textarea
              value={mailMessage}
              onChange={(e) => setMailMessage(e.target.value)}
              rows={5}
              placeholder="Write your message…"
              className="mb-3 w-full resize-none rounded border border-gray-400 px-3 py-2 text-sm text-gray-900"
            />
            {mailError ? <p className="mb-2 text-sm text-red-600">{mailError}</p> : null}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setMailOpen(false)}
                disabled={mailSending}
                className="rounded border border-gray-400 px-4 py-2 text-sm hover:bg-gray-50 disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleSendMail()}
                disabled={mailSending}
                className="rounded bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
              >
                {mailSending ? 'Sending…' : 'Send mail'}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
