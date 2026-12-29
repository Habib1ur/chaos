'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  AlertTriangle,
  ArrowUpDown,
  Maximize2,
  Minimize2,
  RotateCcw,
  RotateCw,
  Settings,
  Sparkles,
  Trophy,
  Volume2,
  VolumeX,
  X,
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
import { useChaosStore } from '@/stores/useChaosStore';
import { useToastStore } from '@/components/shared/Toast';
import { AvatarBadge } from '@/components/shared/AvatarBadge';
import { NativeModalDialog } from '@/components/shared/NativeModalDialog';
import { CardBackFan, UnoCardBack, UnoCardFace } from './UnoCard';
import { UNO_COLOR_THEME, computeOpponentLayout } from './unoConstants';

interface FlyingItem {
  id: string;
  kind: 'play' | 'draw';
  card?: UnoCard;
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  delay: number;
  rotateFrom: number;
  rotateTo: number;
}

interface ActionBurst {
  id: string;
  label: string;
  tone: 'danger' | 'warn' | 'wild' | 'uno';
}

function SeatBadge({
  nickname,
  avatarId,
  cardCount,
  isActive,
  isBot,
  isOffline,
  isSafeUno,
  isVulnerable,
  timerProgress,
  isMe = false,
  onCatch,
}: {
  nickname: string;
  avatarId: string;
  cardCount: number;
  isActive: boolean;
  isBot?: boolean;
  isOffline?: boolean;
  isSafeUno?: boolean;
  isVulnerable?: boolean;
  timerProgress: number;
  isMe?: boolean;
  onCatch?: () => void;
}) {
  return (
    <div className="flex flex-col items-center gap-1">
      {/* Nameplate + Timer */}
      <div
        className={`w-28 sm:w-32 rounded-lg overflow-hidden border transition-all ${
          isActive
            ? 'border-arcade-orange shadow-[0_0_16px_rgba(255,101,72,0.45)]'
            : 'border-white/15 shadow-md'
        }`}
      >
        <div
          className={`px-2 py-0.5 text-[10px] sm:text-xs font-display font-bold truncate flex items-center justify-between gap-1 ${
            isActive
              ? 'bg-gradient-to-r from-[#FF6548] to-[#D9482B] text-[#101014]'
              : 'bg-[#22212A]/95 text-arcade-text'
          }`}
        >
          <span className="truncate">
            {isMe ? `${nickname} (You)` : nickname}
            {isBot ? ' 🤖' : ''}
          </span>
          {isOffline && (
            <span className="w-1.5 h-1.5 rounded-full bg-red-400 shrink-0" title="Reconnecting" />
          )}
        </div>
        <div className="w-full h-1 bg-black/60">
          {isActive && (
            <div
              className="h-full bg-gradient-to-r from-arcade-lime via-yellow-300 to-arcade-orange transition-all duration-200"
              style={{ width: `${Math.max(3, Math.min(100, timerProgress))}%` }}
            />
          )}
        </div>
      </div>

      {/* Avatar + Card Count + UNO Badges */}
      <div className="flex items-center gap-1.5">
        <div
          className={`p-0.5 rounded-xl transition-all ${
            isActive ? 'bg-arcade-orange ring-2 ring-arcade-orange/40' : 'bg-white/15'
          }`}
        >
          <AvatarBadge
            avatarId={avatarId}
            size="sm"
            presence={isOffline ? 'disconnected' : isActive ? 'playing' : 'online'}
          />
        </div>
        <div
          className={`min-w-[26px] h-7 px-1.5 rounded-lg font-mono text-xs font-black flex items-center justify-center border shadow-md ${
            cardCount <= 1
              ? 'bg-[#E12D39] border-white text-white motion-safe:animate-pulse'
              : 'bg-[#19191F] border-white/20 text-arcade-text'
          }`}
        >
          {cardCount}
        </div>
        {isSafeUno && (
          <span className="px-1.5 py-0.5 rounded-md bg-[#FFE066] text-[#101014] font-display text-[10px] font-black shadow">
            UNO!
          </span>
        )}
        {isVulnerable && onCatch && (
          <button
            type="button"
            onClick={onCatch}
            className="px-2 py-1 rounded-md bg-[#E12D39] border border-white text-white font-display text-[0.6875rem] font-black shadow-lg motion-safe:animate-bounce inline-flex items-center gap-0.5 cursor-pointer"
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
  const toast = useToastStore((s) => s.push);
  const soundEnabled = useChaosStore((s) => s.soundEnabled);
  const toggleSound = useChaosStore((s) => s.toggleSound);
  const globalCompactUi = useChaosStore((s) => s.compactUi);

  const [sortByColor, setSortByColor] = useState(true);
  const [compactCards, setCompactCards] = useState(globalCompactUi);
  const [settingsOpen, setSettingsOpen] = useState(false);

  // Request a private hand resync if we joined/mounted mid-game without hand state
  useEffect(() => {
    if (state.phase !== 'PLAYING' || privateState) return;
    const t = window.setTimeout(() => {
      socket.emit('game:action', { action: 'sync' });
    }, 350);
    return () => window.clearTimeout(t);
  }, [state.phase, privateState, socket]);

  useEffect(() => {
    setCompactCards(globalCompactUi);
  }, [globalCompactUi]);

  const [pendingWildCard, setPendingWildCard] = useState<UnoCard | null>(null);
  const [pendingSwapCard, setPendingSwapCard] = useState<{
    card: UnoCard;
    chosenColor?: UnoColor;
  } | null>(null);

  useEffect(() => {
    if (!pendingSwapCard) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPendingSwapCard(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [pendingSwapCard]);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [actionBurst, setActionBurst] = useState<ActionBurst | null>(null);
  const [flyingItems, setFlyingItems] = useState<FlyingItem[]>([]);
  const [submitting, setSubmitting] = useState(false);

  // DOM refs for flying card coordinate calculation
  const tableRef = useRef<HTMLDivElement | null>(null);
  const drawPileRef = useRef<HTMLDivElement | null>(null);
  const discardPileRef = useRef<HTMLDivElement | null>(null);
  const myHandRef = useRef<HTMLDivElement | null>(null);
  const seatRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const prevStateRef = useRef<UnoState | null>(null);

  const getRelativeCenter = useCallback((el: HTMLElement | null) => {
    const table = tableRef.current;
    if (!table || !el) return null;
    const tRect = table.getBoundingClientRect();
    const eRect = el.getBoundingClientRect();
    return {
      x: eRect.left - tRect.left + eRect.width / 2,
      y: eRect.top - tRect.top + eRect.height / 2,
    };
  }, []);

  // Diff previous vs current UnoState to trigger smooth card flight & center bursts
  useEffect(() => {
    const prev = prevStateRef.current;
    prevStateRef.current = state;
    if (!prev) return;

    const newFlyers: FlyingItem[] = [];
    const discardPos = getRelativeCenter(discardPileRef.current);
    const drawPos = getRelativeCenter(drawPileRef.current);

    // 1. Card played onto discard pile
    if (state.topCard.id !== prev.topCard.id && discardPos) {
      const actorId = prev.currentPlayerId;
      const sourceEl =
        actorId === myPlayerId
          ? myHandRef.current
          : actorId
            ? seatRefs.current[actorId] ?? null
            : null;
      const fromPos = getRelativeCenter(sourceEl) ?? {
        x: discardPos.x,
        y: discardPos.y + 120,
      };
      newFlyers.push({
        id: `play-${state.topCard.id}-${Date.now()}`,
        kind: 'play',
        card: state.topCard,
        fromX: fromPos.x,
        fromY: fromPos.y,
        toX: discardPos.x,
        toY: discardPos.y,
        delay: 0,
        rotateFrom: actorId === myPlayerId ? -8 : 14,
        rotateTo: (state.recentDiscards.length % 2 === 0 ? 1 : -1) * 5,
      });
    }

    // 2. Cards drawn (single draw, +2, +4, stacked +6, or catch penalty)
    if (drawPos) {
      for (const pid of state.turnOrder) {
        const prevCount = prev.cardCounts[pid] ?? 0;
        const nextCount = state.cardCounts[pid] ?? 0;
        const delta = nextCount - prevCount;
        if (delta > 0) {
          const targetEl = pid === myPlayerId ? myHandRef.current : seatRefs.current[pid] ?? null;
          const toPos = getRelativeCenter(targetEl);
          if (toPos) {
            const visibleCount = Math.min(delta, 6);
            for (let i = 0; i < visibleCount; i++) {
              newFlyers.push({
                id: `draw-${pid}-${Date.now()}-${i}`,
                kind: 'draw',
                fromX: drawPos.x,
                fromY: drawPos.y,
                toX: toPos.x + (i - (visibleCount - 1) / 2) * 8,
                toY: toPos.y,
                delay: i * 0.085,
                rotateFrom: -10,
                rotateTo: (i - (visibleCount - 1) / 2) * 5,
              });
            }
          }
        }
      }
    }

    if (newFlyers.length > 0) {
      setFlyingItems((curr) => [...curr, ...newFlyers]);
      const maxDurationMs = Math.round((0.55 + newFlyers.length * 0.085) * 1000);
      const cleanupTimer = setTimeout(() => {
        const ids = new Set(newFlyers.map((f) => f.id));
        setFlyingItems((curr) => curr.filter((item) => !ids.has(item.id)));
      }, maxDurationMs + 120);
      return () => clearTimeout(cleanupTimer);
    }
  }, [state, myPlayerId, getRelativeCenter]);

  // Center action burst (+2, +4, +6, SKIP, REVERSE, UNO!, CAUGHT!)
  useEffect(() => {
    const txt = state.lastActionText.toLowerCase();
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
    const t = setTimeout(() => setActionBurst(null), 1350);
    return () => clearTimeout(t);
  }, [state.lastActionText, state.topCard.id, state.pendingDrawCount, state.topCard.value]);

  const turnSeconds = room.settings.unoSettings?.turnSeconds ?? 25;
  const sevenZeroEnabled = room.settings.unoSettings?.sevenZeroRule ?? false;
  const isMyTurn = state.phase === 'PLAYING' && state.currentPlayerId === myPlayerId;
  const hand = privateState?.hand ?? [];
  const playableSet = useMemo(
    () => new Set(privateState?.playableCardIds ?? []),
    [privateState?.playableCardIds]
  );

  // Smooth turn timer
  useEffect(() => {
    if (!state.endsAt) return;
    const t = setInterval(() => setNowMs(Date.now()), 200);
    return () => clearInterval(t);
  }, [state.endsAt]);

  const timerProgress = state.endsAt
    ? Math.max(0, Math.min(100, ((state.endsAt - nowMs) / (turnSeconds * 1000)) * 100))
    : 100;

  // Browser tab title alert & chime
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

  // Clear pending modals if turn passes away
  useEffect(() => {
    if (!isMyTurn) {
      setPendingWildCard(null);
      setPendingSwapCard(null);
    }
  }, [isMyTurn]);

  const sortedHand = useMemo(() => {
    if (!sortByColor) return hand;
    const order: Record<string, number> = { red: 0, yellow: 1, green: 2, blue: 3, wild: 4 };
    return hand.toSorted((a, b) => {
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

  const opponentLayout = useMemo(() => computeOpponentLayout(opponents), [opponents]);
  const topSeats = opponentLayout.filter(
    (s) => s.slot === 'top-left' || s.slot === 'top-center' || s.slot === 'top-right'
  );
  const leftSeats = opponentLayout.filter((s) => s.slot === 'left');
  const rightSeats = opponentLayout.filter((s) => s.slot === 'right');

  const me = room.players.find((p) => p.id === myPlayerId);
  const iCalledUno = state.unoCalledIds.includes(myPlayerId);
  const mustDrawOnly = isMyTurn && playableSet.size === 0 && !state.hasDrawnThisTurn;
  const activeTheme = UNO_COLOR_THEME[state.activeColor];

  const emitAction = (action: string, data?: unknown) => {
    if (submitting) return;
    setSubmitting(true);
    socket.emit('game:action', { action, data }, (res?: { ok: boolean; error?: string }) => {
      setSubmitting(false);
      if (res && !res.ok && res.error) {
        toast(res.error, 'error');
      }
    });
  };

  const submitPlay = (card: UnoCard, chosenColor?: UnoColor, swapTargetId?: string) => {
    chaosSound.click();
    emitAction('play-card', { cardId: card.id, chosenColor, swapTargetId });
  };

  const handleCardClick = (card: UnoCard) => {
    if (!isMyTurn || !playableSet.has(card.id) || submitting) return;
    if (card.color === 'wild') {
      setPendingWildCard(card);
      return;
    }
    if (sevenZeroEnabled && card.value === '7') {
      if (opponents.length > 1) {
        setPendingSwapCard({ card });
        return;
      }
      if (opponents.length === 1) {
        submitPlay(card, undefined, opponents[0]);
        return;
      }
    }
    submitPlay(card);
  };

  const handleDraw = () => {
    if (!isMyTurn || state.hasDrawnThisTurn || submitting) return;
    chaosSound.click();
    emitAction('draw-card');
  };

  const handlePass = () => {
    if (!isMyTurn || !state.hasDrawnThisTurn || submitting) return;
    chaosSound.click();
    emitAction('pass-turn');
  };

  const handleCallUno = () => {
    chaosSound.reveal();
    emitAction('call-uno');
  };

  const handleCatchUno = () => {
    chaosSound.crown();
    emitAction('catch-uno');
  };

  const renderOpponentSeat = (pid: string, tilt = 0) => {
    const p = room.players.find((pl) => pl.id === pid);
    const count = state.cardCounts[pid] ?? 0;
    const isActive = state.currentPlayerId === pid;
    const isVulnerable = state.vulnerableUnoPlayerId === pid;
    const isSafeUno = count === 1 && state.unoCalledIds.includes(pid);
    const isOffline = p?.presence === 'disconnected' || p?.presence === 'reconnecting';

    return (
      <div
        key={pid}
        ref={(el) => {
          seatRefs.current[pid] = el;
        }}
        className="flex flex-col items-center gap-1.5"
      >
        <SeatBadge
          nickname={p?.nickname ?? 'Player'}
          avatarId={p?.avatarId ?? 'fox'}
          cardCount={count}
          isActive={isActive}
          isBot={p?.isBot}
          isOffline={isOffline}
          isSafeUno={isSafeUno}
          isVulnerable={isVulnerable}
          timerProgress={timerProgress}
          onCatch={handleCatchUno}
        />
        <CardBackFan count={count} tilt={tilt} />
      </div>
    );
  };

  const unoHouseRules = room.settings.unoSettings;
  const useCompactHand = compactCards || sortedHand.length > 10;

  return (
    <div
      ref={tableRef}
      className="relative rounded-container overflow-hidden border-2 border-white/10 shadow-[0_14px_44px_rgba(0,0,0,0.65)] p-3 sm:p-5 flex flex-col justify-between min-h-[560px] sm:min-h-[630px] touch-manipulation"
      style={{
        backgroundColor: '#101014',
        backgroundImage: `radial-gradient(circle at 50% 44%, ${activeTheme.ambient} 0%, rgba(25, 25, 31, 0.92) 48%, #101014 100%), radial-gradient(rgba(255, 255, 255, 0.04) 1px, transparent 1px)`,
        backgroundSize: '100% 100%, 24px 24px',
      }}
    >
      {/* Subtle Inner Arcade Table Rim */}
      <div className="pointer-events-none absolute inset-3 sm:inset-4 rounded-[28px] border border-white/[0.06]" />

      {/* Top HUD: Action Ticker + Active Color + Controls */}
      <div className="relative z-20 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className="w-3 h-3 rounded-full border border-white/80 shrink-0 transition-colors duration-300"
            style={{
              backgroundColor: activeTheme.bg,
              boxShadow: `0 0 10px ${activeTheme.glow}`,
            }}
          />
          <span className="px-3 py-1 rounded-full bg-[#19191F]/90 border border-white/10 text-[11px] sm:text-xs font-semibold text-arcade-text truncate max-w-[210px] sm:max-w-md">
            {state.lastActionText}
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <span
            className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#19191F]/90 border border-white/10 font-mono text-[11px] font-bold uppercase tracking-wider text-arcade-text"
          >
            <span
              className="w-2 h-2 rounded-full"
              style={{ backgroundColor: activeTheme.bg }}
            />
            {activeTheme.label}
          </span>

          <button
            type="button"
            onClick={() => setSortByColor((s) => !s)}
            className={`p-2 rounded-xl border transition-colors ${
              sortByColor
                ? 'bg-arcade-orange/20 border-arcade-orange/50 text-arcade-orange'
                : 'bg-[#19191F]/90 border-white/10 text-arcade-text-secondary hover:text-arcade-text'
            }`}
            title={sortByColor ? 'Sorted by color' : 'Sort by color'}
            aria-label="Sort hand by color"
          >
            <ArrowUpDown className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => setSettingsOpen((o) => !o)}
            className={`p-2 rounded-xl border transition-colors ${
              settingsOpen
                ? 'bg-arcade-purple/25 border-arcade-purple text-arcade-purple'
                : 'bg-[#19191F]/90 border-white/10 text-arcade-text-secondary hover:text-arcade-text'
            }`}
            title="Table settings & rules"
            aria-label="Table settings and rules"
          >
            <Settings className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Settings & House Rules Popover */}
      <AnimatePresence>
        {settingsOpen && (
          <motion.div
            initial={{ opacity: 0, y: -8, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -8, scale: 0.96 }}
            transition={{ duration: 0.16 }}
            className="absolute top-14 right-3 sm:right-5 z-40 w-64 arcade-card p-4 space-y-3 bg-[#19191F]/95 backdrop-blur-md"
          >
            <div className="flex items-center justify-between">
              <span className="font-display font-bold text-sm text-arcade-text">
                UNO Table Settings
              </span>
              <button
                type="button"
                onClick={() => setSettingsOpen(false)}
                className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg hover:bg-white/10 text-arcade-text-muted"
                aria-label="Close settings"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2 text-xs">
              <button
                type="button"
                onClick={toggleSound}
                className="w-full px-3 py-2 rounded-xl bg-[#22212A] border border-white/10 flex items-center justify-between text-arcade-text hover:border-white/25"
              >
                <span>Sound Effects</span>
                {soundEnabled ? (
                  <Volume2 className="w-4 h-4 text-arcade-lime" />
                ) : (
                  <VolumeX className="w-4 h-4 text-arcade-text-muted" />
                )}
              </button>

              <button
                type="button"
                onClick={() => setCompactCards((c) => !c)}
                className="w-full px-3 py-2 rounded-xl bg-[#22212A] border border-white/10 flex items-center justify-between text-arcade-text hover:border-white/25"
              >
                <span>Card Size</span>
                <span className="inline-flex items-center gap-1 font-mono text-[11px] text-arcade-orange">
                  {compactCards ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
                  {compactCards ? 'Compact' : 'Large'}
                </span>
              </button>
            </div>

            <div className="pt-2 border-t border-white/10 space-y-1 text-[11px] text-arcade-text-secondary">
              <p className="font-mono uppercase text-[10px] font-bold text-arcade-purple">
                Active House Rules
              </p>
              <p>• Stack +2 / +4: {unoHouseRules?.stackDrawCards ?? true ? 'ON' : 'OFF'}</p>
              <p>
                • Draw Mode:{' '}
                {unoHouseRules?.drawMode === 'until-playable' ? 'Until Playable' : 'Single Card'}
              </p>
              <p>• 7-0 Hand Swap: {sevenZeroEnabled ? 'ON' : 'OFF'}</p>
              <p>• Turn Timer: {turnSeconds}s</p>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Top Opponents Arc (Top-Left, Top-Center, Top-Right) */}
      {topSeats.length > 0 && (
        <div className="relative z-10 flex flex-wrap items-start justify-around sm:justify-center gap-3 sm:gap-10 pt-2">
          {topSeats.map((s) => renderOpponentSeat(s.playerId, s.tilt))}
        </div>
      )}

      {/* Middle Arena: Optional Left Wing + Center Draw/Discard/Arrows + Optional Right Wing */}
      <div className="relative z-10 flex items-center justify-between gap-2 sm:gap-6 my-auto py-3">
        <div className="shrink-0">
          {leftSeats.map((s) => renderOpponentSeat(s.playerId, s.tilt))}
        </div>

        {/* Center Playing Surface */}
        <div className="relative flex items-center justify-center gap-5 sm:gap-10 mx-auto">
          {/* Draw Pile (Upper-Left of Discard, matching reference) */}
          <div ref={drawPileRef} className="flex flex-col items-center gap-1.5 -translate-y-3 sm:-translate-y-4">
            <div className="relative">
              {/* 3D Stacked Deck Layers */}
              <div className="absolute -bottom-1.5 -right-1.5 opacity-60 pointer-events-none">
                <UnoCardBack size="md" />
              </div>
              <div className="absolute -bottom-0.5 -right-0.5 opacity-80 pointer-events-none">
                <UnoCardBack size="md" />
              </div>

              <motion.button
                type="button"
                disabled={!isMyTurn || state.hasDrawnThisTurn || submitting}
                onClick={handleDraw}
                whileHover={isMyTurn && !state.hasDrawnThisTurn ? { y: -4, scale: 1.04 } : undefined}
                whileTap={isMyTurn && !state.hasDrawnThisTurn ? { scale: 0.95 } : undefined}
                title={isMyTurn ? 'Draw card' : 'Draw pile'}
                className={`relative rounded-xl sm:rounded-2xl transition-all ${
                  mustDrawOnly
                    ? 'ring-4 ring-[#FFE066] shadow-[0_0_24px_rgba(255,224,102,0.55)] motion-safe:animate-pulse cursor-pointer'
                    : isMyTurn && !state.hasDrawnThisTurn
                      ? 'cursor-pointer ring-2 ring-white/40 hover:ring-arcade-lime'
                      : 'opacity-90 cursor-default'
                }`}
              >
                <UnoCardBack size="md" />

                {state.pendingDrawCount > 0 && (
                  <span className="absolute -top-2.5 -right-2.5 px-2 py-0.5 rounded-full bg-[#E12D39] border-2 border-white text-white font-mono text-xs font-black shadow-lg motion-safe:animate-bounce">
                    +{state.pendingDrawCount}
                  </span>
                )}
              </motion.button>
            </div>

            <span
              className={`font-mono text-[10px] font-bold px-2 py-0.5 rounded-full ${
                mustDrawOnly
                  ? 'bg-[#FFE066] text-[#101014]'
                  : 'bg-black/45 text-arcade-text-secondary'
              }`}
            >
              {mustDrawOnly
                ? state.pendingDrawCount > 0
                  ? `TAKE +${state.pendingDrawCount}`
                  : 'TAP TO DRAW'
                : `${state.drawPileCount} LEFT`}
            </span>
          </div>

          {/* Center Discard Pile + Curved Direction Arrows + Wild Wheel */}
          <div className="relative w-36 h-36 sm:w-44 sm:h-44 flex items-center justify-center">
            {/* Rotating Curved Direction Arrows */}
            <motion.div
              animate={{ rotate: state.direction === 1 ? 360 : -360 }}
              transition={{ duration: 22, repeat: Infinity, ease: 'linear' }}
              className="absolute inset-0 pointer-events-none"
            >
              <svg
                viewBox="0 0 180 180"
                className={`w-full h-full transition-transform duration-500 ${
                  state.direction === -1 ? '-scale-x-100' : ''
                }`}
              >
                <defs>
                  <linearGradient id="chaosUnoArrow" x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stopColor={activeTheme.border} />
                    <stop offset="100%" stopColor={activeTheme.bg} />
                  </linearGradient>
                </defs>
                {/* Top Arc */}
                <path
                  d="M 28 72 A 64 64 0 0 1 138 38"
                  fill="none"
                  stroke="url(#chaosUnoArrow)"
                  strokeWidth="6.5"
                  strokeLinecap="round"
                  opacity="0.9"
                />
                <polygon points="150,46 130,26 132,50" fill={activeTheme.border} />
                {/* Bottom Arc */}
                <path
                  d="M 152 108 A 64 64 0 0 1 42 142"
                  fill="none"
                  stroke="url(#chaosUnoArrow)"
                  strokeWidth="6.5"
                  strokeLinecap="round"
                  opacity="0.9"
                />
                <polygon points="30,134 50,154 48,130" fill={activeTheme.border} />
              </svg>
            </motion.div>

            {/* Direction Label Pill */}
            <div className="absolute -bottom-3 left-1/2 -translate-x-1/2 z-10 px-2 py-0.5 rounded-full bg-[#19191F]/90 border border-white/10 inline-flex items-center gap-1 text-[9px] font-mono text-arcade-text-secondary whitespace-nowrap">
              {state.direction === 1 ? (
                <>
                  <RotateCw className="w-2.5 h-2.5 text-arcade-lime" />
                  <span>CLOCKWISE</span>
                </>
              ) : (
                <>
                  <RotateCcw className="w-2.5 h-2.5 text-arcade-purple" />
                  <span>COUNTER</span>
                </>
              )}
            </div>

            {/* Persistent Stack Penalty Pill */}
            {state.pendingDrawCount > 0 && (
              <motion.div
                initial={{ scale: 0.8, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                className="absolute -top-3 left-1/2 -translate-x-1/2 z-20 px-2.5 py-0.5 rounded-full bg-[#E12D39] border border-white text-white font-mono text-[10px] font-black shadow-lg whitespace-nowrap"
              >
                STACK +{state.pendingDrawCount}
              </motion.div>
            )}

            {/* Discard Stack */}
            <div ref={discardPileRef} className="relative flex items-center justify-center">
              {state.recentDiscards.slice(-4, -1).map((c, idx) => (
                <div
                  key={c.id}
                  className="absolute opacity-75 pointer-events-none"
                  style={{
                    transform: `rotate(${idx === 0 ? -14 : idx === 1 ? 11 : -6}deg)`,
                  }}
                >
                  <UnoCardFace card={c} size="discard" />
                </div>
              ))}

              <AnimatePresence mode="popLayout">
                <motion.div
                  key={state.topCard.id}
                  initial={{ scale: 0.72, y: 26, rotate: -14, opacity: 0 }}
                  animate={{ scale: 1, y: 0, rotate: 0, opacity: 1 }}
                  exit={{ scale: 0.9, opacity: 0.3 }}
                  transition={{ type: 'spring', stiffness: 210, damping: 20 }}
                  className="relative z-10"
                  style={{
                    filter: `drop-shadow(0 0 20px ${activeTheme.glow})`,
                  }}
                >
                  <UnoCardFace card={state.topCard} size="discard" />
                </motion.div>
              </AnimatePresence>

              {/* Center Action Burst (+2, +4, +6, SKIP, REVERSE, UNO!) */}
              <AnimatePresence>
                {actionBurst && (
                  <motion.div
                    key={actionBurst.id}
                    initial={{ scale: 0.4, y: 10, opacity: 0 }}
                    animate={{ scale: 1.1, y: -58, opacity: 1 }}
                    exit={{ scale: 0.85, y: -82, opacity: 0 }}
                    transition={{ type: 'spring', stiffness: 280, damping: 18 }}
                    className={`absolute z-30 px-3.5 py-1 rounded-full font-display font-black text-sm sm:text-base tracking-wider shadow-2xl border-2 border-white whitespace-nowrap pointer-events-none ${
                      actionBurst.tone === 'danger'
                        ? 'bg-[#E12D39] text-white'
                        : actionBurst.tone === 'wild'
                          ? 'bg-gradient-to-r from-[#E12D39] via-[#EAB308] to-[#2563EB] text-white'
                          : actionBurst.tone === 'uno'
                            ? 'bg-[#FFE066] text-[#101014]'
                            : 'bg-arcade-orange text-[#101014]'
                    }`}
                  >
                    {actionBurst.label}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {/* 4-Quadrant Wild Color Picker Wheel */}
            <AnimatePresence>
              {pendingWildCard && (
                <motion.div
                  initial={{ scale: 0.45, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  exit={{ scale: 0.5, opacity: 0 }}
                  transition={{ type: 'spring', stiffness: 240, damping: 20 }}
                  className="absolute inset-0 z-30 flex flex-col items-center justify-center"
                >
                  <div className="w-32 h-32 sm:w-36 sm:h-36 rounded-full overflow-hidden border-4 border-white shadow-[0_16px_36px_rgba(0,0,0,0.85)] grid grid-cols-2 grid-rows-2 rotate-12">
                    <button
                      type="button"
                      aria-label="Choose Blue"
                      onClick={() => {
                        const card = pendingWildCard;
                        setPendingWildCard(null);
                        submitPlay(card, 'blue');
                      }}
                      className="bg-[#2563EB] hover:brightness-125 active:scale-95 transition"
                    />
                    <button
                      type="button"
                      aria-label="Choose Green"
                      onClick={() => {
                        const card = pendingWildCard;
                        setPendingWildCard(null);
                        submitPlay(card, 'green');
                      }}
                      className="bg-[#16A34A] hover:brightness-125 active:scale-95 transition"
                    />
                    <button
                      type="button"
                      aria-label="Choose Red"
                      onClick={() => {
                        const card = pendingWildCard;
                        setPendingWildCard(null);
                        submitPlay(card, 'red');
                      }}
                      className="bg-[#E12D39] hover:brightness-125 active:scale-95 transition"
                    />
                    <button
                      type="button"
                      aria-label="Choose Yellow"
                      onClick={() => {
                        const card = pendingWildCard;
                        setPendingWildCard(null);
                        submitPlay(card, 'yellow');
                      }}
                      className="bg-[#EAB308] hover:brightness-125 active:scale-95 transition"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => setPendingWildCard(null)}
                    className="mt-2 px-3 py-0.5 rounded-full bg-[#101014]/90 border border-white/25 text-white text-[11px] font-bold hover:bg-black"
                  >
                    Cancel
                  </button>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>

        <div className="shrink-0">
          {rightSeats.map((s) => renderOpponentSeat(s.playerId, s.tilt))}
        </div>
      </div>

      {/* Bottom Area: Your Seat (Left) + Your Interactive Hand (Center/Right) */}
      <div className="relative z-20 flex flex-col sm:flex-row items-center sm:items-end justify-between gap-3 pt-2">
        {/* Player Seat + UNO / Pass Controls */}
        <div className="flex items-center sm:flex-col sm:items-start gap-2.5 shrink-0">
          <SeatBadge
            nickname={me?.nickname ?? 'Player'}
            avatarId={me?.avatarId ?? 'fox'}
            cardCount={hand.length}
            isActive={isMyTurn}
            isSafeUno={hand.length === 1 && iCalledUno}
            timerProgress={timerProgress}
            isMe
          />

          <div className="flex items-center gap-2">
            {hand.length <= 2 && hand.length > 0 && (
              <button
                type="button"
                onClick={handleCallUno}
                disabled={iCalledUno || submitting}
                className={`px-3.5 py-1.5 rounded-full font-display font-black text-xs uppercase tracking-wider inline-flex items-center gap-1 shadow-lg border-2 ${
                  iCalledUno
                    ? 'bg-emerald-500 border-white text-white'
                    : 'bg-[#FFE066] border-white text-[#101014] motion-safe:animate-bounce cursor-pointer'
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
                disabled={submitting}
                className="px-3.5 py-1.5 rounded-full bg-white text-[#101014] font-display font-bold text-xs shadow-lg hover:bg-arcade-lime transition-colors"
              >
                Pass Turn
              </button>
            )}
          </div>
        </div>

        {/* Player's Hand */}
        <div className="w-full sm:flex-1 flex flex-col items-center sm:items-stretch">
          {isMyTurn && (
            <div className="mb-1 flex items-center justify-center">
              <span className="px-3 py-0.5 rounded-full bg-arcade-orange text-[#101014] font-mono text-[10px] font-black uppercase tracking-wider shadow">
                {mustDrawOnly
                  ? 'No match — tap draw pile'
                  : state.hasDrawnThisTurn
                    ? 'Play drawn card or pass'
                    : 'Your Turn — Pick a card'}
              </span>
            </div>
          )}

          <div
            ref={myHandRef}
            className="w-full flex items-end justify-start sm:justify-center overflow-x-auto pb-1.5 pt-6 px-2 sm:px-4"
          >
            <AnimatePresence initial={false}>
              {sortedHand.map((card, idx) => {
                const canPlay = isMyTurn && playableSet.has(card.id);
                const overlapClass =
                  idx === 0
                    ? ''
                    : sortedHand.length > 11
                      ? '-ml-4 sm:-ml-5'
                      : sortedHand.length > 7
                        ? '-ml-2 sm:-ml-2.5'
                        : 'ml-1 sm:ml-1.5';

                return (
                  <div key={card.id} className={`shrink-0 ${overlapClass}`}>
                    <UnoCardFace
                      card={card}
                      size={useCompactHand ? 'hand-compact' : 'hand'}
                      playable={canPlay}
                      dimmed={isMyTurn && !canPlay}
                      selected={pendingWildCard?.id === card.id}
                      onClick={canPlay ? () => handleCardClick(card) : undefined}
                    />
                  </div>
                );
              })}
            </AnimatePresence>
          </div>
        </div>
      </div>

      {/* Flying Card Animation Overlay */}
      <div className="pointer-events-none absolute inset-0 z-30 overflow-hidden">
        <AnimatePresence>
          {flyingItems.map((item) => (
            <motion.div
              key={item.id}
              initial={{
                x: item.fromX - 28,
                y: item.fromY - 40,
                scale: 0.72,
                rotate: item.rotateFrom,
                opacity: 0.95,
              }}
              animate={{
                x: item.toX - 28,
                y: item.toY - 40,
                scale: 1,
                rotate: item.rotateTo,
                opacity: 1,
              }}
              exit={{ opacity: 0, scale: 0.85 }}
              transition={{
                duration: 0.42,
                delay: item.delay,
                ease: [0.22, 1, 0.36, 1],
              }}
              className="absolute top-0 left-0"
            >
              {item.kind === 'play' && item.card ? (
                <UnoCardFace card={item.card} size="fly" />
              ) : (
                <UnoCardBack size="sm" />
              )}
            </motion.div>
          ))}
        </AnimatePresence>
      </div>

      {/* Initial Sync / Dealing Cards Overlay (only while waiting for private hand) */}
      <AnimatePresence>
        {state.phase === 'PLAYING' && !privateState && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="absolute inset-0 z-40 bg-[#101014]/90 backdrop-blur-md flex flex-col items-center justify-center p-6 gap-5"
          >
            <h3 className="font-display text-2xl sm:text-3xl font-black text-arcade-text tracking-tight">
              Dealing Cards...
            </h3>
            <div className="flex flex-wrap items-center justify-center gap-3">
              {state.turnOrder.map((pid) => {
                const p = room.players.find((pl) => pl.id === pid);
                return (
                  <div
                    key={pid}
                    className="arcade-card px-3.5 py-3 flex flex-col items-center gap-2 min-w-[96px]"
                  >
                    <AvatarBadge avatarId={p?.avatarId ?? 'fox'} size="sm" presence="playing" />
                    <span className="font-display text-xs font-bold text-arcade-text truncate max-w-[84px]">
                      {p?.nickname ?? 'Player'}
                    </span>
                    <UnoCardBack size="xs" />
                    <span className="font-mono text-[10px] text-arcade-lime font-bold">
                      Ready
                    </span>
                  </div>
                );
              })}
            </div>
            <div className="w-60 h-2.5 rounded-full bg-white/10 overflow-hidden">
              <motion.div
                initial={{ width: '25%' }}
                animate={{ width: '92%' }}
                transition={{ duration: 1.1, ease: 'easeOut' }}
                className="h-full bg-gradient-to-r from-arcade-orange to-arcade-lime rounded-full"
              />
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Winner Celebration Overlay (shown on GAME_END before/alongside ResultsView) */}
      <AnimatePresence>
        {state.phase === 'GAME_END' && state.winnerId && (
          <motion.div
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0 }}
            className="absolute inset-0 z-40 bg-[#101014]/80 backdrop-blur-sm flex flex-col items-center justify-center p-6 text-center gap-3"
          >
            <div className="w-16 h-16 rounded-2xl bg-arcade-orange/20 border-2 border-arcade-orange flex items-center justify-center shadow-glow">
              <Trophy className="w-8 h-8 text-[#FFE066]" />
            </div>
            <h3 className="font-display text-2xl sm:text-3xl font-black text-arcade-text">
              {room.players.find((p) => p.id === state.winnerId)?.nickname ?? 'Winner'} Wins!
            </h3>
            <p className="text-sm text-arcade-text-secondary max-w-sm">
              {state.lastActionText}
            </p>
          </motion.div>
        )}
      </AnimatePresence>

      {/* 7-0 Hand Swap Target Modal */}
      <NativeModalDialog
        open={Boolean(pendingSwapCard)}
        onClose={() => setPendingSwapCard(null)}
        ariaLabelledBy="uno-swap-title"
        contentClassName="arcade-card p-6 max-w-sm w-full space-y-4"
      >
        <h3 id="uno-swap-title" className="font-display text-lg font-bold text-arcade-text text-center">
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
                  if (!pendingSwapCard) return;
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
                <span className="font-mono text-xs tabular-nums text-arcade-text-muted">
                  {state.cardCounts[pid] ?? 0} cards
                </span>
              </button>
            );
          })}
        </div>
        <button
          type="button"
          onClick={() => setPendingSwapCard(null)}
          className="arcade-btn-secondary w-full text-sm"
        >
          Cancel
        </button>
      </NativeModalDialog>
    </div>
  );
}
