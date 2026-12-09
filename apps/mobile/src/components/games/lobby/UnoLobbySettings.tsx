import React from 'react';
import { Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import type { UnoSettings } from '@chaos/shared';
import { colors } from '../../../theme/colors';
import { triggerHaptic } from '../../../lib/feedback';

const DEFAULTS: UnoSettings = {
  stackDrawCards: true,
  drawMode: 'single',
  sevenZeroRule: false,
  turnSeconds: 25,
};

export function UnoLobbySettings({
  settings,
  onUpdate,
}: {
  settings?: UnoSettings;
  onUpdate: (partial: Partial<UnoSettings>) => void;
}) {
  const s = { ...DEFAULTS, ...(settings ?? {}) };

  return (
    <View style={styles.wrap}>
      <Text style={styles.header}>🃏 UNO House Rules</Text>

      <Text style={styles.label}>DRAW MODE</Text>
      <View style={styles.row}>
        {(
          [
            { id: 'single', label: 'Draw 1 Card' },
            { id: 'until-playable', label: 'Draw Until Playable' },
          ] as const
        ).map((m) => {
          const active = s.drawMode === m.id;
          return (
            <Pressable
              key={m.id}
              style={[styles.chip, active && styles.chipActive]}
              onPress={() => {
                triggerHaptic('light');
                onUpdate({ drawMode: m.id });
              }}
            >
              <Text style={[styles.chipText, active && styles.chipTextActive]}>
                {m.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <Text style={styles.label}>TURN TIMER</Text>
      <View style={styles.row}>
        {(
          [
            { sec: 15, label: '15s Blitz' },
            { sec: 25, label: '25s Classic' },
            { sec: 40, label: '40s Chill' },
          ] as const
        ).map((t) => {
          const active = s.turnSeconds === t.sec;
          return (
            <Pressable
              key={t.sec}
              style={[styles.chip, active && styles.chipActive]}
              onPress={() => {
                triggerHaptic('light');
                onUpdate({ turnSeconds: t.sec });
              }}
            >
              <Text style={[styles.chipText, active && styles.chipTextActive]}>
                {t.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <View style={styles.toggleRow}>
        <View style={{ flex: 1 }}>
          <Text style={styles.toggleText}>Stack +2 &amp; +4 Draw Cards</Text>
          <Text style={styles.toggleSub}>Pass the pain onto the next player!</Text>
        </View>
        <Switch
          value={s.stackDrawCards}
          onValueChange={(v) => onUpdate({ stackDrawCards: v })}
          trackColor={{ false: colors.surfaceSecondary, true: colors.error }}
        />
      </View>

      <View style={styles.toggleRow}>
        <View style={{ flex: 1 }}>
          <Text style={styles.toggleText}>7-0 Hand Swap Rule</Text>
          <Text style={styles.toggleSub}>
            Play 7 to swap hands with anyone; play 0 to rotate all hands!
          </Text>
        </View>
        <Switch
          value={s.sevenZeroRule}
          onValueChange={(v) => onUpdate({ sevenZeroRule: v })}
          trackColor={{ false: colors.surfaceSecondary, true: colors.error }}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    backgroundColor: '#15151B',
    borderRadius: 14,
    padding: 13,
    borderWidth: 1.5,
    borderColor: 'rgba(225, 45, 57, 0.42)',
    gap: 10,
  },
  header: { color: '#FF6B75', fontSize: 13.5, fontWeight: '900' },
  label: {
    color: colors.textMuted,
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 1,
    marginBottom: -4,
  },
  row: { flexDirection: 'row', gap: 6 },
  chip: {
    flex: 1,
    paddingVertical: 8,
    paddingHorizontal: 6,
    borderRadius: 9,
    backgroundColor: '#19191F',
    borderWidth: 1.5,
    borderColor: colors.border,
    alignItems: 'center',
  },
  chipActive: {
    borderColor: '#E12D39',
    backgroundColor: 'rgba(225,45,57,0.20)',
  },
  chipText: { color: colors.textSecondary, fontSize: 11.5, fontWeight: '800' },
  chipTextActive: { color: '#FF858D', fontWeight: '900' },
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  toggleText: { color: colors.text, fontSize: 12.5, fontWeight: '800' },
  toggleSub: { color: colors.textMuted, fontSize: 11, marginTop: 1 },
});
