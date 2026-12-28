import React, { useEffect, useRef } from 'react';
import { AccessibilityInfo, Animated, Easing, StyleSheet, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { colors } from '../../theme/colors';

export function HeroArtwork() {
  const floatA = useRef(new Animated.Value(0)).current;
  const floatB = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    let active = true;
    let loopA: Animated.CompositeAnimation | null = null;
    let loopB: Animated.CompositeAnimation | null = null;

    AccessibilityInfo.isReduceMotionEnabled()
      .then((reduced) => {
        if (!active || reduced) return;
        loopA = Animated.loop(
          Animated.sequence([
            Animated.timing(floatA, {
              toValue: -7,
              duration: 2100,
              easing: Easing.inOut(Easing.sin),
              useNativeDriver: true,
            }),
            Animated.timing(floatA, {
              toValue: 0,
              duration: 2100,
              easing: Easing.inOut(Easing.sin),
              useNativeDriver: true,
            }),
          ])
        );

        loopB = Animated.loop(
          Animated.sequence([
            Animated.timing(floatB, {
              toValue: 6,
              duration: 1850,
              easing: Easing.inOut(Easing.sin),
              useNativeDriver: true,
            }),
            Animated.timing(floatB, {
              toValue: -3,
              duration: 1850,
              easing: Easing.inOut(Easing.sin),
              useNativeDriver: true,
            }),
          ])
        );

        loopA.start();
        loopB.start();
      })
      .catch(() => {});

    return () => {
      active = false;
      loopA?.stop();
      loopB?.stop();
    };
  }, [floatA, floatB]);

  return (
    <View style={styles.stage}>
      <View style={styles.glowPurple} />
      <View style={styles.glowOrange} />

      {/* Top-right floating dice emblem */}
      <Animated.View
        style={[
          styles.diceBadge,
          { transform: [{ translateY: floatB }, { rotate: '8deg' }] },
        ]}
      >
        <Ionicons name="dice" size={22} color="#101014" />
      </Animated.View>

      {/* Left Secret King Card */}
      <Animated.View
        style={[
          styles.kingCard,
          { transform: [{ translateY: floatA }, { rotate: '-4deg' }] },
        ]}
      >
        <View style={styles.cardTopRow}>
          <View style={[styles.kingPill, { flexDirection: 'row', alignItems: 'center', gap: 4 }]}>
            <Ionicons name="trophy" size={10} color={colors.purple} />
            <Text style={styles.kingPillText}>SECRET KING</Text>
          </View>
          <Text style={styles.numTag}>#04</Text>
        </View>
        <Text style={styles.kingText}>
          Subject #2 &amp; #5 must swap accents for 2 rounds!
        </Text>
        <View style={styles.avatarsRow}>
          {(
            [
              { icon: 'flame', color: colors.orange },
              { icon: 'sparkles', color: colors.purple },
              { icon: 'flash', color: colors.lime },
              { icon: 'star', color: colors.warning },
            ] as const
          ).map((item, i) => (
            <View key={i} style={styles.miniAvatar}>
              <Ionicons name={item.icon} size={12} color={item.color} />
            </View>
          ))}
        </View>
      </Animated.View>

      {/* Right Anonymous Confession Card */}
      <Animated.View
        style={[
          styles.anonCard,
          { transform: [{ translateY: floatB }, { rotate: '4deg' }] },
        ]}
      >
        <View style={styles.cardTopRow}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
            <Ionicons name="sparkles" size={10} color={colors.lime} />
            <Text style={styles.anonTag}>ANONYMOUS</Text>
          </View>
          <Text style={styles.timerTag}>00:18</Text>
        </View>
        <Text style={styles.anonQuote}>
          “Someone in this room still stalks their ex&apos;s Spotify.”
        </Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
          <Ionicons name="flame" size={11} color={colors.orange} />
          <Text style={styles.votesMeta}>5 votes cast • 2x speed bonus</Text>
        </View>
      </Animated.View>

      {/* Bottom Live Room Pill */}
      <View style={styles.liveRoomPill}>
        <View style={styles.liveDot} />
        <Text style={styles.roomCodeText}>ROOM #X7K9P2</Text>
        <View style={styles.liveBadge}>
          <Text style={styles.liveBadgeText}>LIVE</Text>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  stage: {
    height: 224,
    borderRadius: 20,
    backgroundColor: '#15151B',
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.09)',
    borderBottomWidth: 6,
    borderBottomColor: '#09090C',
    overflow: 'hidden',
    padding: 14,
  },
  glowPurple: {
    position: 'absolute',
    top: -40,
    right: -30,
    width: 170,
    height: 170,
    borderRadius: 85,
    backgroundColor: colors.purple,
    opacity: 0.18,
  },
  glowOrange: {
    position: 'absolute',
    bottom: -45,
    left: -25,
    width: 165,
    height: 165,
    borderRadius: 83,
    backgroundColor: colors.orange,
    opacity: 0.16,
  },
  diceBadge: {
    position: 'absolute',
    right: 16,
    top: 12,
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: colors.orange,
    borderWidth: 2,
    borderColor: '#FF8A73',
    borderBottomWidth: 4,
    borderBottomColor: '#B8351E',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 5,
  },
  kingCard: {
    position: 'absolute',
    left: 14,
    top: 20,
    width: '56%',
    backgroundColor: '#22212A',
    borderRadius: 15,
    padding: 11,
    borderWidth: 1.5,
    borderColor: 'rgba(155, 114, 255, 0.45)',
    gap: 6,
    zIndex: 2,
  },
  anonCard: {
    position: 'absolute',
    right: 12,
    top: 76,
    width: '60%',
    backgroundColor: '#19191F',
    borderRadius: 15,
    padding: 11,
    borderWidth: 1.5,
    borderColor: 'rgba(255, 101, 72, 0.45)',
    gap: 5,
    zIndex: 3,
  },
  cardTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  kingPill: {
    backgroundColor: 'rgba(155, 114, 255, 0.22)',
    paddingHorizontal: 7,
    paddingVertical: 2.5,
    borderRadius: 6,
  },
  kingPillText: {
    color: colors.purple,
    fontSize: 9.5,
    fontWeight: '900',
  },
  numTag: {
    color: colors.warning,
    fontSize: 11,
    fontWeight: '900',
  },
  kingText: {
    color: colors.text,
    fontSize: 11.5,
    fontWeight: '800',
    lineHeight: 15.5,
  },
  avatarsRow: {
    flexDirection: 'row',
    gap: 5,
  },
  miniAvatar: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: '#15151B',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.14)',
  },
  anonTag: {
    color: colors.lime,
    fontSize: 9.5,
    fontWeight: '900',
  },
  timerTag: {
    color: colors.orange,
    fontSize: 10.5,
    fontWeight: '900',
  },
  anonQuote: {
    color: colors.text,
    fontSize: 12,
    fontWeight: '800',
    lineHeight: 16,
  },
  votesMeta: {
    color: colors.textSecondary,
    fontSize: 10,
    fontWeight: '700',
  },
  liveRoomPill: {
    position: 'absolute',
    left: 14,
    bottom: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    backgroundColor: '#19191F',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: 'rgba(197, 243, 106, 0.35)',
    zIndex: 4,
  },
  liveDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: colors.lime,
  },
  roomCodeText: {
    color: colors.text,
    fontSize: 10.5,
    fontWeight: '900',
    letterSpacing: 0.8,
  },
  liveBadge: {
    backgroundColor: colors.orange,
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    borderRadius: 5,
  },
  liveBadgeText: {
    color: '#101014',
    fontSize: 9,
    fontWeight: '900',
  },
});
