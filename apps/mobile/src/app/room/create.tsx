import React, { useEffect, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import {
  AVATAR_PRESETS,
  CONTENT_INTENSITIES,
  GAME_CATALOG,
  GAME_IDS,
  type ContentIntensity,
  type GameId,
  type RoomVisibility,
} from '@chaos/shared';
import { useChaosStore } from '../../stores/useChaosStore';
import { getChaosSocket } from '../../lib/socket';
import { AvatarBadge } from '../../components/AvatarBadge';
import { colors } from '../../theme/colors';
import { triggerHaptic } from '../../lib/feedback';

export default function CreateRoomScreen() {
  const params = useLocalSearchParams<{ game?: string }>();
  const initialGame = (params.game as GameId) || 'truth-dare';
  const validInitial = GAME_IDS.includes(initialGame) ? initialGame : 'truth-dare';

  const user = useChaosStore((s) => s.user);
  const setSession = useChaosStore((s) => s.setSession);

  const [nickname, setNickname] = useState(
    (user?.displayName || user?.nickname || '').trim()
  );
  const [avatarId, setAvatarId] = useState<string>(user?.avatarId || 'fox');
  const [roomName, setRoomName] = useState('Chaos Party');
  const [selectedGame, setSelectedGame] = useState<GameId>(validInitial);
  const [visibility, setVisibility] = useState<RoomVisibility>('private');
  const [intensity, setIntensity] = useState<ContentIntensity>('medium');
  const [timerSeconds, setTimerSeconds] = useState(45);
  const [maxPlayers, setMaxPlayers] = useState(12);
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (user) {
      const name = (user.displayName || user.nickname || '').trim().slice(0, 24);
      if (name && !nickname) setNickname(name);
      if (user.avatarId) setAvatarId(user.avatarId);
    }
  }, [user]);

  const randomizeAvatar = () => {
    triggerHaptic('light');
    const pick = AVATAR_PRESETS[Math.floor(Math.random() * AVATAR_PRESETS.length)];
    if (pick) setAvatarId(pick.id);
  };

  const handleCreate = () => {
    if (loading) return;
    setError(null);
    if (nickname.trim().length < 2) {
      setError('Enter a nickname (at least 2 characters).');
      return;
    }
    if (roomName.trim().length < 2) {
      setError('Room name must be at least 2 characters.');
      return;
    }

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
        anonymousMode: 'classic',
        anonymousMessagesPerPlayer: 2,
        password: password.trim() || undefined,
        categories: ['funny', 'lighthearted', 'friendship', 'creative'],
      },
      (res) => {
        setLoading(false);
        if (!res.ok || !res.data) {
          triggerHaptic('error');
          setError(res.error || 'Could not create room.');
          return;
        }
        triggerHaptic('success');
        setSession(res.data);
        router.replace(`/room/${res.data.room.code}`);
      }
    );
  };

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <View style={styles.card}>
        <Text style={styles.kicker}>HOST A PARTY</Text>
        <Text style={styles.title}>Create Room</Text>

        {/* Nickname + Avatar */}
        <View style={styles.playerBox}>
          <Pressable onPress={randomizeAvatar}>
            <AvatarBadge avatarId={avatarId} size="md" />
          </Pressable>
          <View style={{ flex: 1 }}>
            <Text style={styles.smallLabel}>Your Nickname (tap avatar to shuffle)</Text>
            <TextInput
              value={nickname}
              onChangeText={setNickname}
              placeholder="Enter nickname"
              placeholderTextColor={colors.textMuted}
              maxLength={24}
              style={styles.nickInput}
            />
          </View>
        </View>

        <Text style={styles.label}>Room Name</Text>
        <TextInput
          value={roomName}
          onChangeText={setRoomName}
          placeholder="Chaos Party"
          placeholderTextColor={colors.textMuted}
          maxLength={40}
          style={styles.input}
        />

        <Text style={styles.label}>Starting Game</Text>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chipsRow}
        >
          {GAME_CATALOG.map((g) => {
            const active = selectedGame === g.id;
            return (
              <Pressable
                key={g.id}
                style={[styles.gameChip, active && styles.gameChipActive]}
                onPress={() => {
                  triggerHaptic('light');
                  setSelectedGame(g.id);
                }}
              >
                <Text style={[styles.gameChipText, active && styles.gameChipTextActive]}>
                  {g.name}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        <Text style={styles.label}>Room Visibility</Text>
        <View style={styles.segmentRow}>
          {(['private', 'public', 'invite-only'] as RoomVisibility[]).map((v) => {
            const active = visibility === v;
            return (
              <Pressable
                key={v}
                style={[styles.segmentBtn, active && styles.segmentBtnActive]}
                onPress={() => setVisibility(v)}
              >
                <Text style={[styles.segmentText, active && styles.segmentTextActive]}>
                  {v}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <Text style={styles.label}>Spice / Intensity</Text>
        <View style={styles.segmentRow}>
          {CONTENT_INTENSITIES.filter((c) => c !== 'custom').map((lvl) => {
            const active = intensity === lvl;
            return (
              <Pressable
                key={lvl}
                style={[styles.segmentBtn, active && styles.segmentBtnActive]}
                onPress={() => setIntensity(lvl)}
              >
                <Text style={[styles.segmentText, active && styles.segmentTextActive]}>
                  {lvl}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <Text style={styles.label}>Round Timer</Text>
        <View style={styles.segmentRow}>
          {[
            { label: 'Off', val: 0 },
            { label: '30s', val: 30 },
            { label: '45s', val: 45 },
            { label: '60s', val: 60 },
          ].map((t) => {
            const active = timerSeconds === t.val;
            return (
              <Pressable
                key={t.val}
                style={[styles.segmentBtn, active && styles.segmentBtnActive]}
                onPress={() => setTimerSeconds(t.val)}
              >
                <Text style={[styles.segmentText, active && styles.segmentTextActive]}>
                  {t.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <Text style={styles.label}>Max Players ({maxPlayers})</Text>
        <View style={styles.segmentRow}>
          {[4, 8, 12, 16].map((n) => {
            const active = maxPlayers === n;
            return (
              <Pressable
                key={n}
                style={[styles.segmentBtn, active && styles.segmentBtnActive]}
                onPress={() => setMaxPlayers(n)}
              >
                <Text style={[styles.segmentText, active && styles.segmentTextActive]}>
                  {n}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <Text style={styles.label}>Room Password (Optional)</Text>
        <TextInput
          value={password}
          onChangeText={setPassword}
          placeholder="Leave blank for none"
          placeholderTextColor={colors.textMuted}
          secureTextEntry
          style={styles.input}
        />

        {error ? <Text style={styles.errorText}>{error}</Text> : null}

        <Pressable style={styles.submitBtn} onPress={handleCreate}>
          <Text style={styles.submitBtnText}>
            {loading ? 'Launching Room…' : 'Launch Party Room →'}
          </Text>
        </Pressable>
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
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: 18,
    padding: 18,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 12,
  },
  kicker: {
    color: colors.orange,
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 1.3,
  },
  title: {
    color: colors.text,
    fontSize: 24,
    fontWeight: '900',
    marginTop: -6,
  },
  playerBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderRadius: 14,
    backgroundColor: colors.bgSecondary,
    borderWidth: 1,
    borderColor: colors.border,
  },
  smallLabel: {
    color: colors.textSecondary,
    fontSize: 11,
    fontWeight: '700',
  },
  nickInput: {
    color: colors.text,
    fontSize: 16,
    fontWeight: '800',
    paddingVertical: 4,
  },
  label: {
    color: colors.textSecondary,
    fontSize: 12,
    fontWeight: '800',
    marginBottom: -4,
  },
  input: {
    backgroundColor: colors.bgSecondary,
    color: colors.text,
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    fontSize: 14,
  },
  chipsRow: {
    gap: 8,
    paddingVertical: 2,
  },
  gameChip: {
    paddingHorizontal: 13,
    paddingVertical: 8,
    borderRadius: 11,
    backgroundColor: colors.bgSecondary,
    borderWidth: 1,
    borderColor: colors.border,
  },
  gameChipActive: {
    backgroundColor: colors.orange,
    borderColor: colors.orange,
  },
  gameChipText: {
    color: colors.textSecondary,
    fontWeight: '700',
    fontSize: 13,
  },
  gameChipTextActive: {
    color: '#fff',
    fontWeight: '800',
  },
  segmentRow: {
    flexDirection: 'row',
    gap: 8,
  },
  segmentBtn: {
    flex: 1,
    paddingVertical: 9,
    alignItems: 'center',
    borderRadius: 10,
    backgroundColor: colors.bgSecondary,
    borderWidth: 1,
    borderColor: colors.border,
  },
  segmentBtnActive: {
    backgroundColor: 'rgba(255, 101, 72, 0.18)',
    borderColor: colors.orange,
  },
  segmentText: {
    color: colors.textSecondary,
    fontSize: 12,
    fontWeight: '700',
    textTransform: 'capitalize',
  },
  segmentTextActive: {
    color: colors.orange,
    fontWeight: '800',
  },
  errorText: {
    color: colors.error,
    fontSize: 13,
    fontWeight: '700',
  },
  submitBtn: {
    backgroundColor: colors.orange,
    paddingVertical: 15,
    borderRadius: 13,
    alignItems: 'center',
    marginTop: 6,
  },
  submitBtnText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '900',
  },
});
