'use client';

import { useCallback, useEffect } from 'react';
import { RotateCcw, Trophy } from 'lucide-react';
import type { HangmanState, RoomState } from '@chaos/shared';
import { getChaosSocket } from '@/lib/socket';
import { chaosSound } from '@/lib/sound';

const ALPHA = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');

export function HangmanView({
  room,
  state,
  playerId,
  isHost,
}: {
  room: RoomState;
  state: HangmanState;
  playerId: string | null;
  isHost: boolean;
}) {
  const socket = getChaosSocket();
  const isMyTurn =
    state.phase === 'playing' &&
    (state.turnOrder.length <= 1 || state.activePlayerId === playerId);
  const activeName =
    room.players.find((p) => p.id === state.activePlayerId)?.nickname ?? 'Player';

  const guess = useCallback(
    (letter: string) => {
      if (!isMyTurn || state.guessedLetters.includes(letter)) return;
      chaosSound.click();
      socket.emit('game:action', { action: 'guess', data: { letter } });
    },
    [isMyTurn, socket, state.guessedLetters]
  );

  useEffect(() => {
    if (!isMyTurn) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target;
      if (
        target instanceof HTMLElement &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      const key = e.key.toUpperCase();
      if (/^[A-Z]$/.test(key)) {
        guess(key);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isMyTurn, guess]);

  return (
    <div className="max-w-lg mx-auto space-y-4">
      <div className="arcade-card p-5 space-y-4 text-center">
        <div className="flex justify-between gap-2 text-xs tabular-nums font-mono font-bold text-arcade-text-muted">
          <span>ROUND {state.round}</span>
          <span className="text-arcade-purple">{state.category.toUpperCase()}</span>
          <span className={state.wrongCount >= 4 ? 'text-arcade-error' : 'text-arcade-lime'}>
            {state.maxWrong - state.wrongCount} TRIES LEFT
          </span>
        </div>

        {/* Visual lives bar */}
        <div className="flex justify-center gap-1.5">
          {Array.from({ length: state.maxWrong }, (_, i) => (
            <span
              key={i}
              className={`h-2.5 w-8 rounded-full transition-colors ${
                i < state.wrongCount ? 'bg-arcade-error' : 'bg-arcade-lime/70'
              }`}
            />
          ))}
        </div>

        {/* Word Slots */}
        <div className="flex flex-wrap justify-center gap-2 py-3">
          {(state.revealedWord ? state.revealedWord.split('') : state.maskedWord).map((ch, i) => (
            <span
              key={i}
              className={`w-9 h-11 sm:w-10 sm:h-12 rounded-xl border-2 flex items-center justify-center font-display font-black text-xl sm:text-2xl ${
                ch === '_'
                  ? 'border-white/15 bg-[#121218] text-white/20'
                  : state.isLoss
                    ? 'border-arcade-error/70 bg-arcade-error/15 text-arcade-error'
                    : 'border-arcade-lime/70 bg-arcade-lime/15 text-arcade-lime'
              }`}
            >
              {ch === '_' ? '' : ch}
            </span>
          ))}
        </div>

        <span
          className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold ${
            state.phase === 'round-over'
              ? state.isLoss
                ? 'bg-arcade-error text-white'
                : 'bg-arcade-lime text-[#101014]'
              : isMyTurn
                ? 'bg-arcade-orange text-[#101014]'
                : 'bg-white/10 text-arcade-text-secondary'
          }`}
        >
          {state.phase === 'round-over' && !state.isLoss && <Trophy className="w-3.5 h-3.5" />}
          {isMyTurn ? 'Your Turn — Pick a Letter!' : state.phase === 'playing' ? `${activeName}'s Turn` : state.lastActionText}
        </span>
      </div>

      {/* Keyboard */}
      {state.phase === 'playing' && (
        <div className="arcade-card p-3 sm:p-4 bg-[#0F0F14]">
          <div className="grid grid-cols-6 sm:grid-cols-7 gap-1.5">
            {ALPHA.map((ch) => {
              const used = state.guessedLetters.includes(ch);
              const wrong = state.wrongLetters.includes(ch);
              return (
                <button
                  key={ch}
                  type="button"
                  disabled={!isMyTurn || used}
                  onClick={() => guess(ch)}
                  className={`aspect-square rounded-xl font-display font-black text-sm border transition-all touch-manipulation ${
                    wrong
                      ? 'bg-arcade-error/20 border-arcade-error/40 text-arcade-error/60'
                      : used
                        ? 'bg-arcade-lime/20 border-arcade-lime/40 text-arcade-lime'
                        : isMyTurn
                          ? 'bg-[#191923] border-white/15 hover:border-arcade-orange hover:bg-[#232230] text-white cursor-pointer'
                          : 'bg-[#14141A] border-white/5 text-white/40'
                  }`}
                >
                  {ch}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {state.phase === 'round-over' && (isHost || state.turnOrder.includes(playerId ?? '')) && (
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => socket.emit('game:action', { action: 'next-round' })}
            className="arcade-btn-primary flex-1 py-3 inline-flex items-center justify-center gap-2"
          >
            <RotateCcw className="w-4 h-4" />
            <span>Next Word →</span>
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
