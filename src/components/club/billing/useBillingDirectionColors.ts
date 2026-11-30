'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BILLING_DIRECTION_COLOR_DEFAULT,
  BILLING_INVOICE_COLORS_SWAPPED_KEY,
} from '@/lib/club/clubBilling.constants';

const BILLING_COLORS_CHANGED_EVENT = 'billing-invoice-direction-colors-changed';

function readColorsSwapped(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(BILLING_INVOICE_COLORS_SWAPPED_KEY) === '1';
  } catch {
    return false;
  }
}

function writeColorsSwapped(next: boolean) {
  try {
    window.localStorage.setItem(BILLING_INVOICE_COLORS_SWAPPED_KEY, next ? '1' : '0');
  } catch {
    /* ignore */
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(BILLING_COLORS_CHANGED_EVENT, { detail: next }));
  }
}

/** Shared Issued/Received colors (same preference for invoices + credit notes). */
export function useBillingDirectionColors() {
  const [colorsSwapped, setColorsSwapped] = useState(false);

  useEffect(() => {
    setColorsSwapped(readColorsSwapped());
    const sync = () => setColorsSwapped(readColorsSwapped());
    const onCustom = (e: Event) => {
      const detail = (e as CustomEvent<boolean>).detail;
      setColorsSwapped(typeof detail === 'boolean' ? detail : readColorsSwapped());
    };
    window.addEventListener(BILLING_COLORS_CHANGED_EVENT, onCustom);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(BILLING_COLORS_CHANGED_EVENT, onCustom);
      window.removeEventListener('storage', sync);
    };
  }, []);

  const directionColors = useMemo(() => {
    if (colorsSwapped) {
      return {
        outgoing: BILLING_DIRECTION_COLOR_DEFAULT.incoming,
        incoming: BILLING_DIRECTION_COLOR_DEFAULT.outgoing,
      };
    }
    return { ...BILLING_DIRECTION_COLOR_DEFAULT };
  }, [colorsSwapped]);

  const toggleDirectionColors = useCallback(() => {
    const next = !readColorsSwapped();
    writeColorsSwapped(next);
    setColorsSwapped(next);
  }, []);

  return { directionColors, colorsSwapped, toggleDirectionColors };
}
