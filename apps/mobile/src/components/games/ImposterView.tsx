import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import type { ImposterPrivateState, ImposterState, RoomState } from '@chaos/shared';
import { getChaosSocket } from '../../lib/socket';
import { CountdownBadge } from '../CountdownBadge';
import { AvatarBadge } from '../AvatarBadge';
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
  const [revealRole, setRevealRole] = useState(true);
  const [clueText, setClueText] = useState('');
  const [selectedVoteId, setSelectedVoteId] = useState<string | null>(null);
  const [finalGuessText, setFinalGuessText] = useState('');
  const [error, setError] = useState<string | null>(null);

  const isMyClueTurn = state.currentTurnPlayerId === playerId;
  const activeSpeaker = room.players.find((p) => p.id === state.currentTurnPlayerId);
  const hasVoted = Boolean(
    priv?.hasVoted || (playerId && state.votedPlayerIds.includes(playerId))
  );
  const isEliminated = Boolean(
    priv?.isEliminated || (playerId && state.eliminatedPlayerIds.includes(playerId))
  );

  const emitAction = (action: string, data?: unknown) => {
    triggerHaptic('medium');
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
    socket.emit('game:submit', { guess: finalGuessText.trim() }, (res) => {
      if (res?.ok) {
        triggerHaptic('success');
        setFinalGuessText('');
      } else {
        setError(res?.error || 'Could not submit guess.');
      }
    });
  };

  const votableIds =
    state.phase === 'REVOTE_PHASE' && state.tiedPlayerIds.length > 0
      ? state.tiedPlayerIds
      : state.activePlayerIds;

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <View style={styles.topRow}>
        <Text style={styles.badge}>
          Category: {state.categoryLabel} • Round {state.round}/{state.totalClueRounds}
        </Text>
        <CountdownBadge endsAt={state.endsAt} />
      </View>

      {/* Secret Role Banner */}
      {priv && state.phase !== 'RESULTS_PHASE' && (
        <Pressable
          style={[
            styles.roleCard,
            priv.role === 'imposter' ? styles.roleImposter : styles.roleInnocent,
          ]}
          onPress={() => setRevealRole((r) => !r)}
        >
          <View style={{ flex: 1 }}>
            <Text style={styles.roleKicker}>
              SECRET IDENTITY (TAP TO {revealRole ? 'HIDE' : 'PEEK'})
            </Text>
            {revealRole ? (
              <Text style={styles.roleTitle}>
                {priv.role === 'imposter'
                  ? '🕵️ YOU ARE THE IMPOSTER — BLUFF!'
                  : `🔑 SECRET WORD: ${priv.secretWord ?? '???'}`}
              </Text>
            ) : (
              <Text style={styles.roleHidden}>•••••••••••• (Hidden)</Text>
            )}
          </View>
        </Pressable>
      )}

      {/* ROLE ASSIGNMENT */}
      {state.phase === 'ROLE_ASSIGNMENT' && (
        <View style={styles.card}>
          <Text style={styles.title}>Memorize Your Secret Card</Text>
          <Text style={styles.sub}>
            Innocents share the same secret word. The Imposter only sees the category ({state.categoryLabel}) and must blend in!
          </Text>
          {priv?.confirmed ||
          (playerId && state.confirmedPlayerIds.includes(playerId)) ? (
            <Text style={styles.doneText}>
              ✓ Ready ({state.confirmedPlayerIds.length}/{state.activePlayerIds.length})
            </Text>
          ) : (
            <Pressable
              style={styles.primaryBtn}
              onPress={() => emitAction('confirm-role')}
            >
              <Text style={styles.primaryBtnText}>I Got My Role →</Text>
            </Pressable>
          )}
        </View>
      )}

      {/* CLUE PHASE */}
      {state.phase === 'CLUE_PHASE' && (
        <View style={styles.card}>
          <Text style={styles.title}>
            {isMyClueTurn
              ? '🎤 Your Turn! Give a One-Word Clue'
              : `Waiting for ${activeSpeaker?.nickname ?? 'player'}'s clue…`}
          </Text>
          <Text style={styles.sub}>
            Be subtle enough that the Imposter can't guess the secret word, but clear enough that Innocents trust you!
          </Text>

          {isMyClueTurn && !isEliminated && (
            state.clueMode === 'voice' ? (
              <Pressable
                style={styles.primaryBtn}
                onPress={() => emitAction('finish-clue-turn')}
              >
                <Text style={styles.primaryBtnText}>Done Speaking Clue →</Text>
              </Pressable>
            ) : (
              <View style={styles.clueInputRow}>
                <TextInput
                  value={clueText}
                  onChangeText={setClueText}
                  placeholder="Type your clue…"
                  placeholderTextColor={colors.textMuted}
                  maxLength={40}
                  style={styles.input}
                />
                <Pressable style={styles.sendBtn} onPress={submitClue}>
                  <Text style={styles.sendBtnText}>Send</Text>
                </Pressable>
              </View>
            )
          )}
        </View>
      )}

      {/* DISCUSSION PHASE */}
      {state.phase === 'DISCUSSION_PHASE' && (
        <View style={styles.card}>
          <Text style={styles.title}>🗣️ Discussion Time!</Text>
          <Text style={styles.sub}>
            Review every clue below and debate in voice or chat before voting.
          </Text>
          {isHost && (
            <Pressable
              style={styles.primaryBtn}
              onPress={() => emitAction('proceed-to-vote')}
            >
              <Text style={styles.primaryBtnText}>Start Voting Now →</Text>
            </Pressable>
          )}
        </View>
      )}

      {/* VOTING / REVOTE PHASE */}
      {(state.phase === 'VOTING_PHASE' || state.phase === 'REVOTE_PHASE') && (
        <View style={styles.card}>
          <Text style={styles.title}>
            {state.phase === 'REVOTE_PHASE'
              ? '⚖️ Tiebreaker Revote!'
              : '🗳️ Vote Out the Imposter'}
          </Text>
          {isEliminated ? (
            <Text style={styles.sub}>You are eliminated and watching as a spectator.</Text>
          ) : hasVoted ? (
            <Text style={styles.doneText}>
              ✓ Vote locked in ({state.votedPlayerIds.length}/{state.activePlayerIds.length})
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
                        onPress={() => setSelectedVoteId(id)}
                      >
                        <AvatarBadge avatarId={pl.avatarId} size="sm" />
                        <Text style={styles.suspectName}>{pl.nickname}</Text>
                      </Pressable>
                    );
                  })}
              </View>
              <Pressable
                style={[styles.primaryBtn, !selectedVoteId && { opacity: 0.5 }]}
                disabled={!selectedVoteId}
                onPress={submitVote}
              >
                <Text style={styles.primaryBtnText}>Confirm Vote</Text>
              </Pressable>
            </>
          )}
        </View>
      )}

      {/* ELIMINATION PHASE */}
      {state.phase === 'ELIMINATION_PHASE' && state.lastElimination && (
        <View style={styles.card}>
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
                ? '🎯 They WERE an Imposter!'
                : '😱 They were Innocent!'}
            </Text>
          )}
        </View>
      )}

      {/* FINAL GUESS PHASE */}
      {state.phase === 'FINAL_GUESS_PHASE' && (
        <View style={styles.card}>
          <Text style={styles.title}>🎯 Last Chance Redemption!</Text>
          {state.finalGuessPlayerId === playerId ? (
            <>
              <Text style={styles.sub}>
                You were caught! Guess the Innocents' exact secret word to steal the win:
              </Text>
              <View style={styles.clueInputRow}>
                <TextInput
                  value={finalGuessText}
                  onChangeText={setFinalGuessText}
                  placeholder="Guess the secret word…"
                  placeholderTextColor={colors.textMuted}
                  style={styles.input}
                />
                <Pressable style={styles.sendBtn} onPress={submitFinalGuess}>
                  <Text style={styles.sendBtnText}>Guess</Text>
                </Pressable>
              </View>
            </>
          ) : (
            <Text style={styles.sub}>
              The caught Imposter is making one final guess at the secret word…
            </Text>
          )}
        </View>
      )}

      {/* RESULTS PHASE */}
      {state.phase === 'RESULTS_PHASE' && (
        <View style={styles.card}>
          <Text style={styles.title}>
            🏆 {state.winningTeam === 'imposters' ? 'IMPOSTERS WIN!' : 'INNOCENTS WIN!'}
          </Text>
          {state.winReason ? <Text style={styles.sub}>{state.winReason}</Text> : null}
          {state.secretWord ? (
            <Text style={styles.doneText}>Secret Word: {state.secretWord}</Text>
          ) : null}
        </View>
      )}

      {/* Clue Log */}
      {state.clues.length > 0 && (
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Clue Board ({state.clues.length})</Text>
          {state.clues.map((c) => (
            <View key={c.id} style={styles.clueRow}>
              <AvatarBadge avatarId={c.avatarId} size="sm" />
              <View style={{ flex: 1 }}>
                <Text style={styles.clueAuthor}>
                  {c.playerName} • R{c.round}
                </Text>
                <Text style={styles.clueVal}>
                  {c.skipped ? '(Timed out / Skipped)' : c.clue}
                </Text>
              </View>
            </View>
          ))}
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
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  badge: {
    color: colors.purple,
    fontSize: 12,
    fontWeight: '800',
    backgroundColor: colors.surface,
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: 999,
  },
  roleCard: {
    padding: 15,
    borderRadius: 16,
    borderWidth: 1.5,
  },
  roleImposter: {
    backgroundColor: 'rgba(255, 98, 106, 0.16)',
    borderColor: colors.error,
  },
  roleInnocent: {
    backgroundColor: 'rgba(197, 243, 106, 0.14)',
    borderColor: colors.lime,
  },
  roleKicker: {
    color: colors.textSecondary,
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 1.2,
  },
  roleTitle: { color: colors.text, fontSize: 17, fontWeight: '900', marginTop: 4 },
  roleHidden: { color: colors.textMuted, fontSize: 16, fontWeight: '800', marginTop: 4 },
  card: {
    backgroundColor: colors.surface,
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 12,
  },
  title: { color: colors.text, fontSize: 18, fontWeight: '900' },
  sub: { color: colors.textSecondary, fontSize: 13, lineHeight: 18 },
  sectionTitle: { color: colors.textSecondary, fontSize: 12, fontWeight: '800' },
  clueInputRow: { flexDirection: 'row', gap: 8 },
  input: {
    flex: 1,
    backgroundColor: colors.bgSecondary,
    color: colors.text,
    paddingHorizontal: 13,
    paddingVertical: 11,
    borderRadius: 11,
    borderWidth: 1,
    borderColor: colors.border,
    fontSize: 14,
  },
  sendBtn: {
    backgroundColor: colors.orange,
    paddingHorizontal: 18,
    justifyContent: 'center',
    borderRadius: 11,
  },
  sendBtnText: { color: '#fff', fontWeight: '900', fontSize: 14 },
  suspectRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 11,
    borderRadius: 12,
    backgroundColor: colors.surfaceSecondary,
    borderWidth: 1.5,
    borderColor: 'transparent',
  },
  suspectActive: { borderColor: colors.orange },
  suspectName: { color: colors.text, fontWeight: '800', fontSize: 14 },
  roleRevealText: { fontSize: 16, fontWeight: '900' },
  clueRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 9,
    borderRadius: 11,
    backgroundColor: colors.bgSecondary,
  },
  clueAuthor: { color: colors.textSecondary, fontSize: 11, fontWeight: '700' },
  clueVal: { color: colors.text, fontSize: 15, fontWeight: '800' },
  primaryBtn: {
    backgroundColor: colors.orange,
    paddingVertical: 14,
    borderRadius: 12,
    alignItems: 'center',
  },
  primaryBtnText: { color: '#fff', fontWeight: '900', fontSize: 14 },
  doneText: { color: colors.lime, fontWeight: '800', fontSize: 14 },
  errorText: { color: colors.error, fontWeight: '700', fontSize: 13, textAlign: 'center' },
});
