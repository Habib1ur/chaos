'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Script from 'next/script';
import Link from 'next/link';
import {
  Bell,
  BellRing,
  BookOpen,
  Check,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  Gamepad2,
  Layers,
  LogOut,
  Mail,
  Pencil,
  RefreshCw,
  Server,
  Settings,
  ShieldCheck,
  Trash2,
  Trophy,
  UserPlus,
  Users,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';
import { AVATAR_PRESETS, GAME_CATALOG, type RoomInvitePayload } from '@chaos/shared';
import { apiFetch } from '@/lib/api';
import { getActiveBackendKind, onBackendChanged, probeAndResolveBackend } from '@/lib/backendResolver';
import { enablePushNotifications, isPushSupported } from '@/lib/push';
import { useChaosStore, type AuthUser } from '@/stores/useChaosStore';
import { AvatarBadge } from '@/components/shared/AvatarBadge';
import { FriendsSection } from '@/components/profile/FriendsSection';
import { InvitesSection } from '@/components/profile/InvitesSection';
import { ArcadeSpinner, ProfilePageSkeleton } from '@/components/shared/ArcadeLoading';
import { NativeModalDialog } from '@/components/shared/NativeModalDialog';
import { getChaosSocket } from '@/lib/socket';

const GOOGLE_CLIENT_ID =
  process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID ||
  '562248930551-g3kb71fb1ld26rgfn1ddocet6349h0ij.apps.googleusercontent.com';

declare global {
  interface Window {
    google?: {
      accounts?: {
        id?: {
          initialize: (cfg: {
            client_id: string;
            callback: (res: { credential?: string }) => void;
          }) => void;
          renderButton: (
            el: HTMLElement,
            opts: { theme?: string; size?: string; width?: number; text?: string }
          ) => void;
        };
      };
    };
  }
}

export default function ProfilePage() {
  const { user, authHydrated, setUser } = useChaosStore();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [googleReady, setGoogleReady] = useState(false);

  const [editOpen, setEditOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [copiedHandle, setCopiedHandle] = useState(false);
  const [editName, setEditName] = useState('');
  const [editAvatarId, setEditAvatarId] = useState('fox');
  const [profileSaving, setProfileSaving] = useState(false);
  const [socialTab, setSocialTab] = useState<'friends' | 'invites'>('friends');
  const [inviteCount, setInviteCount] = useState(0);
  const [pushState, setPushState] = useState<'default' | 'granted' | 'denied' | 'unsupported'>('unsupported');
  const [backendLabel, setBackendLabel] = useState<'Render' | 'Cloudflare Edge'>('Cloudflare Edge');
  const [checkingServer, setCheckingServer] = useState(false);
  const soundEnabled = useChaosStore((s) => s.soundEnabled);
  const setSoundEnabled = useChaosStore((s) => s.setSoundEnabled);
  const compactCards = useChaosStore((s) => s.compactUi);
  const setCompactCards = useChaosStore((s) => s.setCompactUi);
  const googleBtnRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (isPushSupported()) {
      setPushState(Notification.permission);
    }
    setBackendLabel(getActiveBackendKind() === 'cloudflare' ? 'Cloudflare Edge' : 'Render');
    return onBackendChanged((kind) => {
      setBackendLabel(kind === 'cloudflare' ? 'Cloudflare Edge' : 'Render');
    });
  }, []);

  useEffect(() => {
    if (!user || user.isGuest) return;
    const token = localStorage.getItem('chaos_auth_token');
    if (token) {
      apiFetch<{ ok: boolean; invites: RoomInvitePayload[] }>('/api/friends/invites', {
        headers: { Authorization: `Bearer ${token}` },
      })
        .then((res) => {
          if (res.ok) setInviteCount(Array.isArray(res.invites) ? res.invites.length : 0);
        })
        .catch(() => {});
    }
    const socket = getChaosSocket();
    const onInvite = () => setInviteCount((c) => c + 1);
    socket.on('room:invite:received', onInvite);
    return () => {
      socket.off('room:invite:received', onInvite);
    };
  }, [user]);

  useEffect(() => {
    if (user) {
      setEditName(user.displayName || user.nickname || '');
      setEditAvatarId(user.avatarId || 'fox');
    }
  }, [user]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || user.isGuest) return;
    setProfileSaving(true);
    setError(null);
    try {
      const token = localStorage.getItem('chaos_auth_token');
      const res = await apiFetch<{ ok: boolean; user: AuthUser; token: string }>(
        '/api/auth/profile',
        {
          method: 'PATCH',
          headers: token ? { Authorization: `Bearer ${token}` } : {},
          body: JSON.stringify({ displayName: editName.trim(), avatarId: editAvatarId }),
        }
      );
      localStorage.setItem('chaos_auth_token', res.token);
      localStorage.setItem('chaos_auth_user', JSON.stringify(res.user));
      setUser(res.user);
      setEditOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update profile');
    } finally {
      setProfileSaving(false);
    }
  };

  const handleGoogleCredential = useCallback(
    async (credential: string) => {
      setError(null);
      setLoading(true);
      try {
        const res = await apiFetch<{ ok: boolean; user: AuthUser; token: string }>(
          '/api/auth/google',
          {
            method: 'POST',
            body: JSON.stringify({ credential }),
          }
        );
        localStorage.setItem('chaos_auth_token', res.token);
        localStorage.setItem('chaos_auth_user', JSON.stringify(res.user));
        setUser(res.user);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Google sign-in failed');
      } finally {
        setLoading(false);
      }
    },
    [setUser]
  );

  const initGoogleButton = useCallback(() => {
    if (user || !googleBtnRef.current || !window.google?.accounts?.id) return;
    window.google.accounts.id.initialize({
      client_id: GOOGLE_CLIENT_ID,
      callback: (res) => {
        if (res.credential) {
          void handleGoogleCredential(res.credential);
        }
      },
    });
    googleBtnRef.current.replaceChildren();
    const btnWidth = Math.max(
      240,
      Math.min(340, (googleBtnRef.current.clientWidth || 320) - 4)
    );
    window.google.accounts.id.renderButton(googleBtnRef.current, {
      theme: 'outline',
      size: 'large',
      width: btnWidth,
      text: 'continue_with',
    });
    setGoogleReady(true);
  }, [user, handleGoogleCredential]);

  useEffect(() => {
    if (user || googleReady) return;
    const timer = window.setTimeout(() => setGoogleReady(true), 3000);
    return () => window.clearTimeout(timer);
  }, [user, googleReady]);

  useEffect(() => {
    initGoogleButton();
  }, [initGoogleButton]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const endpoint = mode === 'register' ? '/api/auth/register' : '/api/auth/login';
      const body =
        mode === 'register'
          ? { email, username, displayName, password }
          : { email, password };
      const res = await apiFetch<{ ok: boolean; user: AuthUser; token: string }>(endpoint, {
        method: 'POST',
        body: JSON.stringify(body),
      });
      localStorage.setItem('chaos_auth_token', res.token);
      localStorage.setItem('chaos_auth_user', JSON.stringify(res.user));
      setUser(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed');
    } finally {
      setLoading(false);
    }
  };

  const handleLogout = () => {
    localStorage.removeItem('chaos_auth_token');
    localStorage.removeItem('chaos_auth_user');
    setUser(null);
    setSettingsOpen(false);
  };

  const copyUsername = async () => {
    if (!user?.username) return;
    try {
      await navigator.clipboard.writeText(`@${user.username}`);
      setCopiedHandle(true);
      setTimeout(() => setCopiedHandle(false), 1600);
    } catch {
      // ignore clipboard errors in restricted contexts
    }
  };

  const toggleSoundPref = () => {
    setSoundEnabled(!soundEnabled);
  };

  const toggleCompactPref = () => {
    setCompactCards(!compactCards);
  };

  const recheckServer = async () => {
    setCheckingServer(true);
    try {
      await probeAndResolveBackend(true);
      setBackendLabel(getActiveBackendKind() === 'cloudflare' ? 'Cloudflare Edge' : 'Render');
    } finally {
      setCheckingServer(false);
    }
  };

  if (!authHydrated) {
    return <ProfilePageSkeleton />;
  }

  if (user) {
    return (
      <div className="max-w-2xl mx-auto px-4 sm:px-6 py-8 sm:py-10 space-y-5">
        {/* Single-Color Sleek Player Card */}
        <div className="relative rounded-3xl p-5 sm:p-6 bg-[#19191F] border border-white/10 shadow-[0_14px_40px_rgba(0,0,0,0.45),0_6px_0_#0A0A0E] space-y-5">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-4 min-w-0">
              <button
                type="button"
                onClick={() => {
                  if (user.isGuest) return;
                  setEditName(user.displayName || user.nickname || '');
                  setEditAvatarId(user.avatarId || 'fox');
                  setError(null);
                  setEditOpen(true);
                }}
                className="relative shrink-0 rounded-full p-1 bg-[#19191F] ring-2 ring-arcade-orange/60 shadow-xl"
              >
                <AvatarBadge avatarId={user.avatarId} size="lg" presence="online" />
              </button>

              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h1 className="font-display text-2xl sm:text-3xl font-black text-arcade-text truncate">
                    {user.displayName || user.nickname}
                  </h1>
                  <span className="arcade-pill px-2 py-1 rounded-full bg-arcade-lime/15 border border-arcade-lime/35 text-[0.6875rem] font-mono font-bold uppercase text-arcade-lime shrink-0">
                    Live
                  </span>
                </div>

                {user.isGuest ? (
                  <span className="text-xs font-semibold text-arcade-text-secondary">
                    Guest Session
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={copyUsername}
                    className="mt-0.5 inline-flex items-center gap-1.5 text-xs font-mono font-bold text-arcade-text-secondary hover:text-arcade-lime transition-colors"
                  >
                    <span>{copiedHandle ? 'Copied!' : `@${user.username}`}</span>
                    {copiedHandle ? (
                      <Check className="w-3.5 h-3.5 text-arcade-lime" />
                    ) : (
                      <Copy className="w-3 h-3 opacity-80" />
                    )}
                  </button>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0 self-start">
              {!user.isGuest && (
                <button
                  type="button"
                  onClick={() => {
                    setEditName(user.displayName || user.nickname || '');
                    setEditAvatarId(user.avatarId || 'fox');
                    setError(null);
                    setEditOpen(true);
                  }}
                  className="px-3 py-1.5 rounded-full bg-white/5 hover:bg-white/10 border border-white/15 text-xs font-bold text-white inline-flex items-center gap-1.5 transition-colors"
                >
                  <Pencil className="w-3.5 h-3.5 text-arcade-orange" />
                  <span className="hidden sm:inline">Edit</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setBackendLabel(getActiveBackendKind() === 'cloudflare' ? 'Cloudflare Edge' : 'Render');
                  setSettingsOpen(true);
                }}
                aria-label="Settings"
                className="w-10 h-10 rounded-full bg-white/5 hover:bg-white/10 border border-white/15 flex items-center justify-center text-white/90 hover:text-white transition-colors"
              >
                <Settings className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Distinct Raised Stat Pills */}
          {!user.isGuest && (
            <div className="grid grid-cols-3 gap-2.5 sm:gap-3">
              <div className="rounded-2xl bg-[#1F1F28] border border-arcade-lime/20 p-3 sm:p-3.5 flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-arcade-lime/15 flex items-center justify-center shrink-0">
                  <Gamepad2 className="w-4 h-4 text-arcade-lime" />
                </div>
                <div className="min-w-0">
                  <p className="font-mono tabular-nums text-lg sm:text-xl font-black text-arcade-lime leading-none">
                    {user.gamesPlayed ?? 0}
                  </p>
                  <p className="text-[0.6875rem] font-mono uppercase tracking-wider text-arcade-text-muted mt-1">
                    Matches
                  </p>
                </div>
              </div>

              <div className="rounded-2xl bg-[#1F1F28] border border-arcade-orange/20 p-3 sm:p-3.5 flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-arcade-orange/15 flex items-center justify-center shrink-0">
                  <Trophy className="w-4 h-4 text-arcade-orange" />
                </div>
                <div className="min-w-0">
                  <p className="font-mono tabular-nums text-lg sm:text-xl font-black text-arcade-orange leading-none">
                    {user.gamesWon ?? 0}
                  </p>
                  <p className="text-[0.6875rem] font-mono uppercase tracking-wider text-arcade-text-muted mt-1">
                    Wins
                  </p>
                </div>
              </div>

              <div className="rounded-2xl bg-[#1F1F28] border border-arcade-purple/20 p-3 sm:p-3.5 flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-arcade-purple/15 flex items-center justify-center shrink-0">
                  <Zap className="w-4 h-4 text-arcade-purple" />
                </div>
                <div className="min-w-0">
                  <p className="font-mono tabular-nums text-lg sm:text-xl font-black text-arcade-purple leading-none">
                    {user.totalScore ?? 0}
                  </p>
                  <p className="text-[0.6875rem] font-mono uppercase tracking-wider text-arcade-text-muted mt-1">
                    Score
                  </p>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Focused 2-Tab Social Area */}
        {user.isGuest ? (
          <div className="arcade-card p-6 text-center space-y-3">
            <Users className="w-7 h-7 text-arcade-orange mx-auto" />
            <h2 className="font-display text-lg font-bold text-arcade-text">
              Friends &amp; Invites Locked
            </h2>
            <p className="text-sm text-arcade-text-secondary max-w-sm mx-auto">
              Sign out of Guest mode and sign in with Google or Email to add friends, receive room invites, and save your stats.
            </p>
            <button type="button" onClick={handleLogout} className="arcade-btn-primary text-sm">
              Sign Out of Guest
            </button>
          </div>
        ) : (
          <>
            <div
              role="tablist"
              aria-label="Social sections"
              className="grid grid-cols-2 gap-1.5 p-1.5 rounded-2xl bg-[#16161D] border border-white/10"
            >
              <button
                type="button"
                role="tab"
                aria-selected={socialTab === 'friends'}
                onClick={() => setSocialTab('friends')}
                className={`py-2.5 rounded-xl font-display font-bold text-sm flex items-center justify-center gap-2 transition-all ${
                  socialTab === 'friends'
                    ? 'bg-arcade-orange text-[#101014] shadow-sm'
                    : 'text-arcade-text-secondary hover:text-arcade-text'
                }`}
              >
                <Users className="w-4 h-4" />
                <span>Friends</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={socialTab === 'invites'}
                onClick={() => setSocialTab('invites')}
                className={`py-2.5 rounded-xl font-display font-bold text-sm flex items-center justify-center gap-2 transition-all ${
                  socialTab === 'invites'
                    ? 'bg-arcade-orange text-[#101014] shadow-sm'
                    : 'text-arcade-text-secondary hover:text-arcade-text'
                }`}
              >
                <Mail className="w-4 h-4" />
                <span>Invites</span>
                {inviteCount > 0 && (
                  <span className="px-1.5 py-0.5 rounded-full text-[0.6875rem] tabular-nums font-mono bg-arcade-purple text-white">
                    {inviteCount}
                  </span>
                )}
              </button>
            </div>

            {socialTab === 'friends' ? (
              <FriendsSection myUsername={user.username} />
            ) : (
              <InvitesSection onCountChange={setInviteCount} />
            )}
          </>
        )}

        {/* Edit Profile Modal */}
        <NativeModalDialog
          open={editOpen}
          onClose={() => setEditOpen(false)}
          ariaLabelledBy="edit-profile-title"
          contentClassName="arcade-card p-6 w-full max-w-md rounded-3xl"
        >
          <form onSubmit={handleSaveProfile} className="space-y-5">
            <div className="flex items-center justify-between">
              <h2 id="edit-profile-title" className="font-display text-xl font-bold text-arcade-text">
                Edit Profile
              </h2>
              <button
                type="button"
                onClick={() => setEditOpen(false)}
                aria-label="Close edit profile"
                className="w-9 h-9 rounded-full flex items-center justify-center text-arcade-text-muted hover:text-arcade-text hover:bg-white/5"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div>
              <label
                htmlFor="profile-display-name"
                className="block font-mono text-xs font-bold uppercase tracking-wider text-arcade-text-muted mb-1.5"
              >
                Display Name
              </label>
              <input
                id="profile-display-name"
                type="text"
                required
                minLength={2}
                maxLength={24}
                enterKeyHint="done"
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                className="arcade-input w-full"
              />
            </div>

            <div>
              <span className="block font-mono text-xs font-bold uppercase tracking-wider text-arcade-text-muted mb-2">
                Avatar
              </span>
              <div className="grid grid-cols-4 sm:grid-cols-8 gap-2">
                {AVATAR_PRESETS.map((av) => {
                  const selected = editAvatarId === av.id;
                  return (
                    <button
                      key={av.id}
                      type="button"
                      onClick={() => setEditAvatarId(av.id)}
                      title={av.label}
                      aria-label={av.label}
                      className={`p-2 rounded-xl border flex items-center justify-center transition-all touch-manipulation ${
                        selected
                          ? 'border-arcade-orange bg-arcade-orange/15 scale-105'
                          : 'border-arcade-border bg-arcade-bg-secondary hover:border-white/25'
                      }`}
                    >
                      <span className="text-2xl leading-none">{av.emoji}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {error && (
              <p className="text-xs text-arcade-error bg-arcade-error/15 px-3 py-2 rounded-btn">
                {error}
              </p>
            )}

            <button type="submit" disabled={profileSaving} className="arcade-btn-primary w-full">
              {profileSaving && <ArcadeSpinner size="sm" tone="current" decorative />}
              <span>{profileSaving ? 'Saving...' : 'Save Changes'}</span>
            </button>
          </form>
        </NativeModalDialog>

        {/* Expanded Settings Modal */}
        <NativeModalDialog
          open={settingsOpen}
          onClose={() => setSettingsOpen(false)}
          ariaLabelledBy="profile-settings-title"
          contentClassName="arcade-card p-6 w-full max-w-md space-y-4 rounded-3xl max-h-[88dvh] overflow-y-auto"
        >
              <div className="flex items-center justify-between">
                <h2 id="profile-settings-title" className="font-display text-xl font-bold text-arcade-text">
                  Settings
                </h2>
                <button
                  type="button"
                  onClick={() => setSettingsOpen(false)}
                  aria-label="Close settings"
                  className="w-9 h-9 rounded-full flex items-center justify-center text-arcade-text-muted hover:text-arcade-text hover:bg-white/5"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Account Summary */}
              {!user.isGuest && (
                <div className="p-3 rounded-2xl bg-[#13131A] border border-white/10 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-[10px] font-mono uppercase tracking-wider text-arcade-text-muted">
                      Signed In Account
                    </p>
                    <p className="text-sm font-bold text-arcade-text truncate">{user.email}</p>
                  </div>
                  <span className="px-2 py-0.5 rounded-full bg-arcade-lime/15 text-[10px] font-mono font-bold text-arcade-lime shrink-0">
                    @{user.username}
                  </span>
                </div>
              )}

              {/* Experience Preferences */}
              <div className="space-y-2">
                <p className="text-[10px] font-mono font-bold uppercase tracking-widest text-arcade-text-muted">
                  Preferences
                </p>

                {!user.isGuest && pushState !== 'unsupported' && (
                  <div className="flex items-center justify-between gap-3 p-3 rounded-2xl bg-arcade-bg-secondary border border-arcade-border">
                    <div className="flex items-center gap-3 min-w-0">
                      {pushState === 'granted' ? (
                        <BellRing className="w-5 h-5 text-arcade-lime shrink-0" />
                      ) : (
                        <Bell className="w-5 h-5 text-arcade-orange shrink-0" />
                      )}
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-arcade-text">Push Notifications</p>
                        <p className="text-xs text-arcade-text-muted">
                          {pushState === 'granted'
                            ? 'Active for requests & invites'
                            : pushState === 'denied'
                              ? 'Blocked in browser settings'
                              : 'Enable real-time game alerts'}
                        </p>
                      </div>
                    </div>
                    {pushState === 'granted' ? (
                      <button
                        type="button"
                        onClick={async () => {
                          await enablePushNotifications();
                          const token = localStorage.getItem('chaos_auth_token');
                          if (token) {
                            await apiFetch('/api/friends/push/test', {
                              method: 'POST',
                              headers: { Authorization: `Bearer ${token}` },
                            }).catch(() => {});
                          }
                        }}
                        className="arcade-btn-secondary text-xs px-3 py-1.5"
                      >
                        Test
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={async () => {
                          const res = await enablePushNotifications();
                          setPushState(res);
                        }}
                        className="arcade-btn-primary text-xs px-3 py-1.5"
                      >
                        Enable
                      </button>
                    )}
                  </div>
                )}

                <button
                  type="button"
                  onClick={toggleSoundPref}
                  className="w-full flex items-center justify-between gap-3 p-3 rounded-2xl bg-arcade-bg-secondary border border-arcade-border hover:border-white/20 transition-colors"
                >
                  <div className="flex items-center gap-3 text-left">
                    {soundEnabled ? (
                      <Volume2 className="w-5 h-5 text-arcade-orange shrink-0" />
                    ) : (
                      <VolumeX className="w-5 h-5 text-arcade-text-muted shrink-0" />
                    )}
                    <div>
                      <p className="text-sm font-bold text-arcade-text">Sound Effects</p>
                      <p className="text-xs text-arcade-text-muted">
                        Game clicks, chimes, and turn alerts
                      </p>
                    </div>
                  </div>
                  <span
                    className={`px-2.5 py-1 rounded-full text-[10px] font-mono font-bold ${
                      soundEnabled
                        ? 'bg-arcade-lime/20 text-arcade-lime'
                        : 'bg-white/10 text-arcade-text-muted'
                    }`}
                  >
                    {soundEnabled ? 'ON' : 'MUTED'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={toggleCompactPref}
                  className="w-full flex items-center justify-between gap-3 p-3 rounded-2xl bg-arcade-bg-secondary border border-arcade-border hover:border-white/20 transition-colors"
                >
                  <div className="flex items-center gap-3 text-left">
                    <Layers className="w-5 h-5 text-arcade-purple shrink-0" />
                    <div>
                      <p className="text-sm font-bold text-arcade-text">Compact Cards Mode</p>
                      <p className="text-xs text-arcade-text-muted">
                        Fit more cards on screen in games
                      </p>
                    </div>
                  </div>
                  <span
                    className={`px-2.5 py-1 rounded-full text-[10px] font-mono font-bold ${
                      compactCards
                        ? 'bg-arcade-purple/25 text-arcade-purple'
                        : 'bg-white/10 text-arcade-text-muted'
                    }`}
                  >
                    {compactCards ? 'ON' : 'OFF'}
                  </span>
                </button>
              </div>

              {/* Shortcuts & Server */}
              <div className="space-y-2">
                <p className="text-[10px] font-mono font-bold uppercase tracking-widest text-arcade-text-muted">
                  System &amp; Links
                </p>

                <div className="flex items-center justify-between gap-3 p-3 rounded-2xl bg-arcade-bg-secondary border border-arcade-border">
                  <div className="flex items-center gap-3">
                    <Server className="w-5 h-5 text-arcade-text-secondary shrink-0" />
                    <div>
                      <p className="text-sm font-bold text-arcade-text">Active Server</p>
                      <p className="text-xs text-arcade-text-muted">{backendLabel}</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={checkingServer}
                    onClick={() => void recheckServer()}
                    className="arcade-btn-secondary text-xs px-2.5 py-1.5 inline-flex items-center gap-1"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${checkingServer ? 'motion-safe:animate-spin' : ''}`} />
                    <span>Check</span>
                  </button>
                </div>

                <Link
                  href="/how-to-play"
                  onClick={() => setSettingsOpen(false)}
                  className="flex items-center justify-between gap-3 p-3 rounded-2xl bg-arcade-bg-secondary border border-arcade-border hover:border-white/25 transition-colors"
                >
                  <div className="flex items-center gap-3">
                    <BookOpen className="w-5 h-5 text-arcade-orange shrink-0" />
                    <div>
                      <p className="text-sm font-bold text-arcade-text">How to Play</p>
                      <p className="text-xs text-arcade-text-muted">Rules for all {GAME_CATALOG.length} party games</p>
                    </div>
                  </div>
                  <ExternalLink className="w-4 h-4 text-arcade-text-muted" />
                </Link>

                <Link
                  href="/privacy"
                  onClick={() => setSettingsOpen(false)}
                  className="flex items-center justify-between gap-3 p-3 rounded-2xl bg-arcade-bg-secondary border border-arcade-border hover:border-white/25 transition-colors"
                >
                  <div className="flex items-center gap-3">
                    <ShieldCheck className="w-5 h-5 text-arcade-purple shrink-0" />
                    <div>
                      <p className="text-sm font-bold text-arcade-text">Privacy Policy</p>
                      <p className="text-xs text-arcade-text-muted">chaos.habib.ninja/privacy</p>
                    </div>
                  </div>
                  <ExternalLink className="w-4 h-4 text-arcade-text-muted" />
                </Link>
              </div>

              <div className="pt-3 border-t border-arcade-border space-y-2">
                <button
                  type="button"
                  onClick={handleLogout}
                  className="arcade-btn-secondary w-full inline-flex items-center justify-center gap-2"
                >
                  <LogOut className="w-4 h-4" />
                  <span>Sign Out</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    sessionStorage.clear();
                    window.location.reload();
                  }}
                  className="w-full py-2 text-xs font-semibold text-arcade-text-muted hover:text-arcade-text inline-flex items-center justify-center gap-1.5"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Clear Cached Session</span>
                </button>
              </div>
        </NativeModalDialog>
      </div>
    );
  }

  return (
    <div className="max-w-md mx-auto px-4 py-12 space-y-6">
      <Script
        src="https://accounts.google.com/gsi/client"
        strategy="afterInteractive"
        onLoad={initGoogleButton}
      />

      <div className="text-center space-y-2">
        <span className="font-mono text-xs font-bold uppercase tracking-widest text-arcade-orange">
          Optional Account
        </span>
        <h1 className="font-display text-3xl font-extrabold text-arcade-text">
          {mode === 'login' ? 'Sign In to CHAOS' : 'Create CHAOS Account'}
        </h1>
        <p className="text-sm text-arcade-text-secondary">
          Save your stats, add friends, and get instant room invite alerts.
        </p>
      </div>

      <div className="arcade-card p-6 sm:p-7 space-y-5 rounded-3xl">
        <div className="relative flex justify-center items-center min-h-[44px] arcade-skeleton">
          {!googleReady && (
            <div
              className="arcade-skeleton-block h-[44px] w-full max-w-[320px] rounded-btn"
              aria-hidden="true"
            />
          )}
          <div ref={googleBtnRef} className={googleReady ? '' : 'sr-only'} />
        </div>

        <div className="flex items-center gap-3">
          <div className="flex-1 h-px bg-arcade-border" />
          <span className="font-mono text-[10px] uppercase tracking-widest text-arcade-text-muted">
            OR
          </span>
          <div className="flex-1 h-px bg-arcade-border" />
        </div>

        <div
          role="tablist"
          aria-label="Authentication mode"
          className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-arcade-bg-secondary border border-arcade-border"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'login'}
            onClick={() => setMode('login')}
            className={`py-2 rounded-lg text-xs font-bold transition-all ${
              mode === 'login'
                ? 'bg-arcade-orange text-[#101014]'
                : 'text-arcade-text-secondary hover:text-arcade-text'
            }`}
          >
            Sign In
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'register'}
            onClick={() => setMode('register')}
            className={`py-2 rounded-lg text-xs font-bold transition-all ${
              mode === 'register'
                ? 'bg-arcade-orange text-[#101014]'
                : 'text-arcade-text-secondary hover:text-arcade-text'
            }`}
          >
            Register
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div className="space-y-1">
            <label htmlFor="auth-email" className="block text-xs font-semibold text-arcade-text-secondary">
              Email address
            </label>
            <input
              id="auth-email"
              name="email"
              type="email"
              required
              autoComplete="email"
              placeholder="you@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="arcade-input w-full"
            />
          </div>

          {mode === 'register' && (
            <>
              <div className="space-y-1">
                <label htmlFor="auth-username" className="block text-xs font-semibold text-arcade-text-secondary">
                  Username
                </label>
                <input
                  id="auth-username"
                  name="username"
                  type="text"
                  required
                  autoComplete="username"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  placeholder="chaos_legend"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  className="arcade-input w-full"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="auth-display-name" className="block text-xs font-semibold text-arcade-text-secondary">
                  Display name
                </label>
                <input
                  id="auth-display-name"
                  name="name"
                  type="text"
                  required
                  autoComplete="name"
                  placeholder="Alex"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className="arcade-input w-full"
                />
              </div>
            </>
          )}

          <div className="space-y-1">
            <label htmlFor="auth-password" className="block text-xs font-semibold text-arcade-text-secondary">
              Password
            </label>
            {mode === 'register' && (
              <p id="auth-password-hint" className="text-[11px] text-arcade-text-muted">
                At least 6 characters.
              </p>
            )}
            <div className="relative">
              <input
                id="auth-password"
                name="password"
                type={showPassword ? 'text' : 'password'}
                required
                minLength={6}
                autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                enterKeyHint="done"
                aria-describedby={mode === 'register' ? 'auth-password-hint' : undefined}
                placeholder="Enter password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="arcade-input w-full pr-11"
              />
              <button
                type="button"
                aria-pressed={showPassword}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                onClick={() => setShowPassword((v) => !v)}
                className="absolute right-2 top-1/2 -translate-y-1/2 w-9 h-9 rounded-lg flex items-center justify-center text-arcade-text-muted hover:text-arcade-text"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {error && (
            <p className="text-xs text-arcade-error bg-arcade-error/15 px-3 py-2 rounded-btn">
              {error}
            </p>
          )}

          <button type="submit" disabled={loading} className="arcade-btn-primary w-full inline-flex items-center justify-center gap-2">
            {loading ? (
              <ArcadeSpinner size="sm" tone="current" decorative />
            ) : (
              mode === 'register' && <UserPlus className="w-4 h-4" />
            )}
            <span>
              {loading
                ? 'Please wait...'
                : mode === 'login'
                  ? 'Sign In →'
                  : 'Create Account →'}
            </span>
          </button>
        </form>
      </div>
    </div>
  );
}
