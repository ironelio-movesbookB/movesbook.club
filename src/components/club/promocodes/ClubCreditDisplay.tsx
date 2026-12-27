'use client';

import type { ClubCreditPart } from '@/lib/club/promocodes/clubApiFetch';

const GREY = '#9ca3af';
const GREEN = '#16a34a';
const RED = '#dc2626';

type Props = {
  registration: ClubCreditPart;
  membership: ClubCreditPart;
  subscription: ClubCreditPart;
  assignedTotal: number;
  className?: string;
};

function partStyle(
  part: 'registration' | 'membership' | 'subscription',
  entry: ClubCreditPart,
  partialAssign: boolean,
): { color: string } {
  if (entry.assigned && entry.earned > 0) return { color: GREEN };
  if (entry.earned > 0) {
    if (part === 'subscription' && partialAssign) return { color: RED };
    return { color: GREY };
  }
  return { color: GREY };
}

export default function ClubCreditDisplay({
  registration,
  membership,
  subscription,
  assignedTotal,
  className = '',
}: Props) {
  const partialAssign =
    subscription.earned > 0 &&
    !subscription.assigned &&
    (registration.assigned || membership.assigned);

  const totalColor = assignedTotal > 0 ? GREEN : GREY;

  return (
    <span className={`font-mono text-sm whitespace-nowrap ${className}`} title="registration + membership + subscription \ assigned">
      <span style={partStyle('registration', registration, partialAssign)}>{registration.earned}</span>
      <span className="text-gray-500">+</span>
      <span style={partStyle('membership', membership, partialAssign)}>{membership.earned}</span>
      <span className="text-gray-500">+</span>
      <span style={partStyle('subscription', subscription, partialAssign)}>{subscription.earned}</span>
      <span className="text-gray-500">\</span>
      <span style={{ color: totalColor }}>{assignedTotal}</span>
    </span>
  );
}