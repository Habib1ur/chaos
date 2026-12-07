import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { GameResultSummary } from '@chaos/shared';
import { AvatarBadge } from './AvatarBadge';
import { colors } from '../theme/colors';
import { getChaosSocket } from '../lib/socket';
import { triggerHaptic } from '../lib/feedback';

interface ResultsViewProps {
  results: GameResultSummary;
  isHost: boolean;
  myPlayerId: string | null;
}

export function ResultsView({ results, isHost, myPlayerId }: ResultsViewProps) {
  const socket = getChaosSocket();

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <View style={styles.heroCard}>
        <Text style={styles.kicker}>FINAL STANDINGS</Text>
        <Text style={styles.title}>🏆 {results.gameName}</Text>
        {results.rankings[0] && (
          <View style={styles.winnerBox}>
            <AvatarBadge avatarId={results.rankings[0].avatarId} size="lg" />
            <Text style={styles.winnerName}>👑 {results.rankings[0].nickname}</Text>
            <Text style={styles.winnerScore}>{results.rankings[0].score} pts</Text>
          </View>
        )}
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Leaderboard</Text>
        {results.rankings.map((entry) => {
          const isMe = entry.playerId === myPlayerId;
          return (
            <View key={entry.playerId} style={[styles.row, isMe && styles.rowMe]}>
              <Text style={styles.rank}>#{entry.rank}</Text>
              <AvatarBadge avatarId={entry.avatarId} size="sm" />
              <View style={{ flex: 1 }}>
                <Text style={styles.playerName}>
                  {entry.nickname} {isMe ? '(You)' : ''}
                </Text>
                {entry.badge ? <Text style={styles.badgeText}>{entry.badge}</Text> : null}
              </View>
              <Text style={styles.score}>{entry.score} pts</Text>
            </View>
          );
        })}
      </View>

      {results.highlights.length > 0 && (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Match Highlights</Text>
          {results.highlights.map((h, idx) => (
            <View key={idx} style={styles.highlightCard}>
              <Text style={styles.highlightTitle}>{h.title}</Text>
              <Text style={styles.highlightDesc}>{h.description}</Text>
            </View>
          ))}
        </View>
      )}

      {isHost ? (
        <View style={styles.actions}>
          <Pressable
            style={styles.primaryBtn}
            onPress={() => {
              triggerHaptic('medium');
              socket.emit('game:return-lobby');
            }}
          >
            <Text style={styles.primaryBtnText}>Return to Lobby</Text>
          </Pressable>
          <Pressable
            style={styles.secondaryBtn}
            onPress={() => {
              triggerHaptic('medium');
              socket.emit('game:start');
            }}
          >
            <Text style={styles.secondaryBtnText}>Play Again</Text>
          </Pressable>
        </View>
      ) : (
        <Text style={styles.waitNote}>Waiting for host to start next match or return to lobby…</Text>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    padding: 16,
    gap: 16,
    paddingBottom: 36,
  },
  heroCard: {
    backgroundColor: colors.surface,
    borderRadius: 18,
    padding: 20,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.border,
  },
  kicker: {
    color: colors.orange,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1.4,
  },
  title: {
    color: colors.text,
    fontSize: 22,
    fontWeight: '900',
    marginTop: 4,
  },
  winnerBox: {
    alignItems: 'center',
    marginTop: 16,
    gap: 6,
  },
  winnerName: {
    color: colors.lime,
    fontSize: 19,
    fontWeight: '900',
  },
  winnerScore: {
    color: colors.textSecondary,
    fontSize: 14,
    fontWeight: '700',
  },
  section: {
    backgroundColor: colors.surface,
    borderRadius: 16,
    padding: 14,
    gap: 10,
    borderWidth: 1,
    borderColor: colors.border,
  },
  sectionTitle: {
    color: colors.textSecondary,
    fontSize: 12,
    fontWeight: '800',
    textTransform: 'uppercase',
    letterSpacing: 1,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 10,
    borderRadius: 12,
    backgroundColor: colors.surfaceSecondary,
  },
  rowMe: {
    borderWidth: 1,
    borderColor: colors.orange,
  },
  rank: {
    color: colors.orange,
    fontWeight: '900',
    fontSize: 15,
    width: 28,
  },
  playerName: {
    color: colors.text,
    fontWeight: '700',
    fontSize: 14,
  },
  badgeText: {
    color: colors.purple,
    fontSize: 11,
    fontWeight: '700',
    marginTop: 2,
  },
  score: {
    color: colors.lime,
    fontWeight: '800',
    fontSize: 14,
  },
  highlightCard: {
    padding: 10,
    borderRadius: 12,
    backgroundColor: colors.surfaceSecondary,
  },
  highlightTitle: {
    color: colors.orange,
    fontWeight: '800',
    fontSize: 13,
  },
  highlightDesc: {
    color: colors.text,
    fontSize: 13,
    marginTop: 2,
  },
  actions: {
    flexDirection: 'row',
    gap: 10,
  },
  primaryBtn: {
    flex: 1,
    backgroundColor: colors.orange,
    paddingVertical: 14,
    borderRadius: 12,
    alignItems: 'center',
  },
  primaryBtnText: {
    color: '#fff',
    fontWeight: '800',
    fontSize: 15,
  },
  secondaryBtn: {
    flex: 1,
    backgroundColor: colors.surfaceSecondary,
    paddingVertical: 14,
    borderRadius: 12,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.border,
  },
  secondaryBtnText: {
    color: colors.text,
    fontWeight: '800',
    fontSize: 15,
  },
  waitNote: {
    color: colors.textSecondary,
    textAlign: 'center',
    fontSize: 13,
  },
});
