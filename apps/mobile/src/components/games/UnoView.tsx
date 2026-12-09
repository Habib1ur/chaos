import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Svg, { Defs, LinearGradient, Path, Polygon, Stop } from 'react-native-svg';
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
import { ArcadeButton } from '../arcade/ArcadeUI';
import { colors } from '../../theme/colors';
import { triggerHaptic } from '../../lib/feedback';
import {
  CardBackFan,
  UNO_COLOR_THEME,
  UnoCardBack,
  UnoCardFace,
} from './UnoCard';

interface Props {
  room: RoomState;
  state: UnoState;
  priv: UnoPrivateState | null;
  playerId: string | null;
}

interface ActionBurst {
  id: string;
  label: string;
  tone: 'danger' | 'warn' | 'wild' | 'uno';
}

export function UnoView({ room, state, priv, playerId }: Props) {
  const socket = getChaosSocket();
  const isMyTurn = state.phase === 'PLAYING' && state.currentPlayerId === playerId;
  const hand = useMemo(() => priv?.hand ?? [], [priv?.hand]);
  const playableSet = useMemo(
    () => new Set(priv?.playableCardIds ?? []),
    [priv?.playableCardIds]
  );

  const [pendingWildCard, setPendingWildCard] = useState<UnoCard | null>(null);
  const [pendingSwapCard, setPendingSwapCard] = useState<{
    card: UnoCard;
    chosenColor?: UnoColor;
  } | null>(null);
  const [sortByColor, setSortByColor] = useState(true);
  const [compactHand, setCompactHand] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [actionBurst, setActionBurst] = useState<ActionBurst | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const turnSeconds = room.settings.unoSettings?.turnSeconds ?? 25;
  const sevenZeroEnabled = Boolean(room.settings.unoSettings?.sevenZeroRule);
  const activeTheme = UNO_COLOR_THEME[state.activeColor];

  // Continuous direction ring rotation
  const ringSpin = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    ringSpin.setValue(0);
    const loop = Animated.loop(
      Animated.timing(ringSpin, {
        toValue: 1,
        duration: 18000,
        easing: Easing.linear,
        useNativeDriver: true,
      })
    );
    loop.start();
    return () => loop.stop();
  }, [ringSpin, state.direction]);

  const ringRotateInterpolate = ringSpin.interpolate({
    inputRange: [0, 1],
    outputRange: state.direction === 1 ? ['0deg', '360deg'] : ['0deg', '-360deg'],
  });

  // Smooth timer progress bar
  useEffect(() => {
    if (!state.endsAt) return;
    const t = setInterval(() => setNowMs(Date.now()), 250);
    return () => clearInterval(t);
  }, [state.endsAt]);

  const timerProgress = state.endsAt
    ? Math.max(0, Math.min(100, ((state.endsAt - nowMs) / (turnSeconds * 1000)) * 100))
    : 100;

  // Clear pending modals when turn ends
  useEffect(() => {
    if (!isMyTurn) {
      setPendingWildCard(null);
      setPendingSwapCard(null);
    }
  }, [isMyTurn]);

  // Center action burst (+2, +4, SKIP, REVERSE, UNO!, CAUGHT!)
  const burstAnim = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const txt = (state.lastActionText || '').toLowerCase();
    let nextBurst: ActionBurst | null = null;
    if (txt.includes('yelled uno')) {
      nextBurst = { id: `b-${Date.now()}`, label: 'UNO!', tone: 'uno' };
    } else if (txt.includes('caught')) {
      nextBurst = { id: `b-${Date.now()}`, label: 'CAUGHT! +2', tone: 'danger' };
    } else if (state.pendingDrawCount > 0 && state.topCard.value === 'wild4') {
      nextBurst = { id: `b-${Date.now()}`, label: `+${state.pendingDrawCount}`, tone: 'wild' };
    } else if (state.pendingDrawCount > 0 && state.topCard.value === 'draw2') {
      nextBurst = { id: `b-${Date.now()}`, label: `+${state.pendingDrawCount}`, tone: 'danger' };
    } else if (txt.includes('skip')) {
      nextBurst = { id: `b-${Date.now()}`, label: 'SKIP ⊘', tone: 'warn' };
    } else if (txt.includes('reversed')) {
      nextBurst = { id: `b-${Date.now()}`, label: 'REVERSE ⇄', tone: 'warn' };
    } else if (txt.includes('+4')) {
      nextBurst = { id: `b-${Date.now()}`, label: '+4 WILD', tone: 'wild' };
    } else if (txt.includes('+2')) {
      nextBurst = { id: `b-${Date.now()}`, label: '+2', tone: 'danger' };
    }
    if (!nextBurst) return;

    setActionBurst(nextBurst);
    burstAnim.setValue(0);
    Animated.spring(burstAnim, {
      toValue: 1,
      friction: 6,
      tension: 140,
      useNativeDriver: true,
    }).start();

    const t = setTimeout(() => setActionBurst(null), 1350);
    return () => clearTimeout(t);
  }, [
    state.lastActionText,
    state.topCard.id,
    state.pendingDrawCount,
    state.topCard.value,
    burstAnim,
  ]);

  // Haptic chime on turn start
  const prevTurnRef = useRef(false);
  useEffect(() => {
    if (isMyTurn && !prevTurnRef.current) {
      triggerHaptic('success');
    }
    prevTurnRef.current = isMyTurn;
  }, [isMyTurn]);

  const sortedHand = useMemo(() => {
    if (!sortByColor) return hand;
    const order: Record<string, number> = {
      red: 0,
      yellow: 1,
      green: 2,
      blue: 3,
      wild: 4,
    };
    return [...hand].sort((a, b) => {
      const diff = (order[a.color] ?? 5) - (order[b.color] ?? 5);
      if (diff !== 0) return diff;
      return a.value.localeCompare(b.value);
    });
  }, [hand, sortByColor]);

  const opponents = useMemo(() => {
    if (!playerId) return state.turnOrder;
    const idx = state.turnOrder.indexOf(playerId);
    if (idx < 0) return state.turnOrder;
    return [...state.turnOrder.slice(idx + 1), ...state.turnOrder.slice(0, idx)];
  }, [state.turnOrder, playerId]);

  const emitAction = (action: string, data?: unknown) => {
    if (submitting) return;
    setError(null);
    setSubmitting(true);
    triggerHaptic('medium');
    socket.emit('game:action', { action, data }, (res) => {
      setSubmitting(false);
      if (res && !res.ok && res.error) {
        triggerHaptic('error');
        setError(res.error);
      }
    });
  };

  const submitPlay = (
    card: UnoCard,
    chosenColor?: UnoColor,
    swapTargetId?: string
  ) => {
    emitAction('play-card', { cardId: card.id, chosenColor, swapTargetId });
  };

  const handleCardPress = (card: UnoCard) => {
    if (!isMyTurn || !playableSet.has(card.id) || submitting) return;
    if (card.color === 'wild') {
      triggerHaptic('light');
      setPendingWildCard(card);
      return;
    }
    if (sevenZeroEnabled && card.value === '7' && opponents.length > 1) {
      triggerHaptic('light');
      setPendingSwapCard({ card });
      return;
    }
    submitPlay(card);
  };

  const confirmWildColor = (chosenColor: UnoColor) => {
    if (!pendingWildCard) return;
    const card = pendingWildCard;
    setPendingWildCard(null);
    submitPlay(card, chosenColor);
  };

  const me = room.players.find((p) => p.id === playerId);
  const currentPlayer = room.players.find((p) => p.id === state.currentPlayerId);
  const iCalledUno = playerId ? state.unoCalledIds.includes(playerId) : false;
  const mustDrawOnly =
    isMyTurn && playableSet.size === 0 && !state.hasDrawnThisTurn;

  const houseRulesList: string[] = [];
  if (room.settings.unoSettings?.stackDrawCards) houseRulesList.push('Stack +2/+4');
  if (room.settings.unoSettings?.drawMode === 'until-playable')
    houseRulesList.push('Draw Until Playable');
  if (sevenZeroEnabled) houseRulesList.push('7-0 Swap');

  return (
    <ScrollView contentContainerStyle={styles.container}>
      {/* Top Toolbar: Rules + Hand Controls + Timer */}
      <View style={styles.toolbarRow}>
        <View style={styles.toolbarLeft}>
          <View style={styles.turnPill}>
            <Text style={styles.turnPillText} numberOfLines={1}>
              {isMyTurn
                ? '⚡ YOUR TURN'
                : `${currentPlayer?.nickname ?? 'Player'}'s Turn`}
            </Text>
          </View>
          <CountdownBadge endsAt={state.endsAt} />
        </View>

        <View style={styles.toolbarRight}>
          <Pressable
            onPress={() => setSortByColor((s) => !s)}
            style={[styles.toolChip, sortByColor && styles.toolChipActive]}
          >
            <Text style={[styles.toolChipText, sortByColor && styles.toolChipTextActive]}>
              ⇅ Sort
            </Text>
          </Pressable>
          <Pressable
            onPress={() => setCompactHand((c) => !c)}
            style={[styles.toolChip, compactHand && styles.toolChipActive]}
          >
            <Text style={[styles.toolChipText, compactHand && styles.toolChipTextActive]}>
              {compactHand ? '⤢ Big' : '⤡ Compact'}
            </Text>
          </Pressable>
        </View>
      </View>

      {houseRulesList.length > 0 && (
        <View style={styles.rulesRow}>
          <Text style={styles.rulesLabel}>HOUSE RULES:</Text>
          {houseRulesList.map((r) => (
            <View key={r} style={styles.ruleBadge}>
              <Text style={styles.ruleBadgeText}>{r}</Text>
            </View>
          ))}
        </View>
      )}

      {/* Opponent Seats Arc Strip */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.seatsStrip}
      >
        {opponents.map((pid) => {
          const pl = room.players.find((p) => p.id === pid);
          if (!pl) return null;
          const active = state.currentPlayerId === pid;
          const count = state.cardCounts[pid] ?? 0;
          const isSafeUno = count === 1 && state.unoCalledIds.includes(pid);
          const isVulnerable = state.vulnerableUnoPlayerId === pid;
          const isOffline =
            pl.presence === 'disconnected' || pl.presence === 'reconnecting';

          return (
            <View
              key={pid}
              style={[styles.seatCard, active && styles.seatCardActive]}
            >
              {/* Nameplate + Progress */}
              <View
                style={[
                  styles.seatHeader,
                  active && { backgroundColor: colors.orange },
                ]}
              >
                <Text
                  style={[styles.seatName, active && { color: '#101014' }]}
                  numberOfLines={1}
                >
                  {pl.nickname}
                  {pl.isBot ? ' 🤖' : ''}
                </Text>
                {isOffline && <View style={styles.offlineDot} />}
              </View>
              <View style={styles.seatTimerTrack}>
                {active && (
                  <View
                    style={[
                      styles.seatTimerFill,
                      { width: `${Math.max(5, timerProgress)}%` },
                    ]}
                  />
                )}
              </View>

              <View style={styles.seatBody}>
                <View style={styles.seatAvatarRow}>
                  <AvatarBadge
                    avatarId={pl.avatarId}
                    size="sm"
                  />
                  <View style={styles.countPill}>
                    <Text style={styles.countPillText}>{count}</Text>
                  </View>
                </View>

                <CardBackFan count={count} />

                {isSafeUno && (
                  <View style={styles.safeUnoBadge}>
                    <Text style={styles.safeUnoText}>UNO! ✓</Text>
                  </View>
                )}

                {isVulnerable && (
                  <Pressable
                    onPress={() => emitAction('catch-uno')}
                    style={styles.catchBtn}
                  >
                    <Text style={styles.catchBtnText}>⚠ CATCH! +2</Text>
                  </Pressable>
                )}
              </View>
            </View>
          );
        })}
      </ScrollView>

      {/* Center Felt Table Arena */}
      <View
        style={[
          styles.arenaCard,
          {
            borderColor: activeTheme.border,
            backgroundColor: '#14141B',
          },
        ]}
      >
        {/* Ambient Active Color Glow */}
        <View
          pointerEvents="none"
          style={[
            styles.ambientTint,
            { backgroundColor: activeTheme.ambient },
          ]}
        />

        {/* Pending Stack Warning */}
        {state.pendingDrawCount > 0 && (
          <View style={styles.stackBanner}>
            <Text style={styles.stackBannerText}>
              🔥 STACK +{state.pendingDrawCount} ACTIVE — STACK OR DRAW!
            </Text>
          </View>
        )}

        {/* Draw Pile + Rotating Direction Ring + Discard Stack */}
        <View style={styles.tableCenterRow}>
          {/* 3D Stacked Draw Pile */}
          <View style={styles.drawCol}>
            <Pressable
              disabled={!isMyTurn || state.hasDrawnThisTurn || submitting}
              onPress={() => emitAction('draw-card')}
              style={({ pressed }) => [
                styles.drawStackWrap,
                mustDrawOnly && styles.drawStackPulse,
                pressed && isMyTurn && { transform: [{ scale: 0.95 }] },
              ]}
            >
              <View style={styles.drawShadowLayer2} />
              <View style={styles.drawShadowLayer1} />
              <UnoCardBack size="md" />
              <View style={styles.drawBadge}>
                <Text style={styles.drawBadgeText}>
                  {mustDrawOnly ? 'TAP DRAW' : `${state.drawPileCount}`}
                </Text>
              </View>
            </Pressable>
            <Text style={styles.pileCaption}>
              {mustDrawOnly ? 'No match — Draw!' : 'Draw Pile'}
            </Text>
          </View>

          {/* Discard Stack Inside Rotating SVG Direction Ring */}
          <View style={styles.discardRingWrap}>
            <Animated.View
              pointerEvents="none"
              style={[
                styles.svgRing,
                {
                  transform: [
                    { rotate: ringRotateInterpolate },
                    { scaleX: state.direction === -1 ? -1 : 1 },
                  ],
                },
              ]}
            >
              <Svg width={172} height={172} viewBox="0 0 180 180">
                <Defs>
                  <LinearGradient id="chaosUnoArrow" x1="0%" y1="0%" x2="100%" y2="100%">
                    <Stop offset="0%" stopColor={activeTheme.border} />
                    <Stop offset="100%" stopColor={activeTheme.bg} />
                  </LinearGradient>
                </Defs>
                <Path
                  d="M 28 72 A 64 64 0 0 1 138 38"
                  fill="none"
                  stroke="url(#chaosUnoArrow)"
                  strokeWidth="6.5"
                  strokeLinecap="round"
                  opacity="0.9"
                />
                <Polygon points="150,46 130,26 132,50" fill={activeTheme.border} />
                <Path
                  d="M 152 108 A 64 64 0 0 1 42 142"
                  fill="none"
                  stroke="url(#chaosUnoArrow)"
                  strokeWidth="6.5"
                  strokeLinecap="round"
                  opacity="0.9"
                />
                <Polygon points="30,134 50,154 48,130" fill={activeTheme.border} />
              </Svg>
            </Animated.View>

            {/* Recent Discards Underneath */}
            <View style={styles.discardStackCenter}>
              {state.recentDiscards.slice(-4, -1).map((c, idx) => (
                <View
                  key={c.id}
                  pointerEvents="none"
                  style={[
                    styles.underCard,
                    {
                      transform: [
                        { rotate: `${idx === 0 ? -14 : idx === 1 ? 11 : -6}deg` },
                      ],
                    },
                  ]}
                >
                  <UnoCardFace card={c} size="discard" />
                </View>
              ))}

              <UnoCardFace card={state.topCard} size="discard" />
            </View>

            {/* Direction & Active Color Footer */}
            <View style={styles.directionPill}>
              <View
                style={[styles.colorDot, { backgroundColor: activeTheme.bg }]}
              />
              <Text style={styles.directionText}>
                {activeTheme.label.toUpperCase()} •{' '}
                {state.direction === 1 ? '↻ CLOCKWISE' : '↺ COUNTER'}
              </Text>
            </View>
          </View>
        </View>

        {/* Center Action Burst */}
        {actionBurst && (
          <Animated.View
            pointerEvents="none"
            style={[
              styles.burstBanner,
              actionBurst.tone === 'danger'
                ? { backgroundColor: '#E12D39' }
                : actionBurst.tone === 'wild'
                  ? { backgroundColor: '#8354F5' }
                  : actionBurst.tone === 'uno'
                    ? { backgroundColor: '#FFE066' }
                    : { backgroundColor: colors.orange },
              {
                transform: [
                  {
                    scale: burstAnim.interpolate({
                      inputRange: [0, 1],
                      outputRange: [0.65, 1.05],
                    }),
                  },
                ],
              },
            ]}
          >
            <Text
              style={[
                styles.burstText,
                (actionBurst.tone === 'uno' || actionBurst.tone === 'warn') && {
                  color: '#101014',
                },
              ]}
            >
              {actionBurst.label}
            </Text>
          </Animated.View>
        )}

        <Text style={styles.lastActionText}>{state.lastActionText}</Text>
      </View>

      {/* Player Seat Status + UNO! / Pass Turn Controls */}
      <View style={styles.myBar}>
        <View style={styles.myInfo}>
          <AvatarBadge
            avatarId={me?.avatarId ?? 'fox'}
            size="sm"
          />
          <View>
            <Text style={styles.myName}>
              {me?.nickname ?? 'You'} ({hand.length} cards)
            </Text>
            <Text style={styles.myPrompt}>
              {!isMyTurn
                ? 'Wait for your turn...'
                : mustDrawOnly
                  ? 'No playable match — tap Draw Pile'
                  : state.hasDrawnThisTurn
                    ? 'Play drawn card or tap Pass Turn'
                    : 'Tap any highlighted card to play'}
            </Text>
          </View>
        </View>

        <View style={styles.myActionBtns}>
          {hand.length <= 2 && hand.length > 0 && (
            <ArcadeButton
              label={iCalledUno ? 'UNO ✓' : '📣 UNO!'}
              size="sm"
              variant={iCalledUno ? 'lime' : 'primary'}
              disabled={iCalledUno || submitting}
              onPress={() => emitAction('call-uno')}
            />
          )}
          {isMyTurn && state.hasDrawnThisTurn && (
            <ArcadeButton
              label="Pass →"
              size="sm"
              variant="secondary"
              disabled={submitting}
              onPress={() => emitAction('pass-turn')}
            />
          )}
        </View>
      </View>

      {/* Player Hand Fan / Horizontal Scroll */}
      <View style={styles.handContainer}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.handScroll}
        >
          {sortedHand.map((card, idx) => {
            const playable = isMyTurn && playableSet.has(card.id);
            const overlap =
              idx === 0
                ? 0
                : sortedHand.length > 10
                  ? -14
                  : sortedHand.length > 6
                    ? -8
                    : 4;
            return (
              <View key={card.id} style={{ marginLeft: overlap }}>
                <UnoCardFace
                  card={card}
                  size={compactHand ? 'hand-compact' : 'hand'}
                  playable={playable}
                  dimmed={isMyTurn && !playable}
                  selected={pendingWildCard?.id === card.id}
                  onPress={playable ? () => handleCardPress(card) : undefined}
                />
              </View>
            );
          })}
        </ScrollView>
      </View>

      {error ? <Text style={styles.errorText}>{error}</Text> : null}

      {/* Initial Sync / Dealing Overlay */}
      {state.phase === 'PLAYING' && !priv && (
        <View style={styles.dealingCard}>
          <Text style={styles.dealingTitle}>Dealing Cards...</Text>
          <Text style={styles.dealingSub}>Syncing your private hand</Text>
        </View>
      )}

      {/* 4-Quadrant Wild Color Picker Modal */}
      <Modal
        visible={Boolean(pendingWildCard)}
        transparent
        animationType="fade"
        onRequestClose={() => setPendingWildCard(null)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Choose Active Color</Text>
            <Text style={styles.modalSub}>Tap a quadrant of the wild wheel</Text>

            <View style={styles.wildWheel}>
              <Pressable
                onPress={() => confirmWildColor('blue')}
                style={[styles.quadrant, { backgroundColor: '#2563EB' }]}
              >
                <Text style={styles.quadrantText}>BLUE</Text>
              </Pressable>
              <Pressable
                onPress={() => confirmWildColor('green')}
                style={[styles.quadrant, { backgroundColor: '#16A34A' }]}
              >
                <Text style={styles.quadrantText}>GREEN</Text>
              </Pressable>
              <Pressable
                onPress={() => confirmWildColor('red')}
                style={[styles.quadrant, { backgroundColor: '#E12D39' }]}
              >
                <Text style={styles.quadrantText}>RED</Text>
              </Pressable>
              <Pressable
                onPress={() => confirmWildColor('yellow')}
                style={[styles.quadrant, { backgroundColor: '#EAB308' }]}
              >
                <Text style={[styles.quadrantText, { color: '#101014' }]}>
                  YELLOW
                </Text>
              </Pressable>
            </View>

            <ArcadeButton
              label="Cancel"
              variant="secondary"
              size="sm"
              onPress={() => setPendingWildCard(null)}
            />
          </View>
        </View>
      </Modal>

      {/* 7-0 Hand Swap Target Modal */}
      <Modal
        visible={Boolean(pendingSwapCard)}
        transparent
        animationType="fade"
        onRequestClose={() => setPendingSwapCard(null)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Swap Hands With Whom?</Text>
            <Text style={styles.modalSub}>
              7-0 Rule active — pick a player to trade your entire hand with!
            </Text>
            <View style={styles.swapList}>
              {opponents.map((pid) => {
                const pl = room.players.find((p) => p.id === pid);
                return (
                  <Pressable
                    key={pid}
                    onPress={() => {
                      if (!pendingSwapCard) return;
                      const { card, chosenColor } = pendingSwapCard;
                      setPendingSwapCard(null);
                      submitPlay(card, chosenColor, pid);
                    }}
                    style={styles.swapRow}
                  >
                    <View style={styles.swapLeft}>
                      <AvatarBadge
                        avatarId={pl?.avatarId ?? 'fox'}
                        size="sm"
                      />
                      <Text style={styles.swapName}>
                        {pl?.nickname ?? 'Player'}
                      </Text>
                    </View>
                    <Text style={styles.swapCards}>
                      {state.cardCounts[pid] ?? 0} cards
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            <ArcadeButton
              label="Cancel"
              variant="secondary"
              size="sm"
              onPress={() => setPendingSwapCard(null)}
            />
          </View>
        </View>
      </Modal>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    padding: 12,
    gap: 12,
    paddingBottom: 34,
  },
  toolbarRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  toolbarLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
  },
  turnPill: {
    backgroundColor: '#1E1E26',
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
    maxWidth: 165,
  },
  turnPillText: {
    color: colors.text,
    fontWeight: '900',
    fontSize: 11,
  },
  toolbarRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  toolChip: {
    backgroundColor: '#1B1B22',
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 5,
  },
  toolChipActive: {
    borderColor: colors.orange,
    backgroundColor: 'rgba(255,101,72,0.16)',
  },
  toolChipText: {
    color: colors.textSecondary,
    fontSize: 10.5,
    fontWeight: '800',
  },
  toolChipTextActive: {
    color: colors.orange,
  },
  rulesRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
  },
  rulesLabel: {
    color: colors.textMuted,
    fontSize: 9.5,
    fontWeight: '900',
    letterSpacing: 0.8,
  },
  ruleBadge: {
    backgroundColor: 'rgba(131,84,245,0.18)',
    borderColor: 'rgba(131,84,245,0.45)',
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  ruleBadgeText: {
    color: '#D5C5FF',
    fontSize: 10,
    fontWeight: '800',
  },
  seatsStrip: {
    gap: 10,
    paddingVertical: 2,
  },
  seatCard: {
    width: 124,
    backgroundColor: '#191920',
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.12)',
    overflow: 'hidden',
  },
  seatCardActive: {
    borderColor: colors.orange,
    shadowColor: colors.orange,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.45,
    shadowRadius: 8,
    elevation: 6,
  },
  seatHeader: {
    backgroundColor: '#24242E',
    paddingHorizontal: 8,
    paddingVertical: 4,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 4,
  },
  seatName: {
    color: colors.text,
    fontSize: 11,
    fontWeight: '900',
    flex: 1,
  },
  offlineDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: '#EF4444',
  },
  seatTimerTrack: {
    height: 3,
    backgroundColor: 'rgba(0,0,0,0.5)',
    width: '100%',
  },
  seatTimerFill: {
    height: '100%',
    backgroundColor: '#A3D932',
  },
  seatBody: {
    padding: 8,
    alignItems: 'center',
    gap: 6,
  },
  seatAvatarRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  countPill: {
    backgroundColor: '#101015',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.2)',
    borderRadius: 999,
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  countPillText: {
    color: '#FFFFFF',
    fontWeight: '900',
    fontSize: 11,
  },
  safeUnoBadge: {
    backgroundColor: '#16A34A',
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  safeUnoText: {
    color: '#FFFFFF',
    fontWeight: '900',
    fontSize: 9.5,
  },
  catchBtn: {
    backgroundColor: '#E12D39',
    borderWidth: 1.5,
    borderColor: '#FFFFFF',
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  catchBtnText: {
    color: '#FFFFFF',
    fontWeight: '900',
    fontSize: 9.5,
  },
  arenaCard: {
    borderRadius: 22,
    borderWidth: 2,
    padding: 14,
    alignItems: 'center',
    gap: 10,
    overflow: 'hidden',
    position: 'relative',
  },
  ambientTint: {
    ...StyleSheet.absoluteFill,
  },
  stackBanner: {
    backgroundColor: '#E12D39',
    borderWidth: 1.5,
    borderColor: '#FFFFFF',
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 4,
    zIndex: 3,
  },
  stackBannerText: {
    color: '#FFFFFF',
    fontWeight: '900',
    fontSize: 11,
  },
  tableCenterRow: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-evenly',
    paddingVertical: 6,
    zIndex: 2,
  },
  drawCol: {
    alignItems: 'center',
    gap: 6,
  },
  drawStackWrap: {
    position: 'relative',
    padding: 4,
    borderRadius: 16,
  },
  drawStackPulse: {
    borderWidth: 2.5,
    borderColor: '#FFE066',
    backgroundColor: 'rgba(255,224,102,0.14)',
  },
  drawShadowLayer2: {
    position: 'absolute',
    top: 8,
    left: 8,
    width: 64,
    height: 94,
    borderRadius: 14,
    backgroundColor: '#0E0E13',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.2)',
  },
  drawShadowLayer1: {
    position: 'absolute',
    top: 6,
    left: 6,
    width: 64,
    height: 94,
    borderRadius: 14,
    backgroundColor: '#14141C',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.3)',
  },
  drawBadge: {
    position: 'absolute',
    bottom: -4,
    alignSelf: 'center',
    backgroundColor: '#101014',
    borderWidth: 1.5,
    borderColor: '#FFE066',
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  drawBadgeText: {
    color: '#FFE066',
    fontSize: 9.5,
    fontWeight: '900',
  },
  pileCaption: {
    color: colors.textSecondary,
    fontSize: 11,
    fontWeight: '800',
  },
  discardRingWrap: {
    width: 176,
    height: 176,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  svgRing: {
    position: 'absolute',
    width: 172,
    height: 172,
    alignItems: 'center',
    justifyContent: 'center',
  },
  discardStackCenter: {
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  underCard: {
    position: 'absolute',
    opacity: 0.72,
  },
  directionPill: {
    position: 'absolute',
    bottom: -4,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#191922',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.16)',
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 3,
  },
  colorDot: {
    width: 9,
    height: 9,
    borderRadius: 5,
    borderWidth: 1,
    borderColor: '#FFFFFF',
  },
  directionText: {
    color: colors.textSecondary,
    fontSize: 9.5,
    fontWeight: '900',
  },
  burstBanner: {
    position: 'absolute',
    top: '38%',
    zIndex: 10,
    paddingHorizontal: 18,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 2,
    borderColor: '#FFFFFF',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.6,
    shadowRadius: 10,
    elevation: 12,
  },
  burstText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '900',
    letterSpacing: 0.6,
  },
  lastActionText: {
    color: colors.textSecondary,
    fontSize: 12,
    fontWeight: '700',
    textAlign: 'center',
    zIndex: 2,
  },
  myBar: {
    backgroundColor: '#191920',
    borderWidth: 1.5,
    borderColor: colors.border,
    borderRadius: 16,
    padding: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  myInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    flex: 1,
  },
  myName: {
    color: colors.text,
    fontWeight: '900',
    fontSize: 13,
  },
  myPrompt: {
    color: colors.textSecondary,
    fontSize: 11,
    fontWeight: '700',
  },
  myActionBtns: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  handContainer: {
    backgroundColor: '#131319',
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.1)',
    borderRadius: 18,
    paddingVertical: 14,
  },
  handScroll: {
    paddingHorizontal: 14,
    paddingTop: 14,
    paddingBottom: 6,
    alignItems: 'flex-end',
  },
  errorText: {
    color: '#F87171',
    textAlign: 'center',
    fontWeight: '800',
    fontSize: 12,
  },
  dealingCard: {
    backgroundColor: '#191922',
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: colors.orange,
    padding: 16,
    alignItems: 'center',
    gap: 4,
  },
  dealingTitle: {
    color: colors.text,
    fontWeight: '900',
    fontSize: 16,
  },
  dealingSub: {
    color: colors.textSecondary,
    fontSize: 12,
    fontWeight: '700',
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(8,8,12,0.82)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
  },
  modalCard: {
    width: '100%',
    maxWidth: 340,
    backgroundColor: '#191921',
    borderRadius: 22,
    borderWidth: 2,
    borderColor: colors.border,
    padding: 20,
    alignItems: 'center',
    gap: 14,
  },
  modalTitle: {
    color: colors.text,
    fontSize: 18,
    fontWeight: '900',
    textAlign: 'center',
  },
  modalSub: {
    color: colors.textSecondary,
    fontSize: 12,
    fontWeight: '700',
    textAlign: 'center',
  },
  wildWheel: {
    width: 176,
    height: 176,
    borderRadius: 88,
    overflow: 'hidden',
    borderWidth: 4,
    borderColor: '#FFFFFF',
    flexDirection: 'row',
    flexWrap: 'wrap',
    transform: [{ rotate: '12deg' }],
  },
  quadrant: {
    width: '50%',
    height: '50%',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.28)',
  },
  quadrantText: {
    color: '#FFFFFF',
    fontWeight: '900',
    fontSize: 11,
    transform: [{ rotate: '-12deg' }],
  },
  swapList: {
    width: '100%',
    gap: 8,
  },
  swapRow: {
    backgroundColor: '#23232E',
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: colors.border,
    paddingHorizontal: 12,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  swapLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  swapName: {
    color: colors.text,
    fontWeight: '900',
    fontSize: 14,
  },
  swapCards: {
    color: colors.textMuted,
    fontWeight: '800',
    fontSize: 12,
  },
});
