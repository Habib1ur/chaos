import React, { useEffect, useMemo, useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { router } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  GAME_CATALOG,
  type GameCatalogCategory,
  type GameCatalogItem,
} from '@chaos/shared';
import { ChaosHeader } from '../../components/arcade/ChaosHeader';
import { ArcadeBadge, ArcadeButton, ArcadeCard } from '../../components/arcade/ArcadeUI';
import { GameArtwork } from '../../components/arcade/GameArtwork';
import { getStoredItem, setStoredItem } from '../../lib/storage';
import { colors } from '../../theme/colors';
import { triggerHaptic } from '../../lib/feedback';

const FAV_KEY = 'chaos_favorites';

const CATEGORY_TABS: Array<{ id: 'all' | 'favorites' | GameCatalogCategory; label: string }> = [
  { id: 'all', label: 'ALL' },
  { id: 'favorites', label: '❤️ SAVED' },
  { id: 'featured', label: 'FEATURED' },
  { id: 'truth-dare', label: 'TRUTH & DARE' },
  { id: 'anonymous', label: 'ANONYMOUS' },
  { id: 'party', label: 'PARTY' },
  { id: 'voting', label: 'VOTING' },
  { id: 'quick', label: 'QUICK GAMES' },
];

export default function GamesScreen() {
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<'all' | 'favorites' | GameCatalogCategory>('all');
  const [selectedGame, setSelectedGame] = useState<GameCatalogItem | null>(null);
  const [rolling, setRolling] = useState(false);
  const [favorites, setFavorites] = useState<string[]>([]);

  useEffect(() => {
    void getStoredItem(FAV_KEY).then((raw) => {
      if (!raw) return;
      try {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) setFavorites(parsed);
      } catch {
        // ignore
      }
    });
  }, []);

  const toggleFavorite = (id: string) => {
    triggerHaptic('light');
    setFavorites((prev) => {
      const next = prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id];
      void setStoredItem(FAV_KEY, JSON.stringify(next));
      return next;
    });
  };

  const surpriseMe = () => {
    if (rolling) return;
    triggerHaptic('medium');
    setRolling(true);
    setTimeout(() => {
      const pick = GAME_CATALOG[Math.floor(Math.random() * GAME_CATALOG.length)];
      setRolling(false);
      if (pick) setSelectedGame(pick);
    }, 380);
  };

  const filteredGames = useMemo(() => {
    return GAME_CATALOG.filter((g) => {
      const matchesCat =
        category === 'all'
          ? true
          : category === 'favorites'
            ? favorites.includes(g.id)
            : g.categories.includes(category);
      const q = search.trim().toLowerCase();
      const matchesSearch =
        !q ||
        g.name.toLowerCase().includes(q) ||
        g.tagline.toLowerCase().includes(q) ||
        g.description.toLowerCase().includes(q);
      return matchesCat && matchesSearch;
    });
  }, [category, search, favorites]);

  return (
    <View style={styles.screen}>
      <ChaosHeader />

      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.heroRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.kicker}>{GAME_CATALOG.length} GAMES AVAILABLE</Text>
            <Text style={styles.title}>PICK YOUR POISON.</Text>
            <Text style={styles.sub}>
              Find your next favorite way to ruin game night.
            </Text>
          </View>
          <ArcadeButton
            label={rolling ? 'Rolling…' : 'Surprise Me'}
            variant="secondary"
            size="sm"
            icon={<Ionicons name="dice" size={16} color={colors.orange} />}
            onPress={surpriseMe}
          />
        </View>

        {/* Search & Category Tabs */}
        <View style={styles.searchBox}>
          <Ionicons name="search" size={16} color={colors.textMuted} />
          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder="Search games by title or vibe…"
            placeholderTextColor={colors.textMuted}
            style={styles.searchInput}
          />
          {search.length > 0 && (
            <Pressable onPress={() => setSearch('')}>
              <Ionicons name="close-circle" size={17} color={colors.textMuted} />
            </Pressable>
          )}
        </View>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filterRow}
        >
          {CATEGORY_TABS.map((tab) => {
            const active = category === tab.id;
            return (
              <Pressable
                key={tab.id}
                style={[styles.filterChip, active && styles.filterChipActive]}
                onPress={() => {
                  triggerHaptic('light');
                  setCategory(tab.id);
                }}
              >
                <Text style={[styles.filterText, active && styles.filterTextActive]}>
                  {tab.label}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        {/* Games 2-Column Square Grid */}
        {filteredGames.length === 0 ? (
          <ArcadeCard style={{ alignItems: 'center', paddingVertical: 28, gap: 6 }}>
            <Text style={styles.emptyTitle}>Nothing chaotic found.</Text>
            <Text style={styles.emptySub}>
              Try clearing your search or picking another category.
            </Text>
          </ArcadeCard>
        ) : (
          <View style={styles.gamesGrid}>
            {filteredGames.map((game) => {
              const isFav = favorites.includes(game.id);
              return (
                <Pressable
                  key={game.id}
                  style={styles.gameCol}
                  onPress={() => {
                    triggerHaptic('light');
                    setSelectedGame(game);
                  }}
                >
                  <ArcadeCard noPadding style={styles.squareCard}>
                    <View style={styles.artWrap}>
                      <GameArtwork gameId={game.id} compact height={94} />
                      <Pressable
                        onPress={() => toggleFavorite(game.id)}
                        hitSlop={8}
                        style={styles.favOverlayBtn}
                      >
                        <Ionicons
                          name={isFav ? 'heart' : 'heart-outline'}
                          size={15}
                          color={isFav ? colors.error : '#FFFFFF'}
                        />
                      </Pressable>
                    </View>

                    <View style={styles.squareBody}>
                      <View>
                        <Text style={styles.squareName} numberOfLines={1}>
                          {game.name}
                        </Text>
                        <Text style={styles.squareTagline} numberOfLines={1}>
                          {game.tagline}
                        </Text>
                      </View>

                      <View style={styles.squareFooter}>
                        <Text style={styles.squareMeta}>
                          👥 {game.minPlayers}–{game.maxPlayers}
                        </Text>
                        <Pressable
                          style={styles.miniPlayBtn}
                          onPress={() =>
                            router.push({
                              pathname: '/room/create',
                              params: { game: game.id },
                            })
                          }
                        >
                          <Text style={styles.miniPlayText}>Play</Text>
                        </Pressable>
                      </View>
                    </View>
                  </ArcadeCard>
                </Pressable>
              );
            })}
          </View>
        )}
      </ScrollView>

      {/* Game Details Modal (1:1 Website Modal) */}
      <Modal
        visible={Boolean(selectedGame)}
        transparent
        animationType="fade"
        onRequestClose={() => setSelectedGame(null)}
      >
        <Pressable
          style={styles.modalBackdrop}
          onPress={() => setSelectedGame(null)}
        >
          {selectedGame && (
            <Pressable style={styles.modalCard} onPress={() => {}}>
              <GameArtwork gameId={selectedGame.id} height={148} />
              <View style={styles.modalBody}>
                <View style={styles.cardTopRow}>
                  <ArcadeBadge
                    label={selectedGame.badge ?? 'Arcade Mode'}
                    color={colors.lime}
                    bg="rgba(197,243,106,0.14)"
                  />
                  <Pressable onPress={() => setSelectedGame(null)} hitSlop={10}>
                    <Ionicons name="close" size={22} color={colors.textSecondary} />
                  </Pressable>
                </View>

                <Text style={styles.modalTitle}>{selectedGame.name}</Text>
                <Text style={styles.gameTagline}>{selectedGame.tagline}</Text>
                <Text style={styles.modalDesc}>{selectedGame.description}</Text>

                <View style={styles.modalStatsRow}>
                  <View style={styles.statPill}>
                    <Text style={styles.statPillLabel}>PLAYERS</Text>
                    <Text style={styles.statPillVal}>
                      {selectedGame.minPlayers}–{selectedGame.maxPlayers}
                    </Text>
                  </View>
                  <View style={styles.statPill}>
                    <Text style={styles.statPillLabel}>DURATION</Text>
                    <Text style={styles.statPillVal}>{selectedGame.estimatedMinutes}</Text>
                  </View>
                </View>

                {selectedGame.id === 'imposter' && (
                  <ArcadeButton
                    label="View Full Imposter Rules & 14 Word Packs →"
                    variant="secondary"
                    size="sm"
                    fullWidth
                    onPress={() => {
                      setSelectedGame(null);
                      router.push('/imposter-guide');
                    }}
                  />
                )}

                <ArcadeButton
                  label={`Host ${selectedGame.name} Room →`}
                  size="lg"
                  fullWidth
                  onPress={() => {
                    const gid = selectedGame.id;
                    setSelectedGame(null);
                    router.push({ pathname: '/room/create', params: { game: gid } });
                  }}
                />
              </View>
            </Pressable>
          )}
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 15, gap: 14, paddingBottom: 34 },
  heroRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: 10,
  },
  kicker: {
    color: colors.purple,
    fontSize: 10.5,
    fontWeight: '900',
    letterSpacing: 1.3,
  },
  title: {
    color: colors.text,
    fontSize: 25,
    fontWeight: '900',
    marginTop: 2,
  },
  sub: {
    color: colors.textSecondary,
    fontSize: 13,
    marginTop: 2,
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    backgroundColor: '#131318',
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.12)',
    borderRadius: 12,
    paddingHorizontal: 13,
    minHeight: 46,
  },
  searchInput: {
    flex: 1,
    color: colors.text,
    fontSize: 14,
    fontWeight: '700',
  },
  filterRow: { gap: 8, paddingVertical: 2 },
  filterChip: {
    paddingHorizontal: 13,
    paddingVertical: 8,
    borderRadius: 11,
    backgroundColor: '#19191F',
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.10)',
    borderBottomWidth: 3.5,
    borderBottomColor: '#09090C',
  },
  filterChipActive: {
    backgroundColor: colors.orange,
    borderColor: '#FF8A73',
    borderBottomColor: '#B8351E',
  },
  filterText: {
    color: colors.textSecondary,
    fontSize: 11.5,
    fontWeight: '900',
    letterSpacing: 0.7,
  },
  filterTextActive: {
    color: '#101014',
  },
  emptyTitle: { color: colors.text, fontSize: 17, fontWeight: '900' },
  emptySub: { color: colors.textSecondary, fontSize: 13 },
  gamesGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    rowGap: 10,
  },
  gameCol: {
    width: '48.3%',
    aspectRatio: 1,
  },
  squareCard: {
    flex: 1,
    justifyContent: 'space-between',
    overflow: 'hidden',
  },
  artWrap: {
    position: 'relative',
    height: '56%',
    overflow: 'hidden',
  },
  favOverlayBtn: {
    position: 'absolute',
    top: 7,
    right: 7,
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: 'rgba(0,0,0,0.58)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.18)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  squareBody: {
    flex: 1,
    padding: 9,
    justifyContent: 'space-between',
  },
  squareName: {
    color: colors.text,
    fontSize: 13.5,
    fontWeight: '900',
  },
  squareTagline: {
    color: colors.textSecondary,
    fontSize: 10.5,
    marginTop: 1,
  },
  squareFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 4,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.08)',
  },
  squareMeta: {
    color: colors.textMuted,
    fontSize: 10.5,
    fontWeight: '800',
  },
  miniPlayBtn: {
    backgroundColor: colors.orange,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  miniPlayText: {
    color: '#101014',
    fontSize: 10.5,
    fontWeight: '900',
  },
  cardBody: { padding: 15, gap: 7 },
  cardTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  heartBtn: { padding: 4 },
  gameName: { color: colors.text, fontSize: 19, fontWeight: '900' },
  gameTagline: { color: colors.orange, fontSize: 13, fontWeight: '800' },
  gameDesc: { color: colors.textSecondary, fontSize: 13, lineHeight: 18 },
  cardFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 6,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: colors.divider,
  },
  metaGroup: { flexDirection: 'row', gap: 12 },
  metaText: { color: colors.textMuted, fontSize: 12, fontWeight: '800' },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.75)',
    justifyContent: 'center',
    padding: 16,
  },
  modalCard: {
    backgroundColor: '#19191F',
    borderRadius: 20,
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.14)',
    borderBottomWidth: 6,
    borderBottomColor: '#09090C',
    overflow: 'hidden',
  },
  modalBody: { padding: 18, gap: 11 },
  modalTitle: { color: colors.text, fontSize: 23, fontWeight: '900' },
  modalDesc: { color: colors.textSecondary, fontSize: 13.5, lineHeight: 20 },
  modalStatsRow: { flexDirection: 'row', gap: 10 },
  statPill: {
    flex: 1,
    backgroundColor: '#15151B',
    padding: 11,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
  },
  statPillLabel: { color: colors.textMuted, fontSize: 10, fontWeight: '900' },
  statPillVal: { color: colors.lime, fontSize: 15, fontWeight: '900', marginTop: 2 },
});
