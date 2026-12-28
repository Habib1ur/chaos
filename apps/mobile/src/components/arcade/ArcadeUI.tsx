import React, { useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  ActivityIndicator,
  Animated,
  Easing,
  Pressable,
  StyleSheet,
  Text,
  View,
  type DimensionValue,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { colors } from '../../theme/colors';
import { triggerHaptic } from '../../lib/feedback';

export type ButtonVariant = 'primary' | 'secondary' | 'purple' | 'lime' | 'danger' | 'ghost';

interface ArcadeButtonProps {
  label?: string;
  icon?: React.ReactNode;
  rightIcon?: React.ReactNode;
  variant?: ButtonVariant;
  size?: 'sm' | 'md' | 'lg';
  disabled?: boolean;
  loading?: boolean;
  onPress?: () => void;
  style?: StyleProp<ViewStyle>;
  textStyle?: StyleProp<TextStyle>;
  haptic?: 'light' | 'medium' | 'success';
  fullWidth?: boolean;
}

const VARIANT_PALETTE: Record<
  ButtonVariant,
  { bg: string; bgPressed: string; border: string; lip: string; text: string }
> = {
  primary: {
    bg: '#FF6548',
    bgPressed: '#FF795F',
    border: '#FF8A73',
    lip: '#B8351E',
    text: '#101014',
  },
  secondary: {
    bg: '#22212A',
    bgPressed: '#2B2936',
    border: 'rgba(255, 255, 255, 0.16)',
    lip: '#0B0B0F',
    text: '#F5F0E8',
  },
  purple: {
    bg: '#9B72FF',
    bgPressed: '#AC88FF',
    border: '#BCA0FF',
    lip: '#5A34B8',
    text: '#101014',
  },
  lime: {
    bg: '#C5F36A',
    bgPressed: '#D3F788',
    border: '#DCFA9E',
    lip: '#78A322',
    text: '#101014',
  },
  danger: {
    bg: '#FF626A',
    bgPressed: '#FF7A80',
    border: '#FF8F95',
    lip: '#A3242B',
    text: '#101014',
  },
  ghost: {
    bg: 'rgba(255,255,255,0.04)',
    bgPressed: 'rgba(255,255,255,0.10)',
    border: 'rgba(255,255,255,0.12)',
    lip: 'rgba(0,0,0,0.45)',
    text: '#F5F0E8',
  },
};

export function ArcadeButton({
  label,
  icon,
  rightIcon,
  variant = 'primary',
  size = 'md',
  disabled = false,
  loading = false,
  onPress,
  style,
  textStyle,
  haptic = 'medium',
  fullWidth = false,
}: ArcadeButtonProps) {
  const [pressed, setPressed] = useState(false);
  const pal = VARIANT_PALETTE[variant];
  const isDisabled = disabled || loading;

  const sizeStyle =
    size === 'sm'
      ? { paddingVertical: 8, paddingHorizontal: 13, minHeight: 38, borderRadius: 11 }
      : size === 'lg'
        ? { paddingVertical: 14, paddingHorizontal: 20, minHeight: 52, borderRadius: 14 }
        : { paddingVertical: 11, paddingHorizontal: 16, minHeight: 46, borderRadius: 13 };

  const fontSize = size === 'sm' ? 12.5 : size === 'lg' ? 15.5 : 14;

  return (
    <Pressable
      disabled={isDisabled}
      accessibilityRole="button"
      accessibilityLabel={label || undefined}
      accessibilityState={{ disabled: isDisabled, busy: loading }}
      onPressIn={() => setPressed(true)}
      onPressOut={() => setPressed(false)}
      onPress={() => {
        if (isDisabled) return;
        triggerHaptic(haptic);
        onPress?.();
      }}
      style={[
        styles.btnBase,
        sizeStyle,
        fullWidth && { width: '100%' },
        {
          backgroundColor: pressed ? pal.bgPressed : pal.bg,
          borderColor: pal.border,
          borderBottomColor: pal.lip,
          borderBottomWidth: pressed ? 2 : size === 'sm' ? 4 : 5,
          transform: [{ translateY: pressed ? 2.5 : 0 }],
        },
        isDisabled && styles.btnDisabled,
        style,
      ]}
    >
      {loading ? <ActivityIndicator size="small" color={pal.text} /> : icon}
      {label ? (
        <Text
          style={[
            styles.btnText,
            { color: pal.text, fontSize },
            textStyle,
          ]}
        >
          {label}
        </Text>
      ) : null}
      {!loading ? rightIcon : null}
    </Pressable>
  );
}

interface ArcadeCardProps {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  accentBorder?: string;
  noPadding?: boolean;
}

export function ArcadeCard({
  children,
  style,
  accentBorder,
  noPadding = false,
}: ArcadeCardProps) {
  return (
    <View
      style={[
        styles.card,
        !noPadding && { padding: 16 },
        accentBorder ? { borderColor: accentBorder } : null,
        style,
      ]}
    >
      {children}
    </View>
  );
}

export function ArcadeBadge({
  label,
  icon,
  color = colors.purple,
  bg = 'rgba(155, 114, 255, 0.16)',
}: {
  label: string;
  icon?: React.ReactNode;
  color?: string;
  bg?: string;
}) {
  return (
    <View style={[styles.badge, { backgroundColor: bg, borderColor: `${color}44` }]}>
      {icon}
      <Text style={[styles.badgeText, { color }]}>{label}</Text>
    </View>
  );
}

export function ArcadeSkeletonBlock({
  width = '100%',
  height = 14,
  radius = 8,
  style,
}: {
  width?: DimensionValue;
  height?: number;
  radius?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const pulse = useRef(new Animated.Value(0.55)).current;

  useEffect(() => {
    let active = true;
    let loop: Animated.CompositeAnimation | null = null;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((reduced) => {
        if (!active || reduced) return;
        loop = Animated.loop(
          Animated.sequence([
            Animated.timing(pulse, {
              toValue: 1,
              duration: 750,
              easing: Easing.inOut(Easing.sin),
              useNativeDriver: true,
            }),
            Animated.timing(pulse, {
              toValue: 0.45,
              duration: 750,
              easing: Easing.inOut(Easing.sin),
              useNativeDriver: true,
            }),
          ])
        );
        loop.start();
      })
      .catch(() => {});

    return () => {
      active = false;
      loop?.stop();
    };
  }, [pulse]);

  return (
    <Animated.View
      style={[
        {
          width,
          height,
          borderRadius: radius,
          backgroundColor: '#2B2A36',
          opacity: pulse,
        },
        style,
      ]}
    />
  );
}

export function ArcadeListSkeleton({ count = 3 }: { count?: number }) {
  return (
    <View style={{ gap: 9 }} accessibilityLabel="Loading list">
      {Array.from({ length: count }).map((_, idx) => (
        <View key={idx} style={styles.skelRow}>
          <ArcadeSkeletonBlock width={38} height={38} radius={19} />
          <View style={{ flex: 1, gap: 6 }}>
            <ArcadeSkeletonBlock width="62%" height={13} />
            <ArcadeSkeletonBlock width="40%" height={10} />
          </View>
          <ArcadeSkeletonBlock width={66} height={32} radius={10} />
        </View>
      ))}
    </View>
  );
}

export function ArcadeCardSkeleton({ count = 2 }: { count?: number }) {
  return (
    <View style={{ gap: 11 }} accessibilityLabel="Loading rooms">
      {Array.from({ length: count }).map((_, idx) => (
        <ArcadeCard key={idx} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <View style={{ flex: 1, gap: 7 }}>
            <ArcadeSkeletonBlock width="58%" height={16} />
            <ArcadeSkeletonBlock width="82%" height={11} />
            <ArcadeSkeletonBlock width="40%" height={11} />
          </View>
          <ArcadeSkeletonBlock width={64} height={36} radius={11} />
        </ArcadeCard>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  btnBase: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    borderWidth: 2,
  },
  btnDisabled: {
    opacity: 0.45,
  },
  btnText: {
    fontWeight: '900',
    letterSpacing: 0.3,
  },
  card: {
    backgroundColor: '#19191F',
    borderRadius: 18,
    borderWidth: 2,
    borderColor: colors.border,
    borderBottomWidth: 6,
    borderBottomColor: '#09090C',
    overflow: 'hidden',
  },
  badge: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 8,
    borderWidth: 1,
  },
  badgeText: {
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 1,
    textTransform: 'uppercase',
  },
  skelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 10,
    borderRadius: 12,
    backgroundColor: '#15151B',
    borderWidth: 1,
    borderColor: colors.border,
  },
});
