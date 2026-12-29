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
  const totalPairs = state.cards.length / 2;
  const isSix = state.gridCols === 6;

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
          <span style={{ color: state.themeAccent }}>
            {state.themeBackIcon} {state.themeName} Deck
          </span>
          <span className="text-arcade-lime">{matchedPairs} / {totalPairs} Pairs</span>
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

      {/* Memory Card Grid */}
      <div className="arcade-card p-3.5 sm:p-5 bg-[#0F0F14] border-white/10">
        <div
          className={`grid gap-2 sm:gap-2.5 mx-auto touch-manipulation ${
            isSix ? 'grid-cols-6 max-w-[440px]' : 'grid-cols-4 max-w-[380px]'
          }`}
        >
          {state.cards.map((card) => {
            const ownerColor = card.matchedBy
              ? state.playerColors[card.matchedBy] ?? '#10B981'
              : null;
            const canTap = isMyTurn && !card.isFlipped && !card.matchedBy;

            return (
              <motion.button
                key={card.index}
                type="button"
                disabled={!canTap}
                whileTap={canTap ? { scale: 0.92 } : undefined}
                onClick={() => handleFlip(card.index)}
                className={`relative aspect-square rounded-xl border flex items-center justify-center select-none transition-all overflow-hidden ${
                  card.matchedBy
                    ? 'cursor-default'
                    : card.isFlipped
                      ? 'bg-[#252333] border-arcade-purple shadow-[0_0_16px_rgba(131,84,245,0.3)]'
                      : canTap
                        ? 'bg-[#171722] border-white/15 hover:scale-[1.03] hover:bg-[#201F2E] cursor-pointer shadow-[0_4px_0_#0A0A0E]'
                        : 'bg-[#14141B] border-white/8 cursor-default'
                }`}
                style={
                  ownerColor
                    ? {
                        borderColor: ownerColor,
                        backgroundColor: `${ownerColor}22`,
                      }
                    : !card.isFlipped && canTap
                      ? { borderColor: `${state.themeAccent}44` }
                      : undefined
                }
              >
                {card.isFlipped && card.symbol ? (
                  <motion.span
                    initial={{ scale: 0.4, rotateY: 90, opacity: 0 }}
                    animate={{ scale: 1, rotateY: 0, opacity: 1 }}
                    transition={{ duration: 0.2 }}
                    className={`${isSix ? 'text-xl sm:text-2xl' : 'text-3xl sm:text-4xl'} leading-none drop-shadow-[0_2px_6px_rgba(0,0,0,0.45)]`}
                  >
                    {card.symbol}
                  </motion.span>
                ) : (
                  <div className="flex flex-col items-center justify-center gap-0.5 pointer-events-none">
                    <div
                      className="w-10 h-10 rounded-xl border border-dashed flex items-center justify-center"
                      style={{
                        borderColor: `${state.themeAccent}55`,
                        backgroundColor: `${state.themeAccent}10`,
                      }}
                    >
                      <span
                        className="text-xl font-black leading-none"
                        style={{ color: `${state.themeAccent}AA` }}
                      >
                        {state.themeBackIcon}
                      </span>
                    </div>
                  </div>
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
