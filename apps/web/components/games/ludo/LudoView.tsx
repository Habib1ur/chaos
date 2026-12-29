'use client';

import { useEffect, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { Crown, Dices, Maximize2, Minimize2, SkipForward, Trophy } from 'lucide-react';
import type { LudoColor, LudoPlayerState, LudoState, RoomState } from '@chaos/shared';
import { getChaosSocket } from '@/lib/socket';
import { chaosSound } from '@/lib/sound';
import { AvatarBadge } from '@/components/shared/AvatarBadge';
import { LudoBoard } from './LudoBoard';

const DICE_PIPS: Record<number, number[]> = {
  1: [4],
  2: [0, 8],
  3: [0, 4, 8],
  4: [0, 2, 6, 8],
  5: [0, 2, 4, 6, 8],
  6: [0, 2, 3, 5, 6, 8],
};

function WhiteDice({
  value,
  tumbling,
  isActive,
  canRoll,
  onRoll,
}: {
  value: number | null;
  tumbling: boolean;
  isActive: boolean;
  canRoll: boolean;
  onRoll: () => void;
}) {
  const shown = isActive ? value : null;
  const pips = shown ? (DICE_PIPS[shown] ?? []) : [];
  const prefersReducedMotion = useReducedMotion();

  return (
    <motion.button
      type="button"
      disabled={!canRoll}
      onClick={onRoll}
      aria-label={canRoll ? 'Roll dice' : shown ? `Dice showing ${shown}` : 'Dice'}
      animate={
        tumbling && isActive
          ? prefersReducedMotion
            ? { opacity: [1, 0.7, 1] }
            : {
              rotate: [0, -24, 28, -20, 16, -8, 0],
              y: [0, -10, 2, -8, 1, -4, 0],
              scale: [1, 1.3, 0.92, 1.24, 0.96, 1.1, 1],
            }
          : canRoll && !prefersReducedMotion
            ? { scale: [1, 1.09, 1] }
            : { rotate: 0, y: 0, scale: 1 }
      }
      transition={
        tumbling && isActive
          ? { duration: 1.35, ease: 'easeInOut' }
          : canRoll && !prefersReducedMotion
            ? { repeat: Infinity, duration: 1.15, ease: 'easeInOut' }
            : { duration: 0.25 }
      }
      className={`w-11 h-11 sm:w-12 sm:h-12 rounded-xl bg-gradient-to-br from-white to-slate-200 border-2 border-slate-300 shadow-[0_6px_14px_rgba(0,0,0,0.45)] p-1.5 grid grid-cols-3 grid-rows-3 place-items-center shrink-0 transition-all touch-manipulation ${canRoll
          ? 'cursor-pointer ring-2 ring-[#FF6248] shadow-[0_0_18px_rgba(255,98,72,0.75)]'
          : isActive
            ? 'cursor-default opacity-100 ring-2 ring-amber-400/80'
            : 'cursor-default opacity-40'
        }`}
      title={canRoll ? 'Tap to Roll Dice' : undefined}
    >
      {shown ? (
        Array.from({ length: 9 }).map((_, idx) => (
          <span
            key={idx}
            className={`w-1.5 h-1.5 sm:w-2 sm:h-2 rounded-full transition-opacity ${pips.includes(idx) ? 'bg-slate-900 opacity-100' : 'opacity-0'
              }`}
          />
        ))
      ) : (
        <Dices className="col-span-3 row-span-3 w-5 h-5 sm:w-6 sm:h-6 text-slate-800" />
      )}
    </motion.button>
  );
}

const COLOR_ACCENT: Record<LudoColor, string> = {
  red: 'border-rose-500/60 bg-rose-500/10',
  green: 'border-emerald-500/60 bg-emerald-500/10',
  yellow: 'border-amber-400/60 bg-amber-400/10',
  blue: 'border-blue-500/60 bg-blue-500/10',
};

function PlayerHudCard({
  player,
  color,
  isActive,
  isMe,
  canRoll,
  diceValue,
  tumbling,
  onRoll,
}: {
  player: LudoPlayerState | undefined;
  color: LudoColor;
  isActive: boolean;
  isMe: boolean;
  canRoll: boolean;
  diceValue: number | null;
  tumbling: boolean;
  onRoll: () => void;
}) {
  if (!player) return null;

  return (
    <div
      className={`rounded-xl border-2 px-2.5 py-2 flex items-center justify-between gap-2 transition-all ${isActive
          ? `${COLOR_ACCENT[color]} ring-2 ring-[#FF6248]/80 shadow-lg`
          : 'border-white/10 bg-[#141824]'
        }`}
    >
      <div className="flex items-center gap-2 min-w-0">
        <AvatarBadge avatarId={player.avatarId} size="sm" />
        <div className="min-w-0">
          <p className="text-xs font-bold text-white truncate">
            {player.nickname}
            {isMe ? ' (You)' : ''}
          </p>
          <p className="text-[10px] text-white/70 font-mono">
            {player.finishedCount}/4 Home • {player.captures}⚔
          </p>
        </div>
      </div>

      <WhiteDice
        value={diceValue}
        tumbling={tumbling}
        isActive={isActive}
        canRoll={canRoll}
        onRoll={onRoll}
      />
    </div>
  );
}

export function LudoView({
  room,
  state,
  playerId,
}: {
  room: RoomState;
  state: LudoState;
  playerId: string;
}) {
  const socket = getChaosSocket();
  const isHost = room.hostId === playerId;
  const myLudoPlayer = state.players.find((p) => p.playerId === playerId);
  const winner = state.players.find((p) => p.playerId === state.winnerId);

  const [tumbling, setTumbling] = useState(false);
  const [isAnimatingSequence, setIsAnimatingSequence] = useState(false);
  const [displayDice, setDisplayDice] = useState<number | null>(state.diceValue);
  const [visualActivePlayerId, setVisualActivePlayerId] = useState<string>(state.activePlayerId);
  const [boardState, setBoardState] = useState<LudoState>(state);
  const [actionError, setActionError] = useState<string | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);

  // Exit fullscreen on Escape and lock body scroll while open
  useEffect(() => {
    if (!isFullscreen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsFullscreen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isFullscreen]);

  const prevRollRef = useRef(state.rollCount);
  const prevActiveRef = useRef(state.activePlayerId);
  const prevEventRef = useRef(state.lastEvent);

  useEffect(() => {
    if (state.rollCount > prevRollRef.current) {
      const rollerId = prevActiveRef.current || state.activePlayerId;
      prevRollRef.current = state.rollCount;
      prevActiveRef.current = state.activePlayerId;

      setIsAnimatingSequence(true);
      setTumbling(true);
      setVisualActivePlayerId(rollerId);
      chaosSound.diceRoll();

      let ticks = 0;
      const interval = setInterval(() => {
        ticks += 1;
        setDisplayDice(((ticks * 2 + Math.floor(Math.random() * 5)) % 6) + 1);
        if (ticks >= 11) {
          clearInterval(interval);
          setTumbling(false);
          setDisplayDice(state.diceValue);
        }
      }, 125);

      const finishTimer = setTimeout(() => {
        setBoardState(state);
        setVisualActivePlayerId(state.activePlayerId);
        setIsAnimatingSequence(false);
      }, 1950);

      return () => {
        clearInterval(interval);
        clearTimeout(finishTimer);
      };
    }

    prevActiveRef.current = state.activePlayerId;
    setTumbling(false);
    setIsAnimatingSequence(false);
    setBoardState(state);
    setVisualActivePlayerId(state.activePlayerId);
    setDisplayDice(state.diceValue);
  }, [state]);

  useEffect(() => {
    if (state.lastEvent && state.lastEvent !== prevEventRef.current) {
      prevEventRef.current = state.lastEvent;
      if (state.phase === 'finished') {
        chaosSound.victory();
      } else if (state.lastEvent.includes('captured')) {
        chaosSound.capture();
      } else if (state.lastEvent.includes('got a token home')) {
        chaosSound.crown();
      }
    }
  }, [state.lastEvent, state.phase]);

  const emitAction = (action: string, data?: unknown) => {
    setActionError(null);
    socket.emit('game:action', { action, data }, (res) => {
      if (!res?.ok && res?.error) {
        setActionError(res.error);
      }
    });
  };

  const handleRoll = () => {
    if (isAnimatingSequence || state.activePlayerId !== playerId || state.phase !== 'rolling') {
      return;
    }
    emitAction('roll');
  };

  const handleMoveToken = (tokenId: number) => {
    if (isAnimatingSequence || state.activePlayerId !== playerId || state.phase !== 'moving') {
      return;
    }
    emitAction('move', { tokenId });
  };

  const byColor = (color: LudoColor) => boardState.players.find((p) => p.color === color);
  const visualActivePlayer = boardState.players.find(
    (p) => p.playerId === visualActivePlayerId
  );
  const isMyTurn = state.activePlayerId === playerId;
  const canIRoll = !isAnimatingSequence && isMyTurn && state.phase === 'rolling';

  return (
    <div
      className={
        isFullscreen
          ? 'fixed inset-2 sm:inset-5 z-50 bg-arcade-bg/98 backdrop-blur-md rounded-2xl border border-arcade-border p-3 sm:p-5 overflow-y-auto overscroll-contain shadow-2xl flex flex-col gap-3'
          : 'w-full flex flex-col gap-3'
      }
    >
      {/* Top Status & Fullscreen Controls */}
      <div className="rounded-xl bg-arcade-surface border border-white/10 px-3 py-2 flex items-center justify-between gap-2 text-xs shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          {isMyTurn && state.phase !== 'finished' && (
            <span className="px-2 py-0.5 rounded bg-arcade-orange text-arcade-bg text-[10px] font-extrabold uppercase tracking-wider shrink-0">
              Your Turn
            </span>
          )}
          <span className="font-medium text-slate-200 truncate">
            {tumbling
              ? `${visualActivePlayer?.nickname ?? 'Player'} is rolling...`
              : !isAnimatingSequence && isMyTurn && state.phase === 'moving'
                ? `Rolled ${state.diceValue}! Click a highlighted token on the board.`
                : state.lastEvent ?? 'Match in progress'}
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {!myLudoPlayer && (
            <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-white/10 text-slate-400">
              Spectating
            </span>
          )}
          {state.consecutiveSixes > 0 && (
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300">
              {state.consecutiveSixes}×6
            </span>
          )}
          {isHost && !isMyTurn && state.phase !== 'finished' && (
            <button
              type="button"
              onClick={() => emitAction('skip-turn')}
              className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-1 rounded-full bg-white/10 hover:bg-white/20 text-slate-300 hover:text-white transition-colors"
              title="Skip current player's turn"
            >
              <SkipForward className="w-3 h-3" />
              <span>Skip</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setIsFullscreen((f) => !f)}
            className="inline-flex items-center gap-1 text-[10px] font-semibold px-2.5 py-1 rounded-full bg-white/10 hover:bg-white/20 text-slate-200 transition-colors"
            title={isFullscreen ? 'Exit Full Screen' : 'Full Screen'}
          >
            {isFullscreen ? (
              <>
                <Minimize2 className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Exit</span>
              </>
            ) : (
              <>
                <Maximize2 className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Full Screen</span>
              </>
            )}
          </button>
        </div>
      </div>

      {actionError && (
        <div className="rounded-lg bg-red-500/15 border border-red-500/30 px-3 py-1 text-xs text-red-300 text-center shrink-0">
          {actionError}
        </div>
      )}

      {/* Player Dice & Status Bar (Full Width, Clean) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 w-full">
        {(['red', 'green', 'yellow', 'blue'] as LudoColor[]).map((color) => {
          const p = byColor(color);
          const isActive = p?.playerId === visualActivePlayerId && state.phase !== 'finished';
          return (
            <PlayerHudCard
              key={color}
              player={p}
              color={color}
              isActive={isActive}
              isMe={p?.playerId === playerId}
              canRoll={canIRoll && p?.playerId === playerId}
              diceValue={displayDice}
              tumbling={tumbling}
              onRoll={handleRoll}
            />
          );
        })}
      </div>

      {/* Full-Width Classic Square Ludo Board */}
      <div className="w-full flex items-center justify-center">
        <LudoBoard
          state={boardState}
          myPlayerId={playerId}
          visualActivePlayerId={visualActivePlayerId}
          isAnimatingSequence={isAnimatingSequence}
          onMoveToken={handleMoveToken}
        />
      </div>

      {/* Winner Banner */}
      {state.phase === 'finished' && (
        <div className="rounded-xl bg-gradient-to-br from-amber-500/20 to-arcade-purple/20 border border-amber-400/40 px-3 py-2 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2.5">
            <Trophy className="w-6 h-6 text-amber-400 shrink-0" />
            <div>
              <p className="text-[10px] uppercase tracking-wider text-amber-300 font-bold">
                Ludo Winner
              </p>
              <h3 className="text-sm font-extrabold text-white">
                {winner?.nickname ?? 'Champion'}
              </h3>
            </div>
          </div>
          {isHost && (
            <button
              type="button"
              onClick={() => emitAction('finish')}
              className="px-3.5 py-2 rounded-lg bg-[#FF6248] hover:bg-[#ff745d] text-white font-bold text-xs inline-flex items-center gap-1.5"
            >
              <Crown className="w-3.5 h-3.5" />
              <span>View Final Results</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
}
