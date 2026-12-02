import type { UnoCard, UnoColor } from '@chaos/shared';

export interface UnoColorTheme {
  bg: string;
  darkBg: string;
  border: string;
  label: string;
  glow: string;
  ambient: string;
}

export const UNO_COLOR_THEME: Record<UnoColor, UnoColorTheme> = {
  red: {
    bg: '#E12D39',
    darkBg: '#9B1B26',
    border: '#FF858D',
    label: 'Red',
    glow: 'rgba(225, 45, 57, 0.65)',
    ambient: 'rgba(225, 45, 57, 0.22)',
  },
  yellow: {
    bg: '#EAB308',
    darkBg: '#A16207',
    border: '#FDE047',
    label: 'Yellow',
    glow: 'rgba(234, 179, 8, 0.65)',
    ambient: 'rgba(234, 179, 8, 0.20)',
  },
  green: {
    bg: '#16A34A',
    darkBg: '#166534',
    border: '#6EE7B7',
    label: 'Green',
    glow: 'rgba(22, 163, 74, 0.65)',
    ambient: 'rgba(22, 163, 74, 0.22)',
  },
  blue: {
    bg: '#2563EB',
    darkBg: '#1E40AF',
    border: '#93C5FD',
    label: 'Blue',
    glow: 'rgba(37, 99, 235, 0.65)',
    ambient: 'rgba(37, 99, 235, 0.22)',
  },
};

export function cardCornerLabel(value: UnoCard['value']): string {
  switch (value) {
    case 'skip':
      return '⊘';
    case 'reverse':
      return '⇄';
    case 'draw2':
      return '+2';
    case 'wild':
      return 'W';
    case 'wild4':
      return '+4';
    default:
      return value;
  }
}

export type SeatSlot = 'top-left' | 'top-center' | 'top-right' | 'left' | 'right';

export interface OpponentSeatLayout {
  playerId: string;
  slot: SeatSlot;
  tilt: number;
}

/**
 * Distributes opponents around the upper arc and side wings of the table
 * matching the multiplayer reference layout for 2 to 8 players.
 */
export function computeOpponentLayout(opponents: string[]): OpponentSeatLayout[] {
  const n = opponents.length;
  if (n === 0) return [];
  if (n === 1) {
    return [{ playerId: opponents[0]!, slot: 'top-center', tilt: 0 }];
  }
  if (n === 2) {
    return [
      { playerId: opponents[0]!, slot: 'top-left', tilt: -12 },
      { playerId: opponents[1]!, slot: 'top-right', tilt: 12 },
    ];
  }
  if (n === 3) {
    return [
      { playerId: opponents[0]!, slot: 'top-left', tilt: -14 },
      { playerId: opponents[1]!, slot: 'top-center', tilt: 0 },
      { playerId: opponents[2]!, slot: 'top-right', tilt: 14 },
    ];
  }
  // 4+ opponents: left wing, top arc, right wing
  const leftId = opponents[0]!;
  const rightId = opponents[n - 1]!;
  const middle = opponents.slice(1, n - 1);
  const result: OpponentSeatLayout[] = [
    { playerId: leftId, slot: 'left', tilt: -16 },
    ...middle.map((pid, idx) => {
      const spread = middle.length > 1 ? (idx - (middle.length - 1) / 2) * 5 : 0;
      return {
        playerId: pid,
        slot: 'top-center' as const,
        tilt: spread,
      };
    }),
    { playerId: rightId, slot: 'right', tilt: 16 },
  ];
  return result;
}
