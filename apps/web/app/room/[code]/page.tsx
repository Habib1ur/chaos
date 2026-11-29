'use client';

import { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  Check,
  Copy,
  Crown,
  LogOut,
  Play,
  QrCode,
  Settings2,
  Shield,
  Trash2,
  Users,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { CONTENT_INTENSITIES, GAME_CATALOG, type ContentIntensity, type GameId } from '@chaos/shared';
import { getChaosSocket } from '@/lib/socket';
import { useChaosStore } from '@/stores/useChaosStore';
import { useToastStore } from '@/components/shared/Toast';
import { ConfirmationDialog } from '@/components/shared/ConfirmationDialog';
import { GameArtwork } from '@/components/shared/GameArtwork';
import { AvatarBadge } from '@/components/shared/AvatarBadge';
import { RoomChat } from '@/components/room/RoomChat';
import { FloatingReactions } from '@/components/room/FloatingReactions';
import { QrInviteModal } from '@/components/room/QrInviteModal';
import { ResultsView } from '@/components/room/ResultsView';
import { TruthDareView } from '@/components/games/TruthDareView';
import { KingsGameView } from '@/components/games/KingsGameView';
import { WhoSaidThatView } from '@/components/games/WhoSaidThatView';
import { PartyGameView } from '@/components/games/PartyGameView';

export default function RoomPage() {
  const params = useParams<{ code: string }>();
  const router = useRouter();
  const code = (params.code || '').toUpperCase();
  const toast = useToastStore((s) => s.push);

  const {
    room,
    playerId,
    gameState,
    kingsPrivate,
    results,
    soundEnabled,
    setSession,
    setRoom,
    setGameState,
    setKingsPrivate,
    setResults,
    addChatMessage,
    addReaction,
    toggleSound,
    clearRoom,
  } = useChaosStore();

  const [copied, setCopied] = useState(false);
  const [qrOpen, setQrOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reconnecting, setReconnecting] = useState(false);
  const [socketConnected, setSocketConnected] = useState(true);
  const [confirmAction, setConfirmAction] = useState<{
    title: string;
    description: string;
    confirmLabel: string;
    onConfirm: () => void;
  } | null>(null);

  useEffect(() => {
    const socket = getChaosSocket();
    setSocketConnected(socket.connected);

    const attemptReconnect = () => {
      setSocketConnected(true);
      if (!code) return;
      const savedRaw = sessionStorage.getItem(`chaos_room_${code}`);
      if (!savedRaw) return;
      try {
        const saved = JSON.parse(savedRaw) as { playerId: string; sessionToken: string };
        if (!room) setReconnecting(true);
        socket.emit(
          'player:reconnect',
          { roomCode: code, sessionToken: saved.sessionToken },
          (res) => {
            setReconnecting(false);
            if (res.ok && res.data) {
              setSession({
                room: res.data.room,
                playerId: res.data.playerId,
                sessionToken: saved.sessionToken,
              });
              if (res.data.gameState) setGameState(res.data.gameState);
              if (res.data.kingsPrivate) setKingsPrivate(res.data.kingsPrivate);
            } else {
              sessionStorage.removeItem(`chaos_room_${code}`);
              clearRoom();
            }
          }
        );
      } catch {
        setReconnecting(false);
      }
    };

    const onDisconnect = () => setSocketConnected(false);
    const onRoomUpdated = (updated: typeof room) => {
      if (updated) setRoom(updated);
    };
    const onPlayerJoined = (p: { nickname: string }) => {
      toast(`${p.nickname} joined the room`, 'success');
    };
    const onGameStarted = (state: typeof gameState) => {
      setResults(null);
      setGameState(state);
    };
    const onGameUpdated = (state: typeof gameState) => {
      setGameState(state);
    };
    const onKingsPrivate = (priv: typeof kingsPrivate) => {
      setKingsPrivate(priv);
    };
    const onGameResults = (summary: typeof results) => {
      setResults(summary);
    };
    const onChatMessage = (msg: Parameters<typeof addChatMessage>[0]) => {
      addChatMessage(msg);
    };
    const onReaction = (rx: Parameters<typeof addReaction>[0]) => {
      addReaction(rx);
    };
    const onKicked = () => {
      toast('Removed from room by host.', 'error');
      clearRoom();
      router.push('/room/join');
    };

    socket.on('connect', attemptReconnect);
    socket.on('disconnect', onDisconnect);
    socket.on('room:updated', onRoomUpdated);
    socket.on('room:player:joined', onPlayerJoined);
    socket.on('game:started', onGameStarted);
    socket.on('game:updated', onGameUpdated);
    socket.on('game:kings:private', onKingsPrivate);
    socket.on('game:results', onGameResults);
    socket.on('chat:message', onChatMessage);
    socket.on('reaction:received', onReaction);
    socket.on('room:kicked', onKicked);

    if (!room && socket.connected) {
      attemptReconnect();
    }

    return () => {
      socket.off('connect', attemptReconnect);
      socket.off('disconnect', onDisconnect);
      socket.off('room:updated', onRoomUpdated);
      socket.off('room:player:joined', onPlayerJoined);
      socket.off('game:started', onGameStarted);
      socket.off('game:updated', onGameUpdated);
      socket.off('game:kings:private', onKingsPrivate);
      socket.off('game:results', onGameResults);
      socket.off('chat:message', onChatMessage);
      socket.off('reaction:received', onReaction);
      socket.off('room:kicked', onKicked);
    };
  }, [code]);

  const copyInviteLink = async () => {
    const url = `${window.location.origin}/room/join?code=${code}`;
    await navigator.clipboard.writeText(url);
    setCopied(true);
    toast('Invite link copied!', 'success');
    setTimeout(() => setCopied(false), 2000);
  };

  const leaveRoom = () => {
    const socket = getChaosSocket();
    socket.emit('room:leave', () => {
      clearRoom();
      router.push('/');
    });
  };

  if (reconnecting) {
    return (
      <div className="max-w-md mx-auto p-10 text-center">
        <div className="arcade-card p-8 space-y-2">
          <p className="font-display font-bold text-lg text-arcade-text">
            Chaos interrupted. Reconnecting...
          </p>
          <p className="text-sm text-arcade-text-secondary">
            Restoring room <span className="font-mono text-arcade-orange">{code}</span>.
          </p>
        </div>
      </div>
    );
  }

  if (!room || !playerId) {
    return (
      <div className="max-w-md mx-auto p-8 text-center">
        <div className="arcade-card p-8 space-y-4">
          <span className="font-mono text-xs font-bold text-arcade-purple uppercase">
            Room {code}
          </span>
          <h1 className="font-display text-2xl font-bold text-arcade-text">Ready to Join?</h1>
          <p className="text-sm text-arcade-text-secondary">
            Enter your nickname to step into the lobby.
          </p>
          <Link href={`/room/join?code=${code}`} className="arcade-btn-primary w-full">
            Join Room {code}
          </Link>
        </div>
      </div>
    );
  }

  const isHost = room.hostId === playerId;
  const me = room.players.find((p) => p.id === playerId);
  const selectedGameMeta = GAME_CATALOG.find((g) => g.id === room.selectedGame);
  const socket = getChaosSocket();

  const startGame = () => {
    setError(null);
    socket.emit('game:start', (res) => {
      if (!res?.ok) setError(res?.error || 'Unable to start game.');
    });
  };

  return (
    <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-10 py-6 space-y-6">
      {/* Zone 1: Room Header */}
      <div className="arcade-card p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="font-display font-bold text-xl sm:text-2xl text-arcade-text">
              {room.name}
            </h1>
            <button
              type="button"
              onClick={copyInviteLink}
              title="Click to copy invite link"
              className="font-mono text-lg sm:text-2xl font-extrabold tracking-[0.2em] px-4 py-1.5 rounded-btn bg-arcade-bg-secondary text-arcade-orange border border-arcade-orange/40 hover:border-arcade-orange transition-colors"
            >
              {room.code}
            </button>
          </div>
          <p className="text-xs sm:text-sm text-arcade-text-secondary flex flex-wrap items-center gap-2">
            <span>
              {selectedGameMeta?.name} · {room.players.length}/{room.settings.maxPlayers} players
            </span>
            <span
              className={`inline-flex items-center gap-1.5 font-mono text-[11px] font-bold px-2.5 py-0.5 rounded bg-arcade-bg-secondary border border-arcade-border ${
                socketConnected ? 'text-arcade-lime' : 'text-arcade-warning'
              }`}
            >
              <span
                className={`w-2 h-2 rounded-full ${
                  socketConnected ? 'bg-arcade-lime' : 'bg-arcade-warning animate-pulse'
                }`}
              />
              {socketConnected ? 'LIVE' : 'RECONNECTING'}
            </span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={copyInviteLink} className="arcade-btn-secondary text-xs px-3 py-2">
            {copied ? <Check className="w-4 h-4 text-arcade-lime" /> : <Copy className="w-4 h-4" />}
            <span>{copied ? 'Copied!' : 'Invite'}</span>
          </button>

          <button
            type="button"
            onClick={() => setQrOpen(true)}
            aria-label="Show QR invite code"
            className="arcade-btn-secondary text-xs px-3 py-2"
          >
            <QrCode className="w-4 h-4" />
            <span className="hidden sm:inline">QR</span>
          </button>

          <button
            type="button"
            onClick={toggleSound}
            aria-label="Toggle sound effects"
            className="w-11 h-11 rounded-btn bg-arcade-surface-secondary border border-arcade-border flex items-center justify-center text-arcade-text-secondary hover:text-arcade-text"
          >
            {soundEnabled ? <Volume2 className="w-4 h-4 text-arcade-lime" /> : <VolumeX className="w-4 h-4" />}
          </button>

          {isHost && room.status === 'playing' && (
            <button
              type="button"
              onClick={() =>
                setConfirmAction({
                  title: 'End Current Game?',
                  description: 'All players will return to the room lobby.',
                  confirmLabel: 'End Game',
                  onConfirm: () => {
                    socket.emit('game:end');
                    setConfirmAction(null);
                  },
                })
              }
              className="arcade-btn-secondary text-xs px-3 py-2 text-arcade-error"
            >
              End Game
            </button>
          )}

          <button
            type="button"
            onClick={leaveRoom}
            className="arcade-btn-secondary text-xs px-3 py-2"
          >
            <LogOut className="w-4 h-4" />
            <span>Leave</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="p-3.5 rounded-btn bg-arcade-error/15 border border-arcade-error/40 text-arcade-error text-sm font-medium">
          {error}
        </div>
      )}

      {/* Main Layout */}
      <div className="grid lg:grid-cols-12 gap-6 items-start">
        {/* Zone 2: Main Stage / Lobby Arena */}
        <div className="lg:col-span-8 flex flex-col gap-6">
          {room.status === 'results' && results ? (
            <ResultsView results={results} isHost={isHost} />
          ) : room.status === 'playing' && gameState ? (
            <>
              {gameState.gameId === 'truth-dare' && (
                <TruthDareView room={room} state={gameState} playerId={playerId} />
              )}
              {gameState.gameId === 'kings-game' && (
                <KingsGameView
                  room={room}
                  state={gameState}
                  privateState={kingsPrivate}
                  playerId={playerId}
                />
              )}
              {gameState.gameId === 'who-said-that' && (
                <WhoSaidThatView room={room} state={gameState} playerId={playerId} />
              )}
              {gameState.gameId !== 'truth-dare' &&
                gameState.gameId !== 'kings-game' &&
                gameState.gameId !== 'who-said-that' && (
                  <PartyGameView room={room} state={gameState} playerId={playerId} />
                )}
            </>
          ) : (
            /* Lobby Waiting Room */
            <div className="arcade-card overflow-hidden">
              {selectedGameMeta && <GameArtwork gameId={selectedGameMeta.id} />}

              <div className="p-6 sm:p-8 space-y-6">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div>
                    <span className="font-mono text-xs font-bold uppercase tracking-wider text-arcade-lime">
                      Selected Game · Lobby
                    </span>
                    <h2 className="font-display text-2xl font-bold text-arcade-text mt-0.5">
                      {selectedGameMeta?.name}
                    </h2>
                    <p className="text-sm text-arcade-text-secondary mt-1">
                      {selectedGameMeta?.description}
                    </p>
                  </div>
                  {!isHost && (
                    <button
                      type="button"
                      onClick={() => socket.emit('room:ready', { isReady: !me?.isReady })}
                      className={me?.isReady ? 'arcade-btn-secondary' : 'arcade-btn-primary'}
                    >
                      {me?.isReady ? 'Ready ✓' : 'Mark Ready'}
                    </button>
                  )}
                </div>

                {/* Host Controls */}
                {isHost && (
                  <div className="p-5 rounded-card bg-arcade-bg-secondary border border-arcade-border space-y-4">
                    <div className="flex items-center gap-2 text-sm font-display font-bold text-arcade-text">
                      <Settings2 className="w-4 h-4 text-arcade-orange" />
                      <span>Host Game &amp; Room Controls</span>
                    </div>

                    <div className="grid sm:grid-cols-2 gap-3">
                      <div>
                        <label htmlFor="lobby-game" className="block text-xs font-semibold mb-1">
                          Selected Game
                        </label>
                        <select
                          id="lobby-game"
                          name="selectedGame"
                          value={room.selectedGame}
                          onChange={(e) =>
                            socket.emit('game:select', { gameId: e.target.value as GameId })
                          }
                          className="arcade-input w-full text-sm"
                        >
                          {GAME_CATALOG.map((g) => (
                            <option key={g.id} value={g.id}>
                              {g.name}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label htmlFor="lobby-intensity" className="block text-xs font-semibold mb-1">
                          Intensity
                        </label>
                        <select
                          id="lobby-intensity"
                          name="intensity"
                          value={room.settings.intensity}
                          onChange={(e) =>
                            socket.emit('room:settings:update', {
                              intensity: e.target.value as ContentIntensity,
                            })
                          }
                          className="arcade-input w-full text-sm capitalize"
                        >
                          {CONTENT_INTENSITIES.map((i) => (
                            <option key={i} value={i}>
                              {i}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label htmlFor="lobby-timer" className="block text-xs font-semibold mb-1">
                          Round Timer
                        </label>
                        <select
                          id="lobby-timer"
                          name="timerSeconds"
                          value={room.settings.timerSeconds}
                          onChange={(e) =>
                            socket.emit('room:settings:update', {
                              timerSeconds: Number(e.target.value),
                            })
                          }
                          className="arcade-input w-full text-sm"
                        >
                          <option value={0}>No Timer (Untimed)</option>
                          <option value={15}>15 seconds</option>
                          <option value={30}>30 seconds</option>
                          <option value={45}>45 seconds</option>
                          <option value={60}>60 seconds</option>
                          <option value={90}>90 seconds</option>
                        </select>
                      </div>

                      {room.selectedGame === 'who-said-that' && (
                        <>
                          <div>
                            <label htmlFor="lobby-anon-mode" className="block text-xs font-semibold mb-1">
                              Who Said That? Mode
                            </label>
                            <select
                              id="lobby-anon-mode"
                              name="anonymousMode"
                              value={room.settings.anonymousMode ?? 'classic'}
                              onChange={(e) =>
                                socket.emit('room:settings:update', {
                                  anonymousMode: e.target.value as 'classic' | 'spotlight',
                                })
                              }
                              className="arcade-input w-full text-sm"
                            >
                              <option value="classic">Everyone Submits (Classic)</option>
                              <option value="spotlight">Spotlight (1 Stays, Others Msg)</option>
                            </select>
                          </div>

                          <div>
                            <label htmlFor="lobby-anon-msgs" className="block text-xs font-semibold mb-1">
                              Anonymous Msgs / Player
                            </label>
                            <select
                              id="lobby-anon-msgs"
                              name="anonymousMessagesPerPlayer"
                              value={room.settings.anonymousMessagesPerPlayer ?? 2}
                              onChange={(e) =>
                                socket.emit('room:settings:update', {
                                  anonymousMessagesPerPlayer: Number(e.target.value),
                                })
                              }
                              className="arcade-input w-full text-sm"
                            >
                              <option value={1}>1 message</option>
                              <option value={2}>2 messages</option>
                              <option value={3}>3 messages</option>
                              <option value={5}>5 messages</option>
                            </select>
                          </div>
                        </>
                      )}
                    </div>

                    <div className="flex flex-wrap gap-4 text-xs font-medium text-arcade-text-secondary">
                      <label className="inline-flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={room.settings.allowPlayerSubmissions}
                          onChange={(e) =>
                            socket.emit('room:settings:update', {
                              allowPlayerSubmissions: e.target.checked,
                            })
                          }
                          className="accent-arcade-orange"
                        />
                        Allow player submissions
                      </label>
                      {room.selectedGame === 'who-said-that' && (
                        <label className="inline-flex items-center gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={room.settings.revealAuthorsInAnonymous}
                            onChange={(e) =>
                              socket.emit('room:settings:update', {
                                revealAuthorsInAnonymous: e.target.checked,
                              })
                            }
                            className="accent-arcade-orange"
                          />
                          Reveal authors in Who Said That?
                        </label>
                      )}
                      <label className="inline-flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={room.settings.isLocked}
                          onChange={(e) =>
                            socket.emit('room:settings:update', { isLocked: e.target.checked })
                          }
                          className="accent-arcade-orange"
                        />
                        Lock room
                      </label>
                    </div>

                    <button
                      type="button"
                      onClick={startGame}
                      disabled={!socketConnected}
                      className="arcade-btn-primary w-full py-3.5"
                    >
                      <Play className="w-5 h-5" />
                      <span>
                        {room.players.length < (selectedGameMeta?.minPlayers ?? 2)
                          ? `Need at least ${selectedGameMeta?.minPlayers ?? 2} players to start`
                          : `Start ${selectedGameMeta?.name}`}
                      </span>
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Zone 3: Sticky Right Sidebar (Players & Fixed-Height Chat) */}
        <div className="lg:col-span-4 flex flex-col gap-4 lg:sticky lg:top-20 lg:h-[calc(100vh-6.5rem)]">
          <div className="arcade-card p-4 space-y-3 shrink-0">
            <div className="flex items-center justify-between">
              <h3 className="font-display font-bold text-sm text-arcade-text flex items-center gap-2">
                <Users className="w-4 h-4 text-arcade-orange" />
                <span>Players ({room.players.length})</span>
              </h3>
            </div>

            <div className="space-y-2 max-h-48 overflow-y-auto">
              {room.players.map((p) => (
                <div
                  key={p.id}
                  className="flex items-center justify-between gap-2 p-2 rounded-btn bg-arcade-bg-secondary border border-arcade-divider"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <AvatarBadge avatarId={p.avatarId} size="sm" presence={p.presence} />
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-arcade-text truncate flex items-center gap-1">
                        {p.nickname}
                        {p.id === playerId && (
                          <span className="text-xs text-arcade-text-muted">(You)</span>
                        )}
                      </p>
                      <div className="flex items-center gap-2 text-[11px] font-mono text-arcade-text-secondary">
                        {p.isHost && (
                          <span className="inline-flex items-center gap-0.5 text-arcade-orange font-bold">
                            <Crown className="w-3 h-3" /> HOST
                          </span>
                        )}
                        {room.settings.enableScoring && <span>{p.score} pts</span>}
                      </div>
                    </div>
                  </div>

                  {isHost && p.id !== playerId && (
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        title="Make Host"
                        aria-label={`Transfer host to ${p.nickname}`}
                        onClick={() =>
                          setConfirmAction({
                            title: `Transfer Host to ${p.nickname}?`,
                            description: 'They will take over game and room controls.',
                            confirmLabel: 'Transfer Host',
                            onConfirm: () => {
                              socket.emit('room:host:transfer', { targetPlayerId: p.id });
                              setConfirmAction(null);
                            },
                          })
                        }
                        className="p-1.5 rounded-lg hover:bg-arcade-surface-hover text-arcade-text-muted hover:text-arcade-purple"
                      >
                        <Shield className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        title="Kick Player"
                        aria-label={`Remove ${p.nickname}`}
                        onClick={() =>
                          setConfirmAction({
                            title: `Remove ${p.nickname}?`,
                            description: 'They will be disconnected from this room.',
                            confirmLabel: 'Remove Player',
                            onConfirm: () => {
                              socket.emit('room:kick', { targetPlayerId: p.id });
                              setConfirmAction(null);
                            },
                          })
                        }
                        className="p-1.5 rounded-lg hover:bg-arcade-surface-hover text-arcade-text-muted hover:text-arcade-error"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>

          <RoomChat enabled={room.settings.enableChat} />
        </div>
      </div>

      <FloatingReactions />
      <QrInviteModal code={room.code} open={qrOpen} onClose={() => setQrOpen(false)} />
      <ConfirmationDialog
        open={Boolean(confirmAction)}
        title={confirmAction?.title ?? ''}
        description={confirmAction?.description ?? ''}
        confirmLabel={confirmAction?.confirmLabel ?? 'Confirm'}
        onConfirm={() => confirmAction?.onConfirm()}
        onCancel={() => setConfirmAction(null)}
      />
    </div>
  );
}
