'use client';

import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { Check, Lock, RotateCcw, Trophy, Users } from 'lucide-react';
import type { RockPaperScissorsState, RoomState, RpsChoice } from '@chaos/shared';
import { getChaosSocket } from '@/lib/socket';
import { chaosSound } from '@/lib/sound';
import { AvatarBadge } from '@/components/shared/AvatarBadge';

const OPTIONS: Array<{ id: RpsChoice; label: string; emoji: string; accent: string }> = [
  { id: 'rock', label: 'Rock', emoji: '✊', accent: '#FF6548' },
  { id: 'paper', label: 'Paper', emoji: '✋', accent: '#9B72FF' },
  { id: 'scissors', label: 'Scissors', emoji: '✌️', accent: '#C5F36A' },
];

const EMOJI: Record<RpsChoice, string> = {
  rock: '✊',
  paper: '✋',
  scissors: '✌️',
};

interface Props {
  room: RoomState;
  state: RockPaperScissorsState;
  playerId: string | null;
  isHost: boolean;
}

export function RpsView({ room, state, playerId, isHost }: Props) {
  const socket = getChaosSocket();
  const [myPick, setMyPick] = useState<RpsChoice | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (state.phase === 'choosing' && !state.lockedPlayerIds.includes(playerId ?? '')) {
      setMyPick(null);
    }
  }, [state.round, state.phase, state.lockedPlayerIds, playerId]);

  const p1 = room.players.find((p) => p.id === state.player1Id);
  const p2 = room.players.find((p) => p.id === state.player2Id);
  const isParticipant = playerId === state.player1Id || playerId === state.player2Id;
  const p1Locked = state.lockedPlayerIds.includes(state.player1Id);
  const p2Locked = state.lockedPlayerIds.includes(state.player2Id);
  const p1Wins = state.wins[state.player1Id] ?? 0;
  const p2Wins = state.wins[state.player2Id] ?? 0;
  const iAmLocked = Boolean(playerId && state.lockedPlayerIds.includes(playerId));

  const p1Reveal = state.revealedChoices?.[state.player1Id] ?? null;
  const p2Reveal = state.revealedChoices?.[state.player2Id] ?? null;

  const handlePick = (choice: RpsChoice) => {
    if (!isParticipant || state.phase !== 'choosing') return;
    setError(null);
    setMyPick(choice);
    chaosSound.cardFlip();
    socket.emit('game:action', { action: 'pick', data: { choice } }, (res) => {
      if (res && !res.ok && res.error) {
        chaosSound.error();
        setError(res.error);
      }
    });
  };

  const handleNextRound = () => {
    setError(null);
    setMyPick(null);
    chaosSound.click();
    socket.emit('game:action', { action: 'next-round' }, (res) => {
      if (res && !res.ok && res.error) setError(res.error);
    });
  };

  return (
    <div className="max-w-lg mx-auto space-y-5">
      {/* Scoreboard Header */}
      <div className="arcade-card p-4 sm:p-5 space-y-3">
        <div className="flex items-center justify-between text-[11px] font-mono font-bold uppercase tracking-wider text-arcade-text-muted">
          <span>Round {state.round}</span>
          <span className="text-arcade-lime">First to {state.targetWins} Wins</span>
          <span>{state.draws} Ties</span>
        </div>

        <div className="text-center">
          <span
            className={`inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full text-xs font-bold ${
              state.phase === 'reveal' || state.phase === 'finished'
                ? state.isDraw
                  ? 'bg-white/15 text-white'
                  : 'bg-arcade-lime text-[#101014]'
                : iAmLocked
                  ? 'bg-arcade-purple/25 text-arcade-purple border border-arcade-purple/50'
                  : 'bg-arcade-orange text-[#101014]'
            }`}
          >
            {state.phase === 'reveal' && !state.isDraw && <Trophy className="w-3.5 h-3.5" />}
            <span>{state.lastActionText}</span>
          </span>
        </div>
      </div>

      {/* Head-to-Head Arena */}
      <div className="arcade-card p-5 sm:p-7 bg-[#0F0F14] border-white/10">
        <div className="grid grid-cols-3 items-center gap-3 text-center">
          {/* Player 1 */}
          <div className="space-y-3 flex flex-col items-center">
            <AvatarBadge avatarId={p1?.avatarId ?? 'fox'} size="md" />
            <div className="min-w-0 w-full">
              <p className="font-display font-bold text-sm text-arcade-text truncate">
                {p1?.nickname ?? 'P1'}
              </p>
              <p className="font-mono text-xs font-black text-arcade-orange">{p1Wins} Wins</p>
            </div>
            <motion.div
              key={`${state.round}-p1-${p1Reveal ?? p1Locked}`}
              initial={{ scale: 0.7, opacity: 0.5 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={{ type: 'spring', stiffness: 280, damping: 18 }}
              className={`w-20 h-20 sm:w-24 sm:h-24 rounded-2xl border-2 flex items-center justify-center text-4xl sm:text-5xl ${
                state.winnerId === state.player1Id
                  ? 'border-arcade-lime bg-arcade-lime/15 shadow-[0_0_26px_rgba(16,185,129,0.35)]'
                  : p1Reveal
                    ? 'border-white/25 bg-[#1B1A24]'
                    : p1Locked
                      ? 'border-arcade-orange/70 bg-arcade-orange/10'
                      : 'border-white/10 bg-[#15151C]'
              }`}
            >
              {p1Reveal ? (
                EMOJI[p1Reveal]
              ) : playerId === state.player1Id && myPick ? (
                <span className="opacity-90">{EMOJI[myPick]}</span>
              ) : p1Locked ? (
                <Check className="w-8 h-8 text-arcade-orange" />
              ) : (
                <Lock className="w-7 h-7 text-white/20" />
              )}
            </motion.div>
          </div>

          {/* VS */}
          <div className="flex flex-col items-center justify-center gap-1">
            <span className="font-display font-black text-2xl sm:text-3xl text-arcade-text-muted tracking-widest">
              VS
            </span>
          </div>

          {/* Player 2 */}
          <div className="space-y-3 flex flex-col items-center">
            <AvatarBadge avatarId={p2?.avatarId ?? 'tiger'} size="md" />
            <div className="min-w-0 w-full">
              <p className="font-display font-bold text-sm text-arcade-text truncate">
                {p2?.nickname ?? 'P2'}
              </p>
              <p className="font-mono text-xs font-black text-arcade-purple">{p2Wins} Wins</p>
            </div>
            <motion.div
              key={`${state.round}-p2-${p2Reveal ?? p2Locked}`}
              initial={{ scale: 0.7, opacity: 0.5 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={{ type: 'spring', stiffness: 280, damping: 18 }}
              className={`w-20 h-20 sm:w-24 sm:h-24 rounded-2xl border-2 flex items-center justify-center text-4xl sm:text-5xl ${
                state.winnerId === state.player2Id
                  ? 'border-arcade-lime bg-arcade-lime/15 shadow-[0_0_26px_rgba(16,185,129,0.35)]'
                  : p2Reveal
                    ? 'border-white/25 bg-[#1B1A24]'
                    : p2Locked
                      ? 'border-arcade-purple/70 bg-arcade-purple/10'
                      : 'border-white/10 bg-[#15151C]'
              }`}
            >
              {p2Reveal ? (
                EMOJI[p2Reveal]
              ) : playerId === state.player2Id && myPick ? (
                <span className="opacity-90">{EMOJI[myPick]}</span>
              ) : p2Locked ? (
                <Check className="w-8 h-8 text-arcade-purple" />
              ) : (
                <Lock className="w-7 h-7 text-white/20" />
              )}
            </motion.div>
          </div>
        </div>
      </div>

      {/* Choice Picker */}
      {isParticipant && state.phase === 'choosing' && (
        <div className="grid grid-cols-3 gap-3">
          {OPTIONS.map((opt) => {
            const active = myPick === opt.id;
            return (
              <motion.button
                key={opt.id}
                type="button"
                whileTap={{ scale: 0.92 }}
                onClick={() => handlePick(opt.id)}
                className={`p-4 rounded-2xl border-2 flex flex-col items-center gap-2 transition-all cursor-pointer ${
                  active
                    ? 'bg-arcade-surface-hover scale-[1.03] shadow-glow'
                    : 'bg-[#17171F] border-white/12 hover:border-white/30'
                }`}
                style={active ? { borderColor: opt.accent } : undefined}
              >
                <span className="text-4xl sm:text-5xl leading-none">{opt.emoji}</span>
                <span className="font-display font-bold text-xs sm:text-sm text-arcade-text">
                  {opt.label}
                </span>
              </motion.button>
            );
          })}
        </div>
      )}

      {/* Next Round / Challenger */}
      {state.phase === 'reveal' && (isHost || isParticipant) && (
        <button
          type="button"
          onClick={handleNextRound}
          className="arcade-btn-primary w-full py-3.5 inline-flex items-center justify-center gap-2"
        >
          <RotateCcw className="w-4 h-4" />
          <span>
            {state.queuePlayerIds.length > 0 && !state.isDraw
              ? 'Next Challenger →'
              : 'Next Round →'}
          </span>
        </button>
      )}

      {/* Spectator Queue */}
      {state.queuePlayerIds.length > 0 && (
        <div className="arcade-card p-3 flex items-center justify-between gap-2 text-xs">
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
