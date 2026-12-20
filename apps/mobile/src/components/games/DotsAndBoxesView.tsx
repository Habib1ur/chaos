import React, { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, G, Line, Rect, Text as SvgText } from 'react-native-svg';
import type { DotsAndBoxesState, RoomState } from '@chaos/shared';
import { getChaosSocket } from '../../lib/socket';
import { AvatarBadge } from '../AvatarBadge';
import { ArcadeCard } from '../arcade/ArcadeUI';
import { colors } from '../../theme/colors';
import { triggerHaptic } from '../../lib/feedback';
import { chaosSound } from '../../lib/sound';

interface Props {
  room: RoomState;
  state: DotsAndBoxesState;
  playerId: string | null;
}

export function DotsAndBoxesView({ room, state, playerId }: Props) {
  const socket = getChaosSocket();
  const [error, setError] = useState<string | null>(null);

  const isMyTurn = state.phase === 'playing' && state.activePlayerId === playerId;
  const n = state.gridSize;
  const pad = 26;
  const step = 72;
  const boardSize = pad * 2 + n * step;

  const drawLine = (kind: 'h' | 'v', index: number) => {
    if (!isMyTurn) return;
    const arr = kind === 'h' ? state.hLines : state.vLines;
    if (arr[index] !== null) return;
    setError(null);
    chaosSound.move();
    socket.emit('game:action', { action: 'draw-line', data: { kind, index } }, (res) => {
      if (res && !res.ok && res.error) {
        triggerHaptic('error');
        setError(res.error);
      }
    });
  };

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <ArcadeCard style={{ gap: 10 }}>
        <View style={styles.playersGrid}>
          {state.turnOrder.map((pid) => {
            const p = room.players.find((pl) => pl.id === pid);
            const active = state.activePlayerId === pid && state.phase === 'playing';
            const col = state.playerColors[pid] ?? colors.orange;
            const count = state.boxCounts[pid] ?? 0;
            return (
              <View
                key={pid}
                style={[
                  styles.playerCard,
                  { borderColor: active ? col : 'rgba(255,255,255,0.1)' },
                ]}
              >
                <AvatarBadge avatarId={p?.avatarId ?? 'fox'} size="sm" />
                <View style={{ flex: 1 }}>
                  <Text style={styles.playerName} numberOfLines={1}>
                    {p?.nickname ?? 'Player'}
                  </Text>
                  <Text style={[styles.playerBoxes, { color: col }]}>■ {count}</Text>
                </View>
              </View>
            );
          })}
        </View>

        <View style={styles.statusWrap}>
          <View
            style={[
              styles.statusPill,
              {
                backgroundColor: isMyTurn
                  ? state.playerColors[playerId ?? ''] ?? colors.orange
                  : '#24242F',
              },
            ]}
          >
            <Text style={[styles.statusText, isMyTurn && { color: '#101014' }]}>
              {isMyTurn ? 'Your Turn — Tap any empty line!' : state.lastActionText}
            </Text>
          </View>
        </View>
      </ArcadeCard>

      <ArcadeCard style={styles.boardCard}>
        <Svg width="100%" height={340} viewBox={`0 0 ${boardSize} ${boardSize}`}>
          {/* Claimed Boxes */}
          {state.boxes.map((owner, idx) => {
            const r = Math.floor(idx / n);
            const c = idx % n;
            const x = pad + c * step;
            const y = pad + r * step;
            const col = owner ? state.playerColors[owner] ?? colors.orange : 'transparent';
            const ownerLetter = owner
              ? (room.players.find((p) => p.id === owner)?.nickname ?? '?').slice(0, 1).toUpperCase()
              : '';
            return (
              <G key={`b-${idx}`}>
                <Rect
                  x={x + 6}
                  y={y + 6}
                  width={step - 12}
                  height={step - 12}
                  rx={10}
                  fill={owner ? `${col}33` : 'rgba(255,255,255,0.03)'}
                  stroke={owner ? `${col}66` : 'none'}
                  strokeWidth={2}
                />
                {owner ? (
                  <SvgText
                    x={x + step / 2}
                    y={y + step / 2 + 8}
                    textAnchor="middle"
                    fill={col}
                    fontSize={22}
                    fontWeight="900"
                  >
                    {ownerLetter}
                  </SvgText>
                ) : null}
              </G>
            );
          })}

          {/* Horizontal Lines */}
          {state.hLines.map((owner, idx) => {
            const r = Math.floor(idx / n);
            const c = idx % n;
            const x1 = pad + c * step;
            const y1 = pad + r * step;
            const x2 = x1 + step;
            const isLast = state.lastMove?.kind === 'h' && state.lastMove.index === idx;
            const col = owner ? state.playerColors[owner] ?? colors.orange : 'rgba(255,255,255,0.16)';
            return (
              <G key={`h-${idx}`}>
                <Line
                  x1={x1 + 6}
                  y1={y1}
                  x2={x2 - 6}
                  y2={y1}
                  stroke={col}
                  strokeWidth={owner ? (isLast ? 10 : 8) : 5}
                  strokeLinecap="round"
                  opacity={owner ? 1 : 0.65}
                />
                <Line
                  x1={x1 + 6}
                  y1={y1}
                  x2={x2 - 6}
                  y2={y1}
                  stroke="rgba(0,0,0,0.001)"
                  strokeWidth={30}
                  onPress={() => drawLine('h', idx)}
                />
              </G>
            );
          })}

          {/* Vertical Lines */}
          {state.vLines.map((owner, idx) => {
            const stride = n + 1;
            const r = Math.floor(idx / stride);
            const c = idx % stride;
            const x1 = pad + c * step;
            const y1 = pad + r * step;
            const y2 = y1 + step;
            const isLast = state.lastMove?.kind === 'v' && state.lastMove.index === idx;
            const col = owner ? state.playerColors[owner] ?? colors.orange : 'rgba(255,255,255,0.16)';
            return (
              <G key={`v-${idx}`}>
                <Line
                  x1={x1}
                  y1={y1 + 6}
                  x2={x1}
                  y2={y2 - 6}
                  stroke={col}
                  strokeWidth={owner ? (isLast ? 10 : 8) : 5}
                  strokeLinecap="round"
                  opacity={owner ? 1 : 0.65}
                />
                <Line
                  x1={x1}
                  y1={y1 + 6}
                  x2={x1}
                  y2={y2 - 6}
                  stroke="rgba(0,0,0,0.001)"
                  strokeWidth={30}
                  onPress={() => drawLine('v', idx)}
                />
              </G>
            );
          })}

          {/* Dots */}
          {Array.from({ length: n + 1 }).map((_, r) =>
            Array.from({ length: n + 1 }).map((__, c) => (
              <Circle
                key={`d-${r}-${c}`}
                cx={pad + c * step}
                cy={pad + r * step}
                r={7}
                fill="#FFFFFF"
                stroke="#101014"
                strokeWidth={2}
              />
            ))
          )}
        </Svg>
      </ArcadeCard>

      {error ? <Text style={styles.errorText}>{error}</Text> : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 14, gap: 12, paddingBottom: 34 },
  playersGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    rowGap: 8,
  },
  playerCard: {
    width: '48.4%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 9,
    borderRadius: 12,
    backgroundColor: '#14141A',
    borderWidth: 2,
  },
  playerName: { color: colors.text, fontSize: 12.5, fontWeight: '800' },
  playerBoxes: { fontSize: 12, fontWeight: '900', marginTop: 1 },
  statusWrap: { alignItems: 'center' },
  statusPill: { borderRadius: 999, paddingHorizontal: 14, paddingVertical: 5 },
  statusText: { color: colors.textSecondary, fontSize: 12, fontWeight: '900' },
  boardCard: { padding: 10, alignItems: 'center' },
  errorText: { color: colors.error, textAlign: 'center', fontSize: 12, fontWeight: '800' },
});
