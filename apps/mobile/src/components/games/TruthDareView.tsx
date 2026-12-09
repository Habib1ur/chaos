import React, { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import type { RoomState, TruthDareState } from '@chaos/shared';
import { ArcadeBadge, ArcadeButton, ArcadeCard } from '../arcade/ArcadeUI';
import { CountdownTimer } from '../arcade/CountdownTimer';
import { AvatarBadge } from '../AvatarBadge';
import { CUSTOM_DECK_STORAGE_KEY, type CustomDeckItem } from '../../app/decks';
import { getStoredItem } from '../../lib/storage';
import { getChaosSocket } from '../../lib/socket';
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
  const [savedDeck, setSavedDeck] = useState<CustomDeckItem[]>([]);
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    void getStoredItem(CUSTOM_DECK_STORAGE_KEY).then((raw) => {
      if (!raw) return;
      try {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) setSavedDeck(parsed);
      } catch {
        // ignore
      }
    });
  }, []);

  const emitAction = (action: string, data?: unknown) => {
    socket.emit('game:action', { action, data }, (res) => {
      if (res && !res.ok && res.error) setFeedback(res.error);
    });
  };

  const submitPrompt = (typeOverride?: 'truth' | 'dare', textOverride?: string) => {
    const finalType = typeOverride ?? customType;
    const finalText = (textOverride ?? customText).trim();
    if (finalText.length < 5) {
      setFeedback('Prompt must be at least 5 characters.');
      return;
    }
    socket.emit(
      'game:submit',
      {
        type: finalType,
        text: finalText,
        category: 'funny',
        intensity: room.settings.intensity,
        anonymous: true,
      },
      (res) => {
        if (res?.ok) {
          triggerHaptic('success');
          if (!textOverride) setCustomText('');
          setFeedback('✓ Prompt tossed into the room deck!');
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
        <ArcadeBadge
          label={`Classic Truth or Dare • R${state.round}/${state.totalRounds}`}
          color={colors.orange}
          bg="rgba(255,101,72,0.16)"
        />
      </View>

      <CountdownTimer endsAt={state.endsAt} totalSeconds={room.settings.timerSeconds || 45} />

      <ArcadeCard style={{ gap: 14 }}>
        {activePlayer && (
          <View style={styles.spotlightRow}>
            <AvatarBadge avatarId={activePlayer.avatarId} size="md" />
            <View style={{ flex: 1 }}>
              <Text style={styles.kicker}>
                {isMyTurn ? "⚡ IT'S YOUR TURN!" : '🎯 IN THE HOT SEAT'}
              </Text>
              <Text style={styles.playerName}>{activePlayer.nickname}</Text>
            </View>
          </View>
        )}

        {state.phase === 'selecting-player' && (
          <Text style={styles.phaseText}>Spinning up the next challenger…</Text>
        )}

        {state.phase === 'choosing-type' && (
          <View style={{ gap: 14 }}>
            <Text style={styles.promptTitle}>
              {isMyTurn
                ? 'Choose your fate: Truth or Dare?'
                : `Waiting for ${activePlayer?.nickname ?? 'player'} to pick…`}
            </Text>
            {canAct && (
              <View style={styles.choiceBtns}>
                <ArcadeButton
                  label="🗣️ TRUTH (+10)"
                  variant="purple"
                  size="lg"
                  style={{ flex: 1, paddingVertical: 20 }}
                  onPress={() => emitAction('choose-type', { choice: 'truth' })}
                />
                <ArcadeButton
                  label="🔥 DARE (+15)"
                  variant="primary"
                  size="lg"
                  style={{ flex: 1, paddingVertical: 20 }}
                  onPress={() => emitAction('choose-type', { choice: 'dare' })}
                />
              </View>
            )}
          </View>
        )}

        {state.phase === 'performing' && state.currentPrompt && (
          <View style={styles.promptBox}>
            <ArcadeBadge
              label={`${state.currentPrompt.type} • ${state.currentPrompt.intensity}`}
              color={
                state.currentPrompt.type === 'truth' ? colors.purple : colors.orange
              }
              bg={
                state.currentPrompt.type === 'truth'
                  ? 'rgba(155,114,255,0.18)'
                  : 'rgba(255,101,72,0.18)'
              }
            />
            <Text style={styles.promptMain}>{state.currentPrompt.text}</Text>

            {canAct && (
              <View style={{ gap: 10 }}>
                <ArcadeButton
                  label="✓ Completed!"
                  variant="lime"
                  size="lg"
                  fullWidth
                  onPress={() => emitAction('complete')}
                />
                <View style={styles.rowBtns}>
                  {room.settings.allowSkip && skipsRemaining > 0 && (
                    <ArcadeButton
                      label={`Skip (${skipsRemaining} left)`}
                      variant="secondary"
                      size="sm"
                      style={{ flex: 1 }}
                      onPress={() => emitAction('skip')}
                    />
                  )}
                  <ArcadeButton
                    label="Pass / Forfeit"
                    variant="secondary"
                    size="sm"
                    style={{ flex: 1 }}
                    onPress={() => emitAction('pass')}
                  />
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
            {canAct ? (
              <ArcadeButton
                label="Next Round →"
                fullWidth
                onPress={() => emitAction('next-round')}
              />
            ) : (
              <Text style={styles.waitNote}>Waiting for next round…</Text>
            )}
          </View>
        )}
      </ArcadeCard>

      {/* Host Moderation Queue */}
      {isHost && state.pendingSubmissions && state.pendingSubmissions.length > 0 && (
        <ArcadeCard style={{ gap: 10 }}>
          <Text style={styles.sectionTitle}>
            Pending Player Prompts ({state.pendingSubmissions.length})
          </Text>
          {state.pendingSubmissions.map((item) => (
            <View key={item.id} style={styles.modItem}>
              <Text style={styles.modText}>
                [{item.type.toUpperCase()}] {item.text}
              </Text>
              <View style={styles.rowBtns}>
                <ArcadeButton
                  label="Approve"
                  variant="lime"
                  size="sm"
                  style={{ flex: 1 }}
                  onPress={() =>
                    emitAction('approve-submission', { submissionId: item.id })
                  }
                />
                <ArcadeButton
                  label="Reject"
                  variant="danger"
                  size="sm"
                  style={{ flex: 1 }}
                  onPress={() =>
                    emitAction('reject-submission', { submissionId: item.id })
                  }
                />
              </View>
            </View>
          ))}
        </ArcadeCard>
      )}

      {/* Custom Prompt Drawer + Saved Custom Deck 1-Tap Import */}
      {room.settings.allowPlayerSubmissions && (
        <ArcadeCard style={{ gap: 10 }}>
          <Pressable onPress={() => setCustomOpen((o) => !o)}>
            <Text style={styles.customToggle}>
              {customOpen
                ? '▾ Hide Custom Prompt Drawer'
                : `+ Add Custom Prompt ${savedDeck.length > 0 ? `(or Pick from ${savedDeck.length} Saved)` : ''}`}
            </Text>
          </Pressable>

          {customOpen && (
            <View style={{ gap: 10 }}>
              <View style={styles.rowBtns}>
                {(['truth', 'dare'] as const).map((t) => (
                  <ArcadeButton
                    key={t}
                    label={t.toUpperCase()}
                    variant={
                      customType === t
                        ? t === 'truth'
                          ? 'purple'
                          : 'primary'
                        : 'secondary'
                    }
                    size="sm"
                    style={{ flex: 1 }}
                    onPress={() => setCustomType(t)}
                  />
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

              <ArcadeButton
                label="Submit Prompt to Room"
                size="sm"
                onPress={() => submitPrompt()}
              />

              {savedDeck.length > 0 && (
                <View style={{ gap: 6, marginTop: 4 }}>
                  <Text style={styles.deckLabel}>YOUR SAVED CUSTOM DECK (TAP TO TOSS IN):</Text>
                  {savedDeck.slice(0, 6).map((d) => (
                    <Pressable
                      key={d.id}
                      style={styles.deckRow}
                      onPress={() => submitPrompt(d.type, d.text)}
                    >
                      <Text
                        style={[
                          styles.deckType,
                          { color: d.type === 'truth' ? colors.purple : colors.orange },
                        ]}
                      >
                        {d.type.toUpperCase()}
                      </Text>
                      <Text style={styles.deckText} numberOfLines={1}>
                        {d.text}
                      </Text>
                      <Text style={styles.deckSend}>+ Toss</Text>
                    </Pressable>
                  ))}
                </View>
              )}
            </View>
          )}
        </ArcadeCard>
      )}

      {feedback ? <Text style={styles.feedback}>{feedback}</Text> : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 15, gap: 12, paddingBottom: 32 },
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  spotlightRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  kicker: { color: colors.orange, fontSize: 11, fontWeight: '900', letterSpacing: 1.1 },
  playerName: { color: colors.text, fontSize: 21, fontWeight: '900' },
  phaseText: { color: colors.textSecondary, fontSize: 14 },
  promptTitle: { color: colors.text, fontSize: 16.5, fontWeight: '900' },
  choiceBtns: { flexDirection: 'row', gap: 10 },
  promptBox: {
    backgroundColor: '#15151B',
    padding: 15,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: colors.border,
    gap: 13,
  },
  promptMain: { color: colors.text, fontSize: 20, fontWeight: '900', lineHeight: 27 },
  rowBtns: { flexDirection: 'row', gap: 8 },
  summaryBox: { alignItems: 'center', gap: 10, paddingVertical: 6 },
  summaryTitle: { color: colors.text, fontSize: 18, fontWeight: '900' },
  summaryPts: { color: colors.lime, fontSize: 16, fontWeight: '900' },
  waitNote: { color: colors.textSecondary, fontSize: 13 },
  sectionTitle: { color: colors.text, fontSize: 14, fontWeight: '900' },
  modItem: { backgroundColor: '#15151B', padding: 11, borderRadius: 12, gap: 8 },
  modText: { color: colors.text, fontSize: 13 },
  customToggle: { color: colors.purple, fontWeight: '900', fontSize: 13 },
  input: {
    backgroundColor: '#131318',
    color: colors.text,
    padding: 12,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.12)',
    minHeight: 68,
    textAlignVertical: 'top',
  },
  deckLabel: { color: colors.textMuted, fontSize: 10, fontWeight: '900', letterSpacing: 1 },
  deckRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 9,
    borderRadius: 10,
    backgroundColor: '#15151B',
    borderWidth: 1,
    borderColor: colors.border,
  },
  deckType: { fontSize: 10.5, fontWeight: '900' },
  deckText: { flex: 1, color: colors.text, fontSize: 12.5, fontWeight: '700' },
  deckSend: { color: colors.lime, fontSize: 11.5, fontWeight: '900' },
  feedback: { color: colors.lime, textAlign: 'center', fontSize: 12.5, fontWeight: '800' },
});
