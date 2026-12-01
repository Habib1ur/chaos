'use client';

import React, { createContext, useContext, useEffect, useState } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { apiFetch } from '@/lib/api';
import { getChaosSocket, warmUpChaosServer } from '@/lib/socket';
import { useChaosStore, type AuthUser } from '@/stores/useChaosStore';
import { requestAllAppPermissionsOnce, syncPushSubscriptionIfGranted } from '@/lib/push';
import { InvitePopup } from '@/components/shared/InvitePopup';

type Theme = 'light' | 'dark';

const ThemeContext = createContext<{
  theme: Theme;
  toggleTheme: () => void;
}>({
  theme: 'light',
  toggleTheme: () => {},
});

export function useTheme() {
  return useContext(ThemeContext);
}

export function Providers({ children }: { children: React.ReactNode }) {
  const [theme, setTheme] = useState<Theme>('light');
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
    void requestAllAppPermissionsOnce();
    const onFirstTap = () => {
      void requestAllAppPermissionsOnce();
    };
    window.addEventListener('pointerdown', onFirstTap, { once: true });
    const saved = localStorage.getItem('chaos_theme') as Theme | null;
    const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    const initial = saved ?? (prefersDark ? 'dark' : 'light');
    setTheme(initial);
    document.documentElement.classList.toggle('dark', initial === 'dark');

    // Restore saved account session on this device
    const cachedUser = localStorage.getItem('chaos_auth_user');
    if (cachedUser) {
      try {
        useChaosStore.getState().setUser(JSON.parse(cachedUser) as AuthUser);
      } catch {
        localStorage.removeItem('chaos_auth_user');
      }
    }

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
        .catch(() => {
          // Keep cached session if offline/waking up; clear only if explicitly invalid
        });
    }
  }, []);

  const toggleTheme = () => {
    setTheme((prev) => {
      const next = prev === 'light' ? 'dark' : 'light';
      localStorage.setItem('chaos_theme', next);
      document.documentElement.classList.toggle('dark', next === 'dark');
      return next;
    });
  };

  return (
    <QueryClientProvider client={queryClient}>
      <ThemeContext.Provider value={{ theme, toggleTheme }}>
        {children}
        <InvitePopup />
      </ThemeContext.Provider>
    </QueryClientProvider>
  );
}
