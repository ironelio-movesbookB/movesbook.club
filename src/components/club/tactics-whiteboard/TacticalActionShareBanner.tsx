'use client';

import { useEffect, useRef, useState } from 'react';
import LinkChannelModal from '@/components/club/LinkChannelModal';
import { useLanguage } from '@/contexts/LanguageContext';
import PublicLinkBanner from '@/components/club/sponsors/PublicLinkBanner';
import { clubApiFetch } from '@/lib/club/servicePurchasesClient';
import { inSelectedWorkspace, tacticalActionEndpoint } from './tacticalActionClient';
import { secondaryAction } from './WhiteboardLayout';

const TEXT = {
  en: {
    title: 'Send the Tactical Plan link',
    question: (name: string) => `How would you like to share “${name}”?`,
    email: 'Email (Mail)',
    phone: 'Phone (WhatsApp, SMS)',
    invalidEmail: 'Enter a valid email address for Mail.',
    mailFailed: 'The email could not be sent. Try again or choose another channel.',
    mailed: (recipient: string) => `Tactical Plan link emailed to ${recipient}.`,
    sentBy: (channel: string) => `Opened ${channel} to share the Tactical Plan link.`,
    failed: 'Could not send the Tactical Plan link.',
    creating: 'Preparing to share…',
    close: 'Close',
    footer: 'The recipient can open the link to view the Tactical Plan without signing in.',
    message: (name: string, url: string) => `Open the Tactical Plan “${name}”: ${url}`,
  },
  it: {
    title: 'Invia il link del piano tattico',
    question: (name: string) => `Come vuoi condividere “${name}”?`,
    email: 'Email (Mail)',
    phone: 'Telefono (WhatsApp, SMS)',
    invalidEmail: 'Inserisci un indirizzo email valido per Mail.',
    mailFailed: 'Impossibile inviare l’email. Riprova o scegli un altro canale.',
    mailed: (recipient: string) => `Link del piano tattico inviato a ${recipient}.`,
    sentBy: (channel: string) => `Aperto ${channel} per condividere il link del piano tattico.`,
    failed: 'Impossibile inviare il link del piano tattico.',
    creating: 'Preparazione della condivisione…',
    close: 'Chiudi',
    footer: 'Il destinatario può aprire il link per vedere il piano tattico senza accedere.',
    message: (name: string, url: string) => `Apri il piano tattico “${name}”: ${url}`,
  },
};

export default function TacticalActionShareBanner({ id, name, workspaceId, onClose }: {
  id: string;
  name: string;
  workspaceId?: string | null;
  onClose: () => void;
}) {
  const banner = useRef<HTMLElement>(null);
  const { currentLanguage } = useLanguage();
  const t = TEXT[currentLanguage === 'it' ? 'it' : 'en'];
  const [shareUrl, setShareUrl] = useState('');
  const [notice, setNotice] = useState('');
  const [path, setPath] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    const trigger = document.activeElement;
    banner.current?.focus();
    return () => {
      if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus({ preventScroll: true });
    };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    setPath('');
    setError('');
    void clubApiFetch<{ path: string }>(inSelectedWorkspace(`${tacticalActionEndpoint(id)}/share`, workspaceId), {
      method: 'POST',
      signal: controller.signal,
    })
      .then(({ path }) => { if (!controller.signal.aborted) setPath(path); })
      .catch((error: Error) => { if (!controller.signal.aborted) setError(error.message); });
    return () => controller.abort();
  }, [id, workspaceId]);

  return (
    <section ref={banner} tabIndex={-1} id="tactical-action-share" aria-label="Share Tactical Action" className="mb-4 space-y-2">
      {path ? (
        <PublicLinkBanner
          title="Share Tactical Action"
          description={`Anyone with this link can watch “${name}” and view its saved frames and tactical document.`}
          path={path}
          qrFileName="tactical-action-qr"
          localQr
          onShare={(url) => { setNotice(''); setShareUrl(url); }}
        />
      ) : error ? (
        <p role="alert" className="text-sm text-red-700">{error}</p>
      ) : (
        <p role="status" className="text-sm text-slate-600">Preparing share link…</p>
      )}
      {notice && <p role="status" className="text-sm text-emerald-700">{notice}</p>}
      <button type="button" className={secondaryAction} onClick={onClose}>Close sharing</button>
      <LinkChannelModal
        open={Boolean(shareUrl)}
        copy={{ ...t, question: t.question(name) }}
        onClose={() => setShareUrl('')}
        onSent={(message) => { setShareUrl(''); setNotice(message); }}
        sendLink={async (channel, email) => {
          const message = t.message(name, shareUrl);
          if (channel !== 'mail') return { url: shareUrl, message };
          const result = await clubApiFetch<{ success?: boolean; error?: string }>('/api/send-email', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email, subject: name, message }),
          });
          if (!result.success) throw new Error(result.error || t.mailFailed);
          return { url: shareUrl, message, emailed: true };
        }}
      />
    </section>
  );
}
