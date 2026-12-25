import React, { useEffect, useRef, useState } from 'react';
import {
  Animated,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Circle, G, Polygon, Rect, Text as SvgText } from 'react-native-svg';
import Ionicons from '@expo/vector-icons/Ionicons';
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
import { ArcadeButton, ArcadeCard } from '../arcade/ArcadeUI';
import { AvatarBadge } from '../AvatarBadge';
import { getChaosSocket } from '../../lib/socket';
import { colors } from '../../theme/colors';
import { triggerHaptic } from '../../lib/feedback';

interface Props {
  state: LudoState;
  playerId: string | null;
  isHost: boolean;
}

const DICE_PIPS: Record<number, number[]> = {
  1: [4],
  2: [0, 8],
  3: [0, 4, 8],
  4: [0, 2, 6, 8],
  5: [0, 2, 4, 6, 8],
  6: [0, 2, 3, 5, 6, 8],
};

const HOME_ENTRY_ARROW: Record<number, { symbol: string; color: LudoColor }> = {
  50: { symbol: '→', color: 'red' },
  11: { symbol: '↓', color: 'green' },
  24: { symbol: '←', color: 'yellow' },
  37: { symbol: '↑', color: 'blue' },
};

const STACK_OFFSETS = [
  { dx: -1.9, dy: -1.4 },
  { dx: 1.9, dy: -1.4 },
  { dx: -1.9, dy: 1.5 },
  { dx: 1.9, dy: 1.5 },
];

function getStartColor(idx: number): LudoColor | null {
  if (idx === START_OFFSET.red) return 'red';
  if (idx === START_OFFSET.green) return 'green';
  if (idx === START_OFFSET.yellow) return 'yellow';
  if (idx === START_OFFSET.blue) return 'blue';
  return null;
}

function WhiteDice({
  value,
  tumbling,
  canRoll,
  onRoll,
}: {
  value: number | null;
  tumbling: boolean;
  canRoll: boolean;
  onRoll: () => void;
}) {
  const spin = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!tumbling) return;
    spin.setValue(0);
    Animated.sequence([
      Animated.timing(spin, { toValue: 1, duration: 420, useNativeDriver: true }),
      Animated.timing(spin, { toValue: 0, duration: 150, useNativeDriver: true }),
    ]).start();
  }, [tumbling, value]);

  const rotate = spin.interpolate({
    inputRange: [0, 0.5, 1],
    outputRange: ['0deg', '-22deg', '18deg'],
  });
  const scale = spin.interpolate({
    inputRange: [0, 0.5, 1],
    outputRange: [1, 1.22, 1],
  });

  const pips = value ? DICE_PIPS[value] ?? [] : [];

  return (
    <Pressable disabled={!canRoll} onPress={onRoll}>
      <Animated.View
        style={[
          styles.whiteDie,
          canRoll && styles.whiteDieReady,
          { transform: [{ rotate }, { scale }] },
        ]}
      >
        {value ? (
          <View style={styles.pipGrid}>
            {Array.from({ length: 9 }).map((_, idx) => (
              <View
                key={idx}
                style={[
                  styles.pipDot,
                  !pips.includes(idx) && { opacity: 0 },
                ]}
              />
            ))}
          </View>
        ) : (
          <Ionicons name="dice" size={22} color="#1E293B" />
        )}
      </Animated.View>
    </Pressable>
  );
}

export function LudoView({ state, playerId, isHost }: Props) {
  const socket = getChaosSocket();
  const { width } = useWindowDimensions();
  const [fullscreen, setFullscreen] = useState(false);
  const [tumbling, setTumbling] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const boardSize = fullscreen
    ? Math.min(width - 12, 460)
    : Math.min(width - 28, 376);

  // Step-by-step animated token hopping across squares (matches web LudoBoard.tsx)
  const [visualProgress, setVisualProgress] = useState<Record<string, number>>(() => {
    const init: Record<string, number> = {};
    for (const p of state.players) {
      for (const t of p.tokens) {
        init[`${p.playerId}-${t.id}`] = t.progress;
      }
    }
    return init;
  });
  const visualRef = useRef(visualProgress);
  visualRef.current = visualProgress;

  useEffect(() => {
    setTumbling(true);
    const id = setTimeout(() => setTumbling(false), 520);
    return () => clearTimeout(id);
  }, [state.rollCount]);

  useEffect(() => {
    const needsAnim = state.players.some((p) =>
      p.tokens.some((t) => (visualRef.current[`${p.playerId}-${t.id}`] ?? t.progress) !== t.progress)
    );
    if (!needsAnim) return;

    const timer = setInterval(() => {
      let changed = false;
      const next = { ...visualRef.current };
      for (const p of state.players) {
        for (const t of p.tokens) {
          const key = `${p.playerId}-${t.id}`;
          const cur = next[key] ?? t.progress;
          if (cur !== t.progress) {
            changed = true;
            if (cur === -1 && t.progress >= 0) {
              next[key] = 0;
            } else if (t.progress === -1) {
              next[key] = -1;
            } else if (cur < t.progress) {
              next[key] = cur + 1;
            } else {
              next[key] = t.progress;
            }
          }
        }
      }
      if (changed) setVisualProgress(next);
      else clearInterval(timer);
    }, 105);
    return () => clearInterval(timer);
  }, [state.players]);

  const isMyTurn = state.activePlayerId === playerId;
  const activePlayer = state.players.find((p) => p.playerId === state.activePlayerId);
  const myLudoPlayer = state.players.find((p) => p.playerId === playerId);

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

  const allTokens: Array<{
    key: string;
    playerId: string;
    color: LudoColor;
    tokenId: number;
    x: number;
    y: number;
    movable: boolean;
  }> = [];

  const cellBuckets = new Map<string, number>();
  for (const pl of state.players) {
    for (const tk of pl.tokens) {
      const key = `${pl.playerId}-${tk.id}`;
      const prog = visualProgress[key] ?? tk.progress;
      const base = getTokenPixelCoord(pl.color, tk.id, prog);
      const bucketKey = `${Math.round(base.x)},${Math.round(base.y)}`;
      const seen = cellBuckets.get(bucketKey) ?? 0;
      cellBuckets.set(bucketKey, seen + 1);
      const offset =
        prog >= 0 && seen > 0
          ? STACK_OFFSETS[seen % STACK_OFFSETS.length]!
          : { dx: 0, dy: 0 };

      allTokens.push({
        key,
        playerId: pl.playerId,
        color: pl.color,
        tokenId: tk.id,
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

  const renderBoard = () => (
    <View style={[styles.boardWrap, { width: boardSize, height: boardSize }]}>
      <Svg width={boardSize} height={boardSize} viewBox={`0 0 ${BOARD_W} ${BOARD_H}`}>
        <Rect x={0} y={0} width={BOARD_W} height={BOARD_H} fill="#F8FAFC" rx={4} />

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

        {MAIN_TRACK_COORDS.map((c, idx) => {
          const rect = getCellRect(c.row, c.col);
          const startCol = getStartColor(idx);
          const isStar = STAR_TRACK_INDICES.has(idx);
          const arrow = HOME_ENTRY_ARROW[idx];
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
              {arrow && !isStar && (
                <SvgText
                  x={rect.x + 5}
                  y={rect.y + 7.2}
                  fontSize={5.8}
                  fontWeight="bold"
                  fill={COLOR_THEME[arrow.color].fill}
                  textAnchor="middle"
                >
                  {arrow.symbol}
                </SvgText>
              )}
            </G>
          );
        })}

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

        <Polygon points="60,60 60,90 75,75" fill={COLOR_THEME.red.fill} />
        <Polygon points="60,60 90,60 75,75" fill={COLOR_THEME.green.fill} />
        <Polygon points="90,60 90,90 75,75" fill={COLOR_THEME.yellow.fill} />
        <Polygon points="60,90 90,90 75,75" fill={COLOR_THEME.blue.fill} />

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
                r={5.9}
                fill="rgba(255, 224, 102, 0.35)"
                stroke="#101014"
                strokeWidth={1.1}
              />
            )}
            <Circle
              cx={tk.x}
              cy={tk.y}
              r={4.2}
              fill={COLOR_THEME[tk.color].fill}
              stroke="#FFFFFF"
              strokeWidth={1.35}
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
  );

  const renderControls = () => (
    <ArcadeCard style={{ width: '100%', gap: 11 }}>
      <View style={styles.turnRow}>
        <View style={{ flex: 1 }}>
          <Text style={styles.turnTitle}>
            {state.phase === 'finished'
              ? '🏆 Match Finished!'
              : isMyTurn
                ? state.phase === 'rolling'
                  ? '🎲 Your Turn — Tap the Dice!'
                  : `♟️ Rolled ${state.diceValue} — Move a Piece!`
                : `${activePlayer?.nickname ?? 'Player'}'s Turn`}
          </Text>
          {state.lastEvent ? (
            <Text style={styles.eventText}>{state.lastEvent}</Text>
          ) : null}
        </View>

        <WhiteDice
          value={state.diceValue}
          tumbling={tumbling}
          canRoll={isMyTurn && state.phase === 'rolling'}
          onRoll={() => emitAction('roll')}
        />
      </View>

      {isMyTurn && state.phase === 'rolling' && (
        <ArcadeButton
          label="🎲 ROLL DICE"
          size="lg"
          fullWidth
          onPress={() => emitAction('roll')}
        />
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
                  Piece #{tid + 1} {tok?.progress === -1 ? '(Deploy)' : ''}
                </Text>
              </Pressable>
            );
          })}
        </View>
      )}

      <View style={{ flexDirection: 'row', gap: 8 }}>
        <ArcadeButton
          label={fullscreen ? 'Exit Fullscreen' : 'Fullscreen Board'}
          variant="secondary"
          size="sm"
          style={{ flex: 1 }}
          onPress={() => setFullscreen((f) => !f)}
        />
        {isHost && state.phase !== 'finished' && !isMyTurn && (
          <ArcadeButton
            label="Skip AFK"
            variant="ghost"
            size="sm"
            onPress={() => emitAction('skip-turn')}
          />
        )}
        {isHost && state.phase === 'finished' && (
          <ArcadeButton
            label="Final Podium →"
            size="sm"
            style={{ flex: 1 }}
            onPress={() => emitAction('finish')}
          />
        )}
      </View>
    </ArcadeCard>
  );

  return (
    <>
      <ScrollView contentContainerStyle={styles.container}>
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

        {renderBoard()}
        {renderControls()}
        {error ? <Text style={styles.errorText}>{error}</Text> : null}
      </ScrollView>

      <Modal
        visible={fullscreen}
        animationType="fade"
        onRequestClose={() => setFullscreen(false)}
      >
        <SafeAreaView style={styles.fsScreen}>
          {renderBoard()}
          <View style={{ width: '100%', paddingHorizontal: 12 }}>
            {renderControls()}
          </View>
        </SafeAreaView>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  container: { padding: 14, gap: 11, alignItems: 'center', paddingBottom: 32 },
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
    backgroundColor: '#19191F',
    borderWidth: 1.5,
    borderBottomWidth: 4,
    borderBottomColor: '#09090C',
  },
  hudName: { color: colors.text, fontSize: 13, fontWeight: '900' },
  hudStats: { fontSize: 11, fontWeight: '900', marginTop: 1 },
  boardWrap: {
    borderRadius: 16,
    overflow: 'hidden',
    borderWidth: 3,
    borderColor: 'rgba(255,255,255,0.2)',
  },
  turnRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  turnTitle: { color: colors.text, fontSize: 15.5, fontWeight: '900' },
  eventText: { color: colors.textSecondary, fontSize: 12, marginTop: 3 },
  whiteDie: {
    width: 48,
    height: 48,
    borderRadius: 13,
    backgroundColor: '#F8FAFC',
    borderWidth: 2,
    borderColor: '#CBD5E1',
    borderBottomWidth: 4,
    borderBottomColor: '#94A3B8',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 6,
  },
  whiteDieReady: {
    borderColor: colors.orange,
    borderBottomColor: '#B8351E',
  },
  pipGrid: {
    width: 30,
    height: 30,
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  pipDot: {
    width: 7,
    height: 7,
    margin: 1.5,
    borderRadius: 4,
    backgroundColor: '#0F172A',
  },
  moveBtnsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  movePieceBtn: {
    flex: 1,
    minWidth: '45%',
    paddingVertical: 12,
    paddingHorizontal: 10,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.35)',
    borderBottomWidth: 4,
    borderBottomColor: 'rgba(0,0,0,0.35)',
    alignItems: 'center',
  },
  movePieceText: { color: '#fff', fontWeight: '900', fontSize: 13 },
  errorText: { color: colors.error, fontSize: 12.5, fontWeight: '800' },
  fsScreen: {
    flex: 1,
    backgroundColor: colors.bg,
    alignItems: 'center',
    justifyContent: 'space-evenly',
  },
});
