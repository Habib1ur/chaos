import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import type { RoomState, WhoSaidThatState } from '@chaos/shared';
import { getChaosSocket } from '../../lib/socket';
import { CountdownBadge } from '../CountdownBadge';
import { AvatarBadge } from '../AvatarBadge';
import { colors } from '../../theme/colors';
import { triggerHaptic } from '../../lib/feedback';

interface Props {
  room: RoomState;
  state: WhoSaidThatState;
  playerId: string | null;
  isHost: boolean;
}

export function WhoSaidThatView({ room, state, playerId, isHost }: Props) {
  const socket = getChaosSocket();
  const [statementText, setStatementText] = useState('');
  const [mySentCount, setMySentCount] = useState(0);
  const [selectedSuspect, setSelectedSuspect] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const hasSubmittedAll =
    Boolean(playerId && state.submittedPlayerIds.includes(playerId)) ||
    mySentCount >= state.messagesPerPlayer;
  const hasGuessed = Boolean(playerId && state.guessedPlayerIds.includes(playerId));

  const submitStatement = () => {
    setError(null);
    if (statementText.trim().length < 4) {
      setError('Write at least 4 characters.');
      return;
    }
    socket.emit(
      'game:submit',
      { text: statementText.trim(), category: 'funny' },
      (res) => {
        if (res?.ok) {
          triggerHaptic('success');
          setStatementText('');
          setMySentCount((c) => c + 1);
        } else {
          setError(res?.error || 'Could not submit statement.');
        }
      }
    );
  };

  const castVote = (targetPlayerId: string) => {
    setSelectedSuspect(targetPlayerId);
    triggerHaptic('medium');
    socket.emit('game:vote', { targetPlayerId }, (res) => {
      if (res && !res.ok && res.error) setError(res.error);
    });
  };

  const emitAction = (action: string) => {
    triggerHaptic('medium');
    socket.emit('game:action', { action });
  };

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <View style={styles.topRow}>
        <Text style={styles.badge}>
          {state.mode === 'spotlight'
            ? `Spotlight: ${state.spotlightPlayerName ?? '...'}`
            : 'Anonymous Confessions'}
        </Text>
        <CountdownBadge endsAt={state.endsAt} />
      </View>

      {state.phase === 'selecting-spotlight' && (
        <View style={styles.card}>
          <Text style={styles.title}>🔦 Picking Spotlight Player…</Text>
          {isHost && (
            <Pressable
              style={styles.primaryBtn}
              onPress={() => emitAction('skip-spotlight-anim')}
            >
              <Text style={styles.primaryBtnText}>Continue →</Text>
            </Pressable>
          )}
        </View>
      )}

      {state.phase === 'submitting' && (
        <View style={styles.card}>
          <Text style={styles.title}>🕵️ Drop Anonymous Statements</Text>
          <Text style={styles.sub}>
            Write {state.messagesPerPlayer} anonymous confession(s), hot opinions, or stories. Everyone will guess who wrote each one!
          </Text>
          <Text style={styles.progressText}>
            Room submissions: {state.submissionsReceivedCount} received
          </Text>

          {!hasSubmittedAll ? (
            <>
              <TextInput
                value={statementText}
                onChangeText={setStatementText}
                placeholder="Write something only your real friends would suspect…"
                placeholderTextColor={colors.textMuted}
                multiline
                style={styles.input}
              />
              <Pressable style={styles.primaryBtn} onPress={submitStatement}>
                <Text style={styles.primaryBtnText}>Submit Anonymous Card</Text>
              </Pressable>
            </>
          ) : (
            <Text style={styles.doneText}>
              ✓ Your anonymous cards are in! Waiting for others…
            </Text>
          )}

          {isHost && state.submissionsReceivedCount > 0 && (
            <Pressable
              style={styles.secondaryBtn}
              onPress={() => emitAction('start-guessing')}
            >
              <Text style={styles.secondaryBtnText}>Start Guessing Now →</Text>
            </Pressable>
          )}
        </View>
      )}

      {(state.phase === 'guessing' || state.phase === 'reveal') &&
        state.currentStatement && (
          <View style={styles.card}>
            <Text style={styles.kicker}>
              STATEMENT {state.currentStatementIndex + 1} OF {state.totalStatements}
            </Text>
            <View style={styles.quoteBox}>
              <Text style={styles.quoteText}>“{state.currentStatement.text}”</Text>
            </View>

            {state.phase === 'reveal' && (
              <View style={styles.revealBanner}>
                <Text style={styles.revealAuthor}>
                  🎭 Written by:{' '}
                  {state.currentStatement.authorName ?? 'Anonymous Mystery Author'}
                </Text>
              </View>
            )}

            <Text style={styles.subTitle}>
              {state.phase === 'guessing'
                ? 'Who said that? Tap a player:'
                : 'Vote Breakdown:'}
            </Text>

            <View style={styles.playerList}>
              {room.players.map((p) => {
                const votes = state.voteDistribution[p.id] ?? 0;
                const isAuthor = state.currentStatement?.authorId === p.id;
                const picked = selectedSuspect === p.id;

                return (
                  <Pressable
                    key={p.id}
                    disabled={state.phase !== 'guessing' || hasGuessed}
                    style={[
                      styles.suspectRow,
                      picked && styles.suspectPicked,
                      state.phase === 'reveal' && isAuthor && styles.suspectCorrect,
                    ]}
                    onPress={() => castVote(p.id)}
                  >
                    <AvatarBadge avatarId={p.avatarId} size="sm" />
                    <Text style={styles.suspectName}>{p.nickname}</Text>
                    <Text style={styles.votePill}>
                      {state.phase === 'reveal'
                        ? `${votes} vote${votes === 1 ? '' : 's'}`
                        : picked
                          ? 'Voted'
                          : ''}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            {isHost && (
              <Pressable
                style={styles.primaryBtn}
                onPress={() =>
                  emitAction(
                    state.phase === 'guessing' ? 'reveal-answer' : 'next-statement'
                  )
                }
              >
                <Text style={styles.primaryBtnText}>
                  {state.phase === 'guessing' ? 'Reveal Author →' : 'Next Statement →'}
                </Text>
              </Pressable>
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
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  badge: {
    color: colors.purple,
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
    gap: 12,
  },
  kicker: { color: colors.orange, fontSize: 11, fontWeight: '900', letterSpacing: 1.2 },
  title: { color: colors.text, fontSize: 19, fontWeight: '900' },
  subTitle: { color: colors.textSecondary, fontSize: 13, fontWeight: '800' },
  sub: { color: colors.textSecondary, fontSize: 13, lineHeight: 18 },
  progressText: { color: colors.lime, fontSize: 13, fontWeight: '800' },
  input: {
    backgroundColor: colors.bgSecondary,
    color: colors.text,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    minHeight: 80,
    textAlignVertical: 'top',
  },
  quoteBox: {
    backgroundColor: colors.bgSecondary,
    padding: 18,
    borderRadius: 14,
    borderLeftWidth: 4,
    borderLeftColor: colors.purple,
  },
  quoteText: {
    color: colors.text,
    fontSize: 19,
    fontWeight: '800',
    lineHeight: 26,
  },
  revealBanner: {
    backgroundColor: 'rgba(197, 243, 106, 0.15)',
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.lime,
  },
  revealAuthor: { color: colors.lime, fontWeight: '900', fontSize: 15 },
  playerList: { gap: 8 },
  suspectRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 11,
    borderRadius: 12,
    backgroundColor: colors.surfaceSecondary,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  suspectPicked: { borderColor: colors.orange },
  suspectCorrect: {
    borderColor: colors.lime,
    backgroundColor: 'rgba(197, 243, 106, 0.14)',
  },
  suspectName: { color: colors.text, fontWeight: '800', fontSize: 14, flex: 1 },
  votePill: { color: colors.orange, fontWeight: '800', fontSize: 12 },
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
  doneText: { color: colors.lime, fontWeight: '800', fontSize: 14 },
  errorText: { color: colors.error, fontWeight: '700', fontSize: 13, textAlign: 'center' },
});
