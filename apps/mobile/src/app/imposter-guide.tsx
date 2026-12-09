import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { IMPOSTER_CATEGORIES } from '@chaos/shared';
import { ArcadeBadge, ArcadeButton, ArcadeCard } from '../components/arcade/ArcadeUI';
import { GameArtwork } from '../components/arcade/GameArtwork';
import { colors } from '../theme/colors';

const STEPS = [
  {
    step: '01 · SECRET ROLES',
    title: 'Peek Your Card',
    desc: 'Innocents see the secret word. Imposters see only the category and must bluff to survive.',
  },
  {
    step: '02 · CLUE ROUNDS',
    title: 'Drop One Clue',
    desc: 'Take turns giving a 1-word clue—clear enough for allies, subtle enough to hide from the Imposter.',
  },
  {
    step: '03 · DISCUSS & VOTE',
    title: 'Catch the Liar',
    desc: 'Debate suspicious clues in chat, then cast your secret vote to eject the Imposter.',
  },
  {
    step: '04 · FINAL GUESS',
    title: 'Last-Second Twist',
    desc: 'If the last Imposter is caught, they get one shot to guess the secret word and steal the win!',
  },
];

export default function ImposterGuideScreen() {
  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <ArcadeCard noPadding>
        <GameArtwork gameId="imposter" height={156} />
        <View style={styles.heroBody}>
          <View style={styles.metaRow}>
            <ArcadeBadge
              label="Social Deduction"
              color={colors.orange}
              bg="rgba(255,101,72,0.18)"
            />
            <Text style={styles.metaText}>👥 3–12 players · Best with 5–8</Text>
          </View>
          <Text style={styles.title}>IMPOSTER</Text>
          <Text style={styles.tagline}>
            Everyone knows something. Someone knows nothing.
          </Text>
          <Text style={styles.desc}>
            Every innocent player gets the exact same secret word—except the Imposter. Drop clever 1-word clues, spot who&apos;s faking it, vote them out, and survive their final guess!
          </Text>

          <View style={{ flexDirection: 'row', gap: 10, marginTop: 4 }}>
            <ArcadeButton
              label="Host Imposter"
              icon={<Ionicons name="flame" size={16} color="#101014" />}
              style={{ flex: 1 }}
              onPress={() =>
                router.push({ pathname: '/room/create', params: { game: 'imposter' } })
              }
            />
            <ArcadeButton
              label="Join Code"
              variant="secondary"
              style={{ flex: 1 }}
              onPress={() => router.push('/room/join')}
            />
          </View>
        </View>
      </ArcadeCard>

      <Text style={styles.secTitle}>How to Play</Text>
      <View style={styles.stepsGrid}>
        {STEPS.map((s) => (
          <ArcadeCard key={s.step} style={styles.stepCard}>
            <Text style={styles.stepKicker}>{s.step}</Text>
            <Text style={styles.stepTitle}>{s.title}</Text>
            <Text style={styles.stepDesc}>{s.desc}</Text>
          </ArcadeCard>
        ))}
      </View>

      <ArcadeCard style={{ gap: 10 }}>
        <Text style={styles.secTitleSmall}>
          14 Curated Word Categories + Custom Packs
        </Text>
        <View style={styles.catWrap}>
          {IMPOSTER_CATEGORIES.map((c) => (
            <View key={c.id} style={styles.catChip}>
              <Text style={styles.catText}>
                {c.emoji} {c.label}
              </Text>
            </View>
          ))}
        </View>
      </ArcadeCard>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 15, gap: 14, paddingBottom: 36 },
  heroBody: { padding: 16, gap: 9 },
  metaRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  metaText: { color: colors.textMuted, fontSize: 12, fontWeight: '800' },
  title: { color: colors.text, fontSize: 26, fontWeight: '900' },
  tagline: { color: colors.lime, fontSize: 15, fontWeight: '800' },
  desc: { color: colors.textSecondary, fontSize: 13.5, lineHeight: 19 },
  secTitle: { color: colors.text, fontSize: 20, fontWeight: '900', marginTop: 4 },
  secTitleSmall: { color: colors.text, fontSize: 16.5, fontWeight: '900' },
  stepsGrid: { gap: 10 },
  stepCard: { gap: 5, padding: 14 },
  stepKicker: { color: colors.purple, fontSize: 10.5, fontWeight: '900', letterSpacing: 1 },
  stepTitle: { color: colors.text, fontSize: 16, fontWeight: '900' },
  stepDesc: { color: colors.textSecondary, fontSize: 12.5, lineHeight: 18 },
  catWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  catChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 9,
    backgroundColor: '#15151B',
    borderWidth: 1,
    borderColor: colors.border,
  },
  catText: { color: colors.textSecondary, fontSize: 12, fontWeight: '700' },
});
