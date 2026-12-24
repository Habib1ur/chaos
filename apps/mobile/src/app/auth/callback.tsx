import React, { useEffect } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import * as Linking from 'expo-linking';
import { useChaosStore } from '../../stores/useChaosStore';
import { colors } from '../../theme/colors';

function extractAccessToken(url: string | null): string | null {
  if (!url) return null;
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

export default function AuthCallbackScreen() {
  const url = Linking.useURL();
  const user = useChaosStore((s) => s.user);
  const signInSupabase = useChaosStore((s) => s.signInSupabase);

  useEffect(() => {
    let active = true;
    const finish = async () => {
      try {
        const currentUrl = url || (await Linking.getInitialURL());
        const token = extractAccessToken(currentUrl);
        if (token && (!user || user.isGuest)) {
          await signInSupabase(token);
        }
      } catch {
        // Already signed in via WebBrowser.openAuthSessionAsync
      } finally {
        if (active) {
          router.replace('/(tabs)/profile');
        }
      }
    };
    void finish();
    return () => {
      active = false;
    };
  }, [url, user, signInSupabase]);

  return (
    <View style={styles.wrap}>
      <ActivityIndicator size="large" color={colors.orange} />
      <Text style={styles.text}>Signing you in…</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flex: 1,
    backgroundColor: colors.bg,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
  },
  text: {
    color: colors.textSecondary,
    fontSize: 14,
    fontWeight: '700',
  },
});
