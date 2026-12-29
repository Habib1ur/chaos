'use client';

import React, { createContext, useContext, useEffect, useState } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MotionConfig } from 'framer-motion';
import { apiFetch, ApiError } from '@/lib/api';
import { getChaosSocket, warmUpChaosServer } from '@/lib/socket';
import { useChaosStore, type AuthUser } from '@/stores/useChaosStore';
import { syncPushSubscriptionIfGranted } from '@/lib/push';
import { InvitePopup } from '@/components/shared/InvitePopup';
import { RouteProgressBar } from './RouteProgressBar';

type Theme = 'dark';

const ThemeContext = createContext<{
  theme: Theme;
  toggleTheme: () => void;
}>({
  theme: 'dark',
  toggleTheme: () => {},
});

export function useTheme() {
  return useContext(ThemeContext);
}

export function Providers({ children }: { children: React.ReactNode }) {
  const [queryClient] = useState(() => new QueryClient());
  const user = useChaosStore((s) => s.user);

  // Identify socket globally for online friend status & instant room invites
  useEffect(() => {
    if (!user || user.isGuest) return;
    void syncPushSubscriptionIfGranted();
    const token = localStorage.getItem('chaos_auth_token');
    if (!token) return;

    const socket = getChaosSocket();
    const identify = () => {
      const latestToken = localStorage.getItem('chaos_auth_token') || token;
      socket.emit('auth:identify', { token: latestToken });
    };
    if (socket.connected) {
      identify();
    } else {
      socket.connect();
    }
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        if (socket.connected) identify();
        else socket.connect();
      }
    };
    socket.on('connect', identify);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      socket.off('connect', identify);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [user]);

  useEffect(() => {
    warmUpChaosServer();
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').catch(() => {});
    }
    // Always keep Midnight Arcade dark theme active
    document.documentElement.classList.add('dark');

    // Hydrate sound & compact card preferences
    useChaosStore.getState().setSoundEnabled(localStorage.getItem('chaos_sound_muted') !== '1');
    useChaosStore.getState().setCompactUi(localStorage.getItem('chaos_compact_ui') === '1');

    // Restore saved account session on this device
    const cachedUser = localStorage.getItem('chaos_auth_user');
    if (cachedUser) {
      try {
        useChaosStore.getState().setUser(JSON.parse(cachedUser) as AuthUser);
      } catch {
        localStorage.removeItem('chaos_auth_user');
      }
    }
    useChaosStore.getState().setAuthHydrated(true);

    const token = localStorage.getItem('chaos_auth_token');
    if (token) {
      apiFetch<{ ok: boolean; user: AuthUser }>('/api/auth/me', {
        headers: { Authorization: `Bearer ${token}` },
      })
        .then((res) => {
          if (res.ok && res.user) {
            localStorage.setItem('chaos_auth_user', JSON.stringify(res.user));
            useChaosStore.getState().setUser(res.user);
          }
        })
        .catch((err) => {
          if (err instanceof ApiError && err.status === 401) {
            localStorage.removeItem('chaos_auth_token');
            localStorage.removeItem('chaos_auth_user');
            useChaosStore.getState().setUser(null);
          }
          // Keep cached session if offline/waking up
        });
    }
  }, []);

  return (
    <MotionConfig reducedMotion="user">
      <QueryClientProvider client={queryClient}>
        <ThemeContext.Provider value={{ theme: 'dark', toggleTheme: () => {} }}>
          <RouteProgressBar />
          {children}
          <InvitePopup />
        </ThemeContext.Provider>
      </QueryClientProvider>
    </MotionConfig>
  );
}
