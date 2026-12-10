'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  deskPaymentFormOptions,
  normalizePaymentTypeValue,
  OTHERS_PAYMENT_OPTION,
  PAY_BY_LINK_METHOD,
  PAY_BY_LINK_OPTION,
  PAY_MODE_TONE_COLOR,
  PAYMENT_TYPE_OPTIONS,
  payModeTone,
  splitPaymentMethodsForForm,
} from '@/lib/procedures/payModes';

function toneStyle(value: string) {
  return { color: PAY_MODE_TONE_COLOR[payModeTone(value)] };
}

type Props = {
  value: string;
  onChange: (value: string) => void;
  defaultPaymentMethods?: string[];
  disabled?: boolean;
  className?: string;
  id?: string;
  /** When true, include an empty "select" option. */
  allowEmpty?: boolean;
  /**
   * When set, the list is only these method values (the ones ticked for members).
   * Null keeps the usual defaults-plus-Others list.
   */
  allowedMethods?: string[] | null;
  extraOptions?: { value: string; label: string }[];
  /** Shown greyed out and not selectable. */
  disabledMethods?: string[];
  /**
   * Desk catalog for Orders / product payment / member debt:
   * fixed order, always-on POS / credit voucher / pay with link,
   * plus enabled member payment methods.
   */
  deskCatalog?: boolean;
  includeCollectOnSite?: boolean;
  stripeEnabled?: boolean;
  /** Adds "Pay by link" (the payer picks Stripe, PayPal or Satispay on the pay page). */
  payByLink?: boolean;
};

/**
 * Shows up to 5 tagged default methods, plus "Others" to reveal the rest.
 * With deskCatalog, uses the desk payment form order instead.
 */
export default function PaymentModeSelect({
  value,
  onChange,
  defaultPaymentMethods,
  disabled,
  className,
  id,
  allowEmpty = true,
  allowedMethods,
  extraOptions = [],
  disabledMethods = [],
  deskCatalog = false,
  includeCollectOnSite = false,
  stripeEnabled = false,
  payByLink = false,
}: Props) {
  // Keep settings colors (black / red / blue) even when a method is not selectable.
  const optionProps = (method: string) => ({
    disabled: disabledMethods.includes(method),
    style: {
      ...toneStyle(method),
      ...(disabledMethods.includes(method) ? { opacity: 0.55 } : null),
    },
  });

  const deskOptions = useMemo(() => {
    if (!deskCatalog) return [];
    const options = deskPaymentFormOptions({
      enabledMethods: allowedMethods,
      stripeEnabled:
        stripeEnabled ||
        extraOptions.some((option) => option.value === 'stripe') ||
        (Array.isArray(allowedMethods) && allowedMethods.includes('stripe')),
      includeCollectOnSite,
    });
    for (const extra of extraOptions) {
      if (!options.some((option) => option.value === extra.value)) {
        options.push(extra);
      }
    }
    return options;
  }, [deskCatalog, allowedMethods, stripeEnabled, includeCollectOnSite, extraOptions]);

  const locked = !deskCatalog && Array.isArray(allowedMethods);
  const normalizedValue = locked || deskCatalog ? value : normalizePaymentTypeValue(value) || value;
  const lockedOptions = useMemo(() => {
    if (!locked) return [];
    const allowed = new Set(allowedMethods);
    const known: { value: string; label: string }[] = PAYMENT_TYPE_OPTIONS.filter((option) =>
      allowed.has(option.value),
    ).map((option) => ({
      value: option.value,
      label: option.label,
    }));
    for (const extra of extraOptions) {
      if (!known.some((option) => option.value === extra.value)) known.push(extra);
    }
    return known;
  }, [locked, allowedMethods, extraOptions]);
  const { defaults, others } = useMemo(
    () =>
      locked || deskCatalog
        ? { defaults: [], others: [] }
        : splitPaymentMethodsForForm(defaultPaymentMethods),
    [defaultPaymentMethods, locked, deskCatalog],
  );

  const valueInOthers = Boolean(
    normalizedValue && others.some((o) => o.value === normalizedValue),
  );
  const [showOthers, setShowOthers] = useState(valueInOthers);

  useEffect(() => {
    if (valueInOthers) setShowOthers(true);
  }, [valueInOthers]);

  const handleChange = (next: string) => {
    if (next === OTHERS_PAYMENT_OPTION) {
      setShowOthers(true);
      if (!valueInOthers) onChange('');
      return;
    }
    onChange(next);
  };

  const selectValue = normalizedValue
    ? normalizedValue
    : showOthers && others.length > 0
      ? OTHERS_PAYMENT_OPTION
      : '';

  return (
    <select
      id={id}
      disabled={disabled}
      className={className}
      style={toneStyle(selectValue)}
      value={selectValue}
      onChange={(e) => handleChange(e.target.value)}
    >
      {allowEmpty ? (
        <option value="" style={toneStyle('')}>
          select
        </option>
      ) : null}
      {deskCatalog
        ? deskOptions.map((m) => (
            <option key={m.value} value={m.value} {...optionProps(m.value)}>
              {m.label}
            </option>
          ))
        : null}
      {locked
        ? lockedOptions.map((m) => (
            <option key={m.value} value={m.value} {...optionProps(m.value)}>
              {m.label}
            </option>
          ))
        : null}
      {!locked && !deskCatalog
        ? defaults.map((m) => (
            <option key={m.value} value={m.value} {...optionProps(m.value)}>
              {m.label}
            </option>
          ))
        : null}
      {!locked && !deskCatalog && others.length > 0 ? (
        <option value={OTHERS_PAYMENT_OPTION} style={toneStyle('')}>
          Others
        </option>
      ) : null}
      {!locked && !deskCatalog && showOthers
        ? others.map((m) => (
            <option key={`other-${m.value}`} value={m.value} {...optionProps(m.value)}>
              {m.label}
            </option>
          ))
        : null}
      {payByLink || normalizedValue === PAY_BY_LINK_METHOD ? (
        <option value={PAY_BY_LINK_METHOD} {...optionProps(PAY_BY_LINK_METHOD)}>
          {PAY_BY_LINK_OPTION.label}
        </option>
      ) : null}
    </select>
  );
}
