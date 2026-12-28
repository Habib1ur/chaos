import { AVATAR_PRESETS } from '@chaos/shared';

export const colors = {
  bg: '#101014',
  bgSecondary: '#15151B',
  surface: '#19191F',
  surfaceSecondary: '#22212A',
  surfaceHover: '#292733',
  orange: '#FF6548',
  orangeDeep: '#E55237',
  purple: '#9B72FF',
  lime: '#C5F36A',
  cyan: '#37C6D0',
  blue: '#3478F6',
  yellow: '#F4BD68',
  text: '#F5F0E8',
  textSecondary: '#A4A1AA',
  textMuted: '#94919F',
  border: 'rgba(255, 255, 255, 0.14)',
  divider: 'rgba(255, 255, 255, 0.09)',
  inputBorder: '#625F70',
  success: '#A9E86B',
  warning: '#F4BD68',
  error: '#FF626A',
} as const;

export function getAvatarPreset(avatarId?: string | null) {
  return (
    AVATAR_PRESETS.find((a) => a.id === avatarId) ?? {
      id: 'fox',
      label: 'Chaos Fox',
      emoji: '🦊',
      bg: '#3478F6',
    }
  );
}
