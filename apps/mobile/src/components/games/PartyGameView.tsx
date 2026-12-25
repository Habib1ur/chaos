import React, { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { GAME_CATALOG, type PartyGameState, type RoomState } from '@chaos/shared';
import { ArcadeBadge, ArcadeButton, ArcadeCard } from '../arcade/ArcadeUI';
import { CountdownTimer } from '../arcade/CountdownTimer';
import { SpinningWheel } from './SpinningWheel';
import { getChaosSocket } from '../../lib/socket';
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

  useEffect(() => {
    setPickedId(null);
  }, [state.round]);

  const [tt1, setTt1] = useState('');
  const [tt2, setTt2] = useState('');
  const [tt3, setTt3] = useState('');
  const [lieIdx, setLieIdx] = useState<0 | 1 | 2>(2);

  const [wheelText, setWheelText] = useState(() =>
    room.players.length >= 2
      ? room.players.map((p) => p.nickname).join('\n')
      : 'Take a sip\nTell a secret\nDo 10 pushups\nText your crush'
  );
  const [pollQ, setPollQ] = useState('');
  const [pollOpts, setPollOpts] = useState('Option A\nOption B\nOption C');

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
  const myAward = playerId && state.roundPoints ? state.roundPoints[playerId] : null;

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <View style={styles.topRow}>
        <ArcadeBadge
          label={`${gameMeta?.name ?? state.gameId} • R${state.round}/${state.totalRounds}`}
          color={colors.orange}
          bg="rgba(255,101,72,0.16)"
        />
      </View>

      <CountdownTimer endsAt={state.endsAt} totalSeconds={room.settings.timerSeconds || 45} />

      <ArcadeCard style={{ gap: 14 }}>
        <Text style={styles.promptText}>{state.promptText}</Text>
        {state.subText ? <Text style={styles.subText}>{state.subText}</Text> : null}

        {myAward && myAward.points > 0 && (
          <View style={styles.awardPill}>
            <Text style={styles.awardText}>
              ⚡ +{myAward.points} pts {myAward.label ? `• ${myAward.label}` : ''}
            </Text>
          </View>
        )}

        {/* Two Truths & A Lie Setup */}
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
                <ArcadeButton
                  label="Lock In Statements →"
                  fullWidth
                  onPress={submitTwoTruths}
                />
              </>
            ) : (
              <Text style={styles.waitNote}>
                Waiting for {storyteller?.nickname ?? 'the storyteller'} to write 2 truths &amp; 1 lie…
              </Text>
            )}
          </View>
        )}

        {/* Random Wheel Setup */}
        {state.phase === 'prompt' && state.gameId === 'random-wheel' && (
          isHost ? (
            <View style={{ gap: 10 }}>
              <Text style={styles.subText}>Wheel slices (one per line, 2–12):</Text>
              <TextInput
                value={wheelText}
                onChangeText={setWheelText}
                multiline
                style={[styles.input, { minHeight: 100 }]}
              />
              <ArcadeButton
                label="🎡 Spin the Wheel!"
                fullWidth
                onPress={submitWheel}
              />
            </View>
          ) : (
            <Text style={styles.waitNote}>Host is loading the wheel of fate…</Text>
          )
        )}

        {/* Custom Polls Setup */}
        {state.phase === 'prompt' && state.gameId === 'custom-polls' && (
          isHost ? (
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
                style={[styles.input, { minHeight: 84 }]}
              />
              <ArcadeButton
                label="Launch Live Poll →"
                fullWidth
                onPress={submitPoll}
              />
            </View>
          ) : (
            <Text style={styles.waitNote}>Host is creating a custom poll…</Text>
          )
        )}

        {/* Animated Spinning Wheel Reveal */}
        {state.gameId === 'random-wheel' && state.phase === 'reveal' ? (
          <SpinningWheel
            options={state.options}
            winnerIndex={state.wheelWinnerIndex}
          />
        ) : (
          (state.phase === 'voting' || state.phase === 'reveal') && (
            <View style={styles.optionsList}>
              {state.options.map((opt, idx) => {
                const count = state.voteCounts[opt.id] ?? 0;
                const pct = totalVotes > 0 ? Math.round((count / totalVotes) * 100) : 0;
                const isWinner =
                  state.winnerOptionId === opt.id ||
                  state.correctOptionId === opt.id;
                const selected = pickedId === opt.id;
                const isWyr = state.gameId === 'would-you-rather';
                const wyrAccent =
                  isWyr && idx === 0
                    ? 'rgba(255,101,72,0.16)'
                    : isWyr && idx === 1
                      ? 'rgba(155,114,255,0.16)'
                      : '#15151B';

                return (
                  <Pressable
                    key={opt.id}
                    disabled={state.phase !== 'voting' || hasVoted}
                    style={[
                      styles.optCard,
                      { backgroundColor: wyrAccent },
                      isWyr && idx === 0 && { borderColor: 'rgba(255,101,72,0.45)' },
                      isWyr && idx === 1 && { borderColor: 'rgba(155,114,255,0.45)' },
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
                        <View
                          style={[
                            styles.barFill,
                            {
                              width: `${pct}%`,
                              backgroundColor: isWinner ? colors.lime : colors.orange,
                            },
                          ]}
                        />
                      </View>
                    )}
                  </Pressable>
                );
              })}
            </View>
          )
        )}

        {state.phase === 'voting' && (
          <Text style={styles.voteMeta}>
            {state.votedPlayerIds.length} / {room.players.length} locked in
          </Text>
        )}

        {isHost && state.phase === 'voting' && (
          <ArcadeButton
            label="Reveal Results →"
            variant="secondary"
            fullWidth
            onPress={() => socket.emit('game:action', { action: 'reveal' })}
          />
        )}

        {isHost && state.phase === 'reveal' && (
          <ArcadeButton
            label="Next Round →"
            fullWidth
            onPress={() => socket.emit('game:action', { action: 'next-round' })}
          />
        )}
      </ArcadeCard>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 15, gap: 12, paddingBottom: 32 },
  topRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  promptText: { color: colors.text, fontSize: 21, fontWeight: '900', lineHeight: 28 },
  subText: { color: colors.textSecondary, fontSize: 13 },
  awardPill: {
    alignSelf: 'flex-start',
    backgroundColor: 'rgba(197,243,106,0.16)',
    borderWidth: 1,
    borderColor: colors.lime,
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: 999,
  },
  awardText: { color: colors.lime, fontSize: 12, fontWeight: '900' },
  ttRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  input: {
    backgroundColor: '#131318',
    color: colors.text,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 11,
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.12)',
    fontSize: 14,
    textAlignVertical: 'top',
  },
  lieChip: {
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: '#22212A',
  },
  lieChipActive: { backgroundColor: colors.error },
  lieChipText: { color: '#fff', fontWeight: '900', fontSize: 12 },
  optionsList: { gap: 10 },
  optCard: {
    padding: 14,
    borderRadius: 14,
    borderWidth: 2,
    borderColor: colors.border,
    borderBottomWidth: 5,
    borderBottomColor: '#09090C',
    gap: 8,
  },
  optSelected: { borderColor: colors.orange },
  optWinner: {
    borderColor: colors.lime,
    backgroundColor: 'rgba(197, 243, 106, 0.14)',
  },
  optRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  optLabel: { color: colors.text, fontSize: 15.5, fontWeight: '900', flex: 1 },
  optPct: { color: colors.lime, fontSize: 13, fontWeight: '900' },
  barTrack: {
    height: 7,
    borderRadius: 4,
    backgroundColor: '#101014',
    overflow: 'hidden',
  },
  barFill: { height: '100%' },
  voteMeta: { color: colors.textSecondary, fontSize: 12, textAlign: 'center', fontWeight: '700' },
  waitNote: { color: colors.textSecondary, fontSize: 13 },
});
