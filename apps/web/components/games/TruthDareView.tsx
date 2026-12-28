'use client';

import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { CheckCircle2, Flame, MessageSquarePlus, SkipForward, Sparkles } from 'lucide-react';
import type { RoomState, TruthDareState } from '@chaos/shared';
import { getChaosSocket } from '@/lib/socket';
import { chaosSound } from '@/lib/sound';
import { CountdownTimer } from '@/components/shared/CountdownTimer';

export function TruthDareView({
  room,
  state,
  playerId,
}: {
  room: RoomState;
  state: TruthDareState;
  playerId: string;
}) {
  const socket = getChaosSocket();
  const isHost = room.hostId === playerId;
  const isActivePlayer = state.activePlayerId === playerId;
  const activePlayer = room.players.find((p) => p.id === state.activePlayerId);

  const [showSubmit, setShowSubmit] = useState(false);
  const [subType, setSubType] = useState<'truth' | 'dare'>('truth');
  const [subText, setSubText] = useState('');
  const [subFeedback, setSubFeedback] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [customDeckItems, setCustomDeckItems] = useState<Array<{ type: 'truth' | 'dare'; text: string }>>([]);

  useEffect(() => {
    try {
      const raw = localStorage.getItem('chaos_custom_deck');
      if (!raw) return;
      const parsed = JSON.parse(raw) as Array<{ type?: string; text?: string }>;
      if (Array.isArray(parsed)) {
        const clean = parsed
          .filter((x) => (x.type === 'truth' || x.type === 'dare') && typeof x.text === 'string' && x.text.trim().length >= 5)
          .map((x) => ({ type: x.type as 'truth' | 'dare', text: x.text!.trim() }));
        setCustomDeckItems(clean);
      }
    } catch {
      // ignore
    }
  }, []);

  const importCustomDeck = () => {
    if (customDeckItems.length === 0) return;
    let added = 0;
    for (const item of customDeckItems.slice(0, 15)) {
      socket.emit(
        'game:submit',
        {
          type: item.type,
          text: item.text,
          category: 'funny',
          intensity: room.settings.intensity,
          anonymous: true,
        },
        (res) => {
          if (res?.ok) {
            added += 1;
            setSubFeedback(`Imported ${added} custom deck prompt${added === 1 ? '' : 's'}!`);
          }
        }
      );
    }
  };

  const emitAction = (action: string, data?: unknown) => {
    setActionError(null);
    socket.emit('game:action', { action, data }, (res) => {
      if (!res?.ok && res?.error) {
        setActionError(res.error);
      }
    });
  };

  const submitCustomPrompt = (e: React.FormEvent) => {
    e.preventDefault();
    setSubFeedback(null);
    socket.emit(
      'game:submit',
      {
        type: subType,
        text: subText,
        category: 'funny',
        intensity: room.settings.intensity,
        anonymous: true,
      },
      (res) => {
        if (res?.ok) {
          setSubText('');
          setSubFeedback('Prompt added to the room pool!');
          setTimeout(() => setShowSubmit(false), 1000);
        } else {
          setSubFeedback(res?.error || 'Could not submit.');
        }
      }
    );
  };

  return (
    <div className="space-y-4">
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        className="arcade-card p-6 sm:p-8 space-y-6"
      >
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-bold uppercase tracking-wider px-3 py-1 rounded-full bg-arcade-purple/15  text-arcade-purple ">
            Round {state.round} of {state.totalRounds}
          </span>
          {room.settings.allowPlayerSubmissions && (
            <div className="flex items-center gap-3">
              {customDeckItems.length > 0 && (
                <button
                  type="button"
                  onClick={importCustomDeck}
                  className="text-xs font-semibold text-arcade-purple hover:underline min-h-[36px]"
                >
                  Import Deck ({customDeckItems.length})
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowSubmit(!showSubmit)}
                className="text-xs font-semibold inline-flex items-center gap-1.5 text-arcade-lime  hover:underline min-h-[36px]"
              >
                <MessageSquarePlus className="w-4 h-4" />
                <span>Submit Prompt</span>
              </button>
            </div>
          )}
        </div>

        {/* Choosing Type Phase */}
        {state.phase === 'choosing-type' && (
          <div className="text-center space-y-5 py-4">
            <CountdownTimer endsAt={state.endsAt} totalSeconds={room.settings.timerSeconds} />
            <p className="text-sm text-arcade-text-secondary">It&apos;s turn for:</p>
            <h2 className="text-3xl font-extrabold chaos-gradient-text">
              {activePlayer?.nickname ?? 'Player'}
            </h2>

            {isActivePlayer ? (
              <div className="grid sm:grid-cols-2 gap-4 max-w-md mx-auto pt-2">
                <button
                  type="button"
                  onClick={() => socket.emit('game:action', { action: 'choose-type', data: { choice: 'truth' } })}
                  className="p-6 rounded-card border-2 border-b-[6px] border-arcade-purple bg-arcade-purple/15 hover:bg-arcade-purple/25 hover:-translate-y-0.5 active:translate-y-[3px] active:border-b-2 transition-all text-center space-y-1.5"
                >
                  <Sparkles className="w-7 h-7 text-arcade-purple mx-auto" />
                  <span className="block font-display font-bold text-2xl text-arcade-text">TRUTH</span>
                  <span className="block font-mono text-xs text-arcade-purple">+10 pts</span>
                </button>
                <button
                  type="button"
                  onClick={() => socket.emit('game:action', { action: 'choose-type', data: { choice: 'dare' } })}
                  className="p-6 rounded-card border-2 border-b-[6px] border-arcade-orange bg-arcade-orange/15 hover:bg-arcade-orange/25 hover:-translate-y-0.5 active:translate-y-[3px] active:border-b-2 transition-all text-center space-y-1.5"
                >
                  <Flame className="w-7 h-7 text-arcade-orange mx-auto" />
                  <span className="block font-display font-bold text-2xl text-arcade-text">DARE</span>
                  <span className="block font-mono text-xs text-arcade-orange">+15 pts</span>
                </button>
              </div>
            ) : (
              <p className="text-sm text-arcade-text-secondary">
                Waiting for {activePlayer?.nickname} to pick Truth or Dare...
              </p>
            )}
          </div>
        )}

        {/* Performing Phase */}
        {state.phase === 'performing' && state.currentPrompt && (
          <div className="space-y-6 text-center py-2">
            <CountdownTimer endsAt={state.endsAt} totalSeconds={room.settings.timerSeconds} />
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wider bg-arcade-lime/15  text-arcade-lime ">
              {activePlayer?.nickname} chose {state.choice}
            </div>

            <motion.div
              key={state.currentPrompt.id}
              initial={{ opacity: 0, rotateX: -20, scale: 0.92 }}
              animate={{ opacity: 1, rotateX: 0, scale: 1 }}
              transition={{ type: 'spring', stiffness: 260, damping: 20 }}
              className="p-6 rounded-card bg-arcade-bg-secondary border-2 border-arcade-orange/40 shadow-glow"
            >
              <p className="text-xl sm:text-2xl font-bold leading-snug">
                {state.currentPrompt.text}
              </p>
            </motion.div>

            {(isActivePlayer || isHost) && (
              <div className="flex flex-wrap items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={() => {
                    chaosSound.chime();
                    socket.emit('game:action', { action: 'complete' });
                  }}
                  className="arcade-btn-primary"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Completed!</span>
                </button>
                {room.settings.allowSkip && (
                  <button
                    type="button"
                    onClick={() => emitAction('skip')}
                    className="arcade-btn-secondary"
                  >
                    <SkipForward className="w-4 h-4" />
                    <span>Skip</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => emitAction('pass')}
                  className="arcade-btn-secondary"
                >
                  Pass
                </button>
              </div>
            )}
            {actionError && (
              <p className="text-sm text-arcade-error font-medium" role="alert">
                {actionError}
              </p>
            )}
          </div>
        )}

        {/* Round Summary */}
        {state.phase === 'round-summary' && state.lastOutcome && (
          <div className="text-center space-y-4 py-4">
            <h3 className="text-2xl font-extrabold">
              {state.lastOutcome.playerName}{' '}
              {state.lastOutcome.outcome === 'completed'
                ? 'crushed it!'
                : state.lastOutcome.outcome === 'skipped'
                  ? 'skipped this one.'
                  : 'passed.'}
            </h3>
            {state.lastOutcome.pointsAwarded > 0 && (
              <p className="text-arcade-lime  font-bold">
                +{state.lastOutcome.pointsAwarded} points awarded!
              </p>
            )}
            {(isHost || isActivePlayer) && (
              <button
                type="button"
                onClick={() => socket.emit('game:action', { action: 'next-round' })}
                className="arcade-btn-primary"
              >
                {state.round >= state.totalRounds ? 'View Final Results' : 'Next Player →'}
              </button>
            )}
          </div>
        )}
      </motion.div>

      {/* Player Custom Prompt Submission Drawer */}
      {showSubmit && (
        <form onSubmit={submitCustomPrompt} className="arcade-card p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-bold text-sm">Submit a Private Truth or Dare</h3>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setSubType('truth')}
                className={`px-3 py-1 rounded-full text-xs font-bold ${
                  subType === 'truth'
                    ? 'bg-arcade-purple text-arcade-bg'
                    : 'border border-arcade-border '
                }`}
              >
                Truth
              </button>
              <button
                type="button"
                onClick={() => setSubType('dare')}
                className={`px-3 py-1 rounded-full text-xs font-bold ${
                  subType === 'dare'
                    ? 'bg-arcade-lime text-arcade-bg'
                    : 'border border-arcade-border '
                }`}
              >
                Dare
              </button>
            </div>
          </div>
          <input
            type="text"
            required
            minLength={5}
            maxLength={280}
            aria-label={`Write a custom ${subType} for the room`}
            value={subText}
            onChange={(e) => setSubText(e.target.value)}
            placeholder={`Write a ${subType} for the room...`}
            className="w-full px-3.5 py-2.5 rounded-btn border border-arcade-border bg-transparent text-base sm:text-sm"
          />
          {subFeedback && <p className="text-xs font-semibold text-arcade-lime">{subFeedback}</p>}
          <button type="submit" className="arcade-btn-primary text-sm">
            Add to Pool
          </button>
        </form>
      )}
    </div>
  );
}
