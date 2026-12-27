import { getSubscriptionRowsByUserType } from '@/lib/admin/subscriptionSettingsMock';
import { getManagementSettingsData } from '@/lib/admin/managementFunctionSettingsMock';
import {
  getClubAccountPackDisplayRows,
  type ClubAccountPackDisplayRow,
} from '@/lib/admin/clubAccountPackPricing';
import {
  getClubIdentificationDeviceSectionsDisplay,
  getClubThirdPartyPricelistDisplay,
} from '@/lib/admin/clubIdentificationCardPricing';
import {
  CLUB_IDENTIFICATION_DEVICE_TAB_LABELS,
  CLUB_IDENTIFICATION_STYLE_TAB_LABELS,
} from '@/lib/admin/clubIdentificationCardsMock';
import type { ClubIdentificationDeviceSectionConfig } from '@/types/clubIdentificationCards';

export type ClubVersionSubscriptionRow = {
  id: number;
  code: string;
  name: string;
  price: number;
};

export type ClubOptionalModuleRow = {
  id: number;
  name: string;
  priceNoLimit: number;
  priceOneYear: number;
};

export type ClubAccountPackRow = ClubAccountPackDisplayRow;

export function getClubAccountPackRows(): ClubAccountPackRow[] {
  return getClubAccountPackDisplayRows();
}

/** @deprecated Use getClubAccountPackRows() — reads live super-admin list prices. */
export const CLUB_ACCOUNT_PACK_ROWS: ClubAccountPackRow[] = getClubAccountPackDisplayRows();

export type ClubDevicePriceGrid = {
  quantities: number[];
  unitPrices: number[];
  totalPrices: (number | string)[];
};

export type ClubIdentificationDeviceSection = ClubIdentificationDeviceSectionConfig & {
  grids: Record<string, ClubDevicePriceGrid>;
};

export const CLUB_IDENTIFICATION_DEVICE_TABS = CLUB_IDENTIFICATION_DEVICE_TAB_LABELS;

export const CLUB_IDENTIFICATION_STYLE_TABS = [...CLUB_IDENTIFICATION_STYLE_TAB_LABELS];

export function getClubIdentificationSections(): ClubIdentificationDeviceSection[] {
  return getClubIdentificationDeviceSectionsDisplay() as ClubIdentificationDeviceSection[];
}

/** @deprecated Use getClubIdentificationSections() — reads live super-admin settings. */
export const CLUB_IDENTIFICATION_SECTIONS: ClubIdentificationDeviceSection[] =
  getClubIdentificationSections();

export function getClubThirdPartyPricelist(deviceLabel?: string) {
  const label = deviceLabel ?? CLUB_IDENTIFICATION_DEVICE_TABS[0];
  return getClubThirdPartyPricelistDisplay(label);
}

/** @deprecated Use getClubThirdPartyPricelist() — reads live super-admin settings. */
export const CLUB_THIRD_PARTY_PRICELIST = getClubThirdPartyPricelist();

export type ClubOthersVersionData = {
  key: 'base' | 'premium' | 'pro';
  label: string;
  exceededDevice: number | string;
  exceededPrice: number | string;
  daysDuration: number;
};

export function getClubVersionSubscriptionRows(): ClubVersionSubscriptionRow[] {
  return getSubscriptionRowsByUserType('club')
    .filter((row) => row.name && !row.isTemplate)
    .map((row) => ({
      id: row.id,
      code: row.code,
      name: row.name,
      price: row.price1,
    }));
}

export type ClubOptionalModuleRowWithInclusion = ClubOptionalModuleRow & {
  /** Included free in the selected club version (basic / premium / pro). */
  includedInVersion: boolean;
};

export function getClubOptionalModuleRows(lang: string): ClubOptionalModuleRow[] {
  const optional = getManagementSettingsData(lang).features.filter((f) => f.optionalEnabled);
  if (optional.length > 0) {
    return optional.map((f) => ({
      id: f.id,
      name: f.name,
      priceNoLimit: f.priceNoLimit,
      priceOneYear: f.priceOneYear,
    }));
  }
  return [{ id: 1, name: 'Test', priceNoLimit: 10, priceOneYear: 250 }];
}

/** Optional modules for a club version: disabled hidden; included → FREE; else purchasable. */
export function getClubOptionalModuleRowsForVersion(
  lang: string,
  versionKey: 'basic' | 'premium' | 'pro' | null,
): ClubOptionalModuleRowWithInclusion[] {
  const optional = getManagementSettingsData(lang).features.filter((f) => f.optionalEnabled);
  return optional.map((f) => {
    const includedInVersion =
      versionKey === 'basic'
        ? Boolean(f.basic)
        : versionKey === 'premium'
          ? Boolean(f.premium)
          : versionKey === 'pro'
            ? Boolean(f.pro)
            : false;
    return {
      id: f.id,
      name: f.name,
      priceNoLimit: f.priceNoLimit,
      priceOneYear: f.priceOneYear,
      includedInVersion,
    };
  });
}

export const CLUB_OTHERS_VERSIONS: ClubOthersVersionData[] = [
  {
    key: 'base',
    label: 'Version Base',
    exceededDevice: 2,
    exceededPrice: 15,
    daysDuration: 90,
  },
  {
    key: 'premium',
    label: 'Version Premium',
    exceededDevice: '',
    exceededPrice: '',
    daysDuration: 123,
  },
  {
    key: 'pro',
    label: 'Version Professional',
    exceededDevice: '',
    exceededPrice: '',
    daysDuration: 300,
  },
];
