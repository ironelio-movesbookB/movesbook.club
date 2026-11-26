import type { ActiveStripeCredentials } from '@/lib/payments/paymentSettings';

const STRIPE_API = 'https://api.stripe.com/v1';

async function stripeRequest<T>(
  creds: ActiveStripeCredentials,
  method: 'GET' | 'POST',
  path: string,
  form?: Record<string, string>,
): Promise<T> {
  const res = await fetch(`${STRIPE_API}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${creds.secretKey}`,
      ...(form ? { 'Content-Type': 'application/x-www-form-urlencoded' } : {}),
    },
    body: form ? new URLSearchParams(form).toString() : undefined,
    cache: 'no-store',
  });
  const data = (await res.json().catch(() => ({}))) as T & { error?: { message?: string } };
  if (!res.ok) {
    throw new Error(`Stripe: ${data.error?.message || `HTTP ${res.status}`}`);
  }
  return data;
}

export function euroCents(amountEur: number): number {
  return Math.round(amountEur * 100);
}

const ZERO_DECIMAL_CURRENCIES = new Set([
  'BIF', 'CLP', 'DJF', 'GNF', 'JPY', 'KMF', 'KRW', 'MGA', 'PYG', 'RWF', 'UGX', 'VND', 'VUV', 'XAF', 'XOF', 'XPF',
]);

/** Amount in the smallest unit of the currency (cents, or whole units for JPY and similar). */
export function currencyMinorUnits(amount: number, currency = 'EUR'): number {
  return ZERO_DECIMAL_CURRENCIES.has(currency.toUpperCase()) ? Math.round(amount) : Math.round(amount * 100);
}

/** Hosted Stripe Checkout page for one EUR amount. */
export async function createStripeCheckoutSession(
  creds: ActiveStripeCredentials,
  input: {
    amountEur: number;
    productName: string;
    reference: string;
    customerEmail?: string;
    successUrl: string;
    cancelUrl: string;
    /** Klarna installments. Card checkout does not set this, so Stripe keeps the Dashboard method list. */
    installment?: boolean;
    locale?: string;
    /** ISO currency code; defaults to EUR (amountEur is then in that currency). */
    currency?: string;
  },
): Promise<{ id: string; url: string }> {
  const currency = (input.currency || 'EUR').toUpperCase();
  const form: Record<string, string> = {
    mode: 'payment',
    success_url: input.successUrl,
    cancel_url: input.cancelUrl,
    client_reference_id: input.reference,
    'metadata[registration_payment_id]': input.reference,
    'line_items[0][quantity]': '1',
    'line_items[0][price_data][currency]': currency.toLowerCase(),
    'line_items[0][price_data][unit_amount]': String(currencyMinorUnits(input.amountEur, currency)),
    'line_items[0][price_data][product_data][name]': input.productName.slice(0, 250),
  };
  if (input.installment) {
    form['allowed_payment_method_types[0]'] = 'klarna';
    form.billing_address_collection = 'required';
    form['metadata[payment_method]'] = 'klarna';
    const locale = (input.locale ?? '').toLowerCase();
    if (locale === 'en' || locale === 'it' || locale === 'fr' || locale === 'de' || locale === 'es') {
      form.locale = locale;
    }
  }
  if (input.customerEmail) form.customer_email = input.customerEmail;
  // Club member payments are not Managed Payments products. Newer Stripe accounts enable
  // Managed Payments by default and then require a product tax_code; turn it off first.
  form['managed_payments[enabled]'] = 'false';
  let session: { id: string; url: string | null };
  try {
    session = await stripeRequest<{ id: string; url: string | null }>(creds, 'POST', '/checkout/sessions', form);
  } catch (error) {
    // Older Stripe accounts reject the unknown managed_payments parameter: retry without it.
    const message = error instanceof Error ? error.message : '';
    if (!/managed[ _]payments|unknown parameter/i.test(message)) throw error;
    const { ['managed_payments[enabled]']: _ignored, ...withoutManaged } = form;
    session = await stripeRequest<{ id: string; url: string | null }>(creds, 'POST', '/checkout/sessions', withoutManaged);
  }
  if (!session.url) throw new Error('Stripe: checkout session has no URL');
  return { id: session.id, url: session.url };
}

export type StripeSessionResult = {
  paid: boolean;
  amountCents: number;
  currency: string;
  reference: string | null;
  paymentIntent: string | null;
};

export async function retrieveStripeCheckoutSession(
  creds: ActiveStripeCredentials,
  sessionId: string,
): Promise<StripeSessionResult> {
  const session = await stripeRequest<{
    payment_status?: string;
    amount_total?: number | null;
    currency?: string | null;
    client_reference_id?: string | null;
    payment_intent?: string | { id?: string } | null;
  }>(creds, 'GET', `/checkout/sessions/${encodeURIComponent(sessionId)}`);
  const intent = session.payment_intent;
  return {
    paid: session.payment_status === 'paid',
    amountCents: Number(session.amount_total ?? 0),
    currency: String(session.currency ?? '').toLowerCase(),
    reference: session.client_reference_id ?? null,
    paymentIntent: typeof intent === 'string' ? intent : intent?.id ?? null,
  };
}
