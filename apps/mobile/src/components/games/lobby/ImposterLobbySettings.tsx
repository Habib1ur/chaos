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
  IMPOSTER_CATEGORIES,
  type ImposterSettings,
} from '@chaos/shared';
import { ArcadeButton } from '../../arcade/ArcadeUI';
import { getChaosSocket } from '../../../lib/socket';
import { colors } from '../../../theme/colors';
import { triggerHaptic } from '../../../lib/feedback';

const DEFAULT_IMPOSTER: ImposterSettings = {
  mode: 'classic',
  clueMode: 'text',
  imposterCount: 'auto',
  clueRounds: 2,
  clueDurationSeconds: 30,
  discussionDurationSeconds: 60,
  votingDurationSeconds: 30,
  category: 'all',
  difficulty: 'mixed',
  anonymousVoting: true,
  revealEliminatedRole: true,
  finalImposterGuess: true,
  customWords: [],
};

export function ImposterLobbySettings({
  settings,
  playerCount,
}: {
  settings?: ImposterSettings;
  playerCount: number;
}) {
  const s = { ...DEFAULT_IMPOSTER, ...(settings ?? {}) };
  const [customDraft, setCustomDraft] = useState((s.customWords ?? []).join(', '));
  const socket = getChaosSocket();

  const update = (patch: Partial<ImposterSettings>) => {
    triggerHaptic('light');
    socket.emit('room:settings:update', { imposterSettings: patch });
  };

  const recommended = playerCount <= 6 ? 1 : 2;

  return (
    <View style={styles.wrap}>
      <Text style={styles.header}>
        🕵️‍♂️ Imposter Settings (Recommended: {recommended} Imposter)
      </Text>

      <Text style={styles.label}>CLUE DELIVERY</Text>
      <View style={styles.row}>
        {(
          [
            { id: 'text', label: '✍️ Typed Clues' },
            { id: 'voice', label: '🎤 Spoken Clues' },
          ] as const
        ).map((m) => {
          const active = s.clueMode === m.id;
          return (
            <Pressable
              key={m.id}
              style={[styles.chip, active && styles.chipActive]}
              onPress={() => update({ clueMode: m.id })}
            >
              <Text style={[styles.chipText, active && styles.chipTextActive]}>
                {m.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <Text style={styles.label}>IMPOSTERS</Text>
      <View style={styles.row}>
        {(['auto', 1, 2, 3] as const).map((cnt) => {
          const active = s.imposterCount === cnt;
          return (
            <Pressable
              key={String(cnt)}
              style={[styles.chip, active && styles.chipActive]}
              onPress={() => update({ imposterCount: cnt })}
            >
              <Text style={[styles.chipText, active && styles.chipTextActive]}>
                {cnt === 'auto' ? 'Auto' : String(cnt)}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <Text style={styles.label}>CLUE ROUNDS</Text>
      <View style={styles.row}>
        {([1, 2, 3] as const).map((r) => {
          const active = s.clueRounds === r;
          return (
            <Pressable
              key={r}
              style={[styles.chip, active && styles.chipActive]}
              onPress={() => update({ clueRounds: r })}
            >
              <Text style={[styles.chipText, active && styles.chipTextActive]}>
                {r} {r === 1 ? 'Round' : 'Rounds'}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <Text style={styles.label}>WORD CATEGORY</Text>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: 6 }}
      >
        <Pressable
          style={[styles.catChip, s.category === 'all' && styles.chipActive]}
          onPress={() => update({ category: 'all' })}
        >
          <Text
            style={[styles.chipText, s.category === 'all' && styles.chipTextActive]}
          >
            🌐 All Packs
          </Text>
        </Pressable>
        <Pressable
          style={[styles.catChip, s.category === 'custom' && styles.chipActive]}
          onPress={() => update({ category: 'custom' })}
        >
          <Text
            style={[styles.chipText, s.category === 'custom' && styles.chipTextActive]}
          >
            ✨ Custom Words
          </Text>
        </Pressable>
        {IMPOSTER_CATEGORIES.map((cat) => {
          const active = s.category === cat.id;
          return (
            <Pressable
              key={cat.id}
              style={[styles.catChip, active && styles.chipActive]}
              onPress={() => update({ category: cat.id })}
            >
              <Text style={[styles.chipText, active && styles.chipTextActive]}>
                {cat.emoji} {cat.label}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>

      {s.category === 'custom' && (
        <View style={{ gap: 8 }}>
          <TextInput
            value={customDraft}
            onChangeText={setCustomDraft}
            placeholder="Comma-separated words (e.g. Biryani, Rickshaw, Coxs Bazar)"
            placeholderTextColor={colors.textMuted}
            multiline
            style={styles.input}
          />
          <ArcadeButton
            label="Save Custom Words"
            size="sm"
            variant="purple"
            onPress={() => {
              const words = customDraft
                .split(',')
                .map((w) => w.trim())
                .filter(Boolean)
                .slice(0, 100);
              update({ customWords: words });
            }}
          />
        </View>
      )}

      <Text style={styles.label}>DIFFICULTY</Text>
      <View style={styles.row}>
        {(['mixed', 'easy', 'medium', 'hard'] as const).map((d) => {
          const active = s.difficulty === d;
          return (
            <Pressable
              key={d}
              style={[styles.chip, active && styles.chipActive]}
              onPress={() => update({ difficulty: d })}
            >
              <Text style={[styles.chipText, active && styles.chipTextActive]}>
                {d}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <View style={styles.toggleRow}>
        <Text style={styles.toggleText}>Anonymous Voting</Text>
        <Switch
          value={s.anonymousVoting}
          onValueChange={(val) => update({ anonymousVoting: val })}
          trackColor={{ false: colors.surfaceSecondary, true: colors.orange }}
        />
      </View>
      <View style={styles.toggleRow}>
        <Text style={styles.toggleText}>Reveal Eliminated Role</Text>
        <Switch
          value={s.revealEliminatedRole}
          onValueChange={(val) => update({ revealEliminatedRole: val })}
          trackColor={{ false: colors.surfaceSecondary, true: colors.orange }}
        />
      </View>
      <View style={styles.toggleRow}>
        <Text style={styles.toggleText}>Caught Imposter Final Word Guess</Text>
        <Switch
          value={s.finalImposterGuess}
          onValueChange={(val) => update({ finalImposterGuess: val })}
          trackColor={{ false: colors.surfaceSecondary, true: colors.orange }}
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
    borderColor: 'rgba(255,101,72,0.35)',
    gap: 10,
  },
  header: { color: colors.orange, fontSize: 13.5, fontWeight: '900' },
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
  catChip: {
    paddingVertical: 8,
    paddingHorizontal: 11,
    borderRadius: 9,
    backgroundColor: '#19191F',
    borderWidth: 1.5,
    borderColor: colors.border,
  },
  chipActive: {
    borderColor: colors.orange,
    backgroundColor: 'rgba(255,101,72,0.18)',
  },
  chipText: {
    color: colors.textSecondary,
    fontSize: 11.5,
    fontWeight: '800',
    textTransform: 'capitalize',
  },
  chipTextActive: { color: colors.orange, fontWeight: '900' },
  input: {
    backgroundColor: '#101014',
    color: colors.text,
    padding: 10,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: colors.border,
    minHeight: 54,
    fontSize: 13,
  },
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  toggleText: { color: colors.text, fontSize: 12.5, fontWeight: '800' },
});
