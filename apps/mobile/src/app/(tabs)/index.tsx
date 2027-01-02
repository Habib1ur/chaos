import React, { useRef, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { router } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { GAME_CATALOG } from '@chaos/shared';
import { ChaosHeader } from '../../components/arcade/ChaosHeader';
import { ArcadeBadge, ArcadeButton, ArcadeCard } from '../../components/arcade/ArcadeUI';
import { HeroArtwork } from '../../components/arcade/HeroArtwork';
import { GameArtwork } from '../../components/arcade/GameArtwork';
import { useChaosStore } from '../../stores/useChaosStore';
import { warmUpChaosServer } from '../../lib/socket';
import { colors } from '../../theme/colors';
import { triggerHaptic } from '../../lib/feedback';
import { useKeyboardOffset } from '../../hooks/useKeyboardOffset';

export default function HomeScreen() {
  const activeRoom = useChaosStore((s) => s.room);
  const resumableRoom = useChaosStore((s) => s.resumableRoom);
  const bannerRoom = activeRoom
    ? { code: activeRoom.code, name: activeRoom.name }
    : resumableRoom;
  const [quickCode, setQuickCode] = useState('');
  const [quickError, setQuickError] = useState<string | null>(null);
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const {
    containerRef: kbContainerRef,
    offset: kbOffset,
    onContainerLayout: onKbLayout,
    onScroll: onKbScroll,
  } = useKeyboardOffset({ extraPadding: 14, scrollRef });

  React.useEffect(() => {
    warmUpChaosServer();
  }, []);

  const featured = GAME_CATALOG.filter((g) => g.featured);
  const signatureGame =
    GAME_CATALOG.find((g) => g.id === 'kings-game') ?? featured[0];
  const spotlightList = featured
    .filter((g) => g.id !== signatureGame?.id)
    .slice(0, 3);
  const featuredIds = new Set(
    [signatureGame?.id, ...spotlightList.map((g) => g.id)].filter(Boolean)
  );
  const cabinetGames = GAME_CATALOG.filter((g) => !featuredIds.has(g.id)).slice(0, 8);

  const handleQuickJoin = () => {
    const cleaned = quickCode.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (cleaned.length < 4) {
      setQuickError('Enter a valid 4–10 character room code.');
      triggerHaptic('light');
      return;
    }
    setQuickError(null);
    router.push({ pathname: '/room/join', params: { code: cleaned } });
  };

  return (
    <View ref={kbContainerRef} style={styles.screen} onLayout={onKbLayout}>
      <ChaosHeader />

      <View style={{ flex: 1, paddingBottom: kbOffset }}>
      <ScrollView
        ref={scrollRef}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        onScroll={onKbScroll}
        scrollEventThrottle={16}
      >
        {/* Active Room Return Banner */}
        {bannerRoom && (
          <Pressable
            style={styles.activeBanner}
            onPress={() => {
              triggerHaptic('medium');
              router.push(`/room/${bannerRoom.code}`);
            }}
          >
            <View style={{ flex: 1 }}>
              <Text style={styles.activeKicker}>⚡ LIVE PARTY IN PROGRESS</Text>
              <Text style={styles.activeTitle}>
                {bannerRoom.name} • #{bannerRoom.code}
              </Text>
            </View>
            <ArcadeButton
              label="Rejoin →"
              variant="purple"
              size="sm"
              onPress={() => router.push(`/room/${bannerRoom.code}`)}
            />
          </Pressable>
        )}

        {/* Hero Stage (1:1 Website Hero) */}
        <View style={styles.heroSection}>
          <View style={styles.heroPill}>
            <Ionicons name="sparkles" size={13} color={colors.purple} />
            <Text style={styles.heroPillText}>
              THE INTERNET&apos;S MESSIEST GAME NIGHT
            </Text>
          </View>

          <Text style={styles.heroTitle}>
            FRIENDS. SECRETS.{'\n'}
            <Text style={styles.heroTitleAccent}>ZERO CHILL.</Text>
          </Text>

          <Text style={styles.heroSub}>
            Create a private room, drop the invite code in group chat, and play{' '}
            {GAME_CATALOG.length} real-time party, board, card &amp; drawing games—pure chaos.
          </Text>

          <View style={styles.heroCtaRow}>
            <ArcadeButton
              label="START PARTY ROOM"
              size="lg"
              style={{ flex: 1 }}
              icon={<Ionicons name="flame" size={18} color="#101014" />}
              onPress={() => router.push('/room/create')}
            />
          </View>
          <ArcadeButton
            label={`BROWSE ALL ${GAME_CATALOG.length} GAMES`}
            variant="secondary"
            fullWidth
            rightIcon={<Ionicons name="arrow-forward" size={16} color={colors.lime} />}
            onPress={() => router.push('/(tabs)/games')}
          />

          <HeroArtwork />
        </View>

        {/* Arcade Ticket Booth (QuickRoomAccess parity) */}
        <ArcadeCard accentBorder="rgba(155, 114, 255, 0.42)" style={styles.ticketCard}>
          <View style={styles.ticketTop}>
            <View style={styles.ticketIconBox}>
              <Ionicons name="ticket" size={22} color="#101014" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.ticketKicker}>ARCADE TICKET BOOTH</Text>
              <Text style={styles.ticketTitle}>
                Got a Room Code? Jump Straight In.
              </Text>
            </View>
          </View>

          <View style={styles.ticketFormRow}>
            <TextInput
              value={quickCode}
              onChangeText={(t) => {
                setQuickError(null);
                setQuickCode(t.toUpperCase());
              }}
              placeholder="CODE: X7K9P2"
              placeholderTextColor={colors.textMuted}
              autoCapitalize="characters"
              maxLength={10}
              style={styles.ticketInput}
            />
            <ArcadeButton
              label="Join Game"
              variant="secondary"
              rightIcon={<Ionicons name="arrow-forward" size={15} color={colors.lime} />}
              onPress={handleQuickJoin}
            />
          </View>
          {quickError ? <Text style={styles.errorText}>{quickError}</Text> : null}
        </ArcadeCard>

        {/* Featured Lineup — PICK YOUR POISON */}
        <View style={styles.sectionHeaderRow}>
          <View>
            <Text style={styles.sectionKicker}>FEATURED LINEUP</Text>
            <Text style={styles.sectionTitle}>PICK YOUR POISON.</Text>
          </View>
          <Pressable onPress={() => router.push('/(tabs)/games')}>
            <Text style={styles.limeLink}>All {GAME_CATALOG.length} Modes →</Text>
          </Pressable>
        </View>

        {/* Signature Mode Showcase Card */}
        {signatureGame && (
          <Pressable
            onPress={() => {
              triggerHaptic('light');
              router.push({ pathname: '/room/create', params: { game: signatureGame.id } });
            }}
          >
            <ArcadeCard noPadding accentBorder="rgba(155, 114, 255, 0.45)">
              <GameArtwork gameId={signatureGame.id} height={152} />
              <View style={styles.sigBody}>
                <View style={styles.sigMetaRow}>
                  <ArcadeBadge label="👑 Signature Mode" color={colors.purple} />
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                    <Ionicons name="people" size={13} color={colors.textMuted} />
                    <Text style={styles.playersMeta}>
                      {signatureGame.minPlayers}–{signatureGame.maxPlayers} players
                    </Text>
                  </View>
                </View>
                <Text style={styles.sigTitle}>{signatureGame.name}</Text>
                <Text style={styles.sigDesc}>{signatureGame.description}</Text>

                <View style={styles.sigFooter}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                    <Ionicons name="time-outline" size={13} color={colors.textMuted} />
                    <Text style={styles.playersMeta}>{signatureGame.estimatedMinutes}</Text>
                  </View>
                  <ArcadeButton
                    label="Play Now →"
                    size="sm"
                    onPress={() =>
                      router.push({
                        pathname: '/room/create',
                        params: { game: signatureGame.id },
                      })
                    }
                  />
                </View>
              </View>
            </ArcadeCard>
          </Pressable>
        )}

        {/* 3 Spotlight Cartridges */}
        <View style={{ gap: 11 }}>
          {spotlightList.map((g, idx) => (
            <Pressable
              key={g.id}
              onPress={() => {
                triggerHaptic('light');
                router.push({ pathname: '/room/create', params: { game: g.id } });
              }}
            >
              <ArcadeCard style={styles.spotRow}>
                <View
                  style={[
                    styles.spotEmojiBox,
                    {
                      backgroundColor:
                        idx === 0
                          ? 'rgba(255,101,72,0.16)'
                          : idx === 1
                            ? 'rgba(155,114,255,0.16)'
                            : 'rgba(197,243,106,0.16)',
                    },
                  ]}
                >
                  <Text style={{ fontSize: 24 }}>
                    {g.id === 'imposter'
                      ? '🕵️‍♂️'
                      : g.id === 'truth-dare'
                        ? '🔥'
                        : g.id === 'who-said-that'
                          ? '🎭'
                          : '🎲'}
                  </Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.spotTag}>
                    {(g.badge ?? 'PARTY').toUpperCase()} · {g.minPlayers}–{g.maxPlayers}P
                  </Text>
                  <Text style={styles.spotTitle} numberOfLines={1}>
                    {g.name}
                  </Text>
                  <Text style={styles.spotSub} numberOfLines={1}>
                    {g.tagline}
                  </Text>
                </View>
                <ArcadeButton
                  label="Play"
                  variant="secondary"
                  size="sm"
                  onPress={() =>
                    router.push({ pathname: '/room/create', params: { game: g.id } })
                  }
                />
              </ArcadeCard>
            </Pressable>
          ))}
        </View>

        {/* Arcade Cabinets 2-Column Grid */}
        <View style={styles.sectionHeaderRow}>
          <Text style={styles.sectionTitleSmall}>
            Arcade Cabinets ({GAME_CATALOG.length})
          </Text>
          <Pressable onPress={() => router.push('/decks')}>
            <Text style={[styles.limeLink, { color: colors.purple }]}>
              Custom Decks →
            </Text>
          </Pressable>
        </View>

        <View style={styles.cabinetGrid}>
          {cabinetGames.map((game) => (
            <Pressable
              key={game.id}
              style={styles.cabinetCol}
              onPress={() => {
                triggerHaptic('light');
                router.push({ pathname: '/room/create', params: { game: game.id } });
              }}
            >
              <ArcadeCard noPadding style={styles.cabinetSquareCard}>
                <View style={styles.cabinetArtWrap}>
                  <GameArtwork gameId={game.id} compact height={94} />
                </View>
                <View style={styles.cabinetBody}>
                  <View style={styles.sigMetaRow}>
                    <Text style={styles.cabinetBadge} numberOfLines={1}>
                      {(game.badge ?? 'Party').toUpperCase()}
                    </Text>
                    <Text style={styles.cabinetCount}>
                      {game.minPlayers}–{game.maxPlayers}p
                    </Text>
                  </View>
                  <Text style={styles.cabinetName} numberOfLines={1}>
                    {game.name}
                  </Text>
                  <Text style={styles.cabinetTagline} numberOfLines={1}>
                    {game.tagline}
                  </Text>
                </View>
              </ArcadeCard>
            </Pressable>
          ))}
        </View>

        {/* Quick Toolkit & Manual Footer Links */}
        <ArcadeCard style={styles.footerCard}>
          <Text style={styles.footerBrand}>CHAOS — Friends. Secrets. Zero Chill.</Text>
          <View style={styles.footerBtnsRow}>
            <ArcadeButton
              label="Custom Decks"
              variant="secondary"
              size="sm"
              style={{ flex: 1 }}
              onPress={() => router.push('/decks')}
            />
            <ArcadeButton
              label="Imposter Guide"
              variant="secondary"
              size="sm"
              style={{ flex: 1 }}
              onPress={() => router.push('/imposter-guide')}
            />
            <ArcadeButton
              label="How to Play"
              variant="secondary"
              size="sm"
              style={{ flex: 1 }}
              onPress={() => router.push('/how-to-play')}
            />
          </View>
        </ArcadeCard>
      </ScrollView>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 15, gap: 18, paddingBottom: 34 },
  activeBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 14,
    borderRadius: 16,
    backgroundColor: 'rgba(155, 114, 255, 0.16)',
    borderWidth: 2,
    borderColor: colors.purple,
  },
  activeKicker: { color: colors.lime, fontSize: 10, fontWeight: '900', letterSpacing: 1.1 },
  activeTitle: { color: colors.text, fontSize: 15, fontWeight: '900', marginTop: 2 },
  heroSection: { gap: 12 },
  heroPill: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 10,
    backgroundColor: 'rgba(155, 114, 255, 0.15)',
    borderWidth: 1,
    borderColor: 'rgba(155, 114, 255, 0.40)',
  },
  heroPillText: {
    color: colors.purple,
    fontSize: 10.5,
    fontWeight: '900',
    letterSpacing: 1,
  },
  heroTitle: {
    color: colors.text,
    fontSize: 33,
    fontWeight: '900',
    lineHeight: 38,
    letterSpacing: -0.5,
  },
  heroTitleAccent: {
    color: colors.orange,
  },
  heroSub: {
    color: colors.textSecondary,
    fontSize: 14.5,
    lineHeight: 21,
  },
  heroCtaRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 2,
  },
  ticketCard: {
    backgroundColor: '#15151B',
    gap: 12,
  },
  ticketTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  ticketIconBox: {
    width: 46,
    height: 46,
    borderRadius: 12,
    backgroundColor: colors.orange,
    alignItems: 'center',
    justifyContent: 'center',
    transform: [{ rotate: '-4deg' }],
  },
  ticketKicker: {
    color: colors.lime,
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 1.2,
  },
  ticketTitle: {
    color: colors.text,
    fontSize: 16.5,
    fontWeight: '900',
    marginTop: 2,
  },
  ticketFormRow: {
    flexDirection: 'row',
    gap: 8,
    alignItems: 'center',
  },
  ticketInput: {
    flex: 1,
    backgroundColor: '#101014',
    color: colors.lime,
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.14)',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 11,
    fontSize: 14,
    fontWeight: '900',
    textAlign: 'center',
    letterSpacing: 2.2,
  },
  errorText: { color: colors.error, fontSize: 12, fontWeight: '800' },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    marginTop: 4,
  },
  sectionKicker: {
    color: colors.orange,
    fontSize: 10.5,
    fontWeight: '900',
    letterSpacing: 1.4,
  },
  sectionTitle: {
    color: colors.text,
    fontSize: 23,
    fontWeight: '900',
    marginTop: 2,
  },
  sectionTitleSmall: {
    color: colors.text,
    fontSize: 18,
    fontWeight: '900',
  },
  limeLink: {
    color: colors.lime,
    fontSize: 13,
    fontWeight: '900',
  },
  sigBody: { padding: 16, gap: 10 },
  sigMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  playersMeta: {
    color: colors.textMuted,
    fontSize: 12,
    fontWeight: '800',
  },
  sigTitle: {
    color: colors.text,
    fontSize: 21,
    fontWeight: '900',
  },
  sigDesc: {
    color: colors.textSecondary,
    fontSize: 13.5,
    lineHeight: 19,
  },
  sigFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: colors.divider,
  },
  spotRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 13,
  },
  spotEmojiBox: {
    width: 52,
    height: 52,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.10)',
  },
  spotTag: {
    color: colors.lime,
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 0.9,
  },
  spotTitle: {
    color: colors.text,
    fontSize: 16.5,
    fontWeight: '900',
    marginTop: 1,
  },
  spotSub: {
    color: colors.textSecondary,
    fontSize: 12,
    marginTop: 1,
  },
  cabinetGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    rowGap: 10,
  },
  cabinetCol: {
    width: '48.3%',
    aspectRatio: 1,
  },
  cabinetSquareCard: {
    flex: 1,
    justifyContent: 'space-between',
    overflow: 'hidden',
  },
  cabinetArtWrap: {
    height: '58%',
    overflow: 'hidden',
  },
  cabinetBody: {
    flex: 1,
    padding: 9,
    justifyContent: 'space-between',
  },
  cabinetBadge: {
    color: colors.lime,
    fontSize: 9.5,
    fontWeight: '900',
    letterSpacing: 0.7,
    flex: 1,
  },
  cabinetCount: {
    color: colors.textMuted,
    fontSize: 10.5,
    fontWeight: '800',
  },
  cabinetName: {
    color: colors.text,
    fontSize: 14.5,
    fontWeight: '900',
  },
  cabinetTagline: {
    color: colors.textSecondary,
    fontSize: 11.5,
    lineHeight: 15,
  },
  footerCard: {
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#15151B',
  },
  footerBrand: {
    color: colors.text,
    fontSize: 13.5,
    fontWeight: '900',
  },
  footerBtnsRow: {
    flexDirection: 'row',
    gap: 8,
    width: '100%',
  },
});
