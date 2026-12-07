import React, { useCallback, useEffect, useState } from 'react';
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { router } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { GAME_CATALOG, type GameId } from '@chaos/shared';
import { useChaosStore } from '../../stores/useChaosStore';
import { apiFetch } from '../../lib/api';
import { getChaosSocket, warmUpChaosServer } from '../../lib/socket';
import { AvatarBadge } from '../../components/AvatarBadge';
import { colors } from '../../theme/colors';
import { triggerHaptic } from '../../lib/feedback';

interface PublicRoomSummary {
  code: string;
  name: string;
  selectedGame: GameId;
  playerCount: number;
  maxPlayers: number;
  status: 'lobby' | 'playing' | 'results';
  hostName?: string;
}

export default function ArenaHomeScreen() {
  const user = useChaosStore((s) => s.user);
  const activeRoom = useChaosStore((s) => s.room);
  const [publicRooms, setPublicRooms] = useState<PublicRoomSummary[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [connected, setConnected] = useState(false);

  const loadPublicRooms = useCallback(async () => {
    try {
      const res = await apiFetch<{ ok: boolean; rooms: PublicRoomSummary[] }>(
        '/api/rooms/public'
      );
      if (res.ok && Array.isArray(res.rooms)) {
        setPublicRooms(res.rooms);
      }
    } catch {
      // ignore offline
    }
  }, []);

  useEffect(() => {
    warmUpChaosServer();
    void loadPublicRooms();

    const socket = getChaosSocket();
    setConnected(socket.connected);
    const onConnect = () => setConnected(true);
    const onDisconnect = () => setConnected(false);
    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    return () => {
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
    };
  }, [loadPublicRooms]);

  const onRefresh = async () => {
    setRefreshing(true);
    await loadPublicRooms();
    setRefreshing(false);
  };

  const featuredGames = GAME_CATALOG.filter((g) => g.featured);

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.content}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={onRefresh}
          tintColor={colors.orange}
        />
      }
    >
      {/* Top Player Greeting + Connection Status */}
      <View style={styles.topRow}>
        <Pressable
          style={styles.userChip}
          onPress={() => router.push('/(tabs)/profile')}
        >
          <AvatarBadge avatarId={user?.avatarId ?? 'fox'} size="sm" isOnline={connected} />
          <View>
            <Text style={styles.greetingLabel}>
              {user ? (user.isGuest ? 'Guest Player' : `@${user.username}`) : 'Tap to Sign In'}
            </Text>
            <Text style={styles.greetingName}>
              {user?.displayName || user?.nickname || 'Chaos Challenger'}
            </Text>
          </View>
        </Pressable>

        <View style={[styles.statusPill, connected ? styles.statusOnline : styles.statusOffline]}>
          <View
            style={[
              styles.statusDot,
              { backgroundColor: connected ? colors.lime : colors.warning },
            ]}
          />
          <Text style={styles.statusText}>{connected ? 'Live' : 'Connecting'}</Text>
        </View>
      </View>

      {/* Active Room Return Banner */}
      {activeRoom && (
        <Pressable
          style={styles.activeRoomBanner}
          onPress={() => {
            triggerHaptic('medium');
            router.push(`/room/${activeRoom.code}`);
          }}
        >
          <View style={{ flex: 1 }}>
            <Text style={styles.activeRoomKicker}>ACTIVE PARTY ROOM</Text>
            <Text style={styles.activeRoomTitle}>
              {activeRoom.name} • {activeRoom.code}
            </Text>
          </View>
          <View style={styles.rejoinChip}>
            <Text style={styles.rejoinChipText}>Return →</Text>
          </View>
        </Pressable>
      )}

      {/* Hero Card */}
      <View style={styles.heroCard}>
        <Text style={styles.heroBadge}>⚡ MULTIPLAYER PARTY ARENA</Text>
        <Text style={styles.heroTitle}>UNLEASH PURE PARTY CHAOS.</Text>
        <Text style={styles.heroSubtitle}>
          15 real-time multiplayer party, board, card & drawing games. Host a room in seconds and invite your friends.
        </Text>

        <View style={styles.ctaRow}>
          <Pressable
            style={styles.createBtn}
            onPress={() => {
              triggerHaptic('medium');
              router.push('/room/create');
            }}
          >
            <Ionicons name="add-circle" size={20} color="#fff" />
            <Text style={styles.createBtnText}>Create Room</Text>
          </Pressable>

          <Pressable
            style={styles.joinBtn}
            onPress={() => {
              triggerHaptic('light');
              router.push('/room/join');
            }}
          >
            <Ionicons name="enter-outline" size={20} color={colors.text} />
            <Text style={styles.joinBtnText}>Join Code</Text>
          </Pressable>
        </View>
      </View>

      {/* Live Public Rooms */}
      <View style={styles.sectionHeader}>
        <Text style={styles.sectionTitle}>Public Rooms</Text>
        <Pressable onPress={onRefresh}>
          <Text style={styles.sectionAction}>Refresh</Text>
        </Pressable>
      </View>

      {publicRooms.length === 0 ? (
        <View style={styles.emptyBox}>
          <Text style={styles.emptyTitle}>No open public lobbies right now</Text>
          <Text style={styles.emptySub}>
            Create a public room or enter a friend's 6-character code to jump in.
          </Text>
        </View>
      ) : (
        <View style={styles.roomList}>
          {publicRooms.map((rm) => {
            const gameMeta = GAME_CATALOG.find((g) => g.id === rm.selectedGame);
            return (
              <Pressable
                key={rm.code}
                style={styles.roomCard}
                onPress={() => {
                  triggerHaptic('light');
                  router.push({ pathname: '/room/join', params: { code: rm.code } });
                }}
              >
                <View style={{ flex: 1 }}>
                  <Text style={styles.roomName}>{rm.name}</Text>
                  <Text style={styles.roomMeta}>
                    {gameMeta?.name ?? rm.selectedGame} • Code {rm.code}
                  </Text>
                </View>
                <View style={styles.roomCountPill}>
                  <Text style={styles.roomCountText}>
                    {rm.playerCount}/{rm.maxPlayers}
                  </Text>
                </View>
              </Pressable>
            );
          })}
        </View>
      )}

      {/* Featured Games */}
      <View style={styles.sectionHeader}>
        <Text style={styles.sectionTitle}>Featured Games</Text>
        <Pressable onPress={() => router.push('/(tabs)/games')}>
          <Text style={styles.sectionAction}>See All ({GAME_CATALOG.length}) →</Text>
        </Pressable>
      </View>

      <View style={styles.gamesGrid}>
        {featuredGames.map((game) => (
          <Pressable
            key={game.id}
            style={styles.gameCard}
            onPress={() => {
              triggerHaptic('light');
              router.push({ pathname: '/room/create', params: { game: game.id } });
            }}
          >
            <View style={styles.gameHeaderRow}>
              <Text style={styles.gameName}>{game.name}</Text>
              {game.badge ? (
                <View style={styles.gameBadge}>
                  <Text style={styles.gameBadgeText}>{game.badge}</Text>
                </View>
              ) : null}
            </View>
            <Text style={styles.gameTagline}>{game.tagline}</Text>
            <View style={styles.gameFooter}>
              <Text style={styles.gameMeta}>
                👥 {game.minPlayers}–{game.maxPlayers} • ⏱ {game.estimatedMinutes}
              </Text>
              <Text style={styles.hostLink}>Host →</Text>
            </View>
          </Pressable>
        ))}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  content: {
    padding: 16,
    paddingBottom: 36,
    gap: 16,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  userChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  greetingLabel: {
    color: colors.textSecondary,
    fontSize: 11,
    fontWeight: '700',
  },
  greetingName: {
    color: colors.text,
    fontSize: 15,
    fontWeight: '800',
  },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
  },
  statusOnline: {
    backgroundColor: 'rgba(197, 243, 106, 0.10)',
    borderColor: 'rgba(197, 243, 106, 0.30)',
  },
  statusOffline: {
    backgroundColor: 'rgba(244, 189, 104, 0.10)',
    borderColor: 'rgba(244, 189, 104, 0.30)',
  },
  statusDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  statusText: {
    color: colors.text,
    fontSize: 12,
    fontWeight: '700',
  },
  activeRoomBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 14,
    borderRadius: 16,
    backgroundColor: 'rgba(155, 114, 255, 0.16)',
    borderWidth: 1.5,
    borderColor: colors.purple,
  },
  activeRoomKicker: {
    color: colors.lime,
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 1.2,
  },
  activeRoomTitle: {
    color: colors.text,
    fontSize: 15,
    fontWeight: '800',
    marginTop: 2,
  },
  rejoinChip: {
    backgroundColor: colors.purple,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 10,
  },
  rejoinChipText: {
    color: '#fff',
    fontSize: 12,
    fontWeight: '800',
  },
  heroCard: {
    backgroundColor: colors.surface,
    borderRadius: 20,
    padding: 20,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 10,
  },
  heroBadge: {
    color: colors.orange,
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 1.2,
  },
  heroTitle: {
    color: colors.text,
    fontSize: 26,
    fontWeight: '900',
    lineHeight: 31,
  },
  heroSubtitle: {
    color: colors.textSecondary,
    fontSize: 14,
    lineHeight: 20,
  },
  ctaRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 6,
  },
  createBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    backgroundColor: colors.orange,
    paddingVertical: 14,
    borderRadius: 13,
  },
  createBtnText: {
    color: '#fff',
    fontSize: 15,
    fontWeight: '800',
  },
  joinBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    backgroundColor: colors.surfaceSecondary,
    paddingVertical: 14,
    borderRadius: 13,
    borderWidth: 1,
    borderColor: colors.border,
  },
  joinBtnText: {
    color: colors.text,
    fontSize: 15,
    fontWeight: '800',
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 4,
  },
  sectionTitle: {
    color: colors.text,
    fontSize: 17,
    fontWeight: '900',
  },
  sectionAction: {
    color: colors.orange,
    fontSize: 13,
    fontWeight: '800',
  },
  emptyBox: {
    backgroundColor: colors.surface,
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: colors.border,
  },
  emptyTitle: {
    color: colors.text,
    fontSize: 14,
    fontWeight: '700',
  },
  emptySub: {
    color: colors.textSecondary,
    fontSize: 12,
    marginTop: 4,
    lineHeight: 17,
  },
  roomList: {
    gap: 10,
  },
  roomCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 10,
  },
  roomName: {
    color: colors.text,
    fontSize: 15,
    fontWeight: '800',
  },
  roomMeta: {
    color: colors.textSecondary,
    fontSize: 12,
    marginTop: 2,
  },
  roomCountPill: {
    backgroundColor: colors.surfaceSecondary,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  roomCountText: {
    color: colors.lime,
    fontWeight: '800',
    fontSize: 12,
  },
  gamesGrid: {
    gap: 12,
  },
  gameCard: {
    backgroundColor: colors.surface,
    borderRadius: 16,
    padding: 15,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 6,
  },
  gameHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  gameName: {
    color: colors.text,
    fontSize: 17,
    fontWeight: '900',
    flex: 1,
  },
  gameBadge: {
    backgroundColor: 'rgba(155, 114, 255, 0.16)',
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 999,
  },
  gameBadgeText: {
    color: colors.purple,
    fontSize: 11,
    fontWeight: '800',
  },
  gameTagline: {
    color: colors.textSecondary,
    fontSize: 13,
  },
  gameFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 4,
  },
  gameMeta: {
    color: colors.textMuted,
    fontSize: 12,
    fontWeight: '700',
  },
  hostLink: {
    color: colors.orange,
    fontSize: 13,
    fontWeight: '800',
  },
});
