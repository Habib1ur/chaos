'use client';

import { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import {
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  Lock,
  MessageSquare,
  Mic,
  MicOff,
  Send,
  ShieldAlert,
  Skull,
  Sparkles,
  Trophy,
  Users,
  Vote,
} from 'lucide-react';
import type { ImposterPrivateState, ImposterState, RoomState } from '@chaos/shared';
import { getChaosSocket } from '@/lib/socket';
import { chaosSound } from '@/lib/sound';
import { announceMoment } from '@/lib/announcer';
import { useVoiceStore } from '@/stores/useVoiceStore';
import { useVoice } from '@/components/voice/VoiceProvider';
import { AvatarBadge } from '@/components/shared/AvatarBadge';
import { CountdownTimer } from '@/components/shared/CountdownTimer';
import { ConfettiBurst } from '@/components/shared/ConfettiBurst';

export function ImposterView({
  room,
  state,
  privateState,
  playerId,
}: {
  room: RoomState;
  state: ImposterState;
  privateState: ImposterPrivateState | null;
  playerId: string;
}) {
  const socket = getChaosSocket();
  const isHost = room.hostId === playerId;
  const voiceParticipants = useVoiceStore((s) => s.participants);
  const voiceStatus = useVoiceStore((s) => s.status);
  const isVoiceMuted = useVoiceStore((s) => s.isMuted);
  const { joinVoice, toggleMute } = useVoice();
  const autoMutedOnElimRef = useRef(false);

  const [roleRevealed, setRoleRevealed] = useState(false);
  const [clueText, setClueText] = useState('');
  const [selectedVoteId, setSelectedVoteId] = useState<string | null>(null);
  const [finalGuessText, setFinalGuessText] = useState('');
  const [error, setError] = useState<string | null>(null);

  const isEliminated = state.eliminatedPlayerIds.includes(playerId);
  const isVoiceMode = state.clueMode === 'voice';
  const isMyTurn = state.phase === 'CLUE_PHASE' && state.currentTurnPlayerId === playerId;
  const currentSpeaker = room.players.find((p) => p.id === state.currentTurnPlayerId);

  // Auto-mute eliminated players in Voice Mode so they don't accidentally spoil the word
  useEffect(() => {
    if (
      isVoiceMode &&
      isEliminated &&
      voiceStatus === 'connected' &&
      !isVoiceMuted &&
      !autoMutedOnElimRef.current
    ) {
      autoMutedOnElimRef.current = true;
      toggleMute();
    }
    if (!isEliminated) {
      autoMutedOnElimRef.current = false;
    }
  }, [isVoiceMode, isEliminated, voiceStatus, isVoiceMuted, toggleMute]);

  useEffect(() => {
    if (state.phase === 'ELIMINATION_PHASE') {
      if (state.lastElimination) {
        const rolePart =
          state.lastElimination.wasImposter === true
            ? ' They were an Imposter!'
            : state.lastElimination.wasImposter === false
              ? ' They were Innocent!'
              : '';
        announceMoment(`${state.lastElimination.nickname} has been eliminated!${rolePart}`);
      } else {
        announceMoment('Tie vote! Nobody was eliminated!');
      }
    }
  }, [state.phase, state.lastElimination]);

  const emitAction = (action: string, data?: unknown, onSuccess?: () => void) => {
    setError(null);
    socket.emit('game:action', { action, data }, (res) => {
      if (!res?.ok) {
        setError(res?.error || 'Action failed.');
        return;
      }
      onSuccess?.();
    });
  };

  const submitClue = (e: React.FormEvent) => {
    e.preventDefault();
    if (!clueText.trim()) return;
    setError(null);
    socket.emit('game:submit', { clue: clueText.trim() }, (res) => {
      if (!res?.ok) {
        setError(res?.error || 'Could not submit clue.');
        return;
      }
      chaosSound.click();
      setClueText('');
    });
  };

  const submitVote = () => {
    if (!selectedVoteId) return;
    setError(null);
    socket.emit('game:vote', { targetPlayerId: selectedVoteId }, (res) => {
      if (!res?.ok) {
        setError(res?.error || 'Could not submit vote.');
        return;
      }
      chaosSound.chime();
      setSelectedVoteId(null);
    });
  };

  const submitFinalGuess = (e: React.FormEvent) => {
    e.preventDefault();
    if (!finalGuessText.trim()) return;
    emitAction('final-guess', { guess: finalGuessText.trim() }, () => {
      setFinalGuessText('');
    });
  };

  // Group clues by round for the Clue Board
  const cluesByRound = Array.from({ length: state.round }, (_, idx) => idx + 1).map((r) => ({
    round: r,
    items: state.clues.filter((c) => c.round === r),
  }));

  const voteCandidates = room.players.filter((p) => {
    if (!state.activePlayerIds.includes(p.id)) return false;
    if (p.id === playerId) return false;
    if (state.phase === 'REVOTE_PHASE') {
      return state.tiedPlayerIds.includes(p.id);
    }
    return true;
  });

  return (
    <div className="space-y-5">
      {/* Top Game Status Card */}
      <div className="arcade-card p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-xs font-bold uppercase tracking-wider px-3 py-1 rounded-btn bg-arcade-orange/20 text-arcade-orange">
              🕵️‍♂️ Imposter · {state.categoryLabel}
            </span>
            {isVoiceMode && (
              <span className="font-mono text-xs font-bold uppercase tracking-wider px-2.5 py-1 rounded-btn bg-arcade-lime/20 text-arcade-lime inline-flex items-center gap-1">
                <Mic className="w-3.5 h-3.5" /> Voice Mode
              </span>
            )}
            {isEliminated && (
              <span className="font-mono text-xs font-bold uppercase tracking-wider px-2.5 py-1 rounded-btn bg-arcade-error/20 text-arcade-error inline-flex items-center gap-1">
                <Skull className="w-3.5 h-3.5" /> Spectating
              </span>
            )}
          </div>
          <div className="flex items-center gap-2 font-mono text-xs font-bold">
            <span className="px-2.5 py-1 rounded-btn bg-arcade-bg-secondary border border-arcade-border text-arcade-lime">
              Round {state.round}/{state.totalClueRounds}
            </span>
            <span className="px-2.5 py-1 rounded-btn bg-arcade-bg-secondary border border-arcade-border text-arcade-purple">
              {state.impostersRemaining} Imposter{state.impostersRemaining === 1 ? '' : 's'} Left
            </span>
          </div>
        </div>

        {/* Voice Mode Prompts */}
        {isVoiceMode && voiceStatus === 'disconnected' && state.phase !== 'RESULTS_PHASE' && (
          <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-btn bg-arcade-lime/10 border border-arcade-lime/40">
            <span className="text-xs font-semibold text-arcade-text">
              🎤 Voice Mode is active — hop into room voice to speak your clues!
            </span>
            <button
              type="button"
              onClick={() => void joinVoice()}
              className="arcade-btn-primary text-xs px-3 py-1.5 min-h-[36px] shrink-0"
            >
              <Mic className="w-3.5 h-3.5" />
              <span>Join Voice</span>
            </button>
          </div>
        )}

        {isVoiceMode && isEliminated && state.phase !== 'RESULTS_PHASE' && (
          <div className="p-3 rounded-btn bg-arcade-error/15 border border-arcade-error/40 text-xs font-semibold text-arcade-error flex items-center gap-2">
            <MicOff className="w-4 h-4 shrink-0" />
            <span>You&apos;ve been eliminated — stay quiet so you don&apos;t spoil the secret word!</span>
          </div>
        )}

        {/* Private Role Reminder Pill (after Role Assignment, hidden by default, tap to peek) */}
        {privateState && state.phase !== 'ROLE_ASSIGNMENT' && state.phase !== 'RESULTS_PHASE' && (
          <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-btn bg-arcade-bg-secondary border border-arcade-border">
            <span className="text-xs font-semibold text-arcade-text-secondary">
              Your Secret Role
            </span>
            <button
              type="button"
              onClick={() => setRoleRevealed((v) => !v)}
              className="inline-flex items-center gap-1.5 font-mono text-xs font-bold px-3 py-1.5 rounded-btn bg-arcade-surface border border-arcade-border text-arcade-text hover:border-arcade-orange/60"
            >
              {roleRevealed ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              <span>
                {roleRevealed
                  ? privateState.role === 'imposter'
                    ? 'IMPOSTER (No Word)'
                    : `INNOCENT · "${privateState.secretWord}"`
                  : 'Tap to Peek Role'}
              </span>
            </button>
          </div>
        )}

        {/* PHASE 1: ROLE ASSIGNMENT */}
        {state.phase === 'ROLE_ASSIGNMENT' && (
          <div className="space-y-5 py-2 text-center">
            <div className="space-y-1">
              <h2 className="font-display font-bold text-2xl text-arcade-text">
                Secret Role Assignment
              </h2>
              <p className="text-xs sm:text-sm text-arcade-text-secondary">
                Tap your card to reveal your role, then confirm when you&apos;re ready.
              </p>
            </div>

            {privateState ? (
              <motion.div
                initial={{ opacity: 0, rotateX: -18, scale: 0.94 }}
                animate={{ opacity: 1, rotateX: 0, scale: 1 }}
                transition={{ type: 'spring', stiffness: 250, damping: 20 }}
                onClick={() => setRoleRevealed((v) => !v)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setRoleRevealed((v) => !v);
                  }
                }}
                className={`max-w-md mx-auto p-6 sm:p-8 rounded-card border-2 cursor-pointer select-none transition-all space-y-3 ${
                  !roleRevealed
                    ? 'border-arcade-purple/60 bg-arcade-bg-secondary hover:border-arcade-purple'
                    : privateState.role === 'imposter'
                      ? 'border-arcade-error bg-arcade-error/15 shadow-glow'
                      : 'border-arcade-lime bg-arcade-lime/15'
                }`}
              >
                {!roleRevealed ? (
                  <>
                    <Lock className="w-10 h-10 text-arcade-purple mx-auto" />
                    <p className="font-display font-bold text-xl text-arcade-text">
                      Tap to Reveal Your Role
                    </p>
                    <p className="text-xs text-arcade-text-muted">
                      Make sure nobody is peeking at your screen!
                    </p>
                  </>
                ) : privateState.role === 'imposter' ? (
                  <>
                    <span className="inline-block font-mono text-xs font-extrabold uppercase tracking-widest px-3 py-1 rounded bg-arcade-error text-arcade-bg">
                      YOU ARE THE IMPOSTER
                    </span>
                    <p className="font-display font-bold text-2xl text-arcade-text pt-1">
                      Blend In &amp; Bluff!
                    </p>
                    <p className="text-xs sm:text-sm text-arcade-text-secondary">
                      You do <span className="font-bold text-arcade-error">NOT</span> know the
                      secret word. Listen carefully to everyone&apos;s clues and pretend you know it!
                    </p>
                  </>
                ) : (
                  <>
                    <span className="inline-block font-mono text-xs font-extrabold uppercase tracking-widest px-3 py-1 rounded bg-arcade-lime text-arcade-bg">
                      YOU ARE INNOCENT
                    </span>
                    <p className="text-xs uppercase font-mono text-arcade-text-muted pt-1">
                      Secret Word
                    </p>
                    <p className="font-display font-extrabold text-3xl sm:text-4xl text-arcade-text tracking-tight">
                      {privateState.secretWord}
                    </p>
                    <p className="text-xs text-arcade-text-secondary">
                      Give clever clues without saying the word directly!
                    </p>
                  </>
                )}
              </motion.div>
            ) : (
              <p className="text-sm text-arcade-text-muted">Loading your secret assignment...</p>
            )}

            <div className="space-y-3">
              {privateState && !privateState.confirmed ? (
                <button
                  type="button"
                  onClick={() => {
                    setRoleRevealed(false);
                    emitAction('confirm-role');
                  }}
                  className="arcade-btn-primary"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>I&apos;ve Seen My Role — Ready!</span>
                </button>
              ) : (
                <p className="font-mono text-xs font-bold text-arcade-lime">
                  ✓ Confirmed! Waiting for other players ({state.confirmedPlayerIds.length}/
                  {state.activePlayerIds.length})...
                </p>
              )}
            </div>
          </div>
        )}

        {/* PHASE 2: CLUE PHASE */}
        {state.phase === 'CLUE_PHASE' && (
          <div className="space-y-5">
            <CountdownTimer endsAt={state.endsAt} totalSeconds={30} />

            {/* Turn Order Strip */}
            <div className="flex flex-wrap items-center gap-2">
              {state.turnOrder.map((pid, idx) => {
                const p = room.players.find((pl) => pl.id === pid);
                if (!p) return null;
                const isCurrent = pid === state.currentTurnPlayerId;
                const submitted = state.clues.some(
                  (c) => c.round === state.round && c.playerId === pid
                );
                const vp = voiceParticipants.find((v) => v.playerId === pid);
                return (
                  <div
                    key={pid}
                    className={`px-3 py-2 rounded-btn border flex items-center gap-2 text-xs font-semibold transition-all ${
                      isCurrent
                        ? 'border-arcade-orange bg-arcade-orange/15 text-arcade-text scale-105'
                        : submitted
                          ? 'border-arcade-lime/50 bg-arcade-lime/10 text-arcade-lime'
                          : 'border-arcade-border bg-arcade-bg-secondary text-arcade-text-muted'
                    }`}
                  >
                    <AvatarBadge
                      avatarId={p.avatarId}
                      size="sm"
                      isSpeaking={Boolean(vp?.isSpeaking && !vp?.isMuted)}
                      isVoiceMuted={Boolean(vp && vp.isMuted)}
                    />
                    <span>
                      {idx + 1}. {p.nickname}
                    </span>
                    {submitted && <span>✓</span>}
                  </div>
                );
              })}
            </div>

            {/* Active Clue Input / Voice Turn or Waiting Banner */}
            {isVoiceMode ? (
              isMyTurn ? (
                <div className="p-4 sm:p-5 rounded-card bg-arcade-lime/15 border-2 border-arcade-lime space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-display font-bold text-base sm:text-lg text-arcade-text flex items-center gap-2">
                      <Mic className="w-5 h-5 text-arcade-lime animate-pulse" />
                      <span>Your Turn! Speak Your Clue Out Loud</span>
                    </span>
                    <span className="font-mono text-[11px] font-bold text-arcade-lime uppercase">
                      Voice Mode
                    </span>
                  </div>
                  <p className="text-xs sm:text-sm text-arcade-text-secondary">
                    Say one word or short clue in voice chat, then tap <strong>Done Speaking</strong>.
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    {voiceStatus === 'connected' && isVoiceMuted && (
                      <button
                        type="button"
                        onClick={toggleMute}
                        className="arcade-btn-secondary border-arcade-lime/60 text-arcade-lime"
                      >
                        <Mic className="w-4 h-4" />
                        <span>Unmute Mic</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => emitAction('finish-clue-turn', undefined, () => chaosSound.click())}
                      className="arcade-btn-primary"
                    >
                      <span>Done Speaking</span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ) : (
                <div className="p-4 rounded-card bg-arcade-bg-secondary border border-arcade-border flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    {currentSpeaker && (
                      <AvatarBadge
                        avatarId={currentSpeaker.avatarId}
                        size="md"
                        isSpeaking={Boolean(
                          voiceParticipants.find((v) => v.playerId === currentSpeaker.id)?.isSpeaking &&
                            !voiceParticipants.find((v) => v.playerId === currentSpeaker.id)?.isMuted
                        )}
                      />
                    )}
                    <div>
                      <p className="font-display font-bold text-sm text-arcade-text">
                        Listening to {currentSpeaker?.nickname ?? 'Player'}...
                      </p>
                      <p className="text-xs text-arcade-text-secondary">
                        They are speaking their clue out loud in voice chat.
                      </p>
                    </div>
                  </div>
                  {isHost && (
                    <button
                      type="button"
                      onClick={() => emitAction('finish-clue-turn')}
                      className="arcade-btn-secondary text-xs px-3 py-2 shrink-0"
                    >
                      <span>Next Turn</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              )
            ) : isMyTurn ? (
              <form
                onSubmit={submitClue}
                className="p-4 sm:p-5 rounded-card bg-arcade-orange/10 border-2 border-arcade-orange space-y-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-display font-bold text-base text-arcade-text">
                    Your Turn! Drop a Clue
                  </span>
                  <span className="font-mono text-[11px] text-arcade-orange">1–48 chars</span>
                </div>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    maxLength={48}
                    value={clueText}
                    onChange={(e) => setClueText(e.target.value)}
                    placeholder="One word or short phrase..."
                    className="arcade-input flex-1 min-w-0"
                    autoFocus
                  />
                  <button
                    type="submit"
                    disabled={!clueText.trim()}
                    className="arcade-btn-primary shrink-0"
                  >
                    <Send className="w-4 h-4" />
                    <span>Submit Clue</span>
                  </button>
                </div>
              </form>
            ) : (
              <div className="p-4 rounded-card bg-arcade-bg-secondary border border-arcade-border flex items-center gap-3">
                {currentSpeaker && <AvatarBadge avatarId={currentSpeaker.avatarId} size="md" />}
                <div>
                  <p className="font-display font-bold text-sm text-arcade-text">
                    {currentSpeaker?.nickname ?? 'Player'} is thinking of a clue...
                  </p>
                  <p className="text-xs text-arcade-text-secondary">
                    Watch the clue board below for suspicious answers.
                  </p>
                </div>
              </div>
            )}
          </div>
        )}

        {/* PHASE 3: DISCUSSION PHASE */}
        {state.phase === 'DISCUSSION_PHASE' && (
          <div className="space-y-4">
            <CountdownTimer endsAt={state.endsAt} totalSeconds={60} />
            <div className="p-5 rounded-card bg-arcade-purple/15 border border-arcade-purple/50 text-center space-y-2">
              <MessageSquare className="w-8 h-8 text-arcade-purple mx-auto" />
              <h2 className="font-display font-bold text-xl text-arcade-text">
                Discussion Time!
              </h2>
              <p className="text-xs sm:text-sm text-arcade-text-secondary max-w-md mx-auto">
                Compare the clues in voice or room chat. Who gave a vague or fake clue?
              </p>
              {isHost && (
                <div className="pt-2">
                  <button
                    type="button"
                    onClick={() => emitAction('proceed-to-vote')}
                    className="arcade-btn-primary"
                  >
                    <Vote className="w-4 h-4" />
                    <span>Start Voting Now</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        {/* PHASE 4: VOTING / REVOTE PHASE */}
        {(state.phase === 'VOTING_PHASE' || state.phase === 'REVOTE_PHASE') && (
          <div className="space-y-4">
            <CountdownTimer endsAt={state.endsAt} totalSeconds={30} />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-display font-bold text-xl text-arcade-text">
                  {state.phase === 'REVOTE_PHASE'
                    ? 'Tiebreaker Revote!'
                    : 'Vote Out the Imposter'}
                </h2>
                <p className="text-xs text-arcade-text-secondary">
                  {isEliminated
                    ? 'You are eliminated and spectating this vote.'
                    : privateState?.hasVoted
                      ? 'Vote locked in! Waiting for other players...'
                      : 'Select who you think is bluffing, then confirm your secret vote.'}
                </p>
              </div>
              <span className="font-mono text-xs font-bold text-arcade-lime">
                {state.votedPlayerIds.length}/{state.activePlayerIds.length} voted
              </span>
            </div>

            {!isEliminated && !privateState?.hasVoted && (
              <div className="space-y-3">
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                  {voteCandidates.map((p) => {
                    const selected = selectedVoteId === p.id;
                    const vp = voiceParticipants.find((v) => v.playerId === p.id);
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => setSelectedVoteId(p.id)}
                        className={`p-3.5 rounded-card border-2 flex flex-col items-center text-center gap-2 transition-all ${
                          selected
                            ? 'border-arcade-orange bg-arcade-orange/15 shadow-glow'
                            : 'border-arcade-border bg-arcade-bg-secondary hover:border-white/25'
                        }`}
                      >
                        <AvatarBadge
                          avatarId={p.avatarId}
                          size="md"
                          isSpeaking={Boolean(vp?.isSpeaking && !vp?.isMuted)}
                          isVoiceMuted={Boolean(vp && vp.isMuted)}
                        />
                        <span className="font-display font-bold text-sm text-arcade-text truncate w-full">
                          {p.nickname}
                        </span>
                      </button>
                    );
                  })}
                </div>
                <button
                  type="button"
                  disabled={!selectedVoteId}
                  onClick={submitVote}
                  className="arcade-btn-primary w-full"
                >
                  <Vote className="w-4 h-4" />
                  <span>Confirm Secret Vote</span>
                </button>
              </div>
            )}
          </div>
        )}

        {/* PHASE 5: ELIMINATION PHASE */}
        {state.phase === 'ELIMINATION_PHASE' && (
          <motion.div
            initial={{ scale: 0.92, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            className="p-6 rounded-card bg-arcade-bg-secondary border-2 border-arcade-border text-center space-y-3"
          >
            {state.lastElimination ? (
              <>
                <div className="flex justify-center">
                  <AvatarBadge avatarId={state.lastElimination.avatarId} size="lg" />
                </div>
                <h2 className="font-display font-bold text-2xl text-arcade-text">
                  {state.lastElimination.nickname} was Eliminated!
                </h2>
                {state.lastElimination.role !== null ? (
                  <span
                    className={`inline-block font-mono text-xs font-extrabold uppercase px-3 py-1 rounded ${
                      state.lastElimination.wasImposter
                        ? 'bg-arcade-error text-arcade-bg'
                        : 'bg-arcade-lime text-arcade-bg'
                    }`}
                  >
                    {state.lastElimination.wasImposter
                      ? 'THEY WERE AN IMPOSTER!'
                      : 'THEY WERE INNOCENT!'}
                  </span>
                ) : (
                  <p className="text-xs text-arcade-text-muted">Role reveal is disabled.</p>
                )}
                {state.lastElimination.votersByTarget && (
                  <div className="pt-2 text-xs text-arcade-text-secondary space-y-1">
                    {Object.entries(state.lastElimination.votersByTarget).map(([tid, voters]) => {
                      const targetName =
                        room.players.find((p) => p.id === tid)?.nickname ?? 'Player';
                      return (
                        <p key={tid}>
                          <span className="font-bold text-arcade-text">{targetName}:</span>{' '}
                          {voters.join(', ')}
                        </p>
                      );
                    })}
                  </div>
                )}
              </>
            ) : (
              <>
                <Users className="w-10 h-10 text-arcade-purple mx-auto" />
                <h2 className="font-display font-bold text-xl text-arcade-text">
                  Tie Vote — No One Was Eliminated!
                </h2>
                <p className="text-xs text-arcade-text-secondary">
                  Starting another clue round...
                </p>
              </>
            )}
          </motion.div>
        )}

        {/* PHASE 6: FINAL IMPOSTER GUESS */}
        {state.phase === 'FINAL_GUESS_PHASE' && (
          <div className="space-y-4">
            <CountdownTimer endsAt={state.endsAt} totalSeconds={25} />
            <motion.div
              initial={{ scale: 0.92, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              className="p-6 rounded-card bg-arcade-error/15 border-2 border-arcade-error text-center space-y-4"
            >
              <ShieldAlert className="w-10 h-10 text-arcade-error mx-auto" />
              <div className="space-y-1">
                <h2 className="font-display font-extrabold text-2xl sm:text-3xl text-arcade-text">
                  YOU&apos;VE BEEN CAUGHT!
                </h2>
                <p className="text-sm text-arcade-text-secondary">
                  {state.finalGuessPlayerId === playerId
                    ? 'One final chance. Can you figure out the secret word?'
                    : 'The caught Imposter gets one final chance to guess the secret word!'}
                </p>
              </div>

              {state.finalGuessPlayerId === playerId && (
                <form onSubmit={submitFinalGuess} className="max-w-md mx-auto flex gap-2">
                  <input
                    type="text"
                    maxLength={40}
                    value={finalGuessText}
                    onChange={(e) => setFinalGuessText(e.target.value)}
                    placeholder="Type the secret word..."
                    className="arcade-input flex-1 min-w-0"
                    autoFocus
                  />
                  <button
                    type="submit"
                    disabled={!finalGuessText.trim()}
                    className="arcade-btn-primary shrink-0"
                  >
                    Guess!
                  </button>
                </form>
              )}
            </motion.div>
          </div>
        )}

        {/* PHASE 7: RESULTS PHASE */}
        {state.phase === 'RESULTS_PHASE' && (
          <div className="space-y-5 text-center relative">
            <ConfettiBurst trigger={true} />
            <Trophy className="w-10 h-10 text-arcade-orange mx-auto" />
            <div className="space-y-1">
              <span
                className={`inline-block font-mono text-xs font-extrabold uppercase px-3 py-1 rounded ${
                  state.winningTeam === 'imposters'
                    ? 'bg-arcade-error text-arcade-bg'
                    : 'bg-arcade-lime text-arcade-bg'
                }`}
              >
                {state.winningTeam === 'imposters' ? 'IMPOSTERS WIN!' : 'INNOCENTS WIN!'}
              </span>
              <h2 className="font-display font-bold text-2xl text-arcade-text pt-1">
                Secret Word: <span className="text-arcade-orange">{state.secretWord}</span>
              </h2>
              <p className="text-xs sm:text-sm text-arcade-text-secondary">{state.winReason}</p>
            </div>

            {state.revealedRoles && (
              <div className="grid sm:grid-cols-2 gap-2.5 text-left">
                {room.players.map((p) => {
                  const r = state.revealedRoles?.[p.id] ?? 'innocent';
                  return (
                    <div
                      key={p.id}
                      className={`p-3 rounded-btn border flex items-center justify-between gap-2 ${
                        r === 'imposter'
                          ? 'border-arcade-error/60 bg-arcade-error/10'
                          : 'border-arcade-border bg-arcade-bg-secondary'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <AvatarBadge avatarId={p.avatarId} size="sm" />
                        <span className="font-bold text-sm text-arcade-text truncate">
                          {p.nickname}
                        </span>
                      </div>
                      <span
                        className={`font-mono text-[10px] font-extrabold uppercase px-2 py-0.5 rounded ${
                          r === 'imposter'
                            ? 'bg-arcade-error text-arcade-bg'
                            : 'bg-arcade-lime/20 text-arcade-lime'
                        }`}
                      >
                        {r}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}

            {state.awards.length > 0 && (
              <div className="grid sm:grid-cols-2 gap-2.5 text-left">
                {state.awards.map((a) => (
                  <div
                    key={`${a.title}-${a.playerId}`}
                    className="p-3 rounded-btn bg-arcade-purple/10 border border-arcade-purple/40"
                  >
                    <p className="font-mono text-[10px] font-bold uppercase text-arcade-purple">
                      🏅 {a.title}
                    </p>
                    <p className="font-display font-bold text-sm text-arcade-text">{a.nickname}</p>
                    <p className="text-xs text-arcade-text-secondary">{a.description}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {error && (
          <p className="text-sm text-arcade-error font-medium" role="alert">
            {error}
          </p>
        )}
      </div>

      {/* Public Clue Board */}
      {state.clues.length > 0 && (
        <div className="arcade-card p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-display font-bold text-base text-arcade-text flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-arcade-lime" />
              <span>Clue Board</span>
            </h3>
            <span className="font-mono text-xs text-arcade-text-muted">
              {state.clues.length} clue{state.clues.length === 1 ? '' : 's'}
            </span>
          </div>

          <div className="space-y-4">
            {cluesByRound.map(
              (group) =>
                group.items.length > 0 && (
                  <div key={group.round} className="space-y-2">
                    <span className="block font-mono text-[10px] font-bold uppercase tracking-wider text-arcade-purple">
                      Clue Round {group.round}
                    </span>
                    <div className="grid sm:grid-cols-2 gap-2">
                      {group.items.map((c) => (
                        <div
                          key={c.id}
                          className="p-2.5 rounded-btn bg-arcade-bg-secondary border border-arcade-border flex items-center justify-between gap-2"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <AvatarBadge avatarId={c.avatarId} size="sm" />
                            <span className="text-xs font-bold text-arcade-text-secondary truncate">
                              {c.playerName}
                            </span>
                          </div>
                          <span
                            className={`font-display font-bold text-sm truncate ${
                              c.skipped ? 'text-arcade-text-muted italic' : 'text-arcade-text'
                            }`}
                          >
                            {c.clue}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )
            )}
          </div>
        </div>
      )}
    </div>
  );
}
