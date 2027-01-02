import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  BackHandler,
  Keyboard,
  Platform,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useKeyboardOffset } from '../../hooks/useKeyboardOffset';
import { router, useLocalSearchParams } from 'expo-router';
import { useKeepAwake } from 'expo-keep-awake';
import * as Clipboard from 'expo-clipboard';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  CONTENT_INTENSITIES,
  GAME_CATALOG,
  MEMORY_DECK_THEMES,
  REACTION_EMOJIS,
  detectWinFromGameState,
  detectWinFromResults,
  type ActiveGameState,
  type ContentIntensity,
  type DoodlState,
  type GameId,
  type ImposterState,
  type LudoState,
  type PartyGameState,
  type ReactionEmoji,
  type TicTacToeState,
  type DotsAndBoxesState,
  type ChessState,
  type RockPaperScissorsState,
  type MemoryMatchState,
  type Connect4State,
  type HangmanState,
  type BattleshipState,
  type CheckersState,
  type UnoState,
} from '@chaos/shared';
import { roomSessionKey, useChaosStore } from '../../stores/useChaosStore';
import {
  forceCycleChaosSocket,
  getChaosSocket,
  resumeChaosSocket,
} from '../../lib/socket';
import { getStoredItem, removeStoredItem } from '../../lib/storage';
import { ArcadeButton, ArcadeCard } from '../../components/arcade/ArcadeUI';
import { GameArtwork } from '../../components/arcade/GameArtwork';
import { AvatarBadge } from '../../components/AvatarBadge';
import { ResultsView } from '../../components/ResultsView';
import { LaunchCountdownOverlay } from '../../components/room/LaunchCountdownOverlay';
import { VictoryCelebration } from '../../components/room/VictoryCelebration';
import { MobileVoiceBar, MobileVoiceProvider } from '../../components/room/MobileVoiceBar';
import { QrInviteModal } from '../../components/room/QrInviteModal';
import { InviteFriendsModal } from '../../components/room/InviteFriendsModal';
import { LobbyGameSwitcher } from '../../components/room/LobbyGameSwitcher';
import { useToastStore } from '../../components/arcade/ToastHost';
import { showArcadeAlert } from '../../components/arcade/ArcadeAlertHost';
import { ImposterLobbySettings } from '../../components/games/lobby/ImposterLobbySettings';
import { DoodlLobbySettings } from '../../components/games/lobby/DoodlLobbySettings';
import { UnoLobbySettings } from '../../components/games/lobby/UnoLobbySettings';
import { TruthDareView } from '../../components/games/TruthDareView';
import { KingsGameView } from '../../components/games/KingsGameView';
import { WhoSaidThatView } from '../../components/games/WhoSaidThatView';
import { PartyGameView } from '../../components/games/PartyGameView';
import { ImposterView } from '../../components/games/ImposterView';
import { UnoView } from '../../components/games/UnoView';
import { LudoView } from '../../components/games/LudoView';
import { DoodlView } from '../../components/games/DoodlView';
import { TicTacToeView } from '../../components/games/TicTacToeView';
import { DotsAndBoxesView } from '../../components/games/DotsAndBoxesView';
import { ChessView } from '../../components/games/ChessView';
import { RpsView } from '../../components/games/RpsView';
import { MemoryView } from '../../components/games/MemoryView';
import { Connect4View } from '../../components/games/Connect4View';
import { HangmanView } from '../../components/games/HangmanView';
import { BattleshipView } from '../../components/games/BattleshipView';
import { CheckersView } from '../../components/games/CheckersView';
import { colors } from '../../theme/colors';
import {
  speakAnnouncement,
  stopAnnouncement,
  triggerHaptic,
} from '../../lib/feedback';

export default function RoomScreen() {
  useKeepAwake();
  const params = useLocalSearchParams<{ code?: string }>();
  const code = (params.code || '').trim().toUpperCase();

  const room = useChaosStore((s) => s.room);
  const playerId = useChaosStore((s) => s.playerId);
  const gameState = useChaosStore((s) => s.gameState);
  const kingsPrivate = useChaosStore((s) => s.kingsPrivate);
  const imposterPrivate = useChaosStore((s) => s.imposterPrivate);
  const doodlPrivate = useChaosStore((s) => s.doodlPrivate);
  const unoPrivate = useChaosStore((s) => s.unoPrivate);
  const results = useChaosStore((s) => s.results);
  const chatMessages = useChaosStore((s) => s.chatMessages);
  const reactions = useChaosStore((s) => s.reactions);
  const soundEnabled = useChaosStore((s) => s.soundEnabled);

  const setSession = useChaosStore((s) => s.setSession);
  const setRoom = useChaosStore((s) => s.setRoom);
  const setGameState = useChaosStore((s) => s.setGameState);
  const setKingsPrivate = useChaosStore((s) => s.setKingsPrivate);
  const setImposterPrivate = useChaosStore((s) => s.setImposterPrivate);
  const setDoodlPrivate = useChaosStore((s) => s.setDoodlPrivate);
  const setUnoPrivate = useChaosStore((s) => s.setUnoPrivate);
  const setResults = useChaosStore((s) => s.setResults);
  const addChatMessage = useChaosStore((s) => s.addChatMessage);
  const addReaction = useChaosStore((s) => s.addReaction);
  const toggleSound = useChaosStore((s) => s.toggleSound);
  const clearRoom = useChaosStore((s) => s.clearRoom);

  const [tab, setTab] = useState<'stage' | 'chat' | 'players'>('stage');
  const [unreadChat, setUnreadChat] = useState(0);
  const [chatInput, setChatInput] = useState('');
  const [copied, setCopied] = useState(false);
  const [qrOpen, setQrOpen] = useState(false);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [launchSplash, setLaunchSplash] = useState(false);
  const [reconnecting, setReconnecting] = useState(false);
  const [startingGame, setStartingGame] = useState(false);
  const [addingBot, setAddingBot] = useState(false);
  const [togglingReady, setTogglingReady] = useState(false);
  const [leavingRoom, setLeavingRoom] = useState(false);
  const [bannerError, setBannerError] = useState<string | null>(null);
  const [avatarBubbles, setAvatarBubbles] = useState<
    Record<string, { id: string; text: string }>
  >({});

  const tabRef = useRef(tab);
  tabRef.current = tab;

  useEffect(() => {
    if (tab === 'chat') setUnreadChat(0);
  }, [tab]);

  useEffect(() => {
    if (!soundEnabled) stopAnnouncement();
  }, [soundEnabled]);

  useEffect(() => {
    const socket = getChaosSocket();
    let disposed = false;
    let reconnectInFlight = false;
    let reconnectPending = false;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    let ackWatchdog: ReturnType<typeof setTimeout> | null = null;
    let appState = AppState.currentState;

    const isTerminalRoomError = (error?: string): boolean => {
      if (!error) return false;
      return /room no longer exists|room not found|session expired|invalid or expired session|player no longer in room|player was removed|session does not match|missing reconnection credentials/i.test(
        error
      );
    };

    const clearReconnectTimers = () => {
      if (retryTimer) {
        clearTimeout(retryTimer);
        retryTimer = null;
      }
      if (ackWatchdog) {
        clearTimeout(ackWatchdog);
        ackWatchdog = null;
      }
    };

    const getSessionToken = async (): Promise<string | null> => {
      const store = useChaosStore.getState();
      if (store.room?.code === code && store.sessionToken) {
        return store.sessionToken;
      }
      const raw = await getStoredItem(roomSessionKey(code));
      if (!raw) return null;
      try {
        const saved = JSON.parse(raw) as { playerId?: string; sessionToken?: string };
        return typeof saved.sessionToken === 'string' && saved.sessionToken.trim()
          ? saved.sessionToken
          : null;
      } catch {
        return null;
      }
    };

    const scheduleRetry = (delayMs = 2000) => {
      if (disposed || retryTimer) return;
      retryTimer = setTimeout(() => {
        retryTimer = null;
        if (disposed) return;
        if (AppState.currentState === 'active') {
          resumeChaosSocket();
          void tryReconnect({ force: true });
        }
      }, delayMs);
    };

    const tryReconnect = async (opts: { force?: boolean } = {}) => {
      if (disposed || !code) return;
      const store = useChaosStore.getState();
      if (!opts.force && store.room?.code === code && socket.connected) {
        return;
      }
      if (reconnectInFlight) {
        reconnectPending = true;
        return;
      }

      const sessionToken = await getSessionToken();
      if (disposed) return;
      if (!sessionToken) {
        if (!useChaosStore.getState().room) {
          router.replace({ pathname: '/room/join', params: { code } });
        }
        return;
      }

      reconnectInFlight = true;
      reconnectPending = false;
      const hadRoom = useChaosStore.getState().room?.code === code;
      if (!hadRoom) {
        setReconnecting(true);
      }

      if (ackWatchdog) {
        clearTimeout(ackWatchdog);
      }
      let settled = false;
      ackWatchdog = setTimeout(() => {
        ackWatchdog = null;
        if (disposed || settled) return;
        settled = true;
        reconnectInFlight = false;
        // Half-open zombie socket after OS backgrounding: force a fresh transport
        forceCycleChaosSocket();
        scheduleRetry(2500);
      }, 5500);

      socket.emit(
        'player:reconnect',
        { roomCode: code, sessionToken },
        (res) => {
          if (ackWatchdog) {
            clearTimeout(ackWatchdog);
            ackWatchdog = null;
          }
          if (disposed || settled) return;
          settled = true;
          reconnectInFlight = false;
          setReconnecting(false);

          if (res?.ok && res.data) {
            if (retryTimer) {
              clearTimeout(retryTimer);
              retryTimer = null;
            }
            reconnectPending = false;
            setBannerError(null);
            setSession({
              room: res.data.room,
              playerId: res.data.playerId,
              sessionToken,
            });
            setGameState(res.data.gameState);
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
            void removeStoredItem(roomSessionKey(code));
            clearRoom();
            useToastStore
              .getState()
              .push(res?.error || 'This room is no longer active.', 'error');
            router.replace({ pathname: '/room/join', params: { code } });
            return;
          }

          // Transient disconnect/timeout: keep room mounted and retry automatically
          scheduleRetry(2000);
          if (reconnectPending && !disposed) {
            reconnectPending = false;
            void tryReconnect({ force: true });
          }
        }
      );
    };

    void tryReconnect({ force: false });

    const onConnect = () => {
      void tryReconnect({ force: true });
    };

    const appStateSub = AppState.addEventListener('change', (nextState) => {
      const prevState = appState;
      appState = nextState;
      if (prevState !== 'active' && nextState === 'active') {
        resumeChaosSocket();
        void tryReconnect({ force: true });
      }
    });

    const onRoomUpdated = (nextRoom: Parameters<typeof setRoom>[0]) => {
      setRoom(nextRoom);
      if (nextRoom?.status === 'lobby') {
        setGameState(null);
        setResults(null);
        setKingsPrivate(null);
        setImposterPrivate(null);
        setDoodlPrivate(null);
        setUnoPrivate(null);
      }
    };
    const onGameStarted = (st: ActiveGameState) => {
      triggerHaptic('success');
      setResults(null);
      setKingsPrivate(null);
      setImposterPrivate(null);
      setDoodlPrivate(null);
      setUnoPrivate(null);
      setGameState(st);
      setTab('stage');
      setLaunchSplash(true);
      const meta = GAME_CATALOG.find((g) => g.id === st.gameId);
      if (meta) {
        speakAnnouncement(
          `Entering ${meta.name}!`,
          useChaosStore.getState().soundEnabled
        );
      }
    };
    const onGameUpdated = (st: ActiveGameState) => {
      setGameState(st);
    };
    const onResults = (summary: NonNullable<Parameters<typeof setResults>[0]>) => {
      const hadResults = Boolean(useChaosStore.getState().results);
      setResults(summary);
      if (!hadResults) {
        setTab('stage');
      }
    };
    const onChat = (msg: Parameters<typeof addChatMessage>[0]) => {
      addChatMessage(msg);
      if (tabRef.current !== 'chat') {
        setUnreadChat((c) => c + 1);
      }
      if (msg.type === 'user' && msg.senderId) {
        const sid = msg.senderId;
        setAvatarBubbles((prev) => ({
          ...prev,
          [sid]: { id: msg.id, text: msg.content.slice(0, 28) },
        }));
        setTimeout(() => {
          setAvatarBubbles((prev) => {
            if (prev[sid]?.id !== msg.id) return prev;
            const copy = { ...prev };
            delete copy[sid];
            return copy;
          });
        }, 3800);
      }
    };
    const onReaction = (rx: Parameters<typeof addReaction>[0]) => {
      addReaction(rx);
      if (rx.playerId) {
        const pid = rx.playerId;
        setAvatarBubbles((prev) => ({
          ...prev,
          [pid]: { id: rx.id, text: rx.emoji },
        }));
        setTimeout(() => {
          setAvatarBubbles((prev) => {
            if (prev[pid]?.id !== rx.id) return prev;
            const copy = { ...prev };
            delete copy[pid];
            return copy;
          });
        }, 3000);
      }
    };
    const onKicked = ({ reason }: { reason: string }) => {
      disposed = true;
      clearReconnectTimers();
      useToastStore.getState().push(reason || 'Removed by the host.', 'error');
      void removeStoredItem(roomSessionKey(code));
      clearRoom();
      router.replace('/(tabs)');
    };
    const onRoomError = ({ message }: { message: string }) => {
      setBannerError(message);
    };

    socket.on('connect', onConnect);
    socket.on('room:updated', onRoomUpdated);
    socket.on('game:started', onGameStarted);
    socket.on('game:updated', onGameUpdated);
    socket.on('game:kings:private', setKingsPrivate);
    socket.on('game:imposter:private', setImposterPrivate);
    socket.on('game:doodl:private', setDoodlPrivate);
    socket.on('game:uno:private', setUnoPrivate);
    socket.on('game:results', onResults);
    socket.on('chat:message', onChat);
    socket.on('reaction:received', onReaction);
    socket.on('room:kicked', onKicked);
    socket.on('room:error', onRoomError);

    return () => {
      disposed = true;
      clearReconnectTimers();
      appStateSub.remove();
      socket.off('connect', onConnect);
      socket.off('room:updated', onRoomUpdated);
      socket.off('game:started', onGameStarted);
      socket.off('game:updated', onGameUpdated);
      socket.off('game:kings:private', setKingsPrivate);
      socket.off('game:imposter:private', setImposterPrivate);
      socket.off('game:doodl:private', setDoodlPrivate);
      socket.off('game:uno:private', setUnoPrivate);
      socket.off('game:results', onResults);
      socket.off('chat:message', onChat);
      socket.off('reaction:received', onReaction);
      socket.off('room:kicked', onKicked);
      socket.off('room:error', onRoomError);
    };
  }, [code]);

  const socket = getChaosSocket();
  const me = room?.players.find((p) => p.id === playerId);
  const isHost = Boolean(me?.isHost || (room && room.hostId === playerId));

  const copyRoomCode = async () => {
    if (!room) return;
    await Clipboard.setStringAsync(room.code);
    triggerHaptic('light');
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const shareInvite = async () => {
    if (!room) return;
    await Share.share({
      message: `Join my CHAOS party room "${room.name}"! Code: ${room.code}\nhttps://chaos.habib.ninja/room/join?code=${room.code}`,
    }).catch(() => { });
  };

  const handleLeaveRoom = useCallback(() => {
    showArcadeAlert({
      title: 'Leave Party Room?',
      message: 'You can rejoin anytime using the room code.',
      tone: 'warning',
      icon: 'exit-outline',
      buttons: [
        { text: 'Stay', style: 'cancel' },
        {
          text: 'Leave Room',
          style: 'destructive',
          onPress: () => {
            triggerHaptic('light');
            setLeavingRoom(true);
            if (code) {
              void removeStoredItem(roomSessionKey(code));
            }
            let finished = false;
            const done = () => {
              if (finished) return;
              finished = true;
              setLeavingRoom(false);
              clearRoom();
              router.replace('/(tabs)');
            };
            const timer = setTimeout(done, 1500);
            socket.emit('room:leave', () => {
              clearTimeout(timer);
              done();
            });
          },
        },
      ],
    });
  }, [clearRoom, code, socket]);

  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      handleLeaveRoom();
      return true;
    });
    return () => sub.remove();
  }, [handleLeaveRoom]);

  useEffect(() => {
    if (room?.status === 'playing') {
      setStartingGame(false);
    }
  }, [room?.status]);

  const currentPlayerReady = room?.players.find((p) => p.id === playerId)?.isReady;
  useEffect(() => {
    setTogglingReady(false);
  }, [currentPlayerReady]);

  const handleStartGame = () => {
    if (startingGame) return;
    setBannerError(null);
    setStartingGame(true);
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      setStartingGame(false);
    }, 6000);
    socket.emit('game:start', (res) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      setStartingGame(false);
      if (res && !res.ok && res.error) {
        triggerHaptic('error');
        setBannerError(res.error);
      }
    });
  };

  const stageScrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const chatScrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const chatInputRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const [isChatFocused, setIsChatFocused] = useState(false);
  const {
    containerRef: roomContainerRef,
    keyboardVisible,
    offset: kbOffset,
    onContainerLayout: onRoomContainerLayout,
    onScroll: onStageScroll,
  } = useKeyboardOffset({
    extraPadding: 10,
    scrollRef: stageScrollRef,
  });

  useEffect(() => {
    if (kbOffset > 0 && tab === 'chat') {
      const t = setTimeout(
        () => chatScrollRef.current?.scrollToEnd({ animated: true }),
        80
      );
      return () => clearTimeout(t);
    }
  }, [kbOffset, tab]);

  useEffect(() => {
    const showEv = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const s1 = Keyboard.addListener(showEv, () => {
      setTimeout(() => chatScrollRef.current?.scrollToEnd({ animated: true }), 80);
    });
    return () => {
      s1.remove();
    };
  }, []);

  const handleSendChat = () => {
    const clean = chatInput.trim();
    if (!clean) return;
    setChatInput('');
    requestAnimationFrame(() => {
      chatInputRef.current?.focus();
    });
    socket.emit('chat:send', { content: clean }, (res) => {
      if (!res?.ok) {
        setChatInput((cur) => (cur ? cur : clean));
      }
      requestAnimationFrame(() => {
        chatInputRef.current?.focus();
      });
    });
  };

  const selectedGameMeta = room
    ? GAME_CATALOG.find((g) => g.id === room.selectedGame)
    : undefined;
  const celebrationEvent = room
    ? detectWinFromResults(results) ?? detectWinFromGameState(gameState, room)
    : null;

  const renderActiveGame = (header?: React.ReactNode) => {
    if (!room || !gameState) {
      return (
        <View style={styles.loadingWrap}>
          <ActivityIndicator size="large" color={colors.orange} />
          <Text style={styles.loadingText}>Loading game arena…</Text>
        </View>
      );
    }

    switch (gameState.gameId) {
      case 'truth-dare':
        return (
          <TruthDareView
            room={room}
            state={gameState}
            playerId={playerId}
            isHost={isHost}
          />
        );
      case 'kings-game':
        return (
          <KingsGameView
            room={room}
            state={gameState}
            priv={kingsPrivate}
            playerId={playerId}
            isHost={isHost}
          />
        );
      case 'who-said-that':
        return (
          <WhoSaidThatView
            room={room}
            state={gameState}
            playerId={playerId}
            isHost={isHost}
          />
        );
      case 'imposter':
        return (
          <ImposterView
            room={room}
            state={gameState as ImposterState}
            priv={imposterPrivate}
            playerId={playerId}
            isHost={isHost}
          />
        );
      case 'uno':
        return (
          <UnoView
            room={room}
            state={gameState as UnoState}
            priv={unoPrivate}
            playerId={playerId}
          />
        );
      case 'ludo':
        return (
          <LudoView
            state={gameState as LudoState}
            playerId={playerId}
            isHost={isHost}
          />
        );
      case 'doodl':
        return (
          <DoodlView
            room={room}
            state={gameState as DoodlState}
            priv={doodlPrivate}
            playerId={playerId}
            isHost={isHost}
            header={header}
          />
        );
      case 'tic-tac-toe':
        return (
          <TicTacToeView
            room={room}
            state={gameState as TicTacToeState}
            playerId={playerId}
            isHost={isHost}
          />
        );
      case 'dots-and-boxes':
        return (
          <DotsAndBoxesView
            room={room}
            state={gameState as DotsAndBoxesState}
            playerId={playerId}
          />
        );
      case 'chess':
        return (
          <ChessView
            room={room}
            state={gameState as ChessState}
            playerId={playerId}
            isHost={isHost}
          />
        );
      case 'rock-paper-scissors':
        return (
          <RpsView
            room={room}
            state={gameState as RockPaperScissorsState}
            playerId={playerId}
            isHost={isHost}
          />
        );
      case 'memory-match':
        return (
          <MemoryView
            room={room}
            state={gameState as MemoryMatchState}
            playerId={playerId}
          />
        );
      case 'connect-4':
        return (
          <Connect4View
            room={room}
            state={gameState as Connect4State}
            playerId={playerId}
            isHost={isHost}
          />
        );
      case 'hangman':
        return (
          <HangmanView
            room={room}
            state={gameState as HangmanState}
            playerId={playerId}
            isHost={isHost}
          />
        );
      case 'battleship':
        return (
          <BattleshipView
            room={room}
            state={gameState as BattleshipState}
            playerId={playerId}
          />
        );
      case 'checkers':
        return (
          <CheckersView
            room={room}
            state={gameState as CheckersState}
            playerId={playerId}
            isHost={isHost}
          />
        );
      default:
        return (
          <PartyGameView
            room={room}
            state={gameState as PartyGameState}
            playerId={playerId}
            isHost={isHost}
          />
        );
    }
  };

  const isDoodlStage =
    tab === 'stage' && room?.status === 'playing' && gameState?.gameId === 'doodl';

  const roomHeader = !room ? null : (
    <>
      {/* Top Room Header (scrolls naturally with content) */}
      <View style={styles.topBar}>
        <View style={{ flex: 1 }}>
          <Text style={styles.roomTitle} numberOfLines={1}>
            {room.name}
          </Text>
          <View style={styles.codeRow}>
            <Pressable style={styles.codeChip} onPress={copyRoomCode}>
              <Text style={styles.codeText}>
                {copied ? '✓ COPIED' : `#${room.code}`}
              </Text>
            </Pressable>
            <Pressable
              style={styles.miniActionBtn}
              onPress={() => {
                triggerHaptic('light');
                setQrOpen(true);
              }}
            >
              <Ionicons name="qr-code-outline" size={14} color={colors.lime} />
              <Text style={styles.miniActionText}>QR</Text>
            </Pressable>
            <Pressable
              style={styles.miniActionBtn}
              onPress={() => {
                triggerHaptic('light');
                setInviteOpen(true);
              }}
            >
              <Ionicons name="person-add-outline" size={14} color={colors.purple} />
              <Text style={styles.miniActionText}>Invite</Text>
            </Pressable>
            <Pressable style={styles.miniActionBtn} onPress={shareInvite}>
              <Ionicons name="share-social-outline" size={14} color={colors.text} />
            </Pressable>
          </View>
        </View>

        <Pressable style={styles.iconBtn} onPress={toggleSound}>
          <Ionicons
            name={soundEnabled ? 'volume-high' : 'volume-mute'}
            size={18}
            color={soundEnabled ? colors.lime : colors.textMuted}
          />
        </Pressable>

        {isHost && room.status === 'playing' && (
          <Pressable
            style={styles.endBtn}
            onPress={() =>
              showArcadeAlert({
                title: 'End Current Match?',
                message: 'Return everyone to results/lobby?',
                tone: 'warning',
                icon: 'stop-circle-outline',
                buttons: [
                  { text: 'Cancel', style: 'cancel' },
                  {
                    text: 'End Match',
                    style: 'destructive',
                    onPress: () => {
                      socket.emit('game:end');
                    },
                  },
                ],
              })
            }
          >
            <Text style={styles.endBtnText}>End</Text>
          </Pressable>
        )}

        <Pressable style={styles.leaveBtn} disabled={leavingRoom} onPress={handleLeaveRoom}>
          {leavingRoom ? (
            <ActivityIndicator size="small" color={colors.error} />
          ) : (
            <Ionicons name="exit-outline" size={18} color={colors.error} />
          )}
        </Pressable>
      </View>

      {/* Prominent Full-Width Voice Chat Section */}
      <View style={styles.voiceSection}>
        <MobileVoiceBar />
      </View>

      {/* Segment Switcher */}
      <View style={styles.tabBar}>
        <Pressable
          style={[styles.tabItem, tab === 'stage' && styles.tabItemActive]}
          onPress={() => setTab('stage')}
        >
          <Text style={[styles.tabLabel, tab === 'stage' && styles.tabLabelActive]}>
            {room.status === 'lobby' ? '🕹️ Lobby' : '🎮 Stage'}
          </Text>
        </Pressable>

        <Pressable
          style={[styles.tabItem, tab === 'chat' && styles.tabItemActive]}
          onPress={() => setTab('chat')}
        >
          <Text style={[styles.tabLabel, tab === 'chat' && styles.tabLabelActive]}>
            💬 Chat {unreadChat > 0 ? `(${unreadChat})` : ''}
          </Text>
        </Pressable>

        <Pressable
          style={[styles.tabItem, tab === 'players' && styles.tabItemActive]}
          onPress={() => setTab('players')}
        >
          <Text style={[styles.tabLabel, tab === 'players' && styles.tabLabelActive]}>
            👥 Squad ({room.players.length})
          </Text>
        </Pressable>
      </View>

      {bannerError ? (
        <Pressable
          style={styles.errorBanner}
          onPress={() => setBannerError(null)}
        >
          <Text style={styles.errorBannerText}>⚠️ {bannerError} (tap to dismiss)</Text>
        </Pressable>
      ) : null}
    </>
  );

  return (
    <MobileVoiceProvider>
      {!room || reconnecting ? (
        <SafeAreaView style={styles.loadingWrap}>
          <ActivityIndicator size="large" color={colors.orange} />
          <Text style={styles.loadingText}>Connecting to Room {code}…</Text>
        </SafeAreaView>
      ) : (
      <SafeAreaView style={styles.screen} edges={['top', 'bottom']}>
      {/* 3-2-1 CHAOS! Launch Countdown Overlay */}
      <LaunchCountdownOverlay
        active={launchSplash}
        gameName={selectedGameMeta?.name}
        onDone={() => setLaunchSplash(false)}
      />

      {/* Global Victory Celebration Overlay (all games) */}
      <VictoryCelebration event={celebrationEvent} />

      {/* QR & Invite Friends Modals */}
      <QrInviteModal
        code={room.code}
        open={qrOpen}
        onClose={() => setQrOpen(false)}
      />
      <InviteFriendsModal
        open={inviteOpen}
        roomCode={room.code}
        onClose={() => setInviteOpen(false)}
      />

      {/* Floating Reactions Overlay */}
      {reactions.length > 0 && (
        <View style={styles.floatingRxBar} pointerEvents="none">
          {reactions.slice(-5).map((rx) => (
            <View key={rx.id} style={styles.rxToast}>
              <Text style={styles.rxToastText}>
                {rx.emoji} {rx.playerName}
              </Text>
            </View>
          ))}
        </View>
      )}

      {/* MAIN STAGE */}
      <View ref={roomContainerRef} style={{ flex: 1 }} onLayout={onRoomContainerLayout}>
        {isDoodlStage && renderActiveGame(roomHeader)}

        {tab === 'stage' && !isDoodlStage && (
          <View style={{ flex: 1, paddingBottom: kbOffset }}>
          <ScrollView
            ref={stageScrollRef}
            style={{ flex: 1 }}
            contentContainerStyle={styles.roomScrollContent}
            keyboardShouldPersistTaps="handled"
            onScroll={onStageScroll}
            scrollEventThrottle={16}
          >
            {roomHeader}

            {room.status === 'lobby' && (
              <View style={styles.lobbyScroll}>
                {/* Selected Game Cartridge Card */}
                <ArcadeCard noPadding accentBorder="rgba(255,101,72,0.45)">
                  <GameArtwork gameId={room.selectedGame} height={124} />
                  <View style={styles.lobbyHeroBody}>
                    <Text style={styles.kicker}>SELECTED ARCADE MODE</Text>
                    <Text style={styles.gameTitle}>
                      {selectedGameMeta?.name ?? room.selectedGame}
                    </Text>
                    <Text style={styles.gameSub}>
                      {selectedGameMeta?.description}
                    </Text>
                    <Text style={styles.gameMeta}>
                      👥 {selectedGameMeta?.minPlayers}–{selectedGameMeta?.maxPlayers} players •{' '}
                      {room.players.length} in lobby
                    </Text>

                    <View style={styles.lobbyActions}>
                      <ArcadeButton
                        label={
                          togglingReady
                            ? 'Updating…'
                            : me?.isReady
                              ? '✓ Ready!'
                              : 'Tap When Ready'
                        }
                        variant={me?.isReady ? 'lime' : 'secondary'}
                        size="sm"
                        loading={togglingReady}
                        style={{ flex: 1 }}
                        onPress={() => {
                          setTogglingReady(true);
                          const timer = setTimeout(() => setTogglingReady(false), 1500);
                          socket.emit('room:ready', { isReady: !me?.isReady }, () => {
                            clearTimeout(timer);
                            setTogglingReady(false);
                          });
                        }}
                      />

                      {isHost && (
                        <ArcadeButton
                          label={addingBot ? 'Adding…' : '+ AI Bot'}
                          variant="purple"
                          size="sm"
                          loading={addingBot}
                          icon={<Ionicons name="hardware-chip-outline" size={15} color="#101014" />}
                          onPress={() => {
                            if (addingBot) return;
                            setAddingBot(true);
                            let settled = false;
                            const timer = setTimeout(() => {
                              if (settled) return;
                              settled = true;
                              setAddingBot(false);
                            }, 6000);
                            socket.emit('room:bot:add', (res) => {
                              if (settled) return;
                              settled = true;
                              clearTimeout(timer);
                              setAddingBot(false);
                              if (res && !res.ok && res.error) {
                                setBannerError(res.error);
                              }
                            });
                          }}
                        />
                      )}
                    </View>

                    {isHost ? (
                      (() => {
                        const minP = GAME_CATALOG.find((g) => g.id === room.selectedGame)?.minPlayers ?? 2;
                        const needMore = room.players.length < minP;
                        return (
                          <ArcadeButton
                            label={
                              startingGame
                                ? 'STARTING…'
                                : needMore
                                  ? `NEED ${minP}+ PLAYERS TO START`
                                  : 'START MATCH'
                            }
                            size="lg"
                            fullWidth
                            loading={startingGame}
                            disabled={needMore}
                            icon={needMore ? undefined : <Ionicons name="play" size={18} color="#101014" />}
                            onPress={handleStartGame}
                          />
                        );
                      })()
                    ) : (
                      <Text style={styles.waitHostText}>
                        Waiting for host to launch the match…
                      </Text>
                    )}
                  </View>
                </ArcadeCard>

                {/* Host Game Switcher & Separate Match Rules Card */}
                {isHost && (
                  <>
                    <LobbyGameSwitcher
                      selectedGame={room.selectedGame}
                      playerCount={room.players.length}
                      onSelect={(gameId) => socket.emit('game:select', { gameId })}
                    />

                    <ArcadeCard style={{ gap: 12 }}>
                      <Text style={styles.sectionHeader}>
                        Match Rules &amp; Room Settings
                      </Text>

                      {/* Game-Specific Lobby Panels (1:1 Website Parity) */}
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
                            socket.emit('room:settings:update', {
                              doodlSettings: partial,
                            })
                          }
                        />
                      )}

                      {room.selectedGame === 'uno' && (
                        <UnoLobbySettings
                          settings={room.settings.unoSettings}
                          onUpdate={(partial) =>
                            socket.emit('room:settings:update', {
                              unoSettings: partial,
                            })
                          }
                        />
                      )}

                      {room.selectedGame === 'who-said-that' && (
                        <View style={styles.subSettingsBox}>
                          <Text style={styles.subSettingsTitle}>
                            🎭 Who Said That? Options
                          </Text>
                          <View style={styles.rowBtns}>
                            {(
                              [
                                { v: 'classic', l: 'Classic (All)' },
                                { v: 'spotlight', l: 'Spotlight (1)' },
                              ] as const
                            ).map((m) => (
                              <Pressable
                                key={m.v}
                                style={[
                                  styles.settingChip,
                                  room.settings.anonymousMode === m.v &&
                                  styles.settingChipActive,
                                ]}
                                onPress={() =>
                                  socket.emit('room:settings:update', {
                                    anonymousMode: m.v,
                                  })
                                }
                              >
                                <Text style={styles.settingChipText}>{m.l}</Text>
                              </Pressable>
                            ))}
                          </View>
                          <View style={styles.switchLine}>
                            <Text style={styles.switchLabel}>
                              Reveal True Authors After Vote
                            </Text>
                            <Switch
                              value={room.settings.revealAuthorsInAnonymous}
                              onValueChange={(v) => {
                                socket.emit('room:settings:update', {
                                  revealAuthorsInAnonymous: v,
                                });
                              }}
                              trackColor={{
                                false: colors.surfaceSecondary,
                                true: colors.purple,
                              }}
                            />
                          </View>
                        </View>
                      )}

                      {room.selectedGame === 'kings-game' && (
                        <View style={styles.switchLine}>
                          <Text style={styles.switchLabel}>
                            Prevent Back-to-Back Repeat King
                          </Text>
                          <Switch
                            value={room.settings.noConsecutiveKing}
                            onValueChange={(v) => {
                              socket.emit('room:settings:update', {
                                noConsecutiveKing: v,
                              });
                            }}
                            trackColor={{
                              false: colors.surfaceSecondary,
                              true: colors.purple,
                            }}
                          />
                        </View>
                      )}

                      {/* Chess Blitz Clock */}
                      {room.selectedGame === 'chess' && (
                        <View style={{ gap: 6 }}>
                          <Text style={styles.sectionHeader}>Blitz Clock</Text>
                          <View style={styles.rowBtns}>
                            {[0, 60, 180, 300].map((sec) => {
                              const active = (room.settings.chessTimeControlSec ?? 0) === sec;
                              return (
                                <Pressable
                                  key={sec}
                                  style={[styles.settingChip, active && styles.settingChipActive]}
                                  onPress={() =>
                                    socket.emit('room:settings:update', { chessTimeControlSec: sec })
                                  }
                                >
                                  <Text style={styles.settingChipText}>
                                    {sec === 0 ? 'Off' : `${sec / 60}m`}
                                  </Text>
                                </Pressable>
                              );
                            })}
                          </View>
                        </View>
                      )}

                      {/* Memory Match Grid Size & Theme */}
                      {room.selectedGame === 'memory-match' && (
                        <View style={{ gap: 8 }}>
                          <Text style={styles.sectionHeader}>Grid Size</Text>
                          <View style={styles.rowBtns}>
                            {(['4x4', '4x6', '6x6'] as const).map((sz) => {
                              const active = (room.settings.memorySettings?.gridSize ?? '4x4') === sz;
                              return (
                                <Pressable
                                  key={sz}
                                  style={[styles.settingChip, active && styles.settingChipActive]}
                                  onPress={() =>
                                    socket.emit('room:settings:update', {
                                      memorySettings: {
                                        gridSize: sz,
                                        themeId: room.settings.memorySettings?.themeId ?? MEMORY_DECK_THEMES[0].id,
                                      },
                                    })
                                  }
                                >
                                  <Text style={styles.settingChipText}>{sz}</Text>
                                </Pressable>
                              );
                            })}
                          </View>
                          <Text style={styles.sectionHeader}>Card Theme</Text>
                          <View style={styles.rowBtns}>
                            {MEMORY_DECK_THEMES.map((t) => {
                              const active =
                                (room.settings.memorySettings?.themeId ?? MEMORY_DECK_THEMES[0].id) === t.id;
                              return (
                                <Pressable
                                  key={t.id}
                                  style={[styles.settingChip, active && styles.settingChipActive]}
                                  onPress={() =>
                                    socket.emit('room:settings:update', {
                                      memorySettings: {
                                        gridSize: room.settings.memorySettings?.gridSize ?? '4x4',
                                        themeId: t.id,
                                      },
                                    })
                                  }
                                >
                                  <Text style={styles.settingChipText}>{t.name}</Text>
                                </Pressable>
                              );
                            })}
                          </View>
                        </View>
                      )}

                      {/* Who Said That? Messages per Player */}
                      {room.selectedGame === 'who-said-that' && (
                        <View style={{ gap: 6 }}>
                          <Text style={styles.sectionHeader}>Messages / Player</Text>
                          <View style={styles.rowBtns}>
                            {[1, 2, 3, 5].map((cnt) => {
                              const active = (room.settings.anonymousMessagesPerPlayer ?? 1) === cnt;
                              return (
                                <Pressable
                                  key={cnt}
                                  style={[styles.settingChip, active && styles.settingChipActive]}
                                  onPress={() =>
                                    socket.emit('room:settings:update', {
                                      anonymousMessagesPerPlayer: cnt,
                                    })
                                  }
                                >
                                  <Text style={styles.settingChipText}>{cnt}</Text>
                                </Pressable>
                              );
                            })}
                          </View>
                        </View>
                      )}

                      {/* Allow Player Submissions Toggle */}
                      <View style={styles.switchLine}>
                        <Text style={styles.switchLabel}>Allow player submissions</Text>
                        <Switch
                          value={room.settings.allowPlayerSubmissions}
                          onValueChange={(v) => {
                            socket.emit('room:settings:update', { allowPlayerSubmissions: v });
                          }}
                          trackColor={{ false: colors.surfaceSecondary, true: colors.lime }}
                        />
                      </View>

                      {/* Global Room Settings */}
                      <Text style={styles.sectionHeader}>Spice &amp; Round Timer</Text>
                      <View style={styles.rowBtns}>
                        {CONTENT_INTENSITIES.map((lvl: ContentIntensity) => {
                          const active = room.settings.intensity === lvl;
                          return (
                            <Pressable
                              key={lvl}
                              style={[
                                styles.settingChip,
                                active && styles.settingChipActive,
                              ]}
                              onPress={() =>
                                socket.emit('room:settings:update', {
                                  intensity: lvl,
                                })
                              }
                            >
                              <Text style={styles.settingChipText}>{lvl}</Text>
                            </Pressable>
                          );
                        })}
                      </View>

                      <View style={styles.rowBtns}>
                        {[0, 15, 30, 45, 60, 90].map((sec) => {
                          const active = room.settings.timerSeconds === sec;
                          return (
                            <Pressable
                              key={sec}
                              style={[
                                styles.settingChip,
                                active && styles.settingChipActive,
                              ]}
                              onPress={() =>
                                socket.emit('room:settings:update', {
                                  timerSeconds: sec,
                                })
                              }
                            >
                              <Text style={styles.settingChipText}>
                                {sec === 0 ? 'No Timer' : `${sec}s`}
                              </Text>
                            </Pressable>
                          );
                        })}
                      </View>

                      <View style={styles.switchLine}>
                        <Text style={styles.switchLabel}>Lock Room Joins</Text>
                        <Switch
                          value={room.settings.isLocked}
                          onValueChange={(v) => {
                            socket.emit('room:settings:update', { isLocked: v });
                          }}
                          trackColor={{
                            false: colors.surfaceSecondary,
                            true: colors.orange,
                          }}
                        />
                      </View>
                    </ArcadeCard>
                  </>
                )}

                {/* Party Roster Preview with Live Speech/Emoji Bubbles */}
                <ArcadeCard style={{ gap: 10 }}>
                  <View style={styles.rosterTop}>
                    <Text style={styles.sectionHeader}>
                      Party Roster ({room.players.length}/{room.settings.maxPlayers})
                    </Text>
                    <ArcadeButton
                      label="+ Invite Friends"
                      variant="secondary"
                      size="sm"
                      onPress={() => setInviteOpen(true)}
                    />
                  </View>

                  {room.players.map((p) => {
                    const bubble = avatarBubbles[p.id];
                    return (
                      <View key={p.id} style={styles.playerRow}>
                        <AvatarBadge
                          avatarId={p.avatarId}
                          size="sm"
                          isOnline={p.presence !== 'disconnected'}
                        />
                        <View style={{ flex: 1 }}>
                          <Text style={styles.pName}>
                            {p.nickname} {p.isHost ? '👑' : ''} {p.isBot ? '🤖' : ''}
                          </Text>
                          <Text style={styles.pMeta}>
                            {p.isReady ? '✓ Ready' : 'Waiting'} • {p.score} pts
                          </Text>
                        </View>
                        {bubble && (
                          <View style={styles.bubblePill}>
                            <Text style={styles.bubbleText} numberOfLines={1}>
                              {bubble.text}
                            </Text>
                          </View>
                        )}
                        {isHost && p.isBot && (
                          <Pressable
                            style={styles.removeBotBtn}
                            onPress={() =>
                              socket.emit('room:bot:remove', { botId: p.id })
                            }
                          >
                            <Text style={styles.removeBotText}>Remove</Text>
                          </Pressable>
                        )}
                      </View>
                    );
                  })}
                </ArcadeCard>
              </View>
            )}

            {room.status === 'playing' && renderActiveGame()}

            {room.status === 'results' && results && (
              <ResultsView
                results={results}
                isHost={isHost}
                myPlayerId={playerId}
              />
            )}
          </ScrollView>
          </View>
        )}

        {tab === 'chat' && (
          <View style={{ flex: 1, paddingBottom: kbOffset }}>
            <ScrollView
              ref={chatScrollRef}
              style={{ flex: 1 }}
              contentContainerStyle={styles.roomScrollContent}
              keyboardShouldPersistTaps="always"
              keyboardDismissMode="none"
              onContentSizeChange={() =>
                chatScrollRef.current?.scrollToEnd({ animated: true })
              }
            >
              {roomHeader}
              <View style={styles.chatList}>
              {chatMessages.length === 0 ? (
                <Text style={styles.emptyChat}>
                  No messages yet. Say hi or talk trash!
                </Text>
              ) : (
                chatMessages.map((msg) =>
                  msg.type === 'system' ? (
                    <View key={msg.id} style={styles.sysPill}>
                      <Text style={styles.sysMsg}>{msg.content}</Text>
                    </View>
                  ) : (
                    <View
                      key={msg.id}
                      style={[
                        styles.chatBubble,
                        msg.senderId === playerId && styles.chatBubbleMe,
                      ]}
                    >
                      <Text style={styles.chatAuthor}>{msg.senderName}</Text>
                      <Text style={styles.chatBody}>{msg.content}</Text>
                    </View>
                  )
                )
              )}
              </View>
            </ScrollView>

            <Pressable
              style={styles.chatComposer}
              onPress={() => chatInputRef.current?.focus()}
            >
              <TextInput
                ref={chatInputRef}
                value={chatInput}
                onChangeText={setChatInput}
                onSubmitEditing={handleSendChat}
                onFocus={() => {
                  setIsChatFocused(true);
                  setTimeout(
                    () => chatScrollRef.current?.scrollToEnd({ animated: true }),
                    120
                  );
                }}
                onBlur={() => setIsChatFocused(false)}
                submitBehavior="submit"
                returnKeyType="send"
                editable={room.settings.enableChat}
                placeholder={
                  room.settings.enableChat
                    ? 'Send a message…'
                    : 'Chat disabled by host'
                }
                placeholderTextColor={colors.textMuted}
                maxLength={300}
                style={[styles.chatInput, isChatFocused && styles.chatInputFocused]}
              />
              <Pressable style={styles.chatSendBtn} onPress={handleSendChat}>
                <Ionicons name="send" size={18} color="#101014" />
              </Pressable>
            </Pressable>
          </View>
        )}

        {tab === 'players' && (
          <ScrollView
            style={{ flex: 1 }}
            contentContainerStyle={styles.roomScrollContent}
            keyboardShouldPersistTaps="handled"
          >
            {roomHeader}
            <View style={styles.lobbyScroll}>
            <ArcadeCard style={{ gap: 10 }}>
              <View style={styles.rosterTop}>
                <Text style={styles.sectionHeader}>
                  Players ({room.players.length}/{room.settings.maxPlayers})
                </Text>
                <View style={{ flexDirection: 'row', gap: 6 }}>
                  <ArcadeButton
                    label="Invite"
                    variant="secondary"
                    size="sm"
                    onPress={() => setInviteOpen(true)}
                  />
                  {isHost && room.status === 'lobby' && (
                    <ArcadeButton
                      label="🤖 + Bot"
                      variant="purple"
                      size="sm"
                      onPress={() => socket.emit('room:bot:add')}
                    />
                  )}
                </View>
              </View>

              {room.players.map((p) => (
                <View key={p.id} style={styles.playerRow}>
                  <AvatarBadge
                    avatarId={p.avatarId}
                    size="sm"
                    isOnline={p.presence !== 'disconnected'}
                  />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.pName}>
                      {p.nickname} {p.id === playerId ? '(You)' : ''}{' '}
                      {p.isHost ? '👑' : ''} {p.isBot ? '🤖' : ''}
                    </Text>
                    <Text style={styles.pMeta}>
                      {p.score} pts • {p.presence}
                    </Text>
                  </View>

                  {isHost && p.id !== playerId && (
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, justifyContent: 'flex-end' }}>
                      {!p.isBot && (
                        <Pressable
                          style={styles.removeBotBtn}
                          onPress={() =>
                            showArcadeAlert({
                              title: `Voice Ban ${p.nickname}?`,
                              message:
                                'Auto-mute & ban them for spoiling the answer (-50 pts). Only you can unmute them.',
                              tone: 'danger',
                              icon: 'ban-outline',
                              buttons: [
                                { text: 'Cancel', style: 'cancel' },
                                {
                                  text: 'Unmute',
                                  onPress: () => {
                                    socket.emit('voice:host:unmute', { targetPlayerId: p.id });
                                  },
                                },
                                {
                                  text: 'Ban & Mute',
                                  style: 'destructive',
                                  onPress: () => {
                                    socket.emit('voice:host:ban', {
                                      targetPlayerId: p.id,
                                      reason: 'Said the secret answer in voice!',
                                    });
                                  },
                                },
                              ],
                            })
                          }
                        >
                          <Text style={styles.removeBotText}>Voice Ban</Text>
                        </Pressable>
                      )}
                      {!p.isBot && (
                        <Pressable
                          style={styles.smallBtn}
                          onPress={() =>
                            showArcadeAlert({
                              title: 'Transfer Host?',
                              message: `Make ${p.nickname} the new room host?`,
                              tone: 'info',
                              icon: 'ribbon-outline',
                              buttons: [
                                { text: 'Cancel', style: 'cancel' },
                                {
                                  text: 'Transfer',
                                  onPress: () => {
                                    socket.emit('room:host:transfer', {
                                      targetPlayerId: p.id,
                                    });
                                  },
                                },
                              ],
                            })
                          }
                        >
                          <Text style={styles.smallBtnText}>Crown</Text>
                        </Pressable>
                      )}
                      <Pressable
                        style={styles.removeBotBtn}
                        onPress={() =>
                          p.isBot
                            ? socket.emit('room:bot:remove', { botId: p.id })
                            : showArcadeAlert({
                              title: `Kick ${p.nickname}?`,
                              message: 'They will be removed from this room.',
                              tone: 'danger',
                              icon: 'person-remove-outline',
                              buttons: [
                                { text: 'Cancel', style: 'cancel' },
                                {
                                  text: 'Kick',
                                  style: 'destructive',
                                  onPress: () => {
                                    socket.emit('room:kick', { targetPlayerId: p.id });
                                  },
                                },
                              ],
                            })
                        }
                      >
                        <Text style={styles.removeBotText}>
                          {p.isBot ? 'Remove' : 'Kick'}
                        </Text>
                      </Pressable>
                    </View>
                  )}
                </View>
              ))}
            </ArcadeCard>
            </View>
          </ScrollView>
        )}
      </View>

      {/* Bottom Quick Emoji Reaction Strip (hidden while typing so keyboard leaves maximum stage room) */}
      {tab === 'stage' && !keyboardVisible && (
        <View style={styles.reactionStrip}>
          {REACTION_EMOJIS.map((emoji: ReactionEmoji) => (
            <Pressable
              key={emoji}
              style={styles.emojiBtn}
              onPress={() => {
                triggerHaptic('light');
                socket.emit('reaction:send', { emoji });
              }}
            >
              <Text style={styles.emojiText}>{emoji}</Text>
            </Pressable>
          ))}
        </View>
      )}
      </SafeAreaView>
      )}
    </MobileVoiceProvider>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  loadingWrap: {
    flex: 1,
    backgroundColor: colors.bg,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
  },
  loadingText: { color: colors.textSecondary, fontSize: 14, fontWeight: '800' },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: 13,
    paddingVertical: 9,
    backgroundColor: '#15151B',
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  roomTitle: { color: colors.text, fontSize: 15.5, fontWeight: '900' },
  codeRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 5, marginTop: 4 },
  codeChip: {
    backgroundColor: '#22212A',
    paddingHorizontal: 8,
    paddingVertical: 3.5,
    borderRadius: 7,
    borderWidth: 1,
    borderColor: 'rgba(197,243,106,0.35)',
  },
  codeText: { color: colors.lime, fontSize: 11, fontWeight: '900', letterSpacing: 1 },
  miniActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: '#22212A',
    paddingHorizontal: 8,
    paddingVertical: 3.5,
    borderRadius: 7,
    borderWidth: 1,
    borderColor: colors.border,
  },
  miniActionText: { color: colors.text, fontSize: 10.5, fontWeight: '800' },
  iconBtn: {
    width: 35,
    height: 35,
    borderRadius: 10,
    backgroundColor: '#22212A',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.border,
  },
  endBtn: {
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 9,
    backgroundColor: 'rgba(244, 189, 104, 0.16)',
    borderWidth: 1,
    borderColor: colors.warning,
  },
  endBtnText: { color: colors.warning, fontWeight: '900', fontSize: 11.5 },
  leaveBtn: {
    width: 35,
    height: 35,
    borderRadius: 10,
    backgroundColor: 'rgba(255, 98, 106, 0.14)',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.error,
  },
  voiceSection: {
    paddingHorizontal: 13,
    paddingVertical: 8,
    backgroundColor: '#15151B',
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  roomScrollContent: {
    flexGrow: 1,
  },
  tabBar: {
    flexDirection: 'row',
    backgroundColor: '#15151B',
    paddingHorizontal: 13,
    paddingTop: 8,
    paddingBottom: 8,
    gap: 8,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  tabItem: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 10,
    alignItems: 'center',
    backgroundColor: '#19191F',
    borderWidth: 1,
    borderColor: colors.border,
  },
  tabItemActive: {
    backgroundColor: colors.orange,
    borderColor: '#FF8A73',
  },
  tabLabel: { color: colors.textSecondary, fontSize: 12, fontWeight: '800' },
  tabLabelActive: { color: '#101014', fontWeight: '900' },
  errorBanner: {
    backgroundColor: 'rgba(255, 98, 106, 0.18)',
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderBottomWidth: 1,
    borderBottomColor: colors.error,
  },
  errorBannerText: { color: colors.error, fontSize: 12, fontWeight: '800' },
  floatingRxBar: {
    position: 'absolute',
    right: 12,
    bottom: 64,
    zIndex: 50,
    gap: 6,
    alignItems: 'flex-end',
  },
  rxToast: {
    backgroundColor: 'rgba(25, 25, 31, 0.94)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.border,
  },
  rxToastText: { color: colors.text, fontSize: 12, fontWeight: '800' },
  lobbyScroll: { padding: 14, gap: 14, paddingBottom: 28 },
  lobbyHeroBody: { padding: 15, gap: 10 },
  kicker: { color: colors.orange, fontSize: 10, fontWeight: '900', letterSpacing: 1.3 },
  gameTitle: { color: colors.text, fontSize: 22, fontWeight: '900', marginTop: -4 },
  gameSub: { color: colors.textSecondary, fontSize: 13, lineHeight: 18 },
  gameMeta: { color: colors.lime, fontSize: 12, fontWeight: '800' },
  lobbyActions: { flexDirection: 'row', gap: 10 },
  waitHostText: { color: colors.textSecondary, fontSize: 13, textAlign: 'center' },
  sectionHeader: { color: colors.text, fontSize: 14.5, fontWeight: '900' },
  subSettingsBox: {
    backgroundColor: '#15151B',
    borderRadius: 13,
    padding: 12,
    borderWidth: 1.5,
    borderColor: 'rgba(155,114,255,0.35)',
    gap: 10,
  },
  subSettingsTitle: { color: colors.purple, fontSize: 13, fontWeight: '900' },
  rowBtns: { flexDirection: 'row', gap: 7 },
  settingChip: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 9,
    backgroundColor: '#15151B',
    alignItems: 'center',
    borderWidth: 1.5,
    borderColor: colors.border,
  },
  settingChipActive: {
    borderColor: colors.orange,
    backgroundColor: 'rgba(255, 101, 72, 0.18)',
  },
  settingChipText: {
    color: colors.text,
    fontSize: 11.5,
    fontWeight: '800',
    textTransform: 'capitalize',
  },
  switchLine: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  switchLabel: { color: colors.text, fontSize: 12.5, fontWeight: '800' },
  rosterTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  playerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 10,
    borderRadius: 12,
    backgroundColor: '#15151B',
    borderWidth: 1,
    borderColor: colors.border,
  },
  pName: { color: colors.text, fontSize: 14, fontWeight: '800' },
  pMeta: { color: colors.textSecondary, fontSize: 11, marginTop: 1 },
  bubblePill: {
    maxWidth: 120,
    backgroundColor: 'rgba(155, 114, 255, 0.22)',
    borderWidth: 1,
    borderColor: colors.purple,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  bubbleText: { color: colors.text, fontSize: 11, fontWeight: '800' },
  smallBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: '#22212A',
  },
  smallBtnText: { color: colors.lime, fontSize: 11, fontWeight: '800' },
  removeBotBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: 'rgba(255, 98, 106, 0.16)',
  },
  removeBotText: { color: colors.error, fontSize: 11, fontWeight: '800' },
  chatList: { padding: 14, gap: 9 },
  emptyChat: {
    color: colors.textMuted,
    textAlign: 'center',
    marginTop: 32,
    fontSize: 13,
  },
  sysPill: {
    alignSelf: 'center',
    backgroundColor: 'rgba(155, 114, 255, 0.14)',
    paddingHorizontal: 11,
    paddingVertical: 4,
    borderRadius: 999,
  },
  sysMsg: { color: colors.purple, fontSize: 11.5, fontWeight: '800' },
  chatBubble: {
    alignSelf: 'flex-start',
    maxWidth: '82%',
    backgroundColor: '#19191F',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 13,
    borderWidth: 1,
    borderColor: colors.border,
  },
  chatBubbleMe: {
    alignSelf: 'flex-end',
    backgroundColor: 'rgba(255, 101, 72, 0.20)',
    borderColor: colors.orange,
  },
  chatAuthor: { color: colors.orange, fontSize: 11, fontWeight: '900' },
  chatBody: { color: colors.text, fontSize: 14, marginTop: 2 },
  chatComposer: {
    flexDirection: 'row',
    gap: 8,
    padding: 10,
    backgroundColor: '#15151B',
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  chatInput: {
    flex: 1,
    backgroundColor: '#19191F',
    color: colors.text,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: colors.border,
    fontSize: 14,
  },
  chatInputFocused: {
    borderColor: colors.orange,
    backgroundColor: '#1F1E28',
  },
  chatSendBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: colors.orange,
    alignItems: 'center',
    justifyContent: 'center',
  },
  reactionStrip: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    paddingVertical: 7,
    paddingHorizontal: 10,
    backgroundColor: '#15151B',
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  emojiBtn: { paddingHorizontal: 8, paddingVertical: 4 },
  emojiText: { fontSize: 20 },
});
