import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, G, Path, Rect } from 'react-native-svg';
import { colors } from '../../theme/colors';

export function ChaosLogo({
  size = 34,
  showWordmark = true,
}: {
  size?: number;
  showWordmark?: boolean;
}) {
  return (
    <View style={styles.row}>
      <Svg width={size} height={size} viewBox="0 0 40 40">
        <Rect
          x={0.75}
          y={0.75}
          width={38.5}
          height={38.5}
          rx={11}
          fill="#19191F"
          stroke="rgba(255,255,255,0.14)"
          strokeWidth={1.5}
        />
        <G rotation={-8} origin="20, 20">
          <Rect x={8} y={9} width={24} height={22} rx={6} fill="#FF6548" />
        </G>
        <Path
          d="M25.2 15.2C23.7 13.9 21.8 13.3 19.8 13.5C15.9 13.8 13.2 17 13.5 20.9C13.8 24.8 17 27.3 20.9 27C22.9 26.8 24.6 25.8 25.8 24.3"
          stroke="#101014"
          strokeWidth={3.2}
          strokeLinecap="round"
          fill="none"
        />
        <Circle cx={26.5} cy={19.5} r={2.6} fill="#C5F36A" />
      </Svg>
      {showWordmark && <Text style={styles.wordmark}>CHAOS</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
  },
  wordmark: {
    color: colors.text,
    fontSize: 19,
    fontWeight: '900',
    letterSpacing: 1.2,
  },
});
