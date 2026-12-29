import React, { useEffect, useRef } from 'react';
import { AppState, Platform, View } from 'react-native';
import { router, Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { NavigationBar } from 'expo-navigation-bar';
import * as Notifications from 'expo-notifications';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useChaosStore } from '../stores/useChaosStore';
import { getChaosSocket, resumeChaosSocket } from '../lib/socket';
import { InviteBanner } from '../components/InviteBanner';
import { SocketStatusBanner } from '../components/SocketStatusBanner';
import { ToastHost, useToastStore } from '../components/arcade/ToastHost';
import { ArcadeAlertHost } from '../components/arcade/ArcadeAlertHost';
import { colors } from '../theme/colors';
import { triggerHaptic } from '../lib/feedback';
import {
  getNotificationPermissionState,
  registerPushNotificationsAsync,
  scheduleLocalNotification,
} from '../lib/notifications';

export default function RootLayout() {
  const bootstrap = useChaosStore((s) => s.bootstrap);
  const user = useChaosStore((s) => s.user);
  const setIncomingInvite = useChaosStore((s) => s.setIncomingInvite);
  const refreshPendingAlerts = useChaosStore((s) => s.refreshPendingAlerts);
  const appStateRef = useRef(AppState.currentState);
  const handledNotifIdRef = useRef<string | null>(null);

  useEffect(() => {
    void bootstrap();
  }, [bootstrap]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (nextState) => {
      const prevState = appStateRef.current;
      appStateRef.current = nextState;
      if (prevState !== 'active' && nextState === 'active') {
        resumeChaosSocket();
      }
    });
    return () => sub.remove();
  }, []);

  useEffect(() => {
    if (Platform.OS !== 'android') return;

    const applyImmersiveBar = () => {
      try {
        NavigationBar.setStyle('light');
        NavigationBar.setHidden(true);
      } catch {
        // Fallback safe-area insets in TabsLayout & SafeAreaView handle devices
        // where edge-to-edge ignores NavigationBar visibility changes.
      }
    };

    applyImmersiveBar();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        applyImmersiveBar();
      }
    });
    return () => sub.remove();
  }, []);

  useEffect(() => {
    if (!user || user.isGuest) return;
    void refreshPendingAlerts();
    void (async () => {
      const state = await getNotificationPermissionState();
      if (state === 'granted' || state === 'undetermined') {
        await registerPushNotificationsAsync();
      }
    })();
  }, [user, refreshPendingAlerts]);

  useEffect(() => {
    const handleResponse = (response: Notifications.NotificationResponse | null, delay = 0) => {
      if (!response) return;
      const id = response.notification.request.identifier;
      if (id && handledNotifIdRef.current === id) return;
      if (id) handledNotifIdRef.current = id;
      const url = response.notification.request.content.data?.url;
      if (typeof url === 'string' && url.startsWith('/')) {
        if (delay > 0) setTimeout(() => router.push(url as never), delay);
        else router.push(url as never);
      }
    };

    void Notifications.getLastNotificationResponseAsync().then((response) => {
      handleResponse(response, 250);
    });

    const sub = Notifications.addNotificationResponseReceivedListener((response) => {
      handleResponse(response, 0);
    });
    return () => sub.remove();
  }, []);

  useEffect(() => {
    const socket = getChaosSocket();
    const onInvite = (invite: Parameters<typeof setIncomingInvite>[0]) => {
      triggerHaptic('medium');
      setIncomingInvite(invite);
      void refreshPendingAlerts();
      if (invite) {
        void scheduleLocalNotification({
          title: `${invite.hostName} invited you to CHAOS!`,
          body: `Join room ${invite.roomCode} (${invite.gameName})`,
          url: `/room/join?code=${invite.roomCode}`,
        });
      }
    };
    socket.on('room:invite:received', onInvite);

    const onFriendRequest = (from: {
      id: string;
      username: string;
      displayName: string;
      avatarId: string;
    }) => {
      triggerHaptic('success');
      void refreshPendingAlerts();
      useToastStore
        .getState()
        .push(`${from.displayName} (@${from.username}) sent a friend request!`, 'info');
      void scheduleLocalNotification({
        title: 'New Friend Request',
        body: `${from.displayName} (@${from.username}) wants to be your friend on CHAOS!`,
        url: '/profile',
      });
    };

    const onFriendAccepted = (by: {
      id: string;
      username: string;
      displayName: string;
      avatarId: string;
    }) => {
      triggerHaptic('success');
      void refreshPendingAlerts();
      useToastStore
        .getState()
        .push(`${by.displayName} accepted your friend request!`, 'success');
      void scheduleLocalNotification({
        title: 'Friend Request Accepted',
        body: `${by.displayName} (@${by.username}) is now your friend on CHAOS!`,
        url: '/profile',
      });
    };

    socket.on('friend:request:received', onFriendRequest);
    socket.on('friend:request:accepted', onFriendAccepted);
    return () => {
      socket.off('room:invite:received', onInvite);
      socket.off('friend:request:received', onFriendRequest);
      socket.off('friend:request:accepted', onFriendAccepted);
    };
  }, [setIncomingInvite, refreshPendingAlerts]);

  return (
    <SafeAreaProvider>
      <View style={{ flex: 1, backgroundColor: colors.bg }}>
        <StatusBar style="light" />
        <NavigationBar hidden style="light" />
        <SocketStatusBanner />
        <InviteBanner />
        <ToastHost />
        <Stack
          screenOptions={{
            headerStyle: { backgroundColor: colors.bgSecondary },
            headerTintColor: colors.text,
            headerTitleStyle: { fontWeight: '900' },
            contentStyle: { backgroundColor: colors.bg },
            headerShadowVisible: false,
          }}
        >
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          <Stack.Screen name="room/create" options={{ title: 'Create Chaos Room' }} />
          <Stack.Screen name="room/join" options={{ title: 'Join Room' }} />
          <Stack.Screen name="room/[code]" options={{ headerShown: false, gestureEnabled: false }} />
          <Stack.Screen name="decks" options={{ title: 'Custom Prompt Deck' }} />
          <Stack.Screen name="how-to-play" options={{ title: 'How to Play CHAOS' }} />
          <Stack.Screen name="imposter-guide" options={{ title: 'Imposter Mode' }} />
        </Stack>
        <ArcadeAlertHost />
      </View>
    </SafeAreaProvider>
  );
}
