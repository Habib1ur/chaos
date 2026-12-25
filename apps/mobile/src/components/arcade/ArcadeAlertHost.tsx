import React, { useEffect, useRef } from 'react';
import {
  Animated,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { create } from 'zustand';
import { colors } from '../../theme/colors';
import { ArcadeButton, type ButtonVariant } from './ArcadeUI';

export type ArcadeAlertTone = 'info' | 'warning' | 'danger' | 'success';

export interface ArcadeAlertButton {
  text: string;
  style?: 'default' | 'cancel' | 'destructive';
  onPress?: () => void | Promise<void>;
}

export interface ArcadeAlertConfig {
  title: string;
  message?: string;
  tone?: ArcadeAlertTone;
  icon?: keyof typeof Ionicons.glyphMap;
  buttons?: ArcadeAlertButton[];
  cancelable?: boolean;
}

interface ArcadeAlertStore {
  queue: ArcadeAlertConfig[];
  show: (config: ArcadeAlertConfig) => void;
  dismiss: () => void;
}

export const useArcadeAlertStore = create<ArcadeAlertStore>((set) => ({
  queue: [],
  show: (config) => set((s) => ({ queue: [...s.queue, config] })),
  dismiss: () => set((s) => ({ queue: s.queue.slice(1) })),
}));

export function showArcadeAlert(config: ArcadeAlertConfig): void {
  useArcadeAlertStore.getState().show(config);
}

const TONE_META: Record<
  ArcadeAlertTone,
  {
    accent: string;
    border: string;
    badgeBg: string;
    defaultIcon: keyof typeof Ionicons.glyphMap;
    defaultBtn: ButtonVariant;
  }
> = {
  info: {
    accent: '#9B72FF',
    border: 'rgba(155, 114, 255, 0.5)',
    badgeBg: 'rgba(155, 114, 255, 0.16)',
    defaultIcon: 'information-circle-outline',
    defaultBtn: 'purple',
  },
  warning: {
    accent: '#FF6548',
    border: 'rgba(255, 101, 72, 0.5)',
    badgeBg: 'rgba(255, 101, 72, 0.16)',
    defaultIcon: 'warning-outline',
    defaultBtn: 'primary',
  },
  danger: {
    accent: '#FF626A',
    border: 'rgba(255, 98, 106, 0.55)',
    badgeBg: 'rgba(255, 98, 106, 0.16)',
    defaultIcon: 'alert-circle-outline',
    defaultBtn: 'primary',
  },
  success: {
    accent: '#C5F36A',
    border: 'rgba(197, 243, 106, 0.5)',
    badgeBg: 'rgba(197, 243, 106, 0.16)',
    defaultIcon: 'checkmark-circle-outline',
    defaultBtn: 'lime',
  },
};

export function ArcadeAlertHost() {
  const current = useArcadeAlertStore((s) => s.queue[0] ?? null);
  const dismiss = useArcadeAlertStore((s) => s.dismiss);

  const backdropAnim = useRef(new Animated.Value(0)).current;
  const scaleAnim = useRef(new Animated.Value(0.9)).current;
  const translateY = useRef(new Animated.Value(16)).current;

  useEffect(() => {
    if (!current) return;
    backdropAnim.setValue(0);
    scaleAnim.setValue(0.9);
    translateY.setValue(16);

    Animated.parallel([
      Animated.timing(backdropAnim, {
        toValue: 1,
        duration: 160,
        useNativeDriver: true,
      }),
      Animated.spring(scaleAnim, {
        toValue: 1,
        friction: 7,
        tension: 120,
        useNativeDriver: true,
      }),
      Animated.spring(translateY, {
        toValue: 0,
        friction: 7,
        tension: 120,
        useNativeDriver: true,
      }),
    ]).start();
  }, [current, backdropAnim, scaleAnim, translateY]);

  if (!current) return null;

  const tone = current.tone ?? 'info';
  const meta = TONE_META[tone];
  const iconName = current.icon ?? meta.defaultIcon;
  const buttons: ArcadeAlertButton[] =
    current.buttons && current.buttons.length > 0
      ? current.buttons
      : [{ text: 'Got It', style: 'default' }];

  const isRow = buttons.length === 2;
  const hasCancel = buttons.some((b) => b.style === 'cancel');

  const handlePressButton = (btn: ArcadeAlertButton) => {
    dismiss();
    if (btn.onPress) {
      void btn.onPress();
    }
  };

  const handleBackdropDismiss = () => {
    if (current.cancelable === false) return;
    const cancelBtn = buttons.find((b) => b.style === 'cancel');
    dismiss();
    if (cancelBtn?.onPress) {
      void cancelBtn.onPress();
    }
  };

  const resolveVariant = (btn: ArcadeAlertButton): ButtonVariant => {
    if (btn.style === 'destructive') return 'danger';
    if (btn.style === 'cancel') return 'secondary';
    if (hasCancel && tone !== 'success') return 'primary';
    return meta.defaultBtn;
  };

  return (
    <Modal
      visible={Boolean(current)}
      transparent
      animationType="none"
      statusBarTranslucent
      onRequestClose={handleBackdropDismiss}
    >
      <Animated.View style={[styles.backdrop, { opacity: backdropAnim }]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={handleBackdropDismiss} />
        <Animated.View
          accessibilityViewIsModal
          accessibilityRole="alert"
          style={[
            styles.card,
            {
              borderColor: meta.border,
              transform: [{ scale: scaleAnim }, { translateY }],
            },
          ]}
        >
          <View style={[styles.topStrip, { backgroundColor: meta.accent }]} />

          <View style={styles.body}>
            <View
              style={[
                styles.iconBadge,
                {
                  backgroundColor: meta.badgeBg,
                  borderColor: meta.border,
                },
              ]}
            >
              <Ionicons name={iconName} size={28} color={meta.accent} />
            </View>

            <Text style={styles.title}>{current.title}</Text>

            {current.message ? (
              <Text style={styles.message}>{current.message}</Text>
            ) : null}

            <View style={[styles.footer, isRow ? styles.footerRow : styles.footerStack]}>
              {buttons.map((btn, idx) => (
                <ArcadeButton
                  key={`${btn.text}-${idx}`}
                  label={btn.text}
                  variant={resolveVariant(btn)}
                  size="md"
                  fullWidth={!isRow}
                  style={isRow ? { flex: 1 } : undefined}
                  haptic={btn.style === 'cancel' ? 'light' : 'medium'}
                  onPress={() => handlePressButton(btn)}
                />
              ))}
            </View>
          </View>
        </Animated.View>
      </Animated.View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(7, 7, 11, 0.8)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 22,
  },
  card: {
    width: '100%',
    maxWidth: 360,
    backgroundColor: '#19191F',
    borderRadius: 24,
    borderWidth: 2,
    borderBottomWidth: 7,
    borderBottomColor: '#08080B',
    overflow: 'hidden',
  },
  topStrip: {
    height: 4,
    width: '100%',
  },
  body: {
    paddingHorizontal: 22,
    paddingTop: 22,
    paddingBottom: 20,
    alignItems: 'center',
    gap: 10,
  },
  iconBadge: {
    width: 54,
    height: 54,
    borderRadius: 18,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  title: {
    color: colors.text,
    fontSize: 19,
    fontWeight: '900',
    textAlign: 'center',
    letterSpacing: 0.2,
  },
  message: {
    color: colors.textSecondary,
    fontSize: 13.5,
    lineHeight: 20,
    textAlign: 'center',
    paddingHorizontal: 4,
  },
  footer: {
    width: '100%',
    marginTop: 10,
    gap: 10,
  },
  footerRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  footerStack: {
    flexDirection: 'column',
  },
});
