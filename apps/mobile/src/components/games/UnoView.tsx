import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type {
  RoomState,
  UnoCard,
  UnoColor,
  UnoPrivateState,
  UnoState,
} from '@chaos/shared';
import { getChaosSocket } from '../../lib/socket';
import { CountdownBadge } from '../CountdownBadge';
import { AvatarBadge } from '../AvatarBadge';
import { colors } from '../../theme/colors';
import { triggerHaptic } from '../../lib/feedback';

interface Props {
  room: RoomState;
  state: UnoState;
  priv: UnoPrivateState | null;
  playerId: string | null;
}

const UNO_BG: Record<string, string> = {
  red: '#E53935',
  yellow: '#F59E0B',
  green: '#16A34A',
  blue: '#2563EB',
  wild: '#27272F',
};

function formatCardSymbol(val: UnoCard['value']): string {
  if (val === 'skip') return '⊘';
  if (val === 'reverse') return '⇄';
  if (val === 'draw2') return '+2';
  if (val === 'wild') return '★';
  if (val === 'wild4') return '+4';
  return val;
}

export function UnoView({ room, state, priv, playerId }: Props) {
  const socket = getChaosSocket();
  const isMyTurn = state.currentPlayerId === playerId;
  const hand = priv?.hand ?? [];
  const playableSet = new Set(priv?.playableCardIds ?? []);

  const [pendingWildCard, setPendingWildCard] = useState<UnoCard | null>(null);
  const [error, setError] = useState<string | null>(null);

  const emitAction = (action: string, data?: unknown) => {
    setError(null);
    triggerHaptic('medium');
    socket.emit('game:action', { action, data }, (res) => {
      if (res && !res.ok && res.error) {
        triggerHaptic('error');
        setError(res.error);
      }
    });
  };

  const handleCardPress = (card: UnoCard) => {
    if (!isMyTurn || !playableSet.has(card.id)) return;
    if (card.color === 'wild') {
      triggerHaptic('light');
      setPendingWildCard(card);
      return;
    }
    emitAction('play-card', { cardId: card.id });
  };

  const confirmWildColor = (chosenColor: UnoColor) => {
    if (!pendingWildCard) return;
    const cardId = pendingWildCard.id;
    setPendingWildCard(null);
    emitAction('play-card', { cardId, chosenColor });
  };

  const currentPlayer = room.players.find((p) => p.id === state.currentPlayerId);

  return (
    <ScrollView contentContainerStyle={styles.container}>
      {/* Opponents Strip */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.playersStrip}
      >
        {state.turnOrder.map((pid) => {
          const pl = room.players.find((p) => p.id === pid);
          if (!pl) return null;
          const active = state.currentPlayerId === pid;
          const count = state.cardCounts[pid] ?? 0;
          const yelledUno = state.unoCalledIds.includes(pid);

          return (
            <View
              key={pid}
              style={[styles.playerChip, active && styles.playerChipActive]}
            >
              <AvatarBadge avatarId={pl.avatarId} size="sm" />
              <View>
                <Text style={styles.chipName} numberOfLines={1}>
                  {pl.nickname}
                </Text>
                <Text style={styles.chipCards}>
                  🃏 {count} {yelledUno ? '• UNO!' : ''}
                </Text>
              </View>
            </View>
          );
        })}
      </ScrollView>

      {/* Catch Vulnerable UNO Banner */}
      {state.vulnerableUnoPlayerId && state.vulnerableUnoPlayerId !== playerId && (
        <Pressable
          style={styles.catchBanner}
          onPress={() => emitAction('catch-uno')}
        >
          <Text style={styles.catchText}>
            🚨 SOMEONE FORGOT TO YELL UNO! TAP TO CATCH (+2 PENALTY)!
          </Text>
        </Pressable>
      )}

      {/* Table Status */}
      <View style={styles.tableCard}>
        <View style={styles.tableTopRow}>
          <Text style={styles.turnLabel}>
            {isMyTurn
              ? '⚡ YOUR TURN!'
              : `${currentPlayer?.nickname ?? 'Player'}'s Turn`}{' '}
            ({state.direction === 1 ? '↻' : '↺'})
          </Text>
          <CountdownBadge endsAt={state.endsAt} />
        </View>

        {state.pendingDrawCount > 0 && (
          <View style={styles.stackWarning}>
            <Text style={styles.stackWarningText}>
              🔥 +{state.pendingDrawCount} Draw Stack Active! Stack or Draw!
            </Text>
          </View>
        )}

        <View style={styles.pilesRow}>
          {/* Draw Pile */}
          <Pressable
            disabled={!isMyTurn}
            style={[styles.pileCard, styles.drawPile, isMyTurn && styles.drawPileReady]}
            onPress={() => emitAction('draw-card')}
          >
            <Text style={styles.drawTitle}>DRAW</Text>
            <Text style={styles.drawCount}>{state.drawPileCount}</Text>
          </Pressable>

          {/* Discard Top Card */}
          <View
            style={[
              styles.pileCard,
              { backgroundColor: UNO_BG[state.topCard.color] ?? UNO_BG.wild },
            ]}
          >
            <Text style={styles.topCorner}>{formatCardSymbol(state.topCard.value)}</Text>
            <Text style={styles.centerSymbol}>
              {formatCardSymbol(state.topCard.value)}
            </Text>
          </View>

          {/* Active Color Indicator */}
          <View style={styles.colorStatus}>
            <Text style={styles.colorStatusLabel}>COLOR</Text>
            <View
              style={[
                styles.colorCircle,
                { backgroundColor: UNO_BG[state.activeColor] },
              ]}
            />
            <Text style={styles.colorName}>{state.activeColor.toUpperCase()}</Text>
          </View>
        </View>

        <Text style={styles.actionLog}>{state.lastActionText}</Text>

        {/* UNO Yell & Pass Turn Controls */}
        <View style={styles.quickRow}>
          {hand.length <= 2 && hand.length > 0 && (
            <Pressable
              style={styles.unoYellBtn}
              onPress={() => emitAction('call-uno')}
            >
              <Text style={styles.unoYellText}>📣 YELL UNO!</Text>
            </Pressable>
          )}
          {isMyTurn && state.hasDrawnThisTurn && (
            <Pressable
              style={styles.passBtn}
              onPress={() => emitAction('pass-turn')}
            >
              <Text style={styles.passBtnText}>Pass Turn →</Text>
            </Pressable>
          )}
        </View>
      </View>

      {/* Wild Color Picker */}
      {pendingWildCard && (
        <View style={styles.wildPicker}>
          <Text style={styles.wildTitle}>Choose Active Color for Wild:</Text>
          <View style={styles.wildRow}>
            {(['red', 'yellow', 'green', 'blue'] as UnoColor[]).map((c) => (
              <Pressable
                key={c}
                style={[styles.wildSwatch, { backgroundColor: UNO_BG[c] }]}
                onPress={() => confirmWildColor(c)}
              >
                <Text style={styles.wildSwatchText}>{c.toUpperCase()}</Text>
              </Pressable>
            ))}
          </View>
          <Pressable onPress={() => setPendingWildCard(null)}>
            <Text style={styles.cancelWild}>Cancel</Text>
          </Pressable>
        </View>
      )}

      {/* Player Hand */}
      <View style={styles.handSection}>
        <Text style={styles.handHeader}>Your Hand ({hand.length} cards)</Text>
        <View style={styles.handGrid}>
          {hand.map((card) => {
            const playable = isMyTurn && playableSet.has(card.id);
            return (
              <Pressable
                key={card.id}
                disabled={!playable}
                style={[
                  styles.handCard,
                  { backgroundColor: UNO_BG[card.color] ?? UNO_BG.wild },
                  playable ? styles.handCardPlayable : styles.handCardDim,
                ]}
                onPress={() => handleCardPress(card)}
              >
                <Text style={styles.handCorner}>{formatCardSymbol(card.value)}</Text>
                <Text style={styles.handSymbol}>{formatCardSymbol(card.value)}</Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      {error ? <Text style={styles.errorText}>{error}</Text> : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 14, gap: 14, paddingBottom: 34 },
  playersStrip: { gap: 8, paddingVertical: 2 },
  playerChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 11,
    paddingVertical: 8,
    borderRadius: 14,
    backgroundColor: colors.surface,
    borderWidth: 1.5,
    borderColor: colors.border,
    maxWidth: 155,
  },
  playerChipActive: {
    borderColor: colors.lime,
    backgroundColor: 'rgba(197, 243, 106, 0.12)',
  },
  chipName: { color: colors.text, fontWeight: '800', fontSize: 13 },
  chipCards: { color: colors.orange, fontWeight: '800', fontSize: 11 },
  catchBanner: {
    backgroundColor: colors.error,
    padding: 13,
    borderRadius: 13,
    alignItems: 'center',
  },
  catchText: { color: '#fff', fontWeight: '900', fontSize: 13, textAlign: 'center' },
  tableCard: {
    backgroundColor: colors.surface,
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 14,
  },
  tableTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  turnLabel: { color: colors.lime, fontSize: 15, fontWeight: '900' },
  stackWarning: {
    backgroundColor: 'rgba(255, 101, 72, 0.16)',
    padding: 10,
    borderRadius: 11,
    borderWidth: 1,
    borderColor: colors.orange,
  },
  stackWarningText: {
    color: colors.orange,
    fontWeight: '900',
    fontSize: 13,
    textAlign: 'center',
  },
  pilesRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 16,
  },
  pileCard: {
    width: 84,
    height: 118,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2.5,
    borderColor: 'rgba(255,255,255,0.85)',
  },
  drawPile: {
    backgroundColor: colors.surfaceSecondary,
    borderColor: colors.border,
  },
  drawPileReady: {
    borderColor: colors.lime,
  },
  drawTitle: { color: colors.textSecondary, fontSize: 12, fontWeight: '900' },
  drawCount: { color: colors.text, fontSize: 22, fontWeight: '900', marginTop: 4 },
  topCorner: {
    position: 'absolute',
    top: 6,
    left: 8,
    color: '#fff',
    fontSize: 13,
    fontWeight: '900',
  },
  centerSymbol: {
    color: '#fff',
    fontSize: 32,
    fontWeight: '900',
  },
  colorStatus: { alignItems: 'center', gap: 5 },
  colorStatusLabel: { color: colors.textMuted, fontSize: 10, fontWeight: '900' },
  colorCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 2,
    borderColor: '#fff',
  },
  colorName: { color: colors.text, fontSize: 11, fontWeight: '800' },
  actionLog: {
    color: colors.textSecondary,
    fontSize: 13,
    textAlign: 'center',
    fontWeight: '700',
  },
  quickRow: { flexDirection: 'row', gap: 10 },
  unoYellBtn: {
    flex: 1,
    backgroundColor: colors.orange,
    paddingVertical: 12,
    borderRadius: 12,
    alignItems: 'center',
  },
  unoYellText: { color: '#fff', fontWeight: '900', fontSize: 14 },
  passBtn: {
    flex: 1,
    backgroundColor: colors.surfaceSecondary,
    paddingVertical: 12,
    borderRadius: 12,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.border,
  },
  passBtnText: { color: colors.text, fontWeight: '800', fontSize: 14 },
  wildPicker: {
    backgroundColor: colors.surfaceSecondary,
    borderRadius: 16,
    padding: 14,
    borderWidth: 1.5,
    borderColor: colors.purple,
    gap: 10,
  },
  wildTitle: { color: colors.text, fontWeight: '900', fontSize: 14, textAlign: 'center' },
  wildRow: { flexDirection: 'row', gap: 8 },
  wildSwatch: {
    flex: 1,
    paddingVertical: 14,
    borderRadius: 11,
    alignItems: 'center',
  },
  wildSwatchText: { color: '#fff', fontWeight: '900', fontSize: 11 },
  cancelWild: {
    color: colors.textSecondary,
    textAlign: 'center',
    fontSize: 12,
    fontWeight: '700',
  },
  handSection: { gap: 10 },
  handHeader: { color: colors.text, fontSize: 14, fontWeight: '900' },
  handGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  handCard: {
    width: 64,
    height: 92,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.65)',
  },
  handCardPlayable: {
    borderColor: '#FFFFFF',
    borderWidth: 2.5,
    transform: [{ translateY: -4 }],
  },
  handCardDim: {
    opacity: 0.52,
  },
  handCorner: {
    position: 'absolute',
    top: 4,
    left: 6,
    color: '#fff',
    fontSize: 11,
    fontWeight: '900',
  },
  handSymbol: {
    color: '#fff',
    fontSize: 23,
    fontWeight: '900',
  },
  errorText: { color: colors.error, fontWeight: '700', fontSize: 13, textAlign: 'center' },
});
