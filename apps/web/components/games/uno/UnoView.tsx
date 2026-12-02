'use client';

import { useEffect, useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { AlertTriangle, ArrowUpDown, Sparkles } from 'lucide-react';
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

const COLOR_HEX: Record<
  UnoColor,
  { bg: string; border: string; label: string; glow: string }
> = {
  red: {
    bg: '#D92B2B',
    border: '#FF7B7B',
    label: 'Red',
    glow: 'rgba(217, 43, 43, 0.7)',
  },
  yellow: {
    bg: '#E8B014',
    border: '#FFE27A',
    label: 'Yellow',
    glow: 'rgba(232, 176, 20, 0.7)',
  },
  green: {
    bg: '#249F4B',
    border: '#76ED9C',
    label: 'Green',
    glow: 'rgba(36, 159, 75, 0.7)',
  },
  blue: {
    bg: '#1E6FD9',
    border: '#7AB8FF',
    label: 'Blue',
    glow: 'rgba(30, 111, 216, 0.7)',
  },
};

function cardCornerText(value: UnoCard['value']): string {
  switch (value) {
    case 'skip':
      return '⊘';
    case 'reverse':
      return '⇄';
    case 'draw2':
      return '+2';
    case 'wild':
      return 'W';
    case 'wild4':
      return '+4';
    default:
      return value;
  }
}

function ComicCardCenter({ value }: { value: UnoCard['value'] }) {
  if (value === 'draw2') {
    return (
      <div className="relative w-8 h-9 sm:w-9 sm:h-11 flex items-center justify-center">
        <div className="w-4 h-6 sm:w-5 sm:h-7 rounded bg-white/90 border-2 border-black -rotate-12 -translate-x-1 translate-y-0.5 shadow" />
        <div className="w-4 h-6 sm:w-5 sm:h-7 rounded bg-white/95 border-2 border-black rotate-6 translate-x-1 -translate-y-0.5 shadow" />
      </div>
    );
  }
  if (value === 'wild' || value === 'wild4') {
    return (
      <div className="grid grid-cols-2 gap-0.5 w-8 h-8 sm:w-9 sm:h-9 rotate-[-10deg]">
        <div className="rounded-tl-full bg-[#D92B2B] border border-black" />
        <div className="rounded-tr-full bg-[#1E6FD9] border border-black" />
        <div className="rounded-bl-full bg-[#E8B014] border border-black" />
        <div className="rounded-br-full bg-[#249F4B] border border-black" />
      </div>
    );
  }
  const text = cardCornerText(value);
  const underline = value === '6' || value === '9';
  return (
    <span
      className={`font-display font-black text-2xl sm:text-3xl leading-none select-none ${
        underline ? 'underline decoration-2 underline-offset-2' : ''
      }`}
      style={{
        color: '#FFFFFF',
        WebkitTextStroke: '1.5px #111111',
        textShadow: '0 2px 0 #111111',
      }}
    >
      {text}
    </span>
  );
}

function TableUnoCard({
  card,
  size = 'hand',
  playable = false,
  dimmed = false,
  rotation = 0,
  onClick,
}: {
  card: UnoCard;
  size?: 'hand' | 'discard';
  playable?: boolean;
  dimmed?: boolean;
  rotation?: number;
  onClick?: () => void;
}) {
  const corner = cardCornerText(card.value);
  const bg = card.color === 'wild' ? '#17171C' : COLOR_HEX[card.color].bg;
  const dims =
    size === 'discard'
      ? 'w-16 h-24 sm:w-20 sm:h-28 rounded-xl'
      : 'w-14 h-22 sm:w-[68px] sm:h-24 rounded-xl';

  return (
    <motion.button
      type="button"
      layout
      disabled={!onClick}
      onClick={onClick}
      style={{ backgroundColor: bg, rotate: rotation }}
      initial={{ opacity: 0, y: 20, scale: 0.85 }}
      animate={{
        opacity: dimmed ? 0.52 : 1,
        y: playable ? -10 : 0,
        scale: 1,
      }}
      exit={{ opacity: 0, y: -40, scale: 0.8 }}
      transition={{ duration: 0.38, ease: [0.22, 1, 0.36, 1] }}
      whileHover={playable ? { y: -16, scale: 1.07 } : undefined}
      whileTap={playable ? { scale: 0.94 } : undefined}
      className={`relative border-[3px] border-white/95 ${dims} flex items-center justify-center shadow-[0_6px_14px_rgba(0,0,0,0.45)] select-none ${
        playable
          ? 'ring-2 ring-yellow-300 shadow-[0_12px_22px_rgba(0,0,0,0.55)] cursor-pointer brightness-105'
          : dimmed
          ? 'brightness-75 cursor-default'
          : 'cursor-default'
      }`}
    >
      {/* Top-left & bottom-right comic corners */}
      <span
        className="absolute top-1 left-1.5 font-mono text-[10px] sm:text-xs font-black text-white leading-none"
        style={{ textShadow: '0 1px 1px rgba(0,0,0,0.8)' }}
      >
        {corner}
      </span>
      <span
        className="absolute bottom-1 right-1.5 font-mono text-[10px] sm:text-xs font-black text-white leading-none rotate-180"
        style={{ textShadow: '0 1px 1px rgba(0,0,0,0.8)' }}
      >
        {corner}
      </span>

      <ComicCardCenter value={card.value} />
    </motion.button>
  );
}

function CardBackFan({
  count,
  tilt = 0,
}: {
  count: number;
  tilt?: number;
}) {
  const shown = Math.min(Math.max(count, 1), 7);
  return (
    <div
      className="flex items-center justify-center relative"
      style={{ transform: `rotate(${tilt}deg)` }}
    >
      <AnimatePresence initial={false}>
        {Array.from({ length: shown }).map((_, i) => {
          const offset = i - (shown - 1) / 2;
          return (
            <motion.div
              key={i}
              initial={{ opacity: 0, scale: 0.7, y: -8 }}
              animate={{
                opacity: 1,
                scale: 1,
                rotate: offset * 5,
                y: Math.abs(offset) * 1.5,
              }}
              exit={{ opacity: 0, scale: 0.7, y: 12 }}
              transition={{ duration: 0.35, ease: 'easeOut' }}
              style={{
                marginLeft: i === 0 ? 0 : -14,
              }}
              className="w-7 h-10 sm:w-9 sm:h-13 rounded-md bg-[#111114] border-2 border-white shadow-[0_6px_10px_rgba(0,0,0,0.5)] flex items-center justify-center overflow-hidden"
            >
              <div className="w-6 h-3.5 bg-[#D92B2B] rounded-full -rotate-12 flex items-center justify-center border border-yellow-300/80">
                <span className="text-[7px] sm:text-[8px] font-black text-yellow-300 tracking-tight">
                  UNO
                </span>
              </div>
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
}

function SeatBadge({
  nickname,
  avatarId,
  cardCount,
  isActive,
  isBot,
  isSafeUno,
  isVulnerable,
  timerProgress,
  onCatch,
}: {
  nickname: string;
  avatarId: string;
  cardCount: number;
  isActive: boolean;
  isBot?: boolean;
  isSafeUno?: boolean;
  isVulnerable?: boolean;
  timerProgress: number;
  onCatch?: () => void;
}) {
  return (
    <div className="flex flex-col items-center gap-1.5">
      {/* Nameplate */}
      <div className="w-28 sm:w-32">
        <div
          className={`px-2.5 py-0.5 rounded-t-md text-[11px] sm:text-xs font-bold text-white truncate shadow ${
            isActive
              ? 'bg-gradient-to-r from-[#E68A1E] to-[#C86414]'
              : 'bg-gradient-to-r from-[#2D91B8] to-[#1D6285]/80'
          }`}
        >
          {nickname}
          {isBot ? ' 🤖' : ''}
        </div>
        {isActive && (
          <div className="w-full h-1.5 bg-black/50 rounded-b-sm overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-yellow-400 to-orange-500 transition-all duration-300"
              style={{ width: `${Math.max(4, Math.min(100, timerProgress))}%` }}
            />
          </div>
        )}
      </div>

      {/* Avatar + Card Count + Catch */}
      <div className="flex items-center gap-1.5">
        <div className="p-0.5 rounded-lg bg-white shadow-md">
          <AvatarBadge avatarId={avatarId} size="sm" presence={isActive ? 'playing' : 'online'} />
        </div>
        <div
          className={`w-7 h-7 rounded-md font-mono text-xs font-black flex items-center justify-center shadow-md ${
            cardCount <= 1 ? 'bg-[#E12D39] text-white animate-pulse' : 'bg-white text-black'
          }`}
        >
          {cardCount}
        </div>
        {isSafeUno && (
          <span className="px-1.5 py-0.5 rounded bg-yellow-400 text-black font-mono text-[10px] font-black shadow">
            UNO!
          </span>
        )}
        {isVulnerable && onCatch && (
          <button
            type="button"
            onClick={onCatch}
            className="px-2 py-1 rounded bg-[#FF2E4C] text-white font-mono text-[10px] font-black shadow-lg animate-bounce inline-flex items-center gap-0.5"
          >
            <AlertTriangle className="w-3 h-3" />
            <span>CATCH!</span>
          </button>
        )}
      </div>
    </div>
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
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [callout, setCallout] = useState<string | null>(null);

  // Brief floating callout for special plays (Skip, Reverse, +2, +4, UNO!)
  useEffect(() => {
    const txt = state.lastActionText.toLowerCase();
    let badge: string | null = null;
    if (txt.includes('yelled uno')) badge = 'UNO!';
    else if (txt.includes('caught')) badge = 'CAUGHT! +2';
    else if (txt.includes('skip')) badge = 'SKIP!';
    else if (txt.includes('reversed')) badge = 'REVERSE!';
    else if (txt.includes('+4')) badge = '+4 WILD!';
    else if (txt.includes('+2')) badge = '+2!';
    if (!badge) return;
    setCallout(badge);
    const t = setTimeout(() => setCallout(null), 1400);
    return () => clearTimeout(t);
  }, [state.lastActionText, state.topCard.id]);

  const turnSeconds = room.settings.unoSettings?.turnSeconds ?? 25;
  const sevenZeroEnabled = room.settings.unoSettings?.sevenZeroRule ?? false;
  const isMyTurn = state.phase === 'PLAYING' && state.currentPlayerId === myPlayerId;
  const hand = privateState?.hand ?? [];
  const playableSet = useMemo(
    () => new Set(privateState?.playableCardIds ?? []),
    [privateState?.playableCardIds]
  );

  // Smooth progress bar timer
  useEffect(() => {
    if (!state.endsAt) return;
    const t = setInterval(() => setNowMs(Date.now()), 250);
    return () => clearInterval(t);
  }, [state.endsAt]);

  const timerProgress = state.endsAt
    ? Math.max(0, Math.min(100, ((state.endsAt - nowMs) / (turnSeconds * 1000)) * 100))
    : 100;

  // Browser tab title alert & chime on turn start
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

  const me = room.players.find((p) => p.id === myPlayerId);
  const iCalledUno = state.unoCalledIds.includes(myPlayerId);
  const mustDrawOnly = isMyTurn && playableSet.size === 0 && !state.hasDrawnThisTurn;
  const activeHex = COLOR_HEX[state.activeColor];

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

  // Position opponents cleanly: 3 opponents -> Left, Top, Right; others wrap across top
  const leftOpp = opponents.length >= 2 ? opponents[0] : null;
  const rightOpp = opponents.length >= 2 ? opponents[opponents.length - 1] : null;
  const topOpps =
    opponents.length === 1
      ? opponents
      : opponents.length >= 3
      ? opponents.slice(1, opponents.length - 1)
      : [];

  const renderOpponent = (pid: string, tilt = 0) => {
    const p = room.players.find((pl) => pl.id === pid);
    const count = state.cardCounts[pid] ?? 0;
    const isActive = state.currentPlayerId === pid;
    const isVulnerable = state.vulnerableUnoPlayerId === pid;
    const isSafeUno = count === 1 && state.unoCalledIds.includes(pid);
    return (
      <div key={pid} className="flex flex-col items-center gap-2">
        <SeatBadge
          nickname={p?.nickname ?? 'Player'}
          avatarId={p?.avatarId ?? 'fox'}
          cardCount={count}
          isActive={isActive}
          isBot={p?.isBot}
          isSafeUno={isSafeUno}
          isVulnerable={isVulnerable}
          timerProgress={timerProgress}
          onCatch={handleCatchUno}
        />
        <CardBackFan count={count} tilt={tilt} />
      </div>
    );
  };

  return (
    <div
      className="relative rounded-2xl overflow-hidden border border-white/15 shadow-2xl p-3 sm:p-5 flex flex-col justify-between min-h-[540px] sm:min-h-[600px]"
      style={{
        background:
          'radial-gradient(circle at 50% 45%, #b91c1c 0%, #7f0d0d 55%, #450606 100%)',
      }}
    >
      {/* Top Action Pill */}
      <div className="flex items-center justify-between gap-2 z-10">
        <span className="px-3 py-1 rounded-full bg-black/40 border border-white/15 text-[11px] sm:text-xs font-semibold text-white/95 truncate">
          {state.lastActionText}
        </span>

        <div className="flex items-center gap-1.5 shrink-0">
          <span
            className="w-3 h-3 rounded-full border border-white shadow"
            style={{ backgroundColor: activeHex.bg }}
          />
          <span className="px-2.5 py-1 rounded-full bg-black/40 border border-white/15 font-mono text-[11px] font-bold text-white">
            {activeHex.label}
          </span>
        </div>
      </div>

      {/* Top Opponents Row */}
      {topOpps.length > 0 && (
        <div className="flex flex-wrap items-start justify-center gap-4 sm:gap-8 pt-2 z-10">
          {topOpps.map((pid) => renderOpponent(pid, 0))}
        </div>
      )}

      {/* Middle Table: Left Opponent + Center Draw/Discard/Arrows + Right Opponent */}
      <div className="flex items-center justify-between gap-2 sm:gap-4 my-auto py-3 z-10">
        {/* Left Opponent */}
        <div className="shrink-0">{leftOpp ? renderOpponent(leftOpp, -12) : <div className="w-8" />}</div>

        {/* Center Draw Pile + Curved Direction Arrows + Discard Pile */}
        <div className="relative flex items-center justify-center gap-4 sm:gap-8 mx-auto">
          {/* Draw Pile (upper-left offset like reference) */}
          <div className="flex flex-col items-center gap-1 -translate-y-4">
            <button
              type="button"
              disabled={!isMyTurn || state.hasDrawnThisTurn}
              onClick={handleDraw}
              title={isMyTurn ? 'Draw card' : 'Draw pile'}
              className={`relative w-14 h-20 sm:w-16 sm:h-24 rounded-xl bg-[#111114] border-2 border-white flex items-center justify-center shadow-[0_8px_18px_rgba(0,0,0,0.6)] transition-transform ${
                mustDrawOnly
                  ? 'ring-4 ring-yellow-300 animate-pulse cursor-pointer hover:scale-105'
                  : isMyTurn && !state.hasDrawnThisTurn
                  ? 'cursor-pointer hover:-translate-y-1'
                  : 'opacity-85 cursor-default'
              }`}
            >
              <div className="w-11 h-6 bg-[#D92B2B] rounded-full -rotate-12 flex items-center justify-center border border-yellow-300">
                <span className="text-[10px] font-black text-yellow-300">UNO</span>
              </div>
              {state.pendingDrawCount > 0 && (
                <span className="absolute -top-2.5 -right-2.5 px-2 py-0.5 rounded-full bg-[#FF2E4C] text-white font-mono text-xs font-black shadow-lg animate-bounce">
                  +{state.pendingDrawCount}
                </span>
              )}
            </button>
            <span className="font-mono text-[10px] text-white/75">
              {mustDrawOnly ? 'TAP TO DRAW' : `${state.drawPileCount}`}
            </span>
          </div>

          {/* Center Discard + Curved Yellow-Orange Arrows + Optional 3D Wild Pie */}
          <div className="relative w-32 h-32 sm:w-40 sm:h-40 flex items-center justify-center">
            {/* Curved Gold/Orange Direction Arrows */}
            <svg
              viewBox="0 0 160 160"
              className={`absolute inset-0 w-full h-full pointer-events-none transition-transform duration-700 ease-out ${
                state.direction === -1 ? '-scale-x-100' : ''
              }`}
            >
              <defs>
                <linearGradient id="unoArrowGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#FFE066" />
                  <stop offset="100%" stopColor="#FF7B1C" />
                </linearGradient>
              </defs>
              {/* Top arc arrow */}
              <path
                d="M 28 65 A 55 55 0 0 1 122 36"
                fill="none"
                stroke="url(#unoArrowGrad)"
                strokeWidth="7"
                strokeLinecap="round"
              />
              <polygon points="132,42 114,26 116,47" fill="#FF922B" />
              {/* Bottom arc arrow */}
              <path
                d="M 132 95 A 55 55 0 0 1 38 124"
                fill="none"
                stroke="url(#unoArrowGrad)"
                strokeWidth="7"
                strokeLinecap="round"
              />
              <polygon points="28,118 46,134 44,113" fill="#FF922B" />
            </svg>

            {/* Stacked Discard Cards */}
            <div className="relative flex items-center justify-center">
              {state.recentDiscards.slice(-3, -1).map((c, idx) => (
                <div
                  key={c.id}
                  className="absolute opacity-80 pointer-events-none"
                  style={{ transform: `rotate(${idx === 0 ? -12 : 9}deg)` }}
                >
                  <TableUnoCard card={c} size="discard" />
                </div>
              ))}
              <AnimatePresence mode="popLayout">
                <motion.div
                  key={state.topCard.id}
                  initial={{ scale: 0.65, y: 65, rotate: -18, opacity: 0 }}
                  animate={{ scale: 1, y: 0, rotate: 0, opacity: 1 }}
                  exit={{ scale: 0.92, opacity: 0.4 }}
                  transition={{ type: 'spring', stiffness: 155, damping: 20, mass: 0.9 }}
                  className="relative z-10"
                  style={{
                    filter: `drop-shadow(0 0 16px ${activeHex.glow})`,
                  }}
                >
                  <TableUnoCard card={state.topCard} size="discard" />
                </motion.div>
              </AnimatePresence>

              {/* Floating Action Callout */}
              <AnimatePresence>
                {callout && (
                  <motion.div
                    key={callout + state.topCard.id}
                    initial={{ scale: 0.6, y: 14, opacity: 0 }}
                    animate={{ scale: 1, y: -56, opacity: 1 }}
                    exit={{ scale: 0.9, y: -76, opacity: 0 }}
                    transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
                    className="absolute z-20 px-3 py-1 rounded-full bg-yellow-400 text-black font-display font-black text-xs sm:text-sm tracking-wider shadow-xl border-2 border-white whitespace-nowrap pointer-events-none"
                  >
                    {callout}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {/* 3D 4-Quadrant Wild Color Picker Wheel */}
            {pendingWildCard && (
              <motion.div
                initial={{ scale: 0.4, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                transition={{ type: 'spring', stiffness: 200, damping: 18 }}
                className="absolute inset-0 z-30 flex flex-col items-center justify-center"
              >
                <div className="w-32 h-32 sm:w-36 sm:h-36 rounded-full overflow-hidden border-4 border-white shadow-[0_14px_30px_rgba(0,0,0,0.75)] grid grid-cols-2 grid-rows-2 rotate-12">
                  <button
                    type="button"
                    aria-label="Choose Blue"
                    onClick={() => {
                      const card = pendingWildCard;
                      setPendingWildCard(null);
                      submitPlay(card, 'blue');
                    }}
                    className="bg-[#1E6FD9] hover:brightness-115 active:scale-95 transition"
                  />
                  <button
                    type="button"
                    aria-label="Choose Green"
                    onClick={() => {
                      const card = pendingWildCard;
                      setPendingWildCard(null);
                      submitPlay(card, 'green');
                    }}
                    className="bg-[#249F4B] hover:brightness-115 active:scale-95 transition"
                  />
                  <button
                    type="button"
                    aria-label="Choose Red"
                    onClick={() => {
                      const card = pendingWildCard;
                      setPendingWildCard(null);
                      submitPlay(card, 'red');
                    }}
                    className="bg-[#D92B2B] hover:brightness-115 active:scale-95 transition"
                  />
                  <button
                    type="button"
                    aria-label="Choose Yellow"
                    onClick={() => {
                      const card = pendingWildCard;
                      setPendingWildCard(null);
                      submitPlay(card, 'yellow');
                    }}
                    className="bg-[#E8B014] hover:brightness-115 active:scale-95 transition"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => setPendingWildCard(null)}
                  className="mt-2 px-2.5 py-0.5 rounded-full bg-black/75 text-white text-[10px] font-bold"
                >
                  Cancel
                </button>
              </motion.div>
            )}
          </div>
        </div>

        {/* Right Opponent */}
        <div className="shrink-0">{rightOpp ? renderOpponent(rightOpp, 12) : <div className="w-8" />}</div>
      </div>

      {/* Bottom: Your Seat (Left) + Your Hand (Center/Right) */}
      <div className="flex flex-col sm:flex-row items-center sm:items-end justify-between gap-3 pt-2 z-10">
        {/* Player Seat Badge + UNO Button */}
        <div className="flex items-center sm:flex-col sm:items-start gap-2 shrink-0">
          <SeatBadge
            nickname={me?.nickname ?? 'You'}
            avatarId={me?.avatarId ?? 'fox'}
            cardCount={hand.length}
            isActive={isMyTurn}
            isSafeUno={hand.length === 1 && iCalledUno}
            timerProgress={timerProgress}
          />
          <div className="flex items-center gap-1.5">
            {hand.length <= 2 && hand.length > 0 && (
              <button
                type="button"
                onClick={handleCallUno}
                disabled={iCalledUno}
                className={`px-3 py-1 rounded-full font-display font-black text-xs uppercase tracking-wider inline-flex items-center gap-1 shadow-lg ${
                  iCalledUno
                    ? 'bg-emerald-500 text-white'
                    : 'bg-yellow-400 text-black animate-bounce'
                }`}
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>{iCalledUno ? 'UNO ✓' : 'UNO!'}</span>
              </button>
            )}
            {isMyTurn && state.hasDrawnThisTurn && (
              <button
                type="button"
                onClick={handlePass}
                className="px-3 py-1 rounded-full bg-white text-black font-bold text-xs shadow"
              >
                Pass
              </button>
            )}
            <button
              type="button"
              onClick={() => setSortByColor((s) => !s)}
              className="p-1.5 rounded-full bg-black/45 border border-white/20 text-white hover:bg-black/65"
              title="Sort hand by color"
            >
              <ArrowUpDown className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Player's Flat Card Row */}
        <div className="w-full sm:flex-1 flex items-center justify-start sm:justify-center gap-1.5 overflow-x-auto pb-1 pt-4 px-1">
          <AnimatePresence initial={false}>
            {sortedHand.map((card) => {
              const canPlay = isMyTurn && playableSet.has(card.id);
              return (
                <div key={card.id} className="shrink-0">
                  <TableUnoCard
                    card={card}
                    size="hand"
                    playable={canPlay}
                    dimmed={!canPlay}
                    onClick={canPlay ? () => handleCardClick(card) : undefined}
                  />
                </div>
              );
            })}
          </AnimatePresence>
        </div>
      </div>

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
