'use client';

import { useState } from 'react';
import { motion } from 'framer-motion';
import { RotateCcw, Trophy } from 'lucide-react';
import type { Connect4State, RoomState } from '@chaos/shared';
import { getChaosSocket } from '@/lib/socket';
import { chaosSound } from '@/lib/sound';
import { AvatarBadge } from '@/components/shared/AvatarBadge';

export function Connect4View({
  room,
  state,
  playerId,
  isHost,
}: {
  room: RoomState;
  state: Connect4State;
  playerId: string | null;
  isHost: boolean;
}) {
  const socket = getChaosSocket();
  const [hoverCol, setHoverCol] = useState<number | null>(null);
  const p1 = room.players.find((p) => p.id === state.player1Id);
  const p2 = room.players.find((p) => p.id === state.player2Id);
  const isMyTurn = state.phase === 'playing' && state.currentTurnPlayerId === playerId;
  const winSet = new Set(state.winningCells ?? []);

  const drop = (col: number) => {
    if (!isMyTurn) return;
    chaosSound.move();
    socket.emit('game:action', { action: 'drop', data: { col } });
  };

  return (
    <div className="max-w-lg mx-auto space-y-4">
      <div className="arcade-card p-4 space-y-3">
        <div className="flex justify-between text-[11px] font-mono font-bold text-arcade-text-muted">
          <span>ROUND {state.round}</span>
          <span className="text-arcade-lime">FIRST TO {state.targetWins}</span>
          <span>{state.draws} DRAWS</span>
        </div>
        <div className="grid grid-cols-2 gap-2.5">
          {[
            { p: p1, id: state.player1Id, color: '#FF6548' },
            { p: p2, id: state.player2Id, color: '#C5F36A' },
          ].map(({ p, id, color }) => {
            const active = state.currentTurnPlayerId === id && state.phase === 'playing';
            return (
              <div
                key={id}
                className="rounded-xl p-2.5 border-2 flex items-center gap-2"
                style={{
                  borderColor: active ? color : 'rgba(255,255,255,0.1)',
                  backgroundColor: active ? `${color}1A` : '#14141A',
                }}
              >
                <AvatarBadge avatarId={p?.avatarId ?? 'fox'} size="sm" />
                <div className="min-w-0 flex-1">
                  <p className="font-display font-bold text-xs truncate">{p?.nickname ?? 'Player'}</p>
                  <p className="font-mono text-[11px] font-black" style={{ color }}>
                    {state.wins[id] ?? 0} wins
                  </p>
                </div>
              </div>
            );
          })}
        </div>
        <div className="text-center">
          <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold ${state.phase === 'round-over' ? 'bg-arcade-lime text-[#101014]' : isMyTurn ? 'bg-arcade-orange text-[#101014]' : 'bg-white/10 text-arcade-text-secondary'}`}>
            {state.phase === 'round-over' && <Trophy className="w-3.5 h-3.5" />}
            {isMyTurn ? 'Your Turn — Pick a Column!' : state.lastActionText}
          </span>
        </div>
      </div>

      <div className="arcade-card p-3 sm:p-4 bg-[#101320] border-white/10">
        <div className="grid grid-cols-7 gap-1.5 sm:gap-2 touch-manipulation">
          {state.board.map((cell, idx) => {
            const col = idx % state.cols;
            const isWin = winSet.has(idx);
            const isHover = hoverCol === col && isMyTurn;
            return (
              <button
                key={idx}
                type="button"
                disabled={!isMyTurn}
                onMouseEnter={() => setHoverCol(col)}
                onMouseLeave={() => setHoverCol(null)}
                onClick={() => drop(col)}
                className={`aspect-square rounded-full flex items-center justify-center transition-all ${
                  isHover ? 'bg-white/10 cursor-pointer' : 'bg-[#090B12]'
                } border border-white/10`}
              >
                {cell !== null && (
                  <motion.span
                    initial={{ scale: 0.4, y: -24 }}
                    animate={{ scale: 1, y: 0 }}
                    className={`w-[84%] h-[84%] rounded-full shadow-inner ${isWin ? 'ring-2 ring-white motion-safe:animate-pulse' : ''}`}
                    style={{
                      backgroundColor: cell === 1 ? '#FF6548' : '#C5F36A',
                      boxShadow: `0 0 14px ${cell === 1 ? 'rgba(255,101,72,0.6)' : 'rgba(197,243,106,0.6)'}`,
                    }}
                  />
                )}
              </button>
            );
          })}
        </div>
      </div>

      {state.phase === 'round-over' && (isHost || playerId === state.player1Id || playerId === state.player2Id) && (
        <button
          type="button"
          onClick={() => socket.emit('game:action', { action: 'next-round' })}
          className="arcade-btn-primary w-full py-3 inline-flex items-center justify-center gap-2"
        >
          <RotateCcw className="w-4 h-4" />
          <span>Next Round →</span>
        </button>
      )}
    </div>
  );
}
