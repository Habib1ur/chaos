import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { colors } from '../theme/colors';

export function CountdownBadge({ endsAt }: { endsAt: number | null | undefined }) {
  const [secsLeft, setSecsLeft] = useState<number | null>(null);

  useEffect(() => {
    if (!endsAt) {
      setSecsLeft(null);
      return;
    }
    const tick = () => {
      const diff = Math.max(0, Math.ceil((endsAt - Date.now()) / 1000));
      setSecsLeft(diff);
    };
    tick();
    const id = setInterval(tick, 500);
    return () => clearInterval(id);
  }, [endsAt]);

  if (secsLeft === null) return null;
  const urgent = secsLeft <= 8;

  return (
    <View style={[styles.badge, urgent && styles.badgeUrgent]}>
      <Text style={[styles.text, urgent && styles.textUrgent]}>⏱ {secsLeft}s</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: colors.surfaceSecondary,
    borderWidth: 1,
    borderColor: colors.border,
  },
  badgeUrgent: {
    backgroundColor: 'rgba(255, 98, 106, 0.18)',
    borderColor: colors.error,
  },
  text: {
    color: colors.lime,
    fontSize: 12,
    fontWeight: '800',
  },
  textUrgent: {
    color: colors.error,
  },
});
