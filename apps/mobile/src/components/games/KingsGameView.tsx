import React, { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import type {
  KingsGameState,
  KingsMissionLevel,
  KingsPrivateState,
  RoomState,
} from '@chaos/shared';
import { ArcadeBadge, ArcadeButton, ArcadeCard } from '../arcade/ArcadeUI';
import { CountdownTimer } from '../arcade/CountdownTimer';
import { AvatarBadge } from '../AvatarBadge';
import { getChaosSocket } from '../../lib/socket';
import { colors } from '../../theme/colors';
import { triggerHaptic } from '../../lib/feedback';

interface Props {
  room: RoomState;
  state: KingsGameState;
  priv: KingsPrivateState | null;
  playerId: string | null;
  isHost: boolean;
}

const COUP_IDEAS = [
  'Do 10 jumping jacks while shouting "I am a humble peasant!" on every jump.',
  'Speak in a dramatic medieval royal accent for the next 2 rounds.',
  'Give every player in the room a dramatic royal knighting title.',
  'Sing the chorus of your favorite song like an opera star.',
];

const MISSION_IDEAS: Record<'truth' | 'dare', string[]> = {
  truth: [
    'What is the funniest white lie you have ever told a friend?',
    'Who in this room would survive the longest in a zombie apocalypse?',
    'What is a secret talent nobody here knows you have?',
    'What is the most embarrassing song on your playlist?',
  ],
  dare: [
    'Do your best 15-second impression of someone in this room.',
    'Speak like a movie trailer narrator until the next round.',
    'Send an emoji-only story in the room chat explaining your day.',
    'Give everyone in the room a hyper-specific compliment.',
  ],
};

const LEVELS: KingsMissionLevel[] = ['chill', 'funny', 'embarrassing', 'savage'];
const STEP_LABELS = ['1. Coup', '2. Crown', '3. Decrees', '4. Reveal', '5. Twist'];

interface DraftOrder {
  type: 'truth' | 'dare';
  level: KingsMissionLevel;
  jointTargetNumber: number | null;
  isStarPick: boolean;
  text: string;
}

function phaseStepIndex(phase: KingsGameState['phase']): number {
  if (phase === 'coup-dares') return 0;
  if (phase === 'shuffling' || phase === 'king-announced') return 1;
  if (phase === 'king-assigning') return 2;
  if (phase === 'revealing') return 3;
  return 4;
}

export function KingsGameView({ room, state, priv, playerId, isHost }: Props) {
  const socket = getChaosSocket();
  const isKing = Boolean(priv?.isKing || state.kingPlayerId === playerId);
  const canControl = isKing || isHost;

  const [coupText, setCoupText] = useState('');
  const [drafts, setDrafts] = useState<Record<number, DraftOrder>>({});
  const [reviewing, setReviewing] = useState(false);
  const [shuffleIdx, setShuffleIdx] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const targetNumbers =
    priv?.draftSlots?.map((s) => s.number) ??
    state.numberSlots.map((s) => s.number).filter((n) => n !== priv?.myNumber);

  useEffect(() => {
    if (state.phase === 'shuffling' && room.players.length > 0) {
      const id = setInterval(() => {
        setShuffleIdx((i) => (i + 1) % room.players.length);
      }, 220);
      return () => clearInterval(id);
    }
  }, [state.phase, room.players.length]);

  useEffect(() => {
    if (state.phase === 'king-assigning' && targetNumbers.length > 0) {
      setReviewing(false);
      setDrafts((prev) => {
        const next = { ...prev };
        for (const num of targetNumbers) {
          if (!next[num]) {
            next[num] = {
              type: 'dare',
              level: 'funny',
              jointTargetNumber: null,
              isStarPick: false,
              text: '',
            };
          }
        }
        return next;
      });
    }
  }, [state.phase, targetNumbers.join(',')]);

  const emitAction = (action: string, data?: unknown) => {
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

  const openFinalCheck = () => {
    setError(null);
    for (const num of targetNumbers) {
      if ((drafts[num]?.text ?? '').trim().length < 4) {
        setError(`Write at least 4 characters for Subject #${num}.`);
        return;
      }
    }
    setReviewing(true);
  };

  const submitAssignments = () => {
    setError(null);
    const assignments = targetNumbers.map((num) => ({
      targetNumber: num,
      jointTargetNumber: drafts[num]?.jointTargetNumber ?? null,
      type: drafts[num]?.type ?? 'dare',
      level: drafts[num]?.level ?? 'funny',
      isStarPick: Boolean(drafts[num]?.isStarPick),
      text: (drafts[num]?.text ?? '').trim(),
    }));

    socket.emit('game:submit', { assignments }, (res) => {
      if (res?.ok) {
        triggerHaptic('success');
        setReviewing(false);
      } else {
        setError(res?.error || 'Could not lock in royal orders.');
      }
    });
  };

  const currentReveal = state.revealedAssignments[state.currentRevealIndex];
  const stepIdx = phaseStepIndex(state.phase);
  const shuffleCandidate = room.players[shuffleIdx % Math.max(1, room.players.length)];

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <View style={styles.topRow}>
        <ArcadeBadge
          label={`King's Game • R${state.round}/${state.totalRounds}`}
          color={colors.purple}
        />
        {priv && (
          <View style={styles.secretBadge}>
            <Text style={styles.secretBadgeText}>
              {isKing ? '👑 YOU ARE KING' : `🎭 Secret #${priv.myNumber}`}
            </Text>
          </View>
        )}
      </View>

      {/* 5-Step Royal Progress Grid */}
      <View style={styles.stepStrip}>
        {STEP_LABELS.map((lbl, idx) => {
          const active = idx === stepIdx;
          const done = idx < stepIdx;
          return (
            <View
              key={lbl}
              style={[
                styles.stepCell,
                active && styles.stepCellActive,
                done && styles.stepCellDone,
              ]}
            >
              <Text
                style={[
                  styles.stepText,
                  active && { color: '#101014' },
                  done && { color: colors.lime },
                ]}
                numberOfLines={1}
              >
                {lbl}
              </Text>
            </View>
          );
        })}
      </View>

      <CountdownTimer endsAt={state.endsAt} totalSeconds={room.settings.timerSeconds || 45} />

      {/* PHASE 1: COUP DARES */}
      {state.phase === 'coup-dares' && (
        <ArcadeCard style={{ gap: 12 }}>
          <Text style={styles.title}>🗡️ Seal a Coup Dare for the Future King</Text>
          <Text style={styles.sub}>
            Everyone writes a secret dare before the crown is drawn. One sealed dare will strike the King at the end of the round!
          </Text>

          <View style={styles.sealedPills}>
            {room.players.map((p) => {
              const sealed = state.coupDaresSubmittedPlayerIds.includes(p.id);
              return (
                <View key={p.id} style={styles.sealedChip}>
                  <Text style={styles.sealedText}>
                    {sealed ? '🔒' : '⏳'} {p.nickname}
                  </Text>
                </View>
              );
            })}
          </View>

          {priv?.hasSubmittedCoupDare ||
          (playerId && state.coupDaresSubmittedPlayerIds.includes(playerId)) ? (
            <Text style={styles.successNote}>
              ✓ Your Coup Dare is sealed! ({state.coupDaresSubmittedPlayerIds.length}/
              {room.players.length})
            </Text>
          ) : (
            <>
              <View style={styles.rowBetween}>
                <Text style={styles.miniLabel}>SECRET DARE FOR THE KING</Text>
                <Pressable
                  style={styles.ideaBtn}
                  onPress={() => {
                    triggerHaptic('light');
                    const pick =
                      COUP_IDEAS[Math.floor(Math.random() * COUP_IDEAS.length)]!;
                    setCoupText(pick);
                  }}
                >
                  <Text style={styles.ideaBtnText}>🎲 Random Idea</Text>
                </Pressable>
              </View>
              <TextInput
                value={coupText}
                onChangeText={setCoupText}
                placeholder="Write a wild dare for whoever gets crowned…"
                placeholderTextColor={colors.textMuted}
                maxLength={300}
                multiline
                style={styles.input}
              />
              <ArcadeButton label="Seal Coup Dare 🔒" fullWidth onPress={submitCoupDare} />
            </>
          )}

          {isHost && (
            <ArcadeButton
              label="Crown the King Now →"
              variant="secondary"
              size="sm"
              fullWidth
              onPress={() => emitAction('start-king-selection')}
            />
          )}
        </ArcadeCard>
      )}

      {/* PHASE 2: SHUFFLING & KING ANNOUNCED */}
      {(state.phase === 'shuffling' || state.phase === 'king-announced') && (
        <ArcadeCard accentBorder={colors.purple} style={styles.centerCard}>
          <Text style={{ fontSize: 42 }}>👑</Text>
          {state.phase === 'shuffling' ? (
            <>
              <Text style={styles.title}>Shuffling Royal Numbers…</Text>
              {shuffleCandidate && (
                <View style={styles.shuffleBox}>
                  <AvatarBadge avatarId={shuffleCandidate.avatarId} size="md" />
                  <Text style={styles.shuffleName}>{shuffleCandidate.nickname}</Text>
                </View>
              )}
            </>
          ) : (
            <>
              <Text style={styles.kicker}>ALL HAIL THE CROWN</Text>
              <Text style={styles.title}>
                {state.kingPlayerName ?? 'The King'} Rules This Round!
              </Text>
              <Text style={styles.sub}>
                Every other player holds a secret number—unknown even to the King.
              </Text>
            </>
          )}

          {canControl && (
            <ArcadeButton
              label={
                state.phase === 'shuffling'
                  ? 'Reveal King →'
                  : 'Write Royal Decrees →'
              }
              variant="purple"
              fullWidth
              onPress={() =>
                emitAction(
                  state.phase === 'shuffling' ? 'skip-shuffle' : 'advance-to-assign'
                )
              }
            />
          )}
        </ArcadeCard>
      )}

      {/* PHASE 3: KING ASSIGNING */}
      {state.phase === 'king-assigning' && (
        <ArcadeCard style={{ gap: 12 }}>
          {isKing ? (
            reviewing ? (
              <View style={{ gap: 11 }}>
                <Text style={styles.title}>📜 Final Check — Royal Decrees</Text>
                {targetNumbers.map((num) => {
                  const d = drafts[num]!;
                  return (
                    <View key={num} style={styles.draftCard}>
                      <Text style={styles.draftNum}>
                        #{num}
                        {d.jointTargetNumber ? ` 🤝 #${d.jointTargetNumber}` : ''} •{' '}
                        {d.type.toUpperCase()} ({d.level}){' '}
                        {d.isStarPick ? '⭐' : ''}
                      </Text>
                      <Text style={styles.orderPreview}>{d.text}</Text>
                    </View>
                  );
                })}
                <View style={styles.rowBtns}>
                  <ArcadeButton
                    label="← Edit"
                    variant="secondary"
                    style={{ flex: 1 }}
                    onPress={() => setReviewing(false)}
                  />
                  <ArcadeButton
                    label="Seal All Decrees 👑"
                    variant="purple"
                    style={{ flex: 2 }}
                    onPress={submitAssignments}
                  />
                </View>
              </View>
            ) : (
              <>
                <Text style={styles.title}>👑 Draft Secret Royal Decrees</Text>
                <Text style={styles.sub}>
                  Assign solo or joint missions, pick spice levels, and mark your favorite with ⭐ Star Pick!
                </Text>

                {targetNumbers.map((num) => {
                  const item = drafts[num] ?? {
                    type: 'dare' as const,
                    level: 'funny' as const,
                    jointTargetNumber: null,
                    isStarPick: false,
                    text: '',
                  };
                  const otherNums = targetNumbers.filter((n) => n !== num);

                  return (
                    <View key={num} style={styles.draftCard}>
                      <View style={styles.rowBetween}>
                        <Text style={styles.draftNum}>Subject #{num}</Text>
                        <View style={{ flexDirection: 'row', gap: 6 }}>
                          <Pressable
                            style={[
                              styles.starBtn,
                              item.isStarPick && styles.starBtnActive,
                            ]}
                            onPress={() =>
                              setDrafts((d) => ({
                                ...d,
                                [num]: { ...item, isStarPick: !item.isStarPick },
                              }))
                            }
                          >
                            <Text style={styles.starBtnText}>⭐ Star</Text>
                          </Pressable>

                          <Pressable
                            style={styles.ideaBtn}
                            onPress={() => {
                              const bank = MISSION_IDEAS[item.type];
                              const pick =
                                bank[Math.floor(Math.random() * bank.length)]!;
                              setDrafts((d) => ({
                                ...d,
                                [num]: { ...item, text: pick },
                              }));
                            }}
                          >
                            <Text style={styles.ideaBtnText}>🎲 Idea</Text>
                          </Pressable>
                        </View>
                      </View>

                      {/* Truth / Dare + Spice Level */}
                      <View style={styles.rowBtns}>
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
                                item.type === t && { color: '#101014' },
                              ]}
                            >
                              {t.toUpperCase()}
                            </Text>
                          </Pressable>
                        ))}
                      </View>

                      <View style={styles.rowBtns}>
                        {LEVELS.map((lvl) => (
                          <Pressable
                            key={lvl}
                            style={[
                              styles.lvlChip,
                              item.level === lvl && styles.lvlChipActive,
                            ]}
                            onPress={() =>
                              setDrafts((d) => ({
                                ...d,
                                [num]: { ...item, level: lvl },
                              }))
                            }
                          >
                            <Text style={styles.lvlChipText}>{lvl}</Text>
                          </Pressable>
                        ))}
                      </View>

                      {/* Optional Joint Partner Selector */}
                      {otherNums.length > 0 && (
                        <ScrollView
                          horizontal
                          showsHorizontalScrollIndicator={false}
                          contentContainerStyle={{ gap: 6 }}
                        >
                          <Pressable
                            style={[
                              styles.jointChip,
                              item.jointTargetNumber === null && styles.lvlChipActive,
                            ]}
                            onPress={() =>
                              setDrafts((d) => ({
                                ...d,
                                [num]: { ...item, jointTargetNumber: null },
                              }))
                            }
                          >
                            <Text style={styles.lvlChipText}>Solo</Text>
                          </Pressable>
                          {otherNums.map((other) => (
                            <Pressable
                              key={other}
                              style={[
                                styles.jointChip,
                                item.jointTargetNumber === other &&
                                  styles.lvlChipActive,
                              ]}
                              onPress={() =>
                                setDrafts((d) => ({
                                  ...d,
                                  [num]: { ...item, jointTargetNumber: other },
                                }))
                              }
                            >
                              <Text style={styles.lvlChipText}>
                                🤝 Joint w/ #{other}
                              </Text>
                            </Pressable>
                          ))}
                        </ScrollView>
                      )}

                      <TextInput
                        value={item.text}
                        onChangeText={(txt) =>
                          setDrafts((d) => ({
                            ...d,
                            [num]: { ...item, text: txt },
                          }))
                        }
                        placeholder={`Write ${item.type} for Subject #${num}…`}
                        placeholderTextColor={colors.textMuted}
                        maxLength={280}
                        style={styles.smallInput}
                      />
                    </View>
                  );
                })}

                <ArcadeButton
                  label="Review & Recheck Decrees →"
                  variant="purple"
                  size="lg"
                  fullWidth
                  onPress={openFinalCheck}
                />
              </>
            )
          ) : (
            <View style={styles.centerCard}>
              <Text style={{ fontSize: 38 }}>📜</Text>
              <Text style={styles.title}>
                King {state.kingPlayerName} Is Writing Secret Orders…
              </Text>
              <Text style={styles.sub}>
                Your mystery number is #{priv?.myNumber ?? '?'}. Pray for mercy.
              </Text>
            </View>
          )}
        </ArcadeCard>
      )}

      {/* PHASE 4: GREAT REVEAL */}
      {state.phase === 'revealing' && currentReveal && (
        <ArcadeCard style={{ gap: 13 }}>
          <View style={styles.rowBetween}>
            <Text style={styles.kicker}>
              DECREE {state.currentRevealIndex + 1} OF {state.totalAssignmentsNeeded}
            </Text>
            {currentReveal.isStarPick && (
              <ArcadeBadge
                label="⭐ Star Pick"
                color={colors.warning}
                bg="rgba(244,189,104,0.18)"
              />
            )}
          </View>

          <Text style={styles.title}>
            Subject #{currentReveal.targetNumber}
            {currentReveal.jointTargetNumber
              ? ` 🤝 #${currentReveal.jointTargetNumber}`
              : ''}{' '}
            • {currentReveal.type.toUpperCase()} ({currentReveal.level})
          </Text>

          <View style={styles.orderBox}>
            <Text style={styles.orderText}>{currentReveal.text}</Text>
          </View>

          {!currentReveal.unmasked ? (
            canControl ? (
              <ArcadeButton
                label={`🎭 Unmask Subject #${currentReveal.targetNumber}!`}
                variant="purple"
                size="lg"
                fullWidth
                onPress={() => emitAction('unmask-current')}
              />
            ) : (
              <Text style={styles.sub}>
                Waiting for the King to unmask Subject #{currentReveal.targetNumber}…
              </Text>
            )
          ) : (
            <View style={{ gap: 12 }}>
              <View style={styles.unmaskedBanner}>
                <AvatarBadge avatarId={currentReveal.targetPlayerAvatar} size="sm" />
                <Text style={styles.unmaskedName}>
                  #{currentReveal.targetNumber} is {currentReveal.targetPlayerName}
                  {currentReveal.jointTargetPlayerName
                    ? ` 🤝 #${currentReveal.jointTargetNumber} ${currentReveal.jointTargetPlayerName}`
                    : ''}
                  !
                </Text>
              </View>

              {currentReveal.status === 'pending' ? (
                (canControl ||
                  currentReveal.targetPlayerId === playerId ||
                  currentReveal.jointTargetPlayerId === playerId) && (
                  <View style={{ gap: 8 }}>
                    <View style={styles.rowBtns}>
                      <ArcadeButton
                        label="✓ Completed"
                        variant="lime"
                        style={{ flex: 1 }}
                        onPress={() =>
                          emitAction('resolve-assignment', { outcome: 'completed' })
                        }
                      />
                      <ArcadeButton
                        label="✨ Creative (+20)"
                        variant="purple"
                        style={{ flex: 1 }}
                        onPress={() =>
                          emitAction('resolve-assignment', { outcome: 'creative' })
                        }
                      />
                    </View>
                    <ArcadeButton
                      label="Skip Mission"
                      variant="secondary"
                      size="sm"
                      fullWidth
                      onPress={() =>
                        emitAction('resolve-assignment', { outcome: 'skipped' })
                      }
                    />
                  </View>
                )
              ) : (
                <View style={{ gap: 10 }}>
                  <Text style={styles.successNote}>
                    Outcome: {currentReveal.status.toUpperCase()}
                  </Text>
                  {canControl && (
                    <ArcadeButton
                      label={
                        state.currentRevealIndex + 1 >= state.totalAssignmentsNeeded
                          ? 'Trigger Royal Plot Twist! ⚔️'
                          : 'Next Secret Decree →'
                      }
                      fullWidth
                      onPress={() => emitAction('reveal-next')}
                    />
                  )}
                </View>
              )}
            </View>
          )}
        </ArcadeCard>
      )}

      {/* PHASE 5: ROYAL PLOT TWIST */}
      {state.phase === 'king-twist' && state.kingTwist && (
        <ArcadeCard accentBorder={colors.orange} style={{ gap: 12 }}>
          <Text style={styles.kicker}>⚔️ ROYAL PLOT TWIST</Text>
          <Text style={styles.title}>
            King {state.kingPlayerName} Must Face a Coup Dare!
          </Text>
          <Text style={styles.sub}>Sealed by {state.kingTwist.decreedByName}:</Text>
          <View style={styles.orderBox}>
            <Text style={styles.orderText}>{state.kingTwist.text}</Text>
          </View>

          {state.kingTwist.status === 'pending' ? (
            canControl && (
              <View style={styles.rowBtns}>
                <ArcadeButton
                  label="King Paid Price (+25)"
                  variant="lime"
                  style={{ flex: 2 }}
                  onPress={() =>
                    emitAction('resolve-king-twist', { outcome: 'completed' })
                  }
                />
                <ArcadeButton
                  label="Skip"
                  variant="secondary"
                  style={{ flex: 1 }}
                  onPress={() =>
                    emitAction('resolve-king-twist', { outcome: 'skipped' })
                  }
                />
              </View>
            )
          ) : isHost ? (
            <ArcadeButton
              label="Next Round →"
              fullWidth
              onPress={() => emitAction('next-round')}
            />
          ) : (
            <Text style={styles.sub}>Waiting for host to advance…</Text>
          )}
        </ArcadeCard>
      )}

      {error ? <Text style={styles.errorText}>{error}</Text> : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 15, gap: 12, paddingBottom: 34 },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  secretBadge: {
    backgroundColor: 'rgba(155, 114, 255, 0.2)',
    borderWidth: 1.5,
    borderColor: colors.purple,
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: 999,
  },
  secretBadgeText: { color: colors.lime, fontSize: 11.5, fontWeight: '900' },
  stepStrip: { flexDirection: 'row', gap: 5 },
  stepCell: {
    flex: 1,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: '#19191F',
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
  },
  stepCellActive: { backgroundColor: colors.purple, borderColor: colors.purple },
  stepCellDone: { borderColor: 'rgba(197,243,106,0.4)' },
  stepText: { color: colors.textMuted, fontSize: 9.5, fontWeight: '900' },
  kicker: { color: colors.orange, fontSize: 10.5, fontWeight: '900', letterSpacing: 1.2 },
  title: { color: colors.text, fontSize: 19, fontWeight: '900' },
  sub: { color: colors.textSecondary, fontSize: 13, lineHeight: 18 },
  sealedPills: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  sealedChip: {
    backgroundColor: '#15151B',
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.border,
  },
  sealedText: { color: colors.textSecondary, fontSize: 11.5, fontWeight: '800' },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  miniLabel: { color: colors.textMuted, fontSize: 10, fontWeight: '900', letterSpacing: 1 },
  ideaBtn: {
    backgroundColor: '#22212A',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.border,
  },
  ideaBtnText: { color: colors.lime, fontSize: 11, fontWeight: '900' },
  starBtn: {
    backgroundColor: '#22212A',
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.border,
  },
  starBtnActive: {
    backgroundColor: 'rgba(244,189,104,0.22)',
    borderColor: colors.warning,
  },
  starBtnText: { color: colors.warning, fontSize: 11, fontWeight: '900' },
  input: {
    backgroundColor: '#131318',
    color: colors.text,
    padding: 12,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.12)',
    minHeight: 72,
    textAlignVertical: 'top',
  },
  centerCard: { alignItems: 'center', gap: 10, paddingVertical: 18 },
  shuffleBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#15151B',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 13,
    borderWidth: 1.5,
    borderColor: colors.purple,
  },
  shuffleName: { color: colors.text, fontSize: 16, fontWeight: '900' },
  draftCard: {
    backgroundColor: '#15151B',
    padding: 12,
    borderRadius: 14,
    gap: 9,
    borderWidth: 1.5,
    borderColor: colors.border,
  },
  draftNum: { color: colors.lime, fontWeight: '900', fontSize: 14.5 },
  orderPreview: { color: colors.text, fontSize: 13.5, fontWeight: '700' },
  typeChip: {
    flex: 1,
    paddingVertical: 7,
    borderRadius: 9,
    backgroundColor: '#22212A',
    alignItems: 'center',
  },
  typeChipActive: { backgroundColor: colors.orange },
  typeChipText: { color: colors.textSecondary, fontSize: 11.5, fontWeight: '900' },
  lvlChip: {
    flex: 1,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: '#19191F',
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
  },
  lvlChipActive: {
    borderColor: colors.purple,
    backgroundColor: 'rgba(155,114,255,0.2)',
  },
  lvlChipText: {
    color: colors.text,
    fontSize: 10.5,
    fontWeight: '800',
    textTransform: 'capitalize',
  },
  jointChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: '#19191F',
    borderWidth: 1,
    borderColor: colors.border,
  },
  smallInput: {
    backgroundColor: '#101014',
    color: colors.text,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: colors.border,
    fontSize: 13.5,
  },
  orderBox: {
    backgroundColor: '#15151B',
    padding: 16,
    borderRadius: 14,
    borderLeftWidth: 4,
    borderLeftColor: colors.purple,
  },
  orderText: { color: colors.text, fontSize: 19, fontWeight: '900', lineHeight: 26 },
  unmaskedBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 11,
    borderRadius: 12,
    backgroundColor: 'rgba(197,243,106,0.14)',
    borderWidth: 1.5,
    borderColor: colors.lime,
  },
  unmaskedName: { color: colors.lime, fontSize: 15, fontWeight: '900', flex: 1 },
  rowBtns: { flexDirection: 'row', gap: 8 },
  successNote: { color: colors.lime, fontWeight: '900', fontSize: 13.5 },
  errorText: { color: colors.error, fontWeight: '800', fontSize: 13, textAlign: 'center' },
});
