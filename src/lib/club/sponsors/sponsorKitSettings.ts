import type { CSSProperties } from 'react';

/** Sponsor kit / report header and report cadence settings (client-safe). */

export type SponsorContractOfferTerms = {
  html: string;
  durationDays: number;
  maxDeadlines: number;
  everyDays: number;
  totalCost: number;
};

export type SponsorKitSettings = {
  /** Use the club / team banner behind the header of the kit and the report. */
  useBanner: boolean;
  gradientFrom: string;
  gradientTo: string;
  /** Days after the last submission before a new report is sent; 0 = never automatically. */
  reportIntervalDays: number;
  /** User Homepage: how many sponsors visible at once. */
  userHomepageSlots: 1 | 2;
  /** MY CLUB right sidebar: SPONSORED block position. */
  membersAppPosition: 'top' | 'bottom';
  /** HTML contract option 1 shown in the public purchase wizard. */
  contractHtml1: string;
  /** HTML contract option 2 shown in the public purchase wizard. */
  contractHtml2: string;
  /** Per-contract commercial terms (duration, deadlines, spacing, cost). */
  contract1DurationDays: number;
  contract1MaxDeadlines: number;
  contract1EveryDays: number;
  contract1TotalCost: number;
  contract2DurationDays: number;
  contract2MaxDeadlines: number;
  contract2EveryDays: number;
  contract2TotalCost: number;
  /** @deprecated shared fallbacks — kept for older rows / callers */
  contractDurationDays: number;
  contractMaxDeadlines: number;
  contractEveryDays: number;
  contractTotalCost: number;
};

export const DEFAULT_GRADIENT_FROM = '#0f172a';
export const DEFAULT_GRADIENT_TO = '#1e40af';
export const SPONSOR_REPORT_MAX_INTERVAL_DAYS = 365;

export const DEFAULT_SPONSOR_KIT_SETTINGS: SponsorKitSettings = {
  useBanner: true,
  gradientFrom: DEFAULT_GRADIENT_FROM,
  gradientTo: DEFAULT_GRADIENT_TO,
  reportIntervalDays: 0,
  userHomepageSlots: 1,
  membersAppPosition: 'bottom',
  contractHtml1: '',
  contractHtml2: '',
  contract1DurationDays: 365,
  contract1MaxDeadlines: 4,
  contract1EveryDays: 90,
  contract1TotalCost: 0,
  contract2DurationDays: 365,
  contract2MaxDeadlines: 4,
  contract2EveryDays: 90,
  contract2TotalCost: 0,
  contractDurationDays: 365,
  contractMaxDeadlines: 4,
  contractEveryDays: 90,
  contractTotalCost: 0,
};

export function contractTermsOf(
  settings: SponsorKitSettings,
  which: 1 | 2,
): SponsorContractOfferTerms {
  if (which === 2) {
    return {
      html: settings.contractHtml2,
      durationDays: settings.contract2DurationDays || settings.contractDurationDays || 365,
      maxDeadlines: settings.contract2MaxDeadlines || settings.contractMaxDeadlines || 4,
      everyDays: settings.contract2EveryDays || settings.contractEveryDays || 90,
      totalCost: settings.contract2TotalCost || settings.contractTotalCost || 0,
    };
  }
  return {
    html: settings.contractHtml1,
    durationDays: settings.contract1DurationDays || settings.contractDurationDays || 365,
    maxDeadlines: settings.contract1MaxDeadlines || settings.contractMaxDeadlines || 4,
    everyDays: settings.contract1EveryDays || settings.contractEveryDays || 90,
    totalCost: settings.contract1TotalCost || settings.contractTotalCost || 0,
  };
}

/** The part of the settings the public pages need to draw their header. */
export type SponsorHeaderStyle = Pick<SponsorKitSettings, 'useBanner' | 'gradientFrom' | 'gradientTo'>;

const HEX_COLOR = /^#[0-9a-f]{6}$/i;

export function cleanHexColor(value: unknown, fallback: string): string {
  const v = typeof value === 'string' ? value.trim() : '';
  return HEX_COLOR.test(v) ? v.toLowerCase() : fallback;
}

/** Inline style of a kit / report header: club banner when enabled and available, else the gradient. */
export function sponsorHeaderBackground(
  header: SponsorHeaderStyle | undefined,
  bannerUrl: string | null,
  overlay = 'linear-gradient(rgba(15,23,42,.82), rgba(30,58,138,.85))',
): CSSProperties {
  const from = header?.gradientFrom || DEFAULT_GRADIENT_FROM;
  const to = header?.gradientTo || DEFAULT_GRADIENT_TO;
  if ((header?.useBanner ?? true) && bannerUrl) {
    return {
      backgroundImage: `${overlay}, url(${bannerUrl})`,
      backgroundSize: 'cover',
      backgroundPosition: 'center',
    };
  }
  return { backgroundImage: `linear-gradient(135deg, ${from}, ${to})` };
}
