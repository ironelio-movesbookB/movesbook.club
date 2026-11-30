'use client';

import ClubSubscriptionsManageGrid from '@/components/club/subscriptions/ClubSubscriptionsManageGrid';

export default function SubscriptionArchivePage() {
  return (
    <div className="p-4">
      <ClubSubscriptionsManageGrid
        title="Archive — Subscriptions to the club"
        footerHint="Course and work-group subscriptions. Paying a deadline updates Archive of Deadlines, Payments, Cash movements, and Receipts when generated."
      />
    </div>
  );
}
