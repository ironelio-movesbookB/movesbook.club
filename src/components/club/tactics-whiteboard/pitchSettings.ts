import { tacticalTeamSize, type TacticalPitchSettings, type TacticalPlayer } from '@/lib/club/tacticalActionTypes';

export const defaultPitchSettings: TacticalPitchSettings = {
  teamCount: 1,
  fieldColor: 'green',
  leftTeamColor: '#d7baff',
  rightTeamColor: '#f5c767',
};

export const pitchColors = {
  green: ['#236348', '#286b4d'],
  blue: ['#224c75', '#285781'],
  red: ['#782f39', '#873743'],
} as const;

export const roleColors: Record<TacticalPlayer['role'], string> = {
  Back: '#f5c767',
  Defense: '#91cdfb',
  Center: '#d7baff',
  Attack: '#ef4444',
};

const startingRoles: TacticalPlayer['role'][] = [
  'Back', 'Defense', 'Defense', 'Center', 'Center', 'Center', 'Attack', 'Attack', 'Attack', 'Attack', 'Attack',
];

export function createDefaultPlayers(): TacticalPlayer[] {
  return [...startingRoles, ...startingRoles].map((role, index) => ({ role, number: index % tacticalTeamSize + 1 }));
}

export type PitchPalette = {
  stripes: readonly [string, string];
  left: string;
  right: string;
  players: TacticalPlayer[];
};

export function getPitchPlayer(palette: PitchPalette, index: number) {
  const player = palette.players[index];
  const isRightTeam = index >= tacticalTeamSize;
  const teamColor = isRightTeam ? palette.right : palette.left;
  const color = player.color ?? teamColor;
  const rgb = Number.parseInt(color.slice(1), 16);
  const brightness = ((rgb >> 16) * 299 + ((rgb >> 8) & 255) * 587 + (rgb & 255) * 114) / 1000;

  return {
    team: isRightTeam ? 'Right' : 'Left',
    ...player,
    defaultNumber: index % tacticalTeamSize + 1,
    teamColor,
    borderColor: roleColors[player.role],
    color,
    textColor: brightness >= 140 ? '#172436' : '#ffffff',
  };
}
