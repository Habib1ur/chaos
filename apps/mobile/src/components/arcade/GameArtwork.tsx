import React from 'react';
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import type { GameId } from '@chaos/shared';

interface ArtStyle {
  bg: string;
  accent: string;
  secondary: string;
  emoji: string;
  tag: string;
}

export const ART_STYLES: Record<GameId, ArtStyle> = {
  imposter: {
    bg: '#1D1528',
    accent: '#FF6548',
    secondary: '#C5F36A',
    emoji: '🕵️‍♂️',
    tag: 'DEDUCTION',
  },
  'kings-game': {
    bg: '#1E1730',
    accent: '#9B72FF',
    secondary: '#F4BD68',
    emoji: '👑',
    tag: 'ROYAL DECREES',
  },
  'who-said-that': {
    bg: '#191729',
    accent: '#9B72FF',
    secondary: '#C5F36A',
    emoji: '🎭',
    tag: 'ANONYMOUS',
  },
  ludo: {
    bg: '#141E2E',
    accent: '#22C55E',
    secondary: '#EAB308',
    emoji: '🎲',
    tag: 'BOARD CLASSIC',
  },
  uno: {
    bg: '#231319',
    accent: '#FF4D5A',
    secondary: '#F7C948',
    emoji: '🃏',
    tag: 'CARD CLASSIC',
  },
  'tic-tac-toe': {
    bg: '#161726',
    accent: '#FF6548',
    secondary: '#9B72FF',
    emoji: '❌',
    tag: 'CLASSIC 1V1',
  },
  'dots-and-boxes': {
    bg: '#131D28',
    accent: '#38BDF8',
    secondary: '#C5F36A',
    emoji: '🟦',
    tag: 'STRATEGY',
  },
  doodl: {
    bg: '#132421',
    accent: '#10B981',
    secondary: '#38BDF8',
    emoji: '🎨',
    tag: 'DRAW & GUESS',
  },
  chess: {
    bg: '#181622',
    accent: '#C5F36A',
    secondary: '#9B72FF',
    emoji: '♞',
    tag: 'STRATEGY 1V1',
  },
  'rock-paper-scissors': {
    bg: '#23171F',
    accent: '#FF6548',
    secondary: '#C5F36A',
    emoji: '✌️',
    tag: 'QUICK 1V1',
  },
  'memory-match': {
    bg: '#162126',
    accent: '#C5F36A',
    secondary: '#8354F5',
    emoji: '🧠',
    tag: 'MEMORY 2–4P',
  },
  'connect-4': {
    bg: '#161C2B',
    accent: '#FF6548',
    secondary: '#C5F36A',
    emoji: '🔴',
    tag: 'STRATEGY 1V1',
  },
  hangman: {
    bg: '#231A26',
    accent: '#9B72FF',
    secondary: '#FF6548',
    emoji: '📝',
    tag: 'WORD RUSH',
  },
  battleship: {
    bg: '#101F29',
    accent: '#38BDF8',
    secondary: '#FF6548',
    emoji: '🚢',
    tag: 'TACTICAL 1V1',
  },
  checkers: {
    bg: '#22171B',
    accent: '#FF6548',
    secondary: '#C5F36A',
    emoji: '⚫',
    tag: 'BOARD 1V1',
  },
  'truth-dare': {
    bg: '#26181A',
    accent: '#FF6548',
    secondary: '#9B72FF',
    emoji: '🔥',
    tag: 'CLASSIC',
  },
  'most-likely-to': {
    bg: '#241B19',
    accent: '#FF6548',
    secondary: '#F4BD68',
    emoji: '🫵',
    tag: 'VOTING',
  },
  'never-have-i-ever': {
    bg: '#17221E',
    accent: '#C5F36A',
    secondary: '#FF6548',
    emoji: '🤫',
    tag: 'CONFESS',
  },
  'would-you-rather': {
    bg: '#1B1C28',
    accent: '#FF6548',
    secondary: '#9B72FF',
    emoji: '⚖️',
    tag: 'DILEMMA',
  },
  'hot-takes': {
    bg: '#271919',
    accent: '#FF6548',
    secondary: '#C5F36A',
    emoji: '🌶️',
    tag: 'DEBATE',
  },
  'two-truths-lie': {
    bg: '#1B1926',
    accent: '#9B72FF',
    secondary: '#FF6548',
    emoji: '🕵️',
    tag: 'BLUFF',
  },
  'quick-quiz': {
    bg: '#182124',
    accent: '#C5F36A',
    secondary: '#9B72FF',
    emoji: '⚡',
    tag: 'TRIVIA',
  },
  'random-wheel': {
    bg: '#231A26',
    accent: '#FF6548',
    secondary: '#C5F36A',
    emoji: '🎡',
    tag: 'FATE',
  },
  'custom-polls': {
    bg: '#1A1C24',
    accent: '#9B72FF',
    secondary: '#F4BD68',
    emoji: '📊',
    tag: 'POLLS',
  },
};

export function GameArtwork({
  gameId,
  compact = false,
  height,
  style,
}: {
  gameId: GameId;
  compact?: boolean;
  height?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const art = ART_STYLES[gameId] ?? ART_STYLES['truth-dare'];
  const boxHeight = height ?? (compact ? 86 : 138);

  return (
    <View
      style={[
        styles.container,
        {
          height: boxHeight,
          backgroundColor: art.bg,
        },
        style,
      ]}
    >
      {/* Ambient Neon Glow Orbs */}
      <View
        style={[
          styles.glowTopRight,
          { backgroundColor: art.accent, width: boxHeight * 1.15, height: boxHeight * 1.15 },
        ]}
      />
      <View
        style={[
          styles.glowBottomLeft,
          { backgroundColor: art.secondary, width: boxHeight * 0.95, height: boxHeight * 0.95 },
        ]}
      />

      {/* Special Motif: Would You Rather A/B Split */}
      {gameId === 'would-you-rather' && (
        <View style={styles.wyrSplit}>
          <View style={[styles.wyrHalf, { backgroundColor: 'rgba(255,101,72,0.16)' }]}>
            <Text style={[styles.wyrLetter, { color: '#FF6548' }]}>A</Text>
          </View>
          <View style={[styles.wyrHalf, { backgroundColor: 'rgba(155,114,255,0.16)' }]}>
            <Text style={[styles.wyrLetter, { color: '#9B72FF' }]}>B</Text>
          </View>
        </View>
      )}

      {/* Special Motif: Random Wheel SVG */}
      {gameId === 'random-wheel' ? (
        <View style={styles.rightMotif}>
          <Svg
            width={compact ? 56 : 86}
            height={compact ? 56 : 86}
            viewBox="0 0 100 100"
          >
            <Circle
              cx={50}
              cy={50}
              r={42}
              fill="#19191F"
              stroke={art.accent}
              strokeWidth={4}
            />
            <Path d="M50 50 L50 10 A40 40 0 0 1 90 50 Z" fill="#FF6548" />
            <Path d="M50 50 L90 50 A40 40 0 0 1 50 90 Z" fill="#9B72FF" />
            <Path d="M50 50 L50 90 A40 40 0 0 1 10 50 Z" fill="#C5F36A" opacity={0.85} />
            <Path d="M50 50 L10 50 A40 40 0 0 1 50 10 Z" fill="#292733" />
            <Circle cx={50} cy={50} r={10} fill="#F5F0E8" />
          </Svg>
        </View>
      ) : (
        gameId !== 'would-you-rather' && (
          <View
            style={[
              styles.emojiCabinet,
              compact
                ? { width: 52, height: 52, borderRadius: 14, marginTop: -26 }
                : { width: 72, height: 72, borderRadius: 18, marginTop: -36 },
            ]}
          >
            <Text style={{ fontSize: compact ? 27 : 38 }}>{art.emoji}</Text>
          </View>
        )
      )}

      {/* Bottom-Left Arcade Cartridge Tag Pill */}
      <View style={styles.tagPill}>
        <Text style={[styles.tagText, { color: art.secondary }]}>{art.tag}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: '100%',
    overflow: 'hidden',
    justifyContent: 'space-between',
    borderBottomWidth: 1.5,
    borderBottomColor: 'rgba(255,255,255,0.08)',
  },
  glowTopRight: {
    position: 'absolute',
    top: -32,
    right: -24,
    borderRadius: 999,
    opacity: 0.22,
  },
  glowBottomLeft: {
    position: 'absolute',
    bottom: -36,
    left: -20,
    borderRadius: 999,
    opacity: 0.16,
  },
  wyrSplit: {
    ...StyleSheet.absoluteFill,
    flexDirection: 'row',
  },
  wyrHalf: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  wyrLetter: {
    fontSize: 36,
    fontWeight: '900',
    opacity: 0.85,
  },
  rightMotif: {
    position: 'absolute',
    right: 16,
    top: 14,
  },
  emojiCabinet: {
    position: 'absolute',
    right: 16,
    top: '50%',
    backgroundColor: 'rgba(25, 25, 31, 0.82)',
    borderWidth: 1.5,
    borderColor: 'rgba(255, 255, 255, 0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  tagPill: {
    position: 'absolute',
    left: 12,
    bottom: 10,
    backgroundColor: 'rgba(0, 0, 0, 0.52)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.12)',
    paddingHorizontal: 9,
    paddingVertical: 3.5,
    borderRadius: 7,
  },
  tagText: {
    fontSize: 10.5,
    fontWeight: '900',
    letterSpacing: 1.1,
  },
});
