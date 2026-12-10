export const tacticalPlayerRoles = ['Back', 'Defense', 'Center', 'Attack'] as const;
export const tacticalTeamSize = 11;
export const tacticalPitchTrackLimit = 36_000;
export const tacticalPlayerPhotoMaxLength = 48_000;

export type TacticalPlayer = {
  number: number;
  role: (typeof tacticalPlayerRoles)[number];
  color?: string;
  photo?: string;
};

export type TacticalPitchSettings = {
  teamCount: 1 | 2;
  fieldColor: 'green' | 'blue' | 'red';
  leftTeamColor: string;
  rightTeamColor: string;
  players?: TacticalPlayer[];
};

export type TacticalActionFields = {
  coachId: string;
  name: string;
  title: string;
  subtitle: string;
  description: string;
};

export type TacticalActionSummary = Omit<TacticalActionFields, 'description'> & {
  id: string;
  workspaceId: string;
  workspaceKind: string;
  coachName: string;
  createdAt: string;
};

export type TacticalPitchMoment = {
  timestampMs: number;
  positions: [number, number][];
};

export type TacticalFramePoint = 'freeze' | 'capture';

export type TacticalActionDetail = TacticalActionSummary & {
  description: string;
  revision: string;
  pitchSettings?: TacticalPitchSettings;
  pitchTrack?: TacticalPitchMoment[];
  documentHtml?: string | null;
  assignedCoach?: boolean;
  coachImage?: string | null;
  videoUrl: string;
  frames: {
    timestampMs: number;
    point?: TacticalFramePoint;
    comment: string;
    imageUrl: string;
    attachment?:
      | { kind: 'link'; url: string }
      | { kind: 'image'; url: string; name: string }
      | { kind: 'images'; images: { url: string; name: string }[]; linkUrl?: string };
  }[];
};
