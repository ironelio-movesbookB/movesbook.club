'use client';

import { useEffect, useState } from 'react';
import { fetchPayModeAlertText } from '@/constants/payModeAlertLongText';
import { clubApiFetch } from '@/lib/club/servicePurchasesClient';
import { stripStoredHtml } from '@/lib/promocodes/suggestMovesbookCopy';

/**
 * Red/blue pay mode legend. Always in the club admin's language (profile), not the top UI language.
 */
export default function PayModeAlert({ className = '' }: { className?: string }) {
  const [text, setText] = useState('');

  useEffect(() => {
    let active = true;
    void (async () => {
      let language = 'en';
      try {
        const data = await clubApiFetch<{ language?: string }>('/api/club/admin-language');
        if (data.language === 'it' || data.language === 'en') language = data.language;
      } catch {
        // Fall back to English when the club language cannot be loaded.
      }
      const value = await fetchPayModeAlertText(language);
      if (active) setText(stripStoredHtml(value));
    })();
    return () => {
      active = false;
    };
  }, []);

  if (!text) return null;
  return (
    <p
      role="note"
      className={`rounded border border-amber-300 bg-amber-50 px-3 py-2 text-xs leading-relaxed text-amber-900 ${className}`}
    >
      {text}
    </p>
  );
}
