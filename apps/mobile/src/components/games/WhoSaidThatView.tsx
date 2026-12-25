import React, { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import {
  CONTENT_CATEGORIES,
  type ContentCategory,
  type RoomState,
  type WhoSaidThatState,
} from '@chaos/shared';
import { ArcadeBadge, ArcadeButton, ArcadeCard } from '../arcade/ArcadeUI';
import { CountdownTimer } from '../arcade/CountdownTimer';
import { AvatarBadge } from '../AvatarBadge';
import { getChaosSocket } from '../../lib/socket';
import { colors, getAvatarPreset } from '../../theme/colors';
import { triggerHaptic } from '../../lib/feedback';

interface Props {
  room: RoomState;
  state: WhoSaidThatState;
  playerId: string | null;
  isHost: boolean;
}

const BALL_COLORS = ['#FF6548', '#9B72FF', '#C5F36A', '#F4BD68', '#FF795F', '#A9E86B'];

export function WhoSaidThatView({ room, state, playerId, isHost }: Props) {
  const socket = getChaosSocket();
  const [statementText, setStatementText] = useState('');
  const [category, setCategory] = useState<ContentCategory>('funny');
  const [mySentCount, setMySentCount] = useState(0);
  const [selectedSuspect, setSelectedSuspect] = useState<string | null>(null);
  const [reported, setReported] = useState(false);
  const [spotIdx, setSpotIdx] = useState(0);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (state.phase === 'submitting') {
      setMySentCount(0);
    }
  }, [state.phase]);

  useEffect(() => {
    setSelectedSuspect(null);
    setReported(false);
  }, [state.currentStatementIndex]);

  useEffect(() => {
    if (state.phase === 'selecting-spotlight' && room.players.length > 0) {
      const id = setInterval(() => {
        setSpotIdx((i) => (i + 1) % room.players.length);
      }, 200);
      return () => clearInterval(id);
    }
  }, [state.phase, room.players.length]);

  const isSpotlightTarget =
    state.mode === 'spotlight' && state.spotlightPlayerId === playerId;
  const maxMsgs = state.messagesPerPlayer ?? 2;
  const hasSubmittedAll =
    isSpotlightTarget ||
    Boolean(playerId && state.submittedPlayerIds.includes(playerId)) ||
    mySentCount >= maxMsgs;
  const hasGuessed = Boolean(playerId && state.guessedPlayerIds.includes(playerId));

  const submitStatement = () => {
    setError(null);
    if (statementText.trim().length < 4) {
      setError('Write at least 4 characters.');
      return;
    }
    socket.emit(
      'game:submit',
      { text: statementText.trim(), category },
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

  const reportStatement = () => {
    if (!state.currentStatement || reported) return;
    setReported(true);
    triggerHaptic('light');
    socket.emit('submission:report', {
      targetType: 'submission',
      targetId: state.currentStatement.id,
      reason: 'Inappropriate anonymous submission',
    });
  };

  const emitAction = (action: string) => {
    socket.emit('game:action', { action });
  };

  const totalVotes = Object.values(state.voteDistribution).reduce((a, b) => a + b, 0);
  const spotCandidate = room.players[spotIdx % Math.max(1, room.players.length)];

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <View style={styles.topRow}>
        <ArcadeBadge
          label={
            state.mode === 'spotlight'
              ? `Spotlight: ${state.spotlightPlayerName ?? '...'}`
              : 'Who Said That? • Anonymous'
          }
          color={colors.purple}
        />
      </View>

      <CountdownTimer endsAt={state.endsAt} totalSeconds={room.settings.timerSeconds || 45} />

      {state.phase === 'selecting-spotlight' && (
        <ArcadeCard style={styles.centerCard}>
          <Text style={styles.title}>🔦 Picking Spotlight Target…</Text>
          {spotCandidate && (
            <View style={styles.spotBox}>
              <AvatarBadge avatarId={spotCandidate.avatarId} size="md" />
              <Text style={styles.spotName}>{spotCandidate.nickname}</Text>
            </View>
          )}
          {isHost && (
            <ArcadeButton
              label="Continue →"
              fullWidth
              onPress={() => emitAction('skip-spotlight-anim')}
            />
          )}
        </ArcadeCard>
      )}

      {state.phase === 'submitting' && (
        <ArcadeCard style={{ gap: 12 }}>
          <Text style={styles.title}>🎭 Drop Anonymous Confessions</Text>
          <Text style={styles.sub}>
            {isSpotlightTarget
              ? 'You are in the Spotlight! Everyone else is writing anonymous messages right now—get ready to guess who wrote each one!'
              : `Write up to ${maxMsgs} anonymous confessions, hot opinions, or stories (${mySentCount}/${maxMsgs} sent).`}
          </Text>
          <Text style={styles.progressText}>
            🔒 {state.submissionsReceivedCount} anonymous cards in the vault
          </Text>

          {!hasSubmittedAll ? (
            <>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ gap: 6 }}
              >
                {CONTENT_CATEGORIES.slice(0, 7).map((cat) => {
                  const active = category === cat;
                  return (
                    <Pressable
                      key={cat}
                      style={[styles.catChip, active && styles.catChipActive]}
                      onPress={() => setCategory(cat)}
                    >
                      <Text
                        style={[
                          styles.catChipText,
                          active && { color: '#101014' },
                        ]}
                      >
                        {cat}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>

              <TextInput
                value={statementText}
                onChangeText={setStatementText}
                placeholder="Write something only your real friends would suspect…"
                placeholderTextColor={colors.textMuted}
                maxLength={280}
                multiline
                style={styles.input}
              />

              <ArcadeButton
                label="Submit Anonymous Card"
                variant="purple"
                fullWidth
                onPress={submitStatement}
              />
            </>
          ) : (
            !isSpotlightTarget && (
              <Text style={styles.doneText}>
                ✓ Your anonymous cards are locked in! Waiting for others…
              </Text>
            )
          )}

          {isHost && state.submissionsReceivedCount > 0 && (
            <ArcadeButton
              label="Start Guessing Now →"
              variant="secondary"
              size="sm"
              fullWidth
              onPress={() => emitAction('start-guessing')}
            />
          )}
        </ArcadeCard>
      )}

      {(state.phase === 'guessing' || state.phase === 'reveal') &&
        state.currentStatement && (
          <ArcadeCard style={{ gap: 12 }}>
            <View style={styles.rowBetween}>
              <Text style={styles.kicker}>
                STATEMENT {state.currentStatementIndex + 1} OF {state.totalStatements} •{' '}
                {state.currentStatement.category.toUpperCase()}
              </Text>
              <Pressable onPress={reportStatement} hitSlop={8}>
                <Text style={styles.reportLink}>
                  {reported ? '✓ Reported' : '⚑ Report'}
                </Text>
              </Pressable>
            </View>

            <View style={styles.quoteBox}>
              <Text style={styles.quoteText}>“{state.currentStatement.text}”</Text>
            </View>

            {state.phase === 'reveal' && (
              <View style={styles.revealBanner}>
                <Text style={styles.revealAuthor}>
                  🎭 True Author:{' '}
                  {state.currentStatement.authorName ?? 'Kept Secret by Room Rules'}
                </Text>
              </View>
            )}

            <Text style={styles.subTitle}>
              {state.phase === 'guessing'
                ? 'Who wrote it? Tap to drop your voting ball:'
                : 'Live Detective Breakdown:'}
            </Text>

            <View style={styles.playerList}>
              {room.players.map((p) => {
                const votes = state.voteDistribution[p.id] ?? 0;
                const pct = totalVotes > 0 ? Math.round((votes / totalVotes) * 100) : 0;
                const voterIds = state.liveVotes?.[p.id] ?? [];
                const isAuthor = state.currentStatement?.authorId === p.id;
                const picked = selectedSuspect === p.id;
                const award = state.roundPoints?.[p.id];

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
                    <View style={styles.suspectTop}>
                      <AvatarBadge avatarId={p.avatarId} size="sm" />
                      <View style={{ flex: 1 }}>
                        <Text style={styles.suspectName}>
                          {p.nickname}{' '}
                          {state.phase === 'reveal' && isAuthor ? '✓ Author' : ''}
                        </Text>
                        {award && award.points > 0 && (
                          <Text style={styles.awardMeta}>
                            +{award.points} pts{' '}
                            {award.label ? `• ${award.label}` : ''}
                          </Text>
                        )}
                      </View>

                      {/* Live Tactile Voting Balls */}
                      <View style={styles.ballsRow}>
                        {voterIds.map((vid, bIdx) => {
                          const voter = room.players.find((pl) => pl.id === vid);
                          const emoji = getAvatarPreset(voter?.avatarId).emoji;
                          const bg = BALL_COLORS[bIdx % BALL_COLORS.length]!;
                          return (
                            <View
                              key={vid}
                              style={[styles.voteBall, { backgroundColor: bg }]}
                            >
                              <Text style={{ fontSize: 11 }}>{emoji}</Text>
                            </View>
                          );
                        })}
                      </View>

                      {state.phase === 'reveal' && (
                        <Text style={styles.votePill}>
                          {votes} ({pct}%)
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
                              backgroundColor: isAuthor ? colors.lime : colors.purple,
                            },
                          ]}
                        />
                      </View>
                    )}
                  </Pressable>
                );
              })}
            </View>

            {isHost && (
              <ArcadeButton
                label={
                  state.phase === 'guessing'
                    ? 'Reveal True Author →'
                    : 'Next Statement →'
                }
                fullWidth
                onPress={() =>
                  emitAction(
                    state.phase === 'guessing' ? 'reveal-answer' : 'next-statement'
                  )
                }
              />
            )}
          </ArcadeCard>
        )}

      {error ? <Text style={styles.errorText}>{error}</Text> : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 15, gap: 12, paddingBottom: 32 },
  topRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  centerCard: { alignItems: 'center', gap: 12, paddingVertical: 18 },
  spotBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#15151B',
    paddingHorizontal: 15,
    paddingVertical: 10,
    borderRadius: 13,
    borderWidth: 1.5,
    borderColor: colors.purple,
  },
  spotName: { color: colors.text, fontSize: 16, fontWeight: '900' },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  kicker: { color: colors.orange, fontSize: 10.5, fontWeight: '900', letterSpacing: 1.1 },
  reportLink: { color: colors.textMuted, fontSize: 11.5, fontWeight: '800' },
  title: { color: colors.text, fontSize: 19, fontWeight: '900' },
  subTitle: { color: colors.textSecondary, fontSize: 13, fontWeight: '800' },
  sub: { color: colors.textSecondary, fontSize: 13, lineHeight: 18 },
  progressText: { color: colors.lime, fontSize: 13, fontWeight: '900' },
  catChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 9,
    backgroundColor: '#15151B',
    borderWidth: 1,
    borderColor: colors.border,
  },
  catChipActive: { backgroundColor: colors.purple, borderColor: colors.purple },
  catChipText: {
    color: colors.textSecondary,
    fontSize: 11.5,
    fontWeight: '900',
    textTransform: 'capitalize',
  },
  input: {
    backgroundColor: '#131318',
    color: colors.text,
    padding: 12,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.12)',
    minHeight: 80,
    textAlignVertical: 'top',
  },
  quoteBox: {
    backgroundColor: '#15151B',
    padding: 18,
    borderRadius: 14,
    borderLeftWidth: 4,
    borderLeftColor: colors.purple,
  },
  quoteText: { color: colors.text, fontSize: 20, fontWeight: '900', lineHeight: 27 },
  revealBanner: {
    backgroundColor: 'rgba(197, 243, 106, 0.15)',
    padding: 12,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: colors.lime,
  },
  revealAuthor: { color: colors.lime, fontWeight: '900', fontSize: 15 },
  playerList: { gap: 8 },
  suspectRow: {
    padding: 11,
    borderRadius: 13,
    backgroundColor: '#15151B',
    borderWidth: 1.5,
    borderColor: colors.border,
    gap: 8,
  },
  suspectPicked: { borderColor: colors.orange },
  suspectCorrect: {
    borderColor: colors.lime,
    backgroundColor: 'rgba(197, 243, 106, 0.14)',
  },
  suspectTop: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  suspectName: { color: colors.text, fontWeight: '900', fontSize: 14 },
  awardMeta: { color: colors.lime, fontSize: 11, fontWeight: '800', marginTop: 1 },
  ballsRow: { flexDirection: 'row', gap: 3 },
  voteBall: {
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: '#101014',
  },
  votePill: { color: colors.orange, fontWeight: '900', fontSize: 12 },
  barTrack: {
    height: 6,
    borderRadius: 3,
    backgroundColor: '#101014',
    overflow: 'hidden',
  },
  barFill: { height: '100%' },
  doneText: { color: colors.lime, fontWeight: '900', fontSize: 14 },
  errorText: { color: colors.error, fontWeight: '800', fontSize: 13, textAlign: 'center' },
});
