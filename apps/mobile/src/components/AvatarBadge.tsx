import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { colors, getAvatarPreset } from '../theme/colors';

interface AvatarBadgeProps {
  avatarId?: string | null;
  size?: 'sm' | 'md' | 'lg';
  isOnline?: boolean;
}

const SIZES = {
  sm: { box: 34, font: 17, dot: 10 },
  md: { box: 44, font: 22, dot: 12 },
  lg: { box: 58, font: 30, dot: 14 },
};

export function AvatarBadge({ avatarId, size = 'md', isOnline }: AvatarBadgeProps) {
  const preset = getAvatarPreset(avatarId);
  const dim = SIZES[size];

  return (
    <View
      style={[
        styles.circle,
        {
          width: dim.box,
          height: dim.box,
          borderRadius: dim.box / 2,
          backgroundColor: preset.bg,
        },
      ]}
    >
      <Text style={{ fontSize: dim.font }}>{preset.emoji}</Text>
      {typeof isOnline === 'boolean' && (
        <View
          style={[
            styles.dot,
            {
              width: dim.dot,
              height: dim.dot,
              borderRadius: dim.dot / 2,
              backgroundColor: isOnline ? colors.lime : colors.textMuted,
            },
          ]}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  circle: {
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.18)',
  },
  dot: {
    position: 'absolute',
    right: -1,
    bottom: -1,
    borderWidth: 2,
    borderColor: colors.surface,
  },
});
