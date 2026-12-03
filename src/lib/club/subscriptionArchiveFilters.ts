/** Shared filter modes for club + work-group subscription grids (legacy Movesbook layout). */

export type SubscriptionListMode = 'all' | 'expirings' | 'not_renewed';
export type SubscriptionSubMode = 'general' | 'current' | 'last';

export type SubscriptionGridRow = {
  id: string;
  image: string | null;
  name: string;
  typology: string;
  area: string;
  sectionCourse: string;
  startDate: string;
  endDate: string;
  toPay: number;
  paid: number;
  rest: number;
  installment: string;
  contract: string;
  vendor: string;
  status: string;
  memberId: string;
  workGroupId: string | null;
};

function todayIso(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

function addDaysIso(ymd: string, days: number): string {
  const d = new Date(`${ymd}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function daysBetween(a: string, b: string): number {
  const ms = Date.parse(`${b}T00:00:00.000Z`) - Date.parse(`${a}T00:00:00.000Z`);
  return Math.round(ms / 86400000);
}

export function filterSubscriptionRows(
  rows: SubscriptionGridRow[],
  listMode: SubscriptionListMode,
  subMode: SubscriptionSubMode,
): SubscriptionGridRow[] {
  const today = todayIso();
  const in15 = addDaysIso(today, 15);
  const last31 = addDaysIso(today, -31);

  let filtered = [...rows];

  if (listMode === 'expirings') {
    // END DATE is within 15 days from today (today … today+15 inclusive)
    filtered = filtered.filter((r) => r.endDate && r.endDate >= today && r.endDate <= in15);
  } else if (listMode === 'not_renewed') {
    // Last subscription per member (most future end date); expired more than 15 days
    const bestByMember = new Map<string, SubscriptionGridRow>();
    for (const row of filtered) {
      const prev = bestByMember.get(row.memberId);
      if (!prev || (row.endDate && (!prev.endDate || row.endDate > prev.endDate))) {
        bestByMember.set(row.memberId, row);
      }
    }
    filtered = [...bestByMember.values()].filter((r) => {
      if (!r.endDate) return false;
      return daysBetween(r.endDate, today) > 15;
    });
  } else {
    // All the list → General / Current / Last subscriptions
    if (subMode === 'current') {
      filtered = filtered.filter((r) => r.startDate && r.endDate && r.startDate <= today && r.endDate >= today);
    } else if (subMode === 'last') {
      filtered = filtered.filter((r) => r.startDate && r.startDate >= last31 && r.startDate <= today);
    }
    // general: all, sorted below
  }

  filtered.sort((a, b) => String(b.startDate).localeCompare(String(a.startDate)));
  return filtered;
}

export function subscriptionStatusLabel(row: Pick<SubscriptionGridRow, 'startDate' | 'endDate' | 'rest'>): string {
  const today = todayIso();
  if (row.rest <= 0.005 && row.endDate && row.endDate < today) return 'Closed';
  if (row.endDate && row.endDate < today) return 'Expired';
  if (row.startDate && row.startDate <= today && row.endDate && row.endDate >= today) return 'Current';
  if (row.startDate && row.startDate > today) return 'Future';
  return '—';
}
