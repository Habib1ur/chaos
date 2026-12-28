import React, { useMemo, useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  GAME_CATALOG,
  type GameCatalogItem,
  type GameId,
} from '@chaos/shared';
import { ArcadeButton, ArcadeCard } from '../arcade/ArcadeUI';
import { ART_STYLES, GameArtwork } from '../arcade/GameArtwork';
import { colors } from '../../theme/colors';
import { triggerHaptic } from '../../lib/feedback';

type GameGroupKey = 'party' | 'board' | 'quick';
type InlineTabKey = 'featured' | GameGroupKey;
type ModalTabKey = 'all' | GameGroupKey;

const GAME_GROUP_BY_ID: Record<GameId, GameGroupKey> = {
  // Party & Social (10)
  imposter: 'party',
  doodl: 'party',
  'truth-dare': 'party',
  'kings-game': 'party',
  'who-said-that': 'party',
  'most-likely-to': 'party',
  'never-have-i-ever': 'party',
  'would-you-rather': 'party',
  'hot-takes': 'party',
  'two-truths-lie': 'party',
  // Board & Cards (9)
  uno: 'board',
  ludo: 'board',
  chess: 'board',
  checkers: 'board',
  battleship: 'board',
  'connect-4': 'board',
  'dots-and-boxes': 'board',
  'tic-tac-toe': 'board',
  'memory-match': 'board',
  // Quick & Fun (5)
  'rock-paper-scissors': 'quick',
  hangman: 'quick',
  'quick-quiz': 'quick',
  'random-wheel': 'quick',
  'custom-polls': 'quick',
};

const GROUP_LABELS: Record<GameGroupKey, string> = {
  party: 'Party & Social',
  board: 'Board & Cards',
  quick: 'Quick & Fun',
};

function getSquadFit(game: GameCatalogItem, playerCount: number) {
  if (playerCount < game.minPlayers) {
    return { ok: false, label: `Need ${game.minPlayers}+` };
  }
  if (playerCount > game.maxPlayers) {
    return { ok: false, label: `Max ${game.maxPlayers}p` };
  }
  return { ok: true, label: 'Ready' };
}

interface LobbyGameSwitcherProps {
  selectedGame: GameId;
  playerCount: number;
  onSelect: (gameId: GameId) => void;
}

export function LobbyGameSwitcher({
  selectedGame,
  playerCount,
  onSelect,
}: LobbyGameSwitcherProps) {
  const [inlineTab, setInlineTab] = useState<InlineTabKey>('featured');
  const [browseOpen, setBrowseOpen] = useState(false);
  const [modalTab, setModalTab] = useState<ModalTabKey>('all');
  const [query, setQuery] = useState('');
  const [fitsOnly, setFitsOnly] = useState(false);

  const selectedMeta = useMemo(
    () => GAME_CATALOG.find((g) => g.id === selectedGame) ?? GAME_CATALOG[0]!,
    [selectedGame]
  );

  const counts = useMemo(() => {
    const res = { all: GAME_CATALOG.length, featured: 0, party: 0, board: 0, quick: 0, fits: 0 };
    for (const g of GAME_CATALOG) {
      if (g.featured) res.featured += 1;
      res[GAME_GROUP_BY_ID[g.id]] += 1;
      if (playerCount >= g.minPlayers && playerCount <= g.maxPlayers) res.fits += 1;
    }
    return res;
  }, [playerCount]);

  const inlineGames = useMemo(() => {
    const list = GAME_CATALOG.filter((g) =>
      inlineTab === 'featured' ? g.featured : GAME_GROUP_BY_ID[g.id] === inlineTab
    );
    // Keep currently selected game first when viewing its tab so host always sees it
    const activeIdx = list.findIndex((g) => g.id === selectedGame);
    if (activeIdx > 0) {
      const [item] = list.splice(activeIdx, 1);
      if (item) list.unshift(item);
    }
    return list;
  }, [inlineTab, selectedGame]);

  const modalGames = useMemo(() => {
    const q = query.trim().toLowerCase();
    return GAME_CATALOG.filter((g) => {
      if (modalTab !== 'all' && GAME_GROUP_BY_ID[g.id] !== modalTab) return false;
      if (fitsOnly && (playerCount < g.minPlayers || playerCount > g.maxPlayers)) return false;
      if (!q) return true;
      return (
        g.name.toLowerCase().includes(q) ||
        g.tagline.toLowerCase().includes(q) ||
        GROUP_LABELS[GAME_GROUP_BY_ID[g.id]].toLowerCase().includes(q)
      );
    });
  }, [modalTab, query, fitsOnly, playerCount]);

  const handlePick = (gameId: GameId, closeModal = false) => {
    triggerHaptic('medium');
    onSelect(gameId);
    if (closeModal) setBrowseOpen(false);
  };

  const resetFilters = () => {
    setQuery('');
    setModalTab('all');
    setFitsOnly(false);
  };

  const selectedArt = ART_STYLES[selectedGame];

  return (
    <>
      <ArcadeCard style={styles.card}>
        {/* Header Row */}
        <View style={styles.headerRow}>
          <View style={styles.headerLeft}>
            <Text style={styles.kicker}>SWITCH GAME</Text>
            <View style={styles.activeTitleRow}>
              <Ionicons
                name={selectedArt?.icon ?? 'game-controller'}
                size={20}
                color={selectedArt?.accent ?? colors.orange}
              />
              <Text style={styles.activeTitle} numberOfLines={1}>
                {selectedMeta.name}
              </Text>
            </View>
          </View>

          <Pressable
            style={styles.browseBtn}
            onPress={() => {
              triggerHaptic('light');
              setBrowseOpen(true);
            }}
          >
            <Ionicons name="grid-outline" size={14} color={colors.lime} />
            <Text style={styles.browseBtnText}>Browse All ({GAME_CATALOG.length})</Text>
          </Pressable>
        </View>

        {/* Inline Category Tabs */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.tabRow}
        >
          {(
            [
              { key: 'featured', label: `Featured (${counts.featured})` },
              { key: 'party', label: `Party (${counts.party})` },
              { key: 'board', label: `Board (${counts.board})` },
              { key: 'quick', label: `Quick (${counts.quick})` },
            ] as const
          ).map((t) => {
            const active = inlineTab === t.key;
            return (
              <Pressable
                key={t.key}
                style={[styles.catTab, active && styles.catTabActive]}
                onPress={() => {
                  triggerHaptic('light');
                  setInlineTab(t.key);
                }}
              >
                <Text style={[styles.catTabText, active && styles.catTabTextActive]}>
                  {t.label}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        {/* Horizontal Mini-Cartridge Carousel */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.carouselRow}
        >
          {inlineGames.map((g) => {
            const active = g.id === selectedGame;
            const fit = getSquadFit(g, playerCount);
            return (
              <Pressable
                key={g.id}
                style={[styles.miniCard, active && styles.miniCardActive]}
                onPress={() => handlePick(g.id)}
              >
                <View style={styles.miniArtWrap}>
                  <GameArtwork gameId={g.id} compact height={66} />
                  {active && (
                    <View style={styles.lockedBadge}>
                      <Text style={styles.lockedBadgeText}>LOCKED IN</Text>
                    </View>
                  )}
                </View>

                <View style={styles.miniBody}>
                  <Text style={styles.miniName} numberOfLines={1}>
                    {g.name}
                  </Text>
                  <View style={styles.miniMetaRow}>
                    <Text style={styles.miniRange}>
                      {g.minPlayers}–{g.maxPlayers}p
                    </Text>
                    <View
                      style={[
                        styles.fitPill,
                        fit.ok ? styles.fitPillOk : styles.fitPillWarn,
                      ]}
                    >
                      <Text
                        style={[
                          styles.fitPillText,
                          fit.ok ? styles.fitPillTextOk : styles.fitPillTextWarn,
                        ]}
                      >
                        {fit.label}
                      </Text>
                    </View>
                  </View>
                </View>
              </Pressable>
            );
          })}
        </ScrollView>
      </ArcadeCard>

      {/* Full-Screen Browse All Games Modal */}
      <Modal
        visible={browseOpen}
        animationType="slide"
        onRequestClose={() => setBrowseOpen(false)}
      >
        <SafeAreaView style={styles.modalScreen} edges={['top', 'bottom']}>
          {/* Modal Header */}
          <View style={styles.modalHeader}>
            <View style={styles.modalTitleGroup}>
              <Text style={styles.modalTitle}>Choose a Game</Text>
              <View style={styles.squadPill}>
                <Ionicons name="people" size={12} color={colors.lime} />
                <Text style={styles.squadPillText}>{playerCount} in lobby</Text>
              </View>
            </View>
            <Pressable
              style={styles.closeBtn}
              onPress={() => setBrowseOpen(false)}
              accessibilityLabel="Close game picker"
            >
              <Ionicons name="close" size={20} color={colors.text} />
            </Pressable>
          </View>

          {/* Search Bar */}
          <View style={styles.searchWrap}>
            <Ionicons name="search" size={16} color={colors.textMuted} />
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder={`Search ${GAME_CATALOG.length} games…`}
              placeholderTextColor={colors.textMuted}
              autoCapitalize="none"
              autoCorrect={false}
              style={styles.searchInput}
            />
            {query.length > 0 && (
              <Pressable onPress={() => setQuery('')} hitSlop={8}>
                <Ionicons name="close-circle" size={18} color={colors.textMuted} />
              </Pressable>
            )}
          </View>

          {/* Category + Fits Squad Filter Chips */}
          <View style={styles.modalFilterWrap}>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.modalFilterRow}
            >
              {(
                [
                  { key: 'all', label: `All (${counts.all})` },
                  { key: 'party', label: `Party & Social (${counts.party})` },
                  { key: 'board', label: `Board & Cards (${counts.board})` },
                  { key: 'quick', label: `Quick & Fun (${counts.quick})` },
                ] as const
              ).map((t) => {
                const active = modalTab === t.key;
                return (
                  <Pressable
                    key={t.key}
                    style={[styles.filterChip, active && styles.filterChipActive]}
                    onPress={() => {
                      triggerHaptic('light');
                      setModalTab(t.key);
                    }}
                  >
                    <Text
                      style={[
                        styles.filterChipText,
                        active && styles.filterChipTextActive,
                      ]}
                    >
                      {t.label}
                    </Text>
                  </Pressable>
                );
              })}

              <Pressable
                style={[styles.filterChip, fitsOnly && styles.fitsChipActive]}
                onPress={() => {
                  triggerHaptic('light');
                  setFitsOnly((v) => !v);
                }}
              >
                <Ionicons
                  name={fitsOnly ? 'checkmark-circle' : 'people-outline'}
                  size={13}
                  color={fitsOnly ? '#101014' : colors.lime}
                />
                <Text
                  style={[
                    styles.filterChipText,
                    fitsOnly ? styles.filterChipTextActive : { color: colors.lime },
                  ]}
                >
                  Fits Squad ({counts.fits})
                </Text>
              </Pressable>
            </ScrollView>
          </View>

          {/* 2-Column Cartridge Grid */}
          <ScrollView
            contentContainerStyle={styles.gridScroll}
            keyboardShouldPersistTaps="handled"
          >
            {modalGames.length === 0 ? (
              <ArcadeCard style={styles.emptyCard}>
                <Ionicons name="game-controller-outline" size={32} color={colors.textMuted} />
                <Text style={styles.emptyTitle}>No matching games</Text>
                <Text style={styles.emptyDesc}>
                  Try another search term or turn off the squad filter.
                </Text>
                <ArcadeButton
                  label="Reset Filters"
                  variant="secondary"
                  size="sm"
                  onPress={resetFilters}
                />
              </ArcadeCard>
            ) : (
              <View style={styles.grid}>
                {modalGames.map((g) => {
                  const active = g.id === selectedGame;
                  const fit = getSquadFit(g, playerCount);
                  return (
                    <Pressable
                      key={g.id}
                      style={[styles.gridCard, active && styles.gridCardActive]}
                      onPress={() => handlePick(g.id, true)}
                    >
                      <View style={styles.miniArtWrap}>
                        <GameArtwork gameId={g.id} compact height={76} />
                        {active && (
                          <View style={styles.lockedBadge}>
                            <Text style={styles.lockedBadgeText}>ACTIVE</Text>
                          </View>
                        )}
                        <View
                          style={[
                            styles.cornerFitBadge,
                            fit.ok ? styles.fitPillOk : styles.fitPillWarn,
                          ]}
                        >
                          <Text
                            style={[
                              styles.fitPillText,
                              fit.ok ? styles.fitPillTextOk : styles.fitPillTextWarn,
                            ]}
                          >
                            {fit.label}
                          </Text>
                        </View>
                      </View>
                      <View style={styles.gridBody}>
                        <Text style={styles.gridName} numberOfLines={1}>
                          {g.name}
                        </Text>
                        <Text style={styles.gridTagline} numberOfLines={1}>
                          {g.tagline}
                        </Text>
                        <Text style={styles.gridMeta} numberOfLines={1}>
                          {g.minPlayers}–{g.maxPlayers}p • {g.estimatedMinutes}
                        </Text>
                      </View>
                    </Pressable>
                  );
                })}
              </View>
            )}
          </ScrollView>
        </SafeAreaView>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: 11,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  headerLeft: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  kicker: {
    color: colors.orange,
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 1.3,
  },
  activeTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  activeEmoji: {
    fontSize: 16,
  },
  activeTitle: {
    color: colors.text,
    fontSize: 16,
    fontWeight: '900',
    flexShrink: 1,
  },
  browseBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 10,
    backgroundColor: 'rgba(197, 243, 106, 0.12)',
    borderWidth: 1.5,
    borderColor: 'rgba(197, 243, 106, 0.42)',
  },
  browseBtnText: {
    color: colors.lime,
    fontSize: 11.5,
    fontWeight: '900',
  },
  tabRow: {
    gap: 7,
  },
  catTab: {
    paddingHorizontal: 12,
    paddingVertical: 6.5,
    borderRadius: 9,
    backgroundColor: '#15151B',
    borderWidth: 1.5,
    borderColor: colors.border,
  },
  catTabActive: {
    backgroundColor: 'rgba(255, 101, 72, 0.18)',
    borderColor: colors.orange,
  },
  catTabText: {
    color: colors.textSecondary,
    fontSize: 11.5,
    fontWeight: '800',
  },
  catTabTextActive: {
    color: colors.orange,
    fontWeight: '900',
  },
  carouselRow: {
    gap: 10,
    paddingTop: 2,
  },
  miniCard: {
    width: 146,
    borderRadius: 13,
    overflow: 'hidden',
    backgroundColor: '#15151B',
    borderWidth: 2,
    borderColor: colors.border,
  },
  miniCardActive: {
    borderColor: colors.orange,
    backgroundColor: '#1E1B24',
  },
  miniArtWrap: {
    position: 'relative',
  },
  lockedBadge: {
    position: 'absolute',
    top: 6,
    left: 6,
    backgroundColor: colors.orange,
    paddingHorizontal: 6,
    paddingVertical: 2.5,
    borderRadius: 5,
  },
  lockedBadgeText: {
    color: '#101014',
    fontSize: 8.5,
    fontWeight: '900',
    letterSpacing: 0.6,
  },
  cornerFitBadge: {
    position: 'absolute',
    top: 6,
    right: 6,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 5,
    borderWidth: 1,
  },
  miniBody: {
    padding: 8.5,
    gap: 5,
  },
  miniName: {
    color: colors.text,
    fontSize: 12.5,
    fontWeight: '900',
  },
  miniMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 4,
  },
  miniRange: {
    color: colors.textMuted,
    fontSize: 10.5,
    fontWeight: '800',
  },
  fitPill: {
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    borderRadius: 5,
    borderWidth: 1,
  },
  fitPillOk: {
    backgroundColor: 'rgba(16, 185, 129, 0.2)',
    borderColor: 'rgba(197, 243, 106, 0.45)',
  },
  fitPillWarn: {
    backgroundColor: 'rgba(244, 189, 104, 0.2)',
    borderColor: 'rgba(244, 189, 104, 0.5)',
  },
  fitPillText: {
    fontSize: 9.5,
    fontWeight: '900',
  },
  fitPillTextOk: {
    color: colors.lime,
  },
  fitPillTextWarn: {
    color: colors.warning,
  },
  // Modal styles
  modalScreen: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 15,
    paddingTop: 12,
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  modalTitleGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
  },
  modalTitle: {
    color: colors.text,
    fontSize: 20,
    fontWeight: '900',
  },
  squadPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(197, 243, 106, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(197, 243, 106, 0.4)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  squadPillText: {
    color: colors.lime,
    fontSize: 11,
    fontWeight: '900',
  },
  closeBtn: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: '#22212A',
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: 15,
    marginTop: 12,
    paddingHorizontal: 12,
    height: 44,
    borderRadius: 12,
    backgroundColor: '#19191F',
    borderWidth: 1.5,
    borderColor: colors.border,
  },
  searchInput: {
    flex: 1,
    color: colors.text,
    fontSize: 14,
    fontWeight: '600',
  },
  modalFilterWrap: {
    paddingVertical: 11,
  },
  modalFilterRow: {
    paddingHorizontal: 15,
    gap: 7,
  },
  filterChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: '#19191F',
    borderWidth: 1.5,
    borderColor: colors.border,
  },
  filterChipActive: {
    backgroundColor: colors.orange,
    borderColor: '#FF8A73',
  },
  fitsChipActive: {
    backgroundColor: colors.lime,
    borderColor: colors.lime,
  },
  filterChipText: {
    color: colors.textSecondary,
    fontSize: 12,
    fontWeight: '800',
  },
  filterChipTextActive: {
    color: '#101014',
    fontWeight: '900',
  },
  gridScroll: {
    paddingHorizontal: 15,
    paddingBottom: 28,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    rowGap: 11,
  },
  gridCard: {
    width: '48.4%',
    borderRadius: 14,
    overflow: 'hidden',
    backgroundColor: '#19191F',
    borderWidth: 2,
    borderColor: colors.border,
  },
  gridCardActive: {
    borderColor: colors.orange,
    backgroundColor: '#221C27',
  },
  gridBody: {
    padding: 9.5,
    gap: 2.5,
  },
  gridName: {
    color: colors.text,
    fontSize: 13.5,
    fontWeight: '900',
  },
  gridTagline: {
    color: colors.textSecondary,
    fontSize: 11,
  },
  gridMeta: {
    color: colors.textMuted,
    fontSize: 10.5,
    fontWeight: '800',
    marginTop: 2,
  },
  emptyCard: {
    alignItems: 'center',
    gap: 9,
    paddingVertical: 28,
    marginTop: 12,
  },
  emptyTitle: {
    color: colors.text,
    fontSize: 16,
    fontWeight: '900',
  },
  emptyDesc: {
    color: colors.textSecondary,
    fontSize: 12.5,
    textAlign: 'center',
  },
});
