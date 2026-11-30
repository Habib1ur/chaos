'use client';

import { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { Crown, Dices, ShieldCheck, SkipForward, Swords, Trophy } from 'lucide-react';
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

const POD_THEME: Record<
  LudoColor,
  { border: string; bg: string; diceBg: string; diceBorder: string; badge: string }
> = {
  red: {
    border: 'border-rose-500/60',
    bg: 'from-rose-950/80 to-slate-900/90',
    diceBg: 'bg-rose-500',
    diceBorder: 'border-rose-300',
    badge: 'bg-rose-500',
  },
  green: {
    border: 'border-emerald-500/60',
    bg: 'from-emerald-950/80 to-slate-900/90',
    diceBg: 'bg-emerald-500',
    diceBorder: 'border-emerald-300',
    badge: 'bg-emerald-500',
  },
  yellow: {
    border: 'border-amber-400/60',
    bg: 'from-amber-950/80 to-slate-900/90',
    diceBg: 'bg-amber-400',
    diceBorder: 'border-amber-200',
    badge: 'bg-amber-400',
  },
  blue: {
    border: 'border-blue-500/60',
    bg: 'from-blue-950/80 to-slate-900/90',
    diceBg: 'bg-blue-500',
    diceBorder: 'border-blue-300',
    badge: 'bg-blue-500',
  },
};

function DiceBox({
  value,
  color,
  tumbling,
  canRoll,
  onRoll,
}: {
  value: number | null;
  color: LudoColor;
  tumbling: boolean;
  canRoll: boolean;
  onRoll: () => void;
}) {
  const theme = POD_THEME[color];
  const pips = value ? (DICE_PIPS[value] ?? []) : [];

  return (
    <motion.button
      type="button"
      disabled={!canRoll}
      onClick={onRoll}
      animate={
        tumbling
          ? { rotate: [0, 90, 180, 270, 360], scale: [1, 1.16, 0.94, 1.12, 1] }
          : canRoll
          ? { scale: [1, 1.06, 1] }
          : { rotate: 0, scale: 1 }
      }
      transition={
        tumbling
          ? { duration: 0.36, ease: 'easeInOut' }
          : canRoll
          ? { repeat: Infinity, duration: 1.1, ease: 'easeInOut' }
          : { duration: 0.15 }
      }
      className={`relative w-12 h-12 sm:w-14 sm:h-14 rounded-xl border-2 ${theme.diceBg} ${theme.diceBorder} shadow-lg p-2 grid grid-cols-3 grid-rows-3 place-items-center shrink-0 transition-shadow ${
        canRoll
          ? 'cursor-pointer ring-2 ring-white shadow-[0_0_20px_rgba(255,255,255,0.45)]'
          : 'cursor-default opacity-95'
      }`}
      title={canRoll ? 'Tap to Roll Dice' : undefined}
    >
      {value ? (
        Array.from({ length: 9 }).map((_, idx) => (
          <span
            key={idx}
            className={`w-2 h-2 sm:w-2.5 sm:h-2.5 rounded-full transition-opacity ${
              pips.includes(idx)
                ? color === 'yellow'
                  ? 'bg-slate-900 opacity-100'
                  : 'bg-white opacity-100'
                : 'opacity-0'
            }`}
          />
        ))
      ) : (
        <Dices
          className={`col-span-3 row-span-3 w-6 h-6 ${
            color === 'yellow' ? 'text-slate-900' : 'text-white'
          }`}
        />
      )}
    </motion.button>
  );
}

function PlayerPod({
  player,
  color,
  align,
  isActive,
  isMe,
  canRoll,
  diceValue,
  tumbling,
  onRoll,
}: {
  player: LudoPlayerState | undefined;
  color: LudoColor;
  align: 'left' | 'right';
  isActive: boolean;
  isMe: boolean;
  canRoll: boolean;
  diceValue: number | null;
  tumbling: boolean;
  onRoll: () => void;
}) {
  const theme = POD_THEME[color];

  if (!player) {
    return (
      <div className="rounded-xl border border-white/5 bg-white/[0.02] px-3 py-2 flex items-center justify-center text-[11px] text-white/25 min-h-[60px]">
        Empty Seat
      </div>
    );
  }

  return (
    <div
      className={`rounded-2xl border-2 bg-gradient-to-br ${theme.bg} ${
        isActive ? 'border-white shadow-[0_0_18px_rgba(255,255,255,0.22)]' : theme.border
      } px-2.5 py-2 sm:px-3.5 sm:py-2.5 flex items-center gap-2.5 min-h-[64px] transition-all ${
        align === 'right' ? 'flex-row-reverse text-right' : ''
      }`}
    >
      <AvatarBadge avatarId={player.avatarId} size="sm" />

      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5 justify-start">
          <p className="text-xs sm:text-sm font-bold text-white truncate w-full">
            {player.nickname}
            {isMe ? ' (You)' : ''}
          </p>
        </div>
        <div
          className={`flex items-center gap-2.5 text-[11px] text-white/75 mt-0.5 ${
            align === 'right' ? 'justify-end' : 'justify-start'
          }`}
        >
          <span className="inline-flex items-center gap-1" title="Tokens Home">
            <ShieldCheck className="w-3 h-3 text-emerald-400" />
            {player.finishedCount}/4
          </span>
          <span className="inline-flex items-center gap-1" title="Captures">
            <Swords className="w-3 h-3 text-amber-400" />
            {player.captures}
          </span>
        </div>
      </div>

      {isActive && (
        <DiceBox
          value={diceValue}
          color={color}
          tumbling={tumbling}
          canRoll={canRoll}
          onRoll={onRoll}
        />
      )}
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
  const activePlayer = state.players.find((p) => p.playerId === state.activePlayerId);
  const myLudoPlayer = state.players.find((p) => p.playerId === playerId);
  const isMyTurn = state.activePlayerId === playerId;
  const winner = state.players.find((p) => p.playerId === state.winnerId);

  const [tumbling, setTumbling] = useState(false);
  const [displayDice, setDisplayDice] = useState<number | null>(state.diceValue);
  const [actionError, setActionError] = useState<string | null>(null);
  const prevRollRef = useRef(state.rollCount);
  const prevEventRef = useRef(state.lastEvent);

  // Tumble animation & dice sound whenever ANY player rolls
  useEffect(() => {
    if (state.rollCount > prevRollRef.current) {
      prevRollRef.current = state.rollCount;
      chaosSound.diceRoll();
      setTumbling(true);

      let ticks = 0;
      const interval = setInterval(() => {
        ticks += 1;
        setDisplayDice(((ticks * 2 + Math.floor(Math.random() * 5)) % 6) + 1);
        if (ticks >= 5) {
          clearInterval(interval);
          setDisplayDice(state.diceValue);
          setTumbling(false);
        }
      }, 65);

      return () => clearInterval(interval);
    }
    setDisplayDice(state.diceValue);
  }, [state.rollCount, state.diceValue]);

  // Play capture / home / victory / hop sound on state events
  useEffect(() => {
    if (state.lastEvent && state.lastEvent !== prevEventRef.current) {
      prevEventRef.current = state.lastEvent;
      if (state.phase === 'finished') {
        chaosSound.victory();
      } else if (state.lastEvent.includes('captured')) {
        chaosSound.capture();
      } else if (state.lastEvent.includes('got a token home')) {
        chaosSound.crown();
      } else if (state.lastEvent.includes('moved') || state.lastEvent.includes('deployed')) {
        chaosSound.tokenHop();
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
    if (!isMyTurn || state.phase !== 'rolling' || tumbling) return;
    emitAction('roll');
  };

  const handleMoveToken = (tokenId: number) => {
    if (!isMyTurn || state.phase !== 'moving') return;
    emitAction('move', { tokenId });
  };

  const byColor = (color: LudoColor) => state.players.find((p) => p.color === color);
  const canIRoll = isMyTurn && state.phase === 'rolling' && !tumbling;

  return (
    <div className="max-w-[700px] mx-auto space-y-2.5 sm:space-y-3">
      {/* Compact Event & Turn Strip */}
      <div className="rounded-xl bg-white/5 border border-white/10 px-3 py-2 flex items-center justify-between gap-2 text-xs sm:text-sm">
        <span className="font-medium text-arcade-text-primary truncate">
          {state.lastEvent ?? 'Match in progress'}
        </span>
        <div className="flex items-center gap-2 shrink-0">
          {!myLudoPlayer && (
            <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-white/10 text-arcade-text-secondary">
              Spectating
            </span>
          )}
          {state.consecutiveSixes > 0 && (
            <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300">
              {state.consecutiveSixes}×6
            </span>
          )}
        </div>
      </div>

      {actionError && (
        <div className="rounded-xl bg-red-500/15 border border-red-500/30 px-3 py-1.5 text-xs text-red-300 text-center">
          {actionError}
        </div>
      )}

      {/* Top 2 Player Pods: Red (Top-Left) & Green (Top-Right) */}
      <div className="grid grid-cols-2 gap-2 sm:gap-3">
        <PlayerPod
          player={byColor('red')}
          color="red"
          align="left"
          isActive={byColor('red')?.playerId === state.activePlayerId && state.phase !== 'finished'}
          isMe={byColor('red')?.playerId === playerId}
          canRoll={canIRoll && byColor('red')?.playerId === playerId}
          diceValue={displayDice}
          tumbling={tumbling}
          onRoll={handleRoll}
        />
        <PlayerPod
          player={byColor('green')}
          color="green"
          align="right"
          isActive={byColor('green')?.playerId === state.activePlayerId && state.phase !== 'finished'}
          isMe={byColor('green')?.playerId === playerId}
          canRoll={canIRoll && byColor('green')?.playerId === playerId}
          diceValue={displayDice}
          tumbling={tumbling}
          onRoll={handleRoll}
        />
      </div>

      {/* Big Centerpiece Board */}
      <LudoBoard
        state={state}
        myPlayerId={playerId}
        onMoveToken={handleMoveToken}
      />

      {/* Bottom 2 Player Pods: Blue (Bottom-Left) & Yellow (Bottom-Right) */}
      <div className="grid grid-cols-2 gap-2 sm:gap-3">
        <PlayerPod
          player={byColor('blue')}
          color="blue"
          align="left"
          isActive={byColor('blue')?.playerId === state.activePlayerId && state.phase !== 'finished'}
          isMe={byColor('blue')?.playerId === playerId}
          canRoll={canIRoll && byColor('blue')?.playerId === playerId}
          diceValue={displayDice}
          tumbling={tumbling}
          onRoll={handleRoll}
        />
        <PlayerPod
          player={byColor('yellow')}
          color="yellow"
          align="right"
          isActive={byColor('yellow')?.playerId === state.activePlayerId && state.phase !== 'finished'}
          isMe={byColor('yellow')?.playerId === playerId}
          canRoll={canIRoll && byColor('yellow')?.playerId === playerId}
          diceValue={displayDice}
          tumbling={tumbling}
          onRoll={handleRoll}
        />
      </div>

      {/* Bottom Action Bar (Roll prompt / Move prompt / Host Skip / Winner) */}
      {state.phase !== 'finished' ? (
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          {canIRoll ? (
            <button
              type="button"
              onClick={handleRoll}
              className="btn-arcade btn-arcade-primary flex-1 justify-center gap-2 min-h-[46px]"
            >
              <Dices className="w-5 h-5" />
              <span>Roll Dice</span>
            </button>
          ) : isMyTurn && state.phase === 'moving' ? (
            <div className="flex-1 text-center py-2.5 px-4 rounded-xl bg-emerald-500/15 border border-emerald-400/30 text-sm font-bold text-emerald-300 animate-pulse">
              Tap a bouncing pawn on the board to move {state.diceValue}!
            </div>
          ) : (
            <div className="flex-1 text-center py-2 px-3 rounded-xl bg-white/5 text-xs sm:text-sm text-arcade-text-secondary">
              Waiting for <span className="font-semibold text-white">{activePlayer?.nickname}</span>...
            </div>
          )}

          {isHost && !isMyTurn && (
            <button
              type="button"
              onClick={() => emitAction('skip-turn')}
              className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-2.5 rounded-xl bg-white/10 hover:bg-white/15 text-arcade-text-secondary hover:text-white transition-colors"
            >
              <SkipForward className="w-3.5 h-3.5" />
              <span>Skip Turn</span>
            </button>
          )}
        </div>
      ) : (
        <div className="rounded-2xl bg-gradient-to-br from-amber-500/20 to-arcade-purple/20 border border-amber-400/40 p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Trophy className="w-8 h-8 text-amber-400 shrink-0" />
            <div>
              <p className="text-[11px] uppercase tracking-wider text-amber-300 font-bold">
                Ludo Winner
              </p>
              <h3 className="text-lg font-extrabold text-white">
                {winner?.nickname ?? 'Champion'}
              </h3>
            </div>
          </div>
          {isHost && (
            <button
              type="button"
              onClick={() => emitAction('finish')}
              className="btn-arcade btn-arcade-primary gap-2"
            >
              <Crown className="w-4 h-4" />
              <span>View Final Results</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
}
