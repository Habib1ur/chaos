import React, { useEffect, useRef, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  AVATAR_PRESETS,
  CONTENT_INTENSITIES,
  GAME_CATALOG,
  GAME_IDS,
  type ContentIntensity,
  type GameId,
  type RoomVisibility,
} from '@chaos/shared';
import { ArcadeButton, ArcadeCard } from '../../components/arcade/ArcadeUI';
import { GameArtwork } from '../../components/arcade/GameArtwork';
import { AvatarPickerButton } from '../../components/AvatarPickerButton';
import { useChaosStore } from '../../stores/useChaosStore';
import { getChaosSocket } from '../../lib/socket';
import { colors } from '../../theme/colors';
import { triggerHaptic } from '../../lib/feedback';
import { useKeyboardOffset } from '../../hooks/useKeyboardOffset';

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
  const [anonymousMode, setAnonymousMode] = useState<'classic' | 'spotlight'>('classic');
  const [anonymousMessagesPerPlayer, setAnonymousMessagesPerPlayer] = useState(2);
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showOptions, setShowOptions] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (params.game && GAME_IDS.includes(params.game as GameId)) {
      setSelectedGame(params.game as GameId);
    }
  }, [params.game]);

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
    const timeoutId = setTimeout(() => {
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
        clearTimeout(timeoutId);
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

  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const {
    containerRef: kbContainerRef,
    offset: kbOffset,
    onContainerLayout: onKbLayout,
    onScroll: onKbScroll,
  } = useKeyboardOffset({ extraPadding: 14, scrollRef });
  const chosenGame = GAME_CATALOG.find((g) => g.id === selectedGame);

  return (
    <View
      ref={kbContainerRef}
      style={{ flex: 1, backgroundColor: colors.bg }}
      onLayout={onKbLayout}
    >
      <View style={{ flex: 1, paddingBottom: kbOffset }}>
      <ScrollView
        ref={scrollRef}
        style={styles.screen}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        onScroll={onKbScroll}
        scrollEventThrottle={16}
      >
        <ArcadeCard noPadding>
          <GameArtwork gameId={selectedGame} height={118} />
          <View style={styles.body}>
            <View>
              <Text style={styles.kicker}>HOST A PARTY</Text>
              <Text style={styles.title}>Create Room</Text>
              {chosenGame && (
                <Text style={styles.chosenMeta}>
                  Starting with {chosenGame.name} ({chosenGame.minPlayers}–{chosenGame.maxPlayers} players)
                </Text>
              )}
            </View>

            {/* Nickname & Editable Avatar */}
            <View style={styles.playerBox}>
              <AvatarPickerButton avatarId={avatarId} onChange={setAvatarId} />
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

            <Text style={styles.label}>ROOM NAME</Text>
            <TextInput
              value={roomName}
              onChangeText={setRoomName}
              placeholder="Chaos Party"
              placeholderTextColor={colors.textMuted}
              maxLength={40}
              style={styles.input}
            />

            <Text style={styles.label}>STARTING GAME ({GAME_CATALOG.length} MODES)</Text>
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

            <Text style={styles.label}>VISIBILITY</Text>
            <View style={styles.segmentRow}>
              {(
                [
                  { id: 'private', label: 'Private' },
                  { id: 'public', label: 'Public' },
                  { id: 'invite-only', label: 'Invite Only' },
                ] as const
              ).map((v) => {
                const active = visibility === v.id;
                return (
                  <Pressable
                    key={v.id}
                    style={[styles.segmentBtn, active && styles.segmentBtnActive]}
                    onPress={() => setVisibility(v.id)}
                  >
                    <Text style={[styles.segmentText, active && styles.segmentTextActive]}>
                      {v.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <Text style={styles.label}>INTENSITY</Text>
            <View style={styles.segmentRow}>
              {CONTENT_INTENSITIES.map((lvl) => {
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

            {/* Collapsible More Options (1:1 Website) */}
            <View style={styles.moreBox}>
              <Pressable
                style={styles.moreHeader}
                onPress={() => setShowOptions((v) => !v)}
              >
                <Text style={styles.moreHeaderText}>
                  More Options (Timer, Max Players, Password)
                </Text>
                <Ionicons
                  name={showOptions ? 'chevron-up' : 'chevron-down'}
                  size={18}
                  color={colors.textSecondary}
                />
              </Pressable>

              {showOptions && (
                <View style={styles.moreBody}>
                  <Text style={styles.label}>ROUND TIMER</Text>
                  <View style={styles.segmentRow}>
                    {[
                      { l: 'Off', v: 0 },
                      { l: '15s', v: 15 },
                      { l: '30s', v: 30 },
                      { l: '45s', v: 45 },
                      { l: '60s', v: 60 },
                      { l: '90s', v: 90 },
                    ].map((t) => {
                      const active = timerSeconds === t.v;
                      return (
                        <Pressable
                          key={t.v}
                          style={[styles.segmentBtn, active && styles.segmentBtnActive]}
                          onPress={() => setTimerSeconds(t.v)}
                        >
                          <Text
                            style={[styles.segmentText, active && styles.segmentTextActive]}
                          >
                            {t.l}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>

                  <Text style={styles.label}>MAX PLAYERS ({maxPlayers})</Text>
                  <View style={styles.segmentRow}>
                    {[2, 4, 6, 8, 12, 16].map((n) => {
                      const active = maxPlayers === n;
                      return (
                        <Pressable
                          key={n}
                          style={[styles.segmentBtn, active && styles.segmentBtnActive]}
                          onPress={() => setMaxPlayers(n)}
                        >
                          <Text
                            style={[styles.segmentText, active && styles.segmentTextActive]}
                          >
                            {n}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>

                  <Text style={styles.label}>WHO SAID THAT? MODE</Text>
                  <View style={styles.segmentRow}>
                    {(
                      [
                        { id: 'classic', label: 'Classic (All Submit)' },
                        { id: 'spotlight', label: 'Spotlight (1 Target)' },
                      ] as const
                    ).map((m) => {
                      const active = anonymousMode === m.id;
                      return (
                        <Pressable
                          key={m.id}
                          style={[styles.segmentBtn, active && styles.segmentBtnActive]}
                          onPress={() => setAnonymousMode(m.id)}
                        >
                          <Text
                            style={[styles.segmentText, active && styles.segmentTextActive]}
                          >
                            {m.label}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>

                  <Text style={styles.label}>ANONYMOUS MSGS / PLAYER</Text>
                  <View style={styles.segmentRow}>
                    {[1, 2, 3, 5].map((n) => {
                      const active = anonymousMessagesPerPlayer === n;
                      return (
                        <Pressable
                          key={n}
                          style={[styles.segmentBtn, active && styles.segmentBtnActive]}
                          onPress={() => setAnonymousMessagesPerPlayer(n)}
                        >
                          <Text
                            style={[styles.segmentText, active && styles.segmentTextActive]}
                          >
                            {n}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>

                  <Text style={styles.label}>ROOM PASSWORD (OPTIONAL)</Text>
                  <View style={{ position: 'relative' }}>
                    <TextInput
                      value={password}
                      onChangeText={setPassword}
                      placeholder="Leave blank for no password"
                      placeholderTextColor={colors.textMuted}
                      secureTextEntry={!showPassword}
                      returnKeyType="done"
                      style={[styles.input, { paddingRight: 48 }]}
                    />
                    <Pressable
                      onPress={() => setShowPassword((v) => !v)}
                      accessibilityRole="button"
                      accessibilityLabel={showPassword ? 'Hide password' : 'Show password'}
                      style={{ position: 'absolute', right: 4, top: 4, bottom: 4, width: 40, alignItems: 'center', justifyContent: 'center' }}
                    >
                      <Ionicons name={showPassword ? 'eye-off-outline' : 'eye-outline'} size={20} color={colors.textMuted} />
                    </Pressable>
                  </View>
                </View>
              )}
            </View>

            {error ? <Text style={styles.errorText}>{error}</Text> : null}

            <ArcadeButton
              label={loading ? 'Creating Room…' : 'CREATE CHAOS ROOM'}
              size="lg"
              fullWidth
              loading={loading}
              icon={<Ionicons name="sparkles" size={18} color="#101014" />}
              onPress={handleCreate}
            />
          </View>
        </ArcadeCard>
      </ScrollView>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 15, paddingBottom: 38 },
  body: { padding: 16, gap: 13 },
  kicker: { color: colors.orange, fontSize: 10.5, fontWeight: '900', letterSpacing: 1.3 },
  title: { color: colors.text, fontSize: 24, fontWeight: '900', marginTop: 1 },
  chosenMeta: { color: colors.lime, fontSize: 12, fontWeight: '800', marginTop: 3 },
  playerBox: {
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
  avatarGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  avatarCell: {
    width: '23%',
    height: 44,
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
  label: {
    color: colors.textMuted,
    fontSize: 10.5,
    fontWeight: '900',
    letterSpacing: 1,
    marginBottom: -5,
  },
  input: {
    backgroundColor: '#131318',
    color: colors.text,
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.12)',
    fontSize: 14,
  },
  chipsRow: { gap: 8, paddingVertical: 2 },
  gameChip: {
    paddingHorizontal: 13,
    paddingVertical: 9,
    borderRadius: 11,
    backgroundColor: '#15151B',
    borderWidth: 1.5,
    borderColor: colors.border,
  },
  gameChipActive: {
    backgroundColor: colors.orange,
    borderColor: '#FF8A73',
  },
  gameChipText: { color: colors.textSecondary, fontWeight: '800', fontSize: 12.5 },
  gameChipTextActive: { color: '#101014', fontWeight: '900' },
  segmentRow: { flexDirection: 'row', gap: 6 },
  segmentBtn: {
    flex: 1,
    paddingVertical: 9,
    paddingHorizontal: 4,
    alignItems: 'center',
    borderRadius: 10,
    backgroundColor: '#15151B',
    borderWidth: 1.5,
    borderColor: colors.border,
  },
  segmentBtnActive: {
    backgroundColor: 'rgba(255, 101, 72, 0.18)',
    borderColor: colors.orange,
  },
  segmentText: {
    color: colors.textSecondary,
    fontSize: 11.5,
    fontWeight: '800',
    textTransform: 'capitalize',
    textAlign: 'center',
  },
  segmentTextActive: { color: colors.orange, fontWeight: '900' },
  moreBox: {
    borderRadius: 13,
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: '#15151B',
    overflow: 'hidden',
  },
  moreHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  moreHeaderText: { color: colors.textSecondary, fontSize: 12.5, fontWeight: '800' },
  moreBody: {
    padding: 13,
    borderTopWidth: 1,
    borderTopColor: colors.divider,
    gap: 12,
  },
  errorText: { color: colors.error, fontSize: 13, fontWeight: '800' },
});
