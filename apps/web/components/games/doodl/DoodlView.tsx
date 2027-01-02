'use client';

import { useEffect, useReducer, useRef, useState } from 'react';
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

interface CanvasState {
  strokes: DoodlStroke[];
  activeStrokes: Record<string, DoodlStroke>;
}

type CanvasAction =
  | { type: 'START'; stroke: DoodlStroke }
  | { type: 'MOVE'; strokeId: string; point: DoodlPoint }
  | { type: 'END'; strokeId: string }
  | { type: 'SYNC'; strokes: DoodlStroke[] }
  | { type: 'CLEAR' };

const SHAPE_TOOLS = new Set(['line', 'arrow', 'rect', 'circle', 'triangle', 'star']);

function canvasReducer(prev: CanvasState, action: CanvasAction): CanvasState {
  switch (action.type) {
    case 'START':
      if (!action.stroke?.id || !Array.isArray(action.stroke.points)) return prev;
      return {
        ...prev,
        activeStrokes: {
          ...prev.activeStrokes,
          [action.stroke.id]: action.stroke,
        },
      };
    case 'MOVE': {
      const cur = prev.activeStrokes[action.strokeId];
      if (!cur || !Array.isArray(cur.points) || !action.point) return prev;
      const nextPoints = SHAPE_TOOLS.has(cur.tool)
        ? [cur.points[0]!, action.point]
        : [...cur.points, action.point];
      return {
        ...prev,
        activeStrokes: {
          ...prev.activeStrokes,
          [action.strokeId]: { ...cur, points: nextPoints },
        },
      };
    }
    case 'END': {
      const cur = prev.activeStrokes[action.strokeId];
      if (!cur) return prev;
      const nextActive = { ...prev.activeStrokes };
      delete nextActive[action.strokeId];
      const exists = prev.strokes.some((s) => s.id === cur.id);
      return {
        strokes: exists
          ? prev.strokes.map((s) => (s.id === cur.id ? cur : s))
          : [...prev.strokes, cur],
        activeStrokes: nextActive,
      };
    }
    case 'SYNC':
      return {
        strokes: Array.isArray(action.strokes) ? action.strokes : [],
        activeStrokes: {},
      };
    case 'CLEAR':
      return { strokes: [], activeStrokes: {} };
    default:
      return prev;
  }
}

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

  const [canvasState, dispatchCanvas] = useReducer(canvasReducer, {
    strokes: [],
    activeStrokes: {},
  });
  const [guessText, setGuessText] = useState('');
  const [ownWord, setOwnWord] = useState('');
  const [feedback, setFeedback] = useState<{
    status: 'correct' | 'close' | 'blocked' | 'miss';
    message: string;
  } | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isGuessFocused, setIsGuessFocused] = useState(false);
  const [kbOffset, setKbOffset] = useState(0);
  const [isMobileViewport, setIsMobileViewport] = useState(false);
  const feedbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const guessInputRef = useRef<HTMLInputElement | null>(null);

  // Track mobile virtual keyboard so the guess box rides directly above the keyboard
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const vv = window.visualViewport;
    const update = () => {
      setIsMobileViewport(window.innerWidth < 1024);
      if (!vv) return;
      const diff = Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop));
      setKbOffset(diff > 10 ? diff : 0);
    };
    update();
    window.addEventListener('resize', update);
    vv?.addEventListener('resize', update);
    vv?.addEventListener('scroll', update);
    return () => {
      window.removeEventListener('resize', update);
      vv?.removeEventListener('resize', update);
      vv?.removeEventListener('scroll', update);
    };
  }, []);

  useEffect(() => {
    if (!isGuessFocused || !isMobileViewport) return;
    const scrollBox = () => {
      guessInputRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    };
    const t1 = setTimeout(scrollBox, 120);
    const t2 = setTimeout(scrollBox, 320);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, [isGuessFocused, isMobileViewport, kbOffset]);

  // Exit fullscreen on Escape and lock body scroll while open
  useEffect(() => {
    if (!isFullscreen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsFullscreen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isFullscreen]);

  // Clear canvas on new WORD_SELECTION & play reveal on ROUND_END
  useEffect(() => {
    if (state.phase === 'WORD_SELECTION') {
      dispatchCanvas({ type: 'CLEAR' });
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
        chaosSound.tick();
      }
    }, 1000);
    return () => clearInterval(interval);
  }, [state.phase, state.endsAt]);

  // Listen for live drawing & guess feedback events
  useEffect(() => {
    const onStart = (stroke: DoodlStroke) => {
      dispatchCanvas({ type: 'START', stroke });
    };
    const onMove = ({ strokeId, point }: { strokeId: string; point: DoodlPoint }) => {
      dispatchCanvas({ type: 'MOVE', strokeId, point });
    };
    const onEnd = ({ strokeId }: { strokeId: string }) => {
      dispatchCanvas({ type: 'END', strokeId });
    };
    const onSync = ({ strokes: synced }: { strokes: DoodlStroke[] }) => {
      dispatchCanvas({ type: 'SYNC', strokes: synced });
    };
    const onClear = () => {
      dispatchCanvas({ type: 'CLEAR' });
    };
    const onFeedback = (fb: {
      status: 'correct' | 'close' | 'blocked' | 'miss';
      message: string;
    }) => {
      setFeedback(fb);
      if (fb.status === 'correct') {
        chaosSound.chime();
      } else if (fb.status === 'close') {
        chaosSound.click();
      }
      if (feedbackTimerRef.current) clearTimeout(feedbackTimerRef.current);
      feedbackTimerRef.current = setTimeout(() => {
        setFeedback((cur) => (cur?.message === fb.message ? null : cur));
      }, 3000);
    };

    socket.on('doodl:drawing:start', onStart);
    socket.on('doodl:drawing:move', onMove);
    socket.on('doodl:drawing:end', onEnd);
    socket.on('doodl:drawing:sync', onSync);
    socket.on('doodl:drawing:clear', onClear);
    socket.on('doodl:guess:feedback', onFeedback);

    // Pull latest strokes and private word state after dynamic mount or reconnect
    socket.emit('game:action', { action: 'sync' });

    return () => {
      socket.off('doodl:drawing:start', onStart);
      socket.off('doodl:drawing:move', onMove);
      socket.off('doodl:drawing:end', onEnd);
      socket.off('doodl:drawing:sync', onSync);
      socket.off('doodl:drawing:clear', onClear);
      socket.off('doodl:guess:feedback', onFeedback);
      if (feedbackTimerRef.current) clearTimeout(feedbackTimerRef.current);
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
    setGuessText('');
    requestAnimationFrame(() => {
      guessInputRef.current?.focus({ preventScroll: true });
    });
    socket.emit('game:submit', { guess: trimmed }, (res) => {
      if (!res?.ok) {
        setGuessText((cur) => (cur ? cur : trimmed));
      }
      requestAnimationFrame(() => {
        guessInputRef.current?.focus({ preventScroll: true });
      });
    });
  };

  const drawTime = room.settings.doodlSettings?.drawTime ?? 80;
  const allowCustomWord = room.settings.doodlSettings?.allowCustomPlayerWord ?? true;
  const phaseTotalSeconds =
    state.phase === 'WORD_SELECTION'
      ? allowCustomWord
        ? 30
        : 15
      : state.phase === 'ROUND_END'
        ? 5
        : drawTime || 30;

  const isMobileKeyboardOpen = isMobileViewport && kbOffset > 0;

  return (
    <div
      className={
        isFullscreen
          ? 'fixed inset-0 sm:inset-5 z-50 bg-arcade-bg/98 backdrop-blur-md sm:rounded-2xl sm:border sm:border-arcade-border overflow-y-auto overscroll-contain scroll-pb-24 shadow-2xl space-y-2 sm:space-y-3'
          : 'space-y-2 sm:space-y-3'
      }
      style={
        isFullscreen
          ? {
              paddingTop: 'max(0.5rem, env(safe-area-inset-top, 0px))',
              paddingLeft: 'max(0.5rem, env(safe-area-inset-left, 0px))',
              paddingRight: 'max(0.5rem, env(safe-area-inset-right, 0px))',
              paddingBottom: isMobileKeyboardOpen
                ? kbOffset + 24
                : 'max(0.75rem, env(safe-area-inset-bottom, 0px))',
            }
          : isMobileKeyboardOpen
            ? { paddingBottom: kbOffset + 24 }
            : undefined
      }
    >
      {/* Top Status Bar: Round, Word/Hint, Timer */}
      <div className="arcade-card p-2 sm:p-4 flex flex-wrap items-center justify-between gap-2 sm:gap-3">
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
          <CountdownTimer endsAt={state.endsAt} totalSeconds={phaseTotalSeconds} />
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
                {(privateState?.wordOptions ?? []).length > 0 ? (
                  (privateState?.wordOptions ?? []).map((w) => (
                    <button
                      key={w}
                      type="button"
                      onClick={() => handleSelectWord(w)}
                      className="px-5 py-3 rounded-card bg-arcade-bg-secondary border-2 border-arcade-border hover:border-arcade-orange hover:bg-arcade-orange/10 font-display font-bold text-base text-arcade-text transition-all"
                    >
                      {w}
                    </button>
                  ))
                ) : (
                  <p className="text-sm text-arcade-text-secondary motion-safe:animate-pulse py-3">
                    Loading word options...
                  </p>
                )}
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
                    aria-label="Custom word to draw"
                    enterKeyHint="done"
                    value={ownWord}
                    onChange={(e) => setOwnWord(e.target.value)}
                    placeholder="Or type your own word (2–32 chars)..."
                    maxLength={32}
                    className="flex-1 px-3 py-2 rounded-btn bg-arcade-bg-secondary border border-arcade-border text-base sm:text-sm text-arcade-text"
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
              <Sparkles className="w-8 h-8 text-arcade-purple mx-auto motion-safe:animate-pulse" />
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
        <div className="arcade-card p-1.5 sm:p-4 space-y-2 sm:space-y-3">
          <DoodlCanvas
            canDraw={isDrawer && state.phase === 'DRAWING'}
            allowDownload={state.phase === 'ROUND_END'}
            strokes={canvasState.strokes}
            activeStrokes={canvasState.activeStrokes}
            playerId={playerId}
            isFullscreen={isFullscreen}
            isKeyboardOpen={isMobileKeyboardOpen}
            onToggleFullscreen={() => setIsFullscreen((v) => !v)}
            onLocalStrokeStart={(s) => dispatchCanvas({ type: 'START', stroke: s })}
            onLocalStrokeMove={(strokeId, pt) =>
              dispatchCanvas({ type: 'MOVE', strokeId, point: pt })
            }
            onLocalStrokeEnd={(strokeId) => dispatchCanvas({ type: 'END', strokeId })}
            onLocalClear={() => dispatchCanvas({ type: 'CLEAR' })}
          />

          {/* Round End Word Reveal */}
          {state.phase === 'ROUND_END' && (
            <div className="p-3.5 rounded-xl bg-arcade-bg-secondary border border-arcade-lime/40 flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-[11px] font-mono uppercase tracking-wider text-arcade-text-muted">
                  The word was
                </p>
                <p className="text-lg font-display font-extrabold text-arcade-lime">
                  {state.revealedWord ?? '—'}
                </p>
              </div>
              <span className="text-xs text-arcade-text-secondary">
                {state.roundEndReason === 'all_guessed'
                  ? 'Everyone guessed it!'
                  : state.roundEndReason === 'drawer_left'
                    ? 'Drawer left or turn skipped! Next turn starting...'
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
            <form onSubmit={handleSubmitGuess} className="flex gap-2 scroll-mb-24">
              <input
                ref={guessInputRef}
                type="text"
                value={guessText}
                onChange={(e) => setGuessText(e.target.value)}
                onFocus={() => setIsGuessFocused(true)}
                onBlur={() => setIsGuessFocused(false)}
                enterKeyHint="send"
                autoComplete="off"
                aria-label="Your guess"
                placeholder="Type your guess here (or in Room Chat)..."
                maxLength={64}
                className="flex-1 px-3.5 py-2.5 rounded-btn bg-arcade-bg-secondary border-2 border-arcade-border focus:border-arcade-orange focus:ring-2 focus:ring-arcade-orange/40 outline-none text-base sm:text-sm text-arcade-text transition-all"
              />
              <button
                type="submit"
                onMouseDown={(e) => e.preventDefault()}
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
                    : feedback.status === 'miss'
                      ? 'bg-arcade-surface-secondary text-arcade-text-secondary border border-arcade-border'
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
