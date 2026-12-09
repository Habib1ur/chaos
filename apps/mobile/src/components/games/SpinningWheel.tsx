import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, G, Path, Text as SvgText } from 'react-native-svg';
import type { PartyOption } from '@chaos/shared';
import { colors } from '../../theme/colors';
import { triggerHaptic } from '../../lib/feedback';

const SLICE_COLORS = [
  '#FF6548',
  '#9B72FF',
  '#292733',
  '#F4BD68',
  '#7C52E6',
  '#E55237',
  '#22212A',
  '#A9E86B',
];

function polarToCartesian(cx: number, cy: number, r: number, angleDeg: number) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad),
  };
}

function describeSlice(
  cx: number,
  cy: number,
  r: number,
  startAngle: number,
  endAngle: number
) {
  const start = polarToCartesian(cx, cy, r, endAngle);
  const end = polarToCartesian(cx, cy, r, startAngle);
  const largeArc = endAngle - startAngle <= 180 ? 0 : 1;
  return `M ${cx} ${cy} L ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${r} ${r} 0 ${largeArc} 0 ${end.x.toFixed(2)} ${end.y.toFixed(2)} Z`;
}

export function SpinningWheel({
  options,
  winnerIndex,
}: {
  options: PartyOption[];
  winnerIndex: number | null | undefined;
}) {
  const safeOptions =
    options.length >= 2
      ? options
      : [
          { id: '1', label: 'Option 1' },
          { id: '2', label: 'Option 2' },
        ];
  const sliceAngle = 360 / safeOptions.length;
  const spinAnim = useRef(new Animated.Value(0)).current;
  const [settled, setSettled] = useState(false);

  const validIdx =
    typeof winnerIndex === 'number' &&
    winnerIndex >= 0 &&
    winnerIndex < safeOptions.length
      ? winnerIndex
      : 0;

  const targetCenter = validIdx * sliceAngle + sliceAngle / 2;
  const finalAngle = 360 * 5 + (360 - targetCenter);

  useEffect(() => {
    setSettled(false);
    spinAnim.setValue(0);
    Animated.timing(spinAnim, {
      toValue: finalAngle,
      duration: 3600,
      easing: Easing.bezier(0.15, 0.85, 0.2, 1),
      useNativeDriver: true,
    }).start(({ finished }) => {
      if (finished) {
        triggerHaptic('success');
        setSettled(true);
      }
    });
  }, [finalAngle]);

  const rotate = spinAnim.interpolate({
    inputRange: [0, finalAngle],
    outputRange: ['0deg', `${finalAngle}deg`],
  });

  const winnerOption = safeOptions[validIdx];

  return (
    <View style={styles.wrap}>
      {/* Fixed Gold Top Pointer */}
      <View style={styles.pointerWrap}>
        <Svg width={28} height={32} viewBox="0 0 28 32">
          <Path
            d="M14 30L2 6C1.2 4.4 2.4 2 4.2 2H23.8C25.6 2 26.8 4.4 26 6L14 30Z"
            fill="#F2A93B"
            stroke="#FFFFFF"
            strokeWidth={2.5}
          />
        </Svg>
      </View>

      <Animated.View style={{ transform: [{ rotate }] }}>
        <Svg width={276} height={276} viewBox="0 0 320 320">
          <Circle
            cx={160}
            cy={160}
            r={154}
            fill="#101014"
            stroke="#FF6548"
            strokeWidth={4}
          />
          {Array.from({ length: 16 }).map((_, i) => {
            const pt = polarToCartesian(160, 160, 148, i * 22.5);
            return (
              <Circle
                key={i}
                cx={pt.x}
                cy={pt.y}
                r={2.8}
                fill={i % 2 === 0 ? '#C5F36A' : '#F4BD68'}
              />
            );
          })}

          {safeOptions.map((opt, idx) => {
            const start = idx * sliceAngle;
            const end = start + sliceAngle;
            const mid = start + sliceAngle / 2;
            const labelPt = polarToCartesian(160, 160, 92, mid);
            const isWin = settled && idx === validIdx;
            const label =
              opt.label.length > 12 ? `${opt.label.slice(0, 11)}…` : opt.label;
            const fill = SLICE_COLORS[idx % SLICE_COLORS.length]!;
            const darkInk = fill === '#F4BD68' || fill === '#A9E86B';

            return (
              <G key={opt.id} opacity={settled && !isWin ? 0.72 : 1}>
                <Path
                  d={describeSlice(160, 160, 142, start, end)}
                  fill={fill}
                  stroke={isWin ? '#FFFFFF' : '#101014'}
                  strokeWidth={isWin ? 3 : 1.5}
                />
                <G
                  rotation={mid - 90}
                  origin={`${labelPt.x.toFixed(1)}, ${labelPt.y.toFixed(1)}`}
                >
                  <SvgText
                    x={labelPt.x}
                    y={labelPt.y + 4}
                    fill={darkInk ? '#101014' : '#F5F0E8'}
                    fontSize={12.5}
                    fontWeight="bold"
                    textAnchor="middle"
                  >
                    {label}
                  </SvgText>
                </G>
              </G>
            );
          })}

          <Circle
            cx={160}
            cy={160}
            r={26}
            fill="#F5F0E8"
            stroke="#101014"
            strokeWidth={4}
          />
          <Circle cx={160} cy={160} r={14} fill="#FF6548" />
        </Svg>
      </Animated.View>

      {settled && winnerOption && (
        <View style={styles.winnerPill}>
          <Text style={styles.winnerText}>🎉 Winner: {winnerOption.label}</Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    gap: 12,
  },
  pointerWrap: {
    marginBottom: -22,
    zIndex: 10,
  },
  winnerPill: {
    backgroundColor: 'rgba(197, 243, 106, 0.16)',
    borderWidth: 1.5,
    borderColor: colors.lime,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 999,
  },
  winnerText: {
    color: colors.lime,
    fontSize: 15,
    fontWeight: '900',
  },
});
