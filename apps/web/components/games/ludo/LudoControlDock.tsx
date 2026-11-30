'use client';

import { motion, AnimatePresence } from 'framer-motion';
import { Crown, Dices, SkipForward, Trophy } from 'lucide-react';
import type { LudoPlayerState, LudoState } from '@chaos/shared';

const DICE_PIPS: Record<number, number[]> = {
  1: [4],
  2: [0, 8],
  3: [0, 4, 8],
  4: [0, 2, 6, 8],
  5: [0, 2, 4, 6, 8],
  6: [0, 2, 3, 5, 6, 8],
};

function AnimatedDice({
  value,
  tumbling,
  canRoll,
  onRoll,
}: {
  value: number | null;
  tumbling: boolean;
  canRoll: boolean;
  onRoll: () => void;
}) {
  const pips = value ? (DICE_PIPS[value] ?? []) : [];

  return (
    <motion.button
      type="button"
      disabled={!canRoll}
      onClick={onRoll}
      animate={
        tumbling
          ? { rotate: [0, 120, 240, 360], scale: [1, 1.15, 0.94, 1.1, 1] }
          : canRoll
          ? { scale: [1, 1.05, 1] }
          : { rotate: 0, scale: 1 }
      }
      transition={
        tumbling
          ? { duration: 0.72, ease: 'easeInOut' }
          : canRoll
          ? { repeat: Infinity, duration: 1.2, ease: 'easeInOut' }
          : { duration: 0.15 }
      }
      className={`w-11 h-11 rounded-xl bg-white border border-slate-200 shadow-md p-1.5 grid grid-cols-3 grid-rows-3 place-items-center shrink-0 ${
        canRoll
          ? 'cursor-pointer ring-2 ring-[#FF6248]'
          : 'cursor-default opacity-95'
      }`}
      aria-label="Ludo Dice"
    >
      {value ? (
        Array.from({ length: 9 }).map((_, idx) => (
          <span
            key={idx}
            className={`w-1.5 h-1.5 rounded-full transition-opacity ${
              pips.includes(idx) ? 'bg-slate-900 opacity-100' : 'opacity-0'
            }`}
          />
        ))
      ) : (
        <Dices className="col-span-3 row-span-3 w-5 h-5 text-slate-700" />
      )}
    </motion.button>
  );
}

export function LudoControlDock({
  state,
  activePlayer,
  winner,
  displayDice,
  tumbling,
  isMyTurn,
  canIRoll,
  isAnimatingSequence,
  isHost,
  isSpectator,
  onRoll,
  onSkipTurn,
  onFinish,
}: {
  state: LudoState;
  activePlayer: LudoPlayerState | undefined;
  winner: LudoPlayerState | undefined;
  displayDice: number | null;
  tumbling: boolean;
  isMyTurn: boolean;
  canIRoll: boolean;
  isAnimatingSequence: boolean;
  isHost: boolean;
  isSpectator: boolean;
  onRoll: () => void;
  onSkipTurn: () => void;
  onFinish: () => void;
}) {
  if (state.phase === 'finished') {
    return (
      <div className="rounded-xl border border-amber-400/35 bg-[#141824] px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-3">
          <Trophy className="w-6 h-6 text-amber-400 shrink-0" />
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-amber-300">
              Match Winner
            </p>
            <p className="text-sm font-bold text-white">
              {winner?.nickname ?? 'Champion'} brought all 4 tokens home!
            </p>
          </div>
        </div>
        {isHost && (
          <button
            type="button"
            onClick={onFinish}
            className="px-4 py-2 rounded-lg bg-[#FF6248] hover:bg-[#ff745d] text-white font-bold text-xs inline-flex items-center gap-1.5 transition-colors"
          >
            <Crown className="w-4 h-4" />
            <span>View Final Results</span>
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-white/10 bg-[#141824] px-3 py-2 flex flex-wrap items-center justify-between gap-3 shrink-0">
      {/* Left: Notification + Turn Status */}
      <div className="flex items-center gap-2.5 min-w-0 flex-1">
        {isMyTurn ? (
          <span className="px-2 py-0.5 rounded-md bg-[#FF6248] text-white text-[10px] font-extrabold uppercase tracking-wider shrink-0">
            Your Turn
          </span>
        ) : (
          <span className="px-2 py-0.5 rounded-md bg-white/10 text-slate-300 text-[10px] font-bold uppercase tracking-wider shrink-0">
            {activePlayer?.nickname ?? 'Player'}
          </span>
        )}

        <AnimatePresence mode="wait">
          <motion.p
            key={tumbling ? 'rolling' : state.lastEvent ?? 'ready'}
            initial={{ opacity: 0, y: 3 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -3 }}
            transition={{ duration: 0.16 }}
            className="text-xs sm:text-sm font-medium text-slate-200 truncate"
          >
            {tumbling
              ? `${activePlayer?.nickname ?? 'Player'} is rolling...`
              : !isAnimatingSequence && isMyTurn && state.phase === 'moving'
              ? `Rolled ${state.diceValue}! Click a highlighted token to move.`
              : state.lastEvent ?? 'Roll the dice to begin.'}
          </motion.p>
        </AnimatePresence>

        {isSpectator && (
          <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-white/10 text-slate-400 shrink-0">
            Spectating
          </span>
        )}
      </div>

      {/* Right: Animated White Dice + Roll Button + Host Skip */}
      <div className="flex items-center gap-2.5 shrink-0">
        <AnimatedDice
          value={displayDice}
          tumbling={tumbling}
          canRoll={canIRoll}
          onRoll={onRoll}
        />

        {canIRoll ? (
          <button
            type="button"
            onClick={onRoll}
            className="px-4 py-2.5 rounded-xl bg-[#FF6248] hover:bg-[#ff745d] active:scale-[0.98] text-white font-display font-bold text-xs sm:text-sm inline-flex items-center gap-2 shadow-sm transition-all"
          >
            <Dices className="w-4 h-4" />
            <span>Roll Dice</span>
          </button>
        ) : !isAnimatingSequence && isMyTurn && state.phase === 'moving' ? (
          <div className="px-3 py-2 rounded-xl bg-[#FF6248]/15 border border-[#FF6248]/40 text-[#FF6248] font-bold text-xs">
            Pick a token ({state.diceValue})
          </div>
        ) : null}

        {isHost && !isMyTurn && (
          <button
            type="button"
            onClick={onSkipTurn}
            className="px-2.5 py-2 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-slate-300 hover:text-white text-xs font-semibold inline-flex items-center gap-1 transition-colors"
            title="Skip current player's turn"
          >
            <SkipForward className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Skip</span>
          </button>
        )}
      </div>
    </div>
  );
}
