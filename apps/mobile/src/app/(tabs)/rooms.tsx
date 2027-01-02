import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { router } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { AVATAR_PRESETS, GAME_CATALOG } from '@chaos/shared';
import { ChaosHeader } from '../../components/arcade/ChaosHeader';
import { ArcadeButton, ArcadeCard } from '../../components/arcade/ArcadeUI';
import { AvatarBadge } from '../../components/AvatarBadge';
import { useChaosStore } from '../../stores/useChaosStore';
import { apiFetch } from '../../lib/api';
import { getChaosSocket } from '../../lib/socket';
import { colors } from '../../theme/colors';
import { triggerHaptic } from '../../lib/feedback';
import { useKeyboardOffset } from '../../hooks/useKeyboardOffset';

interface PublicRoomSummary {
  code: string;
  name: string;
  selectedGame: string;
  playerCount: number;
  maxPlayers: number;
  status: string;
  hasPassword?: boolean;
}

export default function RoomsTabScreen() {
  const user = useChaosStore((s) => s.user);
  const setSession = useChaosStore((s) => s.setSession);

  const [code, setCode] = useState('');
  const [nickname, setNickname] = useState(
    (user?.displayName || user?.nickname || '').trim()
  );
  const [avatarId, setAvatarId] = useState<string>(user?.avatarId || 'fox');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showAvatars, setShowAvatars] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [publicRooms, setPublicRooms] = useState<PublicRoomSummary[]>([]);
  const [roomsError, setRoomsError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const {
    containerRef: kbContainerRef,
    offset: kbOffset,
    onContainerLayout: onKbLayout,
    onScroll: onKbScroll,
  } = useKeyboardOffset({ extraPadding: 14, scrollRef });

  useEffect(() => {
    if (user) {
      const name = (user.displayName || user.nickname || '').trim().slice(0, 24);
      if (name && !nickname) setNickname(name);
      if (user.avatarId) setAvatarId(user.avatarId);
    }
  }, [user]);

  const loadRooms = useCallback(async () => {
    try {
      const res = await apiFetch<{ ok: boolean; rooms: PublicRoomSummary[] }>(
        '/api/rooms/public'
      );
      if (res.ok && Array.isArray(res.rooms)) {
        setPublicRooms(res.rooms);
        setRoomsError(null);
      }
    } catch {
      setRoomsError('Could not reach server. Pull to retry.');
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void loadRooms();
      const id = setInterval(() => void loadRooms(), 6000);
      return () => clearInterval(id);
    }, [loadRooms])
  );

  const randomizeAvatar = () => {
    triggerHaptic('light');
    const pick = AVATAR_PRESETS[Math.floor(Math.random() * AVATAR_PRESETS.length)];
    if (pick) setAvatarId(pick.id);
  };

  const handleJoin = (overrideCode?: string) => {
    if (loading) return;
    const targetCode = (overrideCode ?? code).trim().toUpperCase();
    if (targetCode.length < 4) {
      setError('Enter a valid 4–10 character room code.');
      return;
    }
    const finalName = nickname.trim() || 'ChaosPlayer';
    if (finalName.length < 2) {
      setError('Nickname must be at least 2 characters.');
      return;
    }

    setError(null);
    setLoading(true);
    const socket = getChaosSocket();
    let settled = false;
    const ackTimer = setTimeout(() => {
      if (settled) return;
      settled = true;
      setLoading(false);
      triggerHaptic('error');
      setError('Connection timed out. Check your network and try again.');
    }, 7500);
    socket.emit(
      'room:join',
      {
        code: targetCode,
        nickname: finalName,
        avatarId,
        password: password.trim() || undefined,
      },
      (res) => {
        if (settled) return;
        settled = true;
        clearTimeout(ackTimer);
        setLoading(false);
        if (!res.ok || !res.data) {
          triggerHaptic('error');
          setError(res.error || "That room doesn't exist or requires a password.");
          return;
        }
        triggerHaptic('success');
        setSession(res.data);
        router.push(`/room/${res.data.room.code}`);
      }
    );
  };

  return (
    <View ref={kbContainerRef} style={styles.screen} onLayout={onKbLayout}>
      <ChaosHeader />
      <View style={{ flex: 1, paddingBottom: kbOffset }}>
      <ScrollView
        ref={scrollRef}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        onScroll={onKbScroll}
        scrollEventThrottle={16}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={async () => {
              setRefreshing(true);
              await loadRooms();
              setRefreshing(false);
            }}
            tintColor={colors.orange}
          />
        }
      >
        <ArcadeCard accentBorder="rgba(155, 114, 255, 0.45)" style={{ gap: 12 }}>
          <Text style={styles.kicker}>ENTER LOBBY</Text>
          <Text style={styles.title}>YOUR FRIENDS ARE WAITING.</Text>
          <Text style={styles.sub}>
            Enter the room code and jump straight into the chaos.
          </Text>

          <TextInput
            value={code}
            onChangeText={(t) => setCode(t.toUpperCase())}
            autoCapitalize="characters"
            maxLength={10}
            placeholder="X7K9P2"
            placeholderTextColor={colors.textMuted}
            style={styles.codeInput}
          />

          <View style={styles.playerBar}>
            <Pressable onPress={() => setShowAvatars((s) => !s)}>
              <AvatarBadge avatarId={avatarId} size="md" />
            </Pressable>
            <View style={{ flex: 1 }}>
              <Text style={styles.miniLabel}>YOUR NICKNAME</Text>
              <TextInput
                value={nickname}
                onChangeText={setNickname}
                placeholder="Your nickname (e.g. Alex)"
                placeholderTextColor={colors.textMuted}
                maxLength={24}
                style={styles.nickInput}
              />
            </View>
            <Pressable style={styles.shuffleBtn} onPress={randomizeAvatar}>
              <Ionicons name="shuffle" size={18} color={colors.purple} />
            </Pressable>
          </View>

          {showAvatars && (
            <View style={styles.avatarGrid}>
              {AVATAR_PRESETS.map((a) => (
                <Pressable
                  key={a.id}
                  style={[
                    styles.avatarCell,
                    avatarId === a.id && styles.avatarCellActive,
                  ]}
                  onPress={() => {
                    triggerHaptic('light');
                    setAvatarId(a.id);
                  }}
                >
                  <Text style={{ fontSize: 22 }}>{a.emoji}</Text>
                </Pressable>
              ))}
            </View>
          )}

          <View style={styles.passWrap}>
            <TextInput
              value={password}
              onChangeText={setPassword}
              secureTextEntry={!showPassword}
              placeholder="Room password (only if locked)"
              placeholderTextColor={colors.textMuted}
              style={styles.passInputInner}
            />
            {password.length > 0 && (
              <Pressable
                onPress={() => setShowPassword((v) => !v)}
                hitSlop={8}
                style={styles.passToggle}
                accessibilityLabel={showPassword ? 'Hide password' : 'Show password'}
              >
                <Ionicons
                  name={showPassword ? 'eye-off-outline' : 'eye-outline'}
                  size={18}
                  color={colors.textSecondary}
                />
              </Pressable>
            )}
          </View>

          {error ? <Text style={styles.errorText}>{error}</Text> : null}

          <View style={{ flexDirection: 'row', gap: 10 }}>
            <ArcadeButton
              label={loading ? 'Entering…' : 'JOIN ROOM →'}
              variant="purple"
              size="lg"
              style={{ flex: 1 }}
              onPress={() => handleJoin()}
            />
            <ArcadeButton
              label="Host New"
              variant="primary"
              size="lg"
              onPress={() => router.push('/room/create')}
            />
          </View>
        </ArcadeCard>

        {/* Live Public Rooms */}
        <View style={styles.secHeader}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7 }}>
            <Ionicons name="radio" size={18} color={colors.lime} />
            <Text style={styles.secTitle}>Open Public Rooms ({publicRooms.length})</Text>
          </View>
          <Pressable onPress={() => void loadRooms()}>
            <Text style={styles.refreshLink}>Refresh</Text>
          </Pressable>
        </View>

        {roomsError ? (
          <ArcadeCard style={styles.emptyCard} accentBorder="rgba(255,98,106,0.5)">
            <Text style={[styles.emptyTitle, { color: colors.error }]}>{roomsError}</Text>
            <ArcadeButton label="Retry" size="sm" variant="secondary" onPress={() => void loadRooms()} />
          </ArcadeCard>
        ) : publicRooms.length === 0 ? (
          <ArcadeCard style={styles.emptyCard}>
            <Text style={styles.emptyTitle}>Looks like everyone&apos;s behaving.</Text>
            <Text style={styles.emptySub}>
              No public lobbies are open right now. Host a Public room to invite the world!
            </Text>
            <ArcadeButton
              label="Create Public Room"
              size="sm"
              onPress={() => router.push('/room/create')}
            />
          </ArcadeCard>
        ) : (
          publicRooms.map((r) => {
            const gameMeta = GAME_CATALOG.find((g) => g.id === r.selectedGame);
            return (
              <ArcadeCard key={r.code} style={styles.roomRow}>
                <View style={{ flex: 1 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <Text style={styles.roomName} numberOfLines={1}>
                      {r.name}
                    </Text>
                    {r.hasPassword && (
                      <Ionicons name="lock-closed" size={14} color={colors.warning} />
                    )}
                  </View>
                  <Text style={styles.roomSub}>
                    Code: <Text style={{ color: colors.orange, fontWeight: '900' }}>{r.code}</Text> ·{' '}
                    {gameMeta?.name ?? r.selectedGame}
                  </Text>
                  <Text style={styles.roomCount}>
                    👥 {r.playerCount} / {r.maxPlayers} players
                  </Text>
                </View>
                <ArcadeButton
                  label="Join"
                  size="sm"
                  onPress={() => {
                    setCode(r.code);
                    handleJoin(r.code);
                  }}
                />
              </ArcadeCard>
            );
          })
        )}
      </ScrollView>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 15, gap: 15, paddingBottom: 34 },
  kicker: { color: colors.purple, fontSize: 10.5, fontWeight: '900', letterSpacing: 1.3 },
  title: { color: colors.text, fontSize: 23, fontWeight: '900', marginTop: -4 },
  sub: { color: colors.textSecondary, fontSize: 13, lineHeight: 18 },
  codeInput: {
    backgroundColor: '#131318',
    color: colors.lime,
    borderWidth: 2,
    borderColor: 'rgba(155, 114, 255, 0.5)',
    borderRadius: 14,
    paddingVertical: 14,
    fontSize: 24,
    fontWeight: '900',
    textAlign: 'center',
    letterSpacing: 6,
  },
  playerBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    padding: 11,
    borderRadius: 13,
    backgroundColor: '#15151B',
    borderWidth: 1.5,
    borderColor: colors.border,
  },
  miniLabel: { color: colors.textMuted, fontSize: 9.5, fontWeight: '900', letterSpacing: 1 },
  nickInput: { color: colors.text, fontSize: 15.5, fontWeight: '800', paddingVertical: 2 },
  shuffleBtn: {
    width: 38,
    height: 38,
    borderRadius: 10,
    backgroundColor: '#22212A',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.border,
  },
  avatarGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  avatarCell: {
    width: '22.8%',
    height: 46,
    borderRadius: 11,
    backgroundColor: '#15151B',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: colors.border,
  },
  avatarCellActive: {
    borderColor: colors.orange,
    backgroundColor: 'rgba(255,101,72,0.16)',
  },
  passWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#131318',
    borderWidth: 2,
    borderColor: colors.border,
    borderRadius: 12,
    paddingHorizontal: 13,
  },
  passInputInner: {
    flex: 1,
    color: colors.text,
    paddingVertical: 11,
    fontSize: 13.5,
  },
  passToggle: {
    paddingLeft: 8,
    paddingVertical: 6,
  },
  errorText: { color: colors.error, fontSize: 12.5, fontWeight: '800' },
  secHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 4,
  },
  secTitle: { color: colors.text, fontSize: 17, fontWeight: '900' },
  refreshLink: { color: colors.orange, fontSize: 12.5, fontWeight: '900' },
  emptyCard: {
    alignItems: 'center',
    gap: 10,
    paddingVertical: 24,
    backgroundColor: '#15151B',
  },
  emptyTitle: { color: colors.text, fontSize: 16, fontWeight: '900' },
  emptySub: {
    color: colors.textSecondary,
    fontSize: 12.5,
    textAlign: 'center',
    lineHeight: 18,
  },
  roomRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  roomName: { color: colors.text, fontSize: 16, fontWeight: '900' },
  roomSub: { color: colors.textSecondary, fontSize: 12, marginTop: 2 },
  roomCount: { color: colors.lime, fontSize: 11.5, fontWeight: '800', marginTop: 3 },
});
