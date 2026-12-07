import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import type { RoomState, TruthDareState } from '@chaos/shared';
import { getChaosSocket } from '../../lib/socket';
import { CountdownBadge } from '../CountdownBadge';
import { AvatarBadge } from '../AvatarBadge';
import { colors } from '../../theme/colors';
import { triggerHaptic } from '../../lib/feedback';

interface Props {
  room: RoomState;
  state: TruthDareState;
  playerId: string | null;
  isHost: boolean;
}

export function TruthDareView({ room, state, playerId, isHost }: Props) {
  const socket = getChaosSocket();
  const activePlayer = room.players.find((p) => p.id === state.activePlayerId);
  const isMyTurn = state.activePlayerId === playerId;
  const canAct = isMyTurn || isHost;

  const [customOpen, setCustomOpen] = useState(false);
  const [customType, setCustomType] = useState<'truth' | 'dare'>('truth');
  const [customText, setCustomText] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);

  const emitAction = (action: string, data?: unknown) => {
    triggerHaptic('medium');
    socket.emit('game:action', { action, data }, (res) => {
      if (res && !res.ok && res.error) setFeedback(res.error);
    });
  };

  const submitPrompt = () => {
    if (customText.trim().length < 5) {
      setFeedback('Prompt must be at least 5 characters.');
      return;
    }
    socket.emit(
      'game:submit',
      {
        type: customType,
        text: customText.trim(),
        category: 'funny',
        intensity: room.settings.intensity,
        anonymous: true,
      },
      (res) => {
        if (res?.ok) {
          triggerHaptic('success');
          setCustomText('');
          setCustomOpen(false);
          setFeedback('Prompt added to the deck!');
        } else {
          setFeedback(res?.error || 'Could not submit prompt.');
        }
      }
    );
  };

  const skipsUsed = state.activePlayerId ? state.skipsUsed[state.activePlayerId] ?? 0 : 0;
  const skipsRemaining = Math.max(0, room.settings.maxSkips - skipsUsed);

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <View style={styles.headerRow}>
        <Text style={styles.roundPill}>
          Round {state.round} / {state.totalRounds}
        </Text>
        <CountdownBadge endsAt={state.endsAt} />
      </View>

      {/* Active Player Spotlight */}
      <View style={styles.card}>
        {activePlayer && (
          <View style={styles.spotlightRow}>
            <AvatarBadge avatarId={activePlayer.avatarId} size="md" />
            <View style={{ flex: 1 }}>
              <Text style={styles.kicker}>
                {isMyTurn ? "IT'S YOUR TURN!" : 'IN THE HOT SEAT'}
              </Text>
              <Text style={styles.playerName}>{activePlayer.nickname}</Text>
            </View>
          </View>
        )}

        {state.phase === 'selecting-player' && (
          <Text style={styles.phaseText}>Spinning up the next victim…</Text>
        )}

        {state.phase === 'choosing-type' && (
          <View style={styles.choiceWrap}>
            <Text style={styles.promptTitle}>
              {isMyTurn
                ? 'Pick your fate: Truth or Dare?'
                : `Waiting for ${activePlayer?.nickname ?? 'player'} to choose…`}
            </Text>
            {canAct && (
              <View style={styles.choiceBtns}>
                <Pressable
                  style={[styles.choiceBtn, { backgroundColor: colors.blue }]}
                  onPress={() => emitAction('choose-type', { choice: 'truth' })}
                >
                  <Text style={styles.choiceEmoji}>🗣️</Text>
                  <Text style={styles.choiceLabel}>TRUTH</Text>
                </Pressable>
                <Pressable
                  style={[styles.choiceBtn, { backgroundColor: colors.orange }]}
                  onPress={() => emitAction('choose-type', { choice: 'dare' })}
                >
                  <Text style={styles.choiceEmoji}>🔥</Text>
                  <Text style={styles.choiceLabel}>DARE</Text>
                </Pressable>
              </View>
            )}
          </View>
        )}

        {state.phase === 'performing' && state.currentPrompt && (
          <View style={styles.promptBox}>
            <View style={styles.typeTag}>
              <Text style={styles.typeTagText}>
                {state.currentPrompt.type.toUpperCase()} • {state.currentPrompt.intensity}
              </Text>
            </View>
            <Text style={styles.promptMain}>{state.currentPrompt.text}</Text>

            {canAct && (
              <View style={styles.actionStack}>
                <Pressable
                  style={styles.completeBtn}
                  onPress={() => emitAction('complete')}
                >
                  <Text style={styles.completeBtnText}>✓ Completed!</Text>
                </Pressable>
                <View style={styles.rowBtns}>
                  {room.settings.allowSkip && skipsRemaining > 0 && (
                    <Pressable
                      style={styles.secondaryBtn}
                      onPress={() => emitAction('skip')}
                    >
                      <Text style={styles.secondaryBtnText}>
                        Skip ({skipsRemaining} left)
                      </Text>
                    </Pressable>
                  )}
                  <Pressable
                    style={styles.secondaryBtn}
                    onPress={() => emitAction('pass')}
                  >
                    <Text style={styles.secondaryBtnText}>Forfeit / Pass</Text>
                  </Pressable>
                </View>
              </View>
            )}
          </View>
        )}

        {state.phase === 'round-summary' && (
          <View style={styles.summaryBox}>
            {state.lastOutcome && (
              <>
                <Text style={styles.summaryTitle}>
                  {state.lastOutcome.playerName}{' '}
                  {state.lastOutcome.outcome === 'completed'
                    ? 'crushed it!'
                    : state.lastOutcome.outcome === 'skipped'
                      ? 'used a skip.'
                      : 'passed.'}
                </Text>
                <Text style={styles.summaryPts}>
                  +{state.lastOutcome.pointsAwarded} pts
                </Text>
              </>
            )}
            {isHost ? (
              <Pressable
                style={styles.primaryBtn}
                onPress={() => emitAction('next-round')}
              >
                <Text style={styles.primaryBtnText}>Next Round →</Text>
              </Pressable>
            ) : (
              <Text style={styles.waitNote}>Waiting for host…</Text>
            )}
          </View>
        )}
      </View>

      {/* Host Moderation Queue */}
      {isHost && state.pendingSubmissions && state.pendingSubmissions.length > 0 && (
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>
            Pending Player Prompts ({state.pendingSubmissions.length})
          </Text>
          {state.pendingSubmissions.map((item) => (
            <View key={item.id} style={styles.modItem}>
              <Text style={styles.modText}>
                [{item.type.toUpperCase()}] {item.text}
              </Text>
              <View style={styles.rowBtns}>
                <Pressable
                  style={styles.approveBtn}
                  onPress={() =>
                    emitAction('approve-submission', { submissionId: item.id })
                  }
                >
                  <Text style={styles.approveText}>Approve</Text>
                </Pressable>
                <Pressable
                  style={styles.rejectBtn}
                  onPress={() =>
                    emitAction('reject-submission', { submissionId: item.id })
                  }
                >
                  <Text style={styles.rejectText}>Reject</Text>
                </Pressable>
              </View>
            </View>
          ))}
        </View>
      )}

      {/* Custom Prompt Submission */}
      {room.settings.allowPlayerSubmissions && (
        <View style={styles.card}>
          <Pressable onPress={() => setCustomOpen((o) => !o)}>
            <Text style={styles.customToggle}>
              {customOpen ? '▾ Hide Custom Prompt Box' : '+ Toss a Custom Prompt Into the Deck'}
            </Text>
          </Pressable>
          {customOpen && (
            <View style={{ gap: 10, marginTop: 6 }}>
              <View style={styles.rowBtns}>
                {(['truth', 'dare'] as const).map((t) => (
                  <Pressable
                    key={t}
                    style={[
                      styles.secondaryBtn,
                      customType === t && { borderColor: colors.orange },
                    ]}
                    onPress={() => setCustomType(t)}
                  >
                    <Text style={styles.secondaryBtnText}>{t.toUpperCase()}</Text>
                  </Pressable>
                ))}
              </View>
              <TextInput
                value={customText}
                onChangeText={setCustomText}
                placeholder="Write a spicy Truth or wild Dare…"
                placeholderTextColor={colors.textMuted}
                multiline
                style={styles.input}
              />
              <Pressable style={styles.primaryBtn} onPress={submitPrompt}>
                <Text style={styles.primaryBtnText}>Submit to Deck</Text>
              </Pressable>
            </View>
          )}
        </View>
      )}

      {feedback ? <Text style={styles.feedback}>{feedback}</Text> : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 14, paddingBottom: 30 },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  roundPill: {
    color: colors.textSecondary,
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
  spotlightRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  kicker: {
    color: colors.orange,
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 1.1,
  },
  playerName: {
    color: colors.text,
    fontSize: 20,
    fontWeight: '900',
  },
  phaseText: {
    color: colors.textSecondary,
    fontSize: 14,
  },
  choiceWrap: { gap: 14 },
  promptTitle: {
    color: colors.text,
    fontSize: 16,
    fontWeight: '800',
  },
  choiceBtns: {
    flexDirection: 'row',
    gap: 12,
  },
  choiceBtn: {
    flex: 1,
    paddingVertical: 22,
    borderRadius: 16,
    alignItems: 'center',
    gap: 6,
  },
  choiceEmoji: { fontSize: 28 },
  choiceLabel: {
    color: '#fff',
    fontSize: 17,
    fontWeight: '900',
    letterSpacing: 1,
  },
  promptBox: {
    backgroundColor: colors.bgSecondary,
    padding: 16,
    borderRadius: 14,
    gap: 14,
  },
  typeTag: {
    alignSelf: 'flex-start',
    backgroundColor: 'rgba(255, 101, 72, 0.16)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  typeTagText: {
    color: colors.orange,
    fontSize: 11,
    fontWeight: '900',
  },
  promptMain: {
    color: colors.text,
    fontSize: 19,
    fontWeight: '800',
    lineHeight: 26,
  },
  actionStack: { gap: 10 },
  completeBtn: {
    backgroundColor: colors.lime,
    paddingVertical: 14,
    borderRadius: 12,
    alignItems: 'center',
  },
  completeBtnText: {
    color: '#101014',
    fontWeight: '900',
    fontSize: 15,
  },
  rowBtns: {
    flexDirection: 'row',
    gap: 10,
  },
  secondaryBtn: {
    flex: 1,
    backgroundColor: colors.surfaceSecondary,
    paddingVertical: 11,
    borderRadius: 11,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.border,
  },
  secondaryBtnText: {
    color: colors.text,
    fontWeight: '800',
    fontSize: 13,
  },
  primaryBtn: {
    backgroundColor: colors.orange,
    paddingVertical: 13,
    borderRadius: 12,
    alignItems: 'center',
  },
  primaryBtnText: {
    color: '#fff',
    fontWeight: '800',
    fontSize: 14,
  },
  summaryBox: { alignItems: 'center', gap: 10, paddingVertical: 8 },
  summaryTitle: { color: colors.text, fontSize: 18, fontWeight: '900' },
  summaryPts: { color: colors.lime, fontSize: 16, fontWeight: '800' },
  waitNote: { color: colors.textSecondary, fontSize: 13 },
  sectionTitle: { color: colors.text, fontSize: 14, fontWeight: '800' },
  modItem: {
    backgroundColor: colors.bgSecondary,
    padding: 12,
    borderRadius: 12,
    gap: 8,
  },
  modText: { color: colors.text, fontSize: 13 },
  approveBtn: {
    flex: 1,
    backgroundColor: 'rgba(197,243,106,0.18)',
    paddingVertical: 8,
    borderRadius: 8,
    alignItems: 'center',
  },
  approveText: { color: colors.lime, fontWeight: '800', fontSize: 12 },
  rejectBtn: {
    flex: 1,
    backgroundColor: 'rgba(255,98,106,0.18)',
    paddingVertical: 8,
    borderRadius: 8,
    alignItems: 'center',
  },
  rejectText: { color: colors.error, fontWeight: '800', fontSize: 12 },
  customToggle: { color: colors.purple, fontWeight: '800', fontSize: 13 },
  input: {
    backgroundColor: colors.bgSecondary,
    color: colors.text,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    minHeight: 68,
    textAlignVertical: 'top',
  },
  feedback: {
    color: colors.warning,
    textAlign: 'center',
    fontSize: 12,
    fontWeight: '700',
  },
});
