import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { create } from 'zustand';
import { colors } from '../../theme/colors';

export interface ToastItem {
  id: string;
  message: string;
  tone?: 'info' | 'success' | 'error';
}

interface ToastState {
  toasts: ToastItem[];
  push: (message: string, tone?: ToastItem['tone']) => void;
  dismiss: (id: string) => void;
}

export const useToastStore = create<ToastState>((set) => ({
  toasts: [],
  push: (message, tone = 'info') => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    set((s) => ({ toasts: [...s.toasts.slice(-2), { id, message, tone }] }));
    setTimeout(() => {
      set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
    }, 2800);
  },
  dismiss: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
}));

export function ToastHost() {
  const insets = useSafeAreaInsets();
  const toasts = useToastStore((s) => s.toasts);
  const dismiss = useToastStore((s) => s.dismiss);

  if (toasts.length === 0) return null;

  return (
    <View
      style={[styles.host, { bottom: Math.max(insets.bottom + 72, 84) }]}
      pointerEvents="box-none"
    >
      {toasts.map((t) => {
        const borderColor =
          t.tone === 'success'
            ? colors.lime
            : t.tone === 'error'
              ? colors.error
              : colors.purple;
        return (
          <Pressable
            key={t.id}
            style={[styles.toast, { borderColor }]}
            onPress={() => dismiss(t.id)}
          >
            <Text style={styles.text}>{t.message}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  host: {
    position: 'absolute',
    bottom: 84,
    left: 16,
    right: 16,
    gap: 8,
    zIndex: 998,
  },
  toast: {
    backgroundColor: 'rgba(25, 25, 31, 0.96)',
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderRadius: 13,
    borderWidth: 1.5,
    borderBottomWidth: 4,
    borderBottomColor: '#09090C',
  },
  text: {
    color: colors.text,
    fontSize: 13,
    fontWeight: '800',
    textAlign: 'center',
  },
});
