import React, { useState } from 'react';
import {
  Alert,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { AVATAR_PRESETS } from '@chaos/shared';
import { useChaosStore } from '../../stores/useChaosStore';
import { AvatarBadge } from '../../components/AvatarBadge';
import { colors } from '../../theme/colors';
import { triggerHaptic } from '../../lib/feedback';

export default function ProfileScreen() {
  const user = useChaosStore((s) => s.user);
  const serverUrl = useChaosStore((s) => s.serverUrl);
  const soundEnabled = useChaosStore((s) => s.soundEnabled);
  const toggleSound = useChaosStore((s) => s.toggleSound);
  const signInGuest = useChaosStore((s) => s.signInGuest);
  const signInEmail = useChaosStore((s) => s.signInEmail);
  const registerEmail = useChaosStore((s) => s.registerEmail);
  const updateProfile = useChaosStore((s) => s.updateProfile);
  const deleteAccount = useChaosStore((s) => s.deleteAccount);
  const signOut = useChaosStore((s) => s.signOut);
  const updateServerUrl = useChaosStore((s) => s.updateServerUrl);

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
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const handleAuthSubmit = async () => {
    if (busy) return;
    setError(null);
    setMessage(null);
    setBusy(true);
    try {
      if (authMode === 'guest') {
        const nick = displayName.trim() || 'ChaosGuest';
        await signInGuest(nick, avatarId);
        setMessage('Signed in as Guest!');
      } else if (authMode === 'login') {
        await signInEmail(email.trim(), password);
        setMessage('Welcome back!');
      } else {
        await registerEmail({
          email: email.trim(),
          username: username.trim(),
          displayName: displayName.trim() || username.trim(),
          password,
        });
        setMessage('Account created!');
      }
      triggerHaptic('success');
    } catch (err) {
      triggerHaptic('error');
      setError(err instanceof Error ? err.message : 'Authentication failed');
    } finally {
      setBusy(false);
    }
  };

  const handleProfileSave = async () => {
    if (!user || busy) return;
    setError(null);
    setMessage(null);
    setBusy(true);
    try {
      await updateProfile({
        displayName: displayName.trim() || user.displayName || user.nickname,
        avatarId,
      });
      triggerHaptic('success');
      setMessage('Profile updated!');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update profile');
    } finally {
      setBusy(false);
    }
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
        json.ok ? `✅ Connected to ${active}` : `⚠️ Unexpected response from ${active}`
      );
    } catch {
      setPingStatus(`❌ Could not reach ${active}`);
    }
  };

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      {user ? (
        <View style={styles.card}>
          <View style={styles.profileHeader}>
            <AvatarBadge avatarId={user.avatarId} size="lg" isOnline />
            <View style={{ flex: 1 }}>
              <Text style={styles.profileName}>
                {user.displayName || user.nickname}
              </Text>
              <Text style={styles.profileSub}>
                {user.isGuest ? 'Guest Session' : `@${user.username} • ${user.email}`}
              </Text>
            </View>
          </View>

          {!user.isGuest && (
            <View style={styles.statsRow}>
              <View style={styles.statBox}>
                <Text style={styles.statNum}>{user.gamesPlayed ?? 0}</Text>
                <Text style={styles.statLabel}>Matches</Text>
              </View>
              <View style={styles.statBox}>
                <Text style={styles.statNum}>{user.gamesWon ?? 0}</Text>
                <Text style={styles.statLabel}>Wins</Text>
              </View>
              <View style={styles.statBox}>
                <Text style={styles.statNum}>{user.totalScore ?? 0}</Text>
                <Text style={styles.statLabel}>Score</Text>
              </View>
            </View>
          )}

          <Text style={styles.fieldLabel}>Display Name</Text>
          <TextInput
            value={displayName}
            onChangeText={setDisplayName}
            placeholder="Your nickname"
            placeholderTextColor={colors.textMuted}
            style={styles.input}
          />

          <Text style={styles.fieldLabel}>Choose Avatar</Text>
          <View style={styles.avatarGrid}>
            {AVATAR_PRESETS.map((av) => {
              const selected = avatarId === av.id;
              return (
                <Pressable
                  key={av.id}
                  style={[styles.avatarItem, selected && styles.avatarItemSelected]}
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

          {error ? <Text style={styles.errorText}>{error}</Text> : null}
          {message ? <Text style={styles.successText}>{message}</Text> : null}

          <View style={styles.rowBtns}>
            <Pressable style={styles.primaryBtn} onPress={handleProfileSave}>
              <Text style={styles.primaryBtnText}>
                {busy ? 'Saving…' : 'Save Profile'}
              </Text>
            </Pressable>
            <Pressable
              style={styles.dangerBtn}
              onPress={() => {
                triggerHaptic('light');
                void signOut();
              }}
            >
              <Text style={styles.dangerBtnText}>Sign Out</Text>
            </Pressable>
          </View>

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
                          setMessage('Your account has been permanently deleted.');
                        } catch (err) {
                          setError(
                            err instanceof Error
                              ? err.message
                              : 'Failed to delete account'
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
        </View>
      ) : (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Player Account</Text>
          <Text style={styles.cardSub}>
            Sign in to add friends, send instant room invites, and track career wins.
          </Text>

          <View style={styles.modeTabs}>
            {(['login', 'register', 'guest'] as const).map((m) => {
              const active = authMode === m;
              return (
                <Pressable
                  key={m}
                  style={[styles.modeTab, active && styles.modeTabActive]}
                  onPress={() => {
                    setError(null);
                    setAuthMode(m);
                  }}
                >
                  <Text style={[styles.modeTabText, active && styles.modeTabTextActive]}>
                    {m === 'login' ? 'Sign In' : m === 'register' ? 'Register' : 'Guest'}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          {authMode !== 'guest' && (
            <>
              <Text style={styles.fieldLabel}>Email</Text>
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
              <Text style={styles.fieldLabel}>Username</Text>
              <TextInput
                value={username}
                onChangeText={setUsername}
                autoCapitalize="none"
                placeholder="chaos_king"
                placeholderTextColor={colors.textMuted}
                style={styles.input}
              />
            </>
          )}

          {authMode !== 'login' && (
            <>
              <Text style={styles.fieldLabel}>Nickname</Text>
              <TextInput
                value={displayName}
                onChangeText={setDisplayName}
                placeholder="Your party name"
                placeholderTextColor={colors.textMuted}
                style={styles.input}
              />
            </>
          )}

          {authMode !== 'guest' && (
            <>
              <Text style={styles.fieldLabel}>Password</Text>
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

          {authMode === 'guest' && (
            <View style={styles.avatarGrid}>
              {AVATAR_PRESETS.slice(0, 8).map((av) => (
                <Pressable
                  key={av.id}
                  style={[
                    styles.avatarItem,
                    avatarId === av.id && styles.avatarItemSelected,
                  ]}
                  onPress={() => setAvatarId(av.id)}
                >
                  <Text style={{ fontSize: 22 }}>{av.emoji}</Text>
                </Pressable>
              ))}
            </View>
          )}

          {error ? <Text style={styles.errorText}>{error}</Text> : null}
          {message ? <Text style={styles.successText}>{message}</Text> : null}

          <Pressable style={styles.primaryBtn} onPress={handleAuthSubmit}>
            <Text style={styles.primaryBtnText}>
              {busy
                ? 'Please wait…'
                : authMode === 'login'
                  ? 'Sign In'
                  : authMode === 'register'
                    ? 'Create Account'
                    : 'Continue as Guest'}
            </Text>
          </Pressable>
        </View>
      )}

      {/* App Preferences */}
      <View style={styles.card}>
        <Text style={styles.cardTitle}>Preferences & Backend</Text>

        <View style={styles.switchRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.switchTitle}>Sound & Voice Announcer</Text>
            <Text style={styles.switchSub}>Enable arena announcements and effects</Text>
          </View>
          <Switch
            value={soundEnabled}
            onValueChange={toggleSound}
            trackColor={{ false: colors.surfaceSecondary, true: colors.orange }}
          />
        </View>

        <Text style={styles.fieldLabel}>CHAOS Server URL (API & Socket.IO)</Text>
        <TextInput
          value={customUrl}
          onChangeText={setCustomUrl}
          autoCapitalize="none"
          placeholder="https://your-chaos-server.onrender.com"
          placeholderTextColor={colors.textMuted}
          style={styles.input}
        />
        {pingStatus ? <Text style={styles.pingNote}>{pingStatus}</Text> : null}

        <View style={styles.rowBtns}>
          <Pressable style={styles.secondaryBtn} onPress={handleServerSave}>
            <Text style={styles.secondaryBtnText}>Save & Test Connection</Text>
          </Pressable>
          <Pressable
            style={styles.resetBtn}
            onPress={async () => {
              await updateServerUrl(null);
              setCustomUrl(useChaosStore.getState().serverUrl);
              setPingStatus('Reset to automatic default URL');
            }}
          >
            <Text style={styles.resetBtnText}>Auto</Text>
          </Pressable>
        </View>

        <Pressable
          style={styles.deleteLinkBtn}
          onPress={() => void Linking.openURL('https://chaos.habib.ninja/privacy')}
        >
          <Text style={styles.privacyLinkText}>
            Privacy Policy & Account Deletion Info ↗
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
    gap: 16,
    paddingBottom: 36,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 12,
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
  profileHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  profileName: {
    color: colors.text,
    fontSize: 19,
    fontWeight: '900',
  },
  profileSub: {
    color: colors.textSecondary,
    fontSize: 12,
    marginTop: 2,
  },
  statsRow: {
    flexDirection: 'row',
    gap: 8,
  },
  statBox: {
    flex: 1,
    backgroundColor: colors.surfaceSecondary,
    borderRadius: 12,
    padding: 10,
    alignItems: 'center',
  },
  statNum: {
    color: colors.lime,
    fontSize: 18,
    fontWeight: '900',
  },
  statLabel: {
    color: colors.textSecondary,
    fontSize: 11,
    fontWeight: '700',
    marginTop: 2,
  },
  modeTabs: {
    flexDirection: 'row',
    backgroundColor: colors.surfaceSecondary,
    borderRadius: 12,
    padding: 4,
    gap: 4,
  },
  modeTab: {
    flex: 1,
    paddingVertical: 9,
    alignItems: 'center',
    borderRadius: 9,
  },
  modeTabActive: {
    backgroundColor: colors.orange,
  },
  modeTabText: {
    color: colors.textSecondary,
    fontWeight: '700',
    fontSize: 13,
  },
  modeTabTextActive: {
    color: '#fff',
    fontWeight: '800',
  },
  fieldLabel: {
    color: colors.textSecondary,
    fontSize: 12,
    fontWeight: '800',
    marginBottom: -4,
  },
  input: {
    backgroundColor: colors.bgSecondary,
    color: colors.text,
    paddingHorizontal: 13,
    paddingVertical: 11,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    fontSize: 14,
  },
  avatarGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  avatarItem: {
    width: 46,
    height: 46,
    borderRadius: 12,
    backgroundColor: colors.surfaceSecondary,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: 'transparent',
  },
  avatarItemSelected: {
    borderColor: colors.orange,
    backgroundColor: 'rgba(255, 101, 72, 0.16)',
  },
  rowBtns: {
    flexDirection: 'row',
    gap: 10,
  },
  primaryBtn: {
    flex: 1,
    backgroundColor: colors.orange,
    paddingVertical: 13,
    borderRadius: 12,
    alignItems: 'center',
  },
  primaryBtnText: {
    color: '#fff',
    fontWeight: '800',
    fontSize: 14,
  },
  secondaryBtn: {
    flex: 1,
    backgroundColor: colors.surfaceSecondary,
    paddingVertical: 12,
    borderRadius: 12,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.border,
  },
  secondaryBtnText: {
    color: colors.text,
    fontWeight: '800',
    fontSize: 13,
  },
  resetBtn: {
    paddingHorizontal: 16,
    justifyContent: 'center',
    borderRadius: 12,
    backgroundColor: colors.bgSecondary,
    borderWidth: 1,
    borderColor: colors.border,
  },
  resetBtnText: {
    color: colors.textSecondary,
    fontWeight: '700',
    fontSize: 13,
  },
  dangerBtn: {
    paddingHorizontal: 16,
    justifyContent: 'center',
    borderRadius: 12,
    backgroundColor: 'rgba(255, 98, 106, 0.14)',
    borderWidth: 1,
    borderColor: colors.error,
  },
  dangerBtnText: {
    color: colors.error,
    fontWeight: '800',
    fontSize: 13,
  },
  deleteLinkBtn: {
    paddingVertical: 6,
    alignItems: 'center',
  },
  deleteLinkText: {
    color: colors.textMuted,
    fontSize: 12,
    fontWeight: '700',
    textDecorationLine: 'underline',
  },
  privacyLinkText: {
    color: colors.purple,
    fontSize: 12,
    fontWeight: '700',
  },
  errorText: {
    color: colors.error,
    fontSize: 13,
    fontWeight: '700',
  },
  successText: {
    color: colors.lime,
    fontSize: 13,
    fontWeight: '700',
  },
  pingNote: {
    color: colors.textSecondary,
    fontSize: 12,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  switchTitle: {
    color: colors.text,
    fontSize: 14,
    fontWeight: '800',
  },
  switchSub: {
    color: colors.textSecondary,
    fontSize: 12,
    marginTop: 2,
  },
});
