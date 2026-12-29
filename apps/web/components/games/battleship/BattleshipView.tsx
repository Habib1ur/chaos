'use client';

import { Trophy } from 'lucide-react';
import type { BattleshipState, RoomState } from '@chaos/shared';
import { getChaosSocket } from '@/lib/socket';
import { chaosSound } from '@/lib/sound';

export function BattleshipView({
  room,
  state,
  playerId,
}: {
  room: RoomState;
  state: BattleshipState;
  playerId: string | null;
}) {
  const socket = getChaosSocket();
  const isParticipant = playerId === state.player1Id || playerId === state.player2Id;
  const isMyTurn = state.phase === 'playing' && state.activePlayerId === playerId;
  const myShots = playerId ? state.shotsByPlayer[playerId] ?? {} : {};
  const enemyId =
    playerId === state.player1Id ? state.player2Id : state.player1Id;
  const enemyName = room.players.find((p) => p.id === enemyId)?.nickname ?? 'Enemy';

  const fire = (cell: number) => {
    if (!isMyTurn || myShots[cell]) return;
    chaosSound.move();
    socket.emit('game:action', { action: 'fire', data: { cell } });
  };

  return (
    <div className="max-w-lg mx-auto space-y-4">
      <div className="arcade-card p-4 space-y-2 text-center">
        <div className="flex justify-between text-xs font-mono font-bold text-arcade-text-muted tabular-nums">
          <span className="text-sky-400">
            ENEMY FLEET: {state.shipsRemaining[enemyId] ?? 4} LEFT
          </span>
          {isParticipant && playerId ? (
            <span className="text-arcade-lime">
              YOUR FLEET: {state.shipsRemaining[playerId] ?? 4} LEFT
            </span>
          ) : (
            <span>8×8 RADAR</span>
          )}
        </div>
        <span
          className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold ${
            state.phase === 'finished'
              ? 'bg-arcade-lime text-[#101014]'
              : isMyTurn
                ? 'bg-arcade-orange text-[#101014]'
                : 'bg-white/10 text-arcade-text-secondary'
          }`}
        >
          {state.phase === 'finished' && <Trophy className="w-3.5 h-3.5" />}
          {isMyTurn ? `Fire at ${enemyName}'s Fleet!` : state.lastActionText}
        </span>
      </div>

      <div className="arcade-card p-3 sm:p-4 bg-[#0B1520] border-sky-400/20">
        <div className="grid grid-cols-8 gap-1.5 aspect-square max-w-[380px] mx-auto touch-manipulation">
          {Array.from({ length: state.size * state.size }, (_, cell) => {
            const status = myShots[cell];
            const canFire = isParticipant && isMyTurn && !status;
            return (
              <button
                key={cell}
                type="button"
                disabled={!canFire}
                onClick={() => fire(cell)}
                className={`rounded-lg border flex items-center justify-center text-sm font-black transition-all ${
                  status === 'sunk'
                    ? 'bg-red-600/50 border-red-400 text-white'
                    : status === 'hit'
                      ? 'bg-arcade-orange/45 border-arcade-orange text-white'
                      : status === 'miss'
                        ? 'bg-sky-900/40 border-sky-500/25 text-sky-300/60'
                        : canFire
                          ? 'bg-[#112233] border-sky-400/25 hover:bg-sky-500/25 hover:border-sky-300 cursor-crosshair'
                          : 'bg-[#0F1E2C] border-white/10'
                }`}
              >
                {status === 'sunk' ? '💀' : status === 'hit' ? '🔥' : status === 'miss' ? '•' : ''}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
