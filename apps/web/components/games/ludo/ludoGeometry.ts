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
 * Standard Classic 1:1 Square 15x15 Ludo Board (150 x 150 SVG units, 10 x 10 per cell).
 */
export const BOARD_W = 150;
export const BOARD_H = 150;
export const ROW_H = 10;

export const COL_WIDTHS = [
  10, 10, 10, 10, 10, 10,
  10, 10, 10,
  10, 10, 10, 10, 10, 10,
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
  { name: string; fill: string; dark: string; soft: string }
> = {
  red: { name: 'Red', fill: '#E11D48', dark: '#9F1239', soft: 'rgba(225,29,72,0.16)' },
  green: { name: 'Green', fill: '#16A34A', dark: '#166534', soft: 'rgba(22,163,74,0.16)' },
  yellow: { name: 'Yellow', fill: '#EAB308', dark: '#A16207', soft: 'rgba(234,179,8,0.16)' },
  blue: { name: 'Blue', fill: '#2563EB', dark: '#1E40AF', soft: 'rgba(37,99,235,0.16)' },
};

/** 52-square clockwise outer track (row 0..14, col 0..14) */
export const MAIN_TRACK_COORDS: GridCoord[] = [
  { row: 6, col: 1 },
  { row: 6, col: 2 },
  { row: 6, col: 3 },
  { row: 6, col: 4 },
  { row: 6, col: 5 },
  { row: 5, col: 6 },
  { row: 4, col: 6 },
  { row: 3, col: 6 },
  { row: 2, col: 6 },
  { row: 1, col: 6 },
  { row: 0, col: 6 },
  { row: 0, col: 7 },
  { row: 0, col: 8 },
  { row: 1, col: 8 },
  { row: 2, col: 8 },
  { row: 3, col: 8 },
  { row: 4, col: 8 },
  { row: 5, col: 8 },
  { row: 6, col: 9 },
  { row: 6, col: 10 },
  { row: 6, col: 11 },
  { row: 6, col: 12 },
  { row: 6, col: 13 },
  { row: 6, col: 14 },
  { row: 7, col: 14 },
  { row: 8, col: 14 },
  { row: 8, col: 13 },
  { row: 8, col: 12 },
  { row: 8, col: 11 },
  { row: 8, col: 10 },
  { row: 8, col: 9 },
  { row: 9, col: 8 },
  { row: 10, col: 8 },
  { row: 11, col: 8 },
  { row: 12, col: 8 },
  { row: 13, col: 8 },
  { row: 14, col: 8 },
  { row: 14, col: 7 },
  { row: 14, col: 6 },
  { row: 13, col: 6 },
  { row: 12, col: 6 },
  { row: 11, col: 6 },
  { row: 10, col: 6 },
  { row: 9, col: 6 },
  { row: 8, col: 5 },
  { row: 8, col: 4 },
  { row: 8, col: 3 },
  { row: 8, col: 2 },
  { row: 8, col: 1 },
  { row: 8, col: 0 },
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

/** Classic symmetric pawn slots inside each 60 x 60 home yard */
export const YARD_TOKEN_POINTS: Record<LudoColor, Point2D[]> = {
  red: [
    { x: 19, y: 19 },
    { x: 41, y: 19 },
    { x: 19, y: 41 },
    { x: 41, y: 41 },
  ],
  green: [
    { x: 109, y: 19 },
    { x: 131, y: 19 },
    { x: 109, y: 41 },
    { x: 131, y: 41 },
  ],
  yellow: [
    { x: 109, y: 109 },
    { x: 131, y: 109 },
    { x: 109, y: 131 },
    { x: 131, y: 131 },
  ],
  blue: [
    { x: 19, y: 109 },
    { x: 41, y: 109 },
    { x: 19, y: 131 },
    { x: 41, y: 131 },
  ],
};

/** Center finish triangle centroids inside (60..90, 60..90) */
export const HOME_FINISH_POINTS: Record<LudoColor, Point2D> = {
  red: { x: 67, y: 75 },
  green: { x: 75, y: 67 },
  yellow: { x: 83, y: 75 },
  blue: { x: 75, y: 83 },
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
