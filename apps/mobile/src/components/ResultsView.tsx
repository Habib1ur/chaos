import React, { useEffect, useState } from 'react';
import { Share, StyleSheet, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import type { GameResultSummary } from '@chaos/shared';
import { AvatarBadge } from './AvatarBadge';
import { ArcadeButton, ArcadeCard } from './arcade/ArcadeUI';
import { ChaosReceiptModal } from './room/ChaosReceiptModal';
import { colors } from '../theme/colors';
import { getChaosSocket } from '../lib/socket';
import { chaosSound } from '../lib/sound';

interface ResultsViewProps {
  results: GameResultSummary;
  isHost: boolean;
  myPlayerId: string | null;
}

export function ResultsView({ results, isHost, myPlayerId }: ResultsViewProps) {
  const socket = getChaosSocket();
  const [receiptOpen, setReceiptOpen] = useState(false);
  const [pendingAction, setPendingAction] = useState<'play-again' | 'lobby' | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const handlePlayAgain = () => {
    if (pendingAction) return;
    setActionError(null);
    setPendingAction('play-again');
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      setPendingAction(null);
    }, 6000);
    socket.emit('game:start', (res) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      setPendingAction(null);
      if (res && !res.ok && res.error) setActionError(res.error);
    });
  };

  const handleReturnLobby = () => {
    if (pendingAction) return;
    setActionError(null);
    setPendingAction('lobby');
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      setPendingAction(null);
    }, 6000);
    socket.emit('game:return-lobby', (res) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      setPendingAction(null);
      if (res && !res.ok && res.error) setActionError(res.error);
    });
  };

  useEffect(() => {
    const timer = setTimeout(() => {
      chaosSound.clap();
    }, 220);
    return () => clearTimeout(timer);
  }, []);

  const first = results.rankings[0];
  const second = results.rankings[1];
  const third = results.rankings[2];
  const rest = results.rankings.slice(3);

  const shareSummary = async () => {
    const text = [
      `🎉 CHAOS — ${results.gameName} Results`,
      ...results.rankings.map(
        (r) =>
          `#${r.rank} ${r.nickname} — ${r.score} pts${r.badge ? ` (${r.badge})` : ''}`
      ),
      'Play together on CHAOS! https://chaos.habib.ninja',
    ].join('\n');
    await Share.share({ message: text }).catch(() => {});
  };

  return (
    <View>
      <View style={styles.container}>
        <ArcadeCard accentBorder="rgba(197,243,106,0.35)" style={styles.heroCard}>
          <View style={styles.trophyCircle}>
            <Ionicons name="trophy" size={28} color={colors.orange} />
          </View>
          <Text style={styles.kicker}>MATCH COMPLETE</Text>
          <Text style={styles.title}>{results.gameName} Podium</Text>
        </ArcadeCard>

        {/* Top 3 Arcade Podium (#2, #1, #3 visual layout) */}
        <View style={styles.podiumRow}>
          {second && (
            <View style={[styles.podiumCard, styles.podiumSecond]}>
              <Text style={[styles.podiumRank, { color: colors.purple }]}>#2</Text>
              <AvatarBadge avatarId={second.avatarId} size="md" />
              <Text style={styles.podiumName} numberOfLines={1}>
                {second.nickname}
              </Text>
              <Text style={styles.podiumPts}>{second.score} pts</Text>
            </View>
          )}

          {first && (
            <View style={[styles.podiumCard, styles.podiumFirst]}>
              <Ionicons name="ribbon" size={20} color={colors.warning} style={{ marginBottom: -2 }} />
              <Text style={[styles.podiumRank, { color: colors.orange }]}>#1</Text>
              <AvatarBadge avatarId={first.avatarId} size="lg" />
              <Text style={[styles.podiumName, { fontSize: 15 }]} numberOfLines={1}>
                {first.nickname}
              </Text>
              {first.badge ? (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3 }}>
                  <Ionicons name="medal" size={11} color={colors.purple} />
                  <Text style={styles.podiumBadge} numberOfLines={1}>
                    {first.badge}
                  </Text>
                </View>
              ) : null}
              <Text style={[styles.podiumPts, { color: colors.lime }]}>
                {first.score} pts
              </Text>
            </View>
          )}

          {third && (
            <View style={[styles.podiumCard, styles.podiumThird]}>
              <Text style={[styles.podiumRank, { color: colors.lime }]}>#3</Text>
              <AvatarBadge avatarId={third.avatarId} size="md" />
              <Text style={styles.podiumName} numberOfLines={1}>
                {third.nickname}
              </Text>
              <Text style={styles.podiumPts}>{third.score} pts</Text>
            </View>
          )}
        </View>

        {/* Remaining Rankings (#4+) */}
        {rest.length > 0 && (
          <ArcadeCard style={{ gap: 8 }}>
            <Text style={styles.sectionTitle}>FULL STANDINGS</Text>
            {rest.map((entry) => {
              const isMe = entry.playerId === myPlayerId;
              return (
                <View key={entry.playerId} style={[styles.row, isMe && styles.rowMe]}>
                  <Text style={styles.rank}>#{entry.rank}</Text>
                  <AvatarBadge avatarId={entry.avatarId} size="sm" />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.playerName}>
                      {entry.nickname} {isMe ? '(You)' : ''}
                    </Text>
                    {entry.badge ? (
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3, marginTop: 2 }}>
                        <Ionicons name="medal" size={11} color={colors.purple} />
                        <Text style={[styles.badgeText, { marginTop: 0 }]}>{entry.badge}</Text>
                      </View>
                    ) : null}
                  </View>
                  <Text style={styles.score}>{entry.score} pts</Text>
                </View>
              );
            })}
          </ArcadeCard>
        )}

        {/* Match Highlights */}
        {results.highlights.length > 0 && (
          <ArcadeCard style={{ gap: 9 }}>
            <Text style={styles.sectionTitle}>MATCH HIGHLIGHTS</Text>
            {results.highlights.map((h, idx) => (
              <View key={idx} style={styles.highlightCard}>
                <Text style={styles.highlightTitle}>{h.title}</Text>
                <Text style={styles.highlightDesc}>{h.description}</Text>
              </View>
            ))}
          </ArcadeCard>
        )}

        {/* Chaos Receipt & Share Row */}
        <View style={styles.btnRow}>
          <ArcadeButton
            label="Chaos Receipt"
            variant="purple"
            size="sm"
            style={{ flex: 1 }}
            icon={<Ionicons name="receipt" size={15} color="#101014" />}
            onPress={() => setReceiptOpen(true)}
          />
          <ArcadeButton
            label="Share Text"
            variant="secondary"
            size="sm"
            style={{ flex: 1 }}
            icon={<Ionicons name="share-social" size={15} color={colors.text} />}
            onPress={shareSummary}
          />
        </View>

        {actionError ? (
          <Text style={styles.actionErrorText}>{actionError}</Text>
        ) : null}

        {/* Host Next Match Controls */}
        {isHost ? (
          <View style={styles.btnRow}>
            <ArcadeButton
              label={pendingAction === 'play-again' ? 'Starting…' : 'Play Again'}
              loading={pendingAction === 'play-again'}
              disabled={pendingAction !== null}
              style={{ flex: 1 }}
              onPress={handlePlayAgain}
            />
            <ArcadeButton
              label={pendingAction === 'lobby' ? 'Returning…' : 'Switch Game / Lobby'}
              variant="secondary"
              loading={pendingAction === 'lobby'}
              disabled={pendingAction !== null}
              style={{ flex: 1 }}
              onPress={handleReturnLobby}
            />
          </View>
        ) : (
          <Text style={styles.waitNote}>
            Waiting for host to start another match or switch games…
          </Text>
        )}
      </View>

      <ChaosReceiptModal
        open={receiptOpen}
        onClose={() => setReceiptOpen(false)}
        results={results}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { padding: 15, gap: 14, paddingBottom: 34 },
  heroCard: { alignItems: 'center', gap: 5, paddingVertical: 18 },
  trophyCircle: {
    width: 56,
    height: 56,
    borderRadius: 16,
    backgroundColor: 'rgba(255,101,72,0.16)',
    borderWidth: 1.5,
    borderColor: colors.orange,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  kicker: { color: colors.lime, fontSize: 11, fontWeight: '900', letterSpacing: 1.4 },
  title: { color: colors.text, fontSize: 22, fontWeight: '900' },
  podiumRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'center',
    gap: 8,
  },
  podiumCard: {
    flex: 1,
    backgroundColor: '#19191F',
    borderRadius: 16,
    padding: 11,
    alignItems: 'center',
    gap: 5,
    borderWidth: 2,
    borderBottomWidth: 5,
    borderBottomColor: '#09090C',
  },
  podiumFirst: {
    borderColor: colors.orange,
    paddingVertical: 16,
    backgroundColor: 'rgba(255,101,72,0.10)',
  },
  podiumSecond: {
    borderColor: colors.purple,
  },
  podiumThird: {
    borderColor: colors.lime,
  },
  crownIcon: { fontSize: 20, marginBottom: -4 },
  podiumRank: { fontSize: 13, fontWeight: '900' },
  podiumName: { color: colors.text, fontSize: 13, fontWeight: '900' },
  podiumBadge: { color: colors.purple, fontSize: 10, fontWeight: '800' },
  podiumPts: { color: colors.textSecondary, fontSize: 12.5, fontWeight: '900' },
  sectionTitle: {
    color: colors.textMuted,
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 1.1,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 10,
    borderRadius: 12,
    backgroundColor: '#15151B',
  },
  rowMe: { borderWidth: 1.5, borderColor: colors.orange },
  rank: { color: colors.orange, fontWeight: '900', fontSize: 14, width: 28 },
  playerName: { color: colors.text, fontWeight: '800', fontSize: 14 },
  badgeText: { color: colors.purple, fontSize: 11, fontWeight: '800', marginTop: 2 },
  score: { color: colors.lime, fontWeight: '900', fontSize: 14 },
  highlightCard: {
    padding: 11,
    borderRadius: 12,
    backgroundColor: '#15151B',
    borderWidth: 1,
    borderColor: colors.border,
  },
  highlightTitle: { color: colors.orange, fontWeight: '900', fontSize: 13 },
  highlightDesc: { color: colors.text, fontSize: 13, marginTop: 2 },
  btnRow: { flexDirection: 'row', gap: 10 },
  actionErrorText: { color: colors.error, fontSize: 12.5, fontWeight: '800', textAlign: 'center' },
  waitNote: { color: colors.textSecondary, textAlign: 'center', fontSize: 13 },
});
