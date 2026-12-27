'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { formatClubMoney } from '@/lib/club/clubCurrency';

type GatewayProvider = 'stripe' | 'paypal' | 'satispay';
type Provider = GatewayProvider | 'money_transfer';

type CreditOffer = {
  assignedAvailable: number;
  creditsToSpend: number;
  discountEur: number;
  amountAfter: number;
  creditMode: string;
  category?: string | null;
};

type CreditsApplied = {
  spent: number;
  discountEur: number;
  originalAmountEur: number;
  creditMode: string;
};

type PaymentView = {
  id: string;
  status: 'pending' | 'paid' | 'cancelled' | 'closed';
  amountEur: number;
  currency?: string;
  description: string;
  entityName: string;
  memberName: string;
  memberPhotoUrl?: string | null;
  provider: Provider;
  allowChoice?: boolean;
  providers?: GatewayProvider[];
  language?: 'en' | 'it';
  logoUrl?: string | null;
  bannerUrl?: string | null;
  clubBeneficiaryName?: string;
  clubIban?: string;
  clubBankDetails?: string;
  creditOffer?: CreditOffer | null;
  creditsApplied?: CreditsApplied | null;
};

type MoneyTransferForm = {
  senderName: string;
  beneficiaryName: string;
  iban: string;
  bankName: string;
  paymentDate: string;
  croTrn: string;
  causal: string;
  photoDataUrl: string;
};

type CodedError = { code?: string; title?: string; message: string };

type PageProps = {
  params: { id: string };
  searchParams: { provider?: string; session_id?: string; token?: string; cancelled?: string };
};

const emptyMt = (): MoneyTransferForm => ({
  senderName: '',
  beneficiaryName: '',
  iban: '',
  bankName: '',
  paymentDate: new Date().toISOString().slice(0, 10),
  croTrn: '',
  causal: '',
  photoDataUrl: '',
});

const TEXT = {
  en: {
    loading: 'Loading the payment',
    notFound: 'Payment not found',
    cancelled: 'The payment was cancelled. You can try again.',
    notCompleted: 'The payment was not completed. You can try again.',
    received: 'Payment received',
    paidTo: (amount: string, entity: string) => `${amount} is paid to ${entity}. You can close this page.`,
    creditsTitle: 'Club credits',
    creditsOffer: (credits: string, discount: string, after: string) =>
      `Use ${credits} credits for ${discount} off. Pay ${after}.`,
    creditsApply: 'Apply club credits',
    creditsApplied: (discount: string, original: string) =>
      `Credits applied: ${discount} off (was ${original}).`,
    creditsApplying: 'Applying credits…',
    creditsFail: 'Could not apply club credits.',
    invalidTitle: 'This link is no longer valid',
    invalid: (entity: string) =>
      `${entity} replaced it with a newer payment link. Please use the latest link you received.`,
    closedTitle: 'This payment link is closed',
    closed: (entity: string) => `The deadline was already paid to ${entity}. Nothing more is due on this link.`,
    payingTo: (entity: string) => `Paying to ${entity}`,
    choose: 'Choose how you want to pay',
    noMethod: 'No online payment method is available. Contact your club.',
    opening: 'Opening the payment…',
    payWith: (amount: string, provider: GatewayProvider) =>
      provider === 'stripe' ? `Pay ${amount} by card` : `Pay ${amount} with ${PROVIDER_LABEL[provider]}`,
    note: {
      stripe: 'The card page opens next. The money goes to the club Stripe account.',
      paypal: 'PayPal opens next. The money goes to the club PayPal account.',
      satispay: 'Satispay opens next. The money goes to the club Satispay account.',
    },
    generic: 'Could not start the payment',
    mtIntro: (entity: string) =>
      `After the bank transfer, fill the details below and confirm to send them to ${entity}.`,
    mtSent: 'Money transfer sent. The club will verify it shortly.',
    mtRequired: 'Sender name, IBAN and CRO/TRN are required.',
    mtPhoto: 'Load a photo of the money transfer (image file).',
    mtSubmitFail: 'Could not submit the money transfer.',
    mtSending: 'Sending…',
    mtConfirm: 'Confirm and send to the Club/Team',
    beneficiary: 'Beneficiary',
    iban: 'IBAN',
    senderName: 'Name and surname of the sender',
    beneficiaryName: 'Name of the beneficiary',
    ibanBeneficiary: 'IBAN beneficiary',
    bankName: 'Name of the bank',
    paymentDate: 'Date of payment',
    croTrn: 'CRO / TRN',
    causal: 'Causal (annotation)',
    mtPhotoLabel: 'Photo of the Money Transfer',
  },
  it: {
    loading: 'Caricamento del pagamento',
    notFound: 'Pagamento non trovato',
    cancelled: 'Il pagamento è stato annullato. Puoi riprovare.',
    notCompleted: 'Il pagamento non è stato completato. Puoi riprovare.',
    received: 'Pagamento ricevuto',
    paidTo: (amount: string, entity: string) => `${amount} pagati a ${entity}. Puoi chiudere questa pagina.`,
    creditsTitle: 'Crediti del club',
    creditsOffer: (credits: string, discount: string, after: string) =>
      `Usa ${credits} crediti per ${discount} di sconto. Paga ${after}.`,
    creditsApply: 'Applica i crediti del club',
    creditsApplied: (discount: string, original: string) =>
      `Crediti applicati: sconto di ${discount} (era ${original}).`,
    creditsApplying: 'Applicazione crediti…',
    creditsFail: 'Impossibile applicare i crediti del club.',
    invalidTitle: 'Questo link non è più valido',
    invalid: (entity: string) =>
      `${entity} lo ha sostituito con un nuovo link di pagamento. Usa l'ultimo link ricevuto.`,
    closedTitle: 'Questo link di pagamento è chiuso',
    closed: (entity: string) =>
      `La scadenza è già stata pagata a ${entity}. Non c'è altro da pagare su questo link.`,
    payingTo: (entity: string) => `Pagamento a ${entity}`,
    choose: 'Scegli come vuoi pagare',
    noMethod: 'Nessun metodo di pagamento online disponibile. Contatta il tuo club.',
    opening: 'Apertura del pagamento…',
    payWith: (amount: string, provider: GatewayProvider) =>
      provider === 'stripe' ? `Paga ${amount} con carta` : `Paga ${amount} con ${PROVIDER_LABEL[provider]}`,
    note: {
      stripe: 'Ora si apre la pagina della carta. Il denaro va sul conto Stripe del club.',
      paypal: 'Ora si apre PayPal. Il denaro va sul conto PayPal del club.',
      satispay: 'Ora si apre Satispay. Il denaro va sul conto Satispay del club.',
    },
    generic: 'Impossibile avviare il pagamento',
    mtIntro: (entity: string) =>
      `Dopo il bonifico, compila i dettagli qui sotto e conferma per inviarli a ${entity}.`,
    mtSent: 'Bonifico inviato. Il club lo verificherà a breve.',
    mtRequired: 'Nome mittente, IBAN e CRO/TRN sono obbligatori.',
    mtPhoto: 'Carica una foto del bonifico (file immagine).',
    mtSubmitFail: 'Impossibile inviare il bonifico.',
    mtSending: 'Invio…',
    mtConfirm: 'Conferma e invia al Club/Team',
    beneficiary: 'Beneficiario',
    iban: 'IBAN',
    senderName: 'Nome e cognome del mittente',
    beneficiaryName: 'Nome del beneficiario',
    ibanBeneficiary: 'IBAN beneficiario',
    bankName: 'Nome della banca',
    paymentDate: 'Data del pagamento',
    croTrn: 'CRO / TRN',
    causal: 'Causale (annotazione)',
    mtPhotoLabel: 'Foto del bonifico',
  },
} as const;

const PROVIDER_LABEL: Record<GatewayProvider, string> = {
  stripe: 'Stripe',
  paypal: 'PayPal',
  satispay: 'Satispay',
};

const PROVIDER_LOGO: Record<GatewayProvider, string> = {
  stripe: '/img/payment_logo/logo_stripe_wordmark.png',
  paypal: '/img/payment_logo/logo_paypal_wordmark.png',
  satispay: '',
};

function codedErrorFrom(data: Record<string, unknown>, fallback: string): CodedError {
  return {
    code: typeof data.code === 'string' ? data.code : undefined,
    title: typeof data.title === 'string' ? data.title : undefined,
    message: typeof data.error === 'string' && data.error ? data.error : fallback,
  };
}

export default function ClubMemberPayPage({ params, searchParams }: PageProps) {
  const [payment, setPayment] = useState<PaymentView | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<CodedError | null>(null);
  const [notice, setNotice] = useState<'cancelled' | 'notCompleted' | 'mtSent' | ''>(
    searchParams.cancelled ? 'cancelled' : '',
  );
  const [choice, setChoice] = useState<GatewayProvider | null>(null);
  const [mt, setMt] = useState<MoneyTransferForm>(emptyMt);
  const confirmStarted = useRef(false);
  const t = TEXT[payment?.language === 'it' ? 'it' : 'en'];

  const loadPayment = useCallback(
    () =>
      fetch(`/api/club-member-payments/${encodeURIComponent(params.id)}`).then(async (res) => {
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || 'Payment not found');
        const view = data as PaymentView;
        setPayment(view);
        setChoice((current) => current ?? (view.providers?.[0] || (view.provider !== 'money_transfer' ? view.provider : null)));
        setMt((current) => ({
          ...current,
          beneficiaryName: current.beneficiaryName || view.clubBeneficiaryName || view.entityName || '',
          iban: current.iban || view.clubIban || '',
        }));
      }),
    [params.id],
  );

  useEffect(() => {
    let active = true;
    setLoading(true);
    void loadPayment()
      .catch((err: unknown) => {
        if (!active) return;
        setError({ message: err instanceof Error ? err.message : 'Payment not found' });
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [loadPayment]);

  useEffect(() => {
    const returning =
      (searchParams.provider === 'stripe' && searchParams.session_id) ||
      (searchParams.provider === 'paypal' && searchParams.token) ||
      searchParams.provider === 'satispay';
    if (!returning || confirmStarted.current) return;
    confirmStarted.current = true;
    setBusy(true);
    void fetch(`/api/club-member-payments/${encodeURIComponent(params.id)}/confirm`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sessionId: searchParams.session_id,
        orderId: searchParams.token,
      }),
    })
      .then(async (res) => {
        const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
        if (data.notCompleted) setNotice('notCompleted');
        else if (!res.ok) setError(codedErrorFrom(data, 'The payment was not completed'));
        return loadPayment();
      })
      .catch(() => setError({ code: '99', message: 'The payment was not completed' }))
      .finally(() => setBusy(false));
  }, [loadPayment, params.id, searchParams.provider, searchParams.session_id, searchParams.token]);

  const pay = async () => {
    if (!payment) return;
    setBusy(true);
    setError(null);
    setNotice('');
    try {
      const res = await fetch(`/api/club-member-payments/${encodeURIComponent(payment.id)}/checkout`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payment.allowChoice && choice ? { provider: choice } : {}),
      });
      const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
      if (!res.ok || typeof data.url !== 'string') {
        setError(codedErrorFrom(data, t.generic));
        setBusy(false);
        return;
      }
      // Stripe / PayPal / Satispay open in a new tab; this page stays on the club pay screen.
      const tab = window.open(data.url, '_blank', 'noopener,noreferrer');
      if (!tab) window.location.href = data.url;
      else setBusy(false);
    } catch {
      setError({ code: '99', message: t.generic });
      setBusy(false);
    }
  };

  const applyCredits = async () => {
    if (!payment?.creditOffer) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/club-member-payments/${encodeURIComponent(payment.id)}/apply-credits`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ creditsToSpend: payment.creditOffer.creditsToSpend }),
        },
      );
      const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
      if (!res.ok) {
        setError(codedErrorFrom(data, t.creditsFail));
        return;
      }
      await loadPayment();
    } catch {
      setError({ message: t.creditsFail });
    } finally {
      setBusy(false);
    }
  };

  const submitMoneyTransfer = async () => {
    if (!payment) return;
    setBusy(true);
    setError(null);
    try {
      if (!mt.senderName.trim() || !mt.iban.trim() || !mt.croTrn.trim()) {
        throw new Error(t.mtRequired);
      }
      const res = await fetch(
        `/api/club-member-payments/${encodeURIComponent(payment.id)}/money-transfer`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(mt),
        },
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || t.mtSubmitFail);
      setNotice('mtSent');
      await loadPayment();
    } catch (err) {
      setError({ message: err instanceof Error ? err.message : t.mtSubmitFail });
    } finally {
      setBusy(false);
    }
  };

  const onPhoto = (file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setError({ message: t.mtPhoto });
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setMt((current) => ({
        ...current,
        photoDataUrl: typeof reader.result === 'string' ? reader.result : '',
      }));
    };
    reader.readAsDataURL(file);
  };

  const banner = payment?.bannerUrl || '';
  const logo = payment?.logoUrl || '';
  const providers: GatewayProvider[] = payment?.allowChoice
    ? payment.providers ?? []
    : payment && payment.provider !== 'money_transfer'
      ? [payment.provider]
      : [];
  const selected: GatewayProvider | null = payment?.allowChoice
    ? choice
    : payment && payment.provider !== 'money_transfer'
      ? payment.provider
      : null;
  const amount = payment ? formatClubMoney(payment.amountEur, payment.currency) : '';
  const inputClass =
    'mt-1 w-full rounded border border-gray-300 px-3 py-2 text-sm text-gray-900 outline-none focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100';

  const creditPanel =
    payment && payment.status === 'pending' ? (
      payment.creditsApplied ? (
        <div className="mt-4 rounded-lg border border-teal-200 bg-teal-50 px-4 py-3 text-sm text-teal-900">
          <p className="font-semibold">{t.creditsTitle}</p>
          <p className="mt-1">
            {t.creditsApplied(
              formatClubMoney(payment.creditsApplied.discountEur, payment.currency),
              formatClubMoney(payment.creditsApplied.originalAmountEur, payment.currency),
            )}
          </p>
        </div>
      ) : payment.creditOffer ? (
        <div className="mt-4 rounded-lg border border-teal-200 bg-teal-50 px-4 py-3 text-sm text-teal-900">
          <p className="font-semibold">{t.creditsTitle}</p>
          <p className="mt-1">
            {t.creditsOffer(
              String(payment.creditOffer.creditsToSpend),
              formatClubMoney(payment.creditOffer.discountEur, payment.currency),
              formatClubMoney(payment.creditOffer.amountAfter, payment.currency),
            )}
          </p>
          <button
            type="button"
            disabled={busy}
            onClick={() => void applyCredits()}
            className="mt-3 w-full rounded bg-teal-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"
          >
            {busy ? t.creditsApplying : t.creditsApply}
          </button>
        </div>
      ) : null
    ) : null;

  return (
    <div className="min-h-screen bg-white text-slate-900">
      <header
        className="relative bg-gradient-to-br from-indigo-900 via-indigo-800 to-sky-700 text-white"
        style={
          banner
            ? {
                backgroundImage: `linear-gradient(rgba(15,23,42,.55), rgba(15,23,42,.75)), url(${banner})`,
                backgroundSize: 'cover',
                backgroundPosition: 'center',
              }
            : undefined
        }
      >
        <div className="mx-auto flex max-w-lg flex-col items-center px-5 py-12 text-center">
          {logo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={logo} alt="" className="mb-4 h-20 w-20 rounded-full bg-white object-contain p-1 shadow-lg" />
          ) : null}
          <h1 className="text-3xl font-extrabold">{payment?.entityName || 'Payment'}</h1>
        </div>
      </header>
      <div className="mx-auto max-w-lg px-4 py-8">
        {loading ? (
          <p className="flex items-center text-sm text-gray-500">
            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            {t.loading}
          </p>
        ) : !payment ? (
          <p className="text-sm text-red-700">{error?.message || t.notFound}</p>
        ) : payment.status === 'paid' ? (
          <div>
            <p className="text-lg font-semibold text-green-800">{t.received}</p>
            <p className="mt-2 text-sm text-gray-700">{t.paidTo(amount, payment.entityName)}</p>
          </div>
        ) : payment.status === 'cancelled' ? (
          <div>
            <p className="text-lg font-semibold text-gray-900">{t.invalidTitle}</p>
            <p className="mt-2 text-sm text-gray-700">{t.invalid(payment.entityName)}</p>
          </div>
        ) : payment.status === 'closed' ? (
          <div>
            <p className="text-lg font-semibold text-gray-900">{t.closedTitle}</p>
            <p className="mt-2 text-sm text-gray-700">{t.closed(payment.entityName)}</p>
            {error ? <p className="mt-3 text-sm text-red-700">{error.message}</p> : null}
          </div>
        ) : payment.provider === 'money_transfer' ? (
          <div className="space-y-5">
            <div className="flex items-center gap-3 rounded-xl border border-gray-200 bg-gray-50 p-4">
              <span className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-full bg-indigo-100 text-xl font-bold text-indigo-800">
                {payment.memberPhotoUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={payment.memberPhotoUrl}
                    alt=""
                    className="h-full w-full object-cover"
                  />
                ) : (
                  (payment.memberName || '?').trim().charAt(0).toUpperCase()
                )}
              </span>
              <div className="min-w-0">
                <p className="truncate text-base font-bold text-gray-900">{payment.memberName}</p>
                <p className="mt-1 text-2xl font-semibold text-gray-950">{amount}</p>
                <p className="mt-1 truncate text-sm text-gray-600">{payment.description}</p>
              </div>
            </div>

            {creditPanel}

            <div className="rounded-xl border border-blue-100 bg-blue-50/70 p-4 text-sm text-gray-800">
              <p>
                <span className="font-semibold">{t.beneficiary}:</span>{' '}
                {payment.clubBeneficiaryName || payment.entityName}
              </p>
              {payment.clubIban ? (
                <p className="mt-1">
                  <span className="font-semibold">{t.iban}:</span> {payment.clubIban}
                </p>
              ) : null}
              {payment.clubBankDetails ? (
                <p className="mt-2 whitespace-pre-wrap text-gray-600">{payment.clubBankDetails}</p>
              ) : null}
            </div>

            <p className="text-sm text-gray-600">{t.mtIntro(payment.entityName)}</p>

            {(
              [
                ['senderName', t.senderName],
                ['beneficiaryName', t.beneficiaryName],
                ['iban', t.ibanBeneficiary],
                ['bankName', t.bankName],
              ] as const
            ).map(([key, label]) => (
              <label key={key} className="block text-sm font-semibold text-gray-700">
                {label}
                <input
                  className={inputClass}
                  value={mt[key]}
                  onChange={(e) => setMt((current) => ({ ...current, [key]: e.target.value }))}
                />
              </label>
            ))}

            <label className="block text-sm font-semibold text-gray-700">
              {t.paymentDate}
              <input
                type="date"
                className={inputClass}
                value={mt.paymentDate}
                onChange={(e) => setMt((current) => ({ ...current, paymentDate: e.target.value }))}
              />
            </label>

            <label className="block text-sm font-semibold text-gray-700">
              {t.croTrn}
              <input
                className={inputClass}
                value={mt.croTrn}
                onChange={(e) => setMt((current) => ({ ...current, croTrn: e.target.value }))}
              />
            </label>

            <label className="block text-sm font-semibold text-gray-700">
              {t.causal}
              <textarea
                className={inputClass}
                rows={2}
                value={mt.causal}
                onChange={(e) => setMt((current) => ({ ...current, causal: e.target.value }))}
              />
            </label>

            <label className="block text-sm font-semibold text-gray-700">
              {t.mtPhotoLabel}
              <input
                type="file"
                accept="image/*"
                className="mt-1 block w-full text-sm"
                onChange={(e) => onPhoto(e.target.files?.[0])}
              />
            </label>
            {mt.photoDataUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={mt.photoDataUrl}
                alt="Money transfer"
                className="max-h-48 rounded border border-gray-200 object-contain"
              />
            ) : null}

            {notice === 'mtSent' ? <p className="text-sm text-amber-800">{t.mtSent}</p> : null}
            {error ? <p className="text-sm text-red-700">{error.message}</p> : null}

            <button
              type="button"
              disabled={busy}
              onClick={() => void submitMoneyTransfer()}
              className="w-full rounded bg-[#1d4ed8] px-4 py-3 text-base font-semibold text-white disabled:opacity-60"
            >
              {busy ? t.mtSending : t.mtConfirm}
            </button>
          </div>
        ) : (
          <div>
            <p className="text-sm text-gray-600">{payment.description}</p>
            <p className="mt-1 text-sm text-gray-600">{t.payingTo(payment.entityName)}</p>
            <p className="mt-4 text-3xl font-semibold text-gray-950">{amount}</p>
            {creditPanel}
            {notice === 'cancelled' || notice === 'notCompleted' ? (
              <p className="mt-3 text-sm text-amber-800">
                {notice === 'cancelled' ? t.cancelled : t.notCompleted}
              </p>
            ) : null}
            {error ? (
              <div className="mt-4 rounded-md border border-red-200 bg-red-50 px-4 py-3">
                {error.code ? (
                  <p className="text-base font-bold text-red-800">{error.title || `Error ${error.code}`}</p>
                ) : null}
                <p className="mt-1 text-sm text-red-700">{error.message}</p>
              </div>
            ) : null}

            {payment.allowChoice ? (
              providers.length === 0 ? (
                <p className="mt-6 text-sm text-red-700">{t.noMethod}</p>
              ) : (
                <fieldset className="mt-6">
                  <legend className="text-sm font-semibold text-gray-800">{t.choose}</legend>
                  <div className="mt-2 grid gap-2">
                    {providers.map((p) => (
                      <label
                        key={p}
                        className={`flex cursor-pointer items-center gap-3 rounded-lg border px-4 py-3 ${
                          choice === p ? 'border-[#7d0e1f] bg-rose-50' : 'border-gray-200'
                        }`}
                      >
                        <input
                          type="radio"
                          name="provider"
                          checked={choice === p}
                          disabled={busy}
                          onChange={() => setChoice(p)}
                        />
                        {PROVIDER_LOGO[p] ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={PROVIDER_LOGO[p]} alt={PROVIDER_LABEL[p]} className="h-6 w-auto object-contain" />
                        ) : (
                          <span className="text-base font-bold text-[#f94c43]">{PROVIDER_LABEL[p]}</span>
                        )}
                      </label>
                    ))}
                  </div>
                </fieldset>
              )
            ) : null}

            {selected && providers.length > 0 ? (
              <>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void pay()}
                  className="mt-6 w-full rounded bg-[#7d0e1f] px-4 py-3 text-base font-semibold text-white disabled:opacity-60"
                >
                  {busy ? t.opening : t.payWith(amount, selected)}
                </button>
                <p className="mt-3 text-xs text-gray-500">{t.note[selected]}</p>
              </>
            ) : null}
          </div>
        )}
      </div>
    </div>
  );
}
