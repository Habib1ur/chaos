import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { MemoryMatchState, RoomState } from '@chaos/shared';
import { getChaosSocket } from '../../lib/socket';
import { AvatarBadge } from '../AvatarBadge';
import { ArcadeCard } from '../arcade/ArcadeUI';
import { colors } from '../../theme/colors';
import { chaosSound } from '../../lib/sound';
import { triggerHaptic } from '../../lib/feedback';

interface Props {
  room: RoomState;
  state: MemoryMatchState;
  playerId: string | null;
}

export function MemoryView({ room, state, playerId }: Props) {
  const socket = getChaosSocket();
  const [error, setError] = useState<string | null>(null);

  const isMyTurn = state.phase === 'playing' && state.activePlayerId === playerId;
  const matchedPairs = state.cards.filter((c) => c.matchedBy !== null).length / 2;
  const totalPairs = state.cards.length / 2;
  const isSix = state.gridCols === 6;

  const handleFlip = (index: number) => {
    if (!isMyTurn) return;
    const card = state.cards[index];
    if (!card || card.isFlipped || card.matchedBy !== null) return;
    setError(null);
    chaosSound.cardFlip();
    triggerHaptic('light', false);
    socket.emit('game:action', { action: 'flip', data: { index } }, (res) => {
      if (res && !res.ok && res.error) {
        chaosSound.error();
        setError(res.error);
      }
    });
  };

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <ArcadeCard style={{ gap: 10 }}>
        <View style={styles.metaRow}>
          <Text style={[styles.metaText, { color: state.themeAccent }]}>
            {state.themeBackIcon} {state.themeName.toUpperCase()}
          </Text>
          <Text style={[styles.metaText, { color: colors.lime }]}>{matchedPairs} / {totalPairs}</Text>
        </View>

        <View style={styles.playersGrid}>
          {state.turnOrder.map((pid) => {
            const p = room.players.find((x) => x.id === pid);
            const active = state.activePlayerId === pid && state.phase !== 'finished';
            const color = state.playerColors[pid] ?? colors.orange;
            const count = state.pairCounts[pid] ?? 0;
            return (
              <View
                key={pid}
                style={[
                  styles.playerBox,
                  {
                    borderColor: active ? color : 'rgba(255,255,255,0.1)',
                    backgroundColor: active ? `${color}22` : '#14141A',
                  },
                ]}
              >
                <AvatarBadge avatarId={p?.avatarId ?? 'fox'} size="sm" />
                <View style={{ flex: 1 }}>
                  <Text style={styles.playerName} numberOfLines={1}>
                    {p?.nickname ?? 'Player'}
                  </Text>
                  <Text style={[styles.pairCount, { color }]}>
                    {count} {count === 1 ? 'pair' : 'pairs'}
                  </Text>
                </View>
              </View>
            );
          })}
        </View>

        <View style={styles.statusWrap}>
          <View
            style={[
              styles.statusPill,
              state.phase === 'finished'
                ? { backgroundColor: colors.lime }
                : isMyTurn
                  ? { backgroundColor: colors.orange }
                  : { backgroundColor: '#24242F' },
            ]}
          >
            <Text
              style={[
                styles.statusText,
                (state.phase === 'finished' || isMyTurn) && { color: '#101014' },
              ]}
            >
              {isMyTurn ? 'Your Turn — Flip 2 Cards!' : state.lastActionText}
            </Text>
          </View>
        </View>
      </ArcadeCard>

      <ArcadeCard style={styles.boardCard}>
        <View style={styles.grid}>
          {state.cards.map((card) => {
            const ownerColor = card.matchedBy
              ? state.playerColors[card.matchedBy] ?? colors.lime
              : null;
            const canTap = isMyTurn && !card.isFlipped && !card.matchedBy;

            return (
              <Pressable
                key={card.index}
                disabled={!canTap}
                onPress={() => handleFlip(card.index)}
                style={({ pressed }) => [
                  styles.card,
                  isSix && { width: '15.2%', borderRadius: 10 },
                  card.isFlipped && !card.matchedBy && styles.cardFlipped,
                  !card.isFlipped && canTap && { borderColor: `${state.themeAccent}55` },
                  ownerColor
                    ? { borderColor: ownerColor, backgroundColor: `${ownerColor}24` }
                    : null,
                  pressed && canTap && { transform: [{ scale: 0.93 }] },
                ]}
              >
                {card.isFlipped && card.symbol ? (
                  <Text style={[styles.symbol, isSix && { fontSize: 20 }]}>{card.symbol}</Text>
                ) : (
                  <View
                    style={[
                      styles.cardBackInner,
                      {
                        borderColor: `${state.themeAccent}55`,
                        backgroundColor: `${state.themeAccent}14`,
                      },
                    ]}
                  >
                    <Text style={[styles.hiddenMark, { color: `${state.themeAccent}CC` }]}>
                      {state.themeBackIcon}
                    </Text>
                  </View>
                )}
              </Pressable>
            );
          })}
        </View>
      </ArcadeCard>

      {error ? <Text style={styles.errorText}>{error}</Text> : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 14, gap: 12, paddingBottom: 34 },
  metaRow: { flexDirection: 'row', justifyContent: 'space-between' },
  metaText: {
    color: colors.textMuted,
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 0.8,
  },
  playersGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  playerBox: {
    width: '48.5%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 8,
    borderRadius: 12,
    borderWidth: 2,
  },
  playerName: { color: colors.text, fontSize: 12, fontWeight: '800' },
  pairCount: { fontSize: 11, fontWeight: '900' },
  statusWrap: { alignItems: 'center' },
  statusPill: { borderRadius: 999, paddingHorizontal: 14, paddingVertical: 5 },
  statusText: { color: colors.textSecondary, fontSize: 12, fontWeight: '900' },
  boardCard: { padding: 12, backgroundColor: '#0F0F14' },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    rowGap: 8,
  },
  card: {
    width: '23%',
    aspectRatio: 1,
    borderRadius: 14,
    backgroundColor: '#191922',
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardFlipped: {
    backgroundColor: '#252333',
    borderColor: colors.purple,
  },
  symbol: { fontSize: 30 },
  cardBackInner: {
    width: '62%',
    height: '62%',
    borderRadius: 10,
    borderWidth: 1,
    borderStyle: 'dashed',
    alignItems: 'center',
    justifyContent: 'center',
  },
  hiddenMark: { fontSize: 20, fontWeight: '900' },
  errorText: { color: colors.error, textAlign: 'center', fontSize: 12, fontWeight: '800' },
});
