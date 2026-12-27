'use client';

import { clubApiFetch } from '@/lib/club/servicePurchasesClient';

export type OtherPaymentSettings = {
  formPayDeadlineStatus: string;
  operatorPassStatus: string;
  calTaxStatus: boolean;
  notEnterCustData: boolean;
  primaryHeading?: string;
  primaryAddress?: string;
  primaryCity?: string;
  primaryVat?: string;
};

export async function fetchOtherSettings(): Promise<OtherPaymentSettings> {
  const res = await clubApiFetch<{ settings: OtherPaymentSettings }>(
    '/api/club/settings/other-settings'
  );
  return res.settings;
}
