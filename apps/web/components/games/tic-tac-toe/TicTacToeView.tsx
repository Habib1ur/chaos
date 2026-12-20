'use client';

import { useState } from 'react';
import { motion } from 'framer-motion';
import { RotateCcw, Trophy, Users } from 'lucide-react';
import type { RoomState, TicTacToeState } from '@chaos/shared';
import { getChaosSocket } from '@/lib/socket';
import { AvatarBadge } from '@/components/shared/AvatarBadge';

interface Props {
  room: RoomState;
  state: TicTacToeState;
  playerId: string | null;
  isHost: boolean;
}

export function TicTacToeView({ room, state, playerId, isHost }: Props) {
  const socket = getChaosSocket();
  const [error, setError] = useState<string | null>(null);

  const playerX = room.players.find((p) => p.id === state.playerXId);
  const playerO = room.players.find((p) => p.id === state.playerOId);
  const isMyTurn = state.phase === 'playing' && state.currentTurnPlayerId === playerId;
  const isParticipant = playerId === state.playerXId || playerId === state.playerOId;
  const mySymbol: 'X' | 'O' | null =
    playerId === state.playerXId ? 'X' : playerId === state.playerOId ? 'O' : null;

  const winSet = new Set(state.winningLine ?? []);
  const xWins = state.wins[state.playerXId] ?? 0;
  const oWins = state.wins[state.playerOId] ?? 0;

  const handleMove = (index: number) => {
    if (!isMyTurn || state.board[index] !== null) return;
    setError(null);
    socket.emit('game:action', { action: 'move', data: { index } }, (res) => {
      if (res && !res.ok && res.error) setError(res.error);
    });
  };

  const handleNextRound = () => {
    setError(null);
    socket.emit('game:action', { action: 'next-round' }, (res) => {
      if (res && !res.ok && res.error) setError(res.error);
    });
  };

  return (
    <div className="max-w-lg mx-auto space-y-5">
      {/* Match Scoreboard Banner */}
      <div className="arcade-card p-4 sm:p-5 space-y-3">
        <div className="flex items-center justify-between text-[11px] font-mono font-bold uppercase tracking-wider text-arcade-text-muted">
          <span>Round {state.round}</span>
          <span className="text-arcade-lime">First to {state.targetWins} Wins</span>
          <span>{state.draws} Draws</span>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div
            className={`rounded-2xl p-3 border-2 flex items-center gap-2.5 transition-all ${
              state.currentTurnPlayerId === state.playerXId && state.phase === 'playing'
                ? 'border-arcade-orange bg-arcade-orange/15 shadow-[0_0_20px_rgba(255,101,72,0.28)]'
                : 'border-white/10 bg-[#14141A]'
            }`}
          >
            <AvatarBadge avatarId={playerX?.avatarId ?? 'fox'} size="sm" />
            <div className="min-w-0 flex-1">
              <p className="font-display font-bold text-sm text-arcade-text truncate">
                {playerX?.nickname ?? 'Player X'}
              </p>
              <p className="font-mono text-xs font-black text-arcade-orange">✕ · {xWins}</p>
            </div>
          </div>

          <div
            className={`rounded-2xl p-3 border-2 flex items-center gap-2.5 transition-all ${
              state.currentTurnPlayerId === state.playerOId && state.phase === 'playing'
                ? 'border-arcade-purple bg-arcade-purple/15 shadow-[0_0_20px_rgba(131,84,245,0.28)]'
                : 'border-white/10 bg-[#14141A]'
            }`}
          >
            <AvatarBadge avatarId={playerO?.avatarId ?? 'tiger'} size="sm" />
            <div className="min-w-0 flex-1">
              <p className="font-display font-bold text-sm text-arcade-text truncate">
                {playerO?.nickname ?? 'Player O'}
              </p>
              <p className="font-mono text-xs font-black text-arcade-purple">○ · {oWins}</p>
            </div>
          </div>
        </div>

        <div className="text-center">
          <span
            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold ${
              state.phase === 'round-over'
                ? 'bg-arcade-lime text-[#101014]'
                : isMyTurn
                  ? 'bg-arcade-orange text-[#101014]'
                  : 'bg-white/10 text-arcade-text-secondary'
            }`}
          >
            {state.phase === 'round-over' && <Trophy className="w-3.5 h-3.5" />}
            <span>
              {state.phase === 'playing' && isMyTurn
                ? `Your Turn (${mySymbol === 'X' ? '✕' : '○'})!`
                : state.lastActionText}
            </span>
          </span>
        </div>
      </div>

      {/* 3x3 Tactile Neon Grid */}
      <div className="arcade-card p-4 sm:p-5">
        <div className="grid grid-cols-3 gap-3 aspect-square max-w-[360px] mx-auto">
          {state.board.map((cell, idx) => {
            const isWinCell = winSet.has(idx);
            const isLast = state.lastMoveIndex === idx;
            const canTap = isMyTurn && cell === null;

            return (
              <motion.button
                key={idx}
                type="button"
                disabled={!canTap}
                whileTap={canTap ? { scale: 0.93 } : undefined}
                onClick={() => handleMove(idx)}
                className={`rounded-2xl border-2 flex items-center justify-center font-display font-black text-5xl sm:text-6xl select-none transition-all ${
                  isWinCell
                    ? 'bg-arcade-lime/20 border-arcade-lime shadow-[0_0_24px_rgba(197,243,106,0.45)]'
                    : isLast
                      ? 'bg-[#22212D] border-white/30'
                      : canTap
                        ? 'bg-[#17171F] border-white/12 hover:border-arcade-orange/60 hover:bg-[#1E1E29] cursor-pointer shadow-[0_4px_0_#0A0A0E]'
                        : 'bg-[#14141A] border-white/8 cursor-default'
                }`}
              >
                {cell === 'X' && (
                  <motion.span
                    initial={{ scale: 0.4, opacity: 0, rotate: -20 }}
                    animate={{ scale: 1, opacity: 1, rotate: 0 }}
                    className={isWinCell ? 'text-arcade-lime' : 'text-arcade-orange'}
                  >
                    ✕
                  </motion.span>
                )}
                {cell === 'O' && (
                  <motion.span
                    initial={{ scale: 0.4, opacity: 0 }}
                    animate={{ scale: 1, opacity: 1 }}
                    className={isWinCell ? 'text-arcade-lime' : 'text-arcade-purple'}
                  >
                    ○
                  </motion.span>
                )}
              </motion.button>
            );
          })}
        </div>
      </div>

      {/* Round Over Actions */}
      {state.phase === 'round-over' && (isHost || isParticipant) && (
        <button
          type="button"
          onClick={handleNextRound}
          className="arcade-btn-primary w-full inline-flex items-center justify-center gap-2"
        >
          <RotateCcw className="w-4 h-4" />
          <span>
            {state.queuePlayerIds.length > 0 ? 'Next Challenger →' : 'Next Round →'}
          </span>
        </button>
      )}

      {/* Spectator Queue */}
      {state.queuePlayerIds.length > 0 && (
        <div className="arcade-card p-3.5 flex items-center justify-between gap-2 text-xs">
          <span className="inline-flex items-center gap-1.5 font-mono uppercase tracking-wider text-arcade-text-muted shrink-0">
            <Users className="w-3.5 h-3.5" />
            Queue:
          </span>
          <span className="font-bold text-arcade-text truncate">
            {state.queuePlayerIds
              .map((id) => room.players.find((p) => p.id === id)?.nickname ?? 'Player')
              .join(' · ')}
          </span>
        </div>
      )}

      {error && (
        <p className="text-center text-xs font-bold text-arcade-error">{error}</p>
      )}
    </div>
  );
}
