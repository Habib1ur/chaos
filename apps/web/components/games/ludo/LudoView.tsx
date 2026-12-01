'use client';

import { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { Crown, Dices, SkipForward, Trophy } from 'lucide-react';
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

  return (
    <motion.button
      type="button"
      disabled={!canRoll}
      onClick={onRoll}
      animate={
        tumbling && isActive
          ? { rotate: [0, 120, 240, 360], scale: [1, 1.18, 0.92, 1.12, 1] }
          : canRoll
          ? { scale: [1, 1.07, 1] }
          : { rotate: 0, scale: 1 }
      }
      transition={
        tumbling && isActive
          ? { duration: 0.72, ease: 'easeInOut' }
          : canRoll
          ? { repeat: Infinity, duration: 1.05, ease: 'easeInOut' }
          : { duration: 0.2 }
      }
      className={`w-7 h-7 sm:w-9 sm:h-9 rounded-lg bg-white border border-slate-300 shadow-md p-1 grid grid-cols-3 grid-rows-3 place-items-center shrink-0 transition-all ${
        canRoll
          ? 'cursor-pointer ring-2 ring-[#FF6248] shadow-[0_0_14px_rgba(255,98,72,0.7)]'
          : isActive
          ? 'cursor-default opacity-100 ring-1 ring-white/80'
          : 'cursor-default opacity-35'
      }`}
      title={canRoll ? 'Tap to Roll Dice' : undefined}
    >
      {shown ? (
        Array.from({ length: 9 }).map((_, idx) => (
          <span
            key={idx}
            className={`w-1 h-1 sm:w-1.5 sm:h-1.5 rounded-full transition-opacity ${
              pips.includes(idx) ? 'bg-slate-900 opacity-100' : 'opacity-0'
            }`}
          />
        ))
      ) : (
        <Dices className="col-span-3 row-span-3 w-3.5 h-3.5 sm:w-4 sm:h-4 text-slate-800" />
      )}
    </motion.button>
  );
}

const CORNER_POS: Record<LudoColor, string> = {
  red: 'top-0 left-0',
  green: 'top-0 right-0',
  blue: 'bottom-0 left-0',
  yellow: 'bottom-0 right-0',
};

function CornerLobbyHeader({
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

  const isRight = color === 'green' || color === 'yellow';

  return (
    <div
      className={`absolute ${CORNER_POS[color]} w-[43.75%] h-[11.5%] px-[2.2%] pt-[0.8%] pointer-events-none flex items-center`}
    >
      <div
        className={`w-full h-full rounded-lg bg-slate-950/80 backdrop-blur-sm border px-1.5 sm:px-2.5 flex items-center justify-between gap-1.5 pointer-events-auto ${
          isActive
            ? 'border-[#FF6248] shadow-[0_0_12px_rgba(255,98,72,0.4)]'
            : 'border-white/15'
        } ${isRight ? 'flex-row-reverse' : ''}`}
      >
        <div
          className={`flex items-center gap-1.5 min-w-0 ${
            isRight ? 'flex-row-reverse text-right' : ''
          }`}
        >
          <div className="shrink-0 scale-75 sm:scale-90 origin-center">
            <AvatarBadge avatarId={player.avatarId} size="sm" />
          </div>
          <div className="min-w-0">
            <p className="text-[10px] sm:text-xs font-bold text-white truncate leading-tight">
              {player.nickname}
              {isMe ? ' (You)' : ''}
            </p>
            <p className="text-[9px] sm:text-[10px] text-white/70 leading-tight font-mono">
              {player.finishedCount}/4 • {player.captures}⚔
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

    prevActiveRef.current = state.activePlayerId;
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
    <div className="w-full h-full flex flex-col gap-1.5 min-h-0">
      {/* Compact Notification Bar */}
      <div className="rounded-xl bg-[#141824] border border-white/10 px-3 py-1.5 flex items-center justify-between gap-2 text-xs shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          {isMyTurn && state.phase !== 'finished' && (
            <span className="px-2 py-0.5 rounded bg-[#FF6248] text-white text-[10px] font-extrabold uppercase tracking-wider shrink-0">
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
              className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full bg-white/10 hover:bg-white/20 text-slate-300 hover:text-white transition-colors"
              title="Skip current player's turn"
            >
              <SkipForward className="w-3 h-3" />
              <span>Skip</span>
            </button>
          )}
        </div>
      </div>

      {actionError && (
        <div className="rounded-lg bg-red-500/15 border border-red-500/30 px-3 py-1 text-xs text-red-300 text-center shrink-0">
          {actionError}
        </div>
      )}

      {/* Full-Width / Full-Height Rectangular Ludo Board */}
      <div className="flex-1 min-h-0 w-full">
        <LudoBoard
          state={boardState}
          myPlayerId={playerId}
          visualActivePlayerId={visualActivePlayerId}
          isAnimatingSequence={isAnimatingSequence}
          onMoveToken={handleMoveToken}
        >
          {(['red', 'green', 'blue', 'yellow'] as LudoColor[]).map((color) => {
            const p = byColor(color);
            const isActive = p?.playerId === visualActivePlayerId && state.phase !== 'finished';
            return (
              <CornerLobbyHeader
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
        </LudoBoard>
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
