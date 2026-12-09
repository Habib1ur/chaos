import React, { useEffect, useMemo, useRef } from 'react';
import { Animated, Easing, StyleSheet, View, useWindowDimensions } from 'react-native';

const PALETTE = ['#FF6548', '#9B72FF', '#C5F36A', '#F4BD68', '#F5F0E8'];

interface ParticleSpec {
  id: number;
  dx: number;
  dy: number;
  rot: number;
  size: number;
  color: string;
}

export function ConfettiBurst({ trigger = true }: { trigger?: boolean }) {
  const { width, height } = useWindowDimensions();
  const progress = useRef(new Animated.Value(0)).current;

  const particles = useMemo<ParticleSpec[]>(() => {
    return Array.from({ length: 42 }, (_, i) => {
      const angle = -Math.PI / 2 + (Math.random() - 0.5) * 1.9;
      const dist = 110 + Math.random() * 210;
      return {
        id: i,
        dx: Math.cos(angle) * dist,
        dy: Math.sin(angle) * dist + 140 + Math.random() * 110,
        rot: (Math.random() - 0.5) * 620,
        size: 7 + Math.random() * 6,
        color: PALETTE[i % PALETTE.length]!,
      };
    });
  }, []);

  useEffect(() => {
    if (!trigger) return;
    progress.setValue(0);
    Animated.timing(progress, {
      toValue: 1,
      duration: 1650,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [trigger, progress]);

  if (!trigger) return null;

  return (
    <View style={styles.overlay} pointerEvents="none">
      {particles.map((p) => {
        const translateX = progress.interpolate({
          inputRange: [0, 1],
          outputRange: [0, p.dx],
        });
        const translateY = progress.interpolate({
          inputRange: [0, 0.45, 1],
          outputRange: [0, p.dy * 0.25 - 60, p.dy],
        });
        const rotate = progress.interpolate({
          inputRange: [0, 1],
          outputRange: ['0deg', `${p.rot}deg`],
        });
        const opacity = progress.interpolate({
          inputRange: [0, 0.72, 1],
          outputRange: [1, 0.95, 0],
        });

        return (
          <Animated.View
            key={p.id}
            style={[
              styles.piece,
              {
                left: width / 2,
                top: height * 0.34,
                width: p.size,
                height: p.size * 0.55,
                backgroundColor: p.color,
                opacity,
                transform: [{ translateX }, { translateY }, { rotate }],
              },
            ]}
          />
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFill,
    zIndex: 999,
  },
  piece: {
    position: 'absolute',
    borderRadius: 2,
  },
});
