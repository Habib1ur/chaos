'use client';

import { Suspense, useEffect, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { DoorOpen, Shuffle } from 'lucide-react';
import { AVATAR_PRESETS } from '@chaos/shared';
import { getChaosSocket } from '@/lib/socket';
import { useChaosStore } from '@/stores/useChaosStore';

function JoinRoomForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const user = useChaosStore((s) => s.user);
  const setSession = useChaosStore((s) => s.setSession);

  const inviteCode = (searchParams.get('code') || '').trim().toUpperCase();
  const [code, setCode] = useState(inviteCode);
  const [nickname, setNickname] = useState('');
  const [avatarId, setAvatarId] = useState<string>(
    () => AVATAR_PRESETS[Math.floor(Math.random() * AVATAR_PRESETS.length)]?.id ?? 'ghost'
  );
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const autoJoinedRef = useRef(false);

  useEffect(() => {
    if (!user) return;
    const profileName = (user.displayName || user.nickname || '').trim().slice(0, 24);
    const profileAvatar = user.avatarId || avatarId;
    if (profileName && !nickname) setNickname(profileName);
    if (user.avatarId) setAvatarId(user.avatarId);

    // Auto-join when opened via invite link (?code=...) and user profile is available
    if (inviteCode.length >= 4 && profileName.length >= 2 && !autoJoinedRef.current) {
      autoJoinedRef.current = true;
      setLoading(true);
      const socket = getChaosSocket();
      socket.emit(
        'room:join',
        {
          code: inviteCode,
          nickname: profileName,
          avatarId: profileAvatar,
        },
        (res) => {
          setLoading(false);
          if (!res.ok || !res.data) {
            setError(res.error || "Couldn't auto-join. Check code or enter password.");
            return;
          }
          setSession(res.data);
          router.push(`/room/${res.data.room.code}`);
        }
      );
    }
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

    socket.emit(
      'room:join',
      {
        code: code.trim().toUpperCase(),
        nickname: nickname.trim(),
        avatarId,
        password: password.trim() || undefined,
      },
      (res) => {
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

  return (
    <div className="max-w-2xl mx-auto px-4 sm:px-6 py-8 sm:py-12">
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
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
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
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase())}
                placeholder="X7K9P2"
                className="arcade-input w-full text-center text-xl font-mono font-extrabold tracking-[0.25em] uppercase"
              />
            </div>

            <div>
              <label htmlFor="join-nickname" className="block text-sm font-semibold mb-1.5">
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
                className="arcade-input w-full"
              />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-2.5">
              <span className="text-sm font-semibold">Pick Avatar</span>
              <button
                type="button"
                onClick={randomizeAvatar}
                className="text-xs font-semibold text-arcade-purple hover:underline inline-flex items-center gap-1"
              >
                <Shuffle className="w-3 h-3" /> Random
              </button>
            </div>
            <div className="grid grid-cols-4 sm:grid-cols-8 gap-3">
              {AVATAR_PRESETS.map((a) => (
                <button
                  key={a.id}
                  type="button"
                  onClick={() => setAvatarId(a.id)}
                  title={a.label}
                  aria-label={a.label}
                  className={`aspect-square rounded-btn flex items-center justify-center text-2xl sm:text-3xl transition-all ${
                    avatarId === a.id
                      ? 'ring-2 ring-arcade-orange bg-arcade-surface-hover scale-105 shadow-glow'
                      : 'bg-arcade-bg-secondary border border-arcade-border hover:border-white/20'
                  }`}
                >
                  {a.emoji}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label htmlFor="join-password" className="block text-sm font-semibold mb-1.5">
              Password <span className="text-arcade-text-muted font-normal">(if required)</span>
            </label>
            <input
              id="join-password"
              name="roomPassword"
              type="password"
              autoComplete="off"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Optional"
              className="arcade-input w-full"
            />
          </div>

          {error && (
            <p className="text-sm text-arcade-error font-medium" role="alert">
              {error}
            </p>
          )}

          <button type="submit" disabled={loading} className="arcade-btn-primary w-full py-3.5">
            <DoorOpen className="w-5 h-5" />
            <span>{loading ? 'Joining...' : 'Join Room'}</span>
          </button>
        </form>
      </div>
    </div>
  );
}

export default function JoinRoomPage() {
  return (
    <Suspense fallback={<div className="max-w-md mx-auto p-8 text-arcade-text-secondary">Loading...</div>}>
      <JoinRoomForm />
    </Suspense>
  );
}
