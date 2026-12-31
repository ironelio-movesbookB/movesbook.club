/** Entity whose external events are shown under MY CLUB / MY TEAM / MY GROUPS TRAINED (client + server safe). */
export const EVENT_ORG_KINDS = ['club', 'team', 'coach', 'coaching-group'] as const;
export type EventOrgKind = (typeof EVENT_ORG_KINDS)[number];

export type EventOrgRef = { kind: EventOrgKind; id: string };

export type EventOrgCard = { name: string; logoUrl: string | null };

export const EVENT_ORG_LABEL: Record<EventOrgKind, string> = {
  club: 'Club',
  team: 'Team',
  coach: 'Coach',
  'coaching-group': 'Coach',
};

export function isEventOrgKind(value: unknown): value is EventOrgKind {
  return (EVENT_ORG_KINDS as readonly unknown[]).includes(value);
}
