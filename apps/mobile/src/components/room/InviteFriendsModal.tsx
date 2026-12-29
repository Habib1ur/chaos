import React, { useCallback, useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import Ionicons from '@expo/vector-icons/Ionicons';
import { ArcadeButton, ArcadeListSkeleton } from '../arcade/ArcadeUI';
import { AvatarBadge } from '../AvatarBadge';
import { useChaosStore } from '../../stores/useChaosStore';
import { apiFetch } from '../../lib/api';
import { getChaosSocket } from '../../lib/socket';
import { colors } from '../../theme/colors';
import { triggerHaptic } from '../../lib/feedback';

interface FriendSummary {
  id: string;
  username: string;
  displayName: string;
  avatarId: string;
  isOnline?: boolean;
}

export function InviteFriendsModal({
  open,
  roomCode,
  onClose,
}: {
  open: boolean;
  roomCode: string;
  onClose: () => void;
}) {
  const user = useChaosStore((s) => s.user);
  const [friends, setFriends] = useState<FriendSummary[]>([]);
  const [loadingFriends, setLoadingFriends] = useState(false);
  const [sentIds, setSentIds] = useState<Record<string, boolean>>({});
  const [sendingId, setSendingId] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadFriends = useCallback(async () => {
    if (!user || user.isGuest) return;
    setLoadingFriends(true);
    try {
      const res = await apiFetch<{ ok: boolean; friends: FriendSummary[] }>(
        '/api/friends'
      );
      if (res.ok) {
        const sorted = [...(res.friends ?? [])].sort(
          (a, b) => Number(Boolean(b.isOnline)) - Number(Boolean(a.isOnline))
        );
        setFriends(sorted);
      }
    } catch {
      // ignore
    } finally {
      setLoadingFriends(false);
    }
  }, [user]);

  useEffect(() => {
    if (open) void loadFriends();
  }, [open, loadFriends]);

  const sendInvite = (fr: FriendSummary) => {
    setErrorMsg(null);
    setStatusMsg(null);
    setSendingId(fr.id);
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      setSendingId(null);
      setErrorMsg('Invite request timed out. Please try again.');
    }, 6500);
    getChaosSocket().emit('room:invite:send', { targetUserId: fr.id }, (res) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      setSendingId(null);
      if (res?.ok) {
        triggerHaptic('success');
        setSentIds((p) => ({ ...p, [fr.id]: true }));
        setStatusMsg(`Invited ${fr.displayName}!`);
      } else {
        setErrorMsg(res?.error || 'Could not send invite.');
      }
    });
  };

  return (
    <Modal visible={open} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable style={styles.card} onPress={() => {}}>
          <View style={styles.header}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Ionicons name="people" size={19} color={colors.orange} />
              <Text style={styles.title}>Invite Friends</Text>
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <Pressable onPress={() => void loadFriends()} hitSlop={8}>
                <Ionicons name="refresh" size={18} color={colors.textSecondary} />
              </Pressable>
              <Pressable onPress={onClose} hitSlop={8}>
                <Ionicons name="close" size={22} color={colors.textSecondary} />
              </Pressable>
            </View>
          </View>

          {statusMsg ? <Text style={styles.status}>{statusMsg}</Text> : null}
          {errorMsg ? <Text style={styles.error}>{errorMsg}</Text> : null}

          {loadingFriends && friends.length === 0 ? (
            <ArcadeListSkeleton count={3} />
          ) : !user || user.isGuest || friends.length === 0 ? (
            <View style={{ gap: 10, paddingVertical: 8 }}>
              <Text style={styles.sub}>
                {!user || user.isGuest
                  ? 'Sign in with a registered CHAOS account on the Profile tab to invite friends directly, or copy the room link below!'
                  : 'No friends on your roster yet. Copy the room link below to invite anyone!'}
              </Text>
              <ArcadeButton
                label="Copy Room Invite Link"
                variant="secondary"
                size="sm"
                onPress={async () => {
                  await Clipboard.setStringAsync(
                    `https://chaos.habib.ninja/room/join?code=${roomCode}`
                  );
                  setStatusMsg('Room link copied!');
                }}
              />
            </View>
          ) : (
            <ScrollView style={{ maxHeight: 310 }} contentContainerStyle={{ gap: 8 }}>
              {friends.map((fr) => {
                const alreadySent = Boolean(sentIds[fr.id]);
                return (
                  <View key={fr.id} style={styles.row}>
                    <AvatarBadge
                      avatarId={fr.avatarId}
                      size="sm"
                      isOnline={fr.isOnline}
                    />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.name}>{fr.displayName}</Text>
                      <Text style={styles.handle}>
                        @{fr.username} · {fr.isOnline ? '🟢 Online' : 'Offline'}
                      </Text>
                    </View>
                    <ArcadeButton
                      label={
                        sendingId === fr.id
                          ? 'Sending…'
                          : alreadySent
                            ? '✓ Sent'
                            : 'Invite'
                      }
                      variant={alreadySent ? 'lime' : 'primary'}
                      size="sm"
                      loading={sendingId === fr.id}
                      onPress={() => sendInvite(fr)}
                    />
                  </View>
                );
              })}
            </ScrollView>
          )}
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.75)',
    justifyContent: 'center',
    padding: 16,
  },
  card: {
    backgroundColor: '#19191F',
    borderRadius: 20,
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.14)',
    borderBottomWidth: 6,
    borderBottomColor: '#09090C',
    padding: 16,
    gap: 12,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  title: { color: colors.text, fontSize: 18, fontWeight: '900' },
  sub: { color: colors.textSecondary, fontSize: 13, lineHeight: 18 },
  status: { color: colors.lime, fontSize: 12.5, fontWeight: '800' },
  error: { color: colors.error, fontSize: 12.5, fontWeight: '800' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 10,
    borderRadius: 12,
    backgroundColor: '#15151B',
    borderWidth: 1,
    borderColor: colors.border,
  },
  name: { color: colors.text, fontSize: 14, fontWeight: '800' },
  handle: { color: colors.textSecondary, fontSize: 11.5 },
});
