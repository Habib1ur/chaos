import React, { useEffect } from 'react';
import { View } from 'react-native';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useChaosStore } from '../stores/useChaosStore';
import { getChaosSocket } from '../lib/socket';
import { InviteBanner } from '../components/InviteBanner';
import { ToastHost } from '../components/arcade/ToastHost';
import { colors } from '../theme/colors';
import { triggerHaptic } from '../lib/feedback';

export default function RootLayout() {
  const bootstrap = useChaosStore((s) => s.bootstrap);
  const setIncomingInvite = useChaosStore((s) => s.setIncomingInvite);

  useEffect(() => {
    void bootstrap();
  }, [bootstrap]);

  useEffect(() => {
    const socket = getChaosSocket();
    const onInvite = (invite: Parameters<typeof setIncomingInvite>[0]) => {
      triggerHaptic('medium');
      setIncomingInvite(invite);
    };
    socket.on('room:invite:received', onInvite);
    return () => {
      socket.off('room:invite:received', onInvite);
    };
  }, [setIncomingInvite]);

  return (
    <SafeAreaProvider>
      <View style={{ flex: 1, backgroundColor: colors.bg }}>
        <StatusBar style="light" />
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
          <Stack.Screen name="room/[code]" options={{ headerShown: false }} />
          <Stack.Screen name="decks" options={{ title: 'Custom Prompt Deck' }} />
          <Stack.Screen name="how-to-play" options={{ title: 'How to Play CHAOS' }} />
          <Stack.Screen name="imposter-guide" options={{ title: 'Imposter Mode' }} />
        </Stack>
      </View>
    </SafeAreaProvider>
  );
}
