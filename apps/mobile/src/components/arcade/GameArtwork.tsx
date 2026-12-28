import React, { useId } from 'react';
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import Svg, { Circle, Defs, Line, Path, Pattern, Rect } from 'react-native-svg';
import type { GameId } from '@chaos/shared';

type IoniconName = React.ComponentProps<typeof Ionicons>['name'];
type PatternKind = 'stripes' | 'dots' | 'grid';

interface ArtStyle {
  bg: string;
  accent: string;
  secondary: string;
  icon: IoniconName;
  tag: string;
  pattern: PatternKind;
}

export const ART_STYLES: Record<GameId, ArtStyle> = {
  imposter: {
    bg: '#1D1528',
    accent: '#FF6548',
    secondary: '#C5F36A',
    icon: 'eye-off',
    tag: 'DEDUCTION',
    pattern: 'stripes',
  },
  'kings-game': {
    bg: '#1E1730',
    accent: '#9B72FF',
    secondary: '#F4BD68',
    icon: 'ribbon',
    tag: 'ROYAL DECREES',
    pattern: 'stripes',
  },
  'who-said-that': {
    bg: '#191729',
    accent: '#9B72FF',
    secondary: '#C5F36A',
    icon: 'sparkles',
    tag: 'ANONYMOUS',
    pattern: 'dots',
  },
  ludo: {
    bg: '#141E2E',
    accent: '#22C55E',
    secondary: '#EAB308',
    icon: 'dice',
    tag: 'BOARD CLASSIC',
    pattern: 'grid',
  },
  uno: {
    bg: '#231319',
    accent: '#FF4D5A',
    secondary: '#F7C948',
    icon: 'layers',
    tag: 'CARD CLASSIC',
    pattern: 'stripes',
  },
  'tic-tac-toe': {
    bg: '#161726',
    accent: '#FF6548',
    secondary: '#9B72FF',
    icon: 'grid',
    tag: 'CLASSIC 1V1',
    pattern: 'grid',
  },
  'dots-and-boxes': {
    bg: '#131D28',
    accent: '#38BDF8',
    secondary: '#C5F36A',
    icon: 'apps',
    tag: 'STRATEGY',
    pattern: 'dots',
  },
  doodl: {
    bg: '#132421',
    accent: '#10B981',
    secondary: '#38BDF8',
    icon: 'color-palette',
    tag: 'DRAW & GUESS',
    pattern: 'dots',
  },
  chess: {
    bg: '#181622',
    accent: '#C5F36A',
    secondary: '#9B72FF',
    icon: 'shield',
    tag: 'STRATEGY 1V1',
    pattern: 'grid',
  },
  'rock-paper-scissors': {
    bg: '#23171F',
    accent: '#FF6548',
    secondary: '#C5F36A',
    icon: 'hand-left',
    tag: 'QUICK 1V1',
    pattern: 'stripes',
  },
  'memory-match': {
    bg: '#162126',
    accent: '#C5F36A',
    secondary: '#9B72FF',
    icon: 'bulb',
    tag: 'MEMORY 2–4P',
    pattern: 'grid',
  },
  'connect-4': {
    bg: '#161C2B',
    accent: '#FF6548',
    secondary: '#C5F36A',
    icon: 'ellipse',
    tag: 'STRATEGY 1V1',
    pattern: 'dots',
  },
  hangman: {
    bg: '#231A26',
    accent: '#9B72FF',
    secondary: '#FF6548',
    icon: 'pencil',
    tag: 'WORD RUSH',
    pattern: 'stripes',
  },
  battleship: {
    bg: '#101F29',
    accent: '#38BDF8',
    secondary: '#FF6548',
    icon: 'boat',
    tag: 'TACTICAL 1V1',
    pattern: 'grid',
  },
  checkers: {
    bg: '#22171B',
    accent: '#FF6548',
    secondary: '#C5F36A',
    icon: 'disc',
    tag: 'BOARD 1V1',
    pattern: 'grid',
  },
  'truth-dare': {
    bg: '#26181A',
    accent: '#FF6548',
    secondary: '#9B72FF',
    icon: 'flame',
    tag: 'CLASSIC',
    pattern: 'stripes',
  },
  'most-likely-to': {
    bg: '#241B19',
    accent: '#FF6548',
    secondary: '#F4BD68',
    icon: 'people',
    tag: 'VOTING',
    pattern: 'stripes',
  },
  'never-have-i-ever': {
    bg: '#17221E',
    accent: '#C5F36A',
    secondary: '#FF6548',
    icon: 'alert-circle',
    tag: 'CONFESS',
    pattern: 'dots',
  },
  'would-you-rather': {
    bg: '#1B1C28',
    accent: '#FF6548',
    secondary: '#9B72FF',
    icon: 'git-compare',
    tag: 'DILEMMA',
    pattern: 'stripes',
  },
  'hot-takes': {
    bg: '#271919',
    accent: '#FF6548',
    secondary: '#C5F36A',
    icon: 'flash',
    tag: 'DEBATE',
    pattern: 'stripes',
  },
  'two-truths-lie': {
    bg: '#1B1926',
    accent: '#9B72FF',
    secondary: '#FF6548',
    icon: 'search',
    tag: 'BLUFF',
    pattern: 'dots',
  },
  'quick-quiz': {
    bg: '#182124',
    accent: '#C5F36A',
    secondary: '#9B72FF',
    icon: 'help-circle',
    tag: 'TRIVIA',
    pattern: 'dots',
  },
  'random-wheel': {
    bg: '#231A26',
    accent: '#FF6548',
    secondary: '#C5F36A',
    icon: 'aperture',
    tag: 'FATE',
    pattern: 'dots',
  },
  'custom-polls': {
    bg: '#1A1C24',
    accent: '#9B72FF',
    secondary: '#F4BD68',
    icon: 'pie-chart',
    tag: 'POLLS',
    pattern: 'grid',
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
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const patternId = `art-pat-${gameId}-${uid}`;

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
      {/* Lightweight SVG Geometric Pattern Layer */}
      <Svg style={StyleSheet.absoluteFill} width="100%" height="100%" pointerEvents="none">
        <Defs>
          {art.pattern === 'stripes' ? (
            <Pattern id={patternId} width={16} height={16} patternUnits="userSpaceOnUse" patternTransform="rotate(-45)">
              <Rect width={6} height={16} fill="rgba(255,255,255,0.045)" />
            </Pattern>
          ) : art.pattern === 'grid' ? (
            <Pattern id={patternId} width={18} height={18} patternUnits="userSpaceOnUse">
              <Line x1={0} y1={0} x2={18} y2={0} stroke="rgba(255,255,255,0.06)" strokeWidth={1} />
              <Line x1={0} y1={0} x2={0} y2={18} stroke="rgba(255,255,255,0.06)" strokeWidth={1} />
            </Pattern>
          ) : (
            <Pattern id={patternId} width={14} height={14} patternUnits="userSpaceOnUse">
              <Circle cx={3} cy={3} r={1.4} fill="rgba(255,255,255,0.08)" />
            </Pattern>
          )}
        </Defs>
        <Rect width="100%" height="100%" fill={`url(#${patternId})`} />
      </Svg>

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
              styles.iconCabinet,
              compact
                ? { width: 50, height: 50, borderRadius: 14, marginTop: -25 }
                : { width: 70, height: 70, borderRadius: 18, marginTop: -35 },
            ]}
          >
            <Ionicons name={art.icon} size={compact ? 25 : 34} color={art.accent} />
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
    borderBottomColor: 'rgba(255,255,255,0.12)',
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
  iconCabinet: {
    position: 'absolute',
    right: 16,
    top: '50%',
    backgroundColor: 'rgba(25, 25, 31, 0.85)',
    borderWidth: 1.5,
    borderColor: 'rgba(255, 255, 255, 0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  tagPill: {
    position: 'absolute',
    left: 12,
    bottom: 10,
    backgroundColor: 'rgba(0, 0, 0, 0.56)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.15)',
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
