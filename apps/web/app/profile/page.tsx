'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Script from 'next/script';
import Link from 'next/link';
import {
  Bell,
  BellRing,
  Check,
  Copy,
  ExternalLink,
  LogOut,
  Mail,
  Pencil,
  Server,
  Settings,
  ShieldCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { AVATAR_PRESETS, type RoomInvitePayload } from '@chaos/shared';
import { apiFetch } from '@/lib/api';
import { getActiveBackendKind } from '@/lib/backendResolver';
import { enablePushNotifications, isPushSupported } from '@/lib/push';
import { useChaosStore, type AuthUser } from '@/stores/useChaosStore';
import { AvatarBadge } from '@/components/shared/AvatarBadge';
import { FriendsSection } from '@/components/profile/FriendsSection';
import { InvitesSection } from '@/components/profile/InvitesSection';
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
  const { user, setUser } = useChaosStore();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const [editOpen, setEditOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [copiedHandle, setCopiedHandle] = useState(false);
  const [editName, setEditName] = useState('');
  const [editAvatarId, setEditAvatarId] = useState('fox');
  const [profileSaving, setProfileSaving] = useState(false);
  const [socialTab, setSocialTab] = useState<'friends' | 'invites'>('friends');
  const [inviteCount, setInviteCount] = useState(0);
  const [pushState, setPushState] = useState<'default' | 'granted' | 'denied' | 'unsupported'>('unsupported');
  const [backendLabel, setBackendLabel] = useState<'Render' | 'Cloudflare Edge'>('Render');
  const googleBtnRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (isPushSupported()) {
      setPushState(Notification.permission);
    }
    setBackendLabel(getActiveBackendKind() === 'cloudflare' ? 'Cloudflare Edge' : 'Render');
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
    googleBtnRef.current.innerHTML = '';
    window.google.accounts.id.renderButton(googleBtnRef.current, {
      theme: 'outline',
      size: 'large',
      width: 340,
      text: 'continue_with',
    });
  }, [user, handleGoogleCredential]);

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
    await navigator.clipboard.writeText(`@${user.username}`);
    setCopiedHandle(true);
    setTimeout(() => setCopiedHandle(false), 1600);
  };

  if (user) {
    return (
      <div className="max-w-2xl mx-auto px-4 sm:px-6 py-8 sm:py-10 space-y-5">
        {/* Clean Hero Player Card */}
        <div className="arcade-card p-6 sm:p-8 relative flex flex-col items-center text-center gap-3">
          <button
            type="button"
            onClick={() => {
              setBackendLabel(getActiveBackendKind() === 'cloudflare' ? 'Cloudflare Edge' : 'Render');
              setSettingsOpen(true);
            }}
            aria-label="Settings"
            className="absolute top-4 right-4 w-9 h-9 rounded-btn bg-arcade-bg-secondary border border-arcade-border flex items-center justify-center text-arcade-text-secondary hover:text-arcade-text hover:border-white/25 transition-colors"
          >
            <Settings className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => {
              if (user.isGuest) return;
              setEditName(user.displayName || user.nickname || '');
              setEditAvatarId(user.avatarId || 'fox');
              setError(null);
              setEditOpen(true);
            }}
            className={`relative group ${user.isGuest ? 'cursor-default' : 'cursor-pointer'}`}
            title={user.isGuest ? undefined : 'Edit profile'}
          >
            <AvatarBadge avatarId={user.avatarId} size="lg" presence="online" />
            {!user.isGuest && (
              <span className="absolute -bottom-1 -right-1 w-6 h-6 rounded-full bg-arcade-orange border-2 border-[#19191F] flex items-center justify-center text-[#101014] group-hover:scale-110 transition-transform">
                <Pencil className="w-3 h-3" />
              </span>
            )}
          </button>

          <h1 className="font-display text-2xl sm:text-3xl font-black text-arcade-text">
            {user.displayName || user.nickname}
          </h1>

          {user.isGuest ? (
            <span className="px-3 py-1 rounded-full bg-arcade-bg-secondary border border-arcade-border text-xs font-semibold text-arcade-text-secondary">
              Guest Session
            </span>
          ) : (
            <button
              type="button"
              onClick={copyUsername}
              className="px-3 py-1 rounded-full bg-arcade-bg-secondary border border-arcade-border hover:border-arcade-lime/50 inline-flex items-center gap-1.5 text-xs font-mono font-bold text-arcade-text-secondary hover:text-arcade-text transition-colors"
            >
              <span>{copiedHandle ? 'Copied!' : `@${user.username}`}</span>
              {copiedHandle ? (
                <Check className="w-3.5 h-3.5 text-arcade-lime" />
              ) : (
                <Copy className="w-3 h-3 text-arcade-lime" />
              )}
            </button>
          )}

          {!user.isGuest && (
            <div className="grid grid-cols-3 divide-x divide-arcade-border w-full mt-3 pt-4 border-t border-arcade-border">
              <div>
                <p className="font-mono text-xl sm:text-2xl font-black text-arcade-lime">
                  {user.gamesPlayed ?? 0}
                </p>
                <p className="text-[10px] font-mono uppercase tracking-wider text-arcade-text-muted mt-0.5">
                  Matches
                </p>
              </div>
              <div>
                <p className="font-mono text-xl sm:text-2xl font-black text-arcade-orange">
                  {user.gamesWon ?? 0}
                </p>
                <p className="text-[10px] font-mono uppercase tracking-wider text-arcade-text-muted mt-0.5">
                  Wins
                </p>
              </div>
              <div>
                <p className="font-mono text-xl sm:text-2xl font-black text-arcade-purple">
                  {user.totalScore ?? 0}
                </p>
                <p className="text-[10px] font-mono uppercase tracking-wider text-arcade-text-muted mt-0.5">
                  Score
                </p>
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
            <div className="grid grid-cols-2 gap-1.5 p-1.5 rounded-card bg-arcade-bg-secondary border border-arcade-border">
              <button
                type="button"
                onClick={() => setSocialTab('friends')}
                className={`py-2.5 rounded-btn font-display font-bold text-sm flex items-center justify-center gap-2 transition-all ${
                  socialTab === 'friends'
                    ? 'bg-arcade-orange text-arcade-bg shadow-sm'
                    : 'text-arcade-text-secondary hover:text-arcade-text'
                }`}
              >
                <Users className="w-4 h-4" />
                <span>Friends</span>
              </button>
              <button
                type="button"
                onClick={() => setSocialTab('invites')}
                className={`py-2.5 rounded-btn font-display font-bold text-sm flex items-center justify-center gap-2 transition-all ${
                  socialTab === 'invites'
                    ? 'bg-arcade-orange text-arcade-bg shadow-sm'
                    : 'text-arcade-text-secondary hover:text-arcade-text'
                }`}
              >
                <Mail className="w-4 h-4" />
                <span>Invites</span>
                {inviteCount > 0 && (
                  <span className="px-1.5 py-0.5 rounded-full text-[10px] font-mono bg-arcade-purple text-white">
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
        {editOpen && (
          <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
            <form
              onSubmit={handleSaveProfile}
              className="arcade-card p-6 w-full max-w-md space-y-5"
            >
              <div className="flex items-center justify-between">
                <h2 className="font-display text-xl font-bold text-arcade-text">Edit Profile</h2>
                <button
                  type="button"
                  onClick={() => setEditOpen(false)}
                  className="text-arcade-text-muted hover:text-arcade-text"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div>
                <label
                  htmlFor="profile-display-name"
                  className="block font-mono text-[11px] font-bold uppercase tracking-wider text-arcade-text-muted mb-1.5"
                >
                  Display Name
                </label>
                <input
                  id="profile-display-name"
                  type="text"
                  required
                  minLength={2}
                  maxLength={24}
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="arcade-input w-full"
                />
              </div>

              <div>
                <span className="block font-mono text-[11px] font-bold uppercase tracking-wider text-arcade-text-muted mb-2">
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
                        className={`p-2 rounded-btn border flex items-center justify-center transition-all ${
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
                {profileSaving ? 'Saving...' : 'Save Changes'}
              </button>
            </form>
          </div>
        )}

        {/* Settings Modal */}
        {settingsOpen && (
          <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
            <div className="arcade-card p-6 w-full max-w-md space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-xl font-bold text-arcade-text">Settings</h2>
                <button
                  type="button"
                  onClick={() => setSettingsOpen(false)}
                  className="text-arcade-text-muted hover:text-arcade-text"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="space-y-2.5">
                {!user.isGuest && pushState !== 'unsupported' && (
                  <div className="flex items-center justify-between gap-3 p-3 rounded-btn bg-arcade-bg-secondary border border-arcade-border">
                    <div className="flex items-center gap-3 min-w-0">
                      {pushState === 'granted' ? (
                        <BellRing className="w-5 h-5 text-arcade-lime shrink-0" />
                      ) : (
                        <Bell className="w-5 h-5 text-arcade-orange shrink-0" />
                      )}
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-arcade-text">Notifications</p>
                        <p className="text-xs text-arcade-text-muted">
                          {pushState === 'granted'
                            ? 'Enabled for requests & invites'
                            : pushState === 'denied'
                              ? 'Blocked in browser settings'
                              : 'Turn on friend & room alerts'}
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

                <div className="flex items-center justify-between gap-3 p-3 rounded-btn bg-arcade-bg-secondary border border-arcade-border">
                  <div className="flex items-center gap-3">
                    <Server className="w-5 h-5 text-arcade-text-secondary shrink-0" />
                    <div>
                      <p className="text-sm font-bold text-arcade-text">Server Connection</p>
                      <p className="text-xs text-arcade-text-muted">Active: {backendLabel}</p>
                    </div>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-bold ${
                      backendLabel === 'Cloudflare Edge'
                        ? 'bg-arcade-purple/20 text-arcade-purple'
                        : 'bg-arcade-lime/20 text-arcade-lime'
                    }`}
                  >
                    ONLINE
                  </span>
                </div>

                <Link
                  href="/privacy"
                  onClick={() => setSettingsOpen(false)}
                  className="flex items-center justify-between gap-3 p-3 rounded-btn bg-arcade-bg-secondary border border-arcade-border hover:border-white/25 transition-colors"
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

              <div className="pt-3 border-t border-arcade-border">
                <button
                  type="button"
                  onClick={handleLogout}
                  className="arcade-btn-secondary w-full inline-flex items-center justify-center gap-2"
                >
                  <LogOut className="w-4 h-4" />
                  <span>Sign Out</span>
                </button>
              </div>
            </div>
          </div>
        )}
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

      <div className="arcade-card p-6 sm:p-7 space-y-5">
        <div className="flex justify-center min-h-[44px]">
          <div ref={googleBtnRef} />
        </div>

        <div className="flex items-center gap-3">
          <div className="flex-1 h-px bg-arcade-border" />
          <span className="font-mono text-[10px] uppercase tracking-widest text-arcade-text-muted">
            OR
          </span>
          <div className="flex-1 h-px bg-arcade-border" />
        </div>

        <div className="grid grid-cols-2 gap-1.5 p-1 rounded-btn bg-arcade-bg-secondary border border-arcade-border">
          <button
            type="button"
            onClick={() => setMode('login')}
            className={`py-2 rounded-btn text-xs font-bold transition-all ${
              mode === 'login'
                ? 'bg-arcade-orange text-arcade-bg'
                : 'text-arcade-text-secondary hover:text-arcade-text'
            }`}
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={() => setMode('register')}
            className={`py-2 rounded-btn text-xs font-bold transition-all ${
              mode === 'register'
                ? 'bg-arcade-orange text-arcade-bg'
                : 'text-arcade-text-secondary hover:text-arcade-text'
            }`}
          >
            Register
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <input
            type="email"
            required
            placeholder="Email address"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="arcade-input w-full"
          />

          {mode === 'register' && (
            <>
              <input
                type="text"
                required
                placeholder="Username (e.g. chaos_legend)"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                className="arcade-input w-full"
              />
              <input
                type="text"
                required
                placeholder="Display name"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="arcade-input w-full"
              />
            </>
          )}

          <input
            type="password"
            required
            minLength={6}
            placeholder="Password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="arcade-input w-full"
          />

          {error && (
            <p className="text-xs text-arcade-error bg-arcade-error/15 px-3 py-2 rounded-btn">
              {error}
            </p>
          )}

          <button type="submit" disabled={loading} className="arcade-btn-primary w-full inline-flex items-center justify-center gap-2">
            {mode === 'register' && <UserPlus className="w-4 h-4" />}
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
