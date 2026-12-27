'use client';

import { Share2 } from 'lucide-react';
import type {
  SubscriptionEditSettings,
  SubscriptionTier,
  SubscriptionUserType,
} from '@/types/adminSubscriptionSettings';
import {
  getAthleteTierLimits,
  getMembershipSectionLabel,
  SUBSCRIPTION_TIERS as TIERS,
  usesCoachTeamClubSharingLayout,
} from '@/lib/admin/subscriptionEditSettingsLayout';
import { getRegistrationUiLabels } from '@/lib/registration/registrationUiLabels';

/** Days value shown in availability / sharing panels (renewal duration, else first). */
export function getSubscriptionSharingDaysValue(days1: number, days2: number): number {
  return days2 || days1;
}

export type SubscriptionSharingDisplayMode = 'registration' | 'admin-preview';

type SubscriptionMembershipSharingDisplayProps = {
  settings: SubscriptionEditSettings;
  /** Subscription user type (athlete, coach, team, group, club). */
  userType: SubscriptionUserType;
  daysValue: number;
  mode?: SubscriptionSharingDisplayMode;
  /** Hide the days-duration tier row (coach / team / club admin preview). */
  hideDaysDuration?: boolean;
  lang?: string;
};

function roleLabel(userType: SubscriptionUserType): string {
  if (userType === 'athlete') return 'Athlete';
  if (userType === 'coach') return 'Coach';
  if (userType === 'team') return 'Team';
  if (userType === 'group') return 'Group';
  return 'Club';
}

function showsAthletesRelation(userType: SubscriptionUserType): boolean {
  // Coach: no Free athlete accounts block (Team / Club keep it).
  return userType === 'team' || userType === 'club';
}

export default function SubscriptionMembershipSharingDisplay({
  settings,
  userType,
  daysValue,
  mode = 'registration',
  hideDaysDuration = false,
  lang = 'en',
}: SubscriptionMembershipSharingDisplayProps) {
  const labels = getRegistrationUiLabels(lang);
  const role = roleLabel(userType);
  const coachTeamClubLayout = usesCoachTeamClubSharingLayout(userType);
  // Athlete: Duration removed — show 1 Coach instead. Coach/team/club already hide duration.
  const showDaysDuration = false;
  void daysValue;
  void hideDaysDuration;
  const athletesRelation = showsAthletesRelation(userType);
  const showOneCoach = userType === 'athlete';
  const athleteTierLimits = getAthleteTierLimits(settings);
  const tierValue = (tier: SubscriptionTier): string => {
    const value = athleteTierLimits[tier];
    return value === -1 ? '∞' : String(value);
  };
  const coachSharing = settings.coachSharing ?? { limit: 1, sharingEnabled: true };
  const oneCoachValue = settings.coachesLimit || 1;

  const membershipRows = [
    ...(coachTeamClubLayout
      ? [
          {
            label: labels.coaches,
            setting: coachSharing,
            shareLabel: labels.sharingWith(labels.coaches.toLowerCase()),
          },
        ]
      : []),
    {
      label: labels.teams,
      setting: settings.teams,
      shareLabel: labels.sharingWith(labels.teams.toLowerCase()),
    },
    {
      label: labels.clubs,
      setting: settings.clubs,
      shareLabel: labels.sharingWith(labels.clubs.toLowerCase()),
    },
    {
      label: labels.groups,
      setting: settings.groups,
      shareLabel: labels.sharingWith(labels.groups.toLowerCase()),
    },
  ];

  const wrapperClass =
    mode === 'admin-preview'
      ? 'rounded border border-gray-300 bg-[#fafafa] p-3 space-y-4'
      : 'space-y-6';

  return (
    <div className={wrapperClass}>
      {mode === 'admin-preview' ? (
        <p className="text-xs text-gray-600">
          Preview of sharing options shown during registration (Package → Availability shares tab)
        </p>
      ) : null}

      {showDaysDuration ? null : null}

      {showOneCoach ? (
        <div>
          <div className="mb-2 text-sm font-medium text-gray-800">{labels.oneCoach}</div>
          <div className="flex flex-wrap items-end gap-2">
            <span className="inline-flex h-10 w-14 items-center justify-center border border-gray-300 bg-[#e8e8e8] text-sm">
              {oneCoachValue === -1 ? '∞' : oneCoachValue}
            </span>
            <span className="ml-auto border border-gray-300 px-2 py-1 text-xs text-gray-600">
              -1=Unlimited
            </span>
          </div>
        </div>
      ) : null}

      {athletesRelation ? (
        <div>
          <div className="mb-2 text-sm font-medium text-gray-800">{labels.freeAthleteAccounts}</div>
          <p className="mb-2 max-w-3xl text-xs leading-5 text-gray-600">
            {labels.freeAthleteAccountsBlurb}
          </p>
          <div className="flex flex-wrap items-end gap-2">
            {TIERS.map((tier) => (
              <div key={tier.key} className="flex flex-col items-center gap-1">
                {coachTeamClubLayout ? (
                  <span className="text-[10px] font-semibold uppercase tracking-wide text-gray-500">
                    {tier.label === 'Pro' ? 'Professional' : tier.label}
                  </span>
                ) : null}
                <span
                  className="inline-flex h-10 w-14 items-center justify-center border border-gray-300 bg-[#e8e8e8] text-sm"
                  title={tier.label}
                >
                  {tierValue(tier.key)}
                </span>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      <div className="border border-gray-300 p-4">
        <p className="mb-1 text-sm text-gray-700">{getMembershipSectionLabel(userType, role)}</p>
        {coachTeamClubLayout ? (
          <p className="mb-3 text-xs text-gray-600">{labels.shareAreas}</p>
        ) : null}
        {membershipRows.map(({ label, setting, shareLabel }) => (
          <div
            key={label}
            className="grid grid-cols-[80px_60px_32px_32px_1fr] items-center gap-2 py-1"
          >
            <span className="text-sm font-medium text-gray-700">{label}</span>
            <span className="border border-gray-300 bg-[#fffacd] px-2 py-1 text-sm text-center">
              {setting.limit}
            </span>
            <div className="flex justify-center">
              <Share2 className="h-5 w-5 text-[#5cb85c]" aria-hidden />
            </div>
            <input
              type="checkbox"
              readOnly
              checked={setting.sharingEnabled}
              className="pointer-events-none justify-self-center"
              aria-label={shareLabel}
            />
            <span className="text-sm text-gray-600">{shareLabel}</span>
          </div>
        ))}
        <p className="mt-2 text-xs text-gray-500">-1=Unlimited</p>
      </div>

      {coachTeamClubLayout && settings.creatableCompanies != null ? (
        <div className="border border-gray-300 bg-[#f7f7f7] p-4">
          <div className="text-sm font-bold text-[#7a1f2e]">{labels.creatableCompaniesTitle}</div>
          <p className="mt-1 text-xs text-gray-600">{labels.creatableCompaniesHint}</p>
          <div className="mt-3 flex items-center gap-4">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/images/crane-structure.png"
              alt=""
              className="h-16 w-16 object-contain"
            />
            <span className="inline-flex min-h-14 min-w-14 items-center justify-center border-2 border-gray-400 bg-white px-4 text-3xl font-bold text-[#c0392b]">
              {settings.creatableCompanies}
            </span>
          </div>
        </div>
      ) : null}
    </div>
  );
}

/** Compact summary for inline registration (version selection). */
export function SubscriptionSharingSummary({
  settings,
  userType,
  lang = 'en',
}: {
  settings: SubscriptionEditSettings;
  userType: SubscriptionUserType;
  lang?: string;
}) {
  const labels = getRegistrationUiLabels(lang);
  const role = roleLabel(userType);
  const coachTeamClubLayout = usesCoachTeamClubSharingLayout(userType);
  const coachSharing = settings.coachSharing ?? { limit: 1, sharingEnabled: true };

  const rows: { label: string; limit: number; sharingEnabled: boolean }[] = [];
  const athleteTierLimits = getAthleteTierLimits(settings);
  const athleteTiersShown = TIERS.filter((tier) => athleteTierLimits[tier.key] !== 0);

  if (coachTeamClubLayout) {
    rows.push({
      label: labels.coaches,
      limit: coachSharing.limit,
      sharingEnabled: coachSharing.sharingEnabled,
    });
  }

  rows.push(
    {
      label: labels.teams,
      limit: settings.teams.limit,
      sharingEnabled: settings.teams.sharingEnabled,
    },
    {
      label: labels.clubs,
      limit: settings.clubs.limit,
      sharingEnabled: settings.clubs.sharingEnabled,
    },
    {
      label: labels.groups,
      limit: settings.groups.limit,
      sharingEnabled: settings.groups.sharingEnabled,
    },
  );

  const enabled = rows.filter((row) => row.sharingEnabled);
  const showAthletes = showsAthletesRelation(userType) && athleteTiersShown.length > 0;
  if (enabled.length === 0 && !showAthletes) return null;

  return (
    <div className="rounded-md border border-[#7a1f2e]/20 bg-white/90 px-3 py-2.5">
      <div className="text-[10px] font-bold uppercase tracking-wide text-[#7a1f2e]">
        Sharing options — {role}
      </div>
      <ul className="mt-1.5 space-y-1 text-sm text-gray-800">
        {showAthletes ? (
          <li className="flex items-start gap-2">
            <Share2 className="mt-0.5 h-4 w-4 shrink-0 text-[#5cb85c]" aria-hidden />
            <span>
              {labels.freeAthleteAccounts}:{' '}
              {athleteTiersShown.map((tier, i) => {
                const value = athleteTierLimits[tier.key];
                return (
                  <span key={tier.key}>
                    {i > 0 ? ' · ' : ''}
                    {tier.label}{' '}
                    <span className="font-semibold">{value === -1 ? 'Unlimited' : value}</span>
                  </span>
                );
              })}
            </span>
          </li>
        ) : null}
        {enabled.map(({ label, limit }) => (
          <li key={label} className="flex items-center gap-2">
            <Share2 className="h-4 w-4 shrink-0 text-[#5cb85c]" aria-hidden />
            <span>
              {label}:{' '}
              <span className="font-semibold">{limit === -1 ? 'Unlimited' : limit}</span>
            </span>
          </li>
        ))}
      </ul>
      <p className="mt-1 text-[10px] text-gray-500">
        Full details in Package → {labels.availabilityShares}
      </p>
    </div>
  );
}
