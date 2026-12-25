import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { Connect4State, RoomState } from '@chaos/shared';
import { getChaosSocket } from '../../lib/socket';
import { AvatarBadge } from '../AvatarBadge';
import { ArcadeButton, ArcadeCard } from '../arcade/ArcadeUI';
import { colors } from '../../theme/colors';
import { chaosSound } from '../../lib/sound';
import { triggerHaptic } from '../../lib/feedback';

export function Connect4View({
  room,
  state,
  playerId,
  isHost,
}: {
  room: RoomState;
  state: Connect4State;
  playerId: string | null;
  isHost: boolean;
}) {
  const socket = getChaosSocket();
  const p1 = room.players.find((p) => p.id === state.player1Id);
  const p2 = room.players.find((p) => p.id === state.player2Id);
  const isMyTurn = state.phase === 'playing' && state.currentTurnPlayerId === playerId;
  const winSet = new Set(state.winningCells ?? []);

  const drop = (col: number) => {
    if (!isMyTurn) return;
    chaosSound.move();
    triggerHaptic('medium', false);
    socket.emit('game:action', { action: 'drop', data: { col } });
  };

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <ArcadeCard style={{ gap: 10 }}>
        <View style={styles.metaRow}>
          <Text style={styles.meta}>R{state.round}</Text>
          <Text style={[styles.meta, { color: colors.lime }]}>FIRST TO {state.targetWins}</Text>
          <Text style={styles.meta}>{state.draws}D</Text>
        </View>
        <View style={styles.playersRow}>
          {[
            { p: p1, id: state.player1Id, color: colors.orange },
            { p: p2, id: state.player2Id, color: colors.lime },
          ].map(({ p, id, color }) => {
            const active = state.currentTurnPlayerId === id && state.phase === 'playing';
            return (
              <View
                key={id}
                style={[
                  styles.pBox,
                  { borderColor: active ? color : 'rgba(255,255,255,0.1)', backgroundColor: active ? `${color}22` : '#14141A' },
                ]}
              >
                <AvatarBadge avatarId={p?.avatarId ?? 'fox'} size="sm" />
                <View style={{ flex: 1 }}>
                  <Text style={styles.pName} numberOfLines={1}>{p?.nickname ?? 'Player'}</Text>
                  <Text style={[styles.pWin, { color }]}>{state.wins[id] ?? 0}W</Text>
                </View>
              </View>
            );
          })}
        </View>
        <View style={styles.pill}>
          <Text style={styles.pillText}>{isMyTurn ? 'Your Turn — Drop a Disc!' : state.lastActionText}</Text>
        </View>
      </ArcadeCard>

      <ArcadeCard style={styles.boardCard}>
        <View style={styles.grid}>
          {state.board.map((cell, idx) => {
            const col = idx % state.cols;
            const isWin = winSet.has(idx);
            return (
              <Pressable key={idx} disabled={!isMyTurn} onPress={() => drop(col)} style={styles.slot}>
                {cell !== null ? (
                  <View
                    style={[
                      styles.disc,
                      { backgroundColor: cell === 1 ? colors.orange : colors.lime },
                      isWin && styles.winDisc,
                    ]}
                  />
                ) : null}
              </Pressable>
            );
          })}
        </View>
      </ArcadeCard>

      {state.phase === 'round-over' && (isHost || playerId === state.player1Id || playerId === state.player2Id) && (
        <ArcadeButton label="Next Round →" fullWidth onPress={() => socket.emit('game:action', { action: 'next-round' })} />
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 12, gap: 12, paddingBottom: 34 },
  metaRow: { flexDirection: 'row', justifyContent: 'space-between' },
  meta: { color: colors.textMuted, fontSize: 10, fontWeight: '900' },
  playersRow: { flexDirection: 'row', gap: 8 },
  pBox: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, padding: 8, borderRadius: 12, borderWidth: 2 },
  pName: { color: colors.text, fontSize: 12, fontWeight: '800' },
  pWin: { fontSize: 11, fontWeight: '900' },
  pill: { alignItems: 'center', paddingVertical: 5, borderRadius: 99, backgroundColor: '#24242F' },
  pillText: { color: colors.text, fontSize: 12, fontWeight: '800' },
  boardCard: { padding: 10, backgroundColor: '#101320' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 6 },
  slot: {
    width: '13.2%',
    aspectRatio: 1,
    borderRadius: 99,
    backgroundColor: '#090B12',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  disc: { width: '82%', height: '82%', borderRadius: 99 },
  winDisc: { borderWidth: 2.5, borderColor: '#FFFFFF' },
});
