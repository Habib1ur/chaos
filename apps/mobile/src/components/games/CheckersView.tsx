import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { CheckersState, RoomState } from '@chaos/shared';
import { getChaosSocket } from '../../lib/socket';
import { ArcadeButton, ArcadeCard } from '../arcade/ArcadeUI';
import { colors } from '../../theme/colors';
import { chaosSound } from '../../lib/sound';
import { triggerHaptic } from '../../lib/feedback';

export function CheckersView({
  room,
  state,
  playerId,
  isHost,
}: {
  room: RoomState;
  state: CheckersState;
  playerId: string | null;
  isHost: boolean;
}) {
  const socket = getChaosSocket();
  const [selected, setSelected] = useState<number | null>(null);
  const myColor: 'r' | 'b' | null =
    playerId === state.redPlayerId ? 'r' : playerId === state.blackPlayerId ? 'b' : null;
  const isMyTurn = state.phase === 'playing' && state.currentTurnPlayerId === playerId;
  const flipped = myColor === 'b';

  const targets = useMemo(
    () =>
      selected === null
        ? new Set<number>()
        : new Set(state.legalMoves.filter((m) => m.from === selected).map((m) => m.to)),
    [selected, state.legalMoves]
  );
  const validFrom = useMemo(() => new Set(state.legalMoves.map((m) => m.from)), [state.legalMoves]);

  const onSq = (sq: number) => {
    if (!isMyTurn) return;
    if (selected !== null && targets.has(sq)) {
      chaosSound.move();
      triggerHaptic('medium', false);
      socket.emit('game:action', { action: 'move', data: { from: selected, to: sq } });
      setSelected(null);
      return;
    }
    if (validFrom.has(sq)) {
      triggerHaptic('light');
      setSelected(sq);
    } else {
      setSelected(null);
    }
  };

  const redName = room.players.find((p) => p.id === state.redPlayerId)?.nickname ?? 'Red';
  const blackName = room.players.find((p) => p.id === state.blackPlayerId)?.nickname ?? 'Black';
  const indices = Array.from({ length: 64 }, (_, i) => (flipped ? 63 - i : i));

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <ArcadeCard style={{ gap: 8 }}>
        <View style={styles.metaRow}>
          <Text style={[styles.meta, { color: colors.orange }]}>● {redName}: {state.redCount}</Text>
          <Text style={styles.meta}>R{state.round}</Text>
          <Text style={[styles.meta, { color: colors.purple }]}>● {blackName}: {state.blackCount}</Text>
        </View>
        <Text style={styles.status}>{isMyTurn ? 'Your Turn!' : state.lastActionText}</Text>
      </ArcadeCard>

      <ArcadeCard style={styles.boardCard}>
        <View style={styles.board}>
          {indices.map((sq) => {
            const r = Math.floor(sq / 8);
            const c = sq % 8;
            const dark = (r + c) % 2 === 1;
            const p = state.board[sq];
            const isTarget = targets.has(sq);
            const isSel = selected === sq;
            const isRed = p === 'r' || p === 'R';
            const isKing = p === 'R' || p === 'B';

            return (
              <Pressable
                key={sq}
                onPress={() => onSq(sq)}
                style={[
                  styles.sq,
                  { backgroundColor: isSel ? 'rgba(255,101,72,0.45)' : dark ? '#1D1B28' : '#312E42' },
                ]}
              >
                {isTarget && <View style={styles.dot} />}
                {p && (
                  <View style={[styles.piece, isRed ? styles.pieceRed : styles.pieceBlack]}>
                    {isKing ? <Text style={styles.crown}>👑</Text> : null}
                  </View>
                )}
              </Pressable>
            );
          })}
        </View>
      </ArcadeCard>

      {state.phase === 'round-over' && (isHost || myColor !== null) && (
        <ArcadeButton label="Next Round →" fullWidth onPress={() => socket.emit('game:action', { action: 'next-round' })} />
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 12, gap: 12, paddingBottom: 34 },
  metaRow: { flexDirection: 'row', justifyContent: 'space-between' },
  meta: { color: colors.textMuted, fontSize: 11, fontWeight: '900' },
  status: { color: colors.text, fontSize: 12, fontWeight: '800', textAlign: 'center' },
  boardCard: { padding: 6, backgroundColor: '#0F0F14' },
  board: { width: '100%', aspectRatio: 1, flexDirection: 'row', flexWrap: 'wrap', borderRadius: 10, overflow: 'hidden' },
  sq: { width: '12.5%', height: '12.5%', alignItems: 'center', justifyContent: 'center' },
  dot: { width: 12, height: 12, borderRadius: 99, backgroundColor: colors.lime },
  piece: { width: '74%', height: '74%', borderRadius: 99, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  pieceRed: { backgroundColor: '#FF6548', borderColor: '#FFD3CA' },
  pieceBlack: { backgroundColor: '#8354F5', borderColor: '#DFD2FF' },
  crown: { fontSize: 11 },
});
