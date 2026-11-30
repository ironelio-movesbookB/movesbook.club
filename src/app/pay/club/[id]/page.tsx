'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { formatClubMoney } from '@/lib/club/clubCurrency';

type Provider = 'stripe' | 'paypal' | 'satispay';

type PaymentView = {
  id: string;
  status: 'pending' | 'paid' | 'cancelled';
  amountEur: number;
  currency?: string;
  description: string;
  entityName: string;
  memberName: string;
  provider: Provider;
  allowChoice?: boolean;
  providers?: Provider[];
  language?: 'en' | 'it';
  logoUrl?: string | null;
  bannerUrl?: string | null;
};

type CodedError = { code?: string; title?: string; message: string };

type PageProps = {
  params: { id: string };
  searchParams: { provider?: string; session_id?: string; token?: string; cancelled?: string };
};

const TEXT = {
  en: {
    loading: 'Loading the payment',
    notFound: 'Payment not found',
    cancelled: 'The payment was cancelled. You can try again.',
    notCompleted: 'The payment was not completed. You can try again.',
    received: 'Payment received',
    paidTo: (amount: string, entity: string) => `${amount} is paid to ${entity}. You can close this page.`,
    invalidTitle: 'This link is no longer valid',
    invalid: (entity: string) =>
      `${entity} replaced it with a newer payment link. Please use the latest link you received.`,
    payingTo: (entity: string) => `Paying to ${entity}`,
    choose: 'Choose how you want to pay',
    noMethod: 'No online payment method is available. Contact your club.',
    opening: 'Opening the payment…',
    payWith: (amount: string, provider: Provider) =>
      provider === 'stripe' ? `Pay ${amount} by card` : `Pay ${amount} with ${PROVIDER_LABEL[provider]}`,
    note: {
      stripe: 'The card page opens next. The money goes to the club Stripe account.',
      paypal: 'PayPal opens next. The money goes to the club PayPal account.',
      satispay: 'Satispay opens next. The money goes to the club Satispay account.',
    },
    generic: 'Could not start the payment',
  },
  it: {
    loading: 'Caricamento del pagamento',
    notFound: 'Pagamento non trovato',
    cancelled: 'Il pagamento è stato annullato. Puoi riprovare.',
    notCompleted: 'Il pagamento non è stato completato. Puoi riprovare.',
    received: 'Pagamento ricevuto',
    paidTo: (amount: string, entity: string) => `${amount} pagati a ${entity}. Puoi chiudere questa pagina.`,
    invalidTitle: 'Questo link non è più valido',
    invalid: (entity: string) =>
      `${entity} lo ha sostituito con un nuovo link di pagamento. Usa l'ultimo link ricevuto.`,
    payingTo: (entity: string) => `Pagamento a ${entity}`,
    choose: 'Scegli come vuoi pagare',
    noMethod: 'Nessun metodo di pagamento online disponibile. Contatta il tuo club.',
    opening: 'Apertura del pagamento…',
    payWith: (amount: string, provider: Provider) =>
      provider === 'stripe' ? `Paga ${amount} con carta` : `Paga ${amount} con ${PROVIDER_LABEL[provider]}`,
    note: {
      stripe: 'Ora si apre la pagina della carta. Il denaro va sul conto Stripe del club.',
      paypal: 'Ora si apre PayPal. Il denaro va sul conto PayPal del club.',
      satispay: 'Ora si apre Satispay. Il denaro va sul conto Satispay del club.',
    },
    generic: 'Impossibile avviare il pagamento',
  },
} as const;

const PROVIDER_LABEL: Record<Provider, string> = { stripe: 'Stripe', paypal: 'PayPal', satispay: 'Satispay' };

const PROVIDER_LOGO: Record<Provider, string> = {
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
  const [notice, setNotice] = useState<'cancelled' | 'notCompleted' | ''>(searchParams.cancelled ? 'cancelled' : '');
  const [choice, setChoice] = useState<Provider | null>(null);
  const confirmStarted = useRef(false);
  const t = TEXT[payment?.language === 'it' ? 'it' : 'en'];

  const loadPayment = useCallback(
    () =>
      fetch(`/api/club-member-payments/${encodeURIComponent(params.id)}`).then(async (res) => {
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || 'Payment not found');
        const view = data as PaymentView;
        setPayment(view);
        setChoice((current) => current ?? (view.providers?.[0] || view.provider));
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

  const banner = payment?.bannerUrl || '';
  const logo = payment?.logoUrl || '';
  const providers: Provider[] = payment?.allowChoice ? payment.providers ?? [] : payment ? [payment.provider] : [];
  const selected: Provider | null = payment?.allowChoice ? choice : payment?.provider ?? null;
  const amount = payment ? formatClubMoney(payment.amountEur, payment.currency) : '';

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
        ) : (
          <div>
            <p className="text-sm text-gray-600">{payment.description}</p>
            <p className="mt-1 text-sm text-gray-600">{t.payingTo(payment.entityName)}</p>
            <p className="mt-4 text-3xl font-semibold text-gray-950">{amount}</p>
            {notice ? (
              <p className="mt-3 text-sm text-amber-800">{notice === 'cancelled' ? t.cancelled : t.notCompleted}</p>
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
