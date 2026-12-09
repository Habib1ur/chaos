import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { ArcadeButton, ArcadeCard } from '../components/arcade/ArcadeUI';
import { colors } from '../theme/colors';

const GUIDES = [
  {
    emoji: '🔥',
    accent: colors.orange,
    title: 'Classic Truth or Dare',
    steps: [
      'The server randomly selects one player each round.',
      'That player chooses Truth (+10 pts) or Dare (+15 pts).',
      'Players can submit custom prompts or import from their saved Custom Deck.',
      'Complete the challenge for points, or use a Skip/Pass anytime.',
    ],
  },
  {
    emoji: '👑',
    accent: colors.purple,
    title: "King's Truth or Dare",
    steps: [
      'Every player seals a secret Coup Dare and receives a shuffled mystery number.',
      'The server crowns one random King who writes solo or joint decrees without knowing player names.',
      'Tasks appear first before players and joint partners are unmasked dramatically.',
      'At the end of the round, a surprise Coup Dare strikes the King!',
    ],
  },
  {
    emoji: '🎭',
    accent: colors.lime,
    title: 'Who Said That? (Anonymous)',
    steps: [
      'Everyone (or everyone except the Spotlight player) submits anonymous statements.',
      'The server shuffles all submissions so timing never leaks authorship.',
      'Everyone votes with live tactile voting balls and speed multipliers.',
      'Earn detective points for fast correct guesses, or bonus points if you fool the room!',
    ],
  },
  {
    emoji: '🕵️‍♂️',
    accent: colors.orange,
    title: 'Imposter (3–12 Players)',
    steps: [
      'Innocents share one secret word; the Imposter sees only the category and must bluff.',
      'Players take turns dropping 1-word clues before debating and voting out a suspect.',
      'If caught, the final Imposter gets one redemption shot to guess the secret word!',
    ],
  },
  {
    emoji: '🃏',
    accent: colors.error,
    title: 'UNO (2–10 Players)',
    steps: [
      'Match the top discard by color or symbol, or drop a Wild / +4.',
      'Optional house rules include +2/+4 draw stacking and 7-0 hand swaps.',
      'Yell UNO! when dropping to 1 card—or rivals can Catch you for a +2 penalty!',
    ],
  },
  {
    emoji: '🎲',
    accent: '#22C55E',
    title: 'Ludo (2–4 Players)',
    steps: [
      'Roll a 6 to deploy a token from your home yard onto your colored start square.',
      'Earn a bonus roll for rolling a 6, capturing a rival token, or reaching Home.',
      'Colored start squares and ★ star squares are safe zones where no captures happen.',
    ],
  },
  {
    emoji: '🎨',
    accent: '#38BDF8',
    title: 'Doodl (Draw & Guess)',
    steps: [
      'Each turn, one artist picks from 3 secret words (or writes a custom word) and sketches live.',
      'Guessers race to type the answer—close guesses trigger a private hint!',
      'Faster guesses earn higher points, and the artist earns +25 per correct guess.',
    ],
  },
];

export default function HowToPlayScreen() {
  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <View>
        <Text style={styles.kicker}>GAME MANUAL</Text>
        <Text style={styles.title}>How to Play CHAOS</Text>
        <Text style={styles.sub}>
          Every game runs inside a shared real-time room. Switch games anytime from the lobby or results podium without losing your party!
        </Text>
      </View>

      {GUIDES.map((g) => (
        <ArcadeCard key={g.title} style={{ gap: 10 }}>
          <View style={styles.cardHeader}>
            <Text style={{ fontSize: 22 }}>{g.emoji}</Text>
            <Text style={[styles.cardTitle, { color: g.accent }]}>{g.title}</Text>
          </View>
          <View style={{ gap: 6 }}>
            {g.steps.map((s, idx) => (
              <Text key={idx} style={styles.stepText}>
                • {s}
              </Text>
            ))}
          </View>
        </ArcadeCard>
      ))}

      <ArcadeCard accentBorder={colors.lime} style={styles.safetyCard}>
        <Ionicons name="shield-checkmark" size={24} color={colors.lime} />
        <View style={{ flex: 1 }}>
          <Text style={styles.safetyTitle}>Safety &amp; Consent</Text>
          <Text style={styles.stepText}>
            You can always skip, pass, or report inappropriate submissions. Anonymous mode hides authors from other players in the room while keeping moderation checks active.
          </Text>
        </View>
      </ArcadeCard>

      <View style={{ flexDirection: 'row', gap: 10 }}>
        <ArcadeButton
          label="Create a Room"
          style={{ flex: 1 }}
          onPress={() => router.push('/room/create')}
        />
        <ArcadeButton
          label="Browse Games"
          variant="secondary"
          style={{ flex: 1 }}
          onPress={() => router.push('/(tabs)/games')}
        />
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 15, gap: 14, paddingBottom: 36 },
  kicker: { color: colors.orange, fontSize: 10.5, fontWeight: '900', letterSpacing: 1.3 },
  title: { color: colors.text, fontSize: 25, fontWeight: '900', marginTop: 2 },
  sub: { color: colors.textSecondary, fontSize: 13.5, lineHeight: 19, marginTop: 3 },
  cardHeader: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  cardTitle: { fontSize: 17.5, fontWeight: '900' },
  stepText: { color: colors.textSecondary, fontSize: 13, lineHeight: 19 },
  safetyCard: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  safetyTitle: { color: colors.text, fontSize: 16, fontWeight: '900', marginBottom: 3 },
});
