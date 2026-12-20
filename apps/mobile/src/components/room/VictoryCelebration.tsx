import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  Platform,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import { getWinnerLineFromBanner, type WinCelebrationEvent } from '@chaos/shared';
import { AvatarBadge } from '../AvatarBadge';
import { chaosSound } from '../../lib/sound';
import { speakAnnouncement } from '../../lib/feedback';
import { useChaosStore } from '../../stores/useChaosStore';
import { colors } from '../../theme/colors';

const PALETTE = ['#FF6548', '#9B72FF', '#C5F36A', '#F4BD68', '#F5F0E8', '#38BDF8'];

interface ParticleSpec {
  id: number;
  startX: number;
  startY: number;
  dx: number;
  dy: number;
  rot: number;
  size: number;
  color: string;
  isCircle: boolean;
}

export function VictoryCelebration({ event }: { event: WinCelebrationEvent | null }) {
  const { width, height } = useWindowDimensions();
  const [activeEvent, setActiveEvent] = useState<WinCelebrationEvent | null>(null);
  const lastKeyRef = useRef<string | null>(null);

  const confettiAnim = useRef(new Animated.Value(0)).current;
  const bannerScale = useRef(new Animated.Value(0.6)).current;
  const bannerOpacity = useRef(new Animated.Value(0)).current;
  const bannerY = useRef(new Animated.Value(-24)).current;

  const particles = useMemo<ParticleSpec[]>(() => {
    return Array.from({ length: 56 }, (_, i) => {
      const originSide = i % 3; // 0 left cannon, 1 right cannon, 2 center burst
      const startX =
        originSide === 0 ? width * 0.1 : originSide === 1 ? width * 0.9 : width * 0.5;
      const startY = originSide === 2 ? height * 0.28 : height * 0.62;
      const baseAngle =
        originSide === 0
          ? -Math.PI / 3
          : originSide === 1
            ? (-Math.PI * 2) / 3
            : -Math.PI / 2;
      const spread = originSide === 2 ? 2.1 : 1.0;
      const angle = baseAngle + (Math.random() - 0.5) * spread;
      const dist = 120 + Math.random() * 240;
      return {
        id: i,
        startX,
        startY,
        dx: Math.cos(angle) * dist,
        dy: Math.sin(angle) * dist + 170 + Math.random() * 110,
        rot: (Math.random() - 0.5) * 720,
        size: 7 + Math.random() * 6,
        color: PALETTE[i % PALETTE.length]!,
        isCircle: i % 4 === 0,
      };
    });
  }, [width, height]);

  useEffect(() => {
    if (!event || event.key === lastKeyRef.current) return;
    lastKeyRef.current = event.key;
    setActiveEvent(event);

    chaosSound.victory();
    const soundEnabled = useChaosStore.getState().soundEnabled;
    speakAnnouncement(
      getWinnerLineFromBanner(event.headline, event.subtitle, event.kind),
      soundEnabled
    );
    if (Platform.OS !== 'web') {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      const h2 = setTimeout(() => {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
      }, 220);
      setTimeout(() => clearTimeout(h2), 1000);
    }

    confettiAnim.setValue(0);
    bannerScale.setValue(0.6);
    bannerOpacity.setValue(0);
    bannerY.setValue(-26);

    Animated.parallel([
      Animated.timing(confettiAnim, {
        toValue: 1,
        duration: 2100,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.spring(bannerScale, {
        toValue: 1,
        friction: 6,
        tension: 120,
        useNativeDriver: true,
      }),
      Animated.timing(bannerOpacity, {
        toValue: 1,
        duration: 260,
        useNativeDriver: true,
      }),
      Animated.spring(bannerY, {
        toValue: 0,
        friction: 7,
        useNativeDriver: true,
      }),
    ]).start();

    const duration = event.kind === 'match' ? 3800 : 2700;
    const hideTimer = setTimeout(() => {
      Animated.parallel([
        Animated.timing(bannerOpacity, {
          toValue: 0,
          duration: 300,
          useNativeDriver: true,
        }),
        Animated.timing(bannerY, {
          toValue: -18,
          duration: 300,
          useNativeDriver: true,
        }),
      ]).start(() => setActiveEvent(null));
    }, duration);

    return () => clearTimeout(hideTimer);
  }, [event, confettiAnim, bannerScale, bannerOpacity, bannerY]);

  if (!activeEvent) return null;

  return (
    <View style={styles.overlay} pointerEvents="none">
      {/* Multi-cannon Confetti */}
      {particles.map((p) => {
        const translateX = confettiAnim.interpolate({
          inputRange: [0, 1],
          outputRange: [0, p.dx],
        });
        const translateY = confettiAnim.interpolate({
          inputRange: [0, 0.42, 1],
          outputRange: [0, p.dy * 0.2 - 70, p.dy],
        });
        const rotate = confettiAnim.interpolate({
          inputRange: [0, 1],
          outputRange: ['0deg', `${p.rot}deg`],
        });
        const opacity = confettiAnim.interpolate({
          inputRange: [0, 0.72, 1],
          outputRange: [1, 0.95, 0],
        });

        return (
          <Animated.View
            key={p.id}
            style={[
              styles.piece,
              {
                left: p.startX,
                top: p.startY,
                width: p.size,
                height: p.isCircle ? p.size : p.size * 0.58,
                borderRadius: p.isCircle ? 99 : 2,
                backgroundColor: p.color,
                opacity,
                transform: [{ translateX }, { translateY }, { rotate }],
              },
            ]}
          />
        );
      })}

      {/* Floating Trophy Banner */}
      <Animated.View
        style={[
          styles.banner,
          {
            opacity: bannerOpacity,
            transform: [{ translateY: bannerY }, { scale: bannerScale }],
          },
        ]}
      >
        <View style={styles.avatarWrap}>
          {activeEvent.avatarId ? (
            <AvatarBadge avatarId={activeEvent.avatarId} size="md" />
          ) : (
            <Text style={{ fontSize: 28 }}>🏆</Text>
          )}
          <Text style={styles.crown}>👑</Text>
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.kicker}>
            {activeEvent.kind === 'match' ? '✨ VICTORY!' : '✨ ROUND WINNER!'}
          </Text>
          <Text style={styles.headline} numberOfLines={1}>
            {activeEvent.headline}
          </Text>
          <Text style={styles.subtitle} numberOfLines={1}>
            {activeEvent.subtitle}
          </Text>
        </View>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 999,
    alignItems: 'center',
  },
  piece: {
    position: 'absolute',
  },
  banner: {
    marginTop: 72,
    marginHorizontal: 18,
    maxWidth: 360,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 22,
    backgroundColor: 'rgba(21,21,28,0.96)',
    borderWidth: 2,
    borderColor: colors.lime,
    shadowColor: colors.lime,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.45,
    shadowRadius: 18,
    elevation: 12,
  },
  avatarWrap: {
    position: 'relative',
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  crown: {
    position: 'absolute',
    top: -10,
    right: -6,
    fontSize: 16,
  },
  kicker: {
    color: colors.lime,
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 1.4,
  },
  headline: {
    color: '#FFFFFF',
    fontSize: 18,
    fontWeight: '900',
  },
  subtitle: {
    color: colors.textSecondary,
    fontSize: 11.5,
    fontWeight: '700',
  },
});
