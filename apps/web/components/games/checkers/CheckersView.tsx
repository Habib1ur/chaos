'use client';

import { useEffect, useMemo, useState } from 'react';
import { RotateCcw, Trophy } from 'lucide-react';
import type { CheckersState, RoomState } from '@chaos/shared';
import { getChaosSocket } from '@/lib/socket';
import { chaosSound } from '@/lib/sound';

export function CheckersView({
  room,
  state,
  playerId,
  isHost,
}: {
  room: RoomState;
  state: CheckersState;
  playerId: string | null;
  isHost: boolean;
}) {
  const socket = getChaosSocket();
  const [selected, setSelected] = useState<number | null>(null);

  useEffect(() => {
    setSelected(null);
  }, [state.currentTurnPlayerId, state.round, state.phase]);
  const myColor: 'r' | 'b' | null =
    playerId === state.redPlayerId ? 'r' : playerId === state.blackPlayerId ? 'b' : null;
  const isMyTurn = state.phase === 'playing' && state.currentTurnPlayerId === playerId;
  const flipped = myColor === 'b';

  const targets = useMemo(
    () =>
      selected === null
        ? new Set<number>()
        : new Set(state.legalMoves.filter((m) => m.from === selected).map((m) => m.to)),
    [selected, state.legalMoves]
  );

  const validFrom = useMemo(
    () => new Set(state.legalMoves.map((m) => m.from)),
    [state.legalMoves]
  );

  const onSq = (sq: number) => {
    if (!isMyTurn) return;
    if (selected !== null && targets.has(sq)) {
      chaosSound.move();
      socket.emit('game:action', { action: 'move', data: { from: selected, to: sq } });
      setSelected(null);
      return;
    }
    if (validFrom.has(sq)) {
      chaosSound.click();
      setSelected(sq);
    } else {
      setSelected(null);
    }
  };

  const redName = room.players.find((p) => p.id === state.redPlayerId)?.nickname ?? 'Red';
  const blackName = room.players.find((p) => p.id === state.blackPlayerId)?.nickname ?? 'Black';
  const indices = Array.from({ length: 64 }, (_, i) => (flipped ? 63 - i : i));

  return (
    <div className="max-w-lg mx-auto space-y-4">
      <div className="arcade-card p-4 space-y-2 text-center">
        <div className="flex justify-between text-[11px] font-mono font-bold">
          <span className="text-arcade-orange">● {redName}: {state.redCount}</span>
          <span className="text-arcade-text-muted">R{state.round}</span>
          <span className="text-arcade-purple">● {blackName}: {state.blackCount}</span>
        </div>
        <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold ${state.phase === 'round-over' ? 'bg-arcade-lime text-[#101014]' : isMyTurn ? 'bg-arcade-orange text-[#101014]' : 'bg-white/10 text-arcade-text-secondary'}`}>
          {state.phase === 'round-over' && <Trophy className="w-3.5 h-3.5" />}
          {isMyTurn ? 'Your Turn!' : state.lastActionText}
        </span>
      </div>

      <div className="arcade-card p-2 sm:p-3 bg-[#0F0F14]">
        <div className="grid grid-cols-8 aspect-square w-full rounded-xl overflow-hidden border border-white/15 touch-manipulation">
          {indices.map((sq) => {
            const r = Math.floor(sq / 8);
            const c = sq % 8;
            const dark = (r + c) % 2 === 1;
            const p = state.board[sq];
            const isTarget = targets.has(sq);
            const isSel = selected === sq;
            const isRed = p === 'r' || p === 'R';
            const isKing = p === 'R' || p === 'B';

            return (
              <button
                key={sq}
                type="button"
                onClick={() => onSq(sq)}
                className={`relative aspect-square flex items-center justify-center ${
                  isSel
                    ? 'bg-arcade-orange/45'
                    : dark
                      ? 'bg-[#1D1B28]'
                      : 'bg-[#312E42]'
                }`}
              >
                {isTarget && (
                  <span className="w-4 h-4 rounded-full bg-arcade-lime/80 shadow-[0_0_8px_rgba(197,243,106,0.7)]" />
                )}
                {p && (
                  <span
                    className={`w-[74%] h-[74%] rounded-full border-2 flex items-center justify-center text-xs font-black ${
                      isRed
                        ? 'bg-[#FF6548] border-[#FFD3CA] text-white'
                        : 'bg-[#8354F5] border-[#DFD2FF] text-white'
                    }`}
                  >
                    {isKing ? '👑' : ''}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {state.phase === 'round-over' && (isHost || myColor !== null) && (
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => socket.emit('game:action', { action: 'next-round' })}
            className="arcade-btn-primary flex-1 py-3 inline-flex items-center justify-center gap-2"
          >
            <RotateCcw className="w-4 h-4" />
            <span>Next Round →</span>
          </button>
          {isHost && (
            <button
              type="button"
              onClick={() => socket.emit('game:action', { action: 'finish' })}
              className="arcade-btn-secondary px-4 py-3 text-xs"
            >
              Finish
            </button>
          )}
        </div>
      )}
    </div>
  );
}
