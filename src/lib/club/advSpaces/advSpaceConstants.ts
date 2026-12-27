/** Club ADV space packages sold by Movesbook (separate from org_sponsors CRM). */

export const ADV_SPACE_PACKAGE_SIZES = [2, 5, 10, 20, 30] as const;
export type AdvSpacePackageSize = (typeof ADV_SPACE_PACKAGE_SIZES)[number];

export type AdvSpacePackageSetting = {
  spaces: AdvSpacePackageSize;
  enabled: boolean;
  /** Duration of the advertising capacity in days. */
  days: number;
  /** Package price in EUR. */
  cost: number;
  /** Max installment deadlines Club may choose (1–9). Club can pick this or lower. */
  maxDeadlines: number;
};

export type AdvSpaceSettings = {
  packages: AdvSpacePackageSetting[];
  /** HTML shown to Club Admins on the purchase page. */
  purchaseHtml: string;
};

export const ADV_SPACE_MAX_DEADLINES_CAP = 9;

export const DEFAULT_ADV_SPACE_PACKAGES: AdvSpacePackageSetting[] = ADV_SPACE_PACKAGE_SIZES.map(
  (spaces) => ({
    spaces,
    enabled: true,
    days: 365,
    cost: 0,
    maxDeadlines: 3,
  }),
);

export const DEFAULT_ADV_SPACE_SETTINGS: AdvSpaceSettings = {
  packages: DEFAULT_ADV_SPACE_PACKAGES,
  purchaseHtml: '',
};

export function packageLabel(spaces: number): string {
  return spaces === 1 ? '1 sponsor' : `${spaces} sponsors`;
}

export type AdvSpacePurchaseStatus = 'active' | 'expired' | 'pending' | 'disabled';

export type AdvSpacePurchase = {
  id: string;
  workspaceKind: 'club' | 'team';
  workspaceId: string;
  spaces: number;
  days: number;
  cost: number;
  dateStart: string;
  dateEnd: string;
  /** When false, purchased ADV slots do not show sponsors. */
  active: boolean;
  /** How many installment deadlines were planned. */
  deadlinesCount: number;
  amountPaid: number;
  rest: number;
  status: AdvSpacePurchaseStatus;
  createdAt: string;
};
