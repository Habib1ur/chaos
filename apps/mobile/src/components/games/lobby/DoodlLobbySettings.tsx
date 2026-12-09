import React, { useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  DOODL_LANGUAGES,
  DOODL_WORD_CATEGORIES,
  type DoodlSettings,
  type DoodlWordCategory,
} from '@chaos/shared';
import { ArcadeButton } from '../../arcade/ArcadeUI';
import { colors } from '../../../theme/colors';
import { triggerHaptic } from '../../../lib/feedback';

const DEFAULTS: DoodlSettings = {
  language: 'en',
  categories: ['random'],
  rounds: 3,
  drawTime: 80,
  hintsCount: 2,
  customWords: [],
  useCustomWordsOnly: false,
  allowCustomPlayerWord: true,
};

export function DoodlLobbySettings({
  settings,
  onUpdate,
}: {
  settings?: DoodlSettings;
  onUpdate: (partial: Partial<DoodlSettings>) => void;
}) {
  const s = { ...DEFAULTS, ...(settings ?? {}) };
  const [customText, setCustomText] = useState((s.customWords ?? []).join(', '));

  const toggleCategory = (cat: DoodlWordCategory) => {
    triggerHaptic('light');
    if (cat === 'random') {
      onUpdate({ categories: ['random'] });
      return;
    }
    const withoutRandom = s.categories.filter((c) => c !== 'random');
    const exists = withoutRandom.includes(cat);
    const next = exists
      ? withoutRandom.filter((c) => c !== cat)
      : [...withoutRandom, cat];
    onUpdate({ categories: next.length > 0 ? next : ['random'] });
  };

  return (
    <View style={styles.wrap}>
      <Text style={styles.header}>🎨 Doodl Studio Settings</Text>

      <Text style={styles.label}>WORD LANGUAGE</Text>
      <View style={styles.row}>
        {DOODL_LANGUAGES.map((lang) => {
          const active = s.language === lang.id;
          return (
            <Pressable
              key={lang.id}
              style={[styles.chip, active && styles.chipActive]}
              onPress={() => {
                triggerHaptic('light');
                onUpdate({ language: lang.id });
              }}
            >
              <Text style={[styles.chipText, active && styles.chipTextActive]}>
                {lang.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <Text style={styles.label}>ROUNDS</Text>
      <View style={styles.row}>
        {[1, 2, 3, 5, 8].map((r) => {
          const active = s.rounds === r;
          return (
            <Pressable
              key={r}
              style={[styles.chip, active && styles.chipActive]}
              onPress={() => onUpdate({ rounds: r })}
            >
              <Text style={[styles.chipText, active && styles.chipTextActive]}>
                {r}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <Text style={styles.label}>DRAW TIME</Text>
      <View style={styles.row}>
        {[0, 45, 60, 80, 120].map((sec) => {
          const active = s.drawTime === sec;
          return (
            <Pressable
              key={sec}
              style={[styles.chip, active && styles.chipActive]}
              onPress={() => onUpdate({ drawTime: sec })}
            >
              <Text style={[styles.chipText, active && styles.chipTextActive]}>
                {sec === 0 ? 'Off' : `${sec}s`}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <Text style={styles.label}>LETTER HINTS ({s.hintsCount})</Text>
      <View style={styles.row}>
        {[0, 1, 2, 3, 4].map((h) => {
          const active = s.hintsCount === h;
          return (
            <Pressable
              key={h}
              style={[styles.chip, active && styles.chipActive]}
              onPress={() => onUpdate({ hintsCount: h })}
            >
              <Text style={[styles.chipText, active && styles.chipTextActive]}>
                {h}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <Text style={styles.label}>WORD CATEGORIES</Text>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: 6 }}
      >
        {DOODL_WORD_CATEGORIES.map((cat) => {
          const active = s.categories.includes(cat);
          return (
            <Pressable
              key={cat}
              style={[styles.catChip, active && styles.chipActive]}
              onPress={() => toggleCategory(cat)}
            >
              <Text style={[styles.chipText, active && styles.chipTextActive]}>
                {cat}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>

      <View style={styles.toggleRow}>
        <Text style={styles.toggleText}>Artists Can Write Their Own Word</Text>
        <Switch
          value={s.allowCustomPlayerWord}
          onValueChange={(v) => onUpdate({ allowCustomPlayerWord: v })}
          trackColor={{ false: colors.surfaceSecondary, true: '#10B981' }}
        />
      </View>

      <View style={styles.toggleRow}>
        <Text style={styles.toggleText}>Use Custom Word List Only</Text>
        <Switch
          value={s.useCustomWordsOnly}
          onValueChange={(v) => onUpdate({ useCustomWordsOnly: v })}
          trackColor={{ false: colors.surfaceSecondary, true: '#10B981' }}
        />
      </View>

      <View style={{ gap: 7 }}>
        <TextInput
          value={customText}
          onChangeText={setCustomText}
          placeholder="Custom words (comma-separated, e.g. Pikachu, Rickshaw, Pizza)"
          placeholderTextColor={colors.textMuted}
          multiline
          style={styles.input}
        />
        <ArcadeButton
          label="Save Custom Doodl Words"
          size="sm"
          variant="secondary"
          onPress={() => {
            const words = customText
              .split(',')
              .map((w) => w.trim())
              .filter((w) => w.length >= 2)
              .slice(0, 200);
            onUpdate({ customWords: words });
          }}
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
    borderColor: 'rgba(16, 185, 129, 0.38)',
    gap: 10,
  },
  header: { color: '#34D399', fontSize: 13.5, fontWeight: '900' },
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
    borderRadius: 9,
    backgroundColor: '#19191F',
    borderWidth: 1.5,
    borderColor: colors.border,
    alignItems: 'center',
  },
  catChip: {
    paddingVertical: 8,
    paddingHorizontal: 11,
    borderRadius: 9,
    backgroundColor: '#19191F',
    borderWidth: 1.5,
    borderColor: colors.border,
  },
  chipActive: {
    borderColor: '#10B981',
    backgroundColor: 'rgba(16,185,129,0.18)',
  },
  chipText: {
    color: colors.textSecondary,
    fontSize: 11.5,
    fontWeight: '800',
    textTransform: 'capitalize',
  },
  chipTextActive: { color: '#34D399', fontWeight: '900' },
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  toggleText: { color: colors.text, fontSize: 12.5, fontWeight: '800' },
  input: {
    backgroundColor: '#101014',
    color: colors.text,
    padding: 10,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: colors.border,
    minHeight: 50,
    fontSize: 13,
  },
});
