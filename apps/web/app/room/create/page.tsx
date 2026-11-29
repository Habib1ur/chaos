'use client';

import { Suspense, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { ArrowLeft, ArrowRight, ChevronDown, Shuffle, Sparkles, Users } from 'lucide-react';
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
import { AvatarBadge } from '@/components/shared/AvatarBadge';
import { GameArtwork } from '@/components/shared/GameArtwork';

function CreateRoomWizard() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialGame = (searchParams.get('game') as GameId) || 'truth-dare';
  const validInitialGame = GAME_IDS.includes(initialGame) ? initialGame : 'truth-dare';

  const setSession = useChaosStore((s) => s.setSession);

  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [nickname, setNickname] = useState('');
  const [avatarId, setAvatarId] = useState<string>('fox');
  const [roomName, setRoomName] = useState('Chaos Party');
  const [selectedGame, setSelectedGame] = useState<GameId>(validInitialGame);
  const [visibility, setVisibility] = useState<RoomVisibility>('private');
  const [maxPlayers, setMaxPlayers] = useState(12);
  const [intensity, setIntensity] = useState<ContentIntensity>('medium');
  const [timerSeconds, setTimerSeconds] = useState(45);
  const [anonymousMode, setAnonymousMode] = useState<'classic' | 'spotlight'>('classic');
  const [anonymousMessagesPerPlayer, setAnonymousMessagesPerPlayer] = useState(2);
  const [password, setPassword] = useState('');
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const randomizeAvatar = () => {
    const pick = AVATAR_PRESETS[Math.floor(Math.random() * AVATAR_PRESETS.length)];
    setAvatarId(pick.id);
  };

  const nextStep = () => {
    setError(null);
    if (step === 1) {
      if (nickname.trim().length < 2) {
        setError('Please enter a nickname (at least 2 characters).');
        return;
      }
      setStep(2);
    } else if (step === 2) {
      if (roomName.trim().length < 2) {
        setError('Room name must be at least 2 characters.');
        return;
      }
      setStep(3);
    }
  };

  const handleCreate = () => {
    if (loading) return;
    setError(null);
    setLoading(true);
    const socket = getChaosSocket();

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
    <div className="max-w-3xl mx-auto px-4 sm:px-6 py-8 sm:py-12">
      <div className="arcade-card p-6 sm:p-8 space-y-6">
        {/* Header & Progress */}
        <div className="flex items-start justify-between gap-4">
          <div>
            <span className="font-mono text-xs font-bold uppercase tracking-wider text-arcade-orange">
              {step === 1
                ? 'Step 01 · Player Identity'
                : step === 2
                  ? 'Step 02 · Room Settings'
                  : 'Step 03 · Game Selection'}
            </span>
            <h1 className="page-title font-bold text-arcade-text mt-1">Create Your Room</h1>
          </div>
          <span className="font-mono text-sm font-bold px-3 py-1.5 rounded-btn bg-arcade-surface-secondary border border-arcade-border text-arcade-text-secondary shrink-0">
            0{step} / 03
          </span>
        </div>

        {/* Step Bar */}
        <div className="grid grid-cols-3 gap-2">
          {[1, 2, 3].map((s) => (
            <div
              key={s}
              className={`h-1.5 rounded-full transition-colors ${
                s <= step ? 'bg-arcade-orange' : 'bg-arcade-surface-secondary'
              }`}
            />
          ))}
        </div>

        {/* STEP 1: PLAYER IDENTITY */}
        {step === 1 && (
          <div className="space-y-6">
            <div className="flex items-center gap-4 p-4 rounded-card bg-arcade-bg-secondary border border-arcade-border">
              <AvatarBadge avatarId={avatarId} size="lg" presence="online" />
              <div className="flex-1 min-w-0">
                <p className="font-display font-bold text-lg text-arcade-text truncate">
                  {nickname.trim() || 'Mystery Player'}
                </p>
                <p className="text-xs text-arcade-text-secondary">Room Host Preview</p>
              </div>
              <button
                type="button"
                onClick={randomizeAvatar}
                className="arcade-btn-secondary text-xs px-3 py-2 shrink-0"
              >
                <Shuffle className="w-3.5 h-3.5 text-arcade-purple" />
                <span>Random</span>
              </button>
            </div>

            <div>
              <label htmlFor="create-nickname" className="block text-sm font-semibold mb-1.5">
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
                placeholder="e.g. Alex"
                className="arcade-input w-full"
              />
            </div>

            <div>
              <span className="block text-sm font-semibold mb-2">Pick Your Avatar</span>
              <div className="grid grid-cols-6 sm:grid-cols-12 gap-2">
                {AVATAR_PRESETS.map((a) => (
                  <button
                    key={a.id}
                    type="button"
                    onClick={() => setAvatarId(a.id)}
                    title={a.label}
                    aria-label={a.label}
                    className={`h-11 rounded-btn flex items-center justify-center text-xl transition-all ${
                      avatarId === a.id
                        ? 'ring-2 ring-arcade-orange bg-arcade-surface-hover scale-105'
                        : 'bg-arcade-bg-secondary border border-arcade-border hover:border-white/20'
                    }`}
                  >
                    {a.emoji}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* STEP 2: ROOM SETTINGS */}
        {step === 2 && (
          <div className="space-y-5">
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

            <div className="grid sm:grid-cols-3 gap-4">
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

              <div>
                <label htmlFor="create-timer" className="block text-sm font-semibold mb-1.5">
                  Round Timer
                </label>
                <select
                  id="create-timer"
                  name="timerSeconds"
                  value={timerSeconds}
                  onChange={(e) => setTimerSeconds(Number(e.target.value))}
                  className="arcade-input w-full"
                >
                  <option value={0}>No Timer</option>
                  <option value={15}>15 seconds</option>
                  <option value={30}>30 seconds</option>
                  <option value={45}>45 seconds</option>
                  <option value={60}>60 seconds</option>
                  <option value={90}>90 seconds</option>
                </select>
              </div>
            </div>

            <div>
              <label htmlFor="create-max-players" className="block text-sm font-semibold mb-1.5">
                Max Players ({maxPlayers})
              </label>
              <div className="flex items-center gap-3 min-h-[44px] px-3 rounded-btn bg-arcade-bg-secondary border border-arcade-border">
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

            {/* Collapsible Advanced Settings */}
            <div className="rounded-btn border border-arcade-border bg-arcade-bg-secondary overflow-hidden">
              <button
                type="button"
                onClick={() => setShowAdvanced((v) => !v)}
                className="w-full px-4 py-3 flex items-center justify-between text-sm font-semibold text-arcade-text-secondary hover:text-arcade-text"
              >
                <span>Advanced Room Options (Password &amp; Who Said That?)</span>
                <ChevronDown
                  className={`w-4 h-4 transition-transform ${showAdvanced ? 'rotate-180' : ''}`}
                />
              </button>

              {showAdvanced && (
                <div className="p-4 pt-2 border-t border-arcade-divider space-y-4">
                  <div>
                    <label htmlFor="create-password" className="block text-xs font-semibold mb-1.5">
                      Room Password <span className="text-arcade-text-muted">(optional)</span>
                    </label>
                    <input
                      id="create-password"
                      name="roomPassword"
                      type="password"
                      autoComplete="new-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Leave blank for no password"
                      className="arcade-input w-full"
                    />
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
          </div>
        )}

        {/* STEP 3: GAME SELECTION */}
        {step === 3 && (
          <div className="space-y-4">
            <p className="text-sm text-arcade-text-secondary">
              Choose your starting game. You can switch games anytime inside the lobby.
            </p>
            <div className="grid sm:grid-cols-2 gap-3 max-h-[420px] overflow-y-auto pr-1">
              {GAME_CATALOG.map((g) => {
                const active = selectedGame === g.id;
                return (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => setSelectedGame(g.id)}
                    className={`rounded-card border text-left overflow-hidden transition-all ${
                      active
                        ? 'border-arcade-orange ring-2 ring-arcade-orange/40 bg-arcade-surface-secondary'
                        : 'border-arcade-border bg-arcade-bg-secondary hover:border-white/20'
                    }`}
                  >
                    <GameArtwork gameId={g.id} />
                    <div className="p-3.5 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-display font-bold text-sm text-arcade-text">
                          {g.name}
                        </span>
                        <span className="font-mono text-[11px] text-arcade-text-muted">
                          {g.minPlayers}–{g.maxPlayers}p
                        </span>
                      </div>
                      <p className="text-xs text-arcade-text-secondary line-clamp-2">{g.tagline}</p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {error && (
          <p className="text-sm text-arcade-error font-medium" role="alert">
            {error}
          </p>
        )}

        {/* Wizard Controls */}
        <div className="flex items-center justify-between gap-3 pt-2 border-t border-arcade-divider">
          {step > 1 ? (
            <button
              type="button"
              onClick={() => setStep((s) => (s === 3 ? 2 : 1))}
              className="arcade-btn-secondary"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Back</span>
            </button>
          ) : (
            <div />
          )}

          {step < 3 ? (
            <button type="button" onClick={nextStep} className="arcade-btn-primary">
              <span>Continue</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          ) : (
            <button
              type="button"
              onClick={handleCreate}
              disabled={loading}
              className="arcade-btn-primary"
            >
              <Sparkles className="w-4 h-4" />
              <span>{loading ? 'Creating Room...' : 'CREATE MY CHAOS ROOM'}</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

export default function CreateRoomPage() {
  return (
    <Suspense fallback={<div className="max-w-3xl mx-auto p-8 text-arcade-text-secondary">Loading...</div>}>
      <CreateRoomWizard />
    </Suspense>
  );
}
