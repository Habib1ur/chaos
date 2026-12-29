'use client';

import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertTriangle,
  Ban,
  ChevronDown,
  ChevronUp,
  HeadphoneOff,
  Headphones,
  Lock,
  Mic,
  MicOff,
  PhoneOff,
  Sliders,
  Volume2,
  X,
} from 'lucide-react';
import { useChaosStore } from '@/stores/useChaosStore';
import { useVoiceStore } from '@/stores/useVoiceStore';
import { useVoice } from './VoiceProvider';
import { AvatarBadge } from '../shared/AvatarBadge';
import { VoiceSettingsModal } from './VoiceSettingsModal';

export function VoiceFloatingBar() {
  const playerId = useChaosStore((s) => s.playerId);
  const room = useChaosStore((s) => s.room);
  const isHost = Boolean(room && playerId && room.hostId === playerId);
  const {
    status,
    error,
    transport,
    iceState,
    participants,
    isMuted,
    isVoiceBanned,
    voiceBanReason,
    spoilerAlert,
    isDeafened,
    peerVolumes,
    setStatus,
    setSpoilerAlert,
  } = useVoiceStore();
  const {
    joinVoice,
    leaveVoice,
    toggleMute,
    toggleDeafen,
    updatePeerVolume,
    hostBanSpoiler,
    hostUnmutePlayer,
  } = useVoice();

  const [pillOpen, setPillOpen] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const meSpeaking = Boolean(
    !isMuted && participants.find((p) => p.playerId === playerId)?.isSpeaking
  );

  // Tap/click outside the expanded voice bar/panel collapses it back to the orb
  useEffect(() => {
    if (!pillOpen || settingsOpen) return;
    const handlePointerDown = (e: PointerEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setExpanded(false);
        setPillOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setExpanded(false);
        setPillOpen(false);
      }
    };
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [pillOpen, settingsOpen]);

  const spoilerBanner = (
    <AnimatePresence>
      {spoilerAlert && (
        <motion.div
          key={spoilerAlert.id}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="spoiler-alert-title"
          className="fixed inset-0 z-[90] flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm"
          onClick={() => setSpoilerAlert(null)}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.88, y: 16 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.92, y: 12 }}
            transition={{ type: 'spring', stiffness: 320, damping: 24 }}
            onClick={(e) => e.stopPropagation()}
            className="arcade-card w-full max-w-md p-6 border-2 border-arcade-error bg-arcade-surface shadow-chaos space-y-4 text-center"
          >
            <div className="mx-auto w-14 h-14 rounded-2xl bg-arcade-error/20 border-2 border-arcade-error/60 flex items-center justify-center">
              <AlertTriangle className="w-8 h-8 text-arcade-error" />
            </div>

            <div className="flex flex-wrap items-center justify-center gap-2">
              <span className="font-mono text-xs font-extrabold uppercase tracking-wider px-2.5 py-1 rounded bg-arcade-error text-arcade-bg">
                SPOILER BANNED
              </span>
              <span className="font-mono text-xs font-extrabold uppercase tracking-wider px-2.5 py-1 rounded bg-arcade-warning/20 border border-arcade-warning/50 text-arcade-warning">
                -{spoilerAlert.penaltyPoints} PTS PENALTY
              </span>
            </div>

            <div className="flex flex-col items-center gap-2">
              <AvatarBadge avatarId={spoilerAlert.avatarId} size="lg" isVoiceMuted />
              <h3
                id="spoiler-alert-title"
                className="font-display font-extrabold text-xl text-arcade-text"
              >
                {spoilerAlert.nickname} said the answer in voice!
              </h3>
              <p className="text-sm text-arcade-text-secondary">
                {spoilerAlert.reason}
              </p>
              <p className="text-xs font-mono font-bold text-arcade-error">
                Auto-muted &amp; voice-banned — only the Host can unmute them.
              </p>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
              {isHost && (
                <button
                  type="button"
                  onClick={() => {
                    hostUnmutePlayer(spoilerAlert.playerId);
                    setSpoilerAlert(null);
                  }}
                  className="arcade-btn-secondary text-xs px-4 py-2 border-arcade-lime/60 text-arcade-lime"
                >
                  <Mic className="w-4 h-4" />
                  <span>Host Unmute {spoilerAlert.nickname}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setSpoilerAlert(null)}
                className="arcade-btn-primary text-xs px-5 py-2"
              >
                Got it
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );

  // Show error toast/pill if permission denied or mic unavailable
  if (
    status === 'permission-denied' ||
    status === 'mic-unavailable' ||
    status === 'connection-lost'
  ) {
    return (
      <>
        {spoilerBanner}
        <div className="fixed bottom-4 inset-x-3 sm:inset-x-auto sm:left-1/2 sm:-translate-x-1/2 z-40 sm:w-full sm:max-w-md pb-[env(safe-area-inset-bottom)]">
          <div className="arcade-card p-3.5 border-arcade-error/50 bg-arcade-surface flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="font-display font-bold text-xs text-arcade-error uppercase">
                {status === 'permission-denied'
                  ? 'Microphone Blocked'
                  : status === 'mic-unavailable'
                    ? 'Microphone Unavailable'
                    : 'Voice Connection Lost'}
              </p>
              <p className="text-xs text-arcade-text-secondary truncate">{error}</p>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={joinVoice}
                className="arcade-btn-primary text-xs px-3 py-1.5 min-h-[36px]"
              >
                Retry
              </button>
              <button
                type="button"
                onClick={() => setStatus('disconnected', null)}
                className="arcade-btn-secondary text-xs px-2.5 py-1.5 min-h-[36px]"
              >
                Dismiss
              </button>
            </div>
          </div>
        </div>
      </>
    );
  }

  if (status === 'disconnected') return spoilerBanner;

  return (
    <>
      {spoilerBanner}
      <div
        ref={containerRef}
        className="fixed bottom-4 inset-x-3 sm:inset-x-auto sm:left-1/2 sm:-translate-x-1/2 z-50 flex flex-col items-start sm:items-center gap-2 pb-[env(safe-area-inset-bottom)] pointer-events-none"
      >
        {/* Expanded Participant Panel */}
        <AnimatePresence>
          {expanded && (
            <motion.div
              initial={{ opacity: 0, y: 12, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 10, scale: 0.96 }}
              transition={{ duration: 0.18 }}
              className="pointer-events-auto arcade-card w-full sm:w-[360px] p-4 space-y-3 bg-arcade-surface/95 backdrop-blur-md"
            >
              <div className="flex items-center justify-between border-b border-arcade-divider pb-2.5">
                <div>
                  <h4 className="font-display font-bold text-sm text-arcade-text">
                    Voice Channel ({participants.length})
                  </h4>
                  <p
                    className={`font-mono text-xs uppercase ${
                      iceState === 'failed'
                        ? 'text-arcade-error'
                        : iceState === 'connecting' || status === 'connecting'
                          ? 'text-arcade-warning'
                          : 'text-arcade-lime'
                    }`}
                  >
                    {status === 'connecting' || iceState === 'connecting'
                      ? 'Connecting audio...'
                      : iceState === 'failed'
                        ? 'Audio connection lost — Reconnecting...'
                        : transport === 'sfu'
                          ? 'Cloudflare Edge SFU Audio'
                          : 'Encrypted P2P Audio'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSettingsOpen(true)}
                  aria-label="Audio device settings"
                  className="p-2 rounded-btn bg-arcade-surface-secondary hover:bg-arcade-surface-hover text-arcade-text-secondary hover:text-arcade-text"
                >
                  <Sliders className="w-4 h-4" />
                </button>
              </div>

              <div className="max-h-56 overflow-y-auto space-y-2.5 pr-1">
                {participants.map((p) => {
                  const isMe = p.playerId === playerId;
                  const vol = peerVolumes[p.playerId] ?? 100;
                  const banned = Boolean(p.isVoiceBanned);
                  return (
                    <div
                      key={p.playerId}
                      className={`p-2.5 rounded-btn bg-arcade-bg-secondary border space-y-2 ${
                        banned ? 'border-arcade-error/60' : 'border-arcade-divider'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <AvatarBadge
                            avatarId={p.avatarId}
                            size="sm"
                            isSpeaking={p.isSpeaking}
                            isVoiceMuted={p.isMuted || banned}
                          />
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-arcade-text truncate flex items-center gap-1.5">
                              <span className="truncate">
                                {p.nickname} {isMe ? '(You)' : ''}
                              </span>
                              {banned && (
                                <span className="px-1.5 py-0.5 rounded bg-arcade-error/20 border border-arcade-error/50 font-mono text-[10px] font-extrabold text-arcade-error shrink-0">
                                  BANNED
                                </span>
                              )}
                            </p>
                            <p className="font-mono text-xs text-arcade-text-muted">
                              {banned
                                ? 'Voice banned (Host unmute only)'
                                : p.isMuted
                                  ? 'Muted'
                                  : p.isSpeaking
                                    ? 'Speaking...'
                                    : 'Connected'}
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {isHost && banned && (
                            <button
                              type="button"
                              onClick={() => hostUnmutePlayer(p.playerId)}
                              title={`Unmute ${p.nickname} and lift voice ban`}
                              className="px-2 py-1 rounded-btn bg-arcade-lime/20 border border-arcade-lime/50 text-arcade-lime font-mono text-[11px] font-bold hover:bg-arcade-lime/30"
                            >
                              Unmute
                            </button>
                          )}
                          {isHost && !isMe && !banned && (
                            <button
                              type="button"
                              onClick={() =>
                                hostBanSpoiler(p.playerId, 'Said the secret answer in voice!')
                              }
                              title={`Punish ${p.nickname} for spoiling the answer (-50 pts & voice ban)`}
                              className="px-2 py-1 rounded-btn bg-arcade-error/15 border border-arcade-error/45 text-arcade-error font-mono text-[11px] font-bold hover:bg-arcade-error/25 inline-flex items-center gap-1"
                            >
                              <Ban className="w-3 h-3" />
                              <span>Spoiler Ban</span>
                            </button>
                          )}
                          {!isMe && (
                            <span className="font-mono text-xs tabular-nums text-arcade-text-secondary">
                              {vol}%
                            </span>
                          )}
                        </div>
                      </div>

                      {!isMe && (
                        <div className="flex items-center gap-2">
                          <Volume2 className="w-3.5 h-3.5 text-arcade-text-muted shrink-0" />
                          <input
                            type="range"
                            min={0}
                            max={100}
                            value={vol}
                            aria-label={`Volume for ${p.nickname}`}
                            onChange={(e) =>
                              updatePeerVolume(p.playerId, Number(e.target.value))
                            }
                            className="w-full accent-arcade-orange h-1.5"
                          />
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Single Round Voice Orb (default) OR Expanded Horizontal Bar */}
        {!pillOpen ? (
          <motion.button
            type="button"
            initial={{ scale: 0.8, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            onClick={() => setPillOpen(true)}
            aria-label={`Open voice controls (${participants.length} in voice, ${isMuted ? 'muted' : 'mic on'})`}
            title="Open voice controls"
            className={`pointer-events-auto relative w-14 h-14 rounded-full border-2 flex items-center justify-center shadow-chaos backdrop-blur-md transition-transform active:scale-95 ${
              isMuted
                ? 'bg-arcade-surface/95 border-arcade-error/70 text-arcade-error'
                : 'bg-arcade-lime border-arcade-lime text-arcade-bg shadow-glow'
            }`}
          >
            {meSpeaking && (
              <span
                aria-hidden="true"
                className="absolute -inset-1.5 rounded-full border-2 border-arcade-lime motion-safe:animate-ping opacity-60 pointer-events-none"
              />
            )}
            {isMuted ? <MicOff className="w-6 h-6" /> : <Mic className="w-6 h-6" />}
            <span className="absolute -top-1 -right-1 min-w-[20px] h-5 px-1 rounded-full bg-arcade-bg border border-arcade-border font-mono text-xs tabular-nums font-extrabold text-arcade-text flex items-center justify-center">
              {participants.length}
            </span>
          </motion.button>
        ) : (
          <motion.div
            initial={{ opacity: 0, y: 12, scale: 0.94 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            className="pointer-events-auto origin-bottom-left sm:origin-bottom arcade-card max-w-full px-2.5 sm:px-3 py-2 bg-arcade-surface/95 backdrop-blur-md border-2 border-arcade-border flex items-center gap-1.5 sm:gap-2.5"
          >
            {/* Mic Mute / Unmute */}
            <button
              type="button"
              onClick={toggleMute}
              disabled={status === 'connecting' || isVoiceBanned}
              title={
                isVoiceBanned
                  ? voiceBanReason || 'Voice banned — only Host can unmute'
                  : isMuted
                    ? 'Unmute microphone'
                    : 'Mute microphone'
              }
              aria-pressed={isMuted}
              aria-label={
                isVoiceBanned
                  ? 'Voice banned — only host can unmute'
                  : isMuted
                    ? 'Unmute microphone'
                    : 'Mute microphone'
              }
              className={`min-h-[40px] px-2.5 sm:px-3 rounded-btn font-display font-bold text-xs inline-flex items-center gap-1.5 transition-colors shrink-0 ${
                isVoiceBanned
                  ? 'bg-arcade-error text-arcade-bg border border-arcade-error cursor-not-allowed'
                  : isMuted
                    ? 'bg-arcade-error/20 text-arcade-error border border-arcade-error/40 hover:bg-arcade-error/30'
                    : 'bg-arcade-lime text-arcade-bg hover:opacity-90'
              }`}
            >
              {isVoiceBanned ? (
                <Lock className="w-4 h-4" />
              ) : isMuted ? (
                <MicOff className="w-4 h-4" />
              ) : (
                <Mic className="w-4 h-4" />
              )}
              <span>{isVoiceBanned ? 'Banned' : isMuted ? 'Muted' : 'Mic On'}</span>
            </button>

            {/* Local Deafen */}
            <button
              type="button"
              onClick={toggleDeafen}
              aria-pressed={isDeafened}
              aria-label={isDeafened ? 'Undeafen audio' : 'Mute incoming audio'}
              title={isDeafened ? 'Unmute room audio' : 'Mute room audio'}
              className={`w-10 h-10 shrink-0 rounded-btn flex items-center justify-center border transition-colors ${
                isDeafened
                  ? 'bg-arcade-warning/20 text-arcade-warning border-arcade-warning/40'
                  : 'bg-arcade-surface-secondary text-arcade-text-secondary border-arcade-border hover:text-arcade-text'
              }`}
            >
              {isDeafened ? <HeadphoneOff className="w-4 h-4" /> : <Headphones className="w-4 h-4" />}
            </button>

            {/* Status & Count */}
            <div className="px-1 sm:px-2 flex items-center gap-1.5 sm:gap-2 shrink-0">
              <span
                className={`w-2 h-2 rounded-full ${
                  iceState === 'failed'
                    ? 'bg-arcade-error'
                    : status === 'connected' && iceState === 'connected'
                      ? 'bg-arcade-lime'
                      : 'bg-arcade-warning motion-safe:animate-pulse'
                }`}
              />
              <span className="font-mono text-xs tabular-nums font-bold text-arcade-text whitespace-nowrap">
                {status === 'connecting' || iceState === 'connecting' ? (
                  <>
                    <span className="sm:hidden">...</span>
                    <span className="hidden sm:inline">CONNECTING</span>
                  </>
                ) : iceState === 'failed' ? (
                  <span className="text-arcade-error">AUDIO ERR</span>
                ) : (
                  <>
                    <span>{participants.length}</span>
                    <span className="hidden sm:inline"> IN VOICE</span>
                  </>
                )}
              </span>
            </div>

            {/* Expand / Collapse Participants */}
            <button
              type="button"
              onClick={() => setExpanded((v) => !v)}
              aria-expanded={expanded}
              aria-label={expanded ? 'Collapse voice panel' : 'Expand voice panel'}
              className="w-10 h-10 shrink-0 rounded-btn bg-arcade-surface-secondary border border-arcade-border flex items-center justify-center text-arcade-text-secondary hover:text-arcade-text"
            >
              {expanded ? <ChevronDown className="w-4 h-4" /> : <ChevronUp className="w-4 h-4" />}
            </button>

            {/* Leave Voice */}
            <button
              type="button"
              onClick={leaveVoice}
              aria-label="Leave voice chat"
              title="Leave voice chat"
              className="w-10 h-10 shrink-0 rounded-btn bg-arcade-error/15 border border-arcade-error/35 text-arcade-error flex items-center justify-center hover:bg-arcade-error/25"
            >
              <PhoneOff className="w-4 h-4" />
            </button>

            {/* Minimize back to single round orb */}
            <button
              type="button"
              onClick={() => {
                setExpanded(false);
                setPillOpen(false);
              }}
              aria-label="Minimize voice bar"
              title="Minimize voice bar"
              className="w-9 h-10 shrink-0 rounded-btn bg-arcade-bg-secondary border border-arcade-border flex items-center justify-center text-arcade-text-muted hover:text-arcade-text"
            >
              <X className="w-4 h-4" />
            </button>
          </motion.div>
        )}
      </div>

      <VoiceSettingsModal open={settingsOpen} onClose={() => setSettingsOpen(false)} />
    </>
  );
}

/**
 * Easy top-bar Host Voice Moderation button — lets the Host Spoiler-Ban or Unmute
 * any player in 1 click without hunting inside the floating voice orb (works even if
 * the Host hasn't joined voice).
 */
export function HostVoiceModButton() {
  const room = useChaosStore((s) => s.room);
  const playerId = useChaosStore((s) => s.playerId);
  const participants = useVoiceStore((s) => s.participants);
  const { hostBanSpoiler, hostUnmutePlayer } = useVoice();
  const [open, setOpen] = useState(false);

  if (!room || !playerId || room.hostId !== playerId) return null;
  const targets = room.players.filter((p) => !p.isBot && p.id !== playerId);
  if (targets.length === 0) return null;

  const bannedCount = participants.filter((p) => p.isVoiceBanned).length;

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        title="Spoiler Ban or Unmute players in voice"
        className={`text-xs px-2.5 sm:px-3 py-2 rounded-btn font-display font-bold border-2 inline-flex items-center gap-1.5 transition-all ${
          bannedCount > 0
            ? 'bg-arcade-error/15 border-arcade-error text-arcade-error hover:bg-arcade-error/25'
            : 'arcade-btn-secondary border-arcade-error/45 text-arcade-text hover:border-arcade-error'
        }`}
      >
        <Ban className="w-4 h-4 text-arcade-error" />
        <span>{bannedCount > 0 ? `Voice Ban (${bannedCount})` : 'Spoiler Ban'}</span>
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            role="dialog"
            aria-modal="true"
            aria-label="Host Voice Moderation"
            className="fixed inset-0 z-[85] flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm"
            onClick={() => setOpen(false)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.94, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 8 }}
              onClick={(e) => e.stopPropagation()}
              className="arcade-card w-full max-w-md p-5 space-y-4 bg-arcade-surface border-2 border-arcade-border"
            >
              <div className="flex items-center justify-between gap-2 border-b border-arcade-divider pb-3">
                <div>
                  <h3 className="font-display font-bold text-base text-arcade-text flex items-center gap-2">
                    <Ban className="w-4 h-4 text-arcade-error" />
                    <span>Voice Spoiler Ban &amp; Unmute</span>
                  </h3>
                  <p className="text-xs text-arcade-text-secondary mt-0.5">
                    Auto-mute + deduct -50 pts if someone says the answer, or lift their ban.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label="Close voice moderation"
                  className="p-1.5 rounded-lg text-arcade-text-muted hover:text-arcade-text hover:bg-arcade-surface-hover"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="max-h-72 overflow-y-auto space-y-2 pr-1">
                {targets.map((p) => {
                  const vp = participants.find((v) => v.playerId === p.id);
                  const banned = Boolean(vp?.isVoiceBanned);
                  return (
                    <div
                      key={p.id}
                      className={`p-3 rounded-btn bg-arcade-bg-secondary border flex items-center justify-between gap-3 ${
                        banned ? 'border-arcade-error/60' : 'border-arcade-divider'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <AvatarBadge
                          avatarId={p.avatarId}
                          size="sm"
                          isSpeaking={vp?.isSpeaking}
                          isVoiceMuted={vp?.isMuted || banned}
                        />
                        <div className="min-w-0">
                          <p className="text-sm font-bold text-arcade-text truncate">
                            {p.nickname}
                          </p>
                          <p className="font-mono text-[11px] text-arcade-text-muted">
                            {banned
                              ? 'Voice Banned (Host unmute only)'
                              : vp
                                ? vp.isMuted
                                  ? 'In voice · Muted'
                                  : 'In voice · Mic On'
                                : 'Not in voice'}
                          </p>
                        </div>
                      </div>

                      {banned ? (
                        <button
                          type="button"
                          onClick={() => hostUnmutePlayer(p.id)}
                          className="px-3 py-1.5 rounded-btn bg-arcade-lime text-arcade-bg font-display font-bold text-xs shrink-0 hover:opacity-90"
                        >
                          Unmute
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() =>
                            hostBanSpoiler(p.id, 'Said the secret answer in voice!')
                          }
                          className="px-3 py-1.5 rounded-btn bg-arcade-error text-arcade-bg font-display font-bold text-xs shrink-0 hover:opacity-90"
                        >
                          Ban &amp; Mute
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
