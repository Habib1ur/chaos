import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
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
    ambient: 'rgba(225, 45, 57, 0.18)',
  },
  yellow: {
    bg: '#EAB308',
    darkBg: '#A16207',
    border: '#FDE047',
    label: 'Yellow',
    glow: 'rgba(234, 179, 8, 0.65)',
    ambient: 'rgba(234, 179, 8, 0.16)',
  },
  green: {
    bg: '#16A34A',
    darkBg: '#166534',
    border: '#6EE7B7',
    label: 'Green',
    glow: 'rgba(22, 163, 74, 0.65)',
    ambient: 'rgba(22, 163, 74, 0.18)',
  },
  blue: {
    bg: '#2563EB',
    darkBg: '#1E40AF',
    border: '#93C5FD',
    label: 'Blue',
    glow: 'rgba(37, 99, 235, 0.65)',
    ambient: 'rgba(37, 99, 235, 0.18)',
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

function CardCenterSymbol({
  value,
  compact = false,
}: {
  value: UnoCard['value'];
  compact?: boolean;
}) {
  if (value === 'draw2') {
    const miniW = compact ? 14 : 18;
    const miniH = compact ? 20 : 26;
    return (
      <View
        style={{
          width: compact ? 28 : 36,
          height: compact ? 30 : 38,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <View
          style={{
            position: 'absolute',
            width: miniW,
            height: miniH,
            borderRadius: 4,
            backgroundColor: 'rgba(255,255,255,0.9)',
            borderWidth: 1.5,
            borderColor: '#101014',
            transform: [{ translateX: -4 }, { translateY: 2 }, { rotate: '-12deg' }],
          }}
        />
        <View
          style={{
            position: 'absolute',
            width: miniW,
            height: miniH,
            borderRadius: 4,
            backgroundColor: '#FFFFFF',
            borderWidth: 1.5,
            borderColor: '#101014',
            transform: [{ translateX: 4 }, { translateY: -2 }, { rotate: '6deg' }],
          }}
        />
      </View>
    );
  }

  if (value === 'wild' || value === 'wild4') {
    const quadSize = compact ? 13 : 16;
    const gap = 2;
    return (
      <View
        style={{
          width: quadSize * 2 + gap,
          height: quadSize * 2 + gap,
          flexDirection: 'row',
          flexWrap: 'wrap',
          gap,
          transform: [{ rotate: '-12deg' }],
        }}
      >
        <View
          style={{
            width: quadSize,
            height: quadSize,
            backgroundColor: '#E12D39',
            borderTopLeftRadius: quadSize,
            borderWidth: 1,
            borderColor: '#101014',
          }}
        />
        <View
          style={{
            width: quadSize,
            height: quadSize,
            backgroundColor: '#2563EB',
            borderTopRightRadius: quadSize,
            borderWidth: 1,
            borderColor: '#101014',
          }}
        />
        <View
          style={{
            width: quadSize,
            height: quadSize,
            backgroundColor: '#EAB308',
            borderBottomLeftRadius: quadSize,
            borderWidth: 1,
            borderColor: '#101014',
          }}
        />
        <View
          style={{
            width: quadSize,
            height: quadSize,
            backgroundColor: '#16A34A',
            borderBottomRightRadius: quadSize,
            borderWidth: 1,
            borderColor: '#101014',
          }}
        />
      </View>
    );
  }

  const text = cardCornerLabel(value);
  const underline = value === '6' || value === '9';

  return (
    <Text
      style={[
        styles.centerText,
        compact ? styles.centerTextCompact : styles.centerTextRegular,
        underline && styles.centerUnderline,
      ]}
    >
      {text}
    </Text>
  );
}

export function UnoCardFace({
  card,
  size = 'hand',
  playable = false,
  dimmed = false,
  selected = false,
  rotation = 0,
  onPress,
}: {
  card: UnoCard;
  size?: 'hand' | 'hand-compact' | 'discard' | 'fly';
  playable?: boolean;
  dimmed?: boolean;
  selected?: boolean;
  rotation?: number;
  onPress?: () => void;
}) {
  const corner = cardCornerLabel(card.value);
  const bg = card.color === 'wild' ? '#17171E' : UNO_COLOR_THEME[card.color].bg;
  const darkBg =
    card.color === 'wild' ? '#0C0C10' : UNO_COLOR_THEME[card.color].darkBg;

  const dims =
    size === 'discard'
      ? { width: 82, height: 118, borderRadius: 16 }
      : size === 'fly'
        ? { width: 58, height: 84, borderRadius: 12 }
        : size === 'hand-compact'
          ? { width: 52, height: 78, borderRadius: 12 }
          : { width: 66, height: 98, borderRadius: 14 };

  const isCompact = size === 'hand-compact' || size === 'fly';

  return (
    <Pressable
      disabled={!onPress}
      onPress={onPress}
      style={({ pressed }) => [
        styles.cardBase,
        dims,
        {
          backgroundColor: bg,
          borderColor: playable ? '#FFE066' : 'rgba(255,255,255,0.95)',
          borderWidth: playable ? 3 : 2.5,
          opacity: dimmed ? 0.45 : 1,
          transform: [
            { rotate: `${rotation}deg` },
            {
              translateY: selected ? -14 : playable ? -8 : 0,
            },
            { scale: pressed && playable ? 0.94 : selected ? 1.06 : 1 },
          ],
        },
        playable && styles.cardPlayableGlow,
      ]}
    >
      {/* Subtle lower shading for card depth */}
      <View
        pointerEvents="none"
        style={[
          styles.lowerDepthTint,
          { backgroundColor: darkBg },
        ]}
      />

      {/* Tilted inner UNO oval */}
      <View pointerEvents="none" style={styles.innerOval} />

      {/* Top-Left & Bottom-Right Corner Indices */}
      <Text
        style={[
          styles.cornerText,
          styles.cornerTopLeft,
          isCompact && styles.cornerCompact,
        ]}
      >
        {corner}
      </Text>
      <Text
        style={[
          styles.cornerText,
          styles.cornerBottomRight,
          isCompact && styles.cornerCompact,
        ]}
      >
        {corner}
      </Text>

      <View style={styles.centerWrapper}>
        <CardCenterSymbol value={card.value} compact={isCompact} />
      </View>
    </Pressable>
  );
}

export function UnoCardBack({ size = 'md' }: { size?: 'xs' | 'sm' | 'md' }) {
  const dims =
    size === 'xs'
      ? { width: 28, height: 42, borderRadius: 6, borderWidth: 1.5 }
      : size === 'sm'
        ? { width: 38, height: 56, borderRadius: 8, borderWidth: 2 }
        : { width: 64, height: 94, borderRadius: 14, borderWidth: 2.5 };

  return (
    <View style={[styles.backCard, dims]}>
      <View
        style={[
          styles.backOval,
          size === 'xs'
            ? { width: 20, height: 12 }
            : size === 'sm'
              ? { width: 28, height: 16 }
              : { width: 46, height: 26 },
        ]}
      >
        <Text
          style={[
            styles.backLabel,
            size === 'xs'
              ? { fontSize: 6 }
              : size === 'sm'
                ? { fontSize: 8 }
                : { fontSize: 11 },
          ]}
        >
          UNO
        </Text>
      </View>
    </View>
  );
}

export function CardBackFan({ count }: { count: number }) {
  const shown = Math.min(Math.max(count, 1), 7);
  return (
    <View style={styles.fanRow}>
      {Array.from({ length: shown }).map((_, i) => {
        const offset = i - (shown - 1) / 2;
        return (
          <View
            key={i}
            style={{
              marginLeft: i === 0 ? 0 : -14,
              transform: [
                { rotate: `${offset * 5.5}deg` },
                { translateY: Math.abs(offset) * 1.4 },
              ],
            }}
          >
            <UnoCardBack size="xs" />
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  cardBase: {
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.45,
    shadowRadius: 8,
    elevation: 6,
  },
  cardPlayableGlow: {
    shadowColor: '#FFE066',
    shadowOpacity: 0.55,
    shadowRadius: 10,
    elevation: 10,
  },
  lowerDepthTint: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    height: '44%',
    opacity: 0.38,
  },
  innerOval: {
    position: 'absolute',
    left: 5,
    right: 5,
    top: 10,
    bottom: 10,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.28)',
    backgroundColor: 'rgba(0,0,0,0.16)',
    transform: [{ rotate: '-12deg' }],
  },
  cornerText: {
    position: 'absolute',
    color: '#FFFFFF',
    fontWeight: '900',
    fontSize: 11,
    lineHeight: 13,
    textShadowColor: 'rgba(0,0,0,0.85)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 2,
  },
  cornerCompact: {
    fontSize: 9.5,
    lineHeight: 11,
  },
  cornerTopLeft: {
    top: 4,
    left: 5,
  },
  cornerBottomRight: {
    bottom: 4,
    right: 5,
    transform: [{ rotate: '180deg' }],
  },
  centerWrapper: {
    zIndex: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  centerText: {
    color: '#FFFFFF',
    fontWeight: '900',
    textShadowColor: '#101014',
    textShadowOffset: { width: 0, height: 2 },
    textShadowRadius: 2,
  },
  centerTextRegular: {
    fontSize: 28,
    lineHeight: 32,
  },
  centerTextCompact: {
    fontSize: 22,
    lineHeight: 26,
  },
  centerUnderline: {
    textDecorationLine: 'underline',
  },
  backCard: {
    backgroundColor: '#1B1B24',
    borderColor: 'rgba(255,255,255,0.9)',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.45,
    shadowRadius: 6,
    elevation: 5,
  },
  backOval: {
    backgroundColor: '#FF6548',
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: '#FFE066',
    alignItems: 'center',
    justifyContent: 'center',
    transform: [{ rotate: '-12deg' }],
  },
  backLabel: {
    color: '#FFE066',
    fontWeight: '900',
    letterSpacing: -0.3,
  },
  fanRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
