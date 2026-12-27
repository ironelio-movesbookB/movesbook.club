/**
 * Short codes shown to payers instead of the provider's technical message.
 * The full provider message is logged and saved on the online payment row (last_error).
 *
 *   01 Stripe not connected     02 Stripe could not start     03 Stripe not confirmed
 *   11 PayPal not connected     12 PayPal could not start     13 PayPal not confirmed
 *   21 Satispay not connected   22 Satispay could not start   23 Satispay not confirmed
 *   31 Payment method not available for this payment
 *   99 Unexpected error
 */
export type PayErrorCode =
  | '01' | '02' | '03'
  | '11' | '12' | '13'
  | '21' | '22' | '23'
  | '31'
  | '99';

export type PayLanguage = 'en' | 'it';

export type PayProviderName = 'stripe' | 'paypal' | 'satispay';

const PROVIDER_BASE: Record<PayProviderName, number> = { stripe: 0, paypal: 10, satispay: 20 };

const PROVIDER_LABEL: Record<PayProviderName, string> = {
  stripe: 'STRIPE',
  paypal: 'PAYPAL',
  satispay: 'SATISPAY',
};

export type PayErrorStage = 'connect' | 'start' | 'confirm';

const STAGE_OFFSET: Record<PayErrorStage, number> = { connect: 1, start: 2, confirm: 3 };

export function payErrorCode(provider: PayProviderName, stage: PayErrorStage): PayErrorCode {
  return String(PROVIDER_BASE[provider] + STAGE_OFFSET[stage]).padStart(2, '0') as PayErrorCode;
}

function providerOfCode(code: PayErrorCode): PayProviderName | null {
  const n = Number(code);
  if (n >= 1 && n <= 3) return 'stripe';
  if (n >= 11 && n <= 13) return 'paypal';
  if (n >= 21 && n <= 23) return 'satispay';
  return null;
}

export function payLanguage(value: string | null | undefined): PayLanguage {
  return String(value ?? '').toLowerCase().startsWith('it') ? 'it' : 'en';
}

/** Title + one plain sentence for the payer. */
export function payErrorText(code: PayErrorCode, language: PayLanguage): { title: string; message: string } {
  const it = language === 'it';
  const title = it ? `Errore ${code}` : `Error ${code}`;
  const provider = providerOfCode(code);
  if (provider) {
    const label = PROVIDER_LABEL[provider];
    return {
      title,
      message: it
        ? `Problemi di pagamento con ${label}. Contatta il tuo club e comunica il codice visualizzato.`
        : `Problems of payment with ${label}. Contact your club and communicate the code displayed.`,
    };
  }
  if (code === '31') {
    return {
      title,
      message: it
        ? 'Questo metodo di pagamento non è disponibile. Scegline un altro o contatta il tuo club.'
        : 'This payment method is not available. Choose another one or contact your club.',
    };
  }
  return {
    title,
    message: it
      ? 'Problemi con il pagamento. Contatta il tuo club e comunica il codice visualizzato.'
      : 'Problems with the payment. Contact your club and communicate the code displayed.',
  };
}
