import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { BattleshipState, RoomState } from '@chaos/shared';
import { getChaosSocket } from '../../lib/socket';
import { ArcadeCard } from '../arcade/ArcadeUI';
import { colors } from '../../theme/colors';
import { chaosSound } from '../../lib/sound';
import { triggerHaptic } from '../../lib/feedback';

export function BattleshipView({
  room,
  state,
  playerId,
}: {
  room: RoomState;
  state: BattleshipState;
  playerId: string | null;
}) {
  const socket = getChaosSocket();
  const isParticipant = playerId === state.player1Id || playerId === state.player2Id;
  const isMyTurn = state.phase === 'playing' && state.activePlayerId === playerId;
  const myShots = playerId ? state.shotsByPlayer[playerId] ?? {} : {};
  const enemyId = playerId === state.player1Id ? state.player2Id : state.player1Id;
  const enemyName = room.players.find((p) => p.id === enemyId)?.nickname ?? 'Enemy';

  const fire = (cell: number) => {
    if (!isMyTurn || myShots[cell]) return;
    chaosSound.move();
    triggerHaptic('medium', false);
    socket.emit('game:action', { action: 'fire', data: { cell } });
  };

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <ArcadeCard style={{ gap: 8, alignItems: 'center' }}>
        <Text style={styles.meta}>
          TARGET: {state.shipsRemaining[playerId ?? ''] ?? 4} SHIPS LEFT
        </Text>
        <Text style={styles.status}>
          {isMyTurn ? `Fire at ${enemyName}'s Fleet!` : state.lastActionText}
        </Text>
      </ArcadeCard>

      <ArcadeCard style={styles.boardCard}>
        <View style={styles.grid}>
          {Array.from({ length: state.size * state.size }, (_, cell) => {
            const st = myShots[cell];
            const canFire = isParticipant && isMyTurn && !st;
            return (
              <Pressable
                key={cell}
                disabled={!canFire}
                onPress={() => fire(cell)}
                style={[
                  styles.cell,
                  st === 'sunk' && styles.sunk,
                  st === 'hit' && styles.hit,
                  st === 'miss' && styles.miss,
                ]}
              >
                <Text style={styles.mark}>
                  {st === 'sunk' ? '💀' : st === 'hit' ? '🔥' : st === 'miss' ? '•' : ''}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </ArcadeCard>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 12, gap: 12, paddingBottom: 34 },
  meta: { color: '#38BDF8', fontSize: 11, fontWeight: '900', letterSpacing: 0.7 },
  status: { color: colors.text, fontSize: 12.5, fontWeight: '800', textAlign: 'center' },
  boardCard: { padding: 8, backgroundColor: '#0B1520' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 4 },
  cell: {
    width: '11.6%',
    aspectRatio: 1,
    borderRadius: 6,
    backgroundColor: '#112233',
    borderWidth: 1,
    borderColor: 'rgba(56,189,248,0.25)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  hit: { backgroundColor: 'rgba(255,101,72,0.45)', borderColor: colors.orange },
  sunk: { backgroundColor: 'rgba(220,38,38,0.55)', borderColor: '#F87171' },
  miss: { backgroundColor: 'rgba(14,116,144,0.28)', borderColor: 'rgba(56,189,248,0.2)' },
  mark: { fontSize: 14, color: '#BAE6FD', fontWeight: '900' },
});
