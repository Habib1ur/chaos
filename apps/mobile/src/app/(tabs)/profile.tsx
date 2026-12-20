import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Linking,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { router } from 'expo-router';
import * as Clipboard from 'expo-clipboard';
import * as Updates from 'expo-updates';
import {
  GoogleSignin,
  statusCodes,
} from '@react-native-google-signin/google-signin';
import Ionicons from '@expo/vector-icons/Ionicons';
import { AVATAR_PRESETS, type RoomInvitePayload } from '@chaos/shared';
import { ChaosHeader } from '../../components/arcade/ChaosHeader';
import { ArcadeButton, ArcadeCard } from '../../components/arcade/ArcadeUI';
import { useToastStore } from '../../components/arcade/ToastHost';
import { AvatarBadge } from '../../components/AvatarBadge';
import { useChaosStore } from '../../stores/useChaosStore';
import { apiFetch } from '../../lib/api';
import { getChaosSocket } from '../../lib/socket';
import { colors } from '../../theme/colors';
import { triggerHaptic } from '../../lib/feedback';
import {
  getNotificationPermissionState,
  registerPushNotificationsAsync,
  scheduleLocalNotification,
  type PushPermissionState,
} from '../../lib/notifications';

const GOOGLE_WEB_CLIENT_ID =
  process.env.EXPO_PUBLIC_GOOGLE_CLIENT_ID ||
  '562248930551-g3kb71fb1ld26rgfn1ddocet6349h0ij.apps.googleusercontent.com';

GoogleSignin.configure({
  webClientId: GOOGLE_WEB_CLIENT_ID,
  offlineAccess: false,
});

interface FriendSummary {
  id: string;
  username: string;
  displayName: string;
  avatarId: string;
  isOnline?: boolean;
}

interface SearchResult extends FriendSummary {
  relation: 'friend' | 'incoming' | 'outgoing' | 'none';
}

export default function ProfileHubScreen() {
  const user = useChaosStore((s) => s.user);
  const activeRoom = useChaosStore((s) => s.room);
  const serverUrl = useChaosStore((s) => s.serverUrl);
  const soundEnabled = useChaosStore((s) => s.soundEnabled);
  const toggleSound = useChaosStore((s) => s.toggleSound);
  const signInGuest = useChaosStore((s) => s.signInGuest);
  const signInEmail = useChaosStore((s) => s.signInEmail);
  const signInGoogle = useChaosStore((s) => s.signInGoogle);
  const registerEmail = useChaosStore((s) => s.registerEmail);
  const updateProfile = useChaosStore((s) => s.updateProfile);
  const deleteAccount = useChaosStore((s) => s.deleteAccount);
  const signOut = useChaosStore((s) => s.signOut);
  const updateServerUrl = useChaosStore((s) => s.updateServerUrl);
  const refreshPendingAlerts = useChaosStore((s) => s.refreshPendingAlerts);
  const setSession = useChaosStore((s) => s.setSession);
  const toast = useToastStore((s) => s.push);

  const [subTab, setSubTab] = useState<'profile' | 'friends' | 'invites'>('profile');

  // Auth / Profile state
  const [authMode, setAuthMode] = useState<'login' | 'register' | 'guest'>('login');
  const [email, setEmail] = useState('');
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState(
    user?.displayName || user?.nickname || ''
  );
  const [password, setPassword] = useState('');
  const [avatarId, setAvatarId] = useState<string>(user?.avatarId || 'fox');
  const [customUrl, setCustomUrl] = useState(serverUrl);
  const [pingStatus, setPingStatus] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);
  const [pushState, setPushState] = useState<PushPermissionState>('undetermined');

  // Friends & Invites state
  const [friends, setFriends] = useState<FriendSummary[]>([]);
  const [incoming, setIncoming] = useState<FriendSummary[]>([]);
  const [outgoing, setOutgoing] = useState<FriendSummary[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<SearchResult[]>([]);
  const [invites, setInvites] = useState<RoomInvitePayload[]>([]);
  const [joiningInviteId, setJoiningInviteId] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    if (user) {
      setDisplayName(user.displayName || user.nickname || '');
      setAvatarId(user.avatarId || 'fox');
    }
    if (user && !user.isGuest) {
      void getNotificationPermissionState().then(setPushState);
    }
  }, [user]);

  const loadSocial = useCallback(async () => {
    if (!user || user.isGuest) return;
    try {
      const [frRes, invRes] = await Promise.all([
        apiFetch<{
          ok: boolean;
          friends: FriendSummary[];
          incomingRequests: FriendSummary[];
          outgoingRequests: FriendSummary[];
        }>('/api/friends'),
        apiFetch<{ ok: boolean; invites: RoomInvitePayload[] }>(
          '/api/friends/invites'
        ).catch(() => ({ ok: true, invites: [] })),
      ]);
      if (frRes.ok) {
        setFriends(frRes.friends ?? []);
        setIncoming(frRes.incomingRequests ?? []);
        setOutgoing(frRes.outgoingRequests ?? []);
      }
      if (invRes.ok) {
        setInvites(invRes.invites ?? []);
      }
      void refreshPendingAlerts();
    } catch {
      // ignore
    }
  }, [user, refreshPendingAlerts]);

  useEffect(() => {
    void loadSocial();
    const socket = getChaosSocket();
    const onInv = (inv: RoomInvitePayload) => {
      setInvites((prev) => [
        inv,
        ...prev.filter((i) => i.roomCode !== inv.roomCode),
      ]);
    };
    socket.on('room:invite:received', onInv);
    return () => {
      socket.off('room:invite:received', onInv);
    };
  }, [loadSocial]);

  // Debounced live player search (/api/friends/search)
  useEffect(() => {
    if (!user || user.isGuest) return;
    const trimmed = searchQuery.trim();
    if (trimmed.length < 2) {
      setSearchResults([]);
      return;
    }
    const timer = setTimeout(async () => {
      try {
        const res = await apiFetch<{ ok: boolean; results: SearchResult[] }>(
          `/api/friends/search?q=${encodeURIComponent(trimmed)}`
        );
        if (res.ok) setSearchResults(res.results ?? []);
      } catch {
        // ignore
      }
    }, 260);
    return () => clearTimeout(timer);
  }, [searchQuery, user]);

  const handleAuthSubmit = async () => {
    if (busy) return;
    setBusy(true);
    try {
      if (authMode === 'guest') {
        await signInGuest(displayName.trim() || 'ChaosGuest', avatarId);
        toast('Signed in as Guest!', 'success');
      } else if (authMode === 'login') {
        await signInEmail(email.trim(), password);
        toast('Welcome back to CHAOS!', 'success');
      } else {
        await registerEmail({
          email: email.trim(),
          username: username.trim(),
          displayName: displayName.trim() || username.trim(),
          password,
        });
        toast('Account created!', 'success');
      }
      triggerHaptic('success');
    } catch (err) {
      triggerHaptic('error');
      toast(err instanceof Error ? err.message : 'Authentication failed', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveProfile = async () => {
    if (!user || busy) return;
    setBusy(true);
    try {
      await updateProfile({
        displayName: displayName.trim() || user.displayName || user.nickname,
        avatarId,
      });
      triggerHaptic('success');
      toast('Profile updated!', 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not update profile', 'error');
    } finally {
      setBusy(false);
    }
  };

  const sendFriendRequest = async (payload: { targetUserId?: string; query?: string }) => {
    try {
      const res = await apiFetch<{ ok: boolean; status: 'sent' | 'accepted' }>(
        '/api/friends/request',
        {
          method: 'POST',
          body: JSON.stringify(payload),
        }
      );
      triggerHaptic('success');
      toast(
        res.status === 'accepted' ? 'Friend added!' : 'Friend request sent!',
        'success'
      );
      setSearchQuery('');
      setSearchResults([]);
      await loadSocial();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not send request', 'error');
    }
  };

  const respondRequest = async (fromUserId: string, act: 'accept' | 'decline') => {
    try {
      await apiFetch(`/api/friends/${act}`, {
        method: 'POST',
        body: JSON.stringify({ fromUserId }),
      });
      triggerHaptic('light');
      await loadSocial();
    } catch {
      // ignore
    }
  };

  const removeFriend = async (friendId: string) => {
    try {
      await apiFetch(`/api/friends/${encodeURIComponent(friendId)}`, {
        method: 'DELETE',
      });
      toast('Removed friend', 'info');
      await loadSocial();
    } catch {
      // ignore
    }
  };

  const dismissInvite = async (inviteId: string) => {
    setInvites((prev) => prev.filter((i) => i.id !== inviteId));
    await apiFetch(`/api/friends/invites/${encodeURIComponent(inviteId)}`, {
      method: 'DELETE',
    }).catch(() => {});
  };

  const joinInvitedRoom = (inv: RoomInvitePayload) => {
    const profileName = (user?.displayName || user?.nickname || 'Player')
      .trim()
      .slice(0, 24);
    setJoiningInviteId(inv.id);
    const socket = getChaosSocket();
    socket.emit(
      'room:join',
      {
        code: inv.roomCode,
        nickname: profileName,
        avatarId: user?.avatarId || 'fox',
      },
      (res) => {
        setJoiningInviteId(null);
        if (!res.ok || !res.data) {
          toast(res.error || 'Could not join room — it may have closed.', 'error');
          return;
        }
        void dismissInvite(inv.id);
        setSession(res.data);
        router.push(`/room/${res.data.room.code}`);
      }
    );
  };

  const handleGoogleSignIn = async () => {
    if (googleBusy || busy) return;
    setGoogleBusy(true);
    triggerHaptic('light');
    try {
      await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
      const res = await GoogleSignin.signIn();
      if (res.type === 'cancelled') {
        return;
      }
      const idToken = res.data?.idToken;
      if (!idToken) {
        throw new Error('Google Sign-In did not return an ID token.');
      }
      await signInGoogle(idToken);
      triggerHaptic('success');
      toast('Signed in with Google!', 'success');
    } catch (err) {
      const code = (err as { code?: string })?.code;
      if (code === statusCodes.SIGN_IN_CANCELLED || code === statusCodes.IN_PROGRESS) {
        return;
      }
      triggerHaptic('error');
      const message =
        code === statusCodes.PLAY_SERVICES_NOT_AVAILABLE
          ? 'Google Play Services is not available on this device.'
          : err instanceof Error
            ? err.message
            : 'Please try again.';
      Alert.alert('Google Sign-In failed', message);
    } finally {
      setGoogleBusy(false);
    }
  };

  const handleEnablePush = async () => {
    triggerHaptic('light');
    const res = await registerPushNotificationsAsync();
    setPushState(res.status);
    if (res.status === 'granted') {
      triggerHaptic('success');
      toast(
        res.fcmConfigured
          ? 'Push notifications enabled!'
          : 'Notifications enabled for invites & alerts!',
        'success'
      );
    } else {
      toast('Notifications permission denied in device settings.', 'error');
    }
  };

  const handleTestPush = async () => {
    triggerHaptic('light');
    const res = await registerPushNotificationsAsync();
    setPushState(res.status);
    if (res.token) {
      await apiFetch('/api/friends/push/test', { method: 'POST' }).catch(() => {});
    }
    await scheduleLocalNotification({
      title: 'CHAOS Notifications Active!',
      body: 'You will receive friend requests and room invites here.',
      url: '/profile',
    });
    toast('Test notification sent!', 'success');
  };

  const handleServerSave = async () => {
    setPingStatus('Checking server…');
    await updateServerUrl(customUrl.trim() || null);
    const active = useChaosStore.getState().serverUrl;
    setCustomUrl(active);
    try {
      const res = await fetch(`${active}/health`);
      const json = (await res.json()) as { ok?: boolean };
      setPingStatus(
        json.ok ? `✅ Connected to ${active}` : `⚠️ Unexpected response`
      );
    } catch {
      setPingStatus(`❌ Could not reach ${active}`);
    }
  };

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
              await loadSocial();
              setRefreshing(false);
            }}
            tintColor={colors.orange}
          />
        }
      >
        {user ? (
          <>
            {/* Player Identity Hero Card */}
            <ArcadeCard style={styles.identityCard}>
              <View style={styles.identityTop}>
                <AvatarBadge avatarId={user.avatarId} size="lg" isOnline />
                <View style={{ flex: 1 }}>
                  <Text style={styles.kickerLime}>PLAYER IDENTITY</Text>
                  <Text style={styles.identityName}>
                    {user.displayName || user.nickname}
                  </Text>
                  <Text style={styles.identitySub}>
                    {user.isGuest ? 'Guest Session' : `@${user.username} · ${user.email}`}
                  </Text>
                </View>
                <ArcadeButton
                  label="Sign Out"
                  variant="secondary"
                  size="sm"
                  onPress={() => void signOut()}
                />
              </View>

              {!user.isGuest && (
                <>
                  <View style={styles.statsRow}>
                    <View style={styles.statBox}>
                      <Text style={styles.statNum}>{user.gamesPlayed ?? 0}</Text>
                      <Text style={styles.statLabel}>MATCHES</Text>
                    </View>
                    <View style={styles.statBox}>
                      <Text style={[styles.statNum, { color: colors.orange }]}>
                        {user.gamesWon ?? 0}
                      </Text>
                      <Text style={styles.statLabel}>WINS</Text>
                    </View>
                    <View style={styles.statBox}>
                      <Text style={[styles.statNum, { color: colors.purple }]}>
                        {user.totalScore ?? 0}
                      </Text>
                      <Text style={styles.statLabel}>SCORE</Text>
                    </View>
                  </View>

                  <View style={styles.pushRow}>
                    <ArcadeButton
                      label={
                        pushState === 'granted'
                          ? 'Notifications On'
                          : pushState === 'denied'
                            ? 'Notifications Blocked'
                            : 'Enable Notifications'
                      }
                      icon={
                        <Ionicons
                          name={
                            pushState === 'granted'
                              ? 'notifications'
                              : 'notifications-outline'
                          }
                          size={16}
                          color={
                            pushState === 'granted' ? '#101014' : colors.orange
                          }
                        />
                      }
                      variant={pushState === 'granted' ? 'lime' : 'secondary'}
                      size="sm"
                      style={{ flex: 1 }}
                      onPress={() => void handleEnablePush()}
                    />
                    {pushState === 'granted' && (
                      <ArcadeButton
                        label="Test"
                        variant="secondary"
                        size="sm"
                        onPress={() => void handleTestPush()}
                      />
                    )}
                  </View>
                </>
              )}
            </ArcadeCard>

            {/* 3-Tab Switcher (Profile / Friends / Invites) matching Website */}
            <View style={styles.subTabs}>
              <Pressable
                style={[styles.subTab, subTab === 'profile' && styles.subTabActive]}
                onPress={() => setSubTab('profile')}
              >
                <Text
                  style={[
                    styles.subTabText,
                    subTab === 'profile' && styles.subTabTextActive,
                  ]}
                >
                  Profile
                </Text>
              </Pressable>

              <Pressable
                style={[styles.subTab, subTab === 'friends' && styles.subTabActive]}
                onPress={() => setSubTab('friends')}
              >
                <Text
                  style={[
                    styles.subTabText,
                    subTab === 'friends' && styles.subTabTextActive,
                  ]}
                >
                  Friends {friends.length > 0 ? `(${friends.length})` : ''}
                </Text>
              </Pressable>

              <Pressable
                style={[styles.subTab, subTab === 'invites' && styles.subTabActive]}
                onPress={() => setSubTab('invites')}
              >
                <Text
                  style={[
                    styles.subTabText,
                    subTab === 'invites' && styles.subTabTextActive,
                  ]}
                >
                  Invites {invites.length > 0 ? `(${invites.length})` : ''}
                </Text>
              </Pressable>
            </View>

            {/* SUB-TAB 1: EDIT PROFILE */}
            {subTab === 'profile' && (
              <ArcadeCard style={{ gap: 12 }}>
                <Text style={styles.cardTitle}>Customize Avatar &amp; Name</Text>

                <Text style={styles.fieldLabel}>DISPLAY NAME</Text>
                <TextInput
                  value={displayName}
                  onChangeText={setDisplayName}
                  placeholder="Your nickname"
                  placeholderTextColor={colors.textMuted}
                  maxLength={24}
                  style={styles.input}
                />

                <Text style={styles.fieldLabel}>SELECT AVATAR</Text>
                <View style={styles.avatarGrid}>
                  {AVATAR_PRESETS.map((av) => {
                    const selected = avatarId === av.id;
                    return (
                      <Pressable
                        key={av.id}
                        style={[
                          styles.avatarItem,
                          selected && styles.avatarItemSelected,
                        ]}
                        onPress={() => {
                          triggerHaptic('light');
                          setAvatarId(av.id);
                        }}
                      >
                        <Text style={{ fontSize: 22 }}>{av.emoji}</Text>
                      </Pressable>
                    );
                  })}
                </View>

                <ArcadeButton
                  label={busy ? 'Saving…' : 'Save Profile'}
                  fullWidth
                  onPress={handleSaveProfile}
                />

                {!user.isGuest && (
                  <Pressable
                    style={styles.deleteLinkBtn}
                    onPress={() => {
                      Alert.alert(
                        'Delete CHAOS Account?',
                        'This permanently deletes your account, stats, and friend list. This cannot be undone.',
                        [
                          { text: 'Cancel', style: 'cancel' },
                          {
                            text: 'Delete Permanently',
                            style: 'destructive',
                            onPress: async () => {
                              try {
                                await deleteAccount();
                                toast('Your account has been permanently deleted.', 'info');
                              } catch (err) {
                                toast(
                                  err instanceof Error
                                    ? err.message
                                    : 'Failed to delete account',
                                  'error'
                                );
                              }
                            },
                          },
                        ]
                      );
                    }}
                  >
                    <Text style={styles.deleteLinkText}>Delete Account Permanently</Text>
                  </Pressable>
                )}
              </ArcadeCard>
            )}

            {/* SUB-TAB 2: FRIENDS SECTION */}
            {subTab === 'friends' && (
              user.isGuest ? (
                <ArcadeCard style={{ gap: 10 }}>
                  <Text style={styles.cardTitle}>Registered Account Required</Text>
                  <Text style={styles.cardSub}>
                    Sign out of Guest mode and create a free CHAOS account to add friends and send live room invites.
                  </Text>
                </ArcadeCard>
              ) : (
                <ArcadeCard style={{ gap: 13 }}>
                  <View style={styles.rowBetween}>
                    <Text style={styles.cardTitle}>Friends ({friends.length})</Text>
                    {user.username && (
                      <ArcadeButton
                        label={`Copy @${user.username}`}
                        variant="secondary"
                        size="sm"
                        onPress={async () => {
                          await Clipboard.setStringAsync(`@${user.username}`);
                          toast(`Copied @${user.username}`, 'success');
                        }}
                      />
                    )}
                  </View>

                  <View style={styles.searchAddRow}>
                    <TextInput
                      value={searchQuery}
                      onChangeText={setSearchQuery}
                      autoCapitalize="none"
                      placeholder="Search @username, name, or email…"
                      placeholderTextColor={colors.textMuted}
                      style={[styles.input, { flex: 1 }]}
                    />
                    <ArcadeButton
                      label="Add"
                      size="sm"
                      disabled={searchQuery.trim().length < 2}
                      onPress={() =>
                        void sendFriendRequest({ query: searchQuery.trim() })
                      }
                    />
                  </View>

                  {/* Live Search Results */}
                  {searchResults.length > 0 && (
                    <View style={{ gap: 8 }}>
                      <Text style={styles.fieldLabel}>SEARCH RESULTS</Text>
                      {searchResults.map((r) => (
                        <View key={r.id} style={styles.friendRow}>
                          <AvatarBadge
                            avatarId={r.avatarId}
                            size="sm"
                            isOnline={r.isOnline}
                          />
                          <View style={{ flex: 1 }}>
                            <Text style={styles.friendName}>{r.displayName}</Text>
                            <Text style={styles.friendHandle}>@{r.username}</Text>
                          </View>
                          {r.relation === 'friend' ? (
                            <Text style={styles.limeMeta}>Friends ✓</Text>
                          ) : r.relation === 'outgoing' ? (
                            <Text style={styles.mutedMeta}>Requested</Text>
                          ) : r.relation === 'incoming' ? (
                            <ArcadeButton
                              label="Accept"
                              variant="lime"
                              size="sm"
                              onPress={() => void respondRequest(r.id, 'accept')}
                            />
                          ) : (
                            <ArcadeButton
                              label="+ Add"
                              size="sm"
                              onPress={() =>
                                void sendFriendRequest({ targetUserId: r.id })
                              }
                            />
                          )}
                        </View>
                      ))}
                    </View>
                  )}

                  {/* Incoming Requests */}
                  {incoming.length > 0 && (
                    <View style={{ gap: 8 }}>
                      <Text style={styles.fieldLabel}>
                        INCOMING REQUESTS ({incoming.length})
                      </Text>
                      {incoming.map((req) => (
                        <View key={req.id} style={styles.friendRow}>
                          <AvatarBadge avatarId={req.avatarId} size="sm" />
                          <View style={{ flex: 1 }}>
                            <Text style={styles.friendName}>{req.displayName}</Text>
                            <Text style={styles.friendHandle}>@{req.username}</Text>
                          </View>
                          <ArcadeButton
                            label="Accept"
                            variant="lime"
                            size="sm"
                            onPress={() => void respondRequest(req.id, 'accept')}
                          />
                          <Pressable
                            onPress={() => void respondRequest(req.id, 'decline')}
                            style={{ padding: 6 }}
                          >
                            <Ionicons name="close" size={18} color={colors.textMuted} />
                          </Pressable>
                        </View>
                      ))}
                    </View>
                  )}

                  {/* Outgoing Requests */}
                  {outgoing.length > 0 && (
                    <View style={{ gap: 6 }}>
                      <Text style={styles.fieldLabel}>
                        SENT REQUESTS ({outgoing.length})
                      </Text>
                      {outgoing.map((o) => (
                        <View key={o.id} style={styles.friendRow}>
                          <AvatarBadge avatarId={o.avatarId} size="sm" />
                          <View style={{ flex: 1 }}>
                            <Text style={styles.friendName}>{o.displayName}</Text>
                            <Text style={styles.friendHandle}>@{o.username}</Text>
                          </View>
                          <Text style={styles.mutedMeta}>Pending…</Text>
                        </View>
                      ))}
                    </View>
                  )}

                  {/* Friends Roster */}
                  {friends.length === 0 ? (
                    <Text style={styles.cardSub}>
                      No friends yet. Search above to build your game-night squad!
                    </Text>
                  ) : (
                    friends.map((fr) => (
                      <View key={fr.id} style={styles.friendRow}>
                        <AvatarBadge
                          avatarId={fr.avatarId}
                          size="sm"
                          isOnline={fr.isOnline}
                        />
                        <View style={{ flex: 1 }}>
                          <Text style={styles.friendName}>{fr.displayName}</Text>
                          <Text style={styles.friendHandle}>
                            @{fr.username} · {fr.isOnline ? '🟢 Online' : 'Offline'}
                          </Text>
                        </View>
                        {activeRoom && (
                          <ArcadeButton
                            label="Invite"
                            size="sm"
                            onPress={() => {
                              getChaosSocket().emit(
                                'room:invite:send',
                                { targetUserId: fr.id },
                                (res) => {
                                  if (res?.ok) {
                                    toast(`Invited ${fr.displayName}!`, 'success');
                                  } else {
                                    toast(res?.error || 'Invite failed', 'error');
                                  }
                                }
                              );
                            }}
                          />
                        )}
                        <Pressable
                          onPress={() => void removeFriend(fr.id)}
                          hitSlop={8}
                          style={{ padding: 6 }}
                        >
                          <Ionicons
                            name="person-remove-outline"
                            size={17}
                            color={colors.textMuted}
                          />
                        </Pressable>
                      </View>
                    ))
                  )}
                </ArcadeCard>
              )
            )}

            {/* SUB-TAB 3: INVITES SECTION */}
            {subTab === 'invites' && (
              <ArcadeCard style={{ gap: 12 }}>
                <View style={styles.rowBetween}>
                  <Text style={styles.cardTitle}>
                    Room Invites ({invites.length})
                  </Text>
                  <ArcadeButton
                    label="Refresh"
                    variant="secondary"
                    size="sm"
                    onPress={() => void loadSocial()}
                  />
                </View>

                {invites.length === 0 ? (
                  <Text style={styles.cardSub}>
                    No active room invites right now. When a friend invites you to a room, it will pop up here!
                  </Text>
                ) : (
                  invites.map((inv) => (
                    <View key={inv.id} style={styles.inviteRow}>
                      <AvatarBadge avatarId={inv.hostAvatar} size="sm" isOnline />
                      <View style={{ flex: 1 }}>
                        <Text style={styles.friendName}>
                          {inv.hostName} → {inv.roomName}
                        </Text>
                        <Text style={styles.friendHandle}>
                          {inv.gameName} · Code {inv.roomCode}
                        </Text>
                      </View>
                      <ArcadeButton
                        label={joiningInviteId === inv.id ? '…' : 'Join'}
                        size="sm"
                        onPress={() => joinInvitedRoom(inv)}
                      />
                      <Pressable
                        onPress={() => void dismissInvite(inv.id)}
                        style={{ padding: 6 }}
                      >
                        <Ionicons name="close" size={18} color={colors.textMuted} />
                      </Pressable>
                    </View>
                  ))
                )}
              </ArcadeCard>
            )}
          </>
        ) : (
          /* SIGNED OUT AUTH CARD */
          <ArcadeCard style={{ gap: 12 }}>
            <Text style={styles.kickerLime}>PLAYER ACCOUNT</Text>
            <Text style={styles.cardTitle}>Sign In to CHAOS</Text>
            <Text style={styles.cardSub}>
              Sign in to add friends, send instant room invites, and track career victories.
            </Text>

            <Pressable
              disabled={googleBusy || busy}
              onPress={() => void handleGoogleSignIn()}
              style={({ pressed }) => [
                styles.googleBtn,
                pressed && { opacity: 0.85, transform: [{ translateY: 1 }] },
              ]}
            >
              <Ionicons name="logo-google" size={18} color="#101014" />
              <Text style={styles.googleBtnText}>
                {googleBusy ? 'Connecting to Google...' : 'Continue with Google'}
              </Text>
            </Pressable>

            <View style={styles.orDivider}>
              <View style={styles.orLine} />
              <Text style={styles.orText}>OR USE EMAIL / GUEST</Text>
              <View style={styles.orLine} />
            </View>

            <View style={styles.subTabs}>
              {(['login', 'register', 'guest'] as const).map((m) => (
                <Pressable
                  key={m}
                  style={[styles.subTab, authMode === m && styles.subTabActive]}
                  onPress={() => setAuthMode(m)}
                >
                  <Text
                    style={[
                      styles.subTabText,
                      authMode === m && styles.subTabTextActive,
                    ]}
                  >
                    {m === 'login' ? 'Sign In' : m === 'register' ? 'Register' : 'Guest'}
                  </Text>
                </Pressable>
              ))}
            </View>

            {authMode !== 'guest' && (
              <>
                <Text style={styles.fieldLabel}>EMAIL</Text>
                <TextInput
                  value={email}
                  onChangeText={setEmail}
                  autoCapitalize="none"
                  keyboardType="email-address"
                  placeholder="you@example.com"
                  placeholderTextColor={colors.textMuted}
                  style={styles.input}
                />
              </>
            )}

            {authMode === 'register' && (
              <>
                <Text style={styles.fieldLabel}>USERNAME</Text>
                <TextInput
                  value={username}
                  onChangeText={setUsername}
                  autoCapitalize="none"
                  placeholder="chaos_legend"
                  placeholderTextColor={colors.textMuted}
                  style={styles.input}
                />
              </>
            )}

            {authMode !== 'login' && (
              <>
                <Text style={styles.fieldLabel}>DISPLAY NAME</Text>
                <TextInput
                  value={displayName}
                  onChangeText={setDisplayName}
                  placeholder="Your party nickname"
                  placeholderTextColor={colors.textMuted}
                  style={styles.input}
                />
              </>
            )}

            {authMode !== 'guest' && (
              <>
                <Text style={styles.fieldLabel}>PASSWORD</Text>
                <TextInput
                  value={password}
                  onChangeText={setPassword}
                  secureTextEntry
                  placeholder="••••••••"
                  placeholderTextColor={colors.textMuted}
                  style={styles.input}
                />
              </>
            )}

            <ArcadeButton
              label={
                busy
                  ? 'Please wait…'
                  : authMode === 'login'
                    ? 'Sign In →'
                    : authMode === 'register'
                      ? 'Create Account →'
                      : 'Continue as Guest →'
              }
              size="lg"
              fullWidth
              onPress={handleAuthSubmit}
            />
          </ArcadeCard>
        )}

        {/* Preferences & Server Configuration */}
        <ArcadeCard style={{ gap: 12 }}>
          <Text style={styles.cardTitle}>Preferences &amp; Server</Text>

          <View style={styles.switchRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.friendName}>Sound &amp; Voice Announcer</Text>
              <Text style={styles.friendHandle}>
                Arena TTS announcements &amp; tactile effects
              </Text>
            </View>
            <Switch
              value={soundEnabled}
              onValueChange={toggleSound}
              trackColor={{ false: colors.surfaceSecondary, true: colors.orange }}
            />
          </View>

          <Text style={styles.fieldLabel}>CHAOS SERVER URL</Text>
          <TextInput
            value={customUrl}
            onChangeText={setCustomUrl}
            autoCapitalize="none"
            placeholder="https://chaos-xagx.onrender.com"
            placeholderTextColor={colors.textMuted}
            style={styles.input}
          />
          {pingStatus ? <Text style={styles.friendHandle}>{pingStatus}</Text> : null}

          <View style={{ flexDirection: 'row', gap: 8 }}>
            <ArcadeButton
              label="Save & Test"
              variant="secondary"
              size="sm"
              style={{ flex: 1 }}
              onPress={handleServerSave}
            />
            <ArcadeButton
              label="Reset Auto"
              variant="ghost"
              size="sm"
              onPress={async () => {
                await updateServerUrl(null);
                setCustomUrl(useChaosStore.getState().serverUrl);
                setPingStatus('Reset to default server');
              }}
            />
          </View>

          <ArcadeButton
            label="Check for App Updates"
            variant="secondary"
            size="sm"
            onPress={async () => {
              if (__DEV__) {
                toast('OTA update checks run in production builds.', 'info');
                return;
              }
              try {
                const check = await Updates.checkForUpdateAsync();
                if (!check.isAvailable) {
                  toast('You are on the latest version!', 'success');
                  return;
                }
                toast('Downloading update…', 'info');
                await Updates.fetchUpdateAsync();
                Alert.alert(
                  'Update Ready',
                  'A new CHAOS update has been downloaded. Restart now to apply it?',
                  [
                    { text: 'Later', style: 'cancel' },
                    { text: 'Restart Now', onPress: () => void Updates.reloadAsync() },
                  ]
                );
              } catch {
                toast('Could not check for updates right now.', 'error');
              }
            }}
          />

          <Pressable
            style={styles.deleteLinkBtn}
            onPress={() => void Linking.openURL('https://chaos.habib.ninja/privacy')}
          >
            <Text style={styles.privacyLinkText}>
              Privacy Policy &amp; Account Deletion Info ↗
            </Text>
          </Pressable>
        </ArcadeCard>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 15, gap: 14, paddingBottom: 36 },
  identityCard: { gap: 12 },
  identityTop: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  kickerLime: { color: colors.lime, fontSize: 10, fontWeight: '900', letterSpacing: 1.2 },
  identityName: { color: colors.text, fontSize: 20, fontWeight: '900' },
  identitySub: { color: colors.textSecondary, fontSize: 12, marginTop: 1 },
  statsRow: { flexDirection: 'row', gap: 8 },
  statBox: {
    flex: 1,
    backgroundColor: '#15151B',
    borderRadius: 12,
    padding: 10,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.border,
  },
  statNum: { color: colors.lime, fontSize: 18, fontWeight: '900' },
  statLabel: { color: colors.textMuted, fontSize: 9.5, fontWeight: '900', marginTop: 2 },
  subTabs: {
    flexDirection: 'row',
    backgroundColor: '#15151B',
    borderRadius: 13,
    padding: 4,
    gap: 4,
    borderWidth: 1.5,
    borderColor: colors.border,
  },
  subTab: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: 10,
    alignItems: 'center',
  },
  subTabActive: { backgroundColor: colors.orange },
  subTabText: { color: colors.textSecondary, fontSize: 12.5, fontWeight: '800' },
  subTabTextActive: { color: '#101014', fontWeight: '900' },
  cardTitle: { color: colors.text, fontSize: 18, fontWeight: '900' },
  cardSub: { color: colors.textSecondary, fontSize: 13, lineHeight: 18 },
  fieldLabel: {
    color: colors.textMuted,
    fontSize: 10.5,
    fontWeight: '900',
    letterSpacing: 1,
    marginBottom: -4,
  },
  input: {
    backgroundColor: '#131318',
    color: colors.text,
    paddingHorizontal: 13,
    paddingVertical: 11,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.12)',
    fontSize: 14,
  },
  avatarGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  avatarItem: {
    width: '22.8%',
    height: 46,
    borderRadius: 11,
    backgroundColor: '#15151B',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: colors.border,
  },
  avatarItemSelected: {
    borderColor: colors.orange,
    backgroundColor: 'rgba(255,101,72,0.16)',
  },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  searchAddRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  friendRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 10,
    borderRadius: 12,
    backgroundColor: '#15151B',
    borderWidth: 1,
    borderColor: colors.border,
  },
  inviteRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 11,
    borderRadius: 12,
    backgroundColor: '#15151B',
    borderWidth: 1.5,
    borderColor: 'rgba(255,101,72,0.45)',
  },
  friendName: { color: colors.text, fontSize: 14, fontWeight: '800' },
  friendHandle: { color: colors.textSecondary, fontSize: 11.5, marginTop: 1 },
  limeMeta: { color: colors.lime, fontSize: 12, fontWeight: '800' },
  mutedMeta: { color: colors.textMuted, fontSize: 12, fontWeight: '700' },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  deleteLinkBtn: { paddingVertical: 6, alignItems: 'center' },
  deleteLinkText: {
    color: colors.textMuted,
    fontSize: 12,
    fontWeight: '700',
    textDecorationLine: 'underline',
  },
  privacyLinkText: { color: colors.purple, fontSize: 12, fontWeight: '800' },
  pushRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  googleBtn: {
    backgroundColor: '#FFFFFF',
    borderRadius: 13,
    paddingVertical: 12,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    borderBottomWidth: 3,
    borderBottomColor: '#CBD5E1',
  },
  googleBtnText: {
    color: '#101014',
    fontWeight: '900',
    fontSize: 14,
  },
  orDivider: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginVertical: 2,
  },
  orLine: {
    flex: 1,
    height: 1,
    backgroundColor: colors.border,
  },
  orText: {
    color: colors.textMuted,
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 0.8,
  },
});
