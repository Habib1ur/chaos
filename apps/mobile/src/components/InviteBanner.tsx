import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { AvatarBadge } from './AvatarBadge';
import { useChaosStore } from '../stores/useChaosStore';
import { colors } from '../theme/colors';
import { triggerHaptic } from '../lib/feedback';

export function InviteBanner() {
  const insets = useSafeAreaInsets();
  const invite = useChaosStore((s) => s.incomingInvite);
  const setIncomingInvite = useChaosStore((s) => s.setIncomingInvite);

  if (!invite) return null;

  return (
    <View style={[styles.wrapper, { top: Math.max(insets.top + 8, 16) }]}>
      <View style={styles.card}>
        <AvatarBadge avatarId={invite.hostAvatar} size="sm" />
        <View style={styles.info}>
          <Text style={styles.title} numberOfLines={1}>
            {invite.hostName} invited you!
          </Text>
          <Text style={styles.sub} numberOfLines={1}>
            {invite.gameName} • Room {invite.roomCode}
          </Text>
        </View>
        <Pressable
          style={styles.joinBtn}
          onPress={() => {
            triggerHaptic('medium');
            const code = invite.roomCode;
            setIncomingInvite(null);
            router.push({ pathname: '/room/join', params: { code } });
          }}
        >
          <Text style={styles.joinText}>Join</Text>
        </Pressable>
        <Pressable
          style={styles.closeBtn}
          onPress={() => setIncomingInvite(null)}
          hitSlop={8}
        >
          <Text style={styles.closeText}>✕</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    position: 'absolute',
    top: 52,
    left: 14,
    right: 14,
    zIndex: 999,
  },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 12,
    borderRadius: 16,
    backgroundColor: colors.surfaceSecondary,
    borderWidth: 1.5,
    borderColor: colors.orange,
    elevation: 8,
  },
  info: {
    flex: 1,
  },
  title: {
    color: colors.text,
    fontSize: 14,
    fontWeight: '800',
  },
  sub: {
    color: colors.textSecondary,
    fontSize: 12,
    marginTop: 1,
  },
  joinBtn: {
    backgroundColor: colors.orange,
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 10,
  },
  joinText: {
    color: '#fff',
    fontWeight: '800',
    fontSize: 13,
  },
  closeBtn: {
    paddingHorizontal: 6,
    paddingVertical: 4,
  },
  closeText: {
    color: colors.textSecondary,
    fontSize: 15,
    fontWeight: '700',
  },
});
