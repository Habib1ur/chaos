import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useLocalSearchParams } from 'expo-router';
import { useKeepAwake } from 'expo-keep-awake';
import * as Clipboard from 'expo-clipboard';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  CONTENT_INTENSITIES,
  GAME_CATALOG,
  REACTION_EMOJIS,
  type ActiveGameState,
  type ContentIntensity,
  type DoodlState,
  type GameId,
  type ImposterState,
  type LudoState,
  type PartyGameState,
  type ReactionEmoji,
  type UnoState,
} from '@chaos/shared';
import { roomSessionKey, useChaosStore } from '../../stores/useChaosStore';
import { getChaosSocket } from '../../lib/socket';
import { getStoredItem } from '../../lib/storage';
import { AvatarBadge } from '../../components/AvatarBadge';
import { ResultsView } from '../../components/ResultsView';
import { TruthDareView } from '../../components/games/TruthDareView';
import { KingsGameView } from '../../components/games/KingsGameView';
import { WhoSaidThatView } from '../../components/games/WhoSaidThatView';
import { PartyGameView } from '../../components/games/PartyGameView';
import { ImposterView } from '../../components/games/ImposterView';
import { UnoView } from '../../components/games/UnoView';
import { LudoView } from '../../components/games/LudoView';
import { DoodlView } from '../../components/games/DoodlView';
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
  const [reconnecting, setReconnecting] = useState(false);
  const [bannerError, setBannerError] = useState<string | null>(null);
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

    const tryReconnect = async () => {
      if (!code) return;
      if (useChaosStore.getState().room?.code === code) return;

      const raw = await getStoredItem(roomSessionKey(code));
      if (!raw) {
        router.replace({ pathname: '/room/join', params: { code } });
        return;
      }
      try {
        const saved = JSON.parse(raw) as { playerId: string; sessionToken: string };
        setReconnecting(true);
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
              setGameState(res.data.gameState);
              if (res.data.kingsPrivate) setKingsPrivate(res.data.kingsPrivate);
              if (res.data.imposterPrivate) setImposterPrivate(res.data.imposterPrivate);
              if (res.data.doodlPrivate) setDoodlPrivate(res.data.doodlPrivate);
              if (res.data.unoPrivate) setUnoPrivate(res.data.unoPrivate);
            } else {
              router.replace({ pathname: '/room/join', params: { code } });
            }
          }
        );
      } catch {
        router.replace({ pathname: '/room/join', params: { code } });
      }
    };

    void tryReconnect();

    const onConnect = () => {
      void tryReconnect();
    };
    const onRoomUpdated = (nextRoom: Parameters<typeof setRoom>[0]) => {
      setRoom(nextRoom);
      if (nextRoom?.status === 'lobby') {
        setGameState(null);
        setResults(null);
      }
    };
    const onGameStarted = (st: ActiveGameState) => {
      triggerHaptic('success');
      setResults(null);
      setGameState(st);
      setTab('stage');
      const meta = GAME_CATALOG.find((g) => g.id === st.gameId);
      if (meta) {
        speakAnnouncement(
          `Starting ${meta.name}!`,
          useChaosStore.getState().soundEnabled
        );
      }
    };
    const onGameUpdated = (st: ActiveGameState) => {
      setGameState(st);
    };
    const onResults = (summary: NonNullable<Parameters<typeof setResults>[0]>) => {
      triggerHaptic('success');
      setResults(summary);
      setTab('stage');
      if (summary.rankings[0]) {
        speakAnnouncement(
          `${summary.rankings[0].nickname} wins ${summary.gameName}!`,
          useChaosStore.getState().soundEnabled
        );
      }
    };
    const onChat = (msg: Parameters<typeof addChatMessage>[0]) => {
      addChatMessage(msg);
      if (tabRef.current !== 'chat') {
        setUnreadChat((c) => c + 1);
      }
    };
    const onReaction = (rx: Parameters<typeof addReaction>[0]) => {
      addReaction(rx);
    };
    const onKicked = ({ reason }: { reason: string }) => {
      clearRoom();
      router.replace('/(tabs)');
      setBannerError(reason);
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
    try {
      await Share.share({
        message: `Join my CHAOS party room "${room.name}"! Code: ${room.code}\nhttps://chaos.habib.ninja/room/join?code=${room.code}`,
      });
    } catch {
      // ignore
    }
  };

  const handleLeaveRoom = () => {
    triggerHaptic('light');
    socket.emit('room:leave', () => {
      clearRoom();
      router.replace('/(tabs)');
    });
    // Fallback navigation if socket is offline
    setTimeout(() => {
      if (useChaosStore.getState().room) {
        clearRoom();
        router.replace('/(tabs)');
      }
    }, 600);
  };

  const handleStartGame = () => {
    setBannerError(null);
    triggerHaptic('medium');
    socket.emit('game:start', (res) => {
      if (res && !res.ok && res.error) {
        triggerHaptic('error');
        setBannerError(res.error);
      }
    });
  };

  const handleSendChat = () => {
    const clean = chatInput.trim();
    if (!clean) return;
    socket.emit('chat:send', { content: clean }, (res) => {
      if (res?.ok) {
        setChatInput('');
      }
    });
  };

  if (!room || reconnecting) {
    return (
      <SafeAreaView style={styles.loadingWrap}>
        <ActivityIndicator size="large" color={colors.orange} />
        <Text style={styles.loadingText}>Connecting to Room {code}…</Text>
      </SafeAreaView>
    );
  }

  const selectedGameMeta = GAME_CATALOG.find((g) => g.id === room.selectedGame);

  const renderActiveGame = () => {
    if (!gameState) {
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
            state={gameState as DoodlState}
            priv={doodlPrivate}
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

  return (
    <SafeAreaView style={styles.screen} edges={['top', 'bottom']}>
      {/* Top Room Bar */}
      <View style={styles.topBar}>
        <View style={{ flex: 1 }}>
          <Text style={styles.roomTitle} numberOfLines={1}>
            {room.name}
          </Text>
          <View style={styles.codeRow}>
            <Pressable style={styles.codeChip} onPress={copyRoomCode}>
              <Text style={styles.codeText}>
                {copied ? '✓ COPIED' : `CODE: ${room.code}`}
              </Text>
            </Pressable>
            <Pressable style={styles.iconBtn} onPress={shareInvite}>
              <Ionicons name="share-social-outline" size={16} color={colors.text} />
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
            onPress={() => socket.emit('game:end')}
          >
            <Text style={styles.endBtnText}>End</Text>
          </Pressable>
        )}

        <Pressable style={styles.leaveBtn} onPress={handleLeaveRoom}>
          <Ionicons name="exit-outline" size={18} color={colors.error} />
        </Pressable>
      </View>

      {/* Segment Switcher */}
      <View style={styles.tabBar}>
        <Pressable
          style={[styles.tabItem, tab === 'stage' && styles.tabItemActive]}
          onPress={() => setTab('stage')}
        >
          <Text style={[styles.tabLabel, tab === 'stage' && styles.tabLabelActive]}>
            {room.status === 'lobby' ? 'Lobby' : 'Stage'}
          </Text>
        </Pressable>

        <Pressable
          style={[styles.tabItem, tab === 'chat' && styles.tabItemActive]}
          onPress={() => setTab('chat')}
        >
          <Text style={[styles.tabLabel, tab === 'chat' && styles.tabLabelActive]}>
            Chat {unreadChat > 0 ? `(${unreadChat})` : ''}
          </Text>
        </Pressable>

        <Pressable
          style={[styles.tabItem, tab === 'players' && styles.tabItemActive]}
          onPress={() => setTab('players')}
        >
          <Text style={[styles.tabLabel, tab === 'players' && styles.tabLabelActive]}>
            Players ({room.players.length})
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

      {/* Floating Reactions Overlay */}
      {reactions.length > 0 && (
        <View style={styles.floatingRxBar} pointerEvents="none">
          {reactions.slice(-4).map((rx) => (
            <View key={rx.id} style={styles.rxToast}>
              <Text style={styles.rxToastText}>
                {rx.emoji} {rx.playerName}
              </Text>
            </View>
          ))}
        </View>
      )}

      {/* MAIN CONTENT */}
      <View style={{ flex: 1 }}>
        {tab === 'stage' && (
          <>
            {room.status === 'lobby' && (
              <ScrollView contentContainerStyle={styles.lobbyScroll}>
                {/* Selected Game Banner */}
                <View style={styles.card}>
                  <Text style={styles.kicker}>SELECTED GAME</Text>
                  <Text style={styles.gameTitle}>
                    {selectedGameMeta?.name ?? room.selectedGame}
                  </Text>
                  <Text style={styles.gameSub}>
                    {selectedGameMeta?.description}
                  </Text>
                  <Text style={styles.gameMeta}>
                    👥 {selectedGameMeta?.minPlayers}–{selectedGameMeta?.maxPlayers} players • Currently {room.players.length} in room
                  </Text>

                  <View style={styles.lobbyActions}>
                    <Pressable
                      style={[
                        styles.readyBtn,
                        me?.isReady && styles.readyBtnActive,
                      ]}
                      onPress={() => {
                        triggerHaptic('light');
                        socket.emit('room:ready', { isReady: !me?.isReady });
                      }}
                    >
                      <Text
                        style={[
                          styles.readyBtnText,
                          me?.isReady && { color: '#101014' },
                        ]}
                      >
                        {me?.isReady ? '✓ Ready!' : 'Tap When Ready'}
                      </Text>
                    </Pressable>

                    {isHost && (
                      <Pressable
                        style={styles.botBtn}
                        onPress={() => {
                          triggerHaptic('light');
                          socket.emit('room:bot:add', (res) => {
                            if (res && !res.ok && res.error) {
                              setBannerError(res.error);
                            }
                          });
                        }}
                      >
                        <Text style={styles.botBtnText}>🤖 + AI Bot</Text>
                      </Pressable>
                    )}
                  </View>

                  {isHost ? (
                    <Pressable
                      style={styles.startGameBtn}
                      onPress={handleStartGame}
                    >
                      <Text style={styles.startGameText}>▶ START MATCH</Text>
                    </Pressable>
                  ) : (
                    <Text style={styles.waitHostText}>
                      Waiting for host to start the match…
                    </Text>
                  )}
                </View>

                {/* Host Game Picker & Settings */}
                {isHost && (
                  <View style={styles.card}>
                    <Text style={styles.sectionHeader}>Switch Game (15 Modes)</Text>
                    <ScrollView
                      horizontal
                      showsHorizontalScrollIndicator={false}
                      contentContainerStyle={{ gap: 8 }}
                    >
                      {GAME_CATALOG.map((g) => {
                        const active = room.selectedGame === g.id;
                        return (
                          <Pressable
                            key={g.id}
                            style={[
                              styles.gameChip,
                              active && styles.gameChipActive,
                            ]}
                            onPress={() => {
                              triggerHaptic('light');
                              socket.emit('game:select', { gameId: g.id as GameId });
                            }}
                          >
                            <Text
                              style={[
                                styles.gameChipText,
                                active && { color: '#fff', fontWeight: '900' },
                              ]}
                            >
                              {g.name}
                            </Text>
                          </Pressable>
                        );
                      })}
                    </ScrollView>

                    <Text style={styles.sectionHeader}>Spice Level</Text>
                    <View style={styles.rowBtns}>
                      {CONTENT_INTENSITIES.filter((c) => c !== 'custom').map(
                        (lvl: ContentIntensity) => {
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
                        }
                      )}
                    </View>

                    <Text style={styles.sectionHeader}>Round Timer</Text>
                    <View style={styles.rowBtns}>
                      {[0, 30, 45, 60].map((sec) => {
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
                              {sec === 0 ? 'Off' : `${sec}s`}
                            </Text>
                          </Pressable>
                        );
                      })}
                    </View>
                  </View>
                )}

                {/* Players Preview in Lobby */}
                <View style={styles.card}>
                  <Text style={styles.sectionHeader}>
                    Party Roster ({room.players.length}/{room.settings.maxPlayers})
                  </Text>
                  {room.players.map((p) => (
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
                  ))}
                </View>
              </ScrollView>
            )}

            {room.status === 'playing' && renderActiveGame()}

            {room.status === 'results' && results && (
              <ResultsView
                results={results}
                isHost={isHost}
                myPlayerId={playerId}
              />
            )}
          </>
        )}

        {tab === 'chat' && (
          <KeyboardAvoidingView
            style={{ flex: 1 }}
            behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          >
            <ScrollView contentContainerStyle={styles.chatList}>
              {chatMessages.length === 0 ? (
                <Text style={styles.emptyChat}>
                  No messages yet. Say hi or talk trash!
                </Text>
              ) : (
                chatMessages.map((msg) =>
                  msg.type === 'system' ? (
                    <Text key={msg.id} style={styles.sysMsg}>
                      • {msg.content}
                    </Text>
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
            </ScrollView>

            <View style={styles.chatComposer}>
              <TextInput
                value={chatInput}
                onChangeText={setChatInput}
                onSubmitEditing={handleSendChat}
                returnKeyType="send"
                placeholder="Send a message…"
                placeholderTextColor={colors.textMuted}
                maxLength={400}
                style={styles.chatInput}
              />
              <Pressable style={styles.chatSendBtn} onPress={handleSendChat}>
                <Ionicons name="send" size={18} color="#fff" />
              </Pressable>
            </View>
          </KeyboardAvoidingView>
        )}

        {tab === 'players' && (
          <ScrollView contentContainerStyle={styles.lobbyScroll}>
            <View style={styles.card}>
              <View style={styles.rosterTop}>
                <Text style={styles.sectionHeader}>
                  Players ({room.players.length}/{room.settings.maxPlayers})
                </Text>
                {isHost && room.status === 'lobby' && (
                  <Pressable
                    style={styles.botBtn}
                    onPress={() => socket.emit('room:bot:add')}
                  >
                    <Text style={styles.botBtnText}>🤖 + Add Bot</Text>
                  </Pressable>
                )}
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
                    <View style={{ flexDirection: 'row', gap: 6 }}>
                      {!p.isBot && (
                        <Pressable
                          style={styles.smallBtn}
                          onPress={() =>
                            socket.emit('room:host:transfer', {
                              targetPlayerId: p.id,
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
                            : socket.emit('room:kick', { targetPlayerId: p.id })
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
            </View>
          </ScrollView>
        )}
      </View>

      {/* Bottom Quick Emoji Reaction Strip */}
      {tab === 'stage' && (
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
  loadingText: { color: colors.textSecondary, fontSize: 14, fontWeight: '700' },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 10,
    backgroundColor: colors.bgSecondary,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  roomTitle: { color: colors.text, fontSize: 16, fontWeight: '900' },
  codeRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 3 },
  codeChip: {
    backgroundColor: colors.surfaceSecondary,
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 6,
  },
  codeText: {
    color: colors.lime,
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 1,
  },
  iconBtn: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.border,
  },
  endBtn: {
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 9,
    backgroundColor: 'rgba(244, 189, 104, 0.16)',
    borderWidth: 1,
    borderColor: colors.warning,
  },
  endBtnText: { color: colors.warning, fontWeight: '800', fontSize: 12 },
  leaveBtn: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: 'rgba(255, 98, 106, 0.14)',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.error,
  },
  tabBar: {
    flexDirection: 'row',
    backgroundColor: colors.bgSecondary,
    paddingHorizontal: 14,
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
    backgroundColor: colors.surface,
  },
  tabItemActive: {
    backgroundColor: colors.orange,
  },
  tabLabel: { color: colors.textSecondary, fontSize: 12, fontWeight: '800' },
  tabLabelActive: { color: '#fff', fontWeight: '900' },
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
    bottom: 66,
    zIndex: 50,
    gap: 6,
    alignItems: 'flex-end',
  },
  rxToast: {
    backgroundColor: 'rgba(25, 25, 31, 0.92)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.border,
  },
  rxToastText: { color: colors.text, fontSize: 12, fontWeight: '800' },
  lobbyScroll: { padding: 14, gap: 14, paddingBottom: 28 },
  card: {
    backgroundColor: colors.surface,
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 11,
  },
  kicker: {
    color: colors.orange,
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 1.3,
  },
  gameTitle: { color: colors.text, fontSize: 22, fontWeight: '900', marginTop: -4 },
  gameSub: { color: colors.textSecondary, fontSize: 13, lineHeight: 18 },
  gameMeta: { color: colors.lime, fontSize: 12, fontWeight: '800' },
  lobbyActions: { flexDirection: 'row', gap: 10 },
  readyBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 11,
    backgroundColor: colors.surfaceSecondary,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.border,
  },
  readyBtnActive: {
    backgroundColor: colors.lime,
    borderColor: colors.lime,
  },
  readyBtnText: { color: colors.text, fontWeight: '900', fontSize: 13 },
  botBtn: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 11,
    backgroundColor: 'rgba(155, 114, 255, 0.16)',
    borderWidth: 1,
    borderColor: colors.purple,
    justifyContent: 'center',
  },
  botBtnText: { color: colors.purple, fontWeight: '900', fontSize: 12 },
  startGameBtn: {
    backgroundColor: colors.orange,
    paddingVertical: 15,
    borderRadius: 13,
    alignItems: 'center',
  },
  startGameText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '900',
    letterSpacing: 1,
  },
  waitHostText: {
    color: colors.textSecondary,
    fontSize: 13,
    textAlign: 'center',
  },
  sectionHeader: {
    color: colors.text,
    fontSize: 14,
    fontWeight: '900',
  },
  gameChip: {
    paddingHorizontal: 13,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: colors.bgSecondary,
    borderWidth: 1,
    borderColor: colors.border,
  },
  gameChipActive: {
    backgroundColor: colors.orange,
    borderColor: colors.orange,
  },
  gameChipText: { color: colors.textSecondary, fontSize: 12, fontWeight: '700' },
  rowBtns: { flexDirection: 'row', gap: 8 },
  settingChip: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: 10,
    backgroundColor: colors.bgSecondary,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.border,
  },
  settingChipActive: {
    borderColor: colors.orange,
    backgroundColor: 'rgba(255, 101, 72, 0.18)',
  },
  settingChipText: {
    color: colors.text,
    fontSize: 12,
    fontWeight: '800',
    textTransform: 'capitalize',
  },
  rosterTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  playerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 10,
    borderRadius: 12,
    backgroundColor: colors.surfaceSecondary,
  },
  pName: { color: colors.text, fontSize: 14, fontWeight: '800' },
  pMeta: { color: colors.textSecondary, fontSize: 11, marginTop: 1 },
  smallBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: colors.bgSecondary,
  },
  smallBtnText: { color: colors.lime, fontSize: 11, fontWeight: '800' },
  removeBotBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: 'rgba(255, 98, 106, 0.16)',
  },
  removeBotText: { color: colors.error, fontSize: 11, fontWeight: '800' },
  chatList: { padding: 14, gap: 10 },
  emptyChat: {
    color: colors.textMuted,
    textAlign: 'center',
    marginTop: 32,
    fontSize: 13,
  },
  sysMsg: {
    color: colors.textMuted,
    fontSize: 12,
    textAlign: 'center',
    fontStyle: 'italic',
  },
  chatBubble: {
    alignSelf: 'flex-start',
    maxWidth: '82%',
    backgroundColor: colors.surface,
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
  chatAuthor: { color: colors.orange, fontSize: 11, fontWeight: '800' },
  chatBody: { color: colors.text, fontSize: 14, marginTop: 2 },
  chatComposer: {
    flexDirection: 'row',
    gap: 8,
    padding: 10,
    backgroundColor: colors.bgSecondary,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  chatInput: {
    flex: 1,
    backgroundColor: colors.surface,
    color: colors.text,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.border,
    fontSize: 14,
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
    backgroundColor: colors.bgSecondary,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  emojiBtn: {
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  emojiText: { fontSize: 20 },
});
