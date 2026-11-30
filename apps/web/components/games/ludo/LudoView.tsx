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
  { border: string; bg: string; diceBg: string; diceBorder: string }
> = {
  red: {
    border: 'border-rose-500/60',
    bg: 'from-rose-950/85 to-slate-900/95',
    diceBg: 'bg-rose-500',
    diceBorder: 'border-rose-300',
  },
  green: {
    border: 'border-emerald-500/60',
    bg: 'from-emerald-950/85 to-slate-900/95',
    diceBg: 'bg-emerald-500',
    diceBorder: 'border-emerald-300',
  },
  yellow: {
    border: 'border-amber-400/60',
    bg: 'from-amber-950/85 to-slate-900/95',
    diceBg: 'bg-amber-400',
    diceBorder: 'border-amber-200',
  },
  blue: {
    border: 'border-blue-500/60',
    bg: 'from-blue-950/85 to-slate-900/95',
    diceBg: 'bg-blue-500',
    diceBorder: 'border-blue-300',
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
          ? { rotate: [0, 120, 240, 360], scale: [1, 1.18, 0.92, 1.12, 1] }
          : canRoll
          ? { scale: [1, 1.06, 1] }
          : { rotate: 0, scale: 1 }
      }
      transition={
        tumbling
          ? { duration: 0.72, ease: 'easeInOut' }
          : canRoll
          ? { repeat: Infinity, duration: 1.1, ease: 'easeInOut' }
          : { duration: 0.2 }
      }
      className={`relative w-10 h-10 sm:w-12 sm:h-12 rounded-xl border-2 ${theme.diceBg} ${theme.diceBorder} shadow-lg p-1.5 sm:p-2 grid grid-cols-3 grid-rows-3 place-items-center shrink-0 transition-shadow ${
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
            className={`w-1.5 h-1.5 sm:w-2 sm:h-2 rounded-full transition-opacity ${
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
          className={`col-span-3 row-span-3 w-5 h-5 ${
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
      <div className="rounded-xl border border-white/5 bg-white/[0.02] px-2.5 py-1.5 flex items-center justify-center text-[11px] text-white/25 min-h-[50px]">
        Empty Seat
      </div>
    );
  }

  return (
    <div
      className={`rounded-xl border-2 bg-gradient-to-br ${theme.bg} ${
        isActive ? 'border-white shadow-[0_0_16px_rgba(255,255,255,0.22)]' : theme.border
      } px-2 py-1.5 sm:px-3 sm:py-2 flex items-center gap-2 min-h-[50px] sm:min-h-[58px] transition-all ${
        align === 'right' ? 'flex-row-reverse text-right' : ''
      }`}
    >
      <AvatarBadge avatarId={player.avatarId} size="sm" />

      <div className="min-w-0 flex-1">
        <p className="text-xs sm:text-sm font-bold text-white truncate">
          {player.nickname}
          {isMe ? ' (You)' : ''}
        </p>
        <div
          className={`flex items-center gap-2 text-[10px] sm:text-[11px] text-white/75 ${
            align === 'right' ? 'justify-end' : 'justify-start'
          }`}
        >
          <span className="inline-flex items-center gap-0.5" title="Tokens Home">
            <ShieldCheck className="w-3 h-3 text-emerald-400" />
            {player.finishedCount}/4
          </span>
          <span className="inline-flex items-center gap-0.5" title="Captures">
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
  const myLudoPlayer = state.players.find((p) => p.playerId === playerId);
  const winner = state.players.find((p) => p.playerId === state.winnerId);

  const [tumbling, setTumbling] = useState(false);
  const [isAnimatingSequence, setIsAnimatingSequence] = useState(false);
  const [displayDice, setDisplayDice] = useState<number | null>(state.diceValue);
  const [visualActivePlayerId, setVisualActivePlayerId] = useState<string>(state.activePlayerId);
  const [boardState, setBoardState] = useState<LudoState>(state);
  const [actionError, setActionError] = useState<string | null>(null);

  const prevRollRef = useRef(state.rollCount);
  const prevActiveRef = useRef(state.activePlayerId);
  const prevEventRef = useRef(state.lastEvent);

  // Slow dice roll -> hold on rolled result -> then move pawn & switch turn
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
        if (ticks >= 6) {
          clearInterval(interval);
          setTumbling(false);
          setDisplayDice(state.diceValue);
        }
      }, 120);

      // Hold on the rolled result for 750ms before applying board move & turn switch
      const finishTimer = setTimeout(() => {
        setBoardState(state);
        setVisualActivePlayerId(state.activePlayerId);
        setIsAnimatingSequence(false);
      }, 1480);

      return () => {
        clearInterval(interval);
        clearTimeout(finishTimer);
      };
    }

    // Non-roll state updates (e.g., manual move, skip-turn, finish)
    prevActiveRef.current = state.activePlayerId;
    setBoardState(state);
    setVisualActivePlayerId(state.activePlayerId);
    setDisplayDice(state.diceValue);
  }, [state]);

  // Play capture / home / victory sound on events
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
  const canIRoll =
    !isAnimatingSequence && isMyTurn && state.phase === 'rolling';

  return (
    <div className="w-full rounded-2xl border border-white/10 bg-white/[0.03] p-2 sm:p-3 space-y-2">
      {/* Compact Event Strip */}
      <div className="rounded-xl bg-white/5 border border-white/10 px-3 py-1.5 flex items-center justify-between gap-2 text-[11px] sm:text-xs">
        <span className="font-medium text-arcade-text-primary truncate">
          {tumbling
            ? `${visualActivePlayer?.nickname ?? 'Player'} is rolling...`
            : state.lastEvent ?? 'Match in progress'}
        </span>
        <div className="flex items-center gap-1.5 shrink-0">
          {!myLudoPlayer && (
            <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-white/10 text-arcade-text-secondary">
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
              className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full bg-white/10 hover:bg-white/20 text-arcade-text-secondary hover:text-white transition-colors"
              title="Skip current player's turn"
            >
              <SkipForward className="w-3 h-3" />
              <span>Skip</span>
            </button>
          )}
        </div>
      </div>

      {actionError && (
        <div className="rounded-lg bg-red-500/15 border border-red-500/30 px-3 py-1 text-xs text-red-300 text-center">
          {actionError}
        </div>
      )}

      {/* Mobile Top 2 Player Pods: Red & Green */}
      <div className="grid grid-cols-2 gap-1.5 lg:hidden">
        <PlayerPod
          player={byColor('red')}
          color="red"
          align="left"
          isActive={byColor('red')?.playerId === visualActivePlayerId && state.phase !== 'finished'}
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
          isActive={byColor('green')?.playerId === visualActivePlayerId && state.phase !== 'finished'}
          isMe={byColor('green')?.playerId === playerId}
          canRoll={canIRoll && byColor('green')?.playerId === playerId}
          diceValue={displayDice}
          tumbling={tumbling}
          onRoll={handleRoll}
        />
      </div>

      {/* Full-Width Desktop Rectangular Arena: Left Pods | Board | Right Pods */}
      <div className="lg:grid lg:grid-cols-[190px_1fr_190px] xl:grid-cols-[210px_1fr_210px] lg:gap-3 lg:items-stretch">
        <div className="hidden lg:flex flex-col justify-between py-1">
          <PlayerPod
            player={byColor('red')}
            color="red"
            align="left"
            isActive={byColor('red')?.playerId === visualActivePlayerId && state.phase !== 'finished'}
            isMe={byColor('red')?.playerId === playerId}
            canRoll={canIRoll && byColor('red')?.playerId === playerId}
            diceValue={displayDice}
            tumbling={tumbling}
            onRoll={handleRoll}
          />
          <PlayerPod
            player={byColor('blue')}
            color="blue"
            align="left"
            isActive={byColor('blue')?.playerId === visualActivePlayerId && state.phase !== 'finished'}
            isMe={byColor('blue')?.playerId === playerId}
            canRoll={canIRoll && byColor('blue')?.playerId === playerId}
            diceValue={displayDice}
            tumbling={tumbling}
            onRoll={handleRoll}
          />
        </div>

        <LudoBoard
          state={boardState}
          myPlayerId={playerId}
          visualActivePlayerId={visualActivePlayerId}
          isAnimatingSequence={isAnimatingSequence}
          onMoveToken={handleMoveToken}
        />

        <div className="hidden lg:flex flex-col justify-between py-1">
          <PlayerPod
            player={byColor('green')}
            color="green"
            align="right"
            isActive={byColor('green')?.playerId === visualActivePlayerId && state.phase !== 'finished'}
            isMe={byColor('green')?.playerId === playerId}
            canRoll={canIRoll && byColor('green')?.playerId === playerId}
            diceValue={displayDice}
            tumbling={tumbling}
            onRoll={handleRoll}
          />
          <PlayerPod
            player={byColor('yellow')}
            color="yellow"
            align="right"
            isActive={byColor('yellow')?.playerId === visualActivePlayerId && state.phase !== 'finished'}
            isMe={byColor('yellow')?.playerId === playerId}
            canRoll={canIRoll && byColor('yellow')?.playerId === playerId}
            diceValue={displayDice}
            tumbling={tumbling}
            onRoll={handleRoll}
          />
        </div>
      </div>

      {/* Mobile Bottom 2 Player Pods: Blue & Yellow */}
      <div className="grid grid-cols-2 gap-1.5 lg:hidden">
        <PlayerPod
          player={byColor('blue')}
          color="blue"
          align="left"
          isActive={byColor('blue')?.playerId === visualActivePlayerId && state.phase !== 'finished'}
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
          isActive={byColor('yellow')?.playerId === visualActivePlayerId && state.phase !== 'finished'}
          isMe={byColor('yellow')?.playerId === playerId}
          canRoll={canIRoll && byColor('yellow')?.playerId === playerId}
          diceValue={displayDice}
          tumbling={tumbling}
          onRoll={handleRoll}
        />
      </div>

      {/* Compact Move / Winner Banner */}
      {state.phase === 'finished' ? (
        <div className="rounded-xl bg-gradient-to-br from-amber-500/20 to-arcade-purple/20 border border-amber-400/40 px-3 py-2.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <Trophy className="w-6 h-6 text-amber-400 shrink-0" />
            <div>
              <p className="text-[10px] uppercase tracking-wider text-amber-300 font-bold">
                Ludo Winner
              </p>
              <h3 className="text-sm sm:text-base font-extrabold text-white">
                {winner?.nickname ?? 'Champion'}
              </h3>
            </div>
          </div>
          {isHost && (
            <button
              type="button"
              onClick={() => emitAction('finish')}
              className="btn-arcade btn-arcade-primary text-xs py-2 px-3 gap-1.5"
            >
              <Crown className="w-3.5 h-3.5" />
              <span>View Final Results</span>
            </button>
          )}
        </div>
      ) : (
        !isAnimatingSequence &&
        isMyTurn &&
        state.phase === 'moving' && (
          <div className="text-center py-1.5 px-3 rounded-xl bg-emerald-500/15 border border-emerald-400/30 text-xs font-bold text-emerald-300 animate-pulse">
            Tap a bouncing pawn on the board to move {state.diceValue}!
          </div>
        )
      )}
    </div>
  );
}
