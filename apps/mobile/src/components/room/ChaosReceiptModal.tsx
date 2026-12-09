import React from 'react';
import { Modal, Pressable, Share, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Line, Rect, Text as SvgText } from 'react-native-svg';
import Ionicons from '@expo/vector-icons/Ionicons';
import type { GameResultSummary } from '@chaos/shared';
import { ArcadeButton } from '../arcade/ArcadeUI';
import { colors, getAvatarPreset } from '../../theme/colors';

export function ChaosReceiptModal({
  open,
  onClose,
  results,
}: {
  open: boolean;
  onClose: () => void;
  results: GameResultSummary;
}) {
  const champ = results.rankings[0];
  const champEmoji = getAvatarPreset(champ?.avatarId).emoji;
  const dateLabel = new Date(results.endedAt || Date.now()).toLocaleDateString();

  const shareReceipt = async () => {
    const lines = [
      `🧾 OFFICIAL CHAOS RECEIPT — ${results.gameName.toUpperCase()}`,
      ...results.rankings.slice(0, 5).map(
        (r) =>
          `#${r.rank} ${getAvatarPreset(r.avatarId).emoji} ${r.nickname} — ${r.score} PTS${r.badge ? ` (${r.badge})` : ''}`
      ),
      'Play free at https://chaos.habib.ninja/',
    ];
    await Share.share({
      title: `CHAOS — ${results.gameName} Receipt`,
      message: lines.join('\n'),
    }).catch(() => {});
  };

  return (
    <Modal visible={open} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable style={styles.sheet} onPress={() => {}}>
          <View style={styles.topRow}>
            <Text style={styles.title}>Official Chaos Receipt</Text>
            <Pressable onPress={onClose} hitSlop={8}>
              <Ionicons name="close" size={22} color={colors.textSecondary} />
            </Pressable>
          </View>

          {/* 900x1200 (3:4) SVG Poster matching ChaosReceiptModal.tsx */}
          <View style={styles.posterWrap}>
            <Svg width="100%" height={390} viewBox="0 0 900 1200">
              <Rect x={0} y={0} width={900} height={1200} fill="#101014" rx={28} />
              <Circle cx={160} cy={140} r={280} fill="#FF6548" opacity={0.14} />
              <Circle cx={740} cy={260} r={300} fill="#9B72FF" opacity={0.15} />

              <Rect
                x={48}
                y={48}
                width={804}
                height={1104}
                rx={32}
                fill="#19191F"
                stroke="rgba(255,255,255,0.16)"
                strokeWidth={4}
              />

              <SvgText
                x={450}
                y={120}
                fill="#FF6548"
                fontSize={22}
                fontWeight="bold"
                textAnchor="middle"
              >
                OFFICIAL CHAOS RECEIPT
              </SvgText>
              <SvgText
                x={450}
                y={184}
                fill="#F5F0E8"
                fontSize={54}
                fontWeight="bold"
                textAnchor="middle"
              >
                CHAOS
              </SvgText>
              <SvgText
                x={450}
                y={228}
                fill="#C5F36A"
                fontSize={26}
                fontWeight="bold"
                textAnchor="middle"
              >
                {results.gameName.toUpperCase()}
              </SvgText>

              <Line
                x1={88}
                y1={262}
                x2={812}
                y2={262}
                stroke="rgba(255,255,255,0.22)"
                strokeWidth={2}
                strokeDasharray="10, 10"
              />

              {/* #1 Champion Box */}
              {champ && (
                <>
                  <Rect
                    x={88}
                    y={294}
                    width={724}
                    height={224}
                    rx={24}
                    fill="rgba(255,101,72,0.14)"
                    stroke="#FF6548"
                    strokeWidth={3}
                  />
                  <SvgText
                    x={450}
                    y={346}
                    fill="#FF6548"
                    fontSize={22}
                    fontWeight="bold"
                    textAnchor="middle"
                  >
                    👑 MATCH CHAMPION
                  </SvgText>
                  <SvgText
                    x={450}
                    y={424}
                    fill="#F5F0E8"
                    fontSize={44}
                    fontWeight="bold"
                    textAnchor="middle"
                  >
                    {`${champEmoji} ${champ.nickname.slice(0, 16)}`}
                  </SvgText>
                  <SvgText
                    x={450}
                    y={478}
                    fill="#C5F36A"
                    fontSize={26}
                    fontWeight="bold"
                    textAnchor="middle"
                  >
                    {`${champ.score} PTS${champ.badge ? ` · ${champ.badge.toUpperCase()}` : ''}`}
                  </SvgText>
                </>
              )}

              <SvgText
                x={92}
                y={572}
                fill="#A4A1AA"
                fontSize={22}
                fontWeight="bold"
              >
                FINAL STANDINGS
              </SvgText>

              {results.rankings.slice(0, 5).map((r, idx) => {
                const y = 598 + idx * 78;
                const em = getAvatarPreset(r.avatarId).emoji;
                return (
                  <React.Fragment key={r.playerId}>
                    <Rect
                      x={88}
                      y={y}
                      width={724}
                      height={64}
                      rx={16}
                      fill={idx === 0 ? 'rgba(197,243,106,0.10)' : '#131318'}
                    />
                    <SvgText
                      x={120}
                      y={y + 41}
                      fill={idx === 0 ? '#FF6548' : '#9B72FF'}
                      fontSize={26}
                      fontWeight="bold"
                    >
                      {`#${r.rank}`}
                    </SvgText>
                    <SvgText
                      x={195}
                      y={y + 41}
                      fill="#F5F0E8"
                      fontSize={26}
                      fontWeight="bold"
                    >
                      {`${em} ${r.nickname.slice(0, 16)}`}
                    </SvgText>
                    <SvgText
                      x={780}
                      y={y + 41}
                      fill="#C5F36A"
                      fontSize={25}
                      fontWeight="bold"
                      textAnchor="end"
                    >
                      {`${r.score} PTS`}
                    </SvgText>
                  </React.Fragment>
                );
              })}

              <Line
                x1={88}
                y1={1020}
                x2={812}
                y2={1020}
                stroke="rgba(255,255,255,0.22)"
                strokeWidth={2}
                strokeDasharray="10, 10"
              />

              <SvgText
                x={450}
                y={1064}
                fill="#9B72FF"
                fontSize={22}
                fontWeight="bold"
                textAnchor="middle"
              >
                {dateLabel}
              </SvgText>
              <SvgText
                x={450}
                y={1108}
                fill="#F5F0E8"
                fontSize={23}
                fontWeight="bold"
                textAnchor="middle"
              >
                PLAY FREE AT CHAOS.HABIB.NINJA
              </SvgText>
            </Svg>
          </View>

          <ArcadeButton
            label="Share Receipt with Squad"
            fullWidth
            icon={<Ionicons name="share-social" size={17} color="#101014" />}
            onPress={shareReceipt}
          />
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.8)',
    justifyContent: 'center',
    padding: 16,
  },
  sheet: {
    backgroundColor: '#19191F',
    borderRadius: 20,
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.14)',
    borderBottomWidth: 6,
    borderBottomColor: '#09090C',
    padding: 16,
    gap: 12,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  title: { color: colors.text, fontSize: 18, fontWeight: '900' },
  posterWrap: {
    borderRadius: 14,
    overflow: 'hidden',
    backgroundColor: '#101014',
    borderWidth: 1,
    borderColor: colors.border,
  },
});
