import React, { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import type { ImposterPrivateState, ImposterState, RoomState } from '@chaos/shared';
import { ArcadeBadge, ArcadeButton, ArcadeCard } from '../arcade/ArcadeUI';
import { ConfettiBurst } from '../arcade/ConfettiBurst';
import { CountdownTimer } from '../arcade/CountdownTimer';
import { AvatarBadge } from '../AvatarBadge';
import { getChaosSocket } from '../../lib/socket';
import { colors } from '../../theme/colors';
import { triggerHaptic } from '../../lib/feedback';

interface Props {
  room: RoomState;
  state: ImposterState;
  priv: ImposterPrivateState | null;
  playerId: string | null;
  isHost: boolean;
}

export function ImposterView({ room, state, priv, playerId, isHost }: Props) {
  const socket = getChaosSocket();
  const [cardFlipped, setCardFlipped] = useState(true);
  const [peekOpen, setPeekOpen] = useState(false);
  const [clueText, setClueText] = useState('');
  const [selectedVoteId, setSelectedVoteId] = useState<string | null>(null);
  const [finalGuessText, setFinalGuessText] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setSelectedVoteId(null);
    setPeekOpen(false);
    setCardFlipped(true);
  }, [state.phase, state.round]);

  const isMyClueTurn = state.currentTurnPlayerId === playerId;
  const activeSpeaker = room.players.find((p) => p.id === state.currentTurnPlayerId);
  const hasVoted = Boolean(
    priv?.hasVoted || (playerId && state.votedPlayerIds.includes(playerId))
  );
  const isEliminated = Boolean(
    priv?.isEliminated || (playerId && state.eliminatedPlayerIds.includes(playerId))
  );

  const emitAction = (action: string, data?: unknown) => {
    setError(null);
    socket.emit('game:action', { action, data }, (res) => {
      if (res && !res.ok && res.error) setError(res.error);
    });
  };

  const submitClue = () => {
    if (!clueText.trim()) return;
    setError(null);
    socket.emit('game:submit', { clue: clueText.trim() }, (res) => {
      if (res?.ok) {
        triggerHaptic('success');
        setClueText('');
      } else {
        setError(res?.error || 'Could not submit clue.');
      }
    });
  };

  const submitVote = () => {
    if (!selectedVoteId) return;
    setError(null);
    socket.emit('game:vote', { targetPlayerId: selectedVoteId }, (res) => {
      if (res?.ok) {
        triggerHaptic('success');
      } else {
        setError(res?.error || 'Vote failed.');
      }
    });
  };

  const submitFinalGuess = () => {
    if (!finalGuessText.trim()) return;
    setError(null);
    socket.emit(
      'game:action',
      { action: 'final-guess', data: { guess: finalGuessText.trim() } },
      (res) => {
        if (res?.ok) {
          triggerHaptic('success');
          setFinalGuessText('');
        } else {
          setError(res?.error || 'Could not submit guess.');
        }
      }
    );
  };

  const votableIds =
    state.phase === 'REVOTE_PHASE' && state.tiedPlayerIds.length > 0
      ? state.tiedPlayerIds
      : state.activePlayerIds;

  const clueRoundsList = Array.from({ length: state.round }, (_, i) => i + 1);

  return (
    <View style={{ flex: 1 }}>
      {state.phase === 'RESULTS_PHASE' && <ConfettiBurst trigger />}

      <ScrollView contentContainerStyle={styles.container}>
        <View style={styles.topRow}>
          <ArcadeBadge
            label={`${state.categoryLabel} • R${state.round}/${state.totalClueRounds}`}
            color={colors.purple}
          />
          {priv &&
            state.phase !== 'ROLE_ASSIGNMENT' &&
            state.phase !== 'RESULTS_PHASE' && (
              <Pressable
                style={[
                  styles.peekPill,
                  peekOpen &&
                    (priv.role === 'imposter'
                      ? styles.peekImposter
                      : styles.peekInnocent),
                ]}
                onPress={() => {
                  triggerHaptic('light');
                  setPeekOpen((p) => !p);
                }}
              >
                <Text style={styles.peekText}>
                  {peekOpen
                    ? priv.role === 'imposter'
                      ? '🕵️ IMPOSTER (No Word)'
                      : `🔑 "${priv.secretWord ?? '???'}"`
                    : '👁️ Tap to Peek Role'}
                </Text>
              </Pressable>
            )}
        </View>

        <CountdownTimer
          endsAt={state.endsAt}
          totalSeconds={
            state.phase === 'CLUE_PHASE'
              ? room.settings.imposterSettings?.clueDurationSeconds ?? 30
              : state.phase === 'DISCUSSION_PHASE'
                ? room.settings.imposterSettings?.discussionDurationSeconds ?? 60
                : state.phase === 'VOTING_PHASE'
                  ? room.settings.imposterSettings?.votingDurationSeconds ?? 30
                  : 35
          }
        />

        {isEliminated && state.phase !== 'RESULTS_PHASE' && (
          <View style={styles.elimWarning}>
            <Text style={styles.elimWarningText}>
              👻 You were ejected! Stay quiet so you don&apos;t spoil the secret word.
            </Text>
          </View>
        )}

        {/* PHASE 1: ROLE ASSIGNMENT */}
        {state.phase === 'ROLE_ASSIGNMENT' && (
          <ArcadeCard style={{ gap: 13 }}>
            <Text style={styles.title}>Memorize Your Secret Identity</Text>
            <Text style={styles.sub}>
              Tap your dossier card to flip/hide it from prying eyes nearby!
            </Text>

            {priv && (
              <Pressable
                style={[
                  styles.secretDossier,
                  cardFlipped
                    ? priv.role === 'imposter'
                      ? styles.dossierImposter
                      : styles.dossierInnocent
                    : styles.dossierCovered,
                ]}
                onPress={() => {
                  triggerHaptic('light');
                  setCardFlipped((f) => !f);
                }}
              >
                {cardFlipped ? (
                  <>
                    <Text style={styles.dossierEmoji}>
                      {priv.role === 'imposter' ? '🕵️‍♂️' : '🔑'}
                    </Text>
                    <Text
                      style={[
                        styles.dossierRole,
                        {
                          color:
                            priv.role === 'imposter' ? colors.error : colors.lime,
                        },
                      ]}
                    >
                      {priv.role === 'imposter'
                        ? 'YOU ARE THE IMPOSTER'
                        : 'YOU ARE INNOCENT'}
                    </Text>
                    <Text style={styles.dossierWord}>
                      {priv.role === 'imposter'
                        ? `Category: ${state.categoryLabel} — Blend in!`
                        : `Secret Word: ${priv.secretWord ?? '???'}`}
                    </Text>
                    <Text style={styles.tapHint}>(Tap to conceal card)</Text>
                  </>
                ) : (
                  <>
                    <Text style={styles.dossierEmoji}>🔒</Text>
                    <Text style={styles.dossierWord}>TOP SECRET DOSSIER</Text>
                    <Text style={styles.tapHint}>(Tap to reveal)</Text>
                  </>
                )}
              </Pressable>
            )}

            {priv?.confirmed ||
            (playerId && state.confirmedPlayerIds.includes(playerId)) ? (
              <Text style={styles.doneText}>
                ✓ Locked in ({state.confirmedPlayerIds.length}/
                {state.activePlayerIds.length} ready)
              </Text>
            ) : (
              <ArcadeButton
                label="I Memorized My Role →"
                size="lg"
                fullWidth
                onPress={() => emitAction('confirm-role')}
              />
            )}
          </ArcadeCard>
        )}

        {/* PHASE 2: CLUE PHASE */}
        {state.phase === 'CLUE_PHASE' && (
          <ArcadeCard style={{ gap: 12 }}>
            <Text style={styles.title}>
              {isMyClueTurn
                ? '🎤 Your Turn! Drop a One-Word Clue'
                : `Waiting for ${activeSpeaker?.nickname ?? 'player'}'s clue…`}
            </Text>

            {/* Numbered Turn Order Strip */}
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ gap: 6 }}
            >
              {state.turnOrder.map((pid, idx) => {
                const pl = room.players.find((p) => p.id === pid);
                if (!pl) return null;
                const current = idx === state.currentTurnIndex;
                const done = idx < state.currentTurnIndex;
                return (
                  <View
                    key={pid}
                    style={[
                      styles.turnChip,
                      current && styles.turnChipActive,
                      done && { opacity: 0.55 },
                    ]}
                  >
                    <Text style={styles.turnChipText}>
                      {idx + 1}. {pl.nickname}
                    </Text>
                  </View>
                );
              })}
            </ScrollView>

            {isMyClueTurn && !isEliminated && (
              state.clueMode === 'voice' ? (
                <ArcadeButton
                  label="Done Speaking Clue →"
                  variant="lime"
                  fullWidth
                  onPress={() => emitAction('finish-clue-turn')}
                />
              ) : (
                <View style={styles.clueInputRow}>
                  <TextInput
                    value={clueText}
                    onChangeText={setClueText}
                    onSubmitEditing={submitClue}
                    placeholder="Type 1 subtle clue…"
                    placeholderTextColor={colors.textMuted}
                    maxLength={48}
                    style={styles.input}
                  />
                  <ArcadeButton label="Send" onPress={submitClue} />
                </View>
              )
            )}

            {isHost && state.clueMode === 'voice' && !isMyClueTurn && (
              <ArcadeButton
                label="Host: Advance Speaker →"
                variant="secondary"
                size="sm"
                onPress={() => emitAction('finish-clue-turn')}
              />
            )}
          </ArcadeCard>
        )}

        {/* PHASE 3: DISCUSSION */}
        {state.phase === 'DISCUSSION_PHASE' && (
          <ArcadeCard style={{ gap: 12 }}>
            <Text style={styles.title}>🗣️ Interrogation &amp; Debate!</Text>
            <Text style={styles.sub}>
              Inspect every clue below and expose who&apos;s faking it before the vote opens!
            </Text>
            {isHost && (
              <ArcadeButton
                label="Open Secret Voting Now →"
                fullWidth
                onPress={() => emitAction('proceed-to-vote')}
              />
            )}
          </ArcadeCard>
        )}

        {/* PHASE 4: VOTING & REVOTE */}
        {(state.phase === 'VOTING_PHASE' || state.phase === 'REVOTE_PHASE') && (
          <ArcadeCard style={{ gap: 12 }}>
            <Text style={styles.title}>
              {state.phase === 'REVOTE_PHASE'
                ? '⚖️ Tiebreaker Revote!'
                : '🗳️ Vote Out the Imposter'}
            </Text>
            {isEliminated ? (
              <Text style={styles.sub}>Spectating live vote…</Text>
            ) : hasVoted ? (
              <Text style={styles.doneText}>
                ✓ Secret ballot cast ({state.votedPlayerIds.length}/
                {state.activePlayerIds.length})
              </Text>
            ) : (
              <>
                <View style={{ gap: 8 }}>
                  {votableIds
                    .filter((id) => id !== playerId)
                    .map((id) => {
                      const pl = room.players.find((p) => p.id === id);
                      if (!pl) return null;
                      const active = selectedVoteId === id;
                      return (
                        <Pressable
                          key={id}
                          style={[styles.suspectRow, active && styles.suspectActive]}
                          onPress={() => {
                            triggerHaptic('light');
                            setSelectedVoteId(id);
                          }}
                        >
                          <AvatarBadge avatarId={pl.avatarId} size="sm" />
                          <Text style={styles.suspectName}>{pl.nickname}</Text>
                          {active && (
                            <Text style={styles.targetTag}>SUSPECT 🎯</Text>
                          )}
                        </Pressable>
                      );
                    })}
                </View>
                <ArcadeButton
                  label="Lock In Vote"
                  disabled={!selectedVoteId}
                  fullWidth
                  onPress={submitVote}
                />
              </>
            )}
          </ArcadeCard>
        )}

        {/* PHASE 5: ELIMINATION */}
        {state.phase === 'ELIMINATION_PHASE' && (
          <ArcadeCard style={{ gap: 10, alignItems: 'center', paddingVertical: 18 }}>
            {state.lastElimination ? (
              <>
                <AvatarBadge avatarId={state.lastElimination.avatarId} size="lg" />
                <Text style={styles.title}>
                  🚨 {state.lastElimination.nickname} Was Ejected!
                </Text>
                {state.lastElimination.wasImposter !== null && (
                  <Text
                    style={[
                      styles.roleRevealText,
                      {
                        color: state.lastElimination.wasImposter
                          ? colors.lime
                          : colors.error,
                      },
                    ]}
                  >
                    {state.lastElimination.wasImposter
                      ? '🎯 Direct Hit — They WERE an Imposter!'
                      : '😱 Innocent Casualty!'}
                  </Text>
                )}
              </>
            ) : (
              <Text style={styles.title}>⚖️ Deadlocked Vote — Nobody Ejected!</Text>
            )}
          </ArcadeCard>
        )}

        {/* PHASE 6: FINAL GUESS */}
        {state.phase === 'FINAL_GUESS_PHASE' && (
          <ArcadeCard accentBorder={colors.error} style={{ gap: 12 }}>
            <Text style={styles.title}>🎯 Imposter&apos;s Last-Second Shot!</Text>
            {state.finalGuessPlayerId === playerId ? (
              <>
                <Text style={styles.sub}>
                  You were caught! Guess the exact secret word right now to steal the victory:
                </Text>
                <View style={styles.clueInputRow}>
                  <TextInput
                    value={finalGuessText}
                    onChangeText={setFinalGuessText}
                    placeholder="Type the secret word…"
                    placeholderTextColor={colors.textMuted}
                    maxLength={40}
                    style={styles.input}
                  />
                  <ArcadeButton label="Steal Win" onPress={submitFinalGuess} />
                </View>
              </>
            ) : (
              <Text style={styles.sub}>
                Hold your breath—the caught Imposter gets one shot at guessing the secret word…
              </Text>
            )}
          </ArcadeCard>
        )}

        {/* PHASE 7: RESULTS PHASE */}
        {state.phase === 'RESULTS_PHASE' && (
          <ArcadeCard
            accentBorder={
              state.winningTeam === 'imposters' ? colors.error : colors.lime
            }
            style={{ gap: 12 }}
          >
            <Text
              style={[
                styles.winHeadline,
                {
                  color:
                    state.winningTeam === 'imposters' ? colors.error : colors.lime,
                },
              ]}
            >
              🏆 {state.winningTeam === 'imposters' ? 'IMPOSTERS WIN!' : 'INNOCENTS WIN!'}
            </Text>
            {state.winReason ? <Text style={styles.sub}>{state.winReason}</Text> : null}
            {state.secretWord ? (
              <View style={styles.secretWordBanner}>
                <Text style={styles.secretWordText}>
                  🔑 Secret Word: {state.secretWord}
                </Text>
              </View>
            ) : null}

            {state.revealedRoles && (
              <View style={{ gap: 7 }}>
                <Text style={styles.sectionTitle}>TRUE IDENTITIES</Text>
                {room.players.map((pl) => {
                  const role = state.revealedRoles?.[pl.id];
                  if (!role) return null;
                  return (
                    <View key={pl.id} style={styles.clueRow}>
                      <AvatarBadge avatarId={pl.avatarId} size="sm" />
                      <Text style={[styles.suspectName, { flex: 1 }]}>
                        {pl.nickname}
                      </Text>
                      <ArcadeBadge
                        label={role}
                        color={role === 'imposter' ? colors.error : colors.lime}
                        bg={
                          role === 'imposter'
                            ? 'rgba(255,98,106,0.16)'
                            : 'rgba(197,243,106,0.14)'
                        }
                      />
                    </View>
                  );
                })}
              </View>
            )}

            {state.awards.length > 0 && (
              <View style={{ gap: 7 }}>
                <Text style={styles.sectionTitle}>MATCH AWARDS</Text>
                {state.awards.map((aw, i) => (
                  <View key={i} style={styles.awardCard}>
                    <Text style={styles.awardTitle}>
                      🏅 {aw.title} — {aw.nickname}
                    </Text>
                    <Text style={styles.awardDesc}>{aw.description}</Text>
                  </View>
                ))}
              </View>
            )}
          </ArcadeCard>
        )}

        {/* ROUND-GROUPED PUBLIC CLUE BOARD */}
        {state.clues.length > 0 && (
          <ArcadeCard style={{ gap: 10 }}>
            <Text style={styles.sectionTitle}>
              PUBLIC CLUE BOARD ({state.clues.length})
            </Text>
            {clueRoundsList.map((rnd) => {
              const items = state.clues.filter((c) => c.round === rnd);
              if (items.length === 0) return null;
              return (
                <View key={rnd} style={{ gap: 6 }}>
                  <Text style={styles.roundSubHeader}>ROUND {rnd}</Text>
                  {items.map((c) => (
                    <View key={c.id} style={styles.clueRow}>
                      <AvatarBadge avatarId={c.avatarId} size="sm" />
                      <View style={{ flex: 1 }}>
                        <Text style={styles.clueAuthor}>{c.playerName}</Text>
                        <Text
                          style={[
                            styles.clueVal,
                            c.skipped && {
                              color: colors.textMuted,
                              fontStyle: 'italic',
                            },
                          ]}
                        >
                          {c.skipped ? '(Timed out / Skipped)' : c.clue}
                        </Text>
                      </View>
                    </View>
                  ))}
                </View>
              );
            })}
          </ArcadeCard>
        )}

        {error ? <Text style={styles.errorText}>{error}</Text> : null}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { padding: 15, gap: 12, paddingBottom: 34 },
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  peekPill: {
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: '#22212A',
    borderWidth: 1.5,
    borderColor: colors.border,
  },
  peekImposter: {
    borderColor: colors.error,
    backgroundColor: 'rgba(255,98,106,0.18)',
  },
  peekInnocent: {
    borderColor: colors.lime,
    backgroundColor: 'rgba(197,243,106,0.16)',
  },
  peekText: { color: colors.text, fontSize: 11.5, fontWeight: '900' },
  elimWarning: {
    backgroundColor: 'rgba(255,98,106,0.16)',
    borderWidth: 1.5,
    borderColor: colors.error,
    padding: 11,
    borderRadius: 12,
  },
  elimWarningText: { color: colors.error, fontSize: 12.5, fontWeight: '800' },
  secretDossier: {
    padding: 20,
    borderRadius: 16,
    borderWidth: 2,
    alignItems: 'center',
    gap: 6,
  },
  dossierImposter: {
    backgroundColor: 'rgba(255, 98, 106, 0.14)',
    borderColor: colors.error,
  },
  dossierInnocent: {
    backgroundColor: 'rgba(197, 243, 106, 0.12)',
    borderColor: colors.lime,
  },
  dossierCovered: {
    backgroundColor: '#15151B',
    borderColor: colors.purple,
  },
  dossierEmoji: { fontSize: 34 },
  dossierRole: { fontSize: 18, fontWeight: '900', letterSpacing: 0.8 },
  dossierWord: { color: colors.text, fontSize: 16.5, fontWeight: '900', textAlign: 'center' },
  tapHint: { color: colors.textMuted, fontSize: 11, fontWeight: '700', marginTop: 2 },
  title: { color: colors.text, fontSize: 18.5, fontWeight: '900' },
  sub: { color: colors.textSecondary, fontSize: 13, lineHeight: 18 },
  turnChip: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 9,
    backgroundColor: '#15151B',
    borderWidth: 1,
    borderColor: colors.border,
  },
  turnChipActive: {
    backgroundColor: 'rgba(255,101,72,0.2)',
    borderColor: colors.orange,
  },
  turnChipText: { color: colors.text, fontSize: 12, fontWeight: '800' },
  clueInputRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  input: {
    flex: 1,
    backgroundColor: '#131318',
    color: colors.text,
    paddingHorizontal: 13,
    paddingVertical: 11,
    borderRadius: 11,
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.12)',
    fontSize: 14,
  },
  suspectRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 11,
    borderRadius: 12,
    backgroundColor: '#15151B',
    borderWidth: 1.5,
    borderColor: colors.border,
  },
  suspectActive: {
    borderColor: colors.orange,
    backgroundColor: 'rgba(255,101,72,0.15)',
  },
  suspectName: { color: colors.text, fontWeight: '900', fontSize: 14, flex: 1 },
  targetTag: { color: colors.orange, fontSize: 11, fontWeight: '900' },
  roleRevealText: { fontSize: 16, fontWeight: '900' },
  winHeadline: { fontSize: 22, fontWeight: '900' },
  secretWordBanner: {
    backgroundColor: '#15151B',
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.lime,
  },
  secretWordText: { color: colors.lime, fontSize: 16, fontWeight: '900' },
  sectionTitle: {
    color: colors.textMuted,
    fontSize: 10.5,
    fontWeight: '900',
    letterSpacing: 1.1,
  },
  roundSubHeader: { color: colors.purple, fontSize: 11, fontWeight: '900' },
  clueRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 9,
    borderRadius: 11,
    backgroundColor: '#15151B',
  },
  clueAuthor: { color: colors.textSecondary, fontSize: 11, fontWeight: '800' },
  clueVal: { color: colors.text, fontSize: 15, fontWeight: '900' },
  awardCard: {
    backgroundColor: '#15151B',
    padding: 10,
    borderRadius: 11,
    borderWidth: 1,
    borderColor: colors.border,
  },
  awardTitle: { color: colors.orange, fontSize: 13, fontWeight: '900' },
  awardDesc: { color: colors.textSecondary, fontSize: 12, marginTop: 2 },
  doneText: { color: colors.lime, fontWeight: '900', fontSize: 14 },
  errorText: { color: colors.error, fontWeight: '800', fontSize: 13, textAlign: 'center' },
});
