import React, { useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { AVATAR_PRESETS } from '@chaos/shared';
import { AvatarBadge } from './AvatarBadge';
import { colors } from '../theme/colors';
import { triggerHaptic } from '../lib/feedback';

interface Props {
  avatarId: string;
  onChange: (nextId: string) => void;
}

export function AvatarPickerButton({ avatarId, onChange }: Props) {
  const [open, setOpen] = useState(false);

  const randomize = () => {
    triggerHaptic('light');
    const pick = AVATAR_PRESETS[Math.floor(Math.random() * AVATAR_PRESETS.length)];
    if (pick) onChange(pick.id);
  };

  return (
    <>
      <Pressable
        onPress={() => {
          triggerHaptic('light');
          setOpen(true);
        }}
        style={styles.trigger}
      >
        <AvatarBadge avatarId={avatarId} size="lg" />
        <View style={styles.editBadge}>
          <Ionicons name="pencil" size={12} color="#101014" />
        </View>
      </Pressable>

      <Modal
        visible={open}
        transparent
        animationType="fade"
        onRequestClose={() => setOpen(false)}
      >
        <Pressable style={styles.overlay} onPress={() => setOpen(false)}>
          <Pressable style={styles.sheet} onPress={() => {}}>
            <View style={styles.header}>
              <View style={styles.headerLeft}>
                <AvatarBadge avatarId={avatarId} size="md" />
                <View>
                  <Text style={styles.title}>Choose Avatar</Text>
                  <Text style={styles.subtitle}>Tap one to equip it</Text>
                </View>
              </View>

              <View style={styles.headerActions}>
                <Pressable style={styles.randomBtn} onPress={randomize}>
                  <Ionicons name="shuffle" size={14} color={colors.purple} />
                  <Text style={styles.randomText}>Random</Text>
                </Pressable>
                <Pressable style={styles.closeBtn} onPress={() => setOpen(false)}>
                  <Ionicons name="close" size={18} color={colors.textMuted} />
                </Pressable>
              </View>
            </View>

            <View style={styles.grid}>
              {AVATAR_PRESETS.map((a) => {
                const active = avatarId === a.id;
                return (
                  <Pressable
                    key={a.id}
                    onPress={() => {
                      triggerHaptic('light');
                      onChange(a.id);
                      setOpen(false);
                    }}
                    style={[styles.cell, active && styles.cellActive]}
                  >
                    <Text style={styles.emoji}>{a.emoji}</Text>
                  </Pressable>
                );
              })}
            </View>
          </Pressable>
        </Pressable>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  trigger: {
    position: 'relative',
  },
  editBadge: {
    position: 'absolute',
    bottom: -2,
    right: -2,
    width: 22,
    height: 22,
    borderRadius: 99,
    backgroundColor: colors.orange,
    borderWidth: 2,
    borderColor: '#14141A',
    alignItems: 'center',
    justifyContent: 'center',
  },
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.75)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
  },
  sheet: {
    width: '100%',
    maxWidth: 380,
    backgroundColor: '#19191F',
    borderRadius: 22,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.14)',
    padding: 18,
    gap: 16,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  title: { color: colors.text, fontSize: 15, fontWeight: '900' },
  subtitle: { color: colors.textMuted, fontSize: 11.5, fontWeight: '600' },
  randomBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
    backgroundColor: 'rgba(131,84,245,0.14)',
    borderWidth: 1,
    borderColor: 'rgba(131,84,245,0.35)',
  },
  randomText: { color: colors.text, fontSize: 11.5, fontWeight: '800' },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 99,
    backgroundColor: 'rgba(255,255,255,0.06)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    justifyContent: 'space-between',
  },
  cell: {
    width: '22%',
    aspectRatio: 1,
    borderRadius: 16,
    backgroundColor: '#121218',
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.1)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cellActive: {
    borderColor: colors.orange,
    backgroundColor: 'rgba(255,101,72,0.16)',
  },
  emoji: { fontSize: 28 },
});
