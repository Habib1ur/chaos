'use client';

import { useState } from 'react';
import { motion } from 'framer-motion';
import { Crown, Dices, ShieldCheck, Swords, Trophy } from 'lucide-react';
import type { LudoState, RoomState } from '@chaos/shared';
import { getChaosSocket } from '@/lib/socket';
import { chaosSound } from '@/lib/sound';
import { LudoBoard } from './LudoBoard';
import { COLOR_THEME } from './ludoGeometry';

const DICE_PIPS: Record<number, number[]> = {
  1: [4],
  2: [0, 8],
  3: [0, 4, 8],
  4: [0, 2, 6, 8],
  5: [0, 2, 4, 6, 8],
  6: [0, 2, 3, 5, 6, 8],
};

function DiceFace({ value }: { value: number | null }) {
  const pips = value ? (DICE_PIPS[value] ?? []) : [];
  return (
    <div className="w-14 h-14 rounded-xl bg-white text-slate-900 shadow-lg border-2 border-slate-200 p-2 grid grid-cols-3 grid-rows-3 place-items-center">
      {Array.from({ length: 9 }).map((_, idx) => (
        <span
          key={idx}
          className={`w-2.5 h-2.5 rounded-full transition-opacity ${
            pips.includes(idx) ? 'bg-slate-900 opacity-100' : 'opacity-0'
          }`}
        />
      ))}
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

  const [isRolling, setIsRolling] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const emitAction = (action: string, data?: unknown) => {
    setActionError(null);
    socket.emit('game:action', { action, data }, (res) => {
      if (!res?.ok && res?.error) {
        setActionError(res.error);
      }
    });
  };

  const handleRoll = () => {
    if (!isMyTurn || state.phase !== 'rolling' || isRolling) return;
    setIsRolling(true);
    chaosSound.click();
    emitAction('roll');
    setTimeout(() => setIsRolling(false), 350);
  };

  const handleMoveToken = (tokenId: number) => {
    if (!isMyTurn || state.phase !== 'moving') return;
    chaosSound.reveal();
    emitAction('move', { tokenId });
  };

  return (
    <div className="space-y-4">
      <div className="arcade-card p-4 sm:p-6 space-y-5">
        {/* Header & Turn Status */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="text-xs font-bold uppercase tracking-wider px-3 py-1 rounded-full bg-arcade-lime/15 text-arcade-lime">
              Ludo • {state.players.length} Players
            </span>
            {!myLudoPlayer && (
              <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-white/10 text-arcade-text-secondary">
                Spectating
              </span>
            )}
          </div>

          {activePlayer && state.phase !== 'finished' && (
            <div className="flex items-center gap-2 text-sm font-semibold">
              <span
                className="w-3 h-3 rounded-full inline-block ring-2 ring-white/40"
                style={{ backgroundColor: COLOR_THEME[activePlayer.color].fill }}
              />
              <span>
                {isMyTurn ? (
                  <span className="text-arcade-lime">Your Turn!</span>
                ) : (
                  <span>{activePlayer.nickname}&apos;s Turn</span>
                )}
              </span>
            </div>
          )}
        </div>

        {/* Last Event Banner */}
        {state.lastEvent && (
          <div className="rounded-xl bg-white/5 border border-white/10 px-4 py-2.5 text-sm text-center font-medium text-arcade-text-primary">
            {state.lastEvent}
          </div>
        )}

        {actionError && (
          <div className="rounded-xl bg-red-500/15 border border-red-500/30 px-4 py-2 text-xs text-red-300 text-center">
            {actionError}
          </div>
        )}

        {/* Main Grid: Board + Controls */}
        <div className="grid lg:grid-cols-[1fr_280px] gap-6 items-start">
          <LudoBoard
            state={state}
            myPlayerId={playerId}
            onMoveToken={handleMoveToken}
          />

          <div className="space-y-4">
            {/* Dice & Action Panel */}
            {state.phase !== 'finished' ? (
              <div className="rounded-2xl bg-white/5 border border-white/10 p-4 space-y-4 text-center">
                <div className="flex items-center justify-center gap-4">
                  <motion.div
                    key={state.rollCount}
                    initial={{ rotate: -20, scale: 0.85 }}
                    animate={{ rotate: 0, scale: 1 }}
                    transition={{ type: 'spring', stiffness: 300, damping: 18 }}
                  >
                    <DiceFace value={state.diceValue} />
                  </motion.div>
                </div>

                {isMyTurn && state.phase === 'rolling' && (
                  <button
                    type="button"
                    onClick={handleRoll}
                    disabled={isRolling}
                    className="btn-arcade btn-arcade-primary w-full justify-center gap-2 min-h-[48px]"
                  >
                    <Dices className="w-5 h-5" />
                    <span>{isRolling ? 'Rolling...' : 'Roll Dice'}</span>
                  </button>
                )}

                {isMyTurn && state.phase === 'moving' && (
                  <p className="text-xs font-semibold text-arcade-lime animate-pulse">
                    Tap a glowing token on the board to move {state.diceValue}!
                  </p>
                )}

                {!isMyTurn && activePlayer && (
                  <div className="space-y-2.5">
                    <p className="text-xs text-arcade-text-secondary">
                      Waiting for {activePlayer.nickname} to{' '}
                      {state.phase === 'rolling' ? 'roll the dice' : 'move a token'}...
                    </p>
                    {isHost && (
                      <button
                        type="button"
                        onClick={() => emitAction('skip-turn')}
                        className="text-xs font-semibold px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-arcade-text-secondary hover:text-white transition-colors"
                      >
                        Skip Turn (Host)
                      </button>
                    )}
                  </div>
                )}

                {state.consecutiveSixes > 0 && (
                  <p className="text-[11px] text-amber-300 font-medium">
                    🔥 {state.consecutiveSixes}× six{state.consecutiveSixes > 1 ? 'es' : ''} in a row (3 forfeits turn)
                  </p>
                )}
              </div>
            ) : (
              <div className="rounded-2xl bg-gradient-to-br from-amber-500/20 to-arcade-purple/20 border border-amber-400/30 p-5 text-center space-y-3">
                <Trophy className="w-10 h-10 text-amber-400 mx-auto" />
                <div>
                  <p className="text-xs uppercase tracking-wider text-amber-300 font-bold">
                    Winner
                  </p>
                  <h3 className="text-xl font-extrabold text-white">
                    {winner?.nickname ?? 'Champion'}
                  </h3>
                </div>
                {isHost && (
                  <button
                    type="button"
                    onClick={() => emitAction('finish')}
                    className="btn-arcade btn-arcade-primary w-full justify-center gap-2"
                  >
                    <Crown className="w-4 h-4" />
                    <span>View Final Results</span>
                  </button>
                )}
              </div>
            )}

            {/* Player Standings */}
            <div className="space-y-2">
              <p className="text-xs font-bold uppercase tracking-wider text-arcade-text-secondary px-1">
                Players
              </p>
              {state.players.map((p) => {
                const theme = COLOR_THEME[p.color];
                const isTurn = p.playerId === state.activePlayerId && state.phase !== 'finished';
                return (
                  <div
                    key={p.playerId}
                    className={`rounded-xl px-3.5 py-2.5 border transition-colors flex items-center justify-between gap-2 ${
                      isTurn
                        ? 'bg-white/10 border-white/30'
                        : 'bg-white/5 border-white/10'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className="w-3.5 h-3.5 rounded-full shrink-0"
                        style={{ backgroundColor: theme.fill }}
                      />
                      <span className="text-sm font-semibold truncate">
                        {p.nickname}
                        {p.playerId === playerId ? ' (You)' : ''}
                      </span>
                    </div>
                    <div className="flex items-center gap-3 text-xs text-arcade-text-secondary shrink-0">
                      <span title="Tokens Home" className="inline-flex items-center gap-1">
                        <ShieldCheck className="w-3.5 h-3.5 text-arcade-lime" />
                        {p.finishedCount}/4
                      </span>
                      <span title="Captures" className="inline-flex items-center gap-1">
                        <Swords className="w-3.5 h-3.5 text-arcade-orange" />
                        {p.captures}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
