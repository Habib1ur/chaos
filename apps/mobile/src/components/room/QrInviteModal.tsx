import React, { useMemo, useState } from 'react';
import { Modal, Pressable, Share, StyleSheet, Text, View } from 'react-native';
import Svg, { Rect } from 'react-native-svg';
import * as Clipboard from 'expo-clipboard';
import Ionicons from '@expo/vector-icons/Ionicons';
// Pure-JS matrix generator (no Node canvas/fs required)
// eslint-disable-next-line @typescript-eslint/no-require-imports
const QRCore = require('qrcode/lib/core/qrcode') as {
  create: (
    text: string,
    opts?: Record<string, unknown>
  ) => { modules: { size: number; get: (r: number, c: number) => number | boolean } };
};
import { ArcadeButton } from '../arcade/ArcadeUI';
import { colors } from '../../theme/colors';
import { triggerHaptic } from '../../lib/feedback';

export function QrInviteModal({
  code,
  open,
  onClose,
}: {
  code: string;
  open: boolean;
  onClose: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const joinUrl = `https://chaos.habib.ninja/room/join?code=${code}`;

  const qrCells = useMemo(() => {
    try {
      const qr = QRCore.create(joinUrl, {});
      const size = qr.modules.size;
      const dark: Array<{ r: number; c: number }> = [];
      for (let r = 0; r < size; r++) {
        for (let c = 0; c < size; c++) {
          if (qr.modules.get(r, c)) dark.push({ r, c });
        }
      }
      return { size, dark };
    } catch {
      return { size: 21, dark: [] };
    }
  }, [joinUrl]);

  const quiet = 2;
  const totalUnits = qrCells.size + quiet * 2;

  return (
    <Modal visible={open} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable style={styles.card} onPress={() => {}}>
          <View style={styles.topRow}>
            <Text style={styles.title}>Scan to Join Room</Text>
            <Pressable onPress={onClose} hitSlop={10}>
              <Ionicons name="close" size={22} color={colors.textSecondary} />
            </Pressable>
          </View>

          <Text style={styles.codeLabel}>
            Room Code: <Text style={{ color: colors.orange }}>{code}</Text>
          </Text>

          <View style={styles.qrFrame}>
            <Svg
              width={220}
              height={220}
              viewBox={`0 0 ${totalUnits} ${totalUnits}`}
            >
              <Rect
                x={0}
                y={0}
                width={totalUnits}
                height={totalUnits}
                fill="#F5F0E8"
                rx={1.5}
              />
              {qrCells.dark.map((cell, idx) => (
                <Rect
                  key={idx}
                  x={cell.c + quiet}
                  y={cell.r + quiet}
                  width={1.03}
                  height={1.03}
                  fill="#101014"
                />
              ))}
            </Svg>
          </View>

          <Text style={styles.helper}>
            Friends can point their phone camera here to jump straight into Room {code}!
          </Text>

          <View style={styles.btnRow}>
            <ArcadeButton
              label={copied ? '✓ Link Copied' : 'Copy Link'}
              variant="secondary"
              size="sm"
              style={{ flex: 1 }}
              onPress={async () => {
                await Clipboard.setStringAsync(joinUrl);
                triggerHaptic('light');
                setCopied(true);
                setTimeout(() => setCopied(false), 1800);
              }}
            />
            <ArcadeButton
              label="Share"
              size="sm"
              style={{ flex: 1 }}
              onPress={async () => {
                await Share.share({
                  message: `Join my CHAOS party room! Code: ${code}\n${joinUrl}`,
                }).catch(() => {});
              }}
            />
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.75)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 18,
  },
  card: {
    width: '100%',
    maxWidth: 330,
    backgroundColor: '#19191F',
    borderRadius: 20,
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.14)',
    borderBottomWidth: 6,
    borderBottomColor: '#09090C',
    padding: 18,
    alignItems: 'center',
    gap: 12,
  },
  topRow: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  title: { color: colors.text, fontSize: 18, fontWeight: '900' },
  codeLabel: { color: colors.textSecondary, fontSize: 14, fontWeight: '800' },
  qrFrame: {
    padding: 10,
    borderRadius: 16,
    backgroundColor: '#F5F0E8',
  },
  helper: {
    color: colors.textSecondary,
    fontSize: 12,
    textAlign: 'center',
    lineHeight: 17,
  },
  btnRow: { width: '100%', flexDirection: 'row', gap: 8 },
});
