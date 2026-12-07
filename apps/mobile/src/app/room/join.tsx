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
import { AVATAR_PRESETS } from '@chaos/shared';
import { useChaosStore } from '../../stores/useChaosStore';
import { getChaosSocket } from '../../lib/socket';
import { AvatarBadge } from '../../components/AvatarBadge';
import { colors } from '../../theme/colors';
import { triggerHaptic } from '../../lib/feedback';

export default function JoinRoomScreen() {
  const params = useLocalSearchParams<{ code?: string }>();
  const user = useChaosStore((s) => s.user);
  const setSession = useChaosStore((s) => s.setSession);

  const [code, setCode] = useState((params.code || '').trim().toUpperCase());
  const [nickname, setNickname] = useState(
    (user?.displayName || user?.nickname || '').trim()
  );
  const [avatarId, setAvatarId] = useState<string>(user?.avatarId || 'ghost');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (params.code) {
      setCode(params.code.trim().toUpperCase());
    }
  }, [params.code]);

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

  const handleJoin = () => {
    if (loading) return;
    setError(null);
    if (code.trim().length < 4) {
      setError('Enter a valid room code.');
      return;
    }
    if (nickname.trim().length < 2) {
      setError('Enter a nickname (at least 2 characters).');
      return;
    }

    setLoading(true);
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
        setLoading(false);
        if (!res.ok || !res.data) {
          triggerHaptic('error');
          setError(res.error || 'Could not join room.');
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
        <Text style={styles.kicker}>ENTER LOBBY</Text>
        <Text style={styles.title}>Your Friends Are Waiting.</Text>
        <Text style={styles.sub}>
          Enter the 6-character room code to jump straight into the match.
        </Text>

        <Text style={styles.label}>Room Code</Text>
        <TextInput
          value={code}
          onChangeText={(txt) => setCode(txt.toUpperCase())}
          autoCapitalize="characters"
          placeholder="X7K9P2"
          placeholderTextColor={colors.textMuted}
          maxLength={10}
          style={styles.codeInput}
        />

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

        <Text style={styles.label}>Room Password (if locked)</Text>
        <TextInput
          value={password}
          onChangeText={setPassword}
          placeholder="Optional"
          placeholderTextColor={colors.textMuted}
          secureTextEntry
          style={styles.input}
        />

        {error ? <Text style={styles.errorText}>{error}</Text> : null}

        <Pressable style={styles.submitBtn} onPress={handleJoin}>
          <Text style={styles.submitBtnText}>
            {loading ? 'Joining…' : 'Join Party Room →'}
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
    color: colors.purple,
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 1.3,
  },
  title: {
    color: colors.text,
    fontSize: 23,
    fontWeight: '900',
    marginTop: -4,
  },
  sub: {
    color: colors.textSecondary,
    fontSize: 13,
    lineHeight: 18,
  },
  label: {
    color: colors.textSecondary,
    fontSize: 12,
    fontWeight: '800',
    marginBottom: -4,
  },
  codeInput: {
    backgroundColor: colors.bgSecondary,
    color: colors.lime,
    paddingVertical: 14,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: colors.purple,
    fontSize: 24,
    fontWeight: '900',
    textAlign: 'center',
    letterSpacing: 6,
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
  errorText: {
    color: colors.error,
    fontSize: 13,
    fontWeight: '700',
  },
  submitBtn: {
    backgroundColor: colors.purple,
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
