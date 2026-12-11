'use client';

import GlobalEventsBrowser from '@/components/events/GlobalEventsBrowser';

/**
 * Super admin "Events → Global Events": events and event groups shared from the
 * Events Archive with "Share in Global Events" (same logic as News → Global News).
 */
export default function AdminGlobalEventsContent({ closeHref = '/admin/dashboard' }: { closeHref?: string }) {
  return <GlobalEventsBrowser mode="admin" closeHref={closeHref} />;
}
