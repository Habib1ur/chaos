import type { LudoColor } from '@chaos/shared';

export interface GridCoord {
  row: number;
  col: number;
}

export interface Point2D {
  x: number;
  y: number;
}

/**
 * Widescreen rectangular 15x15 Ludo grid (210 x 150 SVG units):
 * - Left wing (cols 0..5): 6 columns x 15 units = 90 wide
 * - Center spine (cols 6..8): 3 columns x 10 units = 30 wide
 * - Right wing (cols 9..14): 6 columns x 15 units = 90 wide
 * - 15 rows x 10 units = 150 tall
 * Every token is rendered in isotropic SVG units centered in its cell.
 */
export const BOARD_W = 210;
export const BOARD_H = 150;
export const ROW_H = 10;

export const COL_WIDTHS = [
  15, 15, 15, 15, 15, 15, // 0..5 (90)
  10, 10, 10,             // 6..8 (30)
  15, 15, 15, 15, 15, 15, // 9..14 (90)
] as const;

export const COL_X: number[] = COL_WIDTHS.reduce<number[]>((acc, w, idx) => {
  acc.push(idx === 0 ? 0 : acc[idx - 1]! + COL_WIDTHS[idx - 1]!);
  return acc;
}, []);

export function getCellRect(row: number, col: number): {
  x: number;
  y: number;
  w: number;
  h: number;
} {
  return {
    x: COL_X[col]!,
    y: row * ROW_H,
    w: COL_WIDTHS[col]!,
    h: ROW_H,
  };
}

export function getCellCenter(row: number, col: number): Point2D {
  const { x, y, w, h } = getCellRect(row, col);
  return { x: x + w / 2, y: y + h / 2 };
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
    dark: string;
    soft: string;
    border: string;
    badgeBg: string;
    text: string;
  }
> = {
  red: {
    name: 'Red',
    fill: '#EF4444',
    dark: '#B91C1C',
    soft: '#FEE2E2',
    border: '#DC2626',
    badgeBg: 'bg-red-500/15',
    text: 'text-red-400',
  },
  green: {
    name: 'Green',
    fill: '#22C55E',
    dark: '#15803D',
    soft: '#DCFCE7',
    border: '#16A34A',
    badgeBg: 'bg-emerald-500/15',
    text: 'text-emerald-400',
  },
  yellow: {
    name: 'Yellow',
    fill: '#EAB308',
    dark: '#A16207',
    soft: '#FEF9C3',
    border: '#CA8A04',
    badgeBg: 'bg-amber-500/15',
    text: 'text-amber-400',
  },
  blue: {
    name: 'Blue',
    fill: '#3B82F6',
    dark: '#1D4ED8',
    soft: '#DBEAFE',
    border: '#2563EB',
    badgeBg: 'bg-blue-500/15',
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

/** Exact SVG points inside each 90 x 60 rectangular corner home zone */
export const YARD_TOKEN_POINTS: Record<LudoColor, Point2D[]> = {
  red: [
    { x: 28, y: 19 },
    { x: 62, y: 19 },
    { x: 28, y: 41 },
    { x: 62, y: 41 },
  ],
  green: [
    { x: 148, y: 19 },
    { x: 182, y: 19 },
    { x: 148, y: 41 },
    { x: 182, y: 41 },
  ],
  yellow: [
    { x: 148, y: 109 },
    { x: 182, y: 109 },
    { x: 148, y: 131 },
    { x: 182, y: 131 },
  ],
  blue: [
    { x: 28, y: 109 },
    { x: 62, y: 109 },
    { x: 28, y: 131 },
    { x: 62, y: 131 },
  ],
};

/** Center finish triangle centroids inside (90..120, 60..90) */
export const HOME_FINISH_POINTS: Record<LudoColor, Point2D> = {
  red: { x: 96.5, y: 75 },
  green: { x: 105, y: 66.5 },
  yellow: { x: 113.5, y: 75 },
  blue: { x: 105, y: 83.5 },
};

export function getTokenPixelCoord(
  color: LudoColor,
  tokenId: number,
  progress: number
): Point2D {
  if (progress < 0) {
    return YARD_TOKEN_POINTS[color][tokenId] ?? YARD_TOKEN_POINTS[color][0]!;
  }
  if (progress <= 50) {
    const idx = (START_OFFSET[color] + progress) % 52;
    const coord = MAIN_TRACK_COORDS[idx]!;
    return getCellCenter(coord.row, coord.col);
  }
  if (progress <= 55) {
    const coord = HOME_STRETCH_COORDS[color][progress - 51]!;
    return getCellCenter(coord.row, coord.col);
  }
  return HOME_FINISH_POINTS[color];
}
