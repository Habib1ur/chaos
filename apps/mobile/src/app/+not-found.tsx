import React, { useEffect } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { colors } from '../theme/colors';

export default function NotFoundRedirect() {
  useEffect(() => {
    router.replace('/(tabs)/profile');
  }, []);

  return (
    <View style={styles.wrap}>
      <ActivityIndicator size="small" color={colors.orange} />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flex: 1,
    backgroundColor: colors.bg,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
