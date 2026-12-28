'use client';

import { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { ChevronDown, Eye, EyeOff, Shuffle, Sparkles, Users } from 'lucide-react';
import {
  AVATAR_PRESETS,
  CONTENT_INTENSITIES,
  GAME_CATALOG,
  GAME_IDS,
  type ContentIntensity,
  type GameId,
  type RoomVisibility,
} from '@chaos/shared';
import { getChaosSocket } from '@/lib/socket';
import { useChaosStore } from '@/stores/useChaosStore';
import { AvatarPickerButton } from '@/components/shared/AvatarPickerButton';
import { ArcadeSpinner, FormCardSkeleton } from '@/components/shared/ArcadeLoading';

function CreateRoomPanel() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialGame = (searchParams.get('game') as GameId) || 'truth-dare';
  const validInitialGame = GAME_IDS.includes(initialGame) ? initialGame : 'truth-dare';

  const user = useChaosStore((s) => s.user);
  const setSession = useChaosStore((s) => s.setSession);

  const [nickname, setNickname] = useState('');
  const [avatarId, setAvatarId] = useState<string>('fox');

  useEffect(() => {
    if (user) {
      const profileName = (user.displayName || user.nickname || '').trim().slice(0, 24);
      if (profileName && !nickname) setNickname(profileName);
      if (user.avatarId) setAvatarId(user.avatarId);
    }
  }, [user]);
  const [roomName, setRoomName] = useState('Chaos Party');
  const [selectedGame, setSelectedGame] = useState<GameId>(validInitialGame);
  const [visibility, setVisibility] = useState<RoomVisibility>('private');
  const [maxPlayers, setMaxPlayers] = useState(12);
  const [intensity, setIntensity] = useState<ContentIntensity>('medium');
  const [timerSeconds, setTimerSeconds] = useState(45);
  const [anonymousMode, setAnonymousMode] = useState<'classic' | 'spotlight'>('classic');
  const [anonymousMessagesPerPlayer, setAnonymousMessagesPerPlayer] = useState(2);
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showOptions, setShowOptions] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const randomizeAvatar = () => {
    const pick = AVATAR_PRESETS[Math.floor(Math.random() * AVATAR_PRESETS.length)];
    setAvatarId(pick.id);
  };

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;
    setError(null);

    if (nickname.trim().length < 2) {
      setError('Please enter a nickname (at least 2 characters).');
      return;
    }
    if (roomName.trim().length < 2) {
      setError('Room name must be at least 2 characters.');
      return;
    }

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
      'room:create',
      {
        roomName: roomName.trim() || 'Chaos Party',
        nickname: nickname.trim(),
        avatarId,
        selectedGame,
        visibility,
        maxPlayers,
        intensity,
        timerSeconds,
        anonymousMode,
        anonymousMessagesPerPlayer,
        password: password.trim() || undefined,
        categories: ['funny', 'lighthearted', 'friendship', 'creative'],
      },
      (res) => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timeoutId);
        setLoading(false);
        if (!res.ok || !res.data) {
          setError(res.error || 'Could not create room.');
          return;
        }
        setSession(res.data);
        router.push(`/room/${res.data.room.code}`);
      }
    );
  };

  return (
    <div className="max-w-2xl mx-auto px-4 sm:px-6 py-6 sm:py-10">
      <form onSubmit={handleCreate} className="arcade-card p-5 sm:p-7 space-y-5">
        <div>
          <span className="font-mono text-xs font-bold uppercase tracking-wider text-arcade-orange">
            Host a Party
          </span>
          <h1 className="page-title font-bold text-arcade-text mt-1">Create Room</h1>
        </div>

        {/* Nickname & Editable Avatar */}
        <div className="flex items-center gap-4 p-3.5 rounded-card bg-arcade-bg-secondary border border-arcade-border">
          <AvatarPickerButton avatarId={avatarId} onChange={setAvatarId} />
          <div className="flex-1 min-w-0">
            <label htmlFor="create-nickname" className="sr-only">
              Your Nickname
            </label>
            <input
              id="create-nickname"
              name="nickname"
              type="text"
              required
              minLength={2}
              maxLength={24}
              value={nickname}
              onChange={(e) => setNickname(e.target.value)}
              placeholder="Your nickname (e.g. Alex)"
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

        {/* Room Name & Game */}
        <div className="grid sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="create-room-name" className="block text-sm font-semibold mb-1.5">
              Room Name
            </label>
            <input
              id="create-room-name"
              name="roomName"
              type="text"
              required
              minLength={2}
              maxLength={40}
              value={roomName}
              onChange={(e) => setRoomName(e.target.value)}
              className="arcade-input w-full"
            />
          </div>

          <div>
            <label htmlFor="create-game" className="block text-sm font-semibold mb-1.5">
              Starting Game
            </label>
            <select
              id="create-game"
              name="selectedGame"
              value={selectedGame}
              onChange={(e) => setSelectedGame(e.target.value as GameId)}
              className="arcade-input w-full"
            >
              {GAME_CATALOG.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name} ({g.minPlayers}–{g.maxPlayers}p)
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Visibility & Intensity */}
        <div className="grid sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="create-visibility" className="block text-sm font-semibold mb-1.5">
              Visibility
            </label>
            <select
              id="create-visibility"
              name="visibility"
              value={visibility}
              onChange={(e) => setVisibility(e.target.value as RoomVisibility)}
              className="arcade-input w-full"
            >
              <option value="private">Private (Code)</option>
              <option value="public">Public (Listed)</option>
              <option value="invite-only">Invite Only</option>
            </select>
          </div>

          <div>
            <label htmlFor="create-intensity" className="block text-sm font-semibold mb-1.5">
              Intensity
            </label>
            <select
              id="create-intensity"
              name="intensity"
              value={intensity}
              onChange={(e) => setIntensity(e.target.value as ContentIntensity)}
              className="arcade-input w-full capitalize"
            >
              {CONTENT_INTENSITIES.map((lvl) => (
                <option key={lvl} value={lvl}>
                  {lvl.charAt(0).toUpperCase() + lvl.slice(1)}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Optional More Settings */}
        <div className="rounded-btn border border-arcade-border bg-arcade-bg-secondary overflow-hidden">
          <button
            type="button"
            onClick={() => setShowOptions((v) => !v)}
            className="w-full px-4 py-3 flex items-center justify-between text-xs sm:text-sm font-semibold text-arcade-text-secondary hover:text-arcade-text"
          >
            <span>More Options (Timer, Max Players, Password)</span>
            <ChevronDown
              className={`w-4 h-4 shrink-0 transition-transform ${showOptions ? 'rotate-180' : ''}`}
            />
          </button>

          {showOptions && (
            <div className="p-4 pt-3 border-t border-arcade-divider space-y-4">
              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="create-timer" className="block text-xs font-semibold mb-1.5">
                    Round Timer
                  </label>
                  <select
                    id="create-timer"
                    name="timerSeconds"
                    value={timerSeconds}
                    onChange={(e) => setTimerSeconds(Number(e.target.value))}
                    className="arcade-input w-full text-sm"
                  >
                    <option value={0}>No Timer</option>
                    <option value={15}>15 seconds</option>
                    <option value={30}>30 seconds</option>
                    <option value={45}>45 seconds</option>
                    <option value={60}>60 seconds</option>
                    <option value={90}>90 seconds</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="create-max-players" className="block text-xs font-semibold mb-1.5">
                    Max Players ({maxPlayers})
                  </label>
                  <div className="flex items-center gap-3 min-h-[46px] px-3 rounded-btn bg-arcade-surface border border-arcade-border">
                    <Users className="w-4 h-4 text-arcade-text-muted shrink-0" />
                    <input
                      id="create-max-players"
                      name="maxPlayers"
                      type="range"
                      min={2}
                      max={16}
                      value={maxPlayers}
                      onChange={(e) => setMaxPlayers(Number(e.target.value))}
                      className="w-full accent-arcade-orange"
                    />
                  </div>
                </div>
              </div>

              <div>
                <label htmlFor="create-password" className="block text-xs font-semibold mb-1.5">
                  Room Password <span className="text-arcade-text-muted">(optional)</span>
                </label>
                <div className="relative">
                  <input
                    id="create-password"
                    name="roomPassword"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    enterKeyHint="done"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Leave blank for no password"
                    className="arcade-input w-full pr-11 text-base sm:text-sm"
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

              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="create-anon-mode" className="block text-xs font-semibold mb-1.5">
                    Who Said That? Mode
                  </label>
                  <select
                    id="create-anon-mode"
                    name="anonymousMode"
                    value={anonymousMode}
                    onChange={(e) => setAnonymousMode(e.target.value as 'classic' | 'spotlight')}
                    className="arcade-input w-full text-sm"
                  >
                    <option value="classic">Everyone Submits (Classic)</option>
                    <option value="spotlight">Spotlight (1 Stays, Others Msg)</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="create-anon-msgs" className="block text-xs font-semibold mb-1.5">
                    Anonymous Msgs / Player
                  </label>
                  <select
                    id="create-anon-msgs"
                    name="anonymousMessagesPerPlayer"
                    value={anonymousMessagesPerPlayer}
                    onChange={(e) => setAnonymousMessagesPerPlayer(Number(e.target.value))}
                    className="arcade-input w-full text-sm"
                  >
                    <option value={1}>1 message</option>
                    <option value={2}>2 messages</option>
                    <option value={3}>3 messages</option>
                    <option value={5}>5 messages</option>
                  </select>
                </div>
              </div>
            </div>
          )}
        </div>

        {error && (
          <p className="text-sm text-arcade-error font-medium" role="alert">
            {error}
          </p>
        )}

        <button
          type="submit"
          disabled={loading}
          className="arcade-btn-primary w-full text-base"
        >
          {loading ? (
            <ArcadeSpinner size="sm" tone="current" decorative />
          ) : (
            <Sparkles className="w-4 h-4" />
          )}
          <span>{loading ? 'Creating Room...' : 'CREATE CHAOS ROOM'}</span>
        </button>
      </form>
    </div>
  );
}

export default function CreateRoomPage() {
  return (
    <Suspense fallback={<FormCardSkeleton fields={4} />}>
      <CreateRoomPanel />
    </Suspense>
  );
}
