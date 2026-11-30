/** Sidebar "My administrative data": what a member sees of his own data in the selected club. */
export const MEMBER_ADMIN_MENU = [
  { section: 'profile', label: 'My profile' },
  { section: 'memberships', label: 'My memberships' },
  { section: 'subscriptions', label: 'My subscriptions' },
  { section: 'bookings', label: 'My bookings' },
  { section: 'services', label: 'My purchases of services' },
  { section: 'products', label: 'My purchases of products' },
  { section: 'deadlines', label: 'Deadlines' },
  { section: 'payments', label: 'Payments' },
  { section: 'receipts', label: 'Receipts' },
  { section: 'events', label: 'My events' },
] as const;

export function memberAdminPath(section: string, clubId: string): string {
  return `/clubs/my_admin/${section}?clubId=${encodeURIComponent(clubId)}`;
}
