import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { HangmanState, RoomState } from '@chaos/shared';
import { getChaosSocket } from '../../lib/socket';
import { ArcadeButton, ArcadeCard } from '../arcade/ArcadeUI';
import { colors } from '../../theme/colors';
import { chaosSound } from '../../lib/sound';
import { triggerHaptic } from '../../lib/feedback';

const ALPHA = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');

export function HangmanView({
  room,
  state,
  playerId,
  isHost,
}: {
  room: RoomState;
  state: HangmanState;
  playerId: string | null;
  isHost: boolean;
}) {
  const socket = getChaosSocket();
  const isMyTurn =
    state.phase === 'playing' &&
    (state.turnOrder.length <= 1 || state.activePlayerId === playerId);
  const activeName =
    room.players.find((p) => p.id === state.activePlayerId)?.nickname ?? 'Player';

  const guess = (letter: string) => {
    if (!isMyTurn || state.guessedLetters.includes(letter)) return;
    chaosSound.click();
    triggerHaptic('light', false);
    socket.emit('game:action', { action: 'guess', data: { letter } });
  };

  const letters = state.revealedWord ? state.revealedWord.split('') : state.maskedWord;

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <ArcadeCard style={{ gap: 12, alignItems: 'center' }}>
        <View style={styles.metaRow}>
          <Text style={styles.meta}>R{state.round}</Text>
          <Text style={[styles.meta, { color: colors.purple }]}>{state.category.toUpperCase()}</Text>
          <Text style={[styles.meta, { color: state.wrongCount >= 4 ? colors.error : colors.lime }]}>
            {state.maxWrong - state.wrongCount} LEFT
          </Text>
        </View>

        <View style={styles.livesRow}>
          {Array.from({ length: state.maxWrong }, (_, i) => (
            <View
              key={i}
              style={[
                styles.lifeBar,
                { backgroundColor: i < state.wrongCount ? colors.error : colors.lime },
              ]}
            />
          ))}
        </View>

        <View style={styles.wordRow}>
          {letters.map((ch, i) => (
            <View
              key={i}
              style={[
                styles.letterBox,
                ch !== '_' && { borderColor: state.isLoss ? colors.error : colors.lime },
              ]}
            >
              <Text style={[styles.letterText, ch !== '_' && { color: state.isLoss ? colors.error : colors.lime }]}>
                {ch === '_' ? '' : ch}
              </Text>
            </View>
          ))}
        </View>

        <Text style={styles.status}>
          {isMyTurn ? 'Your Turn — Pick a Letter!' : state.phase === 'playing' ? `${activeName}'s Turn` : state.lastActionText}
        </Text>
      </ArcadeCard>

      {state.phase === 'playing' && (
        <ArcadeCard style={styles.kbCard}>
          <View style={styles.kbGrid}>
            {ALPHA.map((ch) => {
              const used = state.guessedLetters.includes(ch);
              const wrong = state.wrongLetters.includes(ch);
              return (
                <Pressable
                  key={ch}
                  disabled={!isMyTurn || used}
                  onPress={() => guess(ch)}
                  style={[
                    styles.key,
                    wrong && styles.keyWrong,
                    used && !wrong && styles.keyHit,
                  ]}
                >
                  <Text style={styles.keyText}>{ch}</Text>
                </Pressable>
              );
            })}
          </View>
        </ArcadeCard>
      )}

      {state.phase === 'round-over' && (isHost || state.turnOrder.includes(playerId ?? '')) && (
        <ArcadeButton label="Next Word →" fullWidth onPress={() => socket.emit('game:action', { action: 'next-round' })} />
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 12, gap: 12, paddingBottom: 34 },
  metaRow: { width: '100%', flexDirection: 'row', justifyContent: 'space-between' },
  meta: { color: colors.textMuted, fontSize: 10, fontWeight: '900' },
  livesRow: { flexDirection: 'row', gap: 6 },
  lifeBar: { width: 28, height: 8, borderRadius: 99 },
  wordRow: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 6, paddingVertical: 8 },
  letterBox: {
    width: 34,
    height: 42,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.16)',
    backgroundColor: '#121218',
    alignItems: 'center',
    justifyContent: 'center',
  },
  letterText: { color: colors.text, fontSize: 19, fontWeight: '900' },
  status: { color: colors.textSecondary, fontSize: 12, fontWeight: '800' },
  kbCard: { padding: 10, backgroundColor: '#0F0F14' },
  kbGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 6 },
  key: {
    width: '12.6%',
    aspectRatio: 1,
    borderRadius: 10,
    backgroundColor: '#1A1A24',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  keyHit: { backgroundColor: 'rgba(197,243,106,0.2)', borderColor: colors.lime },
  keyWrong: { backgroundColor: 'rgba(239,68,68,0.18)', borderColor: colors.error, opacity: 0.6 },
  keyText: { color: colors.text, fontSize: 13, fontWeight: '900' },
});
