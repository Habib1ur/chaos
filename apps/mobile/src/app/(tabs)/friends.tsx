import React, { useCallback, useEffect, useState } from 'react';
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
import type { RoomInvitePayload } from '@chaos/shared';
import { useChaosStore } from '../../stores/useChaosStore';
import { apiFetch } from '../../lib/api';
import { getChaosSocket } from '../../lib/socket';
import { AvatarBadge } from '../../components/AvatarBadge';
import { colors } from '../../theme/colors';
import { triggerHaptic } from '../../lib/feedback';

interface FriendSummary {
  id: string;
  username: string;
  displayName: string;
  avatarId: string;
  isOnline?: boolean;
}

export default function FriendsScreen() {
  const user = useChaosStore((s) => s.user);
  const activeRoom = useChaosStore((s) => s.room);

  const [friends, setFriends] = useState<FriendSummary[]>([]);
  const [incoming, setIncoming] = useState<FriendSummary[]>([]);
  const [invites, setInvites] = useState<RoomInvitePayload[]>([]);
  const [query, setQuery] = useState('');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const loadFriends = useCallback(async () => {
    if (!user || user.isGuest) return;
    try {
      const [friendsRes, invitesRes] = await Promise.all([
        apiFetch<{
          ok: boolean;
          friends: FriendSummary[];
          incomingRequests: FriendSummary[];
        }>('/api/friends'),
        apiFetch<{ ok: boolean; invites: RoomInvitePayload[] }>(
          '/api/friends/invites'
        ).catch(() => ({ ok: true, invites: [] })),
      ]);

      if (friendsRes.ok) {
        setFriends(friendsRes.friends ?? []);
        setIncoming(friendsRes.incomingRequests ?? []);
      }
      if (invitesRes.ok && Array.isArray(invitesRes.invites)) {
        setInvites(invitesRes.invites);
      }
    } catch {
      // ignore
    }
  }, [user]);

  useEffect(() => {
    void loadFriends();
  }, [loadFriends]);

  const onRefresh = async () => {
    setRefreshing(true);
    await loadFriends();
    setRefreshing(false);
  };

  if (!user || user.isGuest) {
    return (
      <View style={styles.guestWrap}>
        <Text style={styles.guestTitle}>Sign In for Friends & Invites</Text>
        <Text style={styles.guestSub}>
          Create a free CHAOS account to add friends, see who is online, and beam room invites directly to their phone.
        </Text>
        <Pressable
          style={styles.primaryBtn}
          onPress={() => router.push('/(tabs)/profile')}
        >
          <Text style={styles.primaryBtnText}>Go to Sign In / Register</Text>
        </Pressable>
      </View>
    );
  }

  const sendRequest = async () => {
    const clean = query.trim();
    if (!clean) return;
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const res = await apiFetch<{ ok: boolean; status: string }>('/api/friends/request', {
        method: 'POST',
        body: JSON.stringify({ query: clean }),
      });
      triggerHaptic('success');
      setQuery('');
      setStatusMsg(
        res.status === 'accepted' ? 'Friend added!' : 'Friend request sent!'
      );
      await loadFriends();
    } catch (err) {
      triggerHaptic('error');
      setErrorMsg(err instanceof Error ? err.message : 'Could not send request');
    }
  };

  const respondRequest = async (fromUserId: string, action: 'accept' | 'decline') => {
    try {
      await apiFetch(`/api/friends/${action}`, {
        method: 'POST',
        body: JSON.stringify({ fromUserId }),
      });
      triggerHaptic('light');
      await loadFriends();
    } catch {
      // ignore
    }
  };

  const inviteToActiveRoom = (targetUserId: string, name: string) => {
    if (!activeRoom) return;
    const socket = getChaosSocket();
    socket.emit('room:invite:send', { targetUserId }, (res) => {
      if (res?.ok) {
        triggerHaptic('success');
        setStatusMsg(`Invited ${name} to ${activeRoom.code}!`);
      } else {
        setErrorMsg(res?.error || 'Could not send room invite');
      }
    });
  };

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
      {/* Add Friend */}
      <View style={styles.card}>
        <Text style={styles.cardTitle}>Add a Friend</Text>
        <View style={styles.addRow}>
          <TextInput
            value={query}
            onChangeText={setQuery}
            autoCapitalize="none"
            placeholder="@username or email"
            placeholderTextColor={colors.textMuted}
            style={styles.input}
          />
          <Pressable style={styles.addBtn} onPress={sendRequest}>
            <Text style={styles.addBtnText}>Add</Text>
          </Pressable>
        </View>
        {errorMsg ? <Text style={styles.errorText}>{errorMsg}</Text> : null}
        {statusMsg ? <Text style={styles.successText}>{statusMsg}</Text> : null}
      </View>

      {/* Active Room Invites */}
      {invites.length > 0 && (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Room Invites ({invites.length})</Text>
          {invites.map((inv) => (
            <View key={inv.id} style={styles.row}>
              <AvatarBadge avatarId={inv.hostAvatar} size="sm" />
              <View style={{ flex: 1 }}>
                <Text style={styles.rowName}>{inv.roomName}</Text>
                <Text style={styles.rowSub}>
                  {inv.gameName} • Hosted by {inv.hostName}
                </Text>
              </View>
              <Pressable
                style={styles.smallOrangeBtn}
                onPress={() =>
                  router.push({ pathname: '/room/join', params: { code: inv.roomCode } })
                }
              >
                <Text style={styles.smallBtnText}>Join</Text>
              </Pressable>
            </View>
          ))}
        </View>
      )}

      {/* Incoming Friend Requests */}
      {incoming.length > 0 && (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Friend Requests ({incoming.length})</Text>
          {incoming.map((req) => (
            <View key={req.id} style={styles.row}>
              <AvatarBadge avatarId={req.avatarId} size="sm" isOnline={req.isOnline} />
              <View style={{ flex: 1 }}>
                <Text style={styles.rowName}>{req.displayName}</Text>
                <Text style={styles.rowSub}>@{req.username}</Text>
              </View>
              <Pressable
                style={styles.smallLimeBtn}
                onPress={() => respondRequest(req.id, 'accept')}
              >
                <Text style={styles.smallLimeText}>Accept</Text>
              </Pressable>
              <Pressable
                style={styles.smallGhostBtn}
                onPress={() => respondRequest(req.id, 'decline')}
              >
                <Text style={styles.smallGhostText}>✕</Text>
              </Pressable>
            </View>
          ))}
        </View>
      )}

      {/* Friends List */}
      <View style={styles.card}>
        <Text style={styles.cardTitle}>Your Friends ({friends.length})</Text>
        {friends.length === 0 ? (
          <Text style={styles.emptyText}>
            No friends added yet. Search by @username or email above!
          </Text>
        ) : (
          friends.map((fr) => (
            <View key={fr.id} style={styles.row}>
              <AvatarBadge avatarId={fr.avatarId} size="sm" isOnline={fr.isOnline} />
              <View style={{ flex: 1 }}>
                <Text style={styles.rowName}>{fr.displayName}</Text>
                <Text style={styles.rowSub}>
                  @{fr.username} • {fr.isOnline ? '🟢 Online' : 'Offline'}
                </Text>
              </View>
              {activeRoom ? (
                <Pressable
                  style={styles.smallOrangeBtn}
                  onPress={() => inviteToActiveRoom(fr.id, fr.displayName)}
                >
                  <Text style={styles.smallBtnText}>Invite</Text>
                </Pressable>
              ) : null}
            </View>
          ))
        )}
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
    gap: 16,
    paddingBottom: 32,
  },
  guestWrap: {
    flex: 1,
    backgroundColor: colors.bg,
    justifyContent: 'center',
    padding: 24,
    gap: 12,
  },
  guestTitle: {
    color: colors.text,
    fontSize: 22,
    fontWeight: '900',
    textAlign: 'center',
  },
  guestSub: {
    color: colors.textSecondary,
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
  },
  primaryBtn: {
    backgroundColor: colors.orange,
    paddingVertical: 14,
    borderRadius: 12,
    alignItems: 'center',
    marginTop: 6,
  },
  primaryBtnText: {
    color: '#fff',
    fontWeight: '800',
    fontSize: 15,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: 16,
    padding: 15,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 10,
  },
  cardTitle: {
    color: colors.text,
    fontSize: 16,
    fontWeight: '900',
  },
  addRow: {
    flexDirection: 'row',
    gap: 8,
  },
  input: {
    flex: 1,
    backgroundColor: colors.bgSecondary,
    color: colors.text,
    paddingHorizontal: 13,
    paddingVertical: 10,
    borderRadius: 11,
    borderWidth: 1,
    borderColor: colors.border,
    fontSize: 14,
  },
  addBtn: {
    backgroundColor: colors.orange,
    paddingHorizontal: 18,
    justifyContent: 'center',
    borderRadius: 11,
  },
  addBtnText: {
    color: '#fff',
    fontWeight: '800',
    fontSize: 14,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 10,
    borderRadius: 12,
    backgroundColor: colors.surfaceSecondary,
  },
  rowName: {
    color: colors.text,
    fontSize: 14,
    fontWeight: '800',
  },
  rowSub: {
    color: colors.textSecondary,
    fontSize: 12,
  },
  smallOrangeBtn: {
    backgroundColor: colors.orange,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 9,
  },
  smallBtnText: {
    color: '#fff',
    fontWeight: '800',
    fontSize: 12,
  },
  smallLimeBtn: {
    backgroundColor: 'rgba(197, 243, 106, 0.16)',
    borderWidth: 1,
    borderColor: colors.lime,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 9,
  },
  smallLimeText: {
    color: colors.lime,
    fontWeight: '800',
    fontSize: 12,
  },
  smallGhostBtn: {
    paddingHorizontal: 9,
    paddingVertical: 6,
  },
  smallGhostText: {
    color: colors.textSecondary,
    fontWeight: '800',
  },
  emptyText: {
    color: colors.textSecondary,
    fontSize: 13,
  },
  errorText: {
    color: colors.error,
    fontSize: 12,
    fontWeight: '700',
  },
  successText: {
    color: colors.lime,
    fontSize: 12,
    fontWeight: '700',
  },
});
