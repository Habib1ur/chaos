import React, { useEffect, useRef, useState } from 'react';
import { Animated, StyleSheet, Text, View } from 'react-native';
import { colors } from '../../theme/colors';
import { triggerHaptic } from '../../lib/feedback';

export function LaunchCountdownOverlay({
  active,
  gameName,
  onDone,
}: {
  active: boolean;
  gameName?: string;
  onDone: () => void;
}) {
  const [step, setStep] = useState<'3' | '2' | '1' | 'CHAOS!'>('3');
  const scale = useRef(new Animated.Value(0.45)).current;

  const pop = () => {
    scale.setValue(0.45);
    Animated.spring(scale, {
      toValue: 1,
      friction: 5,
      tension: 120,
      useNativeDriver: true,
    }).start();
  };

  useEffect(() => {
    if (!active) return;
    setStep('3');
    triggerHaptic('light');
    pop();

    const t1 = setTimeout(() => {
      setStep('2');
      triggerHaptic('light');
      pop();
    }, 380);
    const t2 = setTimeout(() => {
      setStep('1');
      triggerHaptic('light');
      pop();
    }, 760);
    const t3 = setTimeout(() => {
      setStep('CHAOS!');
      triggerHaptic('success');
      pop();
    }, 1140);
    const t4 = setTimeout(() => {
      onDone();
    }, 1650);

    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
      clearTimeout(t3);
      clearTimeout(t4);
    };
  }, [active]);

  if (!active) return null;

  const isChaos = step === 'CHAOS!';

  return (
    <View style={styles.overlay} pointerEvents="auto">
      {gameName ? (
        <Text style={styles.kicker}>LOADING {gameName.toUpperCase()}</Text>
      ) : null}
      <Animated.Text
        style={[
          styles.bigText,
          {
            color: isChaos ? colors.lime : colors.orange,
            fontSize: isChaos ? 54 : 84,
            transform: [{ scale }],
          },
        ]}
      >
        {step}
      </Animated.Text>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(16, 16, 20, 0.88)',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 990,
    gap: 10,
  },
  kicker: {
    color: colors.purple,
    fontSize: 12,
    fontWeight: '900',
    letterSpacing: 2,
  },
  bigText: {
    fontWeight: '900',
    letterSpacing: 1.5,
  },
});
