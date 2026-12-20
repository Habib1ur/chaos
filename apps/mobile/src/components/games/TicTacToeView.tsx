import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { RoomState, TicTacToeState } from '@chaos/shared';
import { getChaosSocket } from '../../lib/socket';
import { AvatarBadge } from '../AvatarBadge';
import { ArcadeButton, ArcadeCard } from '../arcade/ArcadeUI';
import { colors } from '../../theme/colors';
import { triggerHaptic } from '../../lib/feedback';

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
    triggerHaptic('medium');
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

      {/* 3x3 Tactile Neon Grid */}
      <ArcadeCard style={styles.boardCard}>
        <View style={styles.grid}>
          {state.board.map((cell, idx) => {
            const isWinCell = winSet.has(idx);
            const isLast = state.lastMoveIndex === idx;
            const canTap = isMyTurn && cell === null;

            return (
              <Pressable
                key={idx}
                disabled={!canTap}
                onPress={() => handleMove(idx)}
                style={({ pressed }) => [
                  styles.cell,
                  isWinCell && styles.cellWin,
                  !isWinCell && isLast && styles.cellLast,
                  pressed && canTap && { transform: [{ scale: 0.94 }] },
                ]}
              >
                {cell === 'X' && (
                  <Text
                    style={[
                      styles.symbol,
                      { color: isWinCell ? colors.lime : colors.orange },
                    ]}
                  >
                    ✕
                  </Text>
                )}
                {cell === 'O' && (
                  <Text
                    style={[
                      styles.symbol,
                      { color: isWinCell ? colors.lime : colors.purple },
                    ]}
                  >
                    ○
                  </Text>
                )}
              </Pressable>
            );
          })}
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
  boardCard: { padding: 14 },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    rowGap: 10,
  },
  cell: {
    width: '31.2%',
    aspectRatio: 1,
    borderRadius: 16,
    backgroundColor: '#15151C',
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.12)',
    borderBottomWidth: 4,
    borderBottomColor: '#0A0A0E',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cellLast: {
    backgroundColor: '#21202C',
    borderColor: 'rgba(255,255,255,0.28)',
  },
  cellWin: {
    backgroundColor: 'rgba(197,243,106,0.18)',
    borderColor: colors.lime,
  },
  symbol: {
    fontSize: 48,
    fontWeight: '900',
    lineHeight: 54,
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
