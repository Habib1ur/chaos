'use client';

import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { CheckCircle2, MicOff, Pencil, Send, SkipForward, Sparkles } from 'lucide-react';
import type {
  DoodlPoint,
  DoodlPrivateState,
  DoodlState,
  DoodlStroke,
  RoomState,
} from '@chaos/shared';
import { getChaosSocket } from '@/lib/socket';
import { chaosSound } from '@/lib/sound';
import { CountdownTimer } from '@/components/shared/CountdownTimer';
import { DoodlCanvas } from './DoodlCanvas';

export function DoodlView({
  room,
  state,
  privateState,
  playerId,
}: {
  room: RoomState;
  state: DoodlState;
  privateState: DoodlPrivateState | null;
  playerId: string;
}) {
  const socket = getChaosSocket();
  const isHost = room.hostId === playerId;
  const isDrawer = state.currentDrawerId === playerId;
  const hasGuessed = state.guessedPlayerIds.includes(playerId);

  const [strokes, setStrokes] = useState<DoodlStroke[]>([]);
  const [activeStrokes, setActiveStrokes] = useState<Record<string, DoodlStroke>>({});
  const [guessText, setGuessText] = useState('');
  const [ownWord, setOwnWord] = useState('');
  const [feedback, setFeedback] = useState<{
    status: 'correct' | 'close' | 'blocked';
    message: string;
  } | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);

  // Clear canvas on new WORD_SELECTION & play reveal on ROUND_END
  useEffect(() => {
    if (state.phase === 'WORD_SELECTION') {
      setStrokes([]);
      setActiveStrokes({});
      setFeedback(null);
      setGuessText('');
    } else if (state.phase === 'ROUND_END') {
      chaosSound.reveal();
    }
  }, [state.phase, state.round, state.currentDrawerId]);

  // 5-second countdown tick during DRAWING
  useEffect(() => {
    if (state.phase !== 'DRAWING' || !state.endsAt) return;
    const interval = setInterval(() => {
      const secs = Math.ceil((state.endsAt! - Date.now()) / 1000);
      if (secs > 0 && secs <= 5) {
        chaosSound.click();
      }
    }, 1000);
    return () => clearInterval(interval);
  }, [state.phase, state.endsAt]);

  // Listen for live drawing & guess feedback events
  useEffect(() => {
    const onStart = (stroke: DoodlStroke) => {
      if (!stroke || !stroke.id || !Array.isArray(stroke.points)) return;
      setActiveStrokes((prev) => ({ ...prev, [stroke.id]: stroke }));
    };
    const onMove = ({ strokeId, point }: { strokeId: string; point: DoodlPoint }) => {
      if (!strokeId || !point) return;
      setActiveStrokes((prev) => {
        const cur = prev[strokeId];
        if (!cur || !Array.isArray(cur.points)) return prev;
        return {
          ...prev,
          [strokeId]: { ...cur, points: [...cur.points, point] },
        };
      });
    };
    const onEnd = ({ strokeId }: { strokeId: string }) => {
      setActiveStrokes((prev) => {
        const cur = prev[strokeId];
        if (!cur) return prev;
        setStrokes((s) => [...s, cur]);
        const next = { ...prev };
        delete next[strokeId];
        return next;
      });
    };
    const onSync = ({ strokes: synced }: { strokes: DoodlStroke[] }) => {
      setStrokes(synced);
      setActiveStrokes({});
    };
    const onClear = () => {
      setStrokes([]);
      setActiveStrokes({});
    };
    const onFeedback = (fb: {
      status: 'correct' | 'close' | 'blocked';
      message: string;
    }) => {
      setFeedback(fb);
      if (fb.status === 'correct') {
        chaosSound.chime();
      } else if (fb.status === 'close') {
        chaosSound.click();
      }
      setTimeout(() => {
        setFeedback((cur) => (cur?.message === fb.message ? null : cur));
      }, 3000);
    };

    socket.on('doodl:drawing:start', onStart);
    socket.on('doodl:drawing:move', onMove);
    socket.on('doodl:drawing:end', onEnd);
    socket.on('doodl:drawing:sync', onSync);
    socket.on('doodl:drawing:clear', onClear);
    socket.on('doodl:guess:feedback', onFeedback);

    return () => {
      socket.off('doodl:drawing:start', onStart);
      socket.off('doodl:drawing:move', onMove);
      socket.off('doodl:drawing:end', onEnd);
      socket.off('doodl:drawing:sync', onSync);
      socket.off('doodl:drawing:clear', onClear);
      socket.off('doodl:guess:feedback', onFeedback);
    };
  }, [socket]);

  const handleSelectWord = (word: string) => {
    chaosSound.click();
    socket.emit('game:action', { action: 'select-word', data: { word } });
  };

  const handleSubmitGuess = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = guessText.trim();
    if (!trimmed) return;
    socket.emit('game:submit', { guess: trimmed }, (res) => {
      if (res?.ok) {
        setGuessText('');
      }
    });
  };

  const drawTime = room.settings.doodlSettings?.drawTime ?? 80;
  const allowCustomWord = room.settings.doodlSettings?.allowCustomPlayerWord ?? true;

  return (
    <div
      className={
        isFullscreen
          ? 'fixed inset-3 sm:inset-6 z-50 bg-arcade-bg/95 backdrop-blur-md rounded-2xl border border-arcade-border p-4 sm:p-6 overflow-y-auto shadow-2xl space-y-3'
          : 'space-y-3'
      }
    >
      {/* Top Status Bar: Round, Word/Hint, Timer */}
      <div className="arcade-card p-3 sm:p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span className="px-2.5 py-1 rounded-full bg-arcade-purple/15 text-arcade-purple font-mono text-xs font-bold">
            Round {state.round}/{state.totalRounds}
          </span>
          <span className="text-xs sm:text-sm text-arcade-text-secondary inline-flex items-center gap-1.5">
            <Pencil className="w-3.5 h-3.5 text-arcade-orange" />
            <span>
              {isDrawer ? 'You are drawing' : `${state.currentDrawerName ?? 'Player'} is drawing`}
            </span>
          </span>
        </div>

        {/* Word or Hint Display */}
        {state.phase === 'DRAWING' && (
          <div className="px-4 py-1.5 rounded-btn bg-arcade-bg-secondary border border-arcade-border font-mono text-sm sm:text-base font-extrabold tracking-[0.22em] text-arcade-text">
            {isDrawer && privateState?.secretWord
              ? privateState.secretWord.toUpperCase()
              : state.wordHint.split('').join(' ')}
            {!isDrawer && (
              <span className="ml-2 text-[11px] tracking-normal text-arcade-text-muted">
                ({state.wordLength})
              </span>
            )}
          </div>
        )}

        <div className="flex items-center gap-2">
          <CountdownTimer endsAt={state.endsAt} totalSeconds={drawTime || 30} />
          {((isDrawer && state.phase === 'DRAWING') ||
            (isHost && (state.phase === 'DRAWING' || state.phase === 'WORD_SELECTION'))) && (
            <button
              type="button"
              onClick={() => socket.emit('game:action', { action: 'skip-drawer' })}
              className="arcade-btn-secondary text-xs px-2.5 py-1.5 inline-flex items-center gap-1"
              title="Skip / End current turn"
            >
              <SkipForward className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">
                {state.phase === 'WORD_SELECTION' ? 'Skip Drawer' : 'End Turn'}
              </span>
            </button>
          )}
        </div>
      </div>

      {/* Word Selection Phase */}
      {state.phase === 'WORD_SELECTION' && (
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          className="arcade-card p-6 sm:p-8 text-center space-y-5"
        >
          {isDrawer ? (
            <>
              <div className="space-y-1">
                <span className="font-mono text-xs font-bold uppercase tracking-wider text-arcade-orange">
                  Your Turn to Draw
                </span>
                <h2 className="text-xl sm:text-2xl font-display font-bold text-arcade-text">
                  Pick a word to sketch!
                </h2>
              </div>

              <div className="flex flex-wrap items-center justify-center gap-3">
                {(privateState?.wordOptions ?? []).map((w) => (
                  <button
                    key={w}
                    type="button"
                    onClick={() => handleSelectWord(w)}
                    className="px-5 py-3 rounded-card bg-arcade-bg-secondary border-2 border-arcade-border hover:border-arcade-orange hover:bg-arcade-orange/10 font-display font-bold text-base text-arcade-text transition-all"
                  >
                    {w}
                  </button>
                ))}
              </div>

              {allowCustomWord && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (ownWord.trim().length >= 2) {
                      handleSelectWord(ownWord.trim());
                      setOwnWord('');
                    }
                  }}
                  className="flex gap-2 max-w-sm mx-auto pt-2"
                >
                  <input
                    type="text"
                    value={ownWord}
                    onChange={(e) => setOwnWord(e.target.value)}
                    placeholder="Or type your own word (2–32 chars)..."
                    maxLength={32}
                    className="flex-1 px-3 py-2 rounded-btn bg-arcade-bg-secondary border border-arcade-border text-sm text-arcade-text"
                  />
                  <button
                    type="submit"
                    disabled={ownWord.trim().length < 2}
                    className="arcade-btn-primary px-4 py-2 text-xs disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    Draw
                  </button>
                </form>
              )}
            </>
          ) : (
            <div className="py-6 space-y-2">
              <Sparkles className="w-8 h-8 text-arcade-purple mx-auto animate-pulse" />
              <h3 className="text-lg font-display font-bold text-arcade-text">
                {state.currentDrawerName ?? 'Drawer'} is choosing a word...
              </h3>
              <p className="text-xs text-arcade-text-secondary">
                Get ready to guess in the Guess Box or Room Chat!
              </p>
            </div>
          )}
        </motion.div>
      )}

      {/* Drawing & Round End Canvas */}
      {(state.phase === 'DRAWING' || state.phase === 'ROUND_END') && (
        <div className="arcade-card p-3 sm:p-4 space-y-3">
          <DoodlCanvas
            canDraw={isDrawer && state.phase === 'DRAWING'}
            allowDownload={state.phase === 'ROUND_END'}
            strokes={strokes}
            activeStrokes={activeStrokes}
            playerId={playerId}
            isFullscreen={isFullscreen}
            onToggleFullscreen={() => setIsFullscreen((v) => !v)}
            onLocalStrokeStart={(s) => setActiveStrokes((prev) => ({ ...prev, [s.id]: s }))}
            onLocalStrokeMove={(strokeId, pt) =>
              setActiveStrokes((prev) => {
                const cur = prev[strokeId];
                if (!cur) return prev;
                return { ...prev, [strokeId]: { ...cur, points: [...cur.points, pt] } };
              })
            }
            onLocalStrokeEnd={(strokeId) =>
              setActiveStrokes((prev) => {
                const cur = prev[strokeId];
                if (!cur) return prev;
                setStrokes((s) => [...s, cur]);
                const next = { ...prev };
                delete next[strokeId];
                return next;
              })
            }
            onLocalClear={() => {
              setStrokes([]);
              setActiveStrokes({});
            }}
          />

          {/* Round End Word Reveal */}
          {state.phase === 'ROUND_END' && (
            <div className="p-3.5 rounded-xl bg-arcade-bg-secondary border border-arcade-lime/40 flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-[11px] font-mono uppercase tracking-wider text-arcade-text-muted">
                  The word was
                </p>
                <p className="text-lg font-display font-extrabold text-arcade-lime">
                  {state.revealedWord}
                </p>
              </div>
              <span className="text-xs text-arcade-text-secondary">
                {state.roundEndReason === 'all_guessed'
                  ? 'Everyone guessed it!'
                  : 'Time is up! Next turn starting...'}
              </span>
            </div>
          )}

          {/* Voice Chat No-Spoil Banner when player already guessed */}
          {state.phase === 'DRAWING' && !isDrawer && hasGuessed && (
            <div className="p-3 rounded-xl bg-emerald-500/15 border border-emerald-400/40 flex items-center justify-center gap-2 text-xs sm:text-sm font-bold text-emerald-300">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>You guessed it! Keep quiet on voice chat</span>
              <MicOff className="w-4 h-4 shrink-0 opacity-75" />
            </div>
          )}

          {/* Dedicated Guess Box (also works alongside Room Chat) */}
          {state.phase === 'DRAWING' && !isDrawer && !hasGuessed && (
            <form onSubmit={handleSubmitGuess} className="flex gap-2">
              <input
                type="text"
                value={guessText}
                onChange={(e) => setGuessText(e.target.value)}
                placeholder="Type your guess here (or in Room Chat)..."
                maxLength={64}
                className="flex-1 px-3.5 py-2.5 rounded-btn bg-arcade-bg-secondary border border-arcade-border focus:border-arcade-orange outline-none text-sm text-arcade-text"
              />
              <button
                type="submit"
                className="arcade-btn-primary px-4 py-2.5 text-xs sm:text-sm inline-flex items-center gap-1.5"
              >
                <Send className="w-4 h-4" />
                <span>Guess</span>
              </button>
            </form>
          )}

          {/* Feedback Toast */}
          {feedback && (
            <div
              className={`px-3 py-2 rounded-lg text-xs font-bold text-center ${
                feedback.status === 'correct'
                  ? 'bg-emerald-500/20 text-emerald-300'
                  : feedback.status === 'close'
                  ? 'bg-amber-500/20 text-amber-300'
                  : 'bg-red-500/20 text-red-300'
              }`}
            >
              {feedback.message}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
