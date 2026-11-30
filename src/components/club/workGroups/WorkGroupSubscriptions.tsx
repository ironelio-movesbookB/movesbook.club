'use client';

import ClubSubscriptionsManageGrid from '@/components/club/subscriptions/ClubSubscriptionsManageGrid';

/** Manage-subscriptions tab for a work group — same grid as Archive of Subscriptions. */
export default function WorkGroupSubscriptions({ groupId }: { groupId: string }) {
  return (
    <ClubSubscriptionsManageGrid
      title="Manage subscriptions"
      workGroupId={groupId}
      footerHint="Same grid as Archive of Subscriptions, filtered to this group. Paying a deadline updates Deadlines, Payments, Cash movements, and Receipts when generated."
    />
  );
}
