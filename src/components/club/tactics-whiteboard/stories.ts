export const WHITEBOARD_PATH = '/club/coaches/tactics-whiteboard';
export const COACHES_PATH = '/club/staff?tab=coaches';

type Position = readonly [x: number, y: number];

export type Frame = {
  title: string;
  positions: readonly Position[];
};

export type Story = {
  id: string;
  title: string;
  type: string;
  date: string;
  coach: string;
  description: string;
  frames: readonly [Frame, ...Frame[]];
};

const setup: Frame = {
  title: 'Starting shape',
  positions: [[11, 50], [28, 34], [28, 66], [47, 23], [47, 50], [47, 77], [69, 14], [73, 32], [79, 50], [73, 68], [69, 86]],
};

const press: Frame = {
  title: 'Press trigger',
  positions: [[14, 50], [35, 38], [35, 65], [56, 23], [55, 47], [55, 72], [78, 12], [81, 28], [88, 44], [77, 64], [74, 82]],
};

const close: Frame = {
  title: 'Close the outlet',
  positions: [[15, 51], [40, 32], [38, 61], [57, 15], [60, 39], [58, 63], [83, 13], [86, 30], [89, 51], [77, 58], [73, 78]],
};

const recover: Frame = {
  title: 'Reset the shape',
  positions: [[9, 50], [24, 37], [24, 63], [40, 29], [40, 50], [40, 71], [59, 19], [62, 35], [64, 50], [62, 65], [59, 81]],
};

export const playerGroups = [
  { name: 'Back', count: 1, color: '#f5c767' },
  { name: 'Defense', count: 2, color: '#91cdfb' },
  { name: 'Center', count: 3, color: '#d7baff' },
  { name: 'Attack', count: 5, color: '#fff' },
] as const;

export const playerColors = playerGroups.flatMap(({ count, color }) => Array<string>(count).fill(color));

export const stories: readonly Story[] = [
  {
    id: 'high-press', title: 'High Press', type: 'Pressing', date: '2026-11-24',
    coach: 'Marco Rossi', description: 'Press the first pass and close the central outlet to force play wide.',
    frames: [setup, press, close],
  },
  {
    id: 'wide-build-up', title: 'Wide Build-up', type: 'Possession', date: '2026-11-21',
    coach: 'Elena Bianchi', description: 'Use the full width to create a clear passing lane through midfield.',
    frames: [{ ...setup, title: 'Spread out' }, { ...recover, title: 'Support the ball' }, { ...press, title: 'Play through' }],
  },
  {
    id: 'counter-attack', title: 'Counter Attack', type: 'Transition', date: '2026-11-18',
    coach: 'Marco Rossi', description: 'Break forward through the middle as soon as possession is won.',
    frames: [{ ...recover, title: 'Win possession' }, { ...setup, title: 'Break forward' }, { ...close, title: 'Attack the box' }],
  },
  {
    id: 'mid-block', title: 'Mid Block', type: 'Defending', date: '2026-11-14',
    coach: 'Sara Conti', description: 'Stay compact between the lines and guide the opposition toward the touchline.',
    frames: [{ ...recover, title: 'Set the block' }, { ...close, title: 'Shift together' }, recover],
  },
];

export const newStory: Story = {
  id: 'new', title: 'Untitled Story', type: 'Draft', date: '',
  coach: '', description: 'Start a draft from the sample football formation.',
  frames: [setup],
};
