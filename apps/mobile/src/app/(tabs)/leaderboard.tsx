import React, { useCallback, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { GAME_CATALOG } from '@chaos/shared';
import { ChaosHeader } from '../../components/arcade/ChaosHeader';
import { ArcadeButton, ArcadeCard, ArcadeCardSkeleton } from '../../components/arcade/ArcadeUI';
import { useChaosStore } from '../../stores/useChaosStore';
import { apiFetch } from '../../lib/api';
import { colors } from '../../theme/colors';

interface PublicRoomSummary {
  code: string;
  name: string;
  selectedGame: string;
  playerCount: number;
  maxPlayers: number;
  status: string;
  hasPassword?: boolean;
}

const ACHIEVEMENT_LIST: Array<{
  icon: React.ComponentProps<typeof Ionicons>['name'];
  color: string;
  name: string;
  desc: string;
}> = [
  {
    icon: 'trophy',
    color: colors.warning,
    name: 'King of Chaos',
    desc: 'Be crowned the King in King’s Truth or Dare.',
  },
  {
    icon: 'chatbubble-ellipses',
    color: colors.purple,
    name: 'Truth Machine',
    desc: 'Complete 10 Truth prompts without skipping.',
  },
  {
    icon: 'flame',
    color: colors.orange,
    name: 'Daredevil',
    desc: 'Complete 10 Dare challenges.',
  },
  {
    icon: 'search',
    color: colors.lime,
    name: 'Master Detective',
    desc: 'Guess the author or imposter 5 times across matches.',
  },
  {
    icon: 'sparkles',
    color: colors.purple,
    name: 'Anonymous Legend',
    desc: 'Fool the entire room with an anonymous statement.',
  },
  {
    icon: 'rocket',
    color: colors.orange,
    name: 'Party Starter',
    desc: 'Host your first multiplayer CHAOS room.',
  },
];

export default function LeaderboardScreen() {
  const user = useChaosStore((s) => s.user);
  const [publicRooms, setPublicRooms] = useState<PublicRoomSummary[]>([]);
  const [roomsError, setRoomsError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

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
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void loadRooms();
      const id = setInterval(() => void loadRooms(), 5000);
      return () => clearInterval(id);
    }, [loadRooms])
  );

  return (
    <View style={styles.screen}>
      <ChaosHeader />
      <ScrollView
        contentContainerStyle={styles.content}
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
        <View>
          <Text style={styles.kicker}>LIVE LOBBIES &amp; BADGES</Text>
          <Text style={styles.title}>CHAOS HALL OF FAME.</Text>
          <Text style={styles.sub}>
            Join an open public room or unlock collectible CHAOS achievements with friends.
          </Text>
        </View>

        {/* User Career Banner if Signed In */}
        {user && !user.isGuest && (
          <ArcadeCard accentBorder="rgba(197,243,106,0.4)" style={styles.careerCard}>
            <Text style={styles.careerTitle}>
              🏅 Your Career Record (@{user.username})
            </Text>
            <View style={styles.statsRow}>
              <View style={styles.statPill}>
                <Text style={styles.statVal}>{user.gamesPlayed ?? 0}</Text>
                <Text style={styles.statLabel}>MATCHES</Text>
              </View>
              <View style={styles.statPill}>
                <Text style={[styles.statVal, { color: colors.orange }]}>
                  {user.gamesWon ?? 0}
                </Text>
                <Text style={styles.statLabel}>VICTORIES</Text>
              </View>
              <View style={styles.statPill}>
                <Text style={[styles.statVal, { color: colors.purple }]}>
                  {user.totalScore ?? 0}
                </Text>
                <Text style={styles.statLabel}>TOTAL PTS</Text>
              </View>
            </View>
          </ArcadeCard>
        )}

        {/* Open Public Rooms */}
        <View style={styles.secHeader}>
          <View style={styles.secRow}>
            <Ionicons name="radio" size={19} color={colors.lime} />
            <Text style={styles.secTitle}>Open Public Rooms</Text>
          </View>
          <ArcadeButton
            label="+ Host Room"
            size="sm"
            variant="secondary"
            onPress={() => router.push('/room/create')}
          />
        </View>

        {loading ? (
          <ArcadeCardSkeleton count={2} />
        ) : roomsError ? (
          <ArcadeCard style={styles.emptyBox} accentBorder="rgba(255,98,106,0.5)">
            <Text style={[styles.emptyTitle, { color: colors.error }]}>{roomsError}</Text>
            <ArcadeButton label="Retry" size="sm" variant="secondary" onPress={() => void loadRooms()} />
          </ArcadeCard>
        ) : publicRooms.length === 0 ? (
          <ArcadeCard style={styles.emptyBox}>
            <Text style={styles.emptyTitle}>Looks like everyone&apos;s behaving.</Text>
            <Text style={styles.emptySub}>
              No public rooms are open right now. Start one and invite the world!
            </Text>
            <ArcadeButton
              label="Create Public Room"
              size="sm"
              onPress={() => router.push('/room/create')}
            />
          </ArcadeCard>
        ) : (
          publicRooms.map((r) => {
            const meta = GAME_CATALOG.find((g) => g.id === r.selectedGame);
            return (
              <ArcadeCard key={r.code} style={styles.roomCard}>
                <View style={{ flex: 1 }}>
                  <View style={styles.secRow}>
                    <Text style={styles.roomName} numberOfLines={1}>
                      {r.name}
                    </Text>
                    {r.hasPassword && (
                      <Ionicons name="lock-closed" size={14} color={colors.warning} />
                    )}
                  </View>
                  <Text style={styles.roomMeta}>
                    Code: <Text style={{ color: colors.orange, fontWeight: '900' }}>{r.code}</Text> ·{' '}
                    {meta?.name ?? r.selectedGame}
                  </Text>
                  <Text style={styles.roomPlayers}>
                    👥 {r.playerCount} / {r.maxPlayers} players
                  </Text>
                </View>
                <ArcadeButton
                  label="Join"
                  size="sm"
                  onPress={() =>
                    router.push({ pathname: '/room/join', params: { code: r.code } })
                  }
                />
              </ArcadeCard>
            );
          })
        )}

        {/* Achievements */}
        <View style={styles.secRow}>
          <Ionicons name="ribbon" size={20} color={colors.purple} />
          <Text style={styles.secTitle}>CHAOS Achievements</Text>
        </View>

        <View style={{ gap: 11 }}>
          {ACHIEVEMENT_LIST.map((a) => (
            <ArcadeCard key={a.name} style={styles.achCard}>
              <View style={styles.achIconBox}>
                <Ionicons name={a.icon} size={22} color={a.color} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.achName}>{a.name}</Text>
                <Text style={styles.achDesc}>{a.desc}</Text>
              </View>
            </ArcadeCard>
          ))}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 15, gap: 15, paddingBottom: 36 },
  kicker: { color: colors.orange, fontSize: 10.5, fontWeight: '900', letterSpacing: 1.3 },
  title: { color: colors.text, fontSize: 25, fontWeight: '900', marginTop: 2 },
  sub: { color: colors.textSecondary, fontSize: 13.5, lineHeight: 19, marginTop: 2 },
  careerCard: { gap: 10 },
  careerTitle: { color: colors.lime, fontSize: 13.5, fontWeight: '900' },
  statsRow: { flexDirection: 'row', gap: 8 },
  statPill: {
    flex: 1,
    backgroundColor: '#15151B',
    borderRadius: 12,
    padding: 10,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.border,
  },
  statVal: { color: colors.lime, fontSize: 19, fontWeight: '900' },
  statLabel: { color: colors.textMuted, fontSize: 9.5, fontWeight: '900', marginTop: 2 },
  secHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 4,
  },
  secRow: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  secTitle: { color: colors.text, fontSize: 18, fontWeight: '900' },
  emptyBox: {
    alignItems: 'center',
    gap: 10,
    paddingVertical: 24,
    backgroundColor: '#15151B',
  },
  emptyTitle: { color: colors.text, fontSize: 16.5, fontWeight: '900' },
  emptySub: { color: colors.textSecondary, fontSize: 13, textAlign: 'center' },
  roomCard: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  roomName: { color: colors.text, fontSize: 16, fontWeight: '900' },
  roomMeta: { color: colors.textSecondary, fontSize: 12, marginTop: 2 },
  roomPlayers: { color: colors.lime, fontSize: 12, fontWeight: '800', marginTop: 3 },
  achCard: { flexDirection: 'row', alignItems: 'center', gap: 13, padding: 14 },
  achIconBox: {
    width: 46,
    height: 46,
    borderRadius: 12,
    backgroundColor: '#22212A',
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  achName: { color: colors.text, fontSize: 15.5, fontWeight: '900' },
  achDesc: { color: colors.textSecondary, fontSize: 12.5, marginTop: 2, lineHeight: 17 },
});
