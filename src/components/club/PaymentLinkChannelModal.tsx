'use client';

import { useEffect, useState } from 'react';
import { clubApiFetch } from '@/lib/club/servicePurchasesClient';
import LinkChannelModal, { type LinkChannel } from './LinkChannelModal';

export type PaymentLinkChannel = LinkChannel;

export type PaymentLinkResult = {
  payUrl: string;
  emailed?: boolean;
  entityName?: string;
};

type Props = {
  open: boolean;
  memberUserId: string;
  memberName?: string;
  amountEur: number;
  onClose: () => void;
  /** Creates the link (and the purchase when needed). Mail is sent by the server to `email`. */
  sendLink: (channel: PaymentLinkChannel, email: string) => Promise<PaymentLinkResult>;
  onSent: (notice: string) => void;
};

function euro(amount: number): string {
  return `€ ${amount.toFixed(2)}`;
}

/** Written in the club admin's language (Settings of the owner), English when not Italian. */
const TEXT = {
  en: {
    title: 'Send the payment link',
    question: (member: string, amount: string) => `How does ${member} want to receive the link for ${amount}?`,
    theMember: 'the member',
    email: 'Email (Mail)',
    phone: 'Phone (WhatsApp, SMS)',
    invalidEmail: 'Enter a valid email address for Mail.',
    yourClub: 'Your club',
    message: (entity: string, amount: string, url: string) =>
      `${entity}: payment request of ${amount}. Open this link to pay: ${url}`,
    mailFailed: 'The link was created but the mail could not be sent. Choose another channel.',
    mailed: (to: string) => `Payment link mailed to ${to}. The payment is recorded when the member pays.`,
    sentBy: (channel: string) => `Payment link sent by ${channel}. The payment is recorded when the member pays.`,
    failed: 'Could not send the payment link',
    creating: 'Creating the link…',
    close: 'Close',
    footer:
      'After the link is sent this form closes. The purchase and its deadlines stay open until the member pays; then the payment, the deadlines and the receipt (when Tax doc is ticked) are updated automatically.',
  },
  it: {
    title: 'Invia il link di pagamento',
    question: (member: string, amount: string) => `Come vuole ricevere ${member} il link per ${amount}?`,
    theMember: 'il membro',
    email: 'Email (Mail)',
    phone: 'Telefono (WhatsApp, SMS)',
    invalidEmail: 'Inserisci un indirizzo email valido per Mail.',
    yourClub: 'Il tuo club',
    message: (entity: string, amount: string, url: string) =>
      `${entity}: richiesta di pagamento di ${amount}. Apri questo link per pagare: ${url}`,
    mailFailed: 'Il link è stato creato ma la mail non è stata inviata. Scegli un altro canale.',
    mailed: (to: string) => `Link di pagamento inviato a ${to}. Il pagamento viene registrato quando il membro paga.`,
    sentBy: (channel: string) =>
      `Link di pagamento inviato tramite ${channel}. Il pagamento viene registrato quando il membro paga.`,
    failed: 'Impossibile inviare il link di pagamento',
    creating: 'Creazione del link…',
    close: 'Chiudi',
    footer:
      "Dopo l'invio del link questo modulo si chiude. L'acquisto e le sue scadenze restano aperti finché il membro non paga; poi il pagamento, le scadenze e la ricevuta (se Doc. fiscale è spuntato) vengono aggiornati automaticamente.",
  },
} as const;

export default function PaymentLinkChannelModal({
  open, memberUserId, memberName, amountEur, onClose, sendLink, onSent,
}: Props) {
  const [contact, setContact] = useState<{ id: string; email?: string; phone?: string; language?: string }>();
  const member = contact?.id === memberUserId ? contact : undefined;
  const t = TEXT[member?.language === 'it' ? 'it' : 'en'];

  useEffect(() => {
    if (!open || !memberUserId) return;
    const controller = new AbortController();
    void clubApiFetch<{ email?: string; phone?: string; language?: string }>(
      `/api/club/member-online-payments?memberUserId=${encodeURIComponent(memberUserId)}`,
      { signal: controller.signal },
    )
      .then((data) => {
        if (!controller.signal.aborted) setContact({ ...data, id: memberUserId });
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, [open, memberUserId]);

  return (
    <LinkChannelModal
      open={open}
      initialEmail={member?.email}
      initialPhone={member?.phone}
      copy={{ ...t, question: t.question(memberName?.trim() || t.theMember, euro(amountEur)) }}
      onClose={onClose}
      onSent={onSent}
      sendLink={async (channel, email) => {
        const result = await sendLink(channel, email);
        return {
          url: result.payUrl,
          emailed: result.emailed,
          message: t.message(result.entityName?.trim() || t.yourClub, euro(amountEur), result.payUrl),
        };
      }}
    />
  );
}
