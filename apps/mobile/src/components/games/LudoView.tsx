import React, { useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import Svg, { Circle, G, Polygon, Rect, Text as SvgText } from 'react-native-svg';
import type { LudoColor, LudoState } from '@chaos/shared';
import {
  BOARD_H,
  BOARD_W,
  COLOR_THEME,
  HOME_STRETCH_COORDS,
  MAIN_TRACK_COORDS,
  STAR_TRACK_INDICES,
  START_OFFSET,
  YARD_TOKEN_POINTS,
  getCellRect,
  getTokenPixelCoord,
} from './ludoGeometry';
import { getChaosSocket } from '../../lib/socket';
import { AvatarBadge } from '../AvatarBadge';
import { colors } from '../../theme/colors';
import { triggerHaptic } from '../../lib/feedback';

interface Props {
  state: LudoState;
  playerId: string | null;
  isHost: boolean;
}

const STACK_OFFSETS = [
  { dx: -1.8, dy: -1.4 },
  { dx: 1.8, dy: -1.4 },
  { dx: -1.8, dy: 1.5 },
  { dx: 1.8, dy: 1.5 },
];

function getStartColor(idx: number): LudoColor | null {
  if (idx === START_OFFSET.red) return 'red';
  if (idx === START_OFFSET.green) return 'green';
  if (idx === START_OFFSET.yellow) return 'yellow';
  if (idx === START_OFFSET.blue) return 'blue';
  return null;
}

export function LudoView({ state, playerId, isHost }: Props) {
  const socket = getChaosSocket();
  const { width } = useWindowDimensions();
  const boardSize = Math.min(width - 32, 370);

  const isMyTurn = state.activePlayerId === playerId;
  const activePlayer = state.players.find((p) => p.playerId === state.activePlayerId);
  const myLudoPlayer = state.players.find((p) => p.playerId === playerId);
  const [error, setError] = useState<string | null>(null);

  const emitAction = (action: string, data?: unknown) => {
    setError(null);
    triggerHaptic('medium');
    socket.emit('game:action', { action, data }, (res) => {
      if (res && !res.ok && res.error) {
        triggerHaptic('error');
        setError(res.error);
      }
    });
  };

  // Group overlapping tokens on the same cell so stacked tokens separate cleanly
  const allTokens: Array<{
    key: string;
    playerId: string;
    color: LudoColor;
    tokenId: number;
    progress: number;
    x: number;
    y: number;
    movable: boolean;
  }> = [];

  const cellBuckets = new Map<string, number>();
  for (const pl of state.players) {
    for (const tk of pl.tokens) {
      const base = getTokenPixelCoord(pl.color, tk.id, tk.progress);
      const bucketKey = `${Math.round(base.x)},${Math.round(base.y)}`;
      const seen = cellBuckets.get(bucketKey) ?? 0;
      cellBuckets.set(bucketKey, seen + 1);
      const offset =
        tk.progress >= 0 && seen > 0
          ? STACK_OFFSETS[seen % STACK_OFFSETS.length]!
          : { dx: 0, dy: 0 };

      allTokens.push({
        key: `${pl.playerId}-${tk.id}`,
        playerId: pl.playerId,
        color: pl.color,
        tokenId: tk.id,
        progress: tk.progress,
        x: base.x + offset.dx,
        y: base.y + offset.dy,
        movable:
          isMyTurn &&
          state.phase === 'moving' &&
          pl.playerId === playerId &&
          state.movableTokenIds.includes(tk.id),
      });
    }
  }

  return (
    <ScrollView contentContainerStyle={styles.container}>
      {/* Players HUD */}
      <View style={styles.hudGrid}>
        {state.players.map((pl) => {
          const active = pl.playerId === state.activePlayerId;
          const theme = COLOR_THEME[pl.color];
          return (
            <View
              key={pl.playerId}
              style={[
                styles.hudCard,
                { borderColor: active ? theme.fill : colors.border },
                active && { backgroundColor: theme.soft },
              ]}
            >
              <AvatarBadge avatarId={pl.avatarId} size="sm" />
              <View style={{ flex: 1 }}>
                <Text style={styles.hudName} numberOfLines={1}>
                  {pl.nickname}
                </Text>
                <Text style={[styles.hudStats, { color: theme.fill }]}>
                  🏠 {pl.finishedCount}/4 • ⚔️ {pl.captures}
                </Text>
              </View>
            </View>
          );
        })}
      </View>

      {/* SVG 15x15 Ludo Board */}
      <View style={[styles.boardWrap, { width: boardSize, height: boardSize }]}>
        <Svg width={boardSize} height={boardSize} viewBox={`0 0 ${BOARD_W} ${BOARD_H}`}>
          <Rect x={0} y={0} width={BOARD_W} height={BOARD_H} fill="#F8FAFC" rx={4} />

          {/* 4 Home Yards */}
          {(
            [
              { color: 'red', x: 0, y: 0 },
              { color: 'green', x: 90, y: 0 },
              { color: 'yellow', x: 90, y: 90 },
              { color: 'blue', x: 0, y: 90 },
            ] as const
          ).map((yard) => (
            <G key={yard.color}>
              <Rect
                x={yard.x}
                y={yard.y}
                width={60}
                height={60}
                fill={COLOR_THEME[yard.color].fill}
              />
              <Rect
                x={yard.x + 9}
                y={yard.y + 9}
                width={42}
                height={42}
                rx={6}
                fill="#FFFFFF"
              />
              {YARD_TOKEN_POINTS[yard.color].map((pt, idx) => (
                <Circle
                  key={idx}
                  cx={pt.x}
                  cy={pt.y}
                  r={5.2}
                  fill={COLOR_THEME[yard.color].soft}
                  stroke={COLOR_THEME[yard.color].fill}
                  strokeWidth={0.8}
                />
              ))}
            </G>
          ))}

          {/* 52 Outer Track Squares */}
          {MAIN_TRACK_COORDS.map((c, idx) => {
            const rect = getCellRect(c.row, c.col);
            const startCol = getStartColor(idx);
            const isStar = STAR_TRACK_INDICES.has(idx);
            return (
              <G key={`trk-${idx}`}>
                <Rect
                  x={rect.x}
                  y={rect.y}
                  width={rect.w}
                  height={rect.h}
                  fill={startCol ? COLOR_THEME[startCol].fill : '#FFFFFF'}
                  stroke="#CBD5E1"
                  strokeWidth={0.45}
                />
                {isStar && (
                  <SvgText
                    x={rect.x + 5}
                    y={rect.y + 7.4}
                    fontSize={6.5}
                    fill="#64748B"
                    textAnchor="middle"
                  >
                    ★
                  </SvgText>
                )}
              </G>
            );
          })}

          {/* 4 Colored Home Stretches */}
          {(['red', 'green', 'yellow', 'blue'] as LudoColor[]).map((col) =>
            HOME_STRETCH_COORDS[col].map((c, i) => {
              const rect = getCellRect(c.row, c.col);
              return (
                <Rect
                  key={`${col}-hs-${i}`}
                  x={rect.x}
                  y={rect.y}
                  width={rect.w}
                  height={rect.h}
                  fill={COLOR_THEME[col].fill}
                  stroke="#FFFFFF"
                  strokeWidth={0.45}
                />
              );
            })
          )}

          {/* Center Finish Triangles */}
          <Polygon points="60,60 60,90 75,75" fill={COLOR_THEME.red.fill} />
          <Polygon points="60,60 90,60 75,75" fill={COLOR_THEME.green.fill} />
          <Polygon points="90,60 90,90 75,75" fill={COLOR_THEME.yellow.fill} />
          <Polygon points="60,90 90,90 75,75" fill={COLOR_THEME.blue.fill} />

          {/* Tokens */}
          {allTokens.map((tk) => (
            <G
              key={tk.key}
              onPress={
                tk.movable
                  ? () => emitAction('move', { tokenId: tk.tokenId })
                  : undefined
              }
            >
              {tk.movable && (
                <Circle
                  cx={tk.x}
                  cy={tk.y}
                  r={5.8}
                  fill="none"
                  stroke="#101014"
                  strokeWidth={1.1}
                />
              )}
              <Circle
                cx={tk.x}
                cy={tk.y}
                r={4.1}
                fill={COLOR_THEME[tk.color].fill}
                stroke="#FFFFFF"
                strokeWidth={1.3}
              />
              <SvgText
                x={tk.x}
                y={tk.y + 1.5}
                fontSize={4.2}
                fontWeight="bold"
                fill="#FFFFFF"
                textAnchor="middle"
              >
                {tk.tokenId + 1}
              </SvgText>
            </G>
          ))}
        </Svg>
      </View>

      {/* Dice & Move Controls */}
      <View style={styles.controlsCard}>
        <View style={styles.turnRow}>
          <Text style={styles.turnTitle}>
            {state.phase === 'finished'
              ? '🏆 Match Finished!'
              : isMyTurn
                ? state.phase === 'rolling'
                  ? '🎲 Your Turn — Roll the Dice!'
                  : `♟️ Rolled ${state.diceValue} — Choose a Piece!`
                : `${activePlayer?.nickname ?? 'Player'}'s Turn`}
          </Text>
          {state.diceValue !== null && (
            <View style={styles.diceBadge}>
              <Text style={styles.diceBadgeText}>🎲 {state.diceValue}</Text>
            </View>
          )}
        </View>

        {state.lastEvent ? (
          <Text style={styles.eventText}>{state.lastEvent}</Text>
        ) : null}

        {isMyTurn && state.phase === 'rolling' && (
          <Pressable
            style={styles.rollBtn}
            onPress={() => emitAction('roll')}
          >
            <Text style={styles.rollBtnText}>🎲 ROLL DICE</Text>
          </Pressable>
        )}

        {isMyTurn && state.phase === 'moving' && myLudoPlayer && (
          <View style={styles.moveBtnsRow}>
            {state.movableTokenIds.map((tid) => {
              const tok = myLudoPlayer.tokens.find((t) => t.id === tid);
              return (
                <Pressable
                  key={tid}
                  style={[
                    styles.movePieceBtn,
                    { backgroundColor: COLOR_THEME[myLudoPlayer.color].fill },
                  ]}
                  onPress={() => emitAction('move', { tokenId: tid })}
                >
                  <Text style={styles.movePieceText}>
                    Move Piece #{tid + 1}{' '}
                    {tok?.progress === -1 ? '(Exit Yard)' : ''}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        )}

        {isHost && state.phase !== 'finished' && !isMyTurn && (
          <Pressable
            style={styles.skipBtn}
            onPress={() => emitAction('skip-turn')}
          >
            <Text style={styles.skipBtnText}>Host: Skip AFK Turn</Text>
          </Pressable>
        )}

        {isHost && state.phase === 'finished' && (
          <Pressable
            style={styles.rollBtn}
            onPress={() => emitAction('finish')}
          >
            <Text style={styles.rollBtnText}>View Final Podium →</Text>
          </Pressable>
        )}
      </View>

      {error ? <Text style={styles.errorText}>{error}</Text> : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 14, gap: 12, alignItems: 'center', paddingBottom: 32 },
  hudGrid: {
    width: '100%',
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  hudCard: {
    width: '48.5%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 9,
    borderRadius: 13,
    backgroundColor: colors.surface,
    borderWidth: 1.5,
  },
  hudName: { color: colors.text, fontSize: 13, fontWeight: '800' },
  hudStats: { fontSize: 11, fontWeight: '800', marginTop: 1 },
  boardWrap: {
    borderRadius: 14,
    overflow: 'hidden',
    borderWidth: 3,
    borderColor: colors.surfaceSecondary,
  },
  controlsCard: {
    width: '100%',
    backgroundColor: colors.surface,
    borderRadius: 16,
    padding: 15,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 10,
  },
  turnRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  turnTitle: { color: colors.text, fontSize: 15, fontWeight: '900', flex: 1 },
  diceBadge: {
    backgroundColor: colors.lime,
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: 10,
  },
  diceBadgeText: { color: '#101014', fontWeight: '900', fontSize: 14 },
  eventText: { color: colors.textSecondary, fontSize: 12, lineHeight: 17 },
  rollBtn: {
    backgroundColor: colors.orange,
    paddingVertical: 14,
    borderRadius: 12,
    alignItems: 'center',
  },
  rollBtnText: { color: '#fff', fontSize: 16, fontWeight: '900' },
  moveBtnsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  movePieceBtn: {
    flex: 1,
    minWidth: '45%',
    paddingVertical: 12,
    paddingHorizontal: 10,
    borderRadius: 11,
    alignItems: 'center',
  },
  movePieceText: { color: '#fff', fontWeight: '900', fontSize: 13 },
  skipBtn: {
    backgroundColor: colors.surfaceSecondary,
    paddingVertical: 9,
    borderRadius: 10,
    alignItems: 'center',
  },
  skipBtnText: { color: colors.textSecondary, fontSize: 12, fontWeight: '700' },
  errorText: { color: colors.error, fontSize: 12, fontWeight: '700' },
});
