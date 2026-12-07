import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import { GAME_CATALOG, type GameCatalogCategory } from '@chaos/shared';
import { colors } from '../../theme/colors';
import { triggerHaptic } from '../../lib/feedback';

const FILTERS: Array<{ id: 'all' | GameCatalogCategory; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'featured', label: 'Featured' },
  { id: 'party', label: 'Party' },
  { id: 'social', label: 'Social' },
  { id: 'voting', label: 'Voting' },
  { id: 'truth-dare', label: 'Truth/Dare' },
  { id: 'anonymous', label: 'Anonymous' },
  { id: 'quick', label: 'Quick' },
];

export default function GamesLibraryScreen() {
  const [selectedCategory, setSelectedCategory] = useState<'all' | GameCatalogCategory>('all');
  const [search, setSearch] = useState('');

  const filtered = GAME_CATALOG.filter((g) => {
    const matchesCat =
      selectedCategory === 'all' || g.categories.includes(selectedCategory);
    const q = search.trim().toLowerCase();
    const matchesSearch =
      !q ||
      g.name.toLowerCase().includes(q) ||
      g.tagline.toLowerCase().includes(q) ||
      g.description.toLowerCase().includes(q);
    return matchesCat && matchesSearch;
  });

  return (
    <View style={styles.screen}>
      <View style={styles.topControls}>
        <TextInput
          value={search}
          onChangeText={setSearch}
          placeholder="Search 15 party games…"
          placeholderTextColor={colors.textMuted}
          style={styles.searchInput}
        />
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filterRow}
        >
          {FILTERS.map((f) => {
            const active = selectedCategory === f.id;
            return (
              <Pressable
                key={f.id}
                style={[styles.filterChip, active && styles.filterChipActive]}
                onPress={() => {
                  triggerHaptic('light');
                  setSelectedCategory(f.id);
                }}
              >
                <Text style={[styles.filterText, active && styles.filterTextActive]}>
                  {f.label}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      <ScrollView contentContainerStyle={styles.list}>
        {filtered.map((game) => (
          <View key={game.id} style={styles.card}>
            <View style={styles.cardHeader}>
              <Text style={styles.title}>{game.name}</Text>
              {game.badge ? (
                <View style={styles.badge}>
                  <Text style={styles.badgeText}>{game.badge}</Text>
                </View>
              ) : null}
            </View>
            <Text style={styles.tagline}>{game.tagline}</Text>
            <Text style={styles.desc}>{game.description}</Text>

            <View style={styles.footer}>
              <Text style={styles.meta}>
                👥 {game.minPlayers}–{game.maxPlayers} players • ⏱ {game.estimatedMinutes}
              </Text>
              <Pressable
                style={styles.hostBtn}
                onPress={() => {
                  triggerHaptic('medium');
                  router.push({ pathname: '/room/create', params: { game: game.id } });
                }}
              >
                <Text style={styles.hostBtnText}>Host Room</Text>
              </Pressable>
            </View>
          </View>
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  topControls: {
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 8,
    gap: 10,
    backgroundColor: colors.bgSecondary,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  searchInput: {
    backgroundColor: colors.surface,
    color: colors.text,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    fontSize: 14,
  },
  filterRow: {
    gap: 8,
    paddingVertical: 2,
  },
  filterChip: {
    paddingHorizontal: 13,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  filterChipActive: {
    backgroundColor: colors.orange,
    borderColor: colors.orange,
  },
  filterText: {
    color: colors.textSecondary,
    fontSize: 12,
    fontWeight: '700',
  },
  filterTextActive: {
    color: '#fff',
    fontWeight: '800',
  },
  list: {
    padding: 16,
    gap: 12,
    paddingBottom: 32,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 8,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  title: {
    color: colors.text,
    fontSize: 18,
    fontWeight: '900',
    flex: 1,
  },
  badge: {
    backgroundColor: 'rgba(197, 243, 106, 0.14)',
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 999,
  },
  badgeText: {
    color: colors.lime,
    fontSize: 11,
    fontWeight: '800',
  },
  tagline: {
    color: colors.orange,
    fontSize: 13,
    fontWeight: '700',
  },
  desc: {
    color: colors.textSecondary,
    fontSize: 13,
    lineHeight: 18,
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 6,
    gap: 10,
  },
  meta: {
    color: colors.textMuted,
    fontSize: 12,
    fontWeight: '700',
    flex: 1,
  },
  hostBtn: {
    backgroundColor: colors.orange,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 10,
  },
  hostBtnText: {
    color: '#fff',
    fontWeight: '800',
    fontSize: 13,
  },
});
