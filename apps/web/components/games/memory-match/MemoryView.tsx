'use client';

import { useState } from 'react';
import { motion } from 'framer-motion';
import { Trophy } from 'lucide-react';
import type { MemoryMatchState, RoomState } from '@chaos/shared';
import { getChaosSocket } from '@/lib/socket';
import { chaosSound } from '@/lib/sound';
import { AvatarBadge } from '@/components/shared/AvatarBadge';

interface Props {
  room: RoomState;
  state: MemoryMatchState;
  playerId: string | null;
}

export function MemoryView({ room, state, playerId }: Props) {
  const socket = getChaosSocket();
  const [error, setError] = useState<string | null>(null);

  const isMyTurn = state.phase === 'playing' && state.activePlayerId === playerId;
  const matchedPairs = state.cards.filter((c) => c.matchedBy !== null).length / 2;

  const handleFlip = (index: number) => {
    if (!isMyTurn) return;
    const card = state.cards[index];
    if (!card || card.isFlipped || card.matchedBy !== null) return;
    setError(null);
    chaosSound.cardFlip();
    socket.emit('game:action', { action: 'flip', data: { index } }, (res) => {
      if (res && !res.ok && res.error) {
        chaosSound.error();
        setError(res.error);
      }
    });
  };

  return (
    <div className="max-w-lg mx-auto space-y-4">
      {/* Player Scoreboard */}
      <div className="arcade-card p-4 space-y-3">
        <div className="flex items-center justify-between text-[11px] font-mono font-bold uppercase tracking-wider text-arcade-text-muted">
          <span>Pairs Found</span>
          <span className="text-arcade-lime">{matchedPairs} / 8</span>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          {state.turnOrder.map((pid) => {
            const p = room.players.find((x) => x.id === pid);
            const active = state.activePlayerId === pid && state.phase !== 'finished';
            const color = state.playerColors[pid] ?? '#FF6548';
            const count = state.pairCounts[pid] ?? 0;
            return (
              <div
                key={pid}
                className="rounded-xl p-2.5 border-2 flex items-center gap-2 transition-all"
                style={{
                  borderColor: active ? color : 'rgba(255,255,255,0.1)',
                  backgroundColor: active ? `${color}1F` : '#14141A',
                }}
              >
                <AvatarBadge avatarId={p?.avatarId ?? 'fox'} size="sm" />
                <div className="min-w-0 flex-1">
                  <p className="font-display font-bold text-xs text-arcade-text truncate">
                    {p?.nickname ?? 'Player'}
                  </p>
                  <p className="font-mono text-[11px] font-black" style={{ color }}>
                    {count} {count === 1 ? 'pair' : 'pairs'}
                  </p>
                </div>
              </div>
            );
          })}
        </div>

        <div className="text-center">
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
            <span>{isMyTurn ? 'Your Turn — Flip 2 Cards!' : state.lastActionText}</span>
          </span>
        </div>
      </div>

      {/* 4x4 Memory Card Grid */}
      <div className="arcade-card p-3.5 sm:p-5 bg-[#0F0F14] border-white/10">
        <div className="grid grid-cols-4 gap-2.5 sm:gap-3 aspect-square max-w-[380px] mx-auto">
          {state.cards.map((card) => {
            const ownerColor = card.matchedBy
              ? state.playerColors[card.matchedBy] ?? '#C5F36A'
              : null;
            const canTap = isMyTurn && !card.isFlipped && !card.matchedBy;

            return (
              <motion.button
                key={card.index}
                type="button"
                disabled={!canTap}
                whileTap={canTap ? { scale: 0.92 } : undefined}
                onClick={() => handleFlip(card.index)}
                className={`rounded-2xl border-2 flex items-center justify-center select-none transition-all ${
                  card.matchedBy
                    ? 'cursor-default'
                    : card.isFlipped
                      ? 'bg-[#252333] border-arcade-purple shadow-[0_0_16px_rgba(131,84,245,0.3)]'
                      : canTap
                        ? 'bg-[#191922] border-white/15 hover:border-arcade-orange/70 hover:bg-[#22212E] cursor-pointer shadow-[0_4px_0_#0A0A0E]'
                        : 'bg-[#14141A] border-white/8 cursor-default'
                }`}
                style={
                  ownerColor
                    ? {
                        borderColor: ownerColor,
                        backgroundColor: `${ownerColor}22`,
                      }
                    : undefined
                }
              >
                {card.isFlipped && card.symbol ? (
                  <motion.span
                    initial={{ scale: 0.4, rotateY: 90, opacity: 0 }}
                    animate={{ scale: 1, rotateY: 0, opacity: 1 }}
                    transition={{ duration: 0.2 }}
                    className="text-3xl sm:text-4xl leading-none"
                  >
                    {card.symbol}
                  </motion.span>
                ) : (
                  <span className="font-display font-black text-xl text-white/18">?</span>
                )}
              </motion.button>
            );
          })}
        </div>
      </div>

      {error && (
        <p className="text-center text-xs font-bold text-arcade-error">{error}</p>
      )}
    </div>
  );
}
