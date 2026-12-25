import React, { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { RockPaperScissorsState, RoomState, RpsChoice } from '@chaos/shared';
import { getChaosSocket } from '../../lib/socket';
import { AvatarBadge } from '../AvatarBadge';
import { ArcadeButton, ArcadeCard } from '../arcade/ArcadeUI';
import { colors } from '../../theme/colors';
import { chaosSound } from '../../lib/sound';
import { triggerHaptic } from '../../lib/feedback';

const OPTIONS: Array<{ id: RpsChoice; label: string; emoji: string; accent: string }> = [
  { id: 'rock', label: 'Rock', emoji: '✊', accent: colors.orange },
  { id: 'paper', label: 'Paper', emoji: '✋', accent: colors.purple },
  { id: 'scissors', label: 'Scissors', emoji: '✌️', accent: colors.lime },
];

const EMOJI: Record<RpsChoice, string> = {
  rock: '✊',
  paper: '✋',
  scissors: '✌️',
};

interface Props {
  room: RoomState;
  state: RockPaperScissorsState;
  playerId: string | null;
  isHost: boolean;
}

export function RpsView({ room, state, playerId, isHost }: Props) {
  const socket = getChaosSocket();
  const [myPick, setMyPick] = useState<RpsChoice | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (state.phase === 'choosing' && !state.lockedPlayerIds.includes(playerId ?? '')) {
      setMyPick(null);
    }
  }, [state.round, state.phase, state.lockedPlayerIds, playerId]);

  const p1 = room.players.find((p) => p.id === state.player1Id);
  const p2 = room.players.find((p) => p.id === state.player2Id);
  const isParticipant = playerId === state.player1Id || playerId === state.player2Id;
  const p1Locked = state.lockedPlayerIds.includes(state.player1Id);
  const p2Locked = state.lockedPlayerIds.includes(state.player2Id);
  const p1Wins = state.wins[state.player1Id] ?? 0;
  const p2Wins = state.wins[state.player2Id] ?? 0;

  const p1Reveal = state.revealedChoices?.[state.player1Id] ?? null;
  const p2Reveal = state.revealedChoices?.[state.player2Id] ?? null;

  const handlePick = (choice: RpsChoice) => {
    if (!isParticipant || state.phase !== 'choosing') return;
    setError(null);
    setMyPick(choice);
    chaosSound.cardFlip();
    triggerHaptic('medium', false);
    socket.emit('game:action', { action: 'pick', data: { choice } }, (res) => {
      if (res && !res.ok && res.error) {
        chaosSound.error();
        setError(res.error);
      }
    });
  };

  const handleNextRound = () => {
    setError(null);
    setMyPick(null);
    triggerHaptic('light');
    socket.emit('game:action', { action: 'next-round' }, (res) => {
      if (res && !res.ok && res.error) setError(res.error);
    });
  };

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <ArcadeCard style={{ gap: 10 }}>
        <View style={styles.metaRow}>
          <Text style={styles.metaText}>ROUND {state.round}</Text>
          <Text style={[styles.metaText, { color: colors.lime }]}>
            FIRST TO {state.targetWins}
          </Text>
          <Text style={styles.metaText}>{state.draws} TIES</Text>
        </View>
        <View style={styles.statusWrap}>
          <View
            style={[
              styles.statusPill,
              state.phase === 'reveal' && !state.isDraw
                ? { backgroundColor: colors.lime }
                : state.phase === 'choosing'
                  ? { backgroundColor: colors.orange }
                  : { backgroundColor: '#24242F' },
            ]}
          >
            <Text
              style={[
                styles.statusText,
                (state.phase === 'choosing' || (state.phase === 'reveal' && !state.isDraw)) && {
                  color: '#101014',
                },
              ]}
            >
              {state.lastActionText}
            </Text>
          </View>
        </View>
      </ArcadeCard>

      <ArcadeCard style={styles.arenaCard}>
        <View style={styles.arenaRow}>
          <View style={styles.side}>
            <AvatarBadge avatarId={p1?.avatarId ?? 'fox'} size="md" />
            <Text style={styles.playerName} numberOfLines={1}>
              {p1?.nickname ?? 'P1'}
            </Text>
            <Text style={[styles.winText, { color: colors.orange }]}>{p1Wins}W</Text>
            <View
              style={[
                styles.slot,
                state.winnerId === state.player1Id && styles.slotWin,
                !p1Reveal && p1Locked && { borderColor: colors.orange },
              ]}
            >
              <Text style={styles.slotEmoji}>
                {p1Reveal
                  ? EMOJI[p1Reveal]
                  : playerId === state.player1Id && myPick
                    ? EMOJI[myPick]
                    : p1Locked
                      ? '✓'
                      : '🔒'}
              </Text>
            </View>
          </View>

          <Text style={styles.vs}>VS</Text>

          <View style={styles.side}>
            <AvatarBadge avatarId={p2?.avatarId ?? 'tiger'} size="md" />
            <Text style={styles.playerName} numberOfLines={1}>
              {p2?.nickname ?? 'P2'}
            </Text>
            <Text style={[styles.winText, { color: colors.purple }]}>{p2Wins}W</Text>
            <View
              style={[
                styles.slot,
                state.winnerId === state.player2Id && styles.slotWin,
                !p2Reveal && p2Locked && { borderColor: colors.purple },
              ]}
            >
              <Text style={styles.slotEmoji}>
                {p2Reveal
                  ? EMOJI[p2Reveal]
                  : playerId === state.player2Id && myPick
                    ? EMOJI[myPick]
                    : p2Locked
                      ? '✓'
                      : '🔒'}
              </Text>
            </View>
          </View>
        </View>
      </ArcadeCard>

      {isParticipant && state.phase === 'choosing' && (
        <View style={styles.pickerRow}>
          {OPTIONS.map((opt) => {
            const active = myPick === opt.id;
            return (
              <Pressable
                key={opt.id}
                onPress={() => handlePick(opt.id)}
                style={[
                  styles.pickBtn,
                  active && { borderColor: opt.accent, backgroundColor: '#22212E' },
                ]}
              >
                <Text style={styles.pickEmoji}>{opt.emoji}</Text>
                <Text style={styles.pickLabel}>{opt.label}</Text>
              </Pressable>
            );
          })}
        </View>
      )}

      {state.phase === 'reveal' && (isHost || isParticipant) && (
        <ArcadeButton
          label={
            state.queuePlayerIds.length > 0 && !state.isDraw
              ? 'Next Challenger →'
              : 'Next Round →'
          }
          fullWidth
          onPress={handleNextRound}
        />
      )}

      {state.queuePlayerIds.length > 0 && (
        <ArcadeCard style={styles.queueRow}>
          <Text style={styles.metaText}>QUEUE:</Text>
          <Text style={styles.queueText} numberOfLines={1}>
            {state.queuePlayerIds
              .map((id) => room.players.find((p) => p.id === id)?.nickname ?? 'Player')
              .join(' · ')}
          </Text>
        </ArcadeCard>
      )}

      {error ? <Text style={styles.errorText}>{error}</Text> : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 14, gap: 14, paddingBottom: 34 },
  metaRow: { flexDirection: 'row', justifyContent: 'space-between' },
  metaText: {
    color: colors.textMuted,
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 0.8,
  },
  statusWrap: { alignItems: 'center' },
  statusPill: { borderRadius: 999, paddingHorizontal: 14, paddingVertical: 6 },
  statusText: { color: colors.textSecondary, fontSize: 12, fontWeight: '900' },
  arenaCard: { paddingVertical: 20, backgroundColor: '#0F0F14' },
  arenaRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-around' },
  side: { alignItems: 'center', gap: 6, width: '38%' },
  playerName: { color: colors.text, fontSize: 13, fontWeight: '800' },
  winText: { fontSize: 11.5, fontWeight: '900' },
  slot: {
    width: 82,
    height: 82,
    borderRadius: 18,
    backgroundColor: '#17171F',
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.12)',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  slotWin: {
    borderColor: colors.lime,
    backgroundColor: 'rgba(197,243,106,0.16)',
  },
  slotEmoji: { fontSize: 38, color: colors.text },
  vs: { color: colors.textMuted, fontSize: 20, fontWeight: '900', letterSpacing: 2 },
  pickerRow: { flexDirection: 'row', gap: 10 },
  pickBtn: {
    flex: 1,
    paddingVertical: 16,
    borderRadius: 18,
    backgroundColor: '#17171F',
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.12)',
    alignItems: 'center',
    gap: 6,
  },
  pickEmoji: { fontSize: 38 },
  pickLabel: { color: colors.text, fontSize: 12.5, fontWeight: '800' },
  queueRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 10 },
  queueText: { color: colors.text, fontSize: 12, fontWeight: '800', flex: 1 },
  errorText: { color: colors.error, textAlign: 'center', fontSize: 12, fontWeight: '800' },
});
