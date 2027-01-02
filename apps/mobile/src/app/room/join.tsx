import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { AVATAR_PRESETS } from '@chaos/shared';
import { ArcadeButton, ArcadeCard } from '../../components/arcade/ArcadeUI';
import { AvatarPickerButton } from '../../components/AvatarPickerButton';
import { useChaosStore } from '../../stores/useChaosStore';
import { probeAndResolveBackend } from '../../lib/backendResolver';
import { getChaosSocket } from '../../lib/socket';
import { colors } from '../../theme/colors';
import { triggerHaptic } from '../../lib/feedback';
import { useKeyboardOffset } from '../../hooks/useKeyboardOffset';

export default function JoinRoomScreen() {
  const params = useLocalSearchParams<{ code?: string }>();
  const user = useChaosStore((s) => s.user);
  const hydrated = useChaosStore((s) => s.hydrated);
  const setSession = useChaosStore((s) => s.setSession);

  const inviteCode = (params.code || '').trim().toUpperCase();
  const [code, setCode] = useState(inviteCode);
  const [nickname, setNickname] = useState(
    (user?.displayName || user?.nickname || '').trim()
  );
  const [avatarId, setAvatarId] = useState<string>(user?.avatarId || 'ghost');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [autoJoining, setAutoJoining] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const {
    containerRef: kbContainerRef,
    offset: kbOffset,
    onContainerLayout: onKbLayout,
    onScroll: onKbScroll,
  } = useKeyboardOffset({ extraPadding: 14, scrollRef });
  const autoJoinedRef = useRef(false);

  useEffect(() => {
    autoJoinedRef.current = false;
    if (params.code) setCode(params.code.trim().toUpperCase());
  }, [params.code]);

  useEffect(() => {
    if (!hydrated || !user) return;
    const profileName = (user.displayName || user.nickname || '').trim().slice(0, 24);
    const profileAvatar = user.avatarId || avatarId;
    if (profileName && !nickname) setNickname(profileName);
    if (user.avatarId) setAvatarId(user.avatarId);

    // Auto-join when opened via invite link (?code=...) and user profile is ready
    if (inviteCode.length >= 4 && profileName.length >= 2 && !autoJoinedRef.current) {
      autoJoinedRef.current = true;
      setLoading(true);
      setAutoJoining(true);
      let cancelled = false;
      let settled = false;
      let timeoutId: ReturnType<typeof setTimeout> | undefined;

      void (async () => {
        await probeAndResolveBackend();
        if (cancelled) return;
        const socket = getChaosSocket();
        timeoutId = setTimeout(() => {
          if (settled || cancelled) return;
          settled = true;
          setLoading(false);
          setAutoJoining(false);
          setError('Server is taking too long to respond. Please check your connection and tap Join.');
        }, 12_000);
        socket.emit(
          'room:join',
          {
            code: inviteCode,
            nickname: profileName,
            avatarId: profileAvatar,
          },
          (res) => {
            if (settled || cancelled) return;
            settled = true;
            if (timeoutId) clearTimeout(timeoutId);
            setLoading(false);
            if (!res.ok || !res.data) {
              setAutoJoining(false);
              setError(res.error || "Couldn't auto-join. Check code or enter password.");
              return;
            }
            triggerHaptic('success');
            setSession(res.data);
            router.replace(`/room/${res.data.room.code}`);
          }
        );
      })();

      return () => {
        cancelled = true;
        if (timeoutId) clearTimeout(timeoutId);
      };
    }
  }, [hydrated, user, inviteCode]);

  const randomizeAvatar = () => {
    triggerHaptic('light');
    const pick = AVATAR_PRESETS[Math.floor(Math.random() * AVATAR_PRESETS.length)];
    if (pick) setAvatarId(pick.id);
  };

  const handleJoin = () => {
    if (loading) return;
    setError(null);
    if (code.trim().length < 4) {
      setError('Enter a valid 4–10 character room code.');
      return;
    }
    if (nickname.trim().length < 2) {
      setError('Enter a nickname (at least 2 characters).');
      return;
    }

    setLoading(true);
    let settled = false;
    const timeoutId = setTimeout(() => {
      if (settled) return;
      settled = true;
      setLoading(false);
      setError('Server is taking too long to respond. Please check your connection and try again.');
    }, 12_000);

    void (async () => {
      await probeAndResolveBackend();
      const socket = getChaosSocket();
      socket.emit(
        'room:join',
        {
          code: code.trim().toUpperCase(),
          nickname: nickname.trim(),
          avatarId,
          password: password.trim() || undefined,
        },
        (res) => {
          if (settled) return;
          settled = true;
          clearTimeout(timeoutId);
          setLoading(false);
          if (!res.ok || !res.data) {
            triggerHaptic('error');
            setError(res.error || "That room doesn't exist. Nice try.");
            return;
          }
          triggerHaptic('success');
          setSession(res.data);
          router.replace(`/room/${res.data.room.code}`);
        }
      );
    })();
  };

  if (autoJoining) {
    return (
      <View style={[styles.screen, { justifyContent: 'center', padding: 20 }]}>
        <ArcadeCard
          accentBorder="rgba(155, 114, 255, 0.45)"
          style={{ alignItems: 'center', gap: 12, paddingVertical: 30 }}
        >
          <ActivityIndicator size="large" color={colors.orange} />
          <Text style={styles.title}>Joining Room {inviteCode}…</Text>
          <Text style={[styles.sub, { textAlign: 'center' }]}>
            Taking you straight into the lobby.
          </Text>
        </ArcadeCard>
      </View>
    );
  }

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
      <ArcadeCard accentBorder="rgba(155, 114, 255, 0.45)" style={{ gap: 13 }}>
        <Text style={styles.kicker}>ENTER LOBBY</Text>
        <Text style={styles.title}>YOUR FRIENDS ARE WAITING.</Text>
        <Text style={styles.sub}>
          Enter the room code and jump straight into the chaos.
        </Text>

        <Text style={styles.label}>ROOM CODE</Text>
        <TextInput
          value={code}
          onChangeText={(txt) => setCode(txt.toUpperCase())}
          autoCapitalize="characters"
          returnKeyType="go"
          placeholder="X7K9P2"
          placeholderTextColor={colors.textMuted}
          maxLength={10}
          style={styles.codeInput}
        />

        <View style={styles.playerBox}>
          <AvatarPickerButton avatarId={avatarId} onChange={setAvatarId} />
          <View style={{ flex: 1 }}>
            <Text style={styles.smallLabel}>YOUR NICKNAME</Text>
            <TextInput
              value={nickname}
              onChangeText={setNickname}
              placeholder="Your nickname"
              placeholderTextColor={colors.textMuted}
              maxLength={24}
              style={styles.nickInput}
            />
          </View>
          <Pressable style={styles.shuffleBtn} onPress={randomizeAvatar}>
            <Ionicons name="shuffle" size={18} color={colors.purple} />
          </Pressable>
        </View>

        <Text style={styles.label}>ROOM PASSWORD (IF LOCKED)</Text>
        <View style={{ position: 'relative' }}>
          <TextInput
            value={password}
            onChangeText={setPassword}
            placeholder="Optional"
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

        {error ? <Text style={styles.errorText}>{error}</Text> : null}

        <ArcadeButton
          label={loading ? 'Joining…' : 'JOIN PARTY ROOM →'}
          variant="purple"
          size="lg"
          fullWidth
          loading={loading}
          onPress={handleJoin}
        />
      </ArcadeCard>
      </ScrollView>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 15, paddingBottom: 38 },
  kicker: { color: colors.purple, fontSize: 10.5, fontWeight: '900', letterSpacing: 1.3 },
  title: { color: colors.text, fontSize: 23, fontWeight: '900', marginTop: -4 },
  sub: { color: colors.textSecondary, fontSize: 13, lineHeight: 18 },
  label: {
    color: colors.textMuted,
    fontSize: 10.5,
    fontWeight: '900',
    letterSpacing: 1,
    marginBottom: -5,
  },
  codeInput: {
    backgroundColor: '#131318',
    color: colors.lime,
    paddingVertical: 14,
    borderRadius: 14,
    borderWidth: 2,
    borderColor: colors.purple,
    fontSize: 24,
    fontWeight: '900',
    textAlign: 'center',
    letterSpacing: 6,
  },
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
  smallLabel: { color: colors.textMuted, fontSize: 9.5, fontWeight: '900', letterSpacing: 1 },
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
  errorText: { color: colors.error, fontSize: 13, fontWeight: '800' },
});
