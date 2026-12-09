import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { colors } from '../../theme/colors';

export function CountdownTimer({
  endsAt,
  totalSeconds = 45,
}: {
  endsAt: number | null | undefined;
  totalSeconds?: number;
}) {
  const [remaining, setRemaining] = useState<number | null>(null);

  useEffect(() => {
    if (!endsAt) {
      setRemaining(null);
      return;
    }
    const tick = () => {
      const rem = Math.max(0, Math.ceil((endsAt - Date.now()) / 1000));
      setRemaining(rem);
    };
    tick();
    const id = setInterval(tick, 250);
    return () => clearInterval(id);
  }, [endsAt]);

  if (remaining === null) return null;

  const denom = Math.max(5, totalSeconds);
  const pct = Math.max(0, Math.min(100, (remaining / denom) * 100));
  const isCritical = remaining <= 5;
  const isUrgent = remaining <= 10;

  const accentColor = isCritical
    ? colors.error
    : isUrgent
      ? colors.warning
      : colors.orange;

  return (
    <View style={styles.wrap}>
      <View style={styles.topRow}>
        <View style={styles.labelRow}>
          <Ionicons
            name="time-outline"
            size={14}
            color={isCritical ? colors.error : isUrgent ? colors.warning : colors.textSecondary}
          />
          <Text
            style={[
              styles.timeText,
              isCritical && { color: colors.error },
              !isCritical && isUrgent && { color: colors.warning },
            ]}
          >
            {remaining}s left
          </Text>
        </View>
        {isCritical && <Text style={styles.hurryTag}>HURRY!</Text>}
      </View>

      <View style={styles.track}>
        <View
          style={[
            styles.fill,
            {
              width: `${pct}%`,
              backgroundColor: accentColor,
            },
          ]}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    width: '100%',
    gap: 5,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  labelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  timeText: {
    color: colors.textSecondary,
    fontSize: 12,
    fontWeight: '800',
  },
  hurryTag: {
    color: colors.error,
    fontSize: 10.5,
    fontWeight: '900',
    letterSpacing: 1,
  },
  track: {
    height: 9,
    borderRadius: 999,
    backgroundColor: '#15151B',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
    overflow: 'hidden',
  },
  fill: {
    height: '100%',
    borderRadius: 999,
  },
});
