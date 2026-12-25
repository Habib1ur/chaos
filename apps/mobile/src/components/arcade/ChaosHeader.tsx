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
import { router } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { GAME_CATALOG } from '@chaos/shared';
import { ChaosLogo } from './ChaosLogo';
import { ArcadeButton } from './ArcadeUI';
import { AvatarBadge } from '../AvatarBadge';
import { useChaosStore } from '../../stores/useChaosStore';
import { colors } from '../../theme/colors';
import { triggerHaptic } from '../../lib/feedback';

export function ChaosHeader() {
  const user = useChaosStore((s) => s.user);
  const [searchOpen, setSearchOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [query, setQuery] = useState('');

  const searchResults = useMemo(() => {
    const q = query.trim().toLowerCase();
    const quickLinks = [
      {
        id: 'create',
        title: 'Create a Room',
        subtitle: 'Start a new private or public lobby',
        route: '/room/create',
        badge: 'Action',
      },
      {
        id: 'join',
        title: 'Join with Code',
        subtitle: 'Enter a 6-character room code',
        route: '/room/join',
        badge: 'Action',
      },
      {
        id: 'decks',
        title: 'Custom Prompt Decks',
        subtitle: 'Build and save your own Truth & Dare prompt packs',
        route: '/decks',
        badge: 'Page',
      },
      {
        id: 'imposter-guide',
        title: 'Imposter Mode Guide',
        subtitle: 'Roles, 14 categories & social deduction tips',
        route: '/imposter-guide',
        badge: 'Guide',
      },
      {
        id: 'how-to-play',
        title: 'How to Play & Manual',
        subtitle: 'Step-by-step rules for CHAOS party games',
        route: '/how-to-play',
        badge: 'Page',
      },
      {
        id: 'leaderboard',
        title: 'Public Rooms & Hall of Fame',
        subtitle: 'Browse open lobbies and collectible achievements',
        route: '/(tabs)/leaderboard',
        badge: 'Page',
      },
    ].filter(
      (item) =>
        !q ||
        item.title.toLowerCase().includes(q) ||
        item.subtitle.toLowerCase().includes(q)
    );

    const games = GAME_CATALOG.filter(
      (g) =>
        !q ||
        g.name.toLowerCase().includes(q) ||
        g.tagline.toLowerCase().includes(q)
    ).map((g) => ({
      id: g.id,
      title: g.name,
      subtitle: g.tagline,
      route: `/room/create?game=${g.id}`,
      badge: g.badge ?? 'Game',
    }));

    return [...quickLinks, ...games].slice(0, 12);
  }, [query]);

  const navigateTo = (path: string) => {
    triggerHaptic('light');
    setSearchOpen(false);
    setMenuOpen(false);
    setQuery('');
    router.push(path as never);
  };

  return (
    <>
      <SafeAreaView edges={['top']} style={styles.safeTop}>
        <View style={styles.header}>
          <Pressable
            onPress={() => navigateTo('/(tabs)')}
            style={styles.logoWrap}
          >
            <ChaosLogo size={34} />
          </Pressable>

          <View style={styles.rightRow}>
            <Pressable
              style={styles.iconBtn}
              onPress={() => {
                triggerHaptic('light');
                setSearchOpen(true);
              }}
            >
              <Ionicons name="search" size={18} color={colors.textSecondary} />
            </Pressable>

            <ArcadeButton
              label="Create"
              size="sm"
              icon={<Ionicons name="add" size={16} color="#101014" />}
              onPress={() => navigateTo('/room/create')}
            />

            <Pressable
              style={styles.iconBtn}
              onPress={() => {
                triggerHaptic('light');
                setMenuOpen(true);
              }}
            >
              <Ionicons name="menu" size={20} color={colors.text} />
            </Pressable>
          </View>
        </View>
      </SafeAreaView>

      {/* Command Search Modal (⌘K parity) */}
      <Modal
        visible={searchOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setSearchOpen(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.searchSheet}>
            <View style={styles.searchInputRow}>
              <Ionicons name="search" size={18} color={colors.textMuted} />
              <TextInput
                autoFocus
                value={query}
                onChangeText={setQuery}
                placeholder={`Search ${GAME_CATALOG.length} games, rooms, decks, guides…`}
                placeholderTextColor={colors.textMuted}
                style={styles.searchInput}
              />
              <Pressable onPress={() => setSearchOpen(false)} hitSlop={8}>
                <Ionicons name="close" size={20} color={colors.textSecondary} />
              </Pressable>
            </View>

            <ScrollView style={{ maxHeight: 380 }} contentContainerStyle={{ padding: 8 }}>
              {searchResults.length === 0 ? (
                <Text style={styles.emptySearch}>Nothing chaotic found.</Text>
              ) : (
                searchResults.map((item) => (
                  <Pressable
                    key={item.id}
                    style={styles.resultRow}
                    onPress={() => navigateTo(item.route)}
                  >
                    <View style={{ flex: 1 }}>
                      <Text style={styles.resultTitle} numberOfLines={1}>
                        {item.title}
                      </Text>
                      <Text style={styles.resultSub} numberOfLines={1}>
                        {item.subtitle}
                      </Text>
                    </View>
                    <View style={styles.resultBadge}>
                      <Text style={styles.resultBadgeText}>{item.badge}</Text>
                    </View>
                    <Ionicons name="arrow-forward" size={15} color={colors.orange} />
                  </Pressable>
                ))
              )}
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* Full Website Navigation Menu Modal */}
      <Modal
        visible={menuOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setMenuOpen(false)}
      >
        <Pressable
          style={styles.modalBackdrop}
          onPress={() => setMenuOpen(false)}
        >
          <Pressable style={styles.menuCard} onPress={() => {}}>
            <View style={styles.menuHeader}>
              <View style={styles.menuProfileRow}>
                <AvatarBadge avatarId={user?.avatarId ?? 'fox'} size="sm" isOnline />
                <View style={{ flex: 1 }}>
                  <Text style={styles.menuUserTitle} numberOfLines={1}>
                    {user?.displayName || user?.nickname || 'Guest Challenger'}
                  </Text>
                  <Text style={styles.menuUserSub}>
                    {user ? (user.isGuest ? 'Guest Session' : `@${user.username}`) : 'Tap Profile to Sign In'}
                  </Text>
                </View>
              </View>
              <Pressable onPress={() => setMenuOpen(false)} hitSlop={8}>
                <Ionicons name="close" size={22} color={colors.textSecondary} />
              </Pressable>
            </View>

            <View style={styles.menuLinks}>
              {[
                { icon: 'flame', label: 'Discover / Home', route: '/(tabs)', tint: colors.orange },
                { icon: 'game-controller', label: `All ${GAME_CATALOG.length} Games`, route: '/(tabs)/games', tint: colors.purple },
                { icon: 'ticket', label: 'Join / Public Rooms', route: '/(tabs)/rooms', tint: colors.lime },
                { icon: 'trophy', label: 'Hall of Fame & Badges', route: '/(tabs)/leaderboard', tint: colors.warning },
                { icon: 'layers', label: 'Custom Prompt Decks', route: '/decks', tint: colors.purple },
                { icon: 'eye-off', label: 'Imposter Showcase', route: '/imposter-guide', tint: colors.orange },
                { icon: 'book', label: 'How to Play & Rules', route: '/how-to-play', tint: colors.lime },
                { icon: 'person-circle', label: 'Profile, Friends & Invites', route: '/(tabs)/profile', tint: colors.cyan },
              ].map((item) => (
                <Pressable
                  key={item.route}
                  style={styles.menuItem}
                  onPress={() => navigateTo(item.route)}
                >
                  <Ionicons name={item.icon as never} size={19} color={item.tint} />
                  <Text style={styles.menuItemText}>{item.label}</Text>
                  <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
                </Pressable>
              ))}
            </View>
          </Pressable>
        </Pressable>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  safeTop: {
    backgroundColor: '#101014',
    borderBottomWidth: 1.5,
    borderBottomColor: 'rgba(255,255,255,0.08)',
  },
  header: {
    height: 60,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  logoWrap: {
    paddingVertical: 4,
  },
  rightRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  iconBtn: {
    width: 39,
    height: 39,
    borderRadius: 11,
    backgroundColor: '#22212A',
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.12)',
    borderBottomWidth: 3.5,
    borderBottomColor: '#0B0B0F',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.72)',
    justifyContent: 'flex-start',
    paddingTop: 64,
    paddingHorizontal: 14,
  },
  searchSheet: {
    backgroundColor: '#19191F',
    borderRadius: 18,
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.12)',
    borderBottomWidth: 6,
    borderBottomColor: '#09090C',
    overflow: 'hidden',
  },
  searchInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  searchInput: {
    flex: 1,
    color: colors.text,
    fontSize: 14.5,
    fontWeight: '700',
  },
  emptySearch: {
    color: colors.textMuted,
    textAlign: 'center',
    paddingVertical: 24,
    fontSize: 13,
  },
  resultRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 11,
    borderRadius: 11,
  },
  resultTitle: {
    color: colors.text,
    fontSize: 14,
    fontWeight: '800',
  },
  resultSub: {
    color: colors.textSecondary,
    fontSize: 12,
    marginTop: 1,
  },
  resultBadge: {
    backgroundColor: '#101014',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: colors.border,
  },
  resultBadgeText: {
    color: colors.textSecondary,
    fontSize: 10.5,
    fontWeight: '800',
  },
  menuCard: {
    backgroundColor: '#19191F',
    borderRadius: 20,
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.12)',
    borderBottomWidth: 6,
    borderBottomColor: '#09090C',
    padding: 16,
    gap: 14,
  },
  menuHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  menuProfileRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  menuUserTitle: {
    color: colors.text,
    fontSize: 15,
    fontWeight: '900',
  },
  menuUserSub: {
    color: colors.textSecondary,
    fontSize: 11.5,
  },
  menuLinks: {
    gap: 4,
  },
  menuItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 11,
    paddingHorizontal: 10,
    borderRadius: 12,
    backgroundColor: '#15151B',
  },
  menuItemText: {
    flex: 1,
    color: colors.text,
    fontSize: 14,
    fontWeight: '800',
  },
});
