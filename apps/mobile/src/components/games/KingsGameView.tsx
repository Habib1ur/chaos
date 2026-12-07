import React, { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import type { KingsGameState, KingsPrivateState, RoomState } from '@chaos/shared';
import { getChaosSocket } from '../../lib/socket';
import { CountdownBadge } from '../CountdownBadge';
import { colors } from '../../theme/colors';
import { triggerHaptic } from '../../lib/feedback';

interface Props {
  room: RoomState;
  state: KingsGameState;
  priv: KingsPrivateState | null;
  playerId: string | null;
  isHost: boolean;
}

interface DraftOrder {
  type: 'truth' | 'dare';
  text: string;
}

export function KingsGameView({ state, priv, playerId, isHost }: Props) {
  const socket = getChaosSocket();
  const isKing = Boolean(priv?.isKing || state.kingPlayerId === playerId);
  const canControl = isKing || isHost;

  const [coupText, setCoupText] = useState('');
  const [drafts, setDrafts] = useState<Record<number, DraftOrder>>({});
  const [error, setError] = useState<string | null>(null);

  const targetNumbers =
    priv?.draftSlots?.map((s) => s.number) ??
    state.numberSlots.map((s) => s.number).filter((n) => n !== priv?.myNumber);

  useEffect(() => {
    if (state.phase === 'king-assigning' && targetNumbers.length > 0) {
      setDrafts((prev) => {
        const next = { ...prev };
        for (const num of targetNumbers) {
          if (!next[num]) {
            next[num] = { type: 'dare', text: '' };
          }
        }
        return next;
      });
    }
  }, [state.phase, targetNumbers.join(',')]);

  const emitAction = (action: string, data?: unknown) => {
    triggerHaptic('medium');
    setError(null);
    socket.emit('game:action', { action, data }, (res) => {
      if (res && !res.ok && res.error) setError(res.error);
    });
  };

  const submitCoupDare = () => {
    setError(null);
    socket.emit('game:submit', { text: coupText.trim() }, (res) => {
      if (res?.ok) {
        triggerHaptic('success');
        setCoupText('');
      } else {
        setError(res?.error || 'Failed to seal dare.');
      }
    });
  };

  const submitAssignments = () => {
    setError(null);
    const assignments = targetNumbers.map((num) => ({
      targetNumber: num,
      type: drafts[num]?.type ?? 'dare',
      level: 'funny' as const,
      isStarPick: false,
      text: (drafts[num]?.text ?? '').trim(),
    }));

    const incomplete = assignments.find((a) => a.text.length < 4);
    if (incomplete) {
      setError(`Write at least 4 characters for Player #${incomplete.targetNumber}.`);
      return;
    }

    socket.emit('game:submit', { assignments }, (res) => {
      if (res?.ok) {
        triggerHaptic('success');
      } else {
        setError(res?.error || 'Could not lock in royal orders.');
      }
    });
  };

  const currentReveal = state.revealedAssignments[state.currentRevealIndex];

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <View style={styles.topRow}>
        <Text style={styles.roundPill}>
          Round {state.round} / {state.totalRounds}
        </Text>
        {priv && (
          <View style={styles.secretBadge}>
            <Text style={styles.secretBadgeText}>
              {isKing ? '👑 YOU ARE THE KING' : `🎭 Secret #${priv.myNumber}`}
            </Text>
          </View>
        )}
        <CountdownBadge endsAt={state.endsAt} />
      </View>

      {state.phase === 'coup-dares' && (
        <View style={styles.card}>
          <Text style={styles.title}>🗡️ Secret Twist Dare for the Future King</Text>
          <Text style={styles.sub}>
            Before the King is crowned, everyone seals a secret dare that the King might have to perform at the end of the round!
          </Text>

          {priv?.hasSubmittedCoupDare ||
          (playerId && state.coupDaresSubmittedPlayerIds.includes(playerId)) ? (
            <Text style={styles.successNote}>
              ✓ Your secret dare is sealed! ({state.coupDaresSubmittedPlayerIds.length} sealed)
            </Text>
          ) : (
            <>
              <TextInput
                value={coupText}
                onChangeText={setCoupText}
                placeholder="Write a dare for whoever becomes King (or leave blank for random)…"
                placeholderTextColor={colors.textMuted}
                multiline
                style={styles.input}
              />
              <Pressable style={styles.primaryBtn} onPress={submitCoupDare}>
                <Text style={styles.primaryBtnText}>Seal Secret Dare</Text>
              </Pressable>
            </>
          )}

          {isHost && (
            <Pressable
              style={styles.secondaryBtn}
              onPress={() => emitAction('start-king-selection')}
            >
              <Text style={styles.secondaryBtnText}>Crown the King Now →</Text>
            </Pressable>
          )}
        </View>
      )}

      {(state.phase === 'shuffling' || state.phase === 'king-announced') && (
        <View style={styles.card}>
          <Text style={styles.crownEmoji}>👑</Text>
          <Text style={styles.title}>
            {state.phase === 'shuffling'
              ? 'Shuffling Secret Numbers…'
              : `${state.kingPlayerName ?? 'The King'} Has Been Crowned!`}
          </Text>
          <Text style={styles.sub}>
            Nobody knows who holds which number—not even the King.
          </Text>
          {canControl && (
            <Pressable
              style={styles.primaryBtn}
              onPress={() =>
                emitAction(
                  state.phase === 'shuffling' ? 'skip-shuffle' : 'advance-to-assign'
                )
              }
            >
              <Text style={styles.primaryBtnText}>
                {state.phase === 'shuffling' ? 'Reveal King →' : 'Write Royal Decrees →'}
              </Text>
            </Pressable>
          )}
        </View>
      )}

      {state.phase === 'king-assigning' && (
        <View style={styles.card}>
          {isKing ? (
            <>
              <Text style={styles.title}>👑 Write Your Secret Royal Orders</Text>
              <Text style={styles.sub}>
                Assign a Truth or Dare to each mysterious player number below.
              </Text>
              {targetNumbers.map((num) => {
                const item = drafts[num] ?? { type: 'dare', text: '' };
                return (
                  <View key={num} style={styles.draftCard}>
                    <View style={styles.draftHeader}>
                      <Text style={styles.draftNum}>Subject #{num}</Text>
                      <View style={styles.typeToggleRow}>
                        {(['truth', 'dare'] as const).map((t) => (
                          <Pressable
                            key={t}
                            style={[
                              styles.typeChip,
                              item.type === t && styles.typeChipActive,
                            ]}
                            onPress={() =>
                              setDrafts((d) => ({
                                ...d,
                                [num]: { ...item, type: t },
                              }))
                            }
                          >
                            <Text
                              style={[
                                styles.typeChipText,
                                item.type === t && styles.typeChipTextActive,
                              ]}
                            >
                              {t.toUpperCase()}
                            </Text>
                          </Pressable>
                        ))}
                      </View>
                    </View>
                    <TextInput
                      value={item.text}
                      onChangeText={(txt) =>
                        setDrafts((d) => ({
                          ...d,
                          [num]: { ...item, text: txt },
                        }))
                      }
                      placeholder={`Write ${item.type} for #${num}…`}
                      placeholderTextColor={colors.textMuted}
                      style={styles.smallInput}
                    />
                  </View>
                );
              })}

              <Pressable style={styles.primaryBtn} onPress={submitAssignments}>
                <Text style={styles.primaryBtnText}>Lock In Royal Decrees →</Text>
              </Pressable>
            </>
          ) : (
            <View style={{ alignItems: 'center', gap: 8, paddingVertical: 14 }}>
              <Text style={styles.crownEmoji}>📜</Text>
              <Text style={styles.title}>
                King {state.kingPlayerName} is writing secret orders…
              </Text>
              <Text style={styles.sub}>
                Your secret number is #{priv?.myNumber ?? '?'}. Pray for mercy.
              </Text>
            </View>
          )}
        </View>
      )}

      {state.phase === 'revealing' && currentReveal && (
        <View style={styles.card}>
          <Text style={styles.kicker}>
            DECREE {state.currentRevealIndex + 1} OF {state.totalAssignmentsNeeded}
          </Text>
          <Text style={styles.title}>
            Subject #{currentReveal.targetNumber} — {currentReveal.type.toUpperCase()}
          </Text>
          <View style={styles.orderBox}>
            <Text style={styles.orderText}>{currentReveal.text}</Text>
          </View>

          {!currentReveal.unmasked ? (
            canControl ? (
              <Pressable
                style={styles.primaryBtn}
                onPress={() => emitAction('unmask-current')}
              >
                <Text style={styles.primaryBtnText}>
                  🎭 Unmask Subject #{currentReveal.targetNumber}!
                </Text>
              </Pressable>
            ) : (
              <Text style={styles.sub}>Waiting for the King to unmask #{currentReveal.targetNumber}…</Text>
            )
          ) : (
            <View style={styles.unmaskedBox}>
              <Text style={styles.unmaskedName}>
                🎯 Subject #{currentReveal.targetNumber} is {currentReveal.targetPlayerName}!
              </Text>

              {currentReveal.status === 'pending' ? (
                (canControl || currentReveal.targetPlayerId === playerId) && (
                  <View style={styles.rowBtns}>
                    <Pressable
                      style={styles.limeBtn}
                      onPress={() =>
                        emitAction('resolve-assignment', { outcome: 'completed' })
                      }
                    >
                      <Text style={styles.limeBtnText}>✓ Completed</Text>
                    </Pressable>
                    <Pressable
                      style={styles.secondaryBtn}
                      onPress={() =>
                        emitAction('resolve-assignment', { outcome: 'skipped' })
                      }
                    >
                      <Text style={styles.secondaryBtnText}>Skipped</Text>
                    </Pressable>
                  </View>
                )
              ) : (
                <View style={{ gap: 10 }}>
                  <Text style={styles.successNote}>
                    Outcome: {currentReveal.status.toUpperCase()}
                  </Text>
                  {canControl && (
                    <Pressable
                      style={styles.primaryBtn}
                      onPress={() => emitAction('reveal-next')}
                    >
                      <Text style={styles.primaryBtnText}>Next Decree →</Text>
                    </Pressable>
                  )}
                </View>
              )}
            </View>
          )}
        </View>
      )}

      {state.phase === 'king-twist' && state.kingTwist && (
        <View style={styles.card}>
          <Text style={styles.kicker}>⚡ ROYAL PLOT TWIST</Text>
          <Text style={styles.title}>
            King {state.kingPlayerName} Must Face a Subject's Dare!
          </Text>
          <Text style={styles.sub}>Sealed by {state.kingTwist.decreedByName}:</Text>
          <View style={styles.orderBox}>
            <Text style={styles.orderText}>{state.kingTwist.text}</Text>
          </View>

          {state.kingTwist.status === 'pending' ? (
            canControl && (
              <View style={styles.rowBtns}>
                <Pressable
                  style={styles.limeBtn}
                  onPress={() =>
                    emitAction('resolve-king-twist', { outcome: 'completed' })
                  }
                >
                  <Text style={styles.limeBtnText}>King Completed (+25)</Text>
                </Pressable>
                <Pressable
                  style={styles.secondaryBtn}
                  onPress={() =>
                    emitAction('resolve-king-twist', { outcome: 'skipped' })
                  }
                >
                  <Text style={styles.secondaryBtnText}>Skipped</Text>
                </Pressable>
              </View>
            )
          ) : isHost ? (
            <Pressable
              style={styles.primaryBtn}
              onPress={() => emitAction('next-round')}
            >
              <Text style={styles.primaryBtnText}>Next Round →</Text>
            </Pressable>
          ) : (
            <Text style={styles.sub}>Waiting for host to advance…</Text>
          )}
        </View>
      )}

      {error ? <Text style={styles.errorText}>{error}</Text> : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 14, paddingBottom: 32 },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 8,
  },
  roundPill: {
    color: colors.textSecondary,
    fontSize: 12,
    fontWeight: '800',
    backgroundColor: colors.surface,
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: 999,
  },
  secretBadge: {
    backgroundColor: 'rgba(155, 114, 255, 0.2)',
    borderWidth: 1,
    borderColor: colors.purple,
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: 999,
  },
  secretBadgeText: {
    color: colors.lime,
    fontSize: 12,
    fontWeight: '900',
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 12,
  },
  crownEmoji: { fontSize: 38, textAlign: 'center' },
  kicker: {
    color: colors.orange,
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 1.2,
  },
  title: {
    color: colors.text,
    fontSize: 19,
    fontWeight: '900',
  },
  sub: {
    color: colors.textSecondary,
    fontSize: 13,
    lineHeight: 18,
  },
  input: {
    backgroundColor: colors.bgSecondary,
    color: colors.text,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    minHeight: 70,
    textAlignVertical: 'top',
  },
  smallInput: {
    backgroundColor: colors.surface,
    color: colors.text,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
    fontSize: 14,
  },
  draftCard: {
    backgroundColor: colors.bgSecondary,
    padding: 12,
    borderRadius: 13,
    gap: 8,
    borderWidth: 1,
    borderColor: colors.border,
  },
  draftHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  draftNum: { color: colors.lime, fontWeight: '900', fontSize: 15 },
  typeToggleRow: { flexDirection: 'row', gap: 6 },
  typeChip: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
    backgroundColor: colors.surfaceSecondary,
  },
  typeChipActive: { backgroundColor: colors.orange },
  typeChipText: { color: colors.textSecondary, fontSize: 11, fontWeight: '800' },
  typeChipTextActive: { color: '#fff' },
  orderBox: {
    backgroundColor: colors.bgSecondary,
    padding: 16,
    borderRadius: 14,
  },
  orderText: {
    color: colors.text,
    fontSize: 18,
    fontWeight: '800',
    lineHeight: 25,
  },
  unmaskedBox: { gap: 12 },
  unmaskedName: {
    color: colors.lime,
    fontSize: 17,
    fontWeight: '900',
  },
  rowBtns: { flexDirection: 'row', gap: 10 },
  primaryBtn: {
    backgroundColor: colors.orange,
    paddingVertical: 14,
    borderRadius: 12,
    alignItems: 'center',
  },
  primaryBtnText: { color: '#fff', fontWeight: '900', fontSize: 14 },
  limeBtn: {
    flex: 1,
    backgroundColor: colors.lime,
    paddingVertical: 13,
    borderRadius: 12,
    alignItems: 'center',
  },
  limeBtnText: { color: '#101014', fontWeight: '900', fontSize: 14 },
  secondaryBtn: {
    flex: 1,
    backgroundColor: colors.surfaceSecondary,
    paddingVertical: 13,
    borderRadius: 12,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.border,
  },
  secondaryBtnText: { color: colors.text, fontWeight: '800', fontSize: 13 },
  successNote: { color: colors.lime, fontWeight: '800', fontSize: 14 },
  errorText: { color: colors.error, fontWeight: '700', fontSize: 13, textAlign: 'center' },
});
