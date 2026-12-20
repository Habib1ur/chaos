import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, G, Line, Rect } from 'react-native-svg';
import type { RoomState, TicTacToeState } from '@chaos/shared';
import { getChaosSocket } from '../../lib/socket';
import { AvatarBadge } from '../AvatarBadge';
import { ArcadeButton, ArcadeCard } from '../arcade/ArcadeUI';
import { colors } from '../../theme/colors';
import { triggerHaptic } from '../../lib/feedback';
import { chaosSound } from '../../lib/sound';

interface Props {
  room: RoomState;
  state: TicTacToeState;
  playerId: string | null;
  isHost: boolean;
}

export function TicTacToeView({ room, state, playerId, isHost }: Props) {
  const socket = getChaosSocket();
  const [error, setError] = useState<string | null>(null);

  const playerX = room.players.find((p) => p.id === state.playerXId);
  const playerO = room.players.find((p) => p.id === state.playerOId);
  const isMyTurn = state.phase === 'playing' && state.currentTurnPlayerId === playerId;
  const isParticipant = playerId === state.playerXId || playerId === state.playerOId;
  const mySymbol: 'X' | 'O' | null =
    playerId === state.playerXId ? 'X' : playerId === state.playerOId ? 'O' : null;

  const winSet = new Set(state.winningLine ?? []);
  const xWins = state.wins[state.playerXId] ?? 0;
  const oWins = state.wins[state.playerOId] ?? 0;

  const handleMove = (index: number) => {
    if (!isMyTurn || state.board[index] !== null) return;
    setError(null);
    chaosSound.move();
    socket.emit('game:action', { action: 'move', data: { index } }, (res) => {
      if (res && !res.ok && res.error) {
        triggerHaptic('error');
        setError(res.error);
      }
    });
  };

  const handleNextRound = () => {
    setError(null);
    triggerHaptic('light');
    socket.emit('game:action', { action: 'next-round' }, (res) => {
      if (res && !res.ok && res.error) setError(res.error);
    });
  };

  return (
    <ScrollView contentContainerStyle={styles.container}>
      {/* Scoreboard */}
      <ArcadeCard style={{ gap: 10 }}>
        <View style={styles.metaRow}>
          <Text style={styles.metaText}>ROUND {state.round}</Text>
          <Text style={[styles.metaText, { color: colors.lime }]}>
            FIRST TO {state.targetWins}
          </Text>
          <Text style={styles.metaText}>{state.draws} DRAWS</Text>
        </View>

        <View style={styles.playersRow}>
          <View
            style={[
              styles.playerBox,
              state.currentTurnPlayerId === state.playerXId &&
                state.phase === 'playing' &&
                styles.playerBoxXActive,
            ]}
          >
            <AvatarBadge avatarId={playerX?.avatarId ?? 'fox'} size="sm" />
            <View style={{ flex: 1 }}>
              <Text style={styles.playerName} numberOfLines={1}>
                {playerX?.nickname ?? 'Player X'}
              </Text>
              <Text style={[styles.playerScore, { color: colors.orange }]}>
                ✕ · {xWins}
              </Text>
            </View>
          </View>

          <View
            style={[
              styles.playerBox,
              state.currentTurnPlayerId === state.playerOId &&
                state.phase === 'playing' &&
                styles.playerBoxOActive,
            ]}
          >
            <AvatarBadge avatarId={playerO?.avatarId ?? 'tiger'} size="sm" />
            <View style={{ flex: 1 }}>
              <Text style={styles.playerName} numberOfLines={1}>
                {playerO?.nickname ?? 'Player O'}
              </Text>
              <Text style={[styles.playerScore, { color: colors.purple }]}>
                ○ · {oWins}
              </Text>
            </View>
          </View>
        </View>

        <View style={styles.statusWrap}>
          <View
            style={[
              styles.statusPill,
              state.phase === 'round-over'
                ? { backgroundColor: colors.lime }
                : isMyTurn
                  ? { backgroundColor: colors.orange }
                  : { backgroundColor: '#24242F' },
            ]}
          >
            <Text
              style={[
                styles.statusText,
                (state.phase === 'round-over' || isMyTurn) && { color: '#101014' },
              ]}
            >
              {state.phase === 'playing' && isMyTurn
                ? `Your Turn (${mySymbol === 'X' ? '✕' : '○'})!`
                : state.lastActionText}
            </Text>
          </View>
        </View>
      </ArcadeCard>

      {/* 3x3 Open Neon Hash Grid */}
      <ArcadeCard style={styles.boardCard}>
        <View style={styles.boardWrap}>
          <Svg
            viewBox="0 0 300 300"
            width="100%"
            height="100%"
            style={StyleSheet.absoluteFill}
          >
            {/* Open # Hash Grid Lines (no outer border) */}
            <G strokeLinecap="round">
              {[
                { x1: 100, y1: 6, x2: 100, y2: 294 },
                { x1: 200, y1: 6, x2: 200, y2: 294 },
                { x1: 6, y1: 100, x2: 294, y2: 100 },
                { x1: 6, y1: 200, x2: 294, y2: 200 },
              ].map((ln, i) => (
                <G key={i}>
                  <Line {...ln} stroke={colors.purple} strokeWidth={12} opacity={0.18} />
                  <Line {...ln} stroke={colors.purple} strokeWidth={6} opacity={0.42} />
                  <Line {...ln} stroke="#F3ECFF" strokeWidth={2.4} />
                </G>
              ))}
            </G>

            {/* Subtle highlight on last move */}
            {state.lastMoveIndex !== null && state.winningLine === null && (() => {
              const col = state.lastMoveIndex % 3;
              const row = Math.floor(state.lastMoveIndex / 3);
              return (
                <Rect
                  x={col * 100 + 8}
                  y={row * 100 + 8}
                  width={84}
                  height={84}
                  rx={12}
                  fill="#FFFFFF"
                  opacity={0.04}
                />
              );
            })()}

            {/* Marks (Crisp Neon-Tube X and O) */}
            {state.board.map((cell, idx) => {
              if (!cell) return null;
              const col = idx % 3;
              const row = Math.floor(idx / 3);
              const cx = col * 100 + 50;
              const cy = row * 100 + 50;
              const isWin = winSet.has(idx);
              const d = 26;

              if (cell === 'X') {
                const haloColor = isWin ? colors.lime : colors.orange;
                const coreColor = isWin ? '#F7FFE6' : '#FFF1ED';
                return (
                  <G key={idx} strokeLinecap="round">
                    <Line x1={cx - d} y1={cy - d} x2={cx + d} y2={cy + d} stroke={haloColor} strokeWidth={16} opacity={0.18} />
                    <Line x1={cx + d} y1={cy - d} x2={cx - d} y2={cy + d} stroke={haloColor} strokeWidth={16} opacity={0.18} />
                    <Line x1={cx - d} y1={cy - d} x2={cx + d} y2={cy + d} stroke={haloColor} strokeWidth={8.5} opacity={0.62} />
                    <Line x1={cx + d} y1={cy - d} x2={cx - d} y2={cy + d} stroke={haloColor} strokeWidth={8.5} opacity={0.62} />
                    <Line x1={cx - d} y1={cy - d} x2={cx + d} y2={cy + d} stroke={coreColor} strokeWidth={3} />
                    <Line x1={cx + d} y1={cy - d} x2={cx - d} y2={cy + d} stroke={coreColor} strokeWidth={3} />
                  </G>
                );
              }

              const haloColor = isWin ? colors.lime : colors.purple;
              const coreColor = isWin ? '#F7FFE6' : '#F3ECFF';
              return (
                <G key={idx}>
                  <Circle cx={cx} cy={cy} r={28} fill="none" stroke={haloColor} strokeWidth={16} opacity={0.18} />
                  <Circle cx={cx} cy={cy} r={28} fill="none" stroke={haloColor} strokeWidth={8.5} opacity={0.62} />
                  <Circle cx={cx} cy={cy} r={28} fill="none" stroke={coreColor} strokeWidth={3} />
                </G>
              );
            })}

            {/* Continuous Winning Strike-Through Beam */}
            {state.winningLine && state.winningLine.length === 3 && (() => {
              const first = state.winningLine[0];
              const last = state.winningLine[2];
              const x1 = (first % 3) * 100 + 50;
              const y1 = Math.floor(first / 3) * 100 + 50;
              const x2 = (last % 3) * 100 + 50;
              const y2 = Math.floor(last / 3) * 100 + 50;
              const dx = x2 - x1;
              const dy = y2 - y1;
              const len = Math.hypot(dx, dy) || 1;
              const ext = 34;
              const sx = x1 - (dx / len) * ext;
              const sy = y1 - (dy / len) * ext;
              const ex = x2 + (dx / len) * ext;
              const ey = y2 + (dy / len) * ext;
              const mx = (x1 + x2) / 2;
              const my = (y1 + y2) / 2;

              return (
                <G strokeLinecap="round">
                  <Line x1={sx} y1={sy} x2={ex} y2={ey} stroke={colors.lime} strokeWidth={22} opacity={0.22} />
                  <Line x1={sx} y1={sy} x2={ex} y2={ey} stroke={colors.lime} strokeWidth={10} opacity={0.78} />
                  <Line x1={sx} y1={sy} x2={ex} y2={ey} stroke="#F8FFE6" strokeWidth={3.6} />
                  <Circle cx={mx} cy={my} r={8} fill={colors.lime} opacity={0.45} />
                  <Circle cx={mx} cy={my} r={4.5} fill="#F8FFE6" opacity={0.95} />
                </G>
              );
            })()}
          </Svg>

          {/* Invisible 3x3 Hit Grid */}
          <View style={styles.hitGrid}>
            {state.board.map((cell, idx) => {
              const canTap = isMyTurn && cell === null;
              return (
                <Pressable
                  key={idx}
                  disabled={!canTap}
                  onPress={() => handleMove(idx)}
                  style={styles.hitCell}
                />
              );
            })}
          </View>
        </View>
      </ArcadeCard>

      {state.phase === 'round-over' && (isHost || isParticipant) && (
        <ArcadeButton
          label={
            state.queuePlayerIds.length > 0 ? 'Next Challenger →' : 'Next Round →'
          }
          fullWidth
          onPress={handleNextRound}
        />
      )}

      {state.queuePlayerIds.length > 0 && (
        <ArcadeCard style={styles.queueRow}>
          <Text style={styles.metaText}>QUEUE:</Text>
          <Text style={styles.queueText} numberOfLines={1}>
            {state.queuePlayerIds
              .map((id) => room.players.find((p) => p.id === id)?.nickname ?? 'Player')
              .join(' · ')}
          </Text>
        </ArcadeCard>
      )}

      {error ? <Text style={styles.errorText}>{error}</Text> : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 14, gap: 14, paddingBottom: 34 },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  metaText: {
    color: colors.textMuted,
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 0.8,
  },
  playersRow: { flexDirection: 'row', gap: 10 },
  playerBox: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 10,
    borderRadius: 14,
    backgroundColor: '#14141A',
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.1)',
  },
  playerBoxXActive: {
    borderColor: colors.orange,
    backgroundColor: 'rgba(255,101,72,0.14)',
  },
  playerBoxOActive: {
    borderColor: colors.purple,
    backgroundColor: 'rgba(131,84,245,0.14)',
  },
  playerName: { color: colors.text, fontSize: 13, fontWeight: '800' },
  playerScore: { fontSize: 12, fontWeight: '900', marginTop: 1 },
  statusWrap: { alignItems: 'center' },
  statusPill: {
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 5,
  },
  statusText: { color: colors.textSecondary, fontSize: 12, fontWeight: '900' },
  boardCard: { padding: 16, backgroundColor: '#0F0F14' },
  boardWrap: {
    width: '100%',
    maxWidth: 340,
    aspectRatio: 1,
    alignSelf: 'center',
    position: 'relative',
  },
  hitGrid: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  hitCell: {
    width: '33.3333%',
    height: '33.3333%',
  },
  queueRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 10,
  },
  queueText: { color: colors.text, fontSize: 12.5, fontWeight: '800', flex: 1 },
  errorText: { color: colors.error, textAlign: 'center', fontSize: 12, fontWeight: '800' },
});
