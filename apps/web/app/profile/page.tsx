'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Script from 'next/script';
import { Bell, BellRing, Check, LogOut, Mail, Pencil, ShieldCheck, User, UserPlus, Users } from 'lucide-react';
import { AVATAR_PRESETS, type RoomInvitePayload } from '@chaos/shared';
import { apiFetch } from '@/lib/api';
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
  const [editName, setEditName] = useState('');
  const [editAvatarId, setEditAvatarId] = useState('fox');
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileSavedMsg, setProfileSavedMsg] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'profile' | 'friends' | 'invites'>('profile');
  const [inviteCount, setInviteCount] = useState(0);
  const [pushState, setPushState] = useState<'default' | 'granted' | 'denied' | 'unsupported'>('unsupported');
  const googleBtnRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (isPushSupported()) {
      setPushState(Notification.permission);
    }
  }, []);

  useEffect(() => {
    const savedTab = sessionStorage.getItem('chaos_profile_tab');
    if (savedTab === 'friends' || savedTab === 'profile' || savedTab === 'invites') {
      setActiveTab(savedTab);
    }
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

  const switchTab = (tab: 'profile' | 'friends' | 'invites') => {
    setActiveTab(tab);
    sessionStorage.setItem('chaos_profile_tab', tab);
  };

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
    setProfileSavedMsg(null);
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
      setProfileSavedMsg('Profile updated!');
      setTimeout(() => setProfileSavedMsg(null), 2000);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update profile.');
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
      if (mode === 'register') {
        const res = await apiFetch<{ ok: boolean; user: AuthUser; token: string }>(
          '/api/auth/register',
          {
            method: 'POST',
            body: JSON.stringify({ email, username, displayName, password }),
          }
        );
        localStorage.setItem('chaos_auth_token', res.token);
        localStorage.setItem('chaos_auth_user', JSON.stringify(res.user));
        setUser(res.user);
      } else {
        const res = await apiFetch<{ ok: boolean; user: AuthUser; token: string }>(
          '/api/auth/login',
          {
            method: 'POST',
            body: JSON.stringify({ email, password }),
          }
        );
        localStorage.setItem('chaos_auth_token', res.token);
        localStorage.setItem('chaos_auth_user', JSON.stringify(res.user));
        setUser(res.user);
      }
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
  };

  if (user) {
    return (
      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-8 sm:py-12 space-y-6">
        <div className="arcade-card p-6 sm:p-8 flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <AvatarBadge avatarId={user.avatarId} size="lg" presence="online" />
            <div>
              <span className="font-mono text-[11px] font-bold uppercase text-arcade-lime">
                Player Identity
              </span>
              <h1 className="font-display text-2xl font-bold text-arcade-text">
                {user.displayName || user.nickname}
              </h1>
              <p className="text-sm text-arcade-text-secondary">
                {user.isGuest ? 'Guest Session' : `@${user.username} · ${user.email}`}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {!user.isGuest && pushState !== 'unsupported' && (
              <button
                type="button"
                onClick={async () => {
                  const res = await enablePushNotifications();
                  setPushState(res);
                }}
                className={`arcade-btn-secondary text-xs px-3 py-2 inline-flex items-center gap-1.5 ${
                  pushState === 'granted' ? 'border-arcade-lime/50 text-arcade-lime' : ''
                }`}
              >
                {pushState === 'granted' ? (
                  <>
                    <BellRing className="w-4 h-4" />
                    <span>Notifications On</span>
                  </>
                ) : (
                  <>
                    <Bell className="w-4 h-4 text-arcade-orange" />
                    <span>{pushState === 'denied' ? 'Notifications Blocked' : 'Enable Notifications'}</span>
                  </>
                )}
              </button>
            )}
            {!user.isGuest && pushState === 'granted' && (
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
                className="arcade-btn-secondary text-xs px-2.5 py-2"
                title="Send a test phone notification"
              >
                Test
              </button>
            )}
            <button type="button" onClick={handleLogout} className="arcade-btn-secondary">
              <LogOut className="w-4 h-4" />
              <span>Sign Out</span>
            </button>
          </div>
        </div>

        {/* Dedicated Profile / Friends / Invites Section Switcher */}
        {!user.isGuest && (
          <div className="grid grid-cols-3 gap-2 p-1.5 rounded-card bg-arcade-bg-secondary border border-arcade-border">
            <button
              type="button"
              onClick={() => switchTab('profile')}
              className={`py-2.5 rounded-btn font-display font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5 sm:gap-2 transition-all ${
                activeTab === 'profile'
                  ? 'bg-arcade-orange text-arcade-bg shadow-sm'
                  : 'text-arcade-text-secondary hover:text-arcade-text'
              }`}
            >
              <User className="w-4 h-4" />
              <span>Profile</span>
            </button>
            <button
              type="button"
              onClick={() => switchTab('friends')}
              className={`py-2.5 rounded-btn font-display font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5 sm:gap-2 transition-all ${
                activeTab === 'friends'
                  ? 'bg-arcade-orange text-arcade-bg shadow-sm'
                  : 'text-arcade-text-secondary hover:text-arcade-text'
              }`}
            >
              <Users className="w-4 h-4" />
              <span>Friends</span>
            </button>
            <button
              type="button"
              onClick={() => switchTab('invites')}
              className={`py-2.5 rounded-btn font-display font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5 sm:gap-2 transition-all ${
                activeTab === 'invites'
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
        )}

        {(user.isGuest || activeTab === 'profile') && (
          <>
            <div className="grid grid-cols-3 gap-4">
              <div className="arcade-card p-5 text-center">
                <p className="font-mono text-2xl font-extrabold text-arcade-orange">
                  {user.gamesPlayed ?? 0}
                </p>
                <p className="text-xs text-arcade-text-secondary mt-1">Games Played</p>
              </div>
              <div className="arcade-card p-5 text-center">
                <p className="font-mono text-2xl font-extrabold text-arcade-lime">
                  {user.gamesWon ?? 0}
                </p>
                <p className="text-xs text-arcade-text-secondary mt-1">Games Won</p>
              </div>
              <div className="arcade-card p-5 text-center">
                <p className="font-mono text-2xl font-extrabold text-arcade-purple">
                  {user.totalScore ?? 0}
                </p>
                <p className="text-xs text-arcade-text-secondary mt-1">Total Score</p>
              </div>
            </div>

            {!user.isGuest && (
              <form onSubmit={handleSaveProfile} className="arcade-card p-6 sm:p-8 space-y-5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Pencil className="w-5 h-5 text-arcade-orange" />
                    <h2 className="font-display text-xl font-bold text-arcade-text">
                      Customize Name &amp; Avatar
                    </h2>
                  </div>
                  {profileSavedMsg && (
                    <span className="inline-flex items-center gap-1 text-xs font-bold text-arcade-lime">
                      <Check className="w-4 h-4" />
                      {profileSavedMsg}
                    </span>
                  )}
                </div>

                <div>
                  <label htmlFor="profile-display-name" className="block text-sm font-semibold mb-1.5">
                    Display Name (used in rooms)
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
                  <span className="block text-sm font-semibold mb-2">Choose Avatar</span>
                  <div className="grid grid-cols-4 sm:grid-cols-8 gap-2">
                    {AVATAR_PRESETS.map((av) => {
                      const selected = editAvatarId === av.id;
                      return (
                        <button
                          key={av.id}
                          type="button"
                          onClick={() => setEditAvatarId(av.id)}
                          title={av.label}
                          className={`p-2 rounded-btn border flex flex-col items-center justify-center transition-all ${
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

                <button
                  type="submit"
                  disabled={profileSaving}
                  className="arcade-btn-primary px-5 py-2.5 text-sm"
                >
                  {profileSaving ? 'Saving...' : 'Save Name & Avatar'}
                </button>
              </form>
            )}
          </>
        )}

        {!user.isGuest && activeTab === 'friends' && (
          <FriendsSection myUsername={user.username} />
        )}

        {!user.isGuest && activeTab === 'invites' && (
          <InvitesSection onCountChange={setInviteCount} />
        )}
      </div>
    );
  }

  return (
    <div className="max-w-md mx-auto px-4 sm:px-6 py-10">
      <Script
        src="https://accounts.google.com/gsi/client"
        strategy="afterInteractive"
        onLoad={initGoogleButton}
      />
      <div className="arcade-card p-6 sm:p-8 space-y-5">
        <div className="text-center space-y-1">
          <span className="font-mono text-xs font-bold uppercase tracking-wider text-arcade-purple">
            Optional Account
          </span>
          <h1 className="font-display text-2xl font-bold text-arcade-text">
            {mode === 'login' ? 'Sign In to CHAOS' : 'Create CHAOS Account'}
          </h1>
          <p className="text-sm text-arcade-text-secondary">
            You can always play as a guest without registering.
          </p>
        </div>

        {/* Google Sign-In */}
        <div className="space-y-3">
          <div ref={googleBtnRef} className="flex justify-center min-h-[44px]" />
          <div className="flex items-center gap-3">
            <div className="h-px flex-1 bg-arcade-divider" />
            <span className="font-mono text-[10px] uppercase tracking-wider text-arcade-text-muted">
              or with email
            </span>
            <div className="h-px flex-1 bg-arcade-divider" />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2 p-1 rounded-btn bg-arcade-bg-secondary border border-arcade-border">
          <button
            type="button"
            onClick={() => setMode('login')}
            className={`py-2 rounded-lg text-sm font-semibold transition-colors ${
              mode === 'login'
                ? 'bg-arcade-surface text-arcade-text shadow-sm'
                : 'text-arcade-text-secondary'
            }`}
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={() => setMode('register')}
            className={`py-2 rounded-lg text-sm font-semibold transition-colors ${
              mode === 'register'
                ? 'bg-arcade-surface text-arcade-text shadow-sm'
                : 'text-arcade-text-secondary'
            }`}
          >
            Register
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="auth-email" className="block text-sm font-semibold mb-1.5">
              Email
            </label>
            <input
              id="auth-email"
              name="email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="arcade-input w-full"
              placeholder="you@example.com"
            />
          </div>

          {mode === 'register' && (
            <>
              <div>
                <label htmlFor="auth-username" className="block text-sm font-semibold mb-1.5">
                  Username
                </label>
                <input
                  id="auth-username"
                  name="username"
                  type="text"
                  required
                  autoComplete="username"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  className="arcade-input w-full"
                  placeholder="chaos_legend"
                />
              </div>
              <div>
                <label htmlFor="auth-display-name" className="block text-sm font-semibold mb-1.5">
                  Display Name
                </label>
                <input
                  id="auth-display-name"
                  name="displayName"
                  type="text"
                  required
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className="arcade-input w-full"
                  placeholder="Alex"
                />
              </div>
            </>
          )}

          <div>
            <label htmlFor="auth-password" className="block text-sm font-semibold mb-1.5">
              Password
            </label>
            <input
              id="auth-password"
              name="password"
              type="password"
              required
              minLength={8}
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="arcade-input w-full"
              placeholder="••••••••"
            />
          </div>

          {error && (
            <p className="text-sm text-arcade-error font-medium" role="alert">
              {error}
            </p>
          )}

          <button type="submit" disabled={loading} className="arcade-btn-primary w-full">
            <UserPlus className="w-4 h-4" />
            <span>{loading ? 'Please wait...' : mode === 'login' ? 'Sign In' : 'Create Account'}</span>
          </button>
        </form>

        <div className="pt-3 border-t border-arcade-divider flex items-center gap-2 text-xs text-arcade-text-muted">
          <ShieldCheck className="w-4 h-4 text-arcade-lime shrink-0" />
          <span>Salted scrypt password hashing · {AVATAR_PRESETS.length} avatars included.</span>
        </div>
      </div>
    </div>
  );
}
