import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Linking,
  Modal,
  Platform,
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
import * as WebBrowser from 'expo-web-browser';
import Ionicons from '@expo/vector-icons/Ionicons';
import { AVATAR_PRESETS, type RoomInvitePayload } from '@chaos/shared';
import { ChaosHeader } from '../../components/arcade/ChaosHeader';
import { ArcadeButton, ArcadeCard, ArcadeListSkeleton } from '../../components/arcade/ArcadeUI';
import { useToastStore } from '../../components/arcade/ToastHost';
import { showArcadeAlert } from '../../components/arcade/ArcadeAlertHost';
import { AvatarBadge } from '../../components/AvatarBadge';
import { useChaosStore } from '../../stores/useChaosStore';
import { apiFetch } from '../../lib/api';
import { getActiveBackendKind, onBackendChanged, type BackendKind } from '../../lib/backendResolver';
import { getChaosSocket } from '../../lib/socket';
import { colors } from '../../theme/colors';
import { triggerHaptic } from '../../lib/feedback';
import { useKeyboardOffset } from '../../hooks/useKeyboardOffset';
import {
  getNotificationPermissionState,
  registerPushNotificationsAsync,
  scheduleLocalNotification,
  type PushPermissionState,
} from '../../lib/notifications';

const SUPABASE_URL = (
  process.env.EXPO_PUBLIC_SUPABASE_URL ||
  'https://agmiokgclvprjppzwfpm.supabase.co'
).replace(/\/+$/, '');
const AUTH_REDIRECT_URL = 'chaos://auth/callback';

WebBrowser.maybeCompleteAuthSession();

function extractAccessToken(url: string): string | null {
  const hashIdx = url.indexOf('#');
  const queryIdx = url.indexOf('?');
  const parts: string[] = [];
  if (hashIdx >= 0) parts.push(url.slice(hashIdx + 1));
  if (queryIdx >= 0) {
    parts.push(
      hashIdx > queryIdx ? url.slice(queryIdx + 1, hashIdx) : url.slice(queryIdx + 1)
    );
  }
  for (const part of parts) {
    const params = new URLSearchParams(part);
    const token = params.get('access_token');
    if (token) return token;
  }
  return null;
}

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
  const serverUrl = useChaosStore((s) => s.serverUrl);
  const soundEnabled = useChaosStore((s) => s.soundEnabled);
  const toggleSound = useChaosStore((s) => s.toggleSound);
  const signInGuest = useChaosStore((s) => s.signInGuest);
  const signInEmail = useChaosStore((s) => s.signInEmail);
  const signInSupabase = useChaosStore((s) => s.signInSupabase);
  const registerEmail = useChaosStore((s) => s.registerEmail);
  const updateProfile = useChaosStore((s) => s.updateProfile);
  const deleteAccount = useChaosStore((s) => s.deleteAccount);
  const signOut = useChaosStore((s) => s.signOut);
  const updateServerUrl = useChaosStore((s) => s.updateServerUrl);
  const refreshPendingAlerts = useChaosStore((s) => s.refreshPendingAlerts);
  const setSession = useChaosStore((s) => s.setSession);
  const toast = useToastStore((s) => s.push);

  const [socialTab, setSocialTab] = useState<'friends' | 'invites'>('friends');
  const [editOpen, setEditOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [advancedOpen, setAdvancedOpen] = useState(false);

  // Auth / Profile state
  const [authMode, setAuthMode] = useState<'login' | 'register' | 'guest'>('login');
  const [email, setEmail] = useState('');
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState(
    user?.displayName || user?.nickname || ''
  );
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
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
  const [searchingFriends, setSearchingFriends] = useState(false);
  const [socialLoading, setSocialLoading] = useState(true);
  const [invites, setInvites] = useState<RoomInvitePayload[]>([]);
  const [joiningInviteId, setJoiningInviteId] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const [backendKind, setBackendKind] = useState<BackendKind>(() => getActiveBackendKind());

  useEffect(() => {
    setBackendKind(getActiveBackendKind());
    return onBackendChanged((kind) => setBackendKind(kind));
  }, []);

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
    if (!user || user.isGuest) {
      setSocialLoading(false);
      return;
    }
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
    } finally {
      setSocialLoading(false);
    }
  }, [user, refreshPendingAlerts]);

  useEffect(() => {
    void loadSocial();
    const socket = getChaosSocket();
    const onInv = (inv: RoomInvitePayload) => {
      setInvites((prev) => [inv, ...prev.filter((i) => i.id !== inv.id)]);
    };
    socket.on('room:invite:received', onInv);
    return () => {
      socket.off('room:invite:received', onInv);
    };
  }, [loadSocial]);

  // Debounced live player search
  useEffect(() => {
    if (!user || user.isGuest) return;
    const trimmed = searchQuery.trim();
    if (trimmed.length < 2) {
      setSearchResults([]);
      setSearchingFriends(false);
      return;
    }
    let cancelled = false;
    setSearchingFriends(true);
    const timer = setTimeout(async () => {
      try {
        const res = await apiFetch<{ ok: boolean; results: SearchResult[] }>(
          `/api/friends/search?q=${encodeURIComponent(trimmed)}`
        );
        if (!cancelled && res.ok) setSearchResults(res.results ?? []);
      } catch {
        // ignore search error
      } finally {
        if (!cancelled) setSearchingFriends(false);
      }
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [searchQuery, user]);

  const handleAuthSubmit = async () => {
    if (busy) return;
    setBusy(true);
    try {
      if (authMode === 'guest') {
        await signInGuest(displayName.trim() || 'Guest', avatarId);
        toast('Playing as guest!', 'success');
      } else if (authMode === 'login') {
        await signInEmail(email.trim(), password);
        toast('Welcome back!', 'success');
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
      setEditOpen(false);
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
        triggerHaptic('success');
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
      const authUrl =
        `${SUPABASE_URL}/auth/v1/authorize` +
        `?provider=google` +
        `&redirect_to=${encodeURIComponent(AUTH_REDIRECT_URL)}` +
        `&prompt=select_account`;

      const res = await WebBrowser.openAuthSessionAsync(authUrl, AUTH_REDIRECT_URL, {
        showInRecents: false,
        preferEphemeralSession: false,
      });

      if (res.type !== 'success' || !res.url) {
        return;
      }
      const accessToken = extractAccessToken(res.url);
      if (!accessToken) {
        throw new Error('Google Sign-In did not return an access token.');
      }
      await signInSupabase(accessToken);
      triggerHaptic('success');
      toast('Signed in with Google!', 'success');
    } catch (err) {
      triggerHaptic('error');
      const message =
        err instanceof Error ? err.message : 'Please try again.';
      showArcadeAlert({
        title: 'Google Sign-In Failed',
        message,
        tone: 'danger',
        icon: 'logo-google',
      });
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

  const handleCheckUpdates = async () => {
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
      setSettingsOpen(false);
      showArcadeAlert({
        title: 'Update Ready',
        message: 'A new CHAOS update has been downloaded. Restart now to apply it?',
        tone: 'success',
        icon: 'cloud-download-outline',
        buttons: [
          { text: 'Later', style: 'cancel' },
          { text: 'Restart Now', onPress: () => void Updates.reloadAsync() },
        ],
      });
    } catch {
      toast('Could not check for updates right now.', 'error');
    }
  };

  const handleDeleteAccount = () => {
    setSettingsOpen(false);
    showArcadeAlert({
      title: 'Delete CHAOS Account?',
      message:
        'This permanently deletes your account, stats, and friend list. This cannot be undone.',
      tone: 'danger',
      icon: 'trash-outline',
      buttons: [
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
                err instanceof Error ? err.message : 'Failed to delete account',
                'error'
              );
            }
          },
        },
      ],
    });
  };

  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const {
    containerRef: kbContainerRef,
    offset: kbOffset,
    onContainerLayout: onKbLayout,
    onScroll: onKbScroll,
  } = useKeyboardOffset({ extraPadding: 14, scrollRef });

  const friendsBadge = friends.length + incoming.length;

  return (
    <View ref={kbContainerRef} style={styles.screen} onLayout={onKbLayout}>
      <ChaosHeader />

      <View style={{ flex: 1, paddingBottom: kbOffset }}>
      <ScrollView
        ref={scrollRef}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        onScroll={onKbScroll}
        scrollEventThrottle={16}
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
            {/* SINGLE-COLOR SLEEK PLAYER CARD */}
            <View style={styles.bannerCard}>
              <View style={styles.cardHeaderRow}>
                <Pressable
                  style={styles.avatarRing}
                  onPress={() => {
                    if (user.isGuest) return;
                    triggerHaptic('light');
                    setDisplayName(user.displayName || user.nickname || '');
                    setAvatarId(user.avatarId || 'fox');
                    setEditOpen(true);
                  }}
                >
                  <AvatarBadge avatarId={user.avatarId} size="lg" isOnline />
                </Pressable>

                <View style={{ flex: 1 }}>
                  <View style={styles.nameRow}>
                    <Text style={styles.heroName} numberOfLines={1}>
                      {user.displayName || user.nickname}
                    </Text>
                    <View style={styles.liveTag}>
                      <Text style={styles.liveTagText}>LIVE</Text>
                    </View>
                  </View>

                  {user.isGuest ? (
                    <Text style={styles.handleInline}>Guest Session</Text>
                  ) : (
                    <Pressable
                      style={styles.handleInlineBtn}
                      onPress={async () => {
                        if (!user.username) return;
                        await Clipboard.setStringAsync(`@${user.username}`);
                        triggerHaptic('light');
                        toast(`Copied @${user.username}`, 'success');
                      }}
                    >
                      <Text style={styles.handleInline}>@{user.username}</Text>
                      <Ionicons name="copy-outline" size={12} color={colors.lime} />
                    </Pressable>
                  )}
                </View>

                <View style={styles.cardActionBtns}>
                  {!user.isGuest && (
                    <Pressable
                      style={styles.bannerIconBtn}
                      onPress={() => {
                        triggerHaptic('light');
                        setDisplayName(user.displayName || user.nickname || '');
                        setAvatarId(user.avatarId || 'fox');
                        setEditOpen(true);
                      }}
                    >
                      <Ionicons name="pencil" size={15} color={colors.orange} />
                    </Pressable>
                  )}
                  <Pressable
                    style={styles.bannerIconBtn}
                    onPress={() => {
                      triggerHaptic('light');
                      setSettingsOpen(true);
                    }}
                    accessibilityLabel="Open settings"
                  >
                    <Ionicons name="settings-outline" size={17} color="#FFFFFF" />
                  </Pressable>
                </View>
              </View>

              {!user.isGuest && (
                <View style={styles.statPillsRow}>
                  <View style={[styles.statPill, { borderColor: 'rgba(197,243,106,0.22)' }]}>
                    <Ionicons name="game-controller" size={15} color={colors.lime} />
                    <View>
                      <Text style={styles.statNum}>{user.gamesPlayed ?? 0}</Text>
                      <Text style={styles.statLabel}>MATCHES</Text>
                    </View>
                  </View>
                  <View style={[styles.statPill, { borderColor: 'rgba(255,101,72,0.22)' }]}>
                    <Ionicons name="trophy" size={15} color={colors.orange} />
                    <View>
                      <Text style={[styles.statNum, { color: colors.orange }]}>
                        {user.gamesWon ?? 0}
                      </Text>
                      <Text style={styles.statLabel}>WINS</Text>
                    </View>
                  </View>
                  <View style={[styles.statPill, { borderColor: 'rgba(131,84,245,0.24)' }]}>
                    <Ionicons name="flash" size={15} color={colors.purple} />
                    <View>
                      <Text style={[styles.statNum, { color: colors.purple }]}>
                        {user.totalScore ?? 0}
                      </Text>
                      <Text style={styles.statLabel}>SCORE</Text>
                    </View>
                  </View>
                </View>
              )}
            </View>

            {/* FOCUSED 2-TAB SOCIAL AREA */}
            {user.isGuest ? (
              <ArcadeCard style={{ gap: 10, alignItems: 'center' }}>
                <Ionicons name="people-outline" size={28} color={colors.orange} />
                <Text style={styles.cardTitle}>Friends &amp; Invites Locked</Text>
                <Text style={[styles.cardSub, { textAlign: 'center' }]}>
                  Sign out of Guest mode and sign in with Google or Email to add friends, receive push invites, and save your stats.
                </Text>
                <ArcadeButton
                  label="Sign Out of Guest"
                  variant="primary"
                  size="sm"
                  onPress={() => void signOut()}
                />
              </ArcadeCard>
            ) : (
              <>
                <View style={styles.segmented}>
                  <Pressable
                    style={[
                      styles.segTab,
                      socialTab === 'friends' && styles.segTabActive,
                    ]}
                    onPress={() => {
                      triggerHaptic('light');
                      setSocialTab('friends');
                    }}
                  >
                    <Ionicons
                      name="people"
                      size={15}
                      color={socialTab === 'friends' ? '#101014' : colors.textSecondary}
                    />
                    <Text
                      style={[
                        styles.segText,
                        socialTab === 'friends' && styles.segTextActive,
                      ]}
                    >
                      Friends{friendsBadge > 0 ? ` (${friendsBadge})` : ''}
                    </Text>
                  </Pressable>

                  <Pressable
                    style={[
                      styles.segTab,
                      socialTab === 'invites' && styles.segTabActive,
                    ]}
                    onPress={() => {
                      triggerHaptic('light');
                      setSocialTab('invites');
                    }}
                  >
                    <Ionicons
                      name="mail"
                      size={15}
                      color={socialTab === 'invites' ? '#101014' : colors.textSecondary}
                    />
                    <Text
                      style={[
                        styles.segText,
                        socialTab === 'invites' && styles.segTextActive,
                      ]}
                    >
                      Invites{invites.length > 0 ? ` (${invites.length})` : ''}
                    </Text>
                  </Pressable>
                </View>

                {socialTab === 'friends' ? (
                  <ArcadeCard style={{ gap: 12 }}>
                    <View style={styles.searchRow}>
                      <View style={styles.searchBox}>
                        <Ionicons
                          name="search"
                          size={16}
                          color={colors.textMuted}
                          style={{ marginRight: 6 }}
                        />
                        <TextInput
                          value={searchQuery}
                          onChangeText={setSearchQuery}
                          placeholder="Find @username or email…"
                          placeholderTextColor={colors.textMuted}
                          autoCapitalize="none"
                          style={styles.searchInput}
                        />
                        {searchingFriends ? (
                          <ActivityIndicator size="small" color={colors.orange} />
                        ) : searchQuery.length > 0 ? (
                          <Pressable onPress={() => setSearchQuery('')}>
                            <Ionicons name="close-circle" size={16} color={colors.textMuted} />
                          </Pressable>
                        ) : null}
                      </View>
                      <ArcadeButton
                        label="Add"
                        size="sm"
                        disabled={searchQuery.trim().length < 2}
                        onPress={() =>
                          void sendFriendRequest({ query: searchQuery.trim() })
                        }
                      />
                    </View>

                    {searchResults.length > 0 && (
                      <View style={{ gap: 8 }}>
                        <Text style={styles.sectionLabel}>SEARCH RESULTS</Text>
                        {searchResults.map((r) => (
                          <View key={r.id} style={styles.rowCard}>
                            <AvatarBadge avatarId={r.avatarId} size="sm" isOnline={r.isOnline} />
                            <View style={{ flex: 1 }}>
                              <Text style={styles.rowTitle}>{r.displayName}</Text>
                              <Text style={styles.rowSub}>@{r.username}</Text>
                            </View>
                            {r.relation === 'friend' ? (
                              <Text style={styles.badgeLime}>Friends ✓</Text>
                            ) : r.relation === 'outgoing' ? (
                              <Text style={styles.badgeMuted}>Pending</Text>
                            ) : r.relation === 'incoming' ? (
                              <ArcadeButton
                                label="Accept"
                                size="sm"
                                onPress={() => void respondRequest(r.id, 'accept')}
                              />
                            ) : (
                              <ArcadeButton
                                label="Add"
                                variant="secondary"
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

                    {incoming.length > 0 && (
                      <View style={{ gap: 8 }}>
                        <Text style={[styles.sectionLabel, { color: colors.orange }]}>
                          INCOMING REQUESTS ({incoming.length})
                        </Text>
                        {incoming.map((req) => (
                          <View key={req.id} style={[styles.rowCard, styles.rowHighlight]}>
                            <AvatarBadge avatarId={req.avatarId} size="sm" />
                            <View style={{ flex: 1 }}>
                              <Text style={styles.rowTitle}>{req.displayName}</Text>
                              <Text style={styles.rowSub}>@{req.username}</Text>
                            </View>
                            <ArcadeButton
                              label="Accept"
                              size="sm"
                              onPress={() => void respondRequest(req.id, 'accept')}
                            />
                            <Pressable
                              onPress={() => void respondRequest(req.id, 'decline')}
                              style={styles.iconHit}
                            >
                              <Ionicons name="close" size={18} color={colors.textMuted} />
                            </Pressable>
                          </View>
                        ))}
                      </View>
                    )}

                    <View style={{ gap: 8 }}>
                      <Text style={styles.sectionLabel}>
                        YOUR FRIENDS ({friends.length})
                      </Text>
                      {socialLoading && friends.length === 0 ? (
                        <ArcadeListSkeleton count={2} />
                      ) : friends.length === 0 ? (
                        <Text style={styles.emptyText}>
                          No friends added yet. Search a friend&apos;s @username above to team up!
                        </Text>
                      ) : (
                        friends.map((fr) => (
                          <View key={fr.id} style={styles.rowCard}>
                            <AvatarBadge avatarId={fr.avatarId} size="sm" isOnline={fr.isOnline} />
                            <View style={{ flex: 1 }}>
                              <Text style={styles.rowTitle}>{fr.displayName}</Text>
                              <Text style={styles.rowSub}>
                                @{fr.username}
                                {fr.isOnline ? ' · Online' : ''}
                              </Text>
                            </View>
                            <Pressable
                              onPress={() =>
                                showArcadeAlert({
                                  title: 'Remove Friend?',
                                  message: `Remove ${fr.displayName} from your friends list?`,
                                  tone: 'danger',
                                  icon: 'person-remove-outline',
                                  buttons: [
                                    { text: 'Cancel', style: 'cancel' },
                                    {
                                      text: 'Remove',
                                      style: 'destructive',
                                      onPress: () => void removeFriend(fr.id),
                                    },
                                  ],
                                })
                              }
                              style={styles.iconHit}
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
                    </View>

                    {outgoing.length > 0 && (
                      <View style={{ gap: 6, marginTop: 4 }}>
                        <Text style={styles.sectionLabel}>
                          SENT REQUESTS ({outgoing.length})
                        </Text>
                        {outgoing.map((req) => (
                          <View key={req.id} style={styles.rowCard}>
                            <AvatarBadge avatarId={req.avatarId} size="sm" />
                            <View style={{ flex: 1 }}>
                              <Text style={styles.rowTitle}>{req.displayName}</Text>
                              <Text style={styles.rowSub}>@{req.username}</Text>
                            </View>
                            <Text style={styles.badgeMuted}>Requested</Text>
                          </View>
                        ))}
                      </View>
                    )}
                  </ArcadeCard>
                ) : (
                  <ArcadeCard style={{ gap: 12 }}>
                    <View style={styles.rowBetween}>
                      <Text style={styles.sectionLabel}>
                        ROOM INVITES ({invites.length})
                      </Text>
                      <Pressable onPress={() => void loadSocial()}>
                        <Text style={[styles.badgeLime, { fontSize: 12 }]}>Refresh</Text>
                      </Pressable>
                    </View>

                    {socialLoading && invites.length === 0 ? (
                      <ArcadeListSkeleton count={2} />
                    ) : invites.length === 0 ? (
                      <Text style={styles.emptyText}>
                        No active room invites right now. When a friend invites you, it will pop up here!
                      </Text>
                    ) : (
                      invites.map((inv) => (
                        <View key={inv.id} style={[styles.rowCard, styles.rowHighlight]}>
                          <AvatarBadge avatarId={inv.hostAvatar} size="sm" isOnline />
                          <View style={{ flex: 1 }}>
                            <Text style={styles.rowTitle}>
                              {inv.hostName} → {inv.roomName}
                            </Text>
                            <Text style={styles.rowSub}>
                              {inv.gameName} · #{inv.roomCode}
                            </Text>
                          </View>
                          <ArcadeButton
                            label={joiningInviteId === inv.id ? 'Joining…' : 'Join'}
                            size="sm"
                            loading={joiningInviteId === inv.id}
                            onPress={() => joinInvitedRoom(inv)}
                          />
                          <Pressable
                            onPress={() => void dismissInvite(inv.id)}
                            style={styles.iconHit}
                          >
                            <Ionicons name="close" size={18} color={colors.textMuted} />
                          </Pressable>
                        </View>
                      ))
                    )}
                  </ArcadeCard>
                )}
              </>
            )}
          </>
        ) : (
          /* SIGNED OUT AUTH CARD */
          <ArcadeCard style={{ gap: 14 }}>
            <View style={styles.rowBetween}>
              <View>
                <Text style={styles.kickerLime}>PLAYER ACCOUNT</Text>
                <Text style={styles.cardTitle}>Sign In to CHAOS</Text>
              </View>
              <Pressable
                style={styles.gearInlineBtn}
                onPress={() => {
                  triggerHaptic('light');
                  setSettingsOpen(true);
                }}
              >
                <Ionicons name="settings-outline" size={20} color={colors.textSecondary} />
              </Pressable>
            </View>

            <Text style={styles.cardSub}>
              Save your stats, add friends, and get instant room invite notifications.
            </Text>

            <Pressable
              disabled={googleBusy || busy}
              onPress={() => void handleGoogleSignIn()}
              style={({ pressed }) => [
                styles.googleBtn,
                pressed && { opacity: 0.88, transform: [{ translateY: 1 }] },
              ]}
            >
              <Ionicons name="logo-google" size={18} color="#101014" />
              <Text style={styles.googleBtnText}>
                {googleBusy ? 'Connecting to Google…' : 'Continue with Google'}
              </Text>
            </Pressable>

            <View style={styles.orDivider}>
              <View style={styles.orLine} />
              <Text style={styles.orText}>OR</Text>
              <View style={styles.orLine} />
            </View>

            <View style={styles.segmented}>
              {(['login', 'register', 'guest'] as const).map((m) => (
                <Pressable
                  key={m}
                  style={[styles.segTab, authMode === m && styles.segTabActive]}
                  onPress={() => setAuthMode(m)}
                >
                  <Text
                    style={[
                      styles.segText,
                      authMode === m && styles.segTextActive,
                    ]}
                  >
                    {m === 'login' ? 'Sign In' : m === 'register' ? 'Register' : 'Guest'}
                  </Text>
                </Pressable>
              ))}
            </View>

            {authMode !== 'guest' && (
              <TextInput
                value={email}
                onChangeText={setEmail}
                autoCapitalize="none"
                keyboardType="email-address"
                placeholder="Email address"
                placeholderTextColor={colors.textMuted}
                style={styles.input}
              />
            )}

            {authMode === 'register' && (
              <TextInput
                value={username}
                onChangeText={setUsername}
                autoCapitalize="none"
                placeholder="Username (e.g. chaos_legend)"
                placeholderTextColor={colors.textMuted}
                style={styles.input}
              />
            )}

            {authMode !== 'login' && (
              <TextInput
                value={displayName}
                onChangeText={setDisplayName}
                placeholder="Display name"
                placeholderTextColor={colors.textMuted}
                style={styles.input}
              />
            )}

            {authMode !== 'guest' && (
              <View style={{ position: 'relative' }}>
                <TextInput
                  value={password}
                  onChangeText={setPassword}
                  secureTextEntry={!showPassword}
                  returnKeyType="done"
                  placeholder="Password"
                  placeholderTextColor={colors.textMuted}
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
              loading={busy}
              onPress={handleAuthSubmit}
            />
          </ArcadeCard>
        )}
      </ScrollView>
      </View>

      {/* EDIT PROFILE MODAL */}
      <Modal
        visible={editOpen}
        transparent
        statusBarTranslucent
        navigationBarTranslucent
        animationType="fade"
        onRequestClose={() => setEditOpen(false)}
      >
        <View style={[styles.modalBackdrop, { paddingBottom: kbOffset }]}>
          <View style={styles.modalCard}>
            <View style={styles.rowBetween}>
              <Text style={styles.cardTitle}>Edit Profile</Text>
              <Pressable onPress={() => setEditOpen(false)} style={styles.iconHit}>
                <Ionicons name="close" size={22} color={colors.textSecondary} />
              </Pressable>
            </View>

            <Text style={styles.sectionLabel}>DISPLAY NAME</Text>
            <TextInput
              value={displayName}
              onChangeText={setDisplayName}
              placeholder="Your nickname"
              placeholderTextColor={colors.textMuted}
              maxLength={24}
              style={styles.input}
            />

            <Text style={styles.sectionLabel}>AVATAR</Text>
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
              label={busy ? 'Saving…' : 'Save Changes'}
              fullWidth
              onPress={handleSaveProfile}
            />
          </View>
        </View>
      </Modal>

      {/* ORGANIZED SETTINGS MODAL */}
      <Modal
        visible={settingsOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setSettingsOpen(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalCard, { maxHeight: '86%' }]}>
            <View style={styles.rowBetween}>
              <Text style={styles.cardTitle}>Settings</Text>
              <Pressable onPress={() => setSettingsOpen(false)} style={styles.iconHit}>
                <Ionicons name="close" size={22} color={colors.textSecondary} />
              </Pressable>
            </View>

            <ScrollView contentContainerStyle={{ gap: 10 }}>
              {/* Notifications Row */}
              {user && !user.isGuest && (
                <View style={styles.settingRow}>
                  <Ionicons
                    name={pushState === 'granted' ? 'notifications' : 'notifications-outline'}
                    size={20}
                    color={pushState === 'granted' ? colors.lime : colors.orange}
                  />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.rowTitle}>Push Notifications</Text>
                    <Text style={styles.rowSub}>
                      {pushState === 'granted'
                        ? 'Enabled for friend requests & invites'
                        : pushState === 'denied'
                          ? 'Blocked in Android settings'
                          : 'Tap Enable to turn on alerts'}
                    </Text>
                  </View>
                  {pushState === 'granted' ? (
                    <ArcadeButton
                      label="Test"
                      variant="secondary"
                      size="sm"
                      onPress={() => void handleTestPush()}
                    />
                  ) : (
                    <ArcadeButton
                      label="Enable"
                      variant="primary"
                      size="sm"
                      onPress={() => void handleEnablePush()}
                    />
                  )}
                </View>
              )}

              {/* Sound & Voice Toggle */}
              <View style={styles.settingRow}>
                <Ionicons
                  name={soundEnabled ? 'volume-high-outline' : 'volume-mute-outline'}
                  size={20}
                  color={colors.orange}
                />
                <View style={{ flex: 1 }}>
                  <Text style={styles.rowTitle}>Sound &amp; Voice</Text>
                  <Text style={styles.rowSub}>Game audio effects &amp; announcer</Text>
                </View>
                <Switch
                  value={soundEnabled}
                  onValueChange={toggleSound}
                  trackColor={{ false: colors.surfaceSecondary, true: colors.orange }}
                />
              </View>

              {/* App Updates */}
              <Pressable
                style={styles.settingRow}
                onPress={() => void handleCheckUpdates()}
              >
                <Ionicons name="cloud-download-outline" size={20} color={colors.lime} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.rowTitle}>Check for App Updates</Text>
                  <Text style={styles.rowSub}>Install the latest CHAOS update</Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
              </Pressable>

              {/* Privacy Policy */}
              <Pressable
                style={styles.settingRow}
                onPress={() => void Linking.openURL('https://chaos.habib.ninja/privacy')}
              >
                <Ionicons name="shield-checkmark-outline" size={20} color={colors.purple} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.rowTitle}>Privacy Policy</Text>
                  <Text style={styles.rowSub}>chaos.habib.ninja/privacy</Text>
                </View>
                <Ionicons name="open-outline" size={16} color={colors.textMuted} />
              </Pressable>

              {/* Active Server Status (Automatic Failover) */}
              <View style={styles.settingRow}>
                <Ionicons name="server-outline" size={20} color={colors.textSecondary} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.rowTitle}>Server Connection</Text>
                  <Text style={styles.rowSub}>
                    {backendKind === 'cloudflare'
                      ? 'Primary: Cloudflare Edge (Auto)'
                      : 'Backup: Render (Auto)'}
                  </Text>
                </View>
                <Text style={styles.badgeLime}>AUTO</Text>
              </View>

              {/* Account Actions */}
              {user && (
                <View style={styles.accountActions}>
                  <ArcadeButton
                    label="Sign Out"
                    variant="secondary"
                    fullWidth
                    onPress={() => {
                      setSettingsOpen(false);
                      void signOut();
                    }}
                  />
                  {!user.isGuest && (
                    <Pressable
                      style={styles.deleteBtn}
                      onPress={handleDeleteAccount}
                    >
                      <Ionicons name="trash-outline" size={14} color={colors.error} />
                      <Text style={styles.deleteText}>Delete Account Permanently</Text>
                    </Pressable>
                  )}
                </View>
              )}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 14, gap: 14, paddingBottom: 38 },

  // Single-Color Sleek Player Card
  bannerCard: {
    backgroundColor: '#19191F',
    borderRadius: 24,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.10)',
    borderBottomWidth: 5,
    borderBottomColor: '#0A0A0E',
    padding: 16,
    gap: 14,
  },
  cardHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  cardActionBtns: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    alignSelf: 'flex-start',
  },
  bannerIconBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarRing: {
    borderRadius: 999,
    padding: 3,
    backgroundColor: '#19191F',
    borderWidth: 2,
    borderColor: 'rgba(255,101,72,0.65)',
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  liveTag: {
    backgroundColor: 'rgba(197,243,106,0.15)',
    borderWidth: 1,
    borderColor: 'rgba(197,243,106,0.35)',
    borderRadius: 999,
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  liveTagText: {
    color: colors.lime,
    fontSize: 8.5,
    fontWeight: '900',
    letterSpacing: 0.6,
  },
  heroName: {
    color: colors.text,
    fontSize: 21,
    fontWeight: '900',
    flexShrink: 1,
  },
  handleInlineBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: 2,
  },
  handleInline: {
    color: colors.textSecondary,
    fontSize: 12,
    fontWeight: '700',
  },
  statPillsRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 14,
  },
  statPill: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: 9,
    paddingVertical: 9,
    borderRadius: 14,
    backgroundColor: '#1F1F28',
    borderWidth: 1,
  },
  statNum: {
    color: colors.lime,
    fontSize: 16,
    fontWeight: '900',
    lineHeight: 18,
  },
  statLabel: {
    color: colors.textMuted,
    fontSize: 8.5,
    fontWeight: '900',
    letterSpacing: 0.6,
    marginTop: 1,
  },
  gearInlineBtn: {
    width: 36,
    height: 36,
    borderRadius: 12,
    backgroundColor: '#22212A',
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },

  // Segmented Social Tabs
  segmented: {
    flexDirection: 'row',
    backgroundColor: '#15151B',
    borderRadius: 13,
    padding: 4,
    gap: 4,
    borderWidth: 1.5,
    borderColor: colors.border,
  },
  segTab: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 9,
    borderRadius: 10,
  },
  segTabActive: {
    backgroundColor: colors.orange,
  },
  segText: {
    color: colors.textSecondary,
    fontSize: 13,
    fontWeight: '800',
  },
  segTextActive: {
    color: '#101014',
    fontWeight: '900',
  },

  // Social Cards
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  searchBox: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#131318',
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.12)',
    paddingHorizontal: 11,
  },
  searchInput: {
    flex: 1,
    color: colors.text,
    fontSize: 13.5,
    paddingVertical: 10,
  },
  sectionLabel: {
    color: colors.textMuted,
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 1,
  },
  rowCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 10,
    borderRadius: 12,
    backgroundColor: '#15151B',
    borderWidth: 1,
    borderColor: colors.border,
  },
  rowHighlight: {
    borderColor: 'rgba(255,101,72,0.45)',
  },
  rowTitle: {
    color: colors.text,
    fontSize: 14,
    fontWeight: '800',
  },
  rowSub: {
    color: colors.textSecondary,
    fontSize: 11.5,
    marginTop: 1,
  },
  badgeLime: {
    color: colors.lime,
    fontSize: 11.5,
    fontWeight: '800',
  },
  badgeMuted: {
    color: colors.textMuted,
    fontSize: 11.5,
    fontWeight: '700',
  },
  emptyText: {
    color: colors.textSecondary,
    fontSize: 12.5,
    lineHeight: 18,
    paddingVertical: 4,
  },
  iconHit: {
    padding: 6,
  },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },

  // Auth Card
  kickerLime: {
    color: colors.lime,
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 1.2,
  },
  cardTitle: {
    color: colors.text,
    fontSize: 18,
    fontWeight: '900',
  },
  cardSub: {
    color: colors.textSecondary,
    fontSize: 13,
    lineHeight: 18,
  },
  input: {
    backgroundColor: '#131318',
    color: colors.text,
    paddingHorizontal: 13,
    paddingVertical: 11,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.12)',
    fontSize: 14,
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
    letterSpacing: 1,
  },

  // Modals
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(8,8,12,0.82)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 18,
  },
  modalCard: {
    width: '100%',
    maxWidth: 400,
    backgroundColor: '#191921',
    borderRadius: 20,
    borderWidth: 1.5,
    borderColor: colors.border,
    padding: 18,
    gap: 12,
  },
  avatarGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  avatarItem: {
    width: '22.8%',
    height: 46,
    borderRadius: 11,
    backgroundColor: '#131318',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: colors.border,
  },
  avatarItemSelected: {
    borderColor: colors.orange,
    backgroundColor: 'rgba(255,101,72,0.16)',
  },
  settingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderRadius: 13,
    backgroundColor: '#14141A',
    borderWidth: 1,
    borderColor: colors.border,
  },
  advancedBox: {
    padding: 12,
    borderRadius: 13,
    backgroundColor: '#111116',
    borderWidth: 1,
    borderColor: colors.border,
    gap: 10,
  },
  accountActions: {
    marginTop: 8,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    gap: 10,
  },
  deleteBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 8,
  },
  deleteText: {
    color: colors.error,
    fontSize: 12,
    fontWeight: '800',
  },
});
