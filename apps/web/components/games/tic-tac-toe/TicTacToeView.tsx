'use client';

import { useState } from 'react';
import { motion } from 'framer-motion';
import { RotateCcw, Trophy, Users } from 'lucide-react';
import type { RoomState, TicTacToeState } from '@chaos/shared';
import { getChaosSocket } from '@/lib/socket';
import { chaosSound } from '@/lib/sound';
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
    chaosSound.move();
    socket.emit('game:action', { action: 'move', data: { index } }, (res) => {
      if (res && !res.ok && res.error) {
        chaosSound.error();
        setError(res.error);
      }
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

      {/* 3x3 Open Neon Hash Grid */}
      <div className="arcade-card p-4 sm:p-6 bg-[#0F0F14] border-white/10">
        <div className="relative aspect-square max-w-[360px] mx-auto select-none">
          <svg
            viewBox="0 0 300 300"
            className="w-full h-full block overflow-visible"
            aria-hidden="true"
          >
            <defs>
              <filter id="ttt-glow-grid" x="-30%" y="-30%" width="160%" height="160%">
                <feGaussianBlur stdDeviation="4.5" result="blur" />
                <feMerge>
                  <feMergeNode in="blur" />
                  <feMergeNode in="SourceGraphic" />
                </feMerge>
              </filter>
              <filter id="ttt-glow-x" x="-40%" y="-40%" width="180%" height="180%">
                <feGaussianBlur stdDeviation="6" result="blur" />
                <feMerge>
                  <feMergeNode in="blur" />
                  <feMergeNode in="SourceGraphic" />
                </feMerge>
              </filter>
              <filter id="ttt-glow-o" x="-40%" y="-40%" width="180%" height="180%">
                <feGaussianBlur stdDeviation="6" result="blur" />
                <feMerge>
                  <feMergeNode in="blur" />
                  <feMergeNode in="SourceGraphic" />
                </feMerge>
              </filter>
              <filter id="ttt-glow-win" x="-40%" y="-40%" width="180%" height="180%">
                <feGaussianBlur stdDeviation="7" result="blur" />
                <feMerge>
                  <feMergeNode in="blur" />
                  <feMergeNode in="SourceGraphic" />
                </feMerge>
              </filter>
            </defs>

            {/* Open # Hash Grid Lines (no outer border) */}
            <g filter="url(#ttt-glow-grid)" strokeLinecap="round">
              {[
                { x1: 100, y1: 6, x2: 100, y2: 294 },
                { x1: 200, y1: 6, x2: 200, y2: 294 },
                { x1: 6, y1: 100, x2: 294, y2: 100 },
                { x1: 6, y1: 200, x2: 294, y2: 200 },
              ].map((ln, i) => (
                <g key={i}>
                  <line {...ln} stroke="#8354F5" strokeWidth="9" opacity="0.28" />
                  <line {...ln} stroke="#8354F5" strokeWidth="4.5" opacity="0.55" />
                  <line {...ln} stroke="#F3ECFF" strokeWidth="2.2" />
                </g>
              ))}
            </g>

            {/* Subtle highlight on last move cell */}
            {state.lastMoveIndex !== null && state.winningLine === null && (() => {
              const col = state.lastMoveIndex % 3;
              const row = Math.floor(state.lastMoveIndex / 3);
              return (
                <rect
                  x={col * 100 + 8}
                  y={row * 100 + 8}
                  width={84}
                  height={84}
                  rx={12}
                  fill="#FFFFFF"
                  opacity={0.035}
                />
              );
            })()}

            {/* Marks (Crisp Neon-Tube X and O) */}
            {state.board.map((cell, idx) => {
              if (!cell) return null;
              const col = idx % 3;
              const row = Math.floor(idx / 3);
              const cx = col * 100 + 50;
              const cy = row * 100 + 50;
              const isWin = winSet.has(idx);
              const d = 26;

              if (cell === 'X') {
                const haloColor = isWin ? '#C5F36A' : '#FF6548';
                const coreColor = isWin ? '#F7FFE6' : '#FFF1ED';
                return (
                  <g
                    key={idx}
                    filter={isWin ? 'url(#ttt-glow-win)' : 'url(#ttt-glow-x)'}
                    strokeLinecap="round"
                  >
                    <line
                      x1={cx - d}
                      y1={cy - d}
                      x2={cx + d}
                      y2={cy + d}
                      stroke={haloColor}
                      strokeWidth="12"
                      opacity="0.32"
                    />
                    <line
                      x1={cx + d}
                      y1={cy - d}
                      x2={cx - d}
                      y2={cy + d}
                      stroke={haloColor}
                      strokeWidth="12"
                      opacity="0.32"
                    />
                    <line
                      x1={cx - d}
                      y1={cy - d}
                      x2={cx + d}
                      y2={cy + d}
                      stroke={haloColor}
                      strokeWidth="6.5"
                      opacity="0.85"
                    />
                    <line
                      x1={cx + d}
                      y1={cy - d}
                      x2={cx - d}
                      y2={cy + d}
                      stroke={haloColor}
                      strokeWidth="6.5"
                      opacity="0.85"
                    />
                    <line
                      x1={cx - d}
                      y1={cy - d}
                      x2={cx + d}
                      y2={cy + d}
                      stroke={coreColor}
                      strokeWidth="2.8"
                    />
                    <line
                      x1={cx + d}
                      y1={cy - d}
                      x2={cx - d}
                      y2={cy + d}
                      stroke={coreColor}
                      strokeWidth="2.8"
                    />
                  </g>
                );
              }

              const haloColor = isWin ? '#C5F36A' : '#8354F5';
              const coreColor = isWin ? '#F7FFE6' : '#F3ECFF';
              return (
                <g
                  key={idx}
                  filter={isWin ? 'url(#ttt-glow-win)' : 'url(#ttt-glow-o)'}
                >
                  <circle
                    cx={cx}
                    cy={cy}
                    r={28}
                    fill="none"
                    stroke={haloColor}
                    strokeWidth="12"
                    opacity="0.3"
                  />
                  <circle
                    cx={cx}
                    cy={cy}
                    r={28}
                    fill="none"
                    stroke={haloColor}
                    strokeWidth="6.5"
                    opacity="0.85"
                  />
                  <circle
                    cx={cx}
                    cy={cy}
                    r={28}
                    fill="none"
                    stroke={coreColor}
                    strokeWidth="2.8"
                  />
                </g>
              );
            })}

            {/* Continuous Winning Strike-Through Beam */}
            {state.winningLine && state.winningLine.length === 3 && (() => {
              const first = state.winningLine[0];
              const last = state.winningLine[2];
              const x1 = (first % 3) * 100 + 50;
              const y1 = Math.floor(first / 3) * 100 + 50;
              const x2 = (last % 3) * 100 + 50;
              const y2 = Math.floor(last / 3) * 100 + 50;
              const dx = x2 - x1;
              const dy = y2 - y1;
              const len = Math.hypot(dx, dy) || 1;
              const ext = 34;
              const sx = x1 - (dx / len) * ext;
              const sy = y1 - (dy / len) * ext;
              const ex = x2 + (dx / len) * ext;
              const ey = y2 + (dy / len) * ext;
              const mx = (x1 + x2) / 2;
              const my = (y1 + y2) / 2;

              return (
                <g filter="url(#ttt-glow-win)" strokeLinecap="round">
                  <motion.line
                    initial={{ pathLength: 0, opacity: 0.4 }}
                    animate={{ pathLength: 1, opacity: 0.35 }}
                    transition={{ duration: 0.32, ease: 'easeOut' }}
                    x1={sx}
                    y1={sy}
                    x2={ex}
                    y2={ey}
                    stroke="#C5F36A"
                    strokeWidth="16"
                  />
                  <motion.line
                    initial={{ pathLength: 0, opacity: 0.7 }}
                    animate={{ pathLength: 1, opacity: 0.9 }}
                    transition={{ duration: 0.32, ease: 'easeOut' }}
                    x1={sx}
                    y1={sy}
                    x2={ex}
                    y2={ey}
                    stroke="#C5F36A"
                    strokeWidth="7"
                  />
                  <motion.line
                    initial={{ pathLength: 0 }}
                    animate={{ pathLength: 1 }}
                    transition={{ duration: 0.32, ease: 'easeOut' }}
                    x1={sx}
                    y1={sy}
                    x2={ex}
                    y2={ey}
                    stroke="#F8FFE6"
                    strokeWidth="3.2"
                  />
                  <circle cx={mx} cy={my} r="6" fill="#F8FFE6" opacity="0.85" />
                </g>
              );
            })()}
          </svg>

          {/* Invisible Interactive 3x3 Hit Grid */}
          <div className="absolute inset-0 grid grid-cols-3 grid-rows-3">
            {state.board.map((cell, idx) => {
              const canTap = isMyTurn && cell === null;
              return (
                <button
                  key={idx}
                  type="button"
                  disabled={!canTap}
                  onClick={() => handleMove(idx)}
                  aria-label={`Cell ${idx + 1}${cell ? `: ${cell}` : ''}`}
                  className={`group flex items-center justify-center bg-transparent border-0 outline-none ${
                    canTap ? 'cursor-pointer' : 'cursor-default'
                  }`}
                >
                  {canTap && mySymbol && (
                    <span
                      className={`opacity-0 group-hover:opacity-25 transition-opacity font-display text-5xl font-light pointer-events-none ${
                        mySymbol === 'X' ? 'text-arcade-orange' : 'text-arcade-purple'
                      }`}
                    >
                      {mySymbol === 'X' ? '✕' : '○'}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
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
