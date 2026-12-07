import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { GAME_CATALOG, type PartyGameState, type RoomState } from '@chaos/shared';
import { getChaosSocket } from '../../lib/socket';
import { CountdownBadge } from '../CountdownBadge';
import { colors } from '../../theme/colors';
import { triggerHaptic } from '../../lib/feedback';

interface Props {
  room: RoomState;
  state: PartyGameState;
  playerId: string | null;
  isHost: boolean;
}

export function PartyGameView({ room, state, playerId, isHost }: Props) {
  const socket = getChaosSocket();
  const gameMeta = GAME_CATALOG.find((g) => g.id === state.gameId);
  const hasVoted = Boolean(playerId && state.votedPlayerIds.includes(playerId));
  const [pickedId, setPickedId] = useState<string | null>(null);

  // Two Truths & A Lie inputs
  const [tt1, setTt1] = useState('');
  const [tt2, setTt2] = useState('');
  const [tt3, setTt3] = useState('');
  const [lieIdx, setLieIdx] = useState<0 | 1 | 2>(2);

  // Wheel / Custom Polls inputs
  const [wheelText, setWheelText] = useState('Take a sip\nTell a secret\nDo 10 pushups\nText your crush');
  const [pollQ, setPollQ] = useState('');
  const [pollOpts, setPollOpts] = useState('Yes\nNo\nMaybe');

  const voteOption = (optionId: string) => {
    setPickedId(optionId);
    triggerHaptic('medium');
    socket.emit('game:vote', { optionId });
  };

  const submitTwoTruths = () => {
    if (tt1.trim().length < 3 || tt2.trim().length < 3 || tt3.trim().length < 3) return;
    triggerHaptic('success');
    socket.emit('game:submit', {
      statements: [tt1.trim(), tt2.trim(), tt3.trim()],
      lieIndex: lieIdx,
    });
  };

  const submitWheel = () => {
    const items = wheelText
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 12);
    if (items.length < 2) return;
    triggerHaptic('success');
    socket.emit('game:submit', { items });
  };

  const submitPoll = () => {
    const options = pollOpts
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 6);
    if (pollQ.trim().length < 4 || options.length < 2) return;
    triggerHaptic('success');
    socket.emit('game:submit', { question: pollQ.trim(), options });
  };

  const totalVotes = Object.values(state.voteCounts).reduce((a, b) => a + b, 0);
  const isStoryteller = state.storytellerId === playerId;
  const storyteller = room.players.find((p) => p.id === state.storytellerId);

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <View style={styles.topRow}>
        <Text style={styles.roundBadge}>
          {gameMeta?.name ?? state.gameId} • Round {state.round}/{state.totalRounds}
        </Text>
        <CountdownBadge endsAt={state.endsAt} />
      </View>

      <View style={styles.card}>
        <Text style={styles.promptText}>{state.promptText}</Text>
        {state.subText ? <Text style={styles.subText}>{state.subText}</Text> : null}

        {/* Prompt / Setup phase for Two Truths, Random Wheel, Custom Polls */}
        {state.phase === 'prompt' && state.gameId === 'two-truths-lie' && (
          <View style={{ gap: 10 }}>
            {isStoryteller ? (
              <>
                <Text style={styles.subText}>
                  Enter 3 statements and tap which one is the LIE:
                </Text>
                {[
                  { val: tt1, set: setTt1, idx: 0 as const },
                  { val: tt2, set: setTt2, idx: 1 as const },
                  { val: tt3, set: setTt3, idx: 2 as const },
                ].map((item) => (
                  <View key={item.idx} style={styles.ttRow}>
                    <TextInput
                      value={item.val}
                      onChangeText={item.set}
                      placeholder={`Statement #${item.idx + 1}`}
                      placeholderTextColor={colors.textMuted}
                      style={[styles.input, { flex: 1 }]}
                    />
                    <Pressable
                      style={[
                        styles.lieChip,
                        lieIdx === item.idx && styles.lieChipActive,
                      ]}
                      onPress={() => setLieIdx(item.idx)}
                    >
                      <Text style={styles.lieChipText}>
                        {lieIdx === item.idx ? 'LIE' : 'Truth'}
                      </Text>
                    </Pressable>
                  </View>
                ))}
                <Pressable style={styles.primaryBtn} onPress={submitTwoTruths}>
                  <Text style={styles.primaryBtnText}>Lock In Statements →</Text>
                </Pressable>
              </>
            ) : (
              <Text style={styles.waitNote}>
                Waiting for {storyteller?.nickname ?? 'the storyteller'} to write 2 truths & 1 lie…
              </Text>
            )}
          </View>
        )}

        {state.phase === 'prompt' && state.gameId === 'random-wheel' && isHost && (
          <View style={{ gap: 10 }}>
            <Text style={styles.subText}>Wheel slices (one per line):</Text>
            <TextInput
              value={wheelText}
              onChangeText={setWheelText}
              multiline
              style={[styles.input, { minHeight: 90 }]}
            />
            <Pressable style={styles.primaryBtn} onPress={submitWheel}>
              <Text style={styles.primaryBtnText}>🎡 Spin the Wheel!</Text>
            </Pressable>
          </View>
        )}

        {state.phase === 'prompt' && state.gameId === 'custom-polls' && isHost && (
          <View style={{ gap: 10 }}>
            <TextInput
              value={pollQ}
              onChangeText={setPollQ}
              placeholder="Ask the room anything…"
              placeholderTextColor={colors.textMuted}
              style={styles.input}
            />
            <TextInput
              value={pollOpts}
              onChangeText={setPollOpts}
              multiline
              placeholder="Options (one per line)"
              placeholderTextColor={colors.textMuted}
              style={[styles.input, { minHeight: 80 }]}
            />
            <Pressable style={styles.primaryBtn} onPress={submitPoll}>
              <Text style={styles.primaryBtnText}>Launch Live Poll →</Text>
            </Pressable>
          </View>
        )}

        {/* Voting & Reveal Options */}
        {(state.phase === 'voting' || state.phase === 'reveal') && (
          <View style={styles.optionsList}>
            {state.options.map((opt, idx) => {
              const count = state.voteCounts[opt.id] ?? 0;
              const pct = totalVotes > 0 ? Math.round((count / totalVotes) * 100) : 0;
              const isWinner =
                state.winnerOptionId === opt.id ||
                state.correctOptionId === opt.id ||
                state.wheelWinnerIndex === idx;
              const selected = pickedId === opt.id;

              return (
                <Pressable
                  key={opt.id}
                  disabled={state.phase !== 'voting' || hasVoted}
                  style={[
                    styles.optCard,
                    selected && styles.optSelected,
                    state.phase === 'reveal' && isWinner && styles.optWinner,
                  ]}
                  onPress={() => voteOption(opt.id)}
                >
                  <View style={styles.optRow}>
                    <Text style={styles.optLabel}>
                      {state.phase === 'reveal' && isWinner ? '🏆 ' : ''}
                      {opt.label}
                    </Text>
                    {state.phase === 'reveal' && (
                      <Text style={styles.optPct}>
                        {count} ({pct}%)
                      </Text>
                    )}
                  </View>
                  {state.phase === 'reveal' && (
                    <View style={styles.barTrack}>
                      <View style={[styles.barFill, { width: `${pct}%` }]} />
                    </View>
                  )}
                </Pressable>
              );
            })}
          </View>
        )}

        {state.phase === 'voting' && (
          <Text style={styles.voteMeta}>
            {state.votedPlayerIds.length} / {room.players.length} voted
          </Text>
        )}

        {isHost && state.phase === 'voting' && (
          <Pressable
            style={styles.secondaryBtn}
            onPress={() => socket.emit('game:action', { action: 'reveal' })}
          >
            <Text style={styles.secondaryBtnText}>Reveal Results →</Text>
          </Pressable>
        )}

        {isHost && state.phase === 'reveal' && (
          <Pressable
            style={styles.primaryBtn}
            onPress={() => socket.emit('game:action', { action: 'next-round' })}
          >
            <Text style={styles.primaryBtnText}>Next Round →</Text>
          </Pressable>
        )}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 14, paddingBottom: 32 },
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  roundBadge: {
    color: colors.orange,
    fontSize: 12,
    fontWeight: '800',
    backgroundColor: colors.surface,
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 999,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 14,
  },
  promptText: {
    color: colors.text,
    fontSize: 20,
    fontWeight: '900',
    lineHeight: 27,
  },
  subText: { color: colors.textSecondary, fontSize: 13 },
  ttRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  input: {
    backgroundColor: colors.bgSecondary,
    color: colors.text,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 11,
    borderWidth: 1,
    borderColor: colors.border,
    fontSize: 14,
    textAlignVertical: 'top',
  },
  lieChip: {
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: colors.surfaceSecondary,
  },
  lieChipActive: { backgroundColor: colors.error },
  lieChipText: { color: '#fff', fontWeight: '800', fontSize: 12 },
  optionsList: { gap: 10 },
  optCard: {
    backgroundColor: colors.bgSecondary,
    padding: 14,
    borderRadius: 13,
    borderWidth: 1.5,
    borderColor: colors.border,
    gap: 8,
  },
  optSelected: { borderColor: colors.orange },
  optWinner: {
    borderColor: colors.lime,
    backgroundColor: 'rgba(197, 243, 106, 0.13)',
  },
  optRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  optLabel: { color: colors.text, fontSize: 15, fontWeight: '800', flex: 1 },
  optPct: { color: colors.lime, fontSize: 13, fontWeight: '900' },
  barTrack: {
    height: 6,
    borderRadius: 3,
    backgroundColor: colors.surfaceSecondary,
    overflow: 'hidden',
  },
  barFill: {
    height: '100%',
    backgroundColor: colors.orange,
  },
  voteMeta: { color: colors.textSecondary, fontSize: 12, textAlign: 'center' },
  waitNote: { color: colors.textSecondary, fontSize: 13 },
  primaryBtn: {
    backgroundColor: colors.orange,
    paddingVertical: 14,
    borderRadius: 12,
    alignItems: 'center',
  },
  primaryBtnText: { color: '#fff', fontWeight: '900', fontSize: 14 },
  secondaryBtn: {
    backgroundColor: colors.surfaceSecondary,
    paddingVertical: 12,
    borderRadius: 12,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.border,
  },
  secondaryBtnText: { color: colors.text, fontWeight: '800', fontSize: 13 },
});
