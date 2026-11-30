import type { LudoColor } from '@chaos/shared';

export interface GridCoord {
  row: number;
  col: number;
}

export const START_OFFSET: Record<LudoColor, number> = {
  red: 0,
  green: 13,
  yellow: 26,
  blue: 39,
};

export const SAFE_TRACK_INDICES = new Set([0, 8, 13, 21, 26, 34, 39, 47]);
export const STAR_TRACK_INDICES = new Set([8, 21, 34, 47]);

export const COLOR_THEME: Record<
  LudoColor,
  {
    name: string;
    fill: string;
    light: string;
    border: string;
    ring: string;
    text: string;
  }
> = {
  red: {
    name: 'Red',
    fill: '#EF4444',
    light: '#FEE2E2',
    border: '#B91C1C',
    ring: 'ring-red-400',
    text: 'text-red-400',
  },
  green: {
    name: 'Green',
    fill: '#22C55E',
    light: '#DCFCE7',
    border: '#15803D',
    ring: 'ring-green-400',
    text: 'text-green-400',
  },
  yellow: {
    name: 'Yellow',
    fill: '#EAB308',
    light: '#FEF9C3',
    border: '#A16207',
    ring: 'ring-yellow-400',
    text: 'text-yellow-400',
  },
  blue: {
    name: 'Blue',
    fill: '#3B82F6',
    light: '#DBEAFE',
    border: '#1D4ED8',
    ring: 'ring-blue-400',
    text: 'text-blue-400',
  },
};

/** 52-square clockwise outer track (row 0..14, col 0..14) */
export const MAIN_TRACK_COORDS: GridCoord[] = [
  // 0..4: Red arm rightwards
  { row: 6, col: 1 },
  { row: 6, col: 2 },
  { row: 6, col: 3 },
  { row: 6, col: 4 },
  { row: 6, col: 5 },
  // 5..10: Top arm upwards
  { row: 5, col: 6 },
  { row: 4, col: 6 },
  { row: 3, col: 6 },
  { row: 2, col: 6 },
  { row: 1, col: 6 },
  { row: 0, col: 6 },
  // 11..12: Top edge
  { row: 0, col: 7 },
  { row: 0, col: 8 },
  // 13..17: Top arm downwards (13 = Green start)
  { row: 1, col: 8 },
  { row: 2, col: 8 },
  { row: 3, col: 8 },
  { row: 4, col: 8 },
  { row: 5, col: 8 },
  // 18..23: Right arm rightwards
  { row: 6, col: 9 },
  { row: 6, col: 10 },
  { row: 6, col: 11 },
  { row: 6, col: 12 },
  { row: 6, col: 13 },
  { row: 6, col: 14 },
  // 24..25: Right edge
  { row: 7, col: 14 },
  { row: 8, col: 14 },
  // 26..30: Right arm leftwards (26 = Yellow start)
  { row: 8, col: 13 },
  { row: 8, col: 12 },
  { row: 8, col: 11 },
  { row: 8, col: 10 },
  { row: 8, col: 9 },
  // 31..36: Bottom arm downwards
  { row: 9, col: 8 },
  { row: 10, col: 8 },
  { row: 11, col: 8 },
  { row: 12, col: 8 },
  { row: 13, col: 8 },
  { row: 14, col: 8 },
  // 37..38: Bottom edge
  { row: 14, col: 7 },
  { row: 14, col: 6 },
  // 39..43: Bottom arm upwards (39 = Blue start)
  { row: 13, col: 6 },
  { row: 12, col: 6 },
  { row: 11, col: 6 },
  { row: 10, col: 6 },
  { row: 9, col: 6 },
  // 44..49: Left arm leftwards
  { row: 8, col: 5 },
  { row: 8, col: 4 },
  { row: 8, col: 3 },
  { row: 8, col: 2 },
  { row: 8, col: 1 },
  { row: 8, col: 0 },
  // 50..51: Left edge
  { row: 7, col: 0 },
  { row: 6, col: 0 },
];

export const HOME_STRETCH_COORDS: Record<LudoColor, GridCoord[]> = {
  red: [
    { row: 7, col: 1 },
    { row: 7, col: 2 },
    { row: 7, col: 3 },
    { row: 7, col: 4 },
    { row: 7, col: 5 },
  ],
  green: [
    { row: 1, col: 7 },
    { row: 2, col: 7 },
    { row: 3, col: 7 },
    { row: 4, col: 7 },
    { row: 5, col: 7 },
  ],
  yellow: [
    { row: 7, col: 13 },
    { row: 7, col: 12 },
    { row: 7, col: 11 },
    { row: 7, col: 10 },
    { row: 7, col: 9 },
  ],
  blue: [
    { row: 13, col: 7 },
    { row: 12, col: 7 },
    { row: 11, col: 7 },
    { row: 10, col: 7 },
    { row: 9, col: 7 },
  ],
};

export const YARD_TOKEN_SLOTS: Record<LudoColor, GridCoord[]> = {
  red: [
    { row: 2.65, col: 1.8 },
    { row: 2.65, col: 4.2 },
    { row: 4.45, col: 1.8 },
    { row: 4.45, col: 4.2 },
  ],
  green: [
    { row: 2.65, col: 10.8 },
    { row: 2.65, col: 13.2 },
    { row: 4.45, col: 10.8 },
    { row: 4.45, col: 13.2 },
  ],
  yellow: [
    { row: 11.65, col: 10.8 },
    { row: 11.65, col: 13.2 },
    { row: 13.45, col: 10.8 },
    { row: 13.45, col: 13.2 },
  ],
  blue: [
    { row: 11.65, col: 1.8 },
    { row: 11.65, col: 4.2 },
    { row: 13.45, col: 1.8 },
    { row: 13.45, col: 4.2 },
  ],
};

export const HOME_FINISH_COORDS: Record<LudoColor, GridCoord> = {
  red: { row: 7, col: 6.25 },
  green: { row: 6.25, col: 7 },
  yellow: { row: 7, col: 7.75 },
  blue: { row: 7.75, col: 7 },
};

export function getTokenBoardCoord(
  color: LudoColor,
  tokenId: number,
  progress: number
): GridCoord {
  if (progress < 0) {
    return YARD_TOKEN_SLOTS[color][tokenId] ?? YARD_TOKEN_SLOTS[color][0]!;
  }
  if (progress <= 50) {
    const idx = (START_OFFSET[color] + progress) % 52;
    return MAIN_TRACK_COORDS[idx]!;
  }
  if (progress <= 55) {
    return HOME_STRETCH_COORDS[color][progress - 51]!;
  }
  return HOME_FINISH_COORDS[color];
}
