'use client';

import { memo } from 'react';
import { MicOff } from 'lucide-react';
import { AVATAR_PRESETS, type PlayerPresence } from '@chaos/shared';
import { useVoiceStore } from '@/stores/useVoiceStore';

export const AvatarBadge = memo(function AvatarBadge({
  avatarId,
  size = 'md',
  presence,
  isSpeaking = false,
  isVoiceMuted = false,
}: {
  avatarId: string;
  size?: 'sm' | 'md' | 'lg';
  presence?: PlayerPresence;
  isSpeaking?: boolean;
  isVoiceMuted?: boolean;
}) {
  const preset = AVATAR_PRESETS.find((a) => a.id === avatarId) ?? AVATAR_PRESETS[0];
  const dims =
    size === 'sm'
      ? 'w-8 h-8 text-base'
      : size === 'lg'
        ? 'w-14 h-14 text-2xl'
        : 'w-10 h-10 text-xl';

  const dotColor =
    presence === 'online' || presence === 'playing'
      ? 'bg-arcade-lime'
      : presence === 'reconnecting'
        ? 'bg-arcade-warning'
        : 'bg-arcade-text-muted';

  return (
    <div className="relative inline-flex shrink-0">
      {isSpeaking && (
        <span
          aria-hidden="true"
          className="absolute -inset-1 rounded-full border-2 border-arcade-lime motion-safe:animate-ping opacity-55 pointer-events-none"
        />
      )}
      <div
        className={`${dims} rounded-full flex items-center justify-center shadow-sm border-2 transition-all duration-150 ${
          isSpeaking
            ? 'border-arcade-lime ring-2 ring-arcade-lime/50 shadow-[0_0_16px_rgba(197,243,106,0.55)] scale-105'
            : 'border-white/20'
        }`}
        style={{ backgroundColor: preset.bg }}
        aria-label={preset.label}
      >
        <span>{preset.emoji}</span>
      </div>

      {isVoiceMuted && (
        <span
          title="Microphone muted"
          className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-arcade-surface border border-arcade-border flex items-center justify-center text-arcade-error"
        >
          <MicOff className="w-2.5 h-2.5" />
        </span>
      )}

      {presence && (
        <span
          className={`absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full border-2 border-arcade-surface ${dotColor}`}
          title={presence}
        />
      )}
    </div>
  );
});

/** Subscribes only to a single player's voice state so parent lists don't re-render on speaking ticks. */
export const VoiceAvatarBadge = memo(function VoiceAvatarBadge({
  playerId,
  avatarId,
  size = 'md',
  presence,
}: {
  playerId: string;
  avatarId: string;
  size?: 'sm' | 'md' | 'lg';
  presence?: PlayerPresence;
}) {
  const isSpeaking = useVoiceStore((s) => {
    const vp = s.participants.find((v) => v.playerId === playerId);
    return Boolean(vp?.isSpeaking && !vp?.isMuted);
  });
  const isVoiceMuted = useVoiceStore((s) => {
    const vp = s.participants.find((v) => v.playerId === playerId);
    return Boolean(vp && vp.isMuted);
  });

  return (
    <AvatarBadge
      avatarId={avatarId}
      size={size}
      presence={presence}
      isSpeaking={isSpeaking}
      isVoiceMuted={isVoiceMuted}
    />
  );
});
