import crypto from 'crypto';

/** Satispay Business (g_business) API. Requests are signed with the club's RSA key (HTTP Signature). */
const HOSTS = {
  live: 'authservices.satispay.com',
  staging: 'staging.authservices.satispay.com',
} as const;

const WEB_PAY_HOSTS = {
  live: 'online.satispay.com',
  staging: 'staging.online.satispay.com',
} as const;

export type SatispayMode = keyof typeof HOSTS;

export type ActiveSatispayCredentials = {
  mode: SatispayMode;
  keyId: string;
  privateKey: string;
};

type SatispayError = { message?: string; code?: string | number; wlt?: string };

async function readJson<T>(res: Response): Promise<T & SatispayError> {
  return (await res.json().catch(() => ({}))) as T & SatispayError;
}

function errorText(data: SatispayError, status: number): string {
  return `Satispay: ${data.message || data.code || `HTTP ${status}`}`;
}

/**
 * Exchanges the activation code from the Satispay Business dashboard for a key id.
 * The RSA key pair is generated here; only the public key is sent to Satispay.
 */
export async function activateSatispayKey(
  mode: SatispayMode,
  activationCode: string,
): Promise<{ keyId: string; privateKey: string }> {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', {
    modulusLength: 4096,
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  });
  const res = await fetch(`https://${HOSTS[mode]}/g_business/v1/authentication_keys`, {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    body: JSON.stringify({ public_key: publicKey, token: activationCode.trim() }),
    cache: 'no-store',
  });
  const data = await readJson<{ key_id?: string }>(res);
  if (!res.ok || !data.key_id) throw new Error(errorText(data, res.status));
  return { keyId: data.key_id, privateKey };
}

async function satispayRequest<T>(
  creds: ActiveSatispayCredentials,
  method: 'GET' | 'POST',
  path: string,
  body?: Record<string, unknown>,
): Promise<T> {
  const host = HOSTS[creds.mode];
  const bodyText = body ? JSON.stringify(body) : '';
  const digest = `SHA-256=${crypto.createHash('sha256').update(bodyText).digest('base64')}`;
  const date = new Date().toUTCString();
  const signingString = [
    `(request-target): ${method.toLowerCase()} ${path}`,
    `host: ${host}`,
    `date: ${date}`,
    `digest: ${digest}`,
  ].join('\n');
  const signature = crypto.sign('RSA-SHA256', Buffer.from(signingString), creds.privateKey).toString('base64');
  const res = await fetch(`https://${host}${path}`, {
    method,
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      Date: date,
      Digest: digest,
      Authorization: `Signature keyId="${creds.keyId}", algorithm="rsa-sha256", headers="(request-target) host date digest", signature="${signature}"`,
    },
    body: body ? bodyText : undefined,
    cache: 'no-store',
  });
  const data = await readJson<T>(res);
  if (!res.ok) throw new Error(errorText(data, res.status));
  return data;
}

/** Satispay only collects euro. */
export function satispaySupportsCurrency(currency: string): boolean {
  return currency.toUpperCase() === 'EUR';
}

/** Web-button payment: the payer is redirected to Satispay and comes back to redirectUrl. */
export async function createSatispayPayment(
  creds: ActiveSatispayCredentials,
  input: {
    amountEur: number;
    reference: string;
    description: string;
    redirectUrl: string;
    callbackUrl: string;
  },
): Promise<{ id: string; url: string }> {
  const payment = await satispayRequest<{ id?: string; redirect_url?: string }>(
    creds,
    'POST',
    '/g_business/v1/payments',
    {
      flow: 'MATCH_CODE',
      amount_unit: Math.round(input.amountEur * 100),
      currency: 'EUR',
      external_code: input.reference.slice(0, 50),
      callback_url: input.callbackUrl,
      redirect_url: input.redirectUrl,
      metadata: { description: input.description.slice(0, 100) },
    },
  );
  if (!payment.id) throw new Error('Satispay: the payment has no id');
  const url =
    payment.redirect_url ||
    `https://${WEB_PAY_HOSTS[creds.mode]}/pay/${encodeURIComponent(payment.id)}?redirect_url=${encodeURIComponent(input.redirectUrl)}`;
  return { id: payment.id, url };
}

export type SatispayPaymentResult = {
  accepted: boolean;
  amountCents: number;
  currency: string;
  reference: string | null;
};

export async function retrieveSatispayPayment(
  creds: ActiveSatispayCredentials,
  paymentId: string,
): Promise<SatispayPaymentResult> {
  const payment = await satispayRequest<{
    status?: string;
    amount_unit?: number;
    currency?: string;
    external_code?: string | null;
  }>(creds, 'GET', `/g_business/v1/payments/${encodeURIComponent(paymentId)}`);
  return {
    accepted: payment.status === 'ACCEPTED',
    amountCents: Number(payment.amount_unit ?? 0),
    currency: String(payment.currency ?? '').toUpperCase(),
    reference: payment.external_code ?? null,
  };
}
