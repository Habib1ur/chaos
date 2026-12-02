'use client';

import { useEffect, useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  AlertTriangle,
  ArrowUpDown,
  RotateCcw,
  RotateCw,
  Sparkles,
} from 'lucide-react';
import type {
  RoomState,
  UnoCard,
  UnoColor,
  UnoPrivateState,
  UnoState,
} from '@chaos/shared';
import { getChaosSocket } from '@/lib/socket';
import { chaosSound } from '@/lib/sound';
import { AvatarBadge } from '@/components/shared/AvatarBadge';
import { CountdownTimer } from '@/components/shared/CountdownTimer';

const COLOR_STYLES: Record<
  UnoColor,
  { bg: string; border: string; glow: string; label: string }
> = {
  red: {
    bg: 'bg-[#E12D39]',
    border: 'border-[#FF6B76]',
    glow: 'shadow-[0_0_24px_rgba(225,45,57,0.45)]',
    label: 'Red',
  },
  yellow: {
    bg: 'bg-[#E5A00D]',
    border: 'border-[#FFD466]',
    glow: 'shadow-[0_0_24px_rgba(229,160,13,0.45)]',
    label: 'Yellow',
  },
  green: {
    bg: 'bg-[#1F9D55]',
    border: 'border-[#5AE695]',
    glow: 'shadow-[0_0_24px_rgba(31,157,85,0.45)]',
    label: 'Green',
  },
  blue: {
    bg: 'bg-[#1D6FD8]',
    border: 'border-[#6AB2FF]',
    glow: 'shadow-[0_0_24px_rgba(29,111,216,0.45)]',
    label: 'Blue',
  },
};

function formatCardSymbol(value: UnoCard['value']): string {
  switch (value) {
    case 'skip':
      return '⊘';
    case 'reverse':
      return '⇄';
    case 'draw2':
      return '+2';
    case 'wild':
      return 'WILD';
    case 'wild4':
      return '+4';
    default:
      return value;
  }
}

function UnoCardGraphic({
  card,
  size = 'md',
  playable = false,
  dimmed = false,
  onClick,
}: {
  card: UnoCard;
  size?: 'sm' | 'md' | 'lg';
  playable?: boolean;
  dimmed?: boolean;
  onClick?: () => void;
}) {
  const symbol = formatCardSymbol(card.value);
  const colorStyle = card.color === 'wild' ? null : COLOR_STYLES[card.color];

  const dims =
    size === 'lg'
      ? 'w-24 h-36 sm:w-28 sm:h-40 rounded-2xl'
      : size === 'sm'
      ? 'w-14 h-20 rounded-xl'
      : 'w-16 h-24 sm:w-20 sm:h-28 rounded-xl';

  const bgClass = !colorStyle
    ? 'bg-gradient-to-br from-[#E12D39] via-[#E5A00D] to-[#1D6FD8] border-white/70'
    : `${colorStyle.bg} ${colorStyle.border}`;

  return (
    <motion.button
      type="button"
      disabled={!onClick}
      onClick={onClick}
      whileHover={playable ? { y: -10, scale: 1.05 } : undefined}
      whileTap={playable ? { scale: 0.96 } : undefined}
      className={`relative select-none border-2 ${dims} ${bgClass} flex items-center justify-center shadow-lg transition-all ${
        playable
          ? 'ring-2 ring-white shadow-xl cursor-pointer -translate-y-2'
          : dimmed
          ? 'opacity-45 grayscale-[25%] cursor-default'
          : 'cursor-default'
      }`}
    >
      {/* Inner tilted white oval */}
      <div className="w-[74%] h-[68%] rounded-[999px] bg-black/25 border-2 border-white/80 rotate-[-14deg] flex items-center justify-center shadow-inner">
        <span
          className={`font-display font-extrabold text-white drop-shadow-[0_2px_2px_rgba(0,0,0,0.6)] ${
            size === 'lg'
              ? symbol.length > 2
                ? 'text-xl sm:text-2xl'
                : 'text-3xl sm:text-4xl'
              : symbol.length > 2
              ? 'text-xs sm:text-sm'
              : 'text-xl sm:text-2xl'
          }`}
        >
          {symbol}
        </span>
      </div>

      {/* Corner indices */}
      <span className="absolute top-1 left-1.5 font-mono text-[10px] sm:text-xs font-extrabold text-white drop-shadow">
        {symbol === 'WILD' ? 'W' : symbol}
      </span>
      <span className="absolute bottom-1 right-1.5 font-mono text-[10px] sm:text-xs font-extrabold text-white drop-shadow rotate-180">
        {symbol === 'WILD' ? 'W' : symbol}
      </span>
    </motion.button>
  );
}

export function UnoView({
  state,
  room,
  myPlayerId,
  privateState,
}: {
  state: UnoState;
  room: RoomState;
  myPlayerId: string;
  privateState: UnoPrivateState | null;
}) {
  const socket = getChaosSocket();
  const [sortByColor, setSortByColor] = useState(true);
  const [pendingWildCard, setPendingWildCard] = useState<UnoCard | null>(null);
  const [pendingSwapCard, setPendingSwapCard] = useState<{
    card: UnoCard;
    chosenColor?: UnoColor;
  } | null>(null);

  const isMyTurn = state.phase === 'PLAYING' && state.currentPlayerId === myPlayerId;
  const hand = privateState?.hand ?? [];
  const playableSet = useMemo(
    () => new Set(privateState?.playableCardIds ?? []),
    [privateState?.playableCardIds]
  );

  // Tab title alert & haptic chime on turn start
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const prevTitle = document.title;
    if (isMyTurn) {
      document.title = '🚨 YOUR TURN! — UNO | CHAOS';
      chaosSound.chime();
    } else {
      const curName =
        room.players.find((p) => p.id === state.currentPlayerId)?.nickname ?? 'Player';
      document.title = `${curName}'s Turn — UNO | CHAOS`;
    }
    return () => {
      document.title = prevTitle;
    };
  }, [isMyTurn, state.currentPlayerId, room.players]);

  const sortedHand = useMemo(() => {
    if (!sortByColor) return hand;
    const order: Record<string, number> = { red: 0, yellow: 1, green: 2, blue: 3, wild: 4 };
    return [...hand].sort((a, b) => {
      const diff = (order[a.color] ?? 5) - (order[b.color] ?? 5);
      if (diff !== 0) return diff;
      return a.value.localeCompare(b.value);
    });
  }, [hand, sortByColor]);

  const opponents = useMemo(() => {
    const idx = state.turnOrder.indexOf(myPlayerId);
    if (idx < 0) return state.turnOrder;
    return [...state.turnOrder.slice(idx + 1), ...state.turnOrder.slice(0, idx)];
  }, [state.turnOrder, myPlayerId]);

  const activeColorStyle = COLOR_STYLES[state.activeColor];
  const turnSeconds = room.settings.unoSettings?.turnSeconds ?? 25;
  const sevenZeroEnabled = room.settings.unoSettings?.sevenZeroRule ?? false;
  const iCalledUno = state.unoCalledIds.includes(myPlayerId);

  const submitPlay = (card: UnoCard, chosenColor?: UnoColor, swapTargetId?: string) => {
    chaosSound.click();
    socket.emit('game:action', {
      action: 'play-card',
      data: { cardId: card.id, chosenColor, swapTargetId },
    });
  };

  const handleCardClick = (card: UnoCard) => {
    if (!isMyTurn || !playableSet.has(card.id)) return;
    if (card.color === 'wild') {
      setPendingWildCard(card);
      return;
    }
    if (sevenZeroEnabled && card.value === '7' && opponents.length > 1) {
      setPendingSwapCard({ card });
      return;
    }
    submitPlay(card);
  };

  const handleDraw = () => {
    if (!isMyTurn) return;
    chaosSound.click();
    socket.emit('game:action', { action: 'draw-card' });
  };

  const handlePass = () => {
    if (!isMyTurn || !state.hasDrawnThisTurn) return;
    chaosSound.click();
    socket.emit('game:action', { action: 'pass-turn' });
  };

  const handleCallUno = () => {
    chaosSound.reveal();
    socket.emit('game:action', { action: 'call-uno' });
  };

  const handleCatchUno = () => {
    chaosSound.crown();
    socket.emit('game:action', { action: 'catch-uno' });
  };

  const currentPlayerName =
    room.players.find((p) => p.id === state.currentPlayerId)?.nickname ?? 'Player';
  const mustDrawOnly = isMyTurn && playableSet.size === 0 && !state.hasDrawnThisTurn;

  return (
    <div className="space-y-4">
      {/* Top Status Bar */}
      <div className="arcade-card p-3 sm:p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 flex-wrap">
          <span
            className={`px-3 py-1 rounded-full font-mono text-xs font-extrabold uppercase tracking-wider ${
              isMyTurn
                ? 'bg-arcade-lime/20 text-arcade-lime border border-arcade-lime/50 animate-pulse'
                : 'bg-arcade-bg-secondary text-arcade-text-secondary border border-arcade-border'
            }`}
          >
            {isMyTurn ? 'Your Turn!' : `${currentPlayerName}'s Turn`}
          </span>

          <span
            className={`px-2.5 py-1 rounded-full text-xs font-bold text-white inline-flex items-center gap-1.5 ${activeColorStyle.bg}`}
          >
            <span>Color: {activeColorStyle.label}</span>
          </span>

          <span className="text-xs text-arcade-text-secondary hidden sm:inline">
            {state.lastActionText}
          </span>
        </div>

        <CountdownTimer endsAt={state.endsAt} totalSeconds={turnSeconds} />
      </div>

      {/* Opponents Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5">
        {opponents.map((pid) => {
          const p = room.players.find((pl) => pl.id === pid);
          const count = state.cardCounts[pid] ?? 0;
          const isActive = state.currentPlayerId === pid;
          const isVulnerable = state.vulnerableUnoPlayerId === pid;
          const isSafeUno = count === 1 && state.unoCalledIds.includes(pid);

          return (
            <div
              key={pid}
              className={`p-3 rounded-card border-2 flex items-center justify-between gap-2 transition-all ${
                isActive
                  ? 'border-arcade-orange bg-arcade-orange/10 shadow-md'
                  : 'border-arcade-border bg-arcade-bg-secondary'
              }`}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <AvatarBadge
                  avatarId={p?.avatarId ?? 'fox'}
                  size="sm"
                  presence={isActive ? 'playing' : 'online'}
                />
                <div className="min-w-0">
                  <p className="text-xs sm:text-sm font-bold text-arcade-text truncate">
                    {p?.nickname ?? 'Player'}
                    {p?.isBot ? ' 🤖' : ''}
                  </p>
                  <div className="flex items-center gap-1.5 mt-0.5">
                    <span
                      className={`px-1.5 py-0.5 rounded font-mono text-[10px] font-extrabold ${
                        count <= 1
                          ? 'bg-arcade-error/25 text-arcade-error'
                          : 'bg-white/10 text-arcade-text-secondary'
                      }`}
                    >
                      {count} {count === 1 ? 'card' : 'cards'}
                    </span>
                    {isSafeUno && (
                      <span className="px-1.5 py-0.5 rounded bg-arcade-orange text-arcade-bg font-mono text-[10px] font-extrabold">
                        UNO!
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {isVulnerable && (
                <button
                  type="button"
                  onClick={handleCatchUno}
                  className="px-2.5 py-1 rounded-btn bg-arcade-error text-white font-mono text-[10px] font-extrabold animate-bounce shrink-0 inline-flex items-center gap-1"
                >
                  <AlertTriangle className="w-3 h-3" />
                  <span>CATCH!</span>
                </button>
              )}
            </div>
          );
        })}
      </div>

      {/* Center Table Arena */}
      <div
        className={`arcade-card p-6 sm:p-8 flex flex-col items-center justify-center gap-5 relative overflow-hidden border-2 transition-colors ${activeColorStyle.glow}`}
      >
        <p className="text-xs font-mono text-arcade-text-secondary text-center sm:hidden">
          {state.lastActionText}
        </p>

        <div className="flex items-center justify-center gap-6 sm:gap-10">
          {/* Draw Pile */}
          <div className="flex flex-col items-center gap-2">
            <button
              type="button"
              disabled={!isMyTurn || state.hasDrawnThisTurn}
              onClick={handleDraw}
              className={`relative w-24 h-36 sm:w-28 sm:h-40 rounded-2xl border-2 bg-arcade-bg border-arcade-border flex flex-col items-center justify-center transition-all ${
                mustDrawOnly
                  ? 'border-arcade-gold ring-4 ring-arcade-gold/40 animate-pulse cursor-pointer hover:scale-105'
                  : isMyTurn && !state.hasDrawnThisTurn
                  ? 'hover:border-arcade-orange cursor-pointer hover:-translate-y-1'
                  : 'opacity-75 cursor-default'
              }`}
            >
              <div className="w-[74%] h-[68%] rounded-[999px] bg-arcade-orange/90 -rotate-12 flex items-center justify-center border-2 border-white/80">
                <span className="font-display font-extrabold text-white text-lg sm:text-xl tracking-wider">
                  CHAOS
                </span>
              </div>
              {state.pendingDrawCount > 0 && (
                <span className="absolute -top-2.5 -right-2.5 px-2.5 py-1 rounded-full bg-arcade-error text-white font-mono text-xs font-extrabold shadow-lg animate-bounce">
                  +{state.pendingDrawCount}
                </span>
              )}
            </button>
            <span className="font-mono text-[11px] text-arcade-text-muted">
              {state.pendingDrawCount > 0 && isMyTurn
                ? `Tap to Draw +${state.pendingDrawCount}`
                : mustDrawOnly
                ? 'Tap to Draw'
                : `Deck (${state.drawPileCount})`}
            </span>
          </div>

          {/* Turn Direction Indicator */}
          <div className="flex flex-col items-center gap-1 text-arcade-orange">
            {state.direction === 1 ? (
              <RotateCw className="w-8 h-8 sm:w-10 sm:h-10 animate-spin [animation-duration:8s]" />
            ) : (
              <RotateCcw className="w-8 h-8 sm:w-10 sm:h-10 animate-spin [animation-duration:8s] [animation-direction:reverse]" />
            )}
            <span className="font-mono text-[10px] uppercase tracking-wider text-arcade-text-muted">
              {state.direction === 1 ? 'Clockwise' : 'Reverse'}
            </span>
          </div>

          {/* Discard Pile */}
          <div className="flex flex-col items-center gap-2">
            <div className="relative">
              <AnimatePresence mode="popLayout">
                <motion.div
                  key={state.topCard.id}
                  initial={{ scale: 0.8, rotate: -10, opacity: 0 }}
                  animate={{ scale: 1, rotate: 0, opacity: 1 }}
                  transition={{ type: 'spring', stiffness: 280, damping: 20 }}
                >
                  <UnoCardGraphic card={state.topCard} size="lg" />
                </motion.div>
              </AnimatePresence>
            </div>
            <span className="font-mono text-[11px] text-arcade-text-muted">
              Active: <strong className="text-arcade-text">{activeColorStyle.label}</strong>
            </span>
          </div>
        </div>
      </div>

      {/* Player Hand & Actions */}
      <div className="arcade-card p-4 sm:p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="font-display font-bold text-sm text-arcade-text">
              Your Hand ({hand.length})
            </span>
            {isMyTurn && state.hasDrawnThisTurn && (
              <button
                type="button"
                onClick={handlePass}
                className="arcade-btn-secondary text-xs px-3 py-1.5 border-arcade-orange text-arcade-orange"
              >
                Pass Turn
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            {hand.length <= 2 && hand.length > 0 && (
              <button
                type="button"
                onClick={handleCallUno}
                disabled={iCalledUno}
                className={`px-4 py-1.5 rounded-full font-display font-extrabold text-xs uppercase tracking-wider inline-flex items-center gap-1.5 transition-all ${
                  iCalledUno
                    ? 'bg-arcade-lime/20 text-arcade-lime border border-arcade-lime/50'
                    : 'bg-arcade-orange text-arcade-bg shadow-lg animate-pulse hover:scale-105'
                }`}
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>{iCalledUno ? 'UNO Called ✓' : 'Yell UNO!'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setSortByColor((s) => !s)}
              className="arcade-btn-secondary text-xs px-2.5 py-1.5 inline-flex items-center gap-1"
              title="Sort cards by color"
            >
              <ArrowUpDown className="w-3.5 h-3.5" />
              <span>{sortByColor ? 'Sorted' : 'Sort'}</span>
            </button>
          </div>
        </div>

        <div className="flex items-center gap-2 sm:gap-2.5 overflow-x-auto pb-2 pt-3 px-1">
          {sortedHand.map((card) => {
            const canPlay = isMyTurn && playableSet.has(card.id);
            return (
              <div key={card.id} className="shrink-0">
                <UnoCardGraphic
                  card={card}
                  size="md"
                  playable={canPlay}
                  dimmed={!canPlay}
                  onClick={canPlay ? () => handleCardClick(card) : undefined}
                />
              </div>
            );
          })}
        </div>
      </div>

      {/* Wild Color Picker Modal */}
      {pendingWildCard && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="arcade-card p-6 max-w-xs w-full text-center space-y-4">
            <h3 className="font-display text-lg font-bold text-arcade-text">
              Pick the Active Color
            </h3>
            <div className="grid grid-cols-2 gap-3">
              {(['red', 'yellow', 'green', 'blue'] as const).map((color) => (
                <button
                  key={color}
                  type="button"
                  onClick={() => {
                    const card = pendingWildCard;
                    setPendingWildCard(null);
                    submitPlay(card, color);
                  }}
                  className={`py-5 rounded-card font-display font-extrabold text-white border-2 ${COLOR_STYLES[color].bg} ${COLOR_STYLES[color].border} hover:scale-105 transition-transform shadow-lg`}
                >
                  {COLOR_STYLES[color].label}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setPendingWildCard(null)}
              className="arcade-btn-secondary text-xs w-full py-2"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* 7-0 Hand Swap Target Modal */}
      {pendingSwapCard && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="arcade-card p-6 max-w-sm w-full space-y-4">
            <h3 className="font-display text-lg font-bold text-arcade-text text-center">
              Swap Hands With Whom?
            </h3>
            <div className="space-y-2">
              {opponents.map((pid) => {
                const p = room.players.find((pl) => pl.id === pid);
                return (
                  <button
                    key={pid}
                    type="button"
                    onClick={() => {
                      const { card, chosenColor } = pendingSwapCard;
                      setPendingSwapCard(null);
                      submitPlay(card, chosenColor, pid);
                    }}
                    className="w-full p-3 rounded-btn bg-arcade-bg-secondary border border-arcade-border hover:border-arcade-orange flex items-center justify-between"
                  >
                    <div className="flex items-center gap-2.5">
                      <AvatarBadge avatarId={p?.avatarId ?? 'fox'} size="sm" />
                      <span className="text-sm font-bold text-arcade-text">
                        {p?.nickname ?? 'Player'}
                      </span>
                    </div>
                    <span className="font-mono text-xs text-arcade-text-muted">
                      {state.cardCounts[pid] ?? 0} cards
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
