'use client';

import { useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { motion } from 'framer-motion';
import {
  Ban,
  Bot,
  Check,
  Copy,
  Crown,
  Gamepad2,
  Headphones,
  LogOut,
  MessageSquare,
  Mic,
  Play,
  QrCode,
  Settings2,
  Shield,
  Trash2,
  UserPlus,
  Users,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  CONTENT_INTENSITIES,
  GAME_CATALOG,
  MEMORY_DECK_THEMES,
  REACTION_EMOJIS,
  detectWinFromGameState,
  detectWinFromResults,
  type ContentIntensity,
  type DoodlPrivateState,
  type GameId,
  type UnoPrivateState,
} from '@chaos/shared';
import {
  forceCycleChaosSocket,
  getChaosSocket,
  resumeChaosSocket,
} from '@/lib/socket';
import {
  announceArenaEntry,
  announceWinner,
  clearAnnouncer,
  primeAnnouncer,
} from '@/lib/announcer';
import { useChaosStore } from '@/stores/useChaosStore';
import { useRoomWakeLock } from '@/lib/wakeLock';
import { useVoiceStore } from '@/stores/useVoiceStore';
import { useToastStore } from '@/components/shared/Toast';
import { ConfirmationDialog } from '@/components/shared/ConfirmationDialog';
import { AppDeepLinkLauncher } from '@/components/shared/AppDeepLinkLauncher';
import { VoiceAvatarBadge } from '@/components/shared/AvatarBadge';
import { RoomChat } from '@/components/room/RoomChat';
import { FloatingReactions } from '@/components/room/FloatingReactions';
import { LobbyGameSwitcher } from '@/components/room/LobbyGameSwitcher';
import { VoiceProvider, useVoice } from '@/components/voice/VoiceProvider';
import { HostVoiceModButton, VoiceFloatingBar } from '@/components/voice/VoiceFloatingBar';
import {
  ArcadeSpinner,
  GameStageSkeleton,
  LobbySettingsSkeleton,
  ModalLoadingSkeleton,
} from '@/components/shared/ArcadeLoading';

const LaunchCountdownOverlay = dynamic(
  () => import('@/components/room/LaunchCountdownOverlay').then((m) => m.LaunchCountdownOverlay),
  { ssr: false }
);
const VictoryCelebration = dynamic(
  () => import('@/components/shared/VictoryCelebration').then((m) => m.VictoryCelebration),
  { ssr: false }
);
const QrInviteModal = dynamic(
  () => import('@/components/room/QrInviteModal').then((m) => m.QrInviteModal),
  { ssr: false, loading: () => <ModalLoadingSkeleton label="Loading QR code..." /> }
);
const InviteFriendsModal = dynamic(
  () => import('@/components/room/InviteFriendsModal').then((m) => m.InviteFriendsModal),
  { ssr: false, loading: () => <ModalLoadingSkeleton label="Loading friends..." /> }
);
const ResultsView = dynamic(
  () => import('@/components/room/ResultsView').then((m) => m.ResultsView),
  { ssr: false, loading: () => <GameStageSkeleton label="Loading results..." /> }
);
const TruthDareView = dynamic(
  () => import('@/components/games/TruthDareView').then((m) => m.TruthDareView),
  { ssr: false, loading: () => <GameStageSkeleton label="Loading Truth or Dare..." /> }
);
const TicTacToeView = dynamic(
  () =>
    import('@/components/games/tic-tac-toe/TicTacToeView').then((m) => m.TicTacToeView),
  { ssr: false, loading: () => <GameStageSkeleton label="Loading Tic Tac Toe..." /> }
);
const DotsAndBoxesView = dynamic(
  () =>
    import('@/components/games/dots-and-boxes/DotsAndBoxesView').then(
      (m) => m.DotsAndBoxesView
    ),
  { ssr: false, loading: () => <GameStageSkeleton label="Loading Dots & Boxes..." /> }
);
const ChessView = dynamic(
  () => import('@/components/games/chess/ChessView').then((m) => m.ChessView),
  { ssr: false, loading: () => <GameStageSkeleton label="Loading Chess..." /> }
);
const RpsView = dynamic(
  () => import('@/components/games/rock-paper-scissors/RpsView').then((m) => m.RpsView),
  { ssr: false, loading: () => <GameStageSkeleton label="Loading Rock Paper Scissors..." /> }
);
const MemoryView = dynamic(
  () => import('@/components/games/memory-match/MemoryView').then((m) => m.MemoryView),
  { ssr: false, loading: () => <GameStageSkeleton label="Loading Memory Match..." /> }
);
const Connect4View = dynamic(
  () => import('@/components/games/connect-4/Connect4View').then((m) => m.Connect4View),
  { ssr: false, loading: () => <GameStageSkeleton label="Loading Connect 4..." /> }
);
const HangmanView = dynamic(
  () => import('@/components/games/hangman/HangmanView').then((m) => m.HangmanView),
  { ssr: false, loading: () => <GameStageSkeleton label="Loading Hangman..." /> }
);
const BattleshipView = dynamic(
  () => import('@/components/games/battleship/BattleshipView').then((m) => m.BattleshipView),
  { ssr: false, loading: () => <GameStageSkeleton label="Loading Battleship..." /> }
);
const CheckersView = dynamic(
  () => import('@/components/games/checkers/CheckersView').then((m) => m.CheckersView),
  { ssr: false, loading: () => <GameStageSkeleton label="Loading Checkers..." /> }
);
const KingsGameView = dynamic(
  () => import('@/components/games/KingsGameView').then((m) => m.KingsGameView),
  { ssr: false, loading: () => <GameStageSkeleton label="Loading King's Game..." /> }
);
const WhoSaidThatView = dynamic(
  () => import('@/components/games/WhoSaidThatView').then((m) => m.WhoSaidThatView),
  { ssr: false, loading: () => <GameStageSkeleton label="Loading Who Said That?..." /> }
);
const PartyGameView = dynamic(
  () => import('@/components/games/PartyGameView').then((m) => m.PartyGameView),
  { ssr: false, loading: () => <GameStageSkeleton label="Loading game arena..." /> }
);
const ImposterView = dynamic(
  () => import('@/components/games/imposter/ImposterView').then((m) => m.ImposterView),
  { ssr: false, loading: () => <GameStageSkeleton label="Loading Imposter..." /> }
);
const LudoView = dynamic(
  () => import('@/components/games/ludo/LudoView').then((m) => m.LudoView),
  { ssr: false, loading: () => <GameStageSkeleton label="Loading Ludo..." /> }
);
const DoodlView = dynamic(
  () => import('@/components/games/doodl/DoodlView').then((m) => m.DoodlView),
  { ssr: false, loading: () => <GameStageSkeleton label="Loading Doodl..." /> }
);
const DoodlLobbySettings = dynamic(
  () =>
    import('@/components/games/doodl/DoodlLobbySettings').then(
      (m) => m.DoodlLobbySettings
    ),
  { ssr: false, loading: () => <LobbySettingsSkeleton /> }
);
const UnoView = dynamic(
  () => import('@/components/games/uno/UnoView').then((m) => m.UnoView),
  { ssr: false, loading: () => <GameStageSkeleton label="Loading UNO..." /> }
);
const UnoLobbySettings = dynamic(
  () =>
    import('@/components/games/uno/UnoLobbySettings').then(
      (m) => m.UnoLobbySettings
    ),
  { ssr: false, loading: () => <LobbySettingsSkeleton /> }
);
const ImposterLobbySettings = dynamic(
  () =>
    import('@/components/games/imposter/ImposterLobbySettings').then(
      (m) => m.ImposterLobbySettings
    ),
  { ssr: false, loading: () => <LobbySettingsSkeleton /> }
);

function RoomVoiceButton() {
  const { joinVoice, leaveVoice } = useVoice();
  const status = useVoiceStore((s) => s.status);
  const participants = useVoiceStore((s) => s.participants);
  const isConnected = status === 'connected';
  const isConnecting = status === 'connecting' || status === 'reconnecting';

  return (
    <button
      type="button"
      onClick={() => (isConnected ? leaveVoice() : void joinVoice())}
      disabled={isConnecting}
      title={isConnected ? 'Leave voice chat' : 'Join voice chat'}
      className={`text-xs px-3 py-2 rounded-btn font-display font-bold border-2 inline-flex items-center gap-1.5 transition-all ${isConnected
        ? 'bg-arcade-lime/15 border-arcade-lime text-arcade-lime hover:bg-arcade-lime/25'
        : 'arcade-btn-secondary'
        }`}
    >
      {isConnected ? (
        <>
          <Headphones className="w-4 h-4" />
          <span>In Voice ({participants.length})</span>
        </>
      ) : (
        <>
          {isConnecting ? (
            <ArcadeSpinner size="sm" tone="current" decorative />
          ) : (
            <Mic className="w-4 h-4 text-arcade-lime" />
          )}
          <span>
            {isConnecting
              ? 'Joining...'
              : participants.length > 0
                ? `Join Voice (${participants.length})`
                : 'Join Voice'}
          </span>
          {participants.length > 0 && !isConnecting && (
            <span className="w-2 h-2 rounded-full bg-arcade-lime motion-safe:animate-pulse" />
          )}
        </>
      )}
    </button>
  );
}

export default function RoomPage() {
  const params = useParams<{ code: string }>();
  const router = useRouter();
  const code = (params.code || '').toUpperCase();
  const toast = useToastStore((s) => s.push);
  const voiceActive = useVoiceStore((s) => s.status !== 'disconnected');
  const voiceParticipants = useVoiceStore((s) => s.participants);

  const room = useChaosStore((s) => s.room);
  const playerId = useChaosStore((s) => s.playerId);
  const gameState = useChaosStore((s) => s.gameState);
  const kingsPrivate = useChaosStore((s) => s.kingsPrivate);
  const imposterPrivate = useChaosStore((s) => s.imposterPrivate);
  const results = useChaosStore((s) => s.results);
  const soundEnabled = useChaosStore((s) => s.soundEnabled);
  const setSession = useChaosStore((s) => s.setSession);
  const setRoom = useChaosStore((s) => s.setRoom);
  const setGameState = useChaosStore((s) => s.setGameState);
  const setKingsPrivate = useChaosStore((s) => s.setKingsPrivate);
  const setImposterPrivate = useChaosStore((s) => s.setImposterPrivate);
  const setResults = useChaosStore((s) => s.setResults);
  const addChatMessage = useChaosStore((s) => s.addChatMessage);
  const addReaction = useChaosStore((s) => s.addReaction);
  const toggleSound = useChaosStore((s) => s.toggleSound);
  const clearRoom = useChaosStore((s) => s.clearRoom);

  useRoomWakeLock(Boolean(room));

  const [copied, setCopied] = useState(false);
  const [doodlPrivate, setDoodlPrivate] = useState<DoodlPrivateState | null>(null);
  const [unoPrivate, setUnoPrivate] = useState<UnoPrivateState | null>(null);
  const [qrOpen, setQrOpen] = useState(false);
  const [inviteFriendsOpen, setInviteFriendsOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reconnecting, setReconnecting] = useState(false);
  const [socketConnected, setSocketConnected] = useState(true);
  const [startingGame, setStartingGame] = useState(false);
  const [leavingRoom, setLeavingRoom] = useState(false);
  const [addingBot, setAddingBot] = useState(false);
  const [togglingReady, setTogglingReady] = useState(false);
  const [mobileTab, setMobileTab] = useState<'stage' | 'chat' | 'players'>('stage');
  const [sidebarTab, setSidebarTab] = useState<'chat' | 'players'>('chat');
  const [unreadChat, setUnreadChat] = useState(0);
  const [launchSplash, setLaunchSplash] = useState(false);
  const [avatarBubbles, setAvatarBubbles] = useState<Record<string, { id: string; text: string }>>({});
  const mobileTabRef = useRef(mobileTab);
  mobileTabRef.current = mobileTab;
  const [confirmAction, setConfirmAction] = useState<{
    title: string;
    description: string;
    confirmLabel: string;
    onConfirm: () => void;
  } | null>(null);

  useEffect(() => {
    if (mobileTab === 'chat') {
      setUnreadChat(0);
    }
  }, [mobileTab]);

  useEffect(() => {
    const gameLabel = GAME_CATALOG.find((g) => g.id === room?.selectedGame)?.name;
    if (room?.code) {
      document.title = `Room ${room.code}${gameLabel ? ` · ${gameLabel}` : ''} | CHAOS`;
    } else if (code) {
      document.title = `Room ${code} | CHAOS`;
    }
    return () => {
      document.title = 'Game Room | CHAOS';
    };
  }, [room?.code, room?.selectedGame, code]);

  // Subscribe to chat/reactions without re-rendering RoomPage on every state slice change
  useEffect(() => {
    let prevChatLen = useChaosStore.getState().chatMessages.length;
    let prevRxLen = useChaosStore.getState().reactions.length;
    const bubbleTimers: number[] = [];
    const unsubscribe = useChaosStore.subscribe((state) => {
      if (state.chatMessages.length > prevChatLen) {
        const delta = state.chatMessages.length - prevChatLen;
        if (mobileTabRef.current !== 'chat') {
          setUnreadChat((c) => c + delta);
        }
        const latest = state.chatMessages[state.chatMessages.length - 1];
        if (latest?.type === 'user' && latest.senderId) {
          const sid = latest.senderId;
          setAvatarBubbles((prev) => ({
            ...prev,
            [sid]: { id: latest.id, text: latest.content },
          }));
          const t = window.setTimeout(() => {
            setAvatarBubbles((prev) => {
              if (prev[sid]?.id !== latest.id) return prev;
              const copy = { ...prev };
              delete copy[sid];
              return copy;
            });
          }, 4200);
          bubbleTimers.push(t);
        }
      }
      prevChatLen = state.chatMessages.length;

      if (state.reactions.length > prevRxLen) {
        const latest = state.reactions[state.reactions.length - 1];
        if (latest?.playerId) {
          const pid = latest.playerId;
          setAvatarBubbles((prev) => ({
            ...prev,
            [pid]: { id: latest.id, text: latest.emoji },
          }));
          const t = window.setTimeout(() => {
            setAvatarBubbles((prev) => {
              if (prev[pid]?.id !== latest.id) return prev;
              const copy = { ...prev };
              delete copy[pid];
              return copy;
            });
          }, 3200);
          bubbleTimers.push(t);
        }
      }
      prevRxLen = state.reactions.length;
    });
    return () => {
      unsubscribe();
      for (const t of bubbleTimers) window.clearTimeout(t);
    };
  }, []);

  useEffect(() => {
    if (!soundEnabled) clearAnnouncer();
  }, [soundEnabled]);

  useEffect(() => {
    primeAnnouncer();
    const socket = getChaosSocket();
    setSocketConnected(socket.connected);

    let disposed = false;
    let reconnectInFlight = false;
    let reconnectPending = false;
    let retryTimer: number | null = null;
    let ackWatchdog: number | null = null;

    const isTerminalRoomError = (error?: string): boolean => {
      if (!error) return false;
      return /room no longer exists|room not found|session expired|invalid or expired session|player no longer in room|player was removed|session does not match|missing reconnection credentials/i.test(
        error
      );
    };

    const clearReconnectTimers = () => {
      if (retryTimer !== null) {
        window.clearTimeout(retryTimer);
        retryTimer = null;
      }
      if (ackWatchdog !== null) {
        window.clearTimeout(ackWatchdog);
        ackWatchdog = null;
      }
    };

    const scheduleRetry = (delayMs = 2000) => {
      if (disposed || retryTimer !== null) return;
      retryTimer = window.setTimeout(() => {
        retryTimer = null;
        if (disposed || document.visibilityState !== 'visible') return;
        resumeChaosSocket();
        attemptReconnect();
      }, delayMs);
    };

    const attemptReconnect = () => {
      if (disposed || !code) return;
      if (reconnectInFlight) {
        reconnectPending = true;
        return;
      }
      const store = useChaosStore.getState();
      let sessionToken: string | null =
        store.room?.code === code && store.sessionToken ? store.sessionToken : null;
      if (!sessionToken) {
        const savedRaw = sessionStorage.getItem(`chaos_room_${code}`);
        if (!savedRaw) return;
        try {
          const saved = JSON.parse(savedRaw) as { playerId?: string; sessionToken?: string };
          sessionToken = saved.sessionToken ?? null;
        } catch {
          return;
        }
      }
      if (!sessionToken) return;

      reconnectInFlight = true;
      reconnectPending = false;
      if (!useChaosStore.getState().room) setReconnecting(true);

      if (ackWatchdog !== null) {
        window.clearTimeout(ackWatchdog);
      }
      let settled = false;
      ackWatchdog = window.setTimeout(() => {
        ackWatchdog = null;
        if (disposed || settled) return;
        settled = true;
        reconnectInFlight = false;
        setSocketConnected(false);
        forceCycleChaosSocket();
        scheduleRetry(2500);
      }, 5500);

      socket.emit(
        'player:reconnect',
        { roomCode: code, sessionToken },
        (res) => {
          if (ackWatchdog !== null) {
            window.clearTimeout(ackWatchdog);
            ackWatchdog = null;
          }
          if (disposed || settled) return;
          settled = true;
          reconnectInFlight = false;
          setReconnecting(false);

          if (res?.ok && res.data) {
            if (retryTimer !== null) {
              window.clearTimeout(retryTimer);
              retryTimer = null;
            }
            reconnectPending = false;
            setSocketConnected(true);
            setSession({
              room: res.data.room,
              playerId: res.data.playerId,
              sessionToken,
            });
            setGameState(res.data.gameState ?? null);
            if (res.data.room.status !== 'playing') {
              setKingsPrivate(null);
              setImposterPrivate(null);
              setDoodlPrivate(null);
              setUnoPrivate(null);
            } else {
              if (res.data.kingsPrivate) setKingsPrivate(res.data.kingsPrivate);
              if (res.data.imposterPrivate) setImposterPrivate(res.data.imposterPrivate);
              if (res.data.doodlPrivate) setDoodlPrivate(res.data.doodlPrivate);
              if (res.data.unoPrivate) setUnoPrivate(res.data.unoPrivate);
            }
            return;
          }

          if (isTerminalRoomError(res?.error)) {
            reconnectPending = false;
            clearReconnectTimers();
            sessionStorage.removeItem(`chaos_room_${code}`);
            clearRoom();
            return;
          }

          // Transient error: preserve session and retry
          scheduleRetry(2000);
          if (reconnectPending && !disposed) {
            reconnectPending = false;
            attemptReconnect();
          }
        }
      );
    };

    const onConnect = () => {
      setSocketConnected(true);
      attemptReconnect();
    };
    const onDisconnect = () => setSocketConnected(false);
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        resumeChaosSocket();
        attemptReconnect();
      }
    };
    const onOnline = () => {
      resumeChaosSocket();
      attemptReconnect();
    };
    const onRoomUpdated = (updated: typeof room) => {
      if (updated) {
        setRoom(updated);
        if (updated.status === 'lobby') {
          setGameState(null);
          setResults(null);
          setKingsPrivate(null);
          setImposterPrivate(null);
          setDoodlPrivate(null);
          setUnoPrivate(null);
        }
      }
    };
    const onPlayerJoined = (p: { nickname: string }) => {
      toast(`${p.nickname} joined the room`, 'success');
      announceArenaEntry(p.nickname);
    };
    const onPlayerLeft = (p: { nickname: string }) => {
      toast(`${p.nickname} left the room`, 'info');
    };
    const onRoomError = (payload: { message: string }) => {
      if (payload?.message) {
        setError(payload.message);
        toast(payload.message, 'error');
      }
    };
    const onGameStarted = (state: typeof gameState) => {
      setResults(null);
      setKingsPrivate(null);
      setImposterPrivate(null);
      setDoodlPrivate(null);
      setUnoPrivate(null);
      setGameState(state);
      setLaunchSplash(true);
    };
    const onGameUpdated = (state: typeof gameState) => {
      setGameState(state);
    };
    const onKingsPrivate = (priv: typeof kingsPrivate) => {
      setKingsPrivate(priv);
    };
    const onImposterPrivate = (priv: typeof imposterPrivate) => {
      setImposterPrivate(priv);
    };
    const onDoodlPrivate = (priv: DoodlPrivateState) => {
      setDoodlPrivate(priv);
    };
    const onUnoPrivate = (priv: UnoPrivateState) => {
      setUnoPrivate(priv);
    };
    const onGameResults = (summary: typeof results) => {
      const hadResults = Boolean(useChaosStore.getState().results);
      setResults(summary);
      if (summary && !hadResults) announceWinner(summary);
    };
    const onChatMessage = (msg: Parameters<typeof addChatMessage>[0]) => {
      addChatMessage(msg);
    };
    const onReaction = (rx: Parameters<typeof addReaction>[0]) => {
      addReaction(rx);
    };
    const onKicked = (payload?: { reason?: string }) => {
      disposed = true;
      clearReconnectTimers();
      toast(payload?.reason || 'Removed from room by host.', 'error');
      sessionStorage.removeItem(`chaos_room_${code}`);
      clearRoom();
      router.push('/room/join');
    };

    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    socket.on('room:updated', onRoomUpdated);
    socket.on('room:player:joined', onPlayerJoined);
    socket.on('room:player:left', onPlayerLeft);
    socket.on('room:error', onRoomError);
    socket.on('game:started', onGameStarted);
    socket.on('game:updated', onGameUpdated);
    socket.on('game:kings:private', onKingsPrivate);
    socket.on('game:imposter:private', onImposterPrivate);
    socket.on('game:doodl:private', onDoodlPrivate);
    socket.on('game:uno:private', onUnoPrivate);
    socket.on('game:results', onGameResults);
    socket.on('chat:message', onChatMessage);
    socket.on('reaction:received', onReaction);
    socket.on('room:kicked', onKicked);
    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('online', onOnline);

    if (!useChaosStore.getState().room) {
      attemptReconnect();
    }

    return () => {
      disposed = true;
      clearReconnectTimers();
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('online', onOnline);
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
      socket.off('room:updated', onRoomUpdated);
      socket.off('room:player:joined', onPlayerJoined);
      socket.off('room:player:left', onPlayerLeft);
      socket.off('room:error', onRoomError);
      socket.off('game:started', onGameStarted);
      socket.off('game:updated', onGameUpdated);
      socket.off('game:kings:private', onKingsPrivate);
      socket.off('game:imposter:private', onImposterPrivate);
      socket.off('game:doodl:private', onDoodlPrivate);
      socket.off('game:uno:private', onUnoPrivate);
      socket.off('game:results', onGameResults);
      socket.off('chat:message', onChatMessage);
      socket.off('reaction:received', onReaction);
      socket.off('room:kicked', onKicked);
      clearAnnouncer();
    };
  }, [code]);

  const copyInviteLink = async () => {
    const url = `${window.location.origin}/room/join?code=${code}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      toast('Invite link copied!', 'success');
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast('Could not copy link automatically.', 'error');
    }
  };

  useEffect(() => {
    if (room?.status === 'playing') {
      setStartingGame(false);
    }
  }, [room?.status]);

  const currentPlayerReady = room?.players.find((p) => p.id === playerId)?.isReady;
  useEffect(() => {
    setTogglingReady(false);
  }, [currentPlayerReady]);

  const leaveRoom = () => {
    if (leavingRoom) return;
    setLeavingRoom(true);
    const socket = getChaosSocket();
    if (code) {
      sessionStorage.removeItem(`chaos_room_${code}`);
    }
    let settled = false;
    const finishLeave = () => {
      if (settled) return;
      settled = true;
      clearRoom();
      router.push('/');
    };
    const fallbackTimer = window.setTimeout(finishLeave, 1500);
    socket.emit('room:leave', () => {
      window.clearTimeout(fallbackTimer);
      finishLeave();
    });
  };

  if (reconnecting) {
    return (
      <div className="max-w-md mx-auto p-10 text-center">
        <div className="arcade-card p-8 flex flex-col items-center gap-3" role="status">
          <ArcadeSpinner size="lg" decorative />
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
      <div className="max-w-lg mx-auto px-4 py-12 text-center">
        <AppDeepLinkLauncher code={code} />
        <div className="arcade-card p-8 sm:p-10 space-y-5">
          <span className="font-mono text-xs font-bold text-arcade-purple uppercase tracking-wider">
            Room {code}
          </span>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-arcade-text">
            Ready to Join?
          </h1>
          <p className="text-sm text-arcade-text-secondary">
            Enter your nickname to step into the lobby.
          </p>
          <Link href={`/room/join?code=${code}`} className="arcade-btn-primary w-full py-3.5">
            Join Room {code}
          </Link>
        </div>
      </div>
    );
  }

  const isHost = room.hostId === playerId;
  const me = room.players.find((p) => p.id === playerId);
  const selectedGameMeta = GAME_CATALOG.find((g) => g.id === room.selectedGame);
  const isLudoPlaying = room.status === 'playing' && gameState?.gameId === 'ludo';
  const isDoodlPlaying = room.status === 'playing' && gameState?.gameId === 'doodl';
  const celebrationEvent =
    detectWinFromResults(results) ?? detectWinFromGameState(gameState, room);
  const socket = getChaosSocket();

  const startGame = () => {
    if (startingGame) return;
    setError(null);
    setStartingGame(true);
    let settled = false;
    const timer = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      setStartingGame(false);
    }, 6000);
    socket.emit('game:start', (res) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      setStartingGame(false);
      if (!res?.ok) setError(res?.error || 'Unable to start game.');
    });
  };

  return (
    <VoiceProvider>
      <VictoryCelebration event={celebrationEvent} />
      <div
        className={
          isLudoPlaying
            ? `w-full max-w-none px-2.5 sm:px-4 py-2 lg:min-h-[calc(100dvh-4.5rem)] flex flex-col gap-2 ${voiceActive ? 'pb-24 lg:pb-4' : ''
            }`
            : isDoodlPlaying
              ? `max-w-[1280px] mx-auto px-1.5 sm:px-6 lg:px-10 py-2 sm:py-6 space-y-2.5 sm:space-y-6 ${voiceActive ? 'pb-28' : ''
              }`
              : `max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-10 py-6 space-y-6 ${voiceActive ? 'pb-28' : ''
              }`
        }
      >
        {/* Zone 1: Room Header */}
        <div
          className={`arcade-card flex flex-wrap items-center justify-between gap-2 sm:gap-3 shrink-0 ${isLudoPlaying
            ? 'px-3 py-2 sm:px-4 sm:py-2.5'
            : isDoodlPlaying
              ? 'px-2.5 py-2 sm:p-5 sm:gap-4'
              : 'p-4 sm:p-5 gap-4'
            }`}
        >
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
                className={`inline-flex items-center gap-1.5 font-mono text-[0.6875rem] font-bold px-2.5 py-0.5 rounded bg-arcade-bg-secondary border border-arcade-border ${socketConnected ? 'text-arcade-lime' : 'text-arcade-warning'
                  }`}
              >
                <span
                  className={`w-2 h-2 rounded-full ${socketConnected ? 'bg-arcade-lime' : 'bg-arcade-warning motion-safe:animate-pulse'
                    }`}
                />
                {socketConnected ? 'LIVE' : 'RECONNECTING'}
              </span>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={copyInviteLink}
              aria-label="Copy invite link"
              className="arcade-btn-secondary text-xs px-2.5 sm:px-3 py-2"
            >
              {copied ? <Check className="w-4 h-4 text-arcade-lime" /> : <Copy className="w-4 h-4" />}
              <span className="hidden sm:inline">{copied ? 'Copied!' : 'Invite'}</span>
            </button>

            {isHost && (
              <button
                type="button"
                onClick={() => setInviteFriendsOpen(true)}
                aria-label="Invite friends"
                className="arcade-btn-secondary text-xs px-2.5 sm:px-3 py-2 border-arcade-orange/50 hover:border-arcade-orange"
              >
                <Users className="w-4 h-4 text-arcade-orange" />
                <span className="hidden sm:inline">Friends</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setQrOpen(true)}
              aria-label="Show QR invite code"
              className="arcade-btn-secondary text-xs px-2.5 sm:px-3 py-2"
            >
              <QrCode className="w-4 h-4" />
              <span className="hidden sm:inline">QR</span>
            </button>

            <RoomVoiceButton />
            <HostVoiceModButton />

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
                className="arcade-btn-secondary text-xs px-2.5 sm:px-3 py-2 text-arcade-error"
              >
                End Game
              </button>
            )}

            <button
              type="button"
              onClick={leaveRoom}
              disabled={leavingRoom}
              aria-label="Leave room"
              className="arcade-btn-secondary text-xs px-2.5 sm:px-3 py-2"
            >
              {leavingRoom ? (
                <ArcadeSpinner size="sm" tone="current" decorative />
              ) : (
                <LogOut className="w-4 h-4" />
              )}
              <span className="hidden sm:inline">{leavingRoom ? 'Leaving...' : 'Leave'}</span>
            </button>
          </div>
        </div>

        {error && (
          <div className="p-3.5 rounded-btn bg-arcade-error/15 border border-arcade-error/40 text-arcade-error text-sm font-medium">
            {error}
          </div>
        )}

        {/* Mobile In-Room Tab Switcher */}
        <div
          role="tablist"
          aria-label="Room views"
          className="lg:hidden grid grid-cols-3 gap-1.5 p-1.5 rounded-card bg-arcade-bg-secondary border border-arcade-border"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mobileTab === 'stage'}
            onClick={() => setMobileTab('stage')}
            className={`min-h-[42px] rounded-btn font-display font-bold text-xs flex items-center justify-center gap-1.5 transition-all ${mobileTab === 'stage'
              ? 'bg-arcade-orange text-arcade-bg shadow-sm'
              : 'text-arcade-text-secondary hover:text-arcade-text'
              }`}
          >
            <Gamepad2 className="w-4 h-4" />
            <span>Stage</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mobileTab === 'chat'}
            onClick={() => setMobileTab('chat')}
            className={`min-h-[42px] rounded-btn font-display font-bold text-xs flex items-center justify-center gap-1.5 transition-all relative ${mobileTab === 'chat'
              ? 'bg-arcade-orange text-arcade-bg shadow-sm'
              : 'text-arcade-text-secondary hover:text-arcade-text'
              }`}
          >
            <MessageSquare className="w-4 h-4" />
            <span>Chat</span>
            {unreadChat > 0 && mobileTab !== 'chat' && (
              <span className="px-1.5 py-0.5 rounded-full bg-arcade-lime text-arcade-bg font-mono text-[0.6875rem] tabular-nums font-extrabold leading-none">
                {unreadChat > 9 ? '9+' : unreadChat}
              </span>
            )}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mobileTab === 'players'}
            onClick={() => setMobileTab('players')}
            className={`min-h-[42px] rounded-btn font-display font-bold text-xs flex items-center justify-center gap-1.5 transition-all tabular-nums ${mobileTab === 'players'
              ? 'bg-arcade-orange text-arcade-bg shadow-sm'
              : 'text-arcade-text-secondary hover:text-arcade-text'
              }`}
          >
            <Users className="w-4 h-4" />
            <span>Players ({room.players.length})</span>
          </button>
        </div>

        {/* Main Layout */}
        <div
          className={
            isLudoPlaying
              ? 'grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_clamp(300px,24vw,390px)] gap-3 lg:flex-1 lg:min-h-0'
              : 'grid lg:grid-cols-12 gap-6 items-start'
          }
        >
          {/* Zone 2: Main Stage / Lobby Arena */}
          <div
            className={`${isLudoPlaying
              ? 'min-w-0 flex-col gap-2 lg:h-full lg:min-h-0'
              : isDoodlPlaying
                ? 'lg:col-span-8 min-w-0 flex-col gap-2 sm:gap-6'
                : 'lg:col-span-8 min-w-0 flex-col gap-6'
              } ${mobileTab === 'stage' ? 'flex' : 'hidden lg:flex'}`}
          >
            {/* Mobile Quick Reactions Strip */}
            <div
              role="region"
              aria-label="Quick reactions"
              className="lg:hidden flex items-center gap-1.5 px-2.5 py-1.5 rounded-card bg-arcade-surface border border-arcade-border"
            >
              <span className="font-mono text-[0.6875rem] font-bold uppercase tracking-wider text-arcade-text-muted shrink-0">
                React
              </span>
              <div className="grid grid-cols-8 flex-1 gap-0.5">
                {REACTION_EMOJIS.map((emoji) => (
                  <button
                    key={emoji}
                    type="button"
                    onClick={() => socket.emit('reaction:send', { emoji })}
                    className="min-h-[38px] w-full rounded-lg hover:bg-arcade-surface-hover text-lg flex items-center justify-center active:scale-125 transition-transform touch-manipulation"
                    aria-label={`React with ${emoji}`}
                  >
                    {emoji}
                  </button>
                ))}
              </div>
            </div>
            <div
              key={`${room.status}-${gameState?.gameId ?? 'lobby'}`}
              className={`arcade-stage-enter ${isLudoPlaying ? 'flex-1 min-h-0 flex flex-col' : ''}`}
            >
            {room.status === 'results' && results ? (
              <ResultsView results={results} isHost={isHost} />
            ) : room.status === 'playing' && gameState ? (
              <div
                className={`relative rounded-container arcade-scanlines ${isLudoPlaying ? 'lg:flex-1 lg:min-h-0' : ''
                  }`}
              >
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
                {gameState.gameId === 'imposter' && 'turnOrder' in gameState && (
                  <ImposterView
                    room={room}
                    state={gameState}
                    privateState={imposterPrivate}
                    playerId={playerId}
                  />
                )}
                {gameState.gameId === 'ludo' && 'turnOrder' in gameState && (
                  <LudoView room={room} state={gameState} playerId={playerId} />
                )}
                {gameState.gameId === 'doodl' && 'currentDrawerId' in gameState && (
                  <DoodlView
                    room={room}
                    state={gameState}
                    privateState={doodlPrivate}
                    playerId={playerId}
                  />
                )}
                {gameState.gameId === 'uno' && 'topCard' in gameState && (
                  <UnoView
                    room={room}
                    state={gameState}
                    privateState={unoPrivate}
                    myPlayerId={playerId}
                  />
                )}
                {gameState.gameId === 'tic-tac-toe' && 'board' in gameState && (
                  <TicTacToeView
                    room={room}
                    state={gameState}
                    playerId={playerId}
                    isHost={isHost}
                  />
                )}
                {gameState.gameId === 'dots-and-boxes' && 'hLines' in gameState && (
                  <DotsAndBoxesView room={room} state={gameState} playerId={playerId} />
                )}
                {gameState.gameId === 'chess' && 'legalMoves' in gameState && (
                  <ChessView
                    room={room}
                    state={gameState}
                    playerId={playerId}
                    isHost={isHost}
                  />
                )}
                {gameState.gameId === 'rock-paper-scissors' && 'lockedPlayerIds' in gameState && (
                  <RpsView
                    room={room}
                    state={gameState}
                    playerId={playerId}
                    isHost={isHost}
                  />
                )}
                {gameState.gameId === 'memory-match' && 'pairCounts' in gameState && (
                  <MemoryView room={room} state={gameState} playerId={playerId} />
                )}
                {gameState.gameId === 'connect-4' && 'winningCells' in gameState && (
                  <Connect4View
                    room={room}
                    state={gameState}
                    playerId={playerId}
                    isHost={isHost}
                  />
                )}
                {gameState.gameId === 'hangman' && 'maskedWord' in gameState && (
                  <HangmanView
                    room={room}
                    state={gameState}
                    playerId={playerId}
                    isHost={isHost}
                  />
                )}
                {gameState.gameId === 'battleship' && 'shipsRemaining' in gameState && (
                  <BattleshipView room={room} state={gameState} playerId={playerId} />
                )}
                {gameState.gameId === 'checkers' && 'redCount' in gameState && (
                  <CheckersView
                    room={room}
                    state={gameState}
                    playerId={playerId}
                    isHost={isHost}
                  />
                )}
                {gameState.gameId !== 'truth-dare' &&
                  gameState.gameId !== 'kings-game' &&
                  gameState.gameId !== 'who-said-that' &&
                  gameState.gameId !== 'imposter' &&
                  gameState.gameId !== 'ludo' &&
                  gameState.gameId !== 'doodl' &&
                  gameState.gameId !== 'uno' &&
                  gameState.gameId !== 'tic-tac-toe' &&
                  gameState.gameId !== 'dots-and-boxes' &&
                  gameState.gameId !== 'chess' &&
                  gameState.gameId !== 'rock-paper-scissors' &&
                  gameState.gameId !== 'memory-match' &&
                  gameState.gameId !== 'connect-4' &&
                  gameState.gameId !== 'hangman' &&
                  gameState.gameId !== 'battleship' &&
                  gameState.gameId !== 'checkers' && (
                    <PartyGameView room={room} state={gameState} playerId={playerId} />
                  )}
              </div>
            ) : (
              /* Lobby Waiting Room */
              <div className="space-y-6">
                {/* Compact Selected Game Bar */}
                <div className="arcade-card p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="min-w-0">
                    <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-arcade-lime">
                      Now Selected · {selectedGameMeta?.minPlayers}–{selectedGameMeta?.maxPlayers} Players
                    </span>
                    <h2 className="font-display text-xl sm:text-2xl font-bold text-arcade-text mt-0.5">
                      {selectedGameMeta?.name}
                    </h2>
                    <p className="text-xs sm:text-sm text-arcade-text-secondary mt-0.5 line-clamp-2">
                      {selectedGameMeta?.description}
                    </p>
                    {!isHost && (
                      <div className="flex flex-wrap items-center gap-1.5 mt-2.5">
                        <span className="font-mono text-[11px] font-semibold px-2 py-0.5 rounded bg-arcade-bg-secondary border border-arcade-border text-arcade-text-secondary capitalize">
                          {room.settings.intensity}
                        </span>
                        <span className="font-mono text-[11px] font-semibold px-2 py-0.5 rounded bg-arcade-bg-secondary border border-arcade-border text-arcade-text-secondary">
                          {room.settings.timerSeconds > 0 ? `${room.settings.timerSeconds}s timer` : 'Untimed'}
                        </span>
                        {room.settings.isLocked && (
                          <span className="font-mono text-[11px] font-semibold px-2 py-0.5 rounded bg-arcade-warning/15 border border-arcade-warning/30 text-arcade-warning">
                            Locked
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                  {!isHost && (
                    <button
                      type="button"
                      disabled={togglingReady}
                      onClick={() => {
                        setTogglingReady(true);
                        const timer = window.setTimeout(() => setTogglingReady(false), 1500);
                        socket.emit('room:ready', { isReady: !me?.isReady }, () => {
                          window.clearTimeout(timer);
                          setTogglingReady(false);
                        });
                      }}
                      className={
                        me?.isReady
                          ? 'arcade-btn-secondary border-arcade-lime/60 text-arcade-lime shrink-0'
                          : 'arcade-btn-primary shrink-0 motion-safe:animate-pulse'
                      }
                    >
                      {togglingReady && <ArcadeSpinner size="sm" tone="current" decorative />}
                      <span>
                        {togglingReady
                          ? 'Updating...'
                          : me?.isReady
                            ? 'READY ✓'
                            : 'SLAP TO READY!'}
                      </span>
                    </button>
                  )}
                </div>

                {/* Player Arena Grid */}
                <div className="arcade-card p-5 sm:p-6 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-display font-bold text-lg text-arcade-text flex items-center gap-2">
                      <Users className="w-5 h-5 text-arcade-orange" />
                      <span>Player Arena ({room.players.length}/{room.settings.maxPlayers})</span>
                    </h3>
                    <div className="flex flex-wrap items-center gap-2">
                      {isHost && room.players.length < room.settings.maxPlayers && (
                        <>
                          <button
                            type="button"
                            onClick={() => setInviteFriendsOpen(true)}
                            disabled={!socketConnected}
                            className="arcade-btn-secondary text-xs px-3 py-1.5 inline-flex items-center gap-1.5 border-arcade-orange/50 hover:border-arcade-orange text-arcade-text"
                          >
                            <UserPlus className="w-3.5 h-3.5 text-arcade-orange" />
                            <span>+ Invite Friend</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              if (addingBot) return;
                              setAddingBot(true);
                              let settled = false;
                              const timer = window.setTimeout(() => {
                                if (settled) return;
                                settled = true;
                                setAddingBot(false);
                              }, 6000);
                              socket.emit('room:bot:add', (res) => {
                                if (settled) return;
                                settled = true;
                                window.clearTimeout(timer);
                                setAddingBot(false);
                                if (!res?.ok && res?.error) setError(res.error);
                              });
                            }}
                            disabled={!socketConnected || addingBot}
                            className="arcade-btn-secondary text-xs px-3 py-1.5 inline-flex items-center gap-1.5 border-arcade-purple/50 hover:border-arcade-purple text-arcade-text"
                          >
                            {addingBot ? (
                              <ArcadeSpinner size="sm" tone="current" decorative />
                            ) : (
                              <Bot className="w-3.5 h-3.5 text-arcade-purple" />
                            )}
                            <span>{addingBot ? 'Adding...' : '+ Add Bot'}</span>
                          </button>
                        </>
                      )}
                      <span className="font-mono text-xs text-arcade-text-muted hidden sm:inline">
                        Waiting for squad...
                      </span>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3 pt-2">
                    {room.players.map((p) => {
                      const bubble = avatarBubbles[p.id];
                      return (
                        <motion.div
                          key={p.id}
                          initial={{ scale: 0.85, opacity: 0 }}
                          animate={{ scale: 1, opacity: 1 }}
                          transition={{ type: 'spring', stiffness: 260, damping: 18 }}
                          className={`p-3.5 rounded-card border-2 flex flex-col items-center text-center gap-2 relative ${p.isHost
                            ? 'border-arcade-orange bg-arcade-orange/10'
                            : p.isReady
                              ? 'border-arcade-lime/70 bg-arcade-lime/10'
                              : 'border-arcade-border bg-arcade-bg-secondary'
                            }`}
                        >
                          {bubble && (
                            <motion.div
                              key={bubble.id}
                              initial={{ opacity: 0, y: 6, scale: 0.85 }}
                              animate={{ opacity: 1, y: 0, scale: 1 }}
                              className="absolute -top-3 left-1/2 -translate-x-1/2 z-10 max-w-[92%] px-2.5 py-1 rounded-btn bg-arcade-surface border border-arcade-purple/60 shadow-glow-purple text-[11px] font-semibold text-arcade-text truncate pointer-events-none"
                            >
                              {bubble.text}
                            </motion.div>
                          )}
                          {isHost && p.isBot && (
                            <button
                              type="button"
                              onClick={() => socket.emit('room:bot:remove', { botId: p.id })}
                              title={`Remove ${p.nickname}`}
                              aria-label={`Remove ${p.nickname}`}
                              className="absolute top-1.5 right-1.5 w-8 h-8 rounded-full bg-white/5 hover:bg-red-500/20 text-arcade-text-muted hover:text-red-300 flex items-center justify-center transition-colors touch-manipulation"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          )}
                          <VoiceAvatarBadge
                            playerId={p.id}
                            avatarId={p.avatarId}
                            size="lg"
                            presence={p.presence}
                          />
                          <div className="min-w-0 w-full">
                            <p className="font-display font-bold text-sm text-arcade-text truncate">
                              {p.nickname}
                            </p>
                            <span
                              className={`inline-flex items-center justify-center gap-1 font-mono text-[0.6875rem] font-bold uppercase tracking-wider mt-0.5 ${p.isHost
                                ? 'text-arcade-orange'
                                : p.isBot
                                  ? 'text-arcade-purple'
                                  : p.isReady
                                    ? 'text-arcade-lime'
                                    : 'text-arcade-text-muted'
                                }`}
                            >
                              {p.isHost ? (
                                <>
                                  <Crown className="w-3 h-3" aria-hidden="true" />
                                  HOST
                                </>
                              ) : p.isBot ? (
                                <>
                                  <Bot className="w-3 h-3" aria-hidden="true" />
                                  BOT
                                </>
                              ) : p.isReady ? (
                                <>
                                  <Check className="w-3 h-3" aria-hidden="true" />
                                  READY
                                </>
                              ) : (
                                'WAITING'
                              )}
                            </span>
                          </div>
                        </motion.div>
                      );
                    })}
                  </div>
                </div>

                {/* Host Start Game Button (right after Player Arena) */}
                {isHost && (
                  <button
                    type="button"
                    onClick={startGame}
                    disabled={
                      !socketConnected ||
                      startingGame ||
                      room.players.length < (selectedGameMeta?.minPlayers ?? 2)
                    }
                    className="arcade-btn-primary w-full py-4 text-base sm:text-lg"
                  >
                    {startingGame ? (
                      <ArcadeSpinner size="sm" tone="current" decorative />
                    ) : (
                      <Play className="w-5 h-5" />
                    )}
                    <span>
                      {startingGame
                        ? 'STARTING...'
                        : room.players.length < (selectedGameMeta?.minPlayers ?? 2)
                          ? `NEED ${selectedGameMeta?.minPlayers ?? 2}+ PLAYERS TO START`
                          : `START ${selectedGameMeta?.name.toUpperCase()}`}
                    </span>
                  </button>
                )}

                {/* Arcade Host Controls: Game Switcher & Separate House Rules */}
                {isHost && (
                  <div className="space-y-6">
                    <LobbyGameSwitcher
                      selectedGame={room.selectedGame}
                      playerCount={room.players.length}
                      onSelect={(gameId) => socket.emit('game:select', { gameId })}
                    />

                    <div className="arcade-card p-5 sm:p-7 space-y-6 bg-arcade-bg-secondary">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5 text-lg sm:text-xl font-display font-bold text-arcade-text">
                          <Settings2 className="w-5 h-5 sm:w-6 sm:h-6 text-arcade-orange" />
                          <span>House Rules &amp; Match Settings</span>
                        </div>
                      </div>

                    {/* Tactile Rule Pills */}
                    <div className="grid sm:grid-cols-2 gap-5">
                      <div className="space-y-2.5">
                        <span className="block font-mono text-xs font-bold uppercase tracking-wider text-arcade-text-secondary">
                          Intensity
                        </span>
                        <div className="flex flex-wrap gap-2">
                          {CONTENT_INTENSITIES.map((i) => (
                            <button
                              key={i}
                              type="button"
                              onClick={() =>
                                socket.emit('room:settings:update', {
                                  intensity: i as ContentIntensity,
                                })
                              }
                              className={`px-4 py-2 rounded-btn font-mono text-xs sm:text-sm font-bold uppercase border transition-colors ${room.settings.intensity === i
                                ? 'bg-arcade-purple text-arcade-bg border-arcade-purple'
                                : 'bg-arcade-surface border-arcade-border text-arcade-text-secondary hover:text-arcade-text'
                                }`}
                            >
                              {i}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="space-y-2.5">
                        <span className="block font-mono text-xs font-bold uppercase tracking-wider text-arcade-text-secondary">
                          Round Timer
                        </span>
                        <div className="flex flex-wrap gap-2">
                          {[
                            { v: 0, l: 'Untimed' },
                            { v: 15, l: '15s' },
                            { v: 30, l: '30s' },
                            { v: 45, l: '45s' },
                            { v: 60, l: '60s' },
                          ].map((t) => (
                            <button
                              key={t.v}
                              type="button"
                              onClick={() =>
                                socket.emit('room:settings:update', { timerSeconds: t.v })
                              }
                              className={`px-4 py-2 rounded-btn font-mono text-xs sm:text-sm font-bold border transition-colors ${room.settings.timerSeconds === t.v
                                ? 'bg-arcade-lime text-arcade-bg border-arcade-lime'
                                : 'bg-arcade-surface border-arcade-border text-arcade-text-secondary hover:text-arcade-text'
                                }`}
                            >
                              {t.l}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>

                    {room.selectedGame === 'imposter' && (
                      <ImposterLobbySettings
                        settings={room.settings.imposterSettings}
                        playerCount={room.players.length}
                      />
                    )}

                    {room.selectedGame === 'doodl' && (
                      <DoodlLobbySettings
                        settings={room.settings.doodlSettings}
                        onUpdate={(partial) =>
                          socket.emit('room:settings:update', { doodlSettings: partial })
                        }
                      />
                    )}

                    {room.selectedGame === 'uno' && (
                      <UnoLobbySettings
                        settings={room.settings.unoSettings}
                        onUpdate={(partial) =>
                          socket.emit('room:settings:update', { unoSettings: partial })
                        }
                      />
                    )}

                    {room.selectedGame === 'who-said-that' && (
                      <div className="grid sm:grid-cols-2 gap-4 pt-2 border-t border-arcade-divider">
                        <div className="space-y-2">
                          <span className="block font-mono text-[11px] font-bold uppercase tracking-wider text-arcade-text-secondary">
                            Who Said That? Mode
                          </span>
                          <div className="flex flex-wrap gap-1.5">
                            {[
                              { v: 'classic' as const, l: 'Classic (All)' },
                              { v: 'spotlight' as const, l: 'Spotlight (1 Stays)' },
                            ].map((m) => (
                              <button
                                key={m.v}
                                type="button"
                                onClick={() =>
                                  socket.emit('room:settings:update', { anonymousMode: m.v })
                                }
                                className={`px-3 py-1.5 rounded-btn font-mono text-xs font-bold border transition-colors ${(room.settings.anonymousMode ?? 'classic') === m.v
                                  ? 'bg-arcade-purple text-arcade-bg border-arcade-purple'
                                  : 'bg-arcade-surface border-arcade-border text-arcade-text-secondary'
                                  }`}
                              >
                                {m.l}
                              </button>
                            ))}
                          </div>
                        </div>

                        <div className="space-y-2">
                          <span className="block font-mono text-[11px] font-bold uppercase tracking-wider text-arcade-text-secondary">
                            Msgs / Player
                          </span>
                          <div className="flex flex-wrap gap-1.5">
                            {[1, 2, 3, 5].map((n) => (
                              <button
                                key={n}
                                type="button"
                                onClick={() =>
                                  socket.emit('room:settings:update', {
                                    anonymousMessagesPerPlayer: n,
                                  })
                                }
                                className={`px-3 py-1.5 rounded-btn font-mono text-xs font-bold border transition-colors ${(room.settings.anonymousMessagesPerPlayer ?? 2) === n
                                  ? 'bg-arcade-orange text-arcade-bg border-arcade-orange'
                                  : 'bg-arcade-surface border-arcade-border text-arcade-text-secondary'
                                  }`}
                              >
                                {n}
                              </button>
                            ))}
                          </div>
                        </div>
                      </div>
                    )}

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
                          Reveal authors
                        </label>
                      )}
                      {room.selectedGame === 'memory-match' && (
                        <div className="w-full space-y-3 pt-2 border-t border-arcade-divider">
                          <div className="space-y-1.5">
                            <span className="block font-mono text-[11px] font-bold uppercase tracking-wider text-arcade-text-secondary">
                              Memory Board Size
                            </span>
                            <div className="flex flex-wrap gap-1.5">
                              {(['4x4', '4x6', '6x6'] as const).map((sz) => {
                                const active = (room.settings.memorySettings?.gridSize ?? '4x4') === sz;
                                const label = sz === '4x4' ? '4×4 Easy' : sz === '4x6' ? '4×6 Med' : '6×6 Hard';
                                return (
                                  <button
                                    key={sz}
                                    type="button"
                                    onClick={() =>
                                      socket.emit('room:settings:update', {
                                        memorySettings: {
                                          gridSize: sz,
                                          themeId: room.settings.memorySettings?.themeId ?? 'random',
                                        },
                                      })
                                    }
                                    className={`px-3 py-1.5 rounded-btn font-mono text-xs font-bold border transition-colors ${
                                      active
                                        ? 'bg-arcade-lime text-[#101014] border-arcade-lime'
                                        : 'bg-arcade-surface border-arcade-border text-arcade-text-secondary'
                                    }`}
                                  >
                                    {label}
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                          <div className="space-y-1.5">
                            <span className="block font-mono text-[11px] font-bold uppercase tracking-wider text-arcade-text-secondary">
                              Card Theme
                            </span>
                            <div className="flex flex-wrap gap-1.5">
                              {[{ id: 'random', name: '🎲 Random' }, ...MEMORY_DECK_THEMES].map((t) => {
                                const active = (room.settings.memorySettings?.themeId ?? 'random') === t.id;
                                return (
                                  <button
                                    key={t.id}
                                    type="button"
                                    onClick={() =>
                                      socket.emit('room:settings:update', {
                                        memorySettings: {
                                          gridSize: room.settings.memorySettings?.gridSize ?? '4x4',
                                          themeId: t.id,
                                        },
                                      })
                                    }
                                    className={`px-2.5 py-1 rounded-btn text-[11px] font-bold border transition-colors ${
                                      active
                                        ? 'bg-arcade-purple text-white border-arcade-purple'
                                        : 'bg-arcade-surface border-arcade-border text-arcade-text-secondary'
                                    }`}
                                  >
                                    {t.name}
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        </div>
                      )}
                      {room.selectedGame === 'chess' && (
                        <div className="w-full space-y-1.5 pt-2 border-t border-arcade-divider">
                          <span className="block font-mono text-[11px] font-bold uppercase tracking-wider text-arcade-text-secondary">
                            Chess Blitz Clock
                          </span>
                          <div className="flex flex-wrap gap-1.5">
                            {[
                              { v: 0, l: 'No Clock' },
                              { v: 60, l: '1 min' },
                              { v: 180, l: '3 min' },
                              { v: 300, l: '5 min' },
                            ].map((opt) => {
                              const active = (room.settings.chessTimeControlSec ?? 0) === opt.v;
                              return (
                                <button
                                  key={opt.v}
                                  type="button"
                                  onClick={() =>
                                    socket.emit('room:settings:update', {
                                      chessTimeControlSec: opt.v,
                                    })
                                  }
                                  className={`px-3 py-1.5 rounded-btn font-mono text-xs font-bold border transition-colors ${
                                    active
                                      ? 'bg-arcade-orange text-[#101014] border-arcade-orange'
                                      : 'bg-arcade-surface border-arcade-border text-arcade-text-secondary'
                                  }`}
                                >
                                  {opt.l}
                                </button>
                              );
                            })}
                          </div>
                        </div>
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
                    </div>
                  </div>
                )}
              </div>
            )}
            </div>
          </div>

          {/* Zone 3: Sticky Right Sidebar (Full-Height Chat with Players Tab) */}
          <div
            className={`${isLudoPlaying
              ? 'min-w-0 flex-col gap-2.5 lg:h-full lg:min-h-0 lg:border-l lg:border-white/10 lg:pl-3'
              : 'lg:col-span-4 min-w-0 flex-col gap-3 lg:sticky lg:top-4 lg:h-[calc(100dvh-2.5rem)]'
              } ${mobileTab === 'stage' ? 'hidden lg:flex' : 'flex'}`}
          >
            {/* Desktop Sidebar Switcher (Chat gets full height by default) */}
            <div
              role="tablist"
              aria-label="Room sidebar"
              className="hidden lg:grid grid-cols-2 gap-1.5 p-1.5 rounded-card bg-arcade-bg-secondary border border-arcade-border shrink-0"
            >
              <button
                type="button"
                role="tab"
                aria-selected={sidebarTab === 'chat'}
                onClick={() => setSidebarTab('chat')}
                className={`min-h-[38px] rounded-btn font-display font-bold text-xs flex items-center justify-center gap-1.5 transition-all ${sidebarTab === 'chat'
                  ? 'bg-arcade-orange text-arcade-bg shadow-sm'
                  : 'text-arcade-text-secondary hover:text-arcade-text'
                  }`}
              >
                <MessageSquare className="w-3.5 h-3.5" />
                <span>Room Chat</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={sidebarTab === 'players'}
                onClick={() => setSidebarTab('players')}
                className={`min-h-[38px] rounded-btn font-display font-bold text-xs flex items-center justify-center gap-1.5 transition-all tabular-nums ${sidebarTab === 'players'
                  ? 'bg-arcade-orange text-arcade-bg shadow-sm'
                  : 'text-arcade-text-secondary hover:text-arcade-text'
                  }`}
              >
                <Users className="w-3.5 h-3.5" />
                <span>Players ({room.players.length})</span>
              </button>
            </div>

            <div
              className={`arcade-card p-4 space-y-3 shrink-0 ${mobileTab === 'players'
                ? 'block'
                : sidebarTab === 'players'
                  ? 'hidden lg:flex lg:flex-col lg:flex-1 lg:min-h-0'
                  : 'hidden'
                }`}
            >
              <div className="flex items-center justify-between shrink-0">
                <h3 className="font-display font-bold text-sm text-arcade-text flex items-center gap-2">
                  <Users className="w-4 h-4 text-arcade-orange" />
                  <span>Players ({room.players.length})</span>
                </h3>
              </div>

              <div className="space-y-2 max-h-72 lg:max-h-none lg:flex-1 lg:min-h-0 overflow-y-auto">
                {room.players.map((p) => {
                  const vp = voiceParticipants.find((v) => v.playerId === p.id);
                  const isVoiceBanned = Boolean(vp?.isVoiceBanned);
                  return (
                    <div
                      key={p.id}
                      className={`flex items-center justify-between gap-2 p-2 rounded-btn bg-arcade-bg-secondary border ${
                        isVoiceBanned ? 'border-arcade-error/60' : 'border-arcade-divider'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <VoiceAvatarBadge
                          playerId={p.id}
                          avatarId={p.avatarId}
                          size="sm"
                          presence={p.presence}
                        />
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-arcade-text truncate flex items-center gap-1.5">
                            <span className="truncate">{p.nickname}</span>
                            {p.id === playerId && (
                              <span className="text-xs text-arcade-text-muted">(You)</span>
                            )}
                            {isVoiceBanned && (
                              <span className="px-1.5 py-0.5 rounded bg-arcade-error/20 border border-arcade-error/50 font-mono text-[10px] font-bold text-arcade-error shrink-0">
                                BANNED
                              </span>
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
                        <div className="flex items-center gap-1 shrink-0">
                          {!p.isBot && (
                            isVoiceBanned ? (
                              <button
                                type="button"
                                title={`Unmute ${p.nickname} and lift voice ban`}
                                onClick={() =>
                                  socket.emit('voice:host:unmute', { targetPlayerId: p.id })
                                }
                                className="px-2 py-1 rounded-lg bg-arcade-lime/20 border border-arcade-lime/50 text-arcade-lime font-mono text-[10px] font-bold hover:bg-arcade-lime/30"
                              >
                                Unmute
                              </button>
                            ) : (
                              <button
                                type="button"
                                title={`Spoiler Ban & Mute ${p.nickname} (-50 pts)`}
                                onClick={() =>
                                  socket.emit('voice:host:ban', {
                                    targetPlayerId: p.id,
                                    reason: 'Said the secret answer in voice!',
                                  })
                                }
                                className="px-2 py-1 rounded-lg bg-arcade-error/15 border border-arcade-error/40 text-arcade-error font-mono text-[10px] font-bold hover:bg-arcade-error/25 inline-flex items-center gap-1"
                              >
                                <Ban className="w-3 h-3" />
                                <span>Ban</span>
                              </button>
                            )
                          )}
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
                  );
                })}
              </div>
            </div>

            <div
              className={
                mobileTab === 'chat'
                  ? 'flex flex-col flex-1 min-h-0'
                  : sidebarTab === 'chat'
                    ? 'hidden lg:flex lg:flex-col lg:flex-1 lg:min-h-0'
                    : 'hidden'
              }
            >
              <RoomChat enabled={room.settings.enableChat} />
            </div>
          </div>
        </div>

        <FloatingReactions />
        <LaunchCountdownOverlay
          active={launchSplash}
          gameName={selectedGameMeta?.name}
          onDone={() => setLaunchSplash(false)}
        />
        {qrOpen && (
          <QrInviteModal code={room.code} open={qrOpen} onClose={() => setQrOpen(false)} />
        )}
        {inviteFriendsOpen && (
          <InviteFriendsModal
            open={inviteFriendsOpen}
            roomCode={room.code}
            onClose={() => setInviteFriendsOpen(false)}
          />
        )}
        <ConfirmationDialog
          open={Boolean(confirmAction)}
          title={confirmAction?.title ?? ''}
          description={confirmAction?.description ?? ''}
          confirmLabel={confirmAction?.confirmLabel ?? 'Confirm'}
          onConfirm={() => confirmAction?.onConfirm()}
          onCancel={() => setConfirmAction(null)}
        />
      </div>
      <VoiceFloatingBar />
    </VoiceProvider>
  );
}
