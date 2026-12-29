'use client';

import { Suspense, useEffect, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { DoorOpen, Eye, EyeOff, Shuffle } from 'lucide-react';
import { AVATAR_PRESETS } from '@chaos/shared';
import { getChaosSocket } from '@/lib/socket';
import { useChaosStore } from '@/stores/useChaosStore';
import { AvatarPickerButton } from '@/components/shared/AvatarPickerButton';
import { AppDeepLinkLauncher } from '@/components/shared/AppDeepLinkLauncher';
import { ArcadeSpinner, FormCardSkeleton } from '@/components/shared/ArcadeLoading';

function JoinRoomForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const user = useChaosStore((s) => s.user);
  const setSession = useChaosStore((s) => s.setSession);

  const inviteCode = (searchParams.get('code') || '').trim().toUpperCase();
  const [code, setCode] = useState(inviteCode);
  const [nickname, setNickname] = useState('');
  const [avatarId, setAvatarId] = useState<string>('ghost');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [autoJoining, setAutoJoining] = useState(false);
  const autoJoinedRef = useRef(false);
  const autoJoinCancelledRef = useRef(false);

  useEffect(() => {
    if (!user?.avatarId) {
      const pick = AVATAR_PRESETS[Math.floor(Math.random() * AVATAR_PRESETS.length)];
      if (pick) setAvatarId(pick.id);
    }
  }, [user?.avatarId]);

  useEffect(() => {
    if (!user) return;
    const profileName = (user.displayName || user.nickname || '').trim().slice(0, 24);
    const profileAvatar = user.avatarId || avatarId;
    if (profileName && !nickname) setNickname(profileName);
    if (user.avatarId) setAvatarId(user.avatarId);

    // Auto-join when opened via invite link (?code=...) and user profile is available
    let cleanupTimer: number | undefined;
    if (inviteCode.length >= 4 && profileName.length >= 2 && !autoJoinedRef.current) {
      autoJoinedRef.current = true;
      autoJoinCancelledRef.current = false;
      setLoading(true);
      setAutoJoining(true);
      const socket = getChaosSocket();
      let settled = false;
      const timeoutId = window.setTimeout(() => {
        if (settled || autoJoinCancelledRef.current) return;
        settled = true;
        setLoading(false);
        setAutoJoining(false);
        setError('Server is taking too long to respond. Try joining manually below.');
      }, 12_000);
      cleanupTimer = timeoutId;
      socket.emit(
        'room:join',
        {
          code: inviteCode,
          nickname: profileName,
          avatarId: profileAvatar,
        },
        (res) => {
          if (settled || autoJoinCancelledRef.current) return;
          settled = true;
          window.clearTimeout(timeoutId);
          setLoading(false);
          if (!res.ok || !res.data) {
            setAutoJoining(false);
            setError(res.error || "Couldn't auto-join. Check code or enter password.");
            return;
          }
          setSession(res.data);
          router.push(`/room/${res.data.room.code}`);
        }
      );
    }
    return () => {
      if (cleanupTimer !== undefined) {
        window.clearTimeout(cleanupTimer);
      }
    };
  }, [user, inviteCode, router, setSession]);

  const randomizeAvatar = () => {
    const pick = AVATAR_PRESETS[Math.floor(Math.random() * AVATAR_PRESETS.length)];
    setAvatarId(pick.id);
  };

  const handleJoin = (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;
    setError(null);
    setLoading(true);
    const socket = getChaosSocket();
    let settled = false;
    const timeoutId = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      setLoading(false);
      setError('Server is taking too long to respond. Please check your connection and try again.');
    }, 12_000);

    socket.emit(
      'room:join',
      {
        code: code.trim().toUpperCase(),
        nickname: nickname.trim(),
        avatarId,
        password: password.trim() || undefined,
      },
      (res) => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timeoutId);
        setLoading(false);
        if (!res.ok || !res.data) {
          setError(res.error || "That room doesn't exist. Nice try.");
          return;
        }
        setSession(res.data);
        router.push(`/room/${res.data.room.code}`);
      }
    );
  };

  if (autoJoining) {
    return (
      <div className="max-w-md mx-auto px-4 py-16 text-center">
        {inviteCode.length >= 4 && <AppDeepLinkLauncher code={inviteCode} />}
        <div className="arcade-card p-8 flex flex-col items-center gap-3" role="status">
          <ArcadeSpinner size="lg" decorative />
          <h1 className="font-display text-xl font-bold text-arcade-text">
            Joining Room {inviteCode}...
          </h1>
          <p className="text-sm text-arcade-text-secondary">
            Taking you straight into the lobby.
          </p>
          <button
            type="button"
            onClick={() => {
              autoJoinCancelledRef.current = true;
              setAutoJoining(false);
              setLoading(false);
            }}
            className="arcade-btn-secondary text-xs mt-2"
          >
            Cancel &amp; Enter Manually
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-2xl mx-auto px-4 sm:px-6 py-8 sm:py-12">
      {inviteCode.length >= 4 && <AppDeepLinkLauncher code={inviteCode} />}
      <div className="arcade-card p-6 sm:p-9 space-y-6">
        <div>
          <span className="font-mono text-xs font-bold uppercase tracking-wider text-arcade-purple">
            Enter Lobby
          </span>
          <h1 className="page-title font-bold text-arcade-text mt-1">YOUR FRIENDS ARE WAITING.</h1>
          <p className="text-sm text-arcade-text-secondary mt-1">
            Enter the room code and jump into the chaos.
          </p>
        </div>

        <form onSubmit={handleJoin} className="space-y-5">
          {/* Editable Avatar & Nickname */}
          <div className="flex items-center gap-4 p-3.5 rounded-card bg-arcade-bg-secondary border border-arcade-border">
            <AvatarPickerButton avatarId={avatarId} onChange={setAvatarId} />
            <div className="flex-1 min-w-0">
              <label htmlFor="join-nickname" className="block text-xs font-semibold text-arcade-text-muted mb-1">
                Your Nickname
              </label>
              <input
                id="join-nickname"
                name="nickname"
                type="text"
                required
                minLength={2}
                maxLength={24}
                value={nickname}
                onChange={(e) => setNickname(e.target.value)}
                placeholder="e.g. Sam"
                className="arcade-input w-full text-base"
              />
            </div>
            <button
              type="button"
              onClick={randomizeAvatar}
              title="Randomize avatar"
              aria-label="Randomize avatar"
              className="arcade-btn-secondary px-3.5 shrink-0"
            >
              <Shuffle className="w-4 h-4 text-arcade-purple" />
            </button>
          </div>

          <div>
            <label htmlFor="join-room-code" className="block text-sm font-semibold mb-1.5">
              Room Code
            </label>
            <input
              id="join-room-code"
              name="roomCode"
              type="text"
              required
              minLength={4}
              maxLength={10}
              autoCapitalize="characters"
              autoCorrect="off"
              spellCheck={false}
              enterKeyHint="go"
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              placeholder="X7K9P2"
              className="arcade-input w-full text-center text-xl font-mono font-extrabold tracking-[0.25em] uppercase"
            />
          </div>

          <div>
            <label htmlFor="join-password" className="block text-sm font-semibold mb-1.5">
              Password <span className="text-arcade-text-muted font-normal">(if required)</span>
            </label>
            <div className="relative">
              <input
                id="join-password"
                name="roomPassword"
                type={showPassword ? 'text' : 'password'}
                autoComplete="off"
                enterKeyHint="done"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Optional"
                className="arcade-input w-full pr-11"
              />
              <button
                type="button"
                aria-pressed={showPassword}
                aria-label={showPassword ? 'Hide room password' : 'Show room password'}
                onClick={() => setShowPassword((v) => !v)}
                className="absolute right-2 top-1/2 -translate-y-1/2 w-9 h-9 rounded-lg flex items-center justify-center text-arcade-text-muted hover:text-arcade-text"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {error && (
            <p className="text-sm text-arcade-error font-medium" role="alert">
              {error}
            </p>
          )}

          <button type="submit" disabled={loading} className="arcade-btn-primary w-full py-3.5">
            {loading ? (
              <ArcadeSpinner size="sm" tone="current" decorative />
            ) : (
              <DoorOpen className="w-5 h-5" />
            )}
            <span>{loading ? 'Joining...' : 'Join Room'}</span>
          </button>
        </form>
      </div>
    </div>
  );
}

export default function JoinRoomPage() {
  return (
    <Suspense fallback={<FormCardSkeleton fields={3} />}>
      <JoinRoomForm />
    </Suspense>
  );
}
