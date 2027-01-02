import React, { useEffect, useRef, useState } from 'react';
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
import { ArcadeBadge, ArcadeButton, ArcadeCard } from '../components/arcade/ArcadeUI';
import { getStoredItem, setStoredItem } from '../lib/storage';
import { colors } from '../theme/colors';
import { triggerHaptic } from '../lib/feedback';
import { useKeyboardOffset } from '../hooks/useKeyboardOffset';

export const CUSTOM_DECK_STORAGE_KEY = 'chaos_custom_deck';

export interface CustomDeckItem {
  id: string;
  type: 'truth' | 'dare';
  text: string;
}

export default function CustomDecksScreen() {
  const [items, setItems] = useState<CustomDeckItem[]>([]);
  const [type, setType] = useState<'truth' | 'dare'>('truth');
  const [text, setText] = useState('');
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const {
    containerRef: kbContainerRef,
    offset: kbOffset,
    onContainerLayout: onKbLayout,
    onScroll: onKbScroll,
  } = useKeyboardOffset({ extraPadding: 14, scrollRef });

  useEffect(() => {
    void getStoredItem(CUSTOM_DECK_STORAGE_KEY).then((raw) => {
      if (!raw) return;
      try {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) setItems(parsed);
      } catch {
        // ignore
      }
    });
  }, []);

  const persist = (next: CustomDeckItem[]) => {
    setItems(next);
    void setStoredItem(CUSTOM_DECK_STORAGE_KEY, JSON.stringify(next));
  };

  const addPrompt = () => {
    if (text.trim().length < 5) return;
    triggerHaptic('success');
    persist([{ id: `${Date.now()}`, type, text: text.trim() }, ...items]);
    setText('');
  };

  return (
    <View
      ref={kbContainerRef}
      style={{ flex: 1, backgroundColor: colors.bg }}
      onLayout={onKbLayout}
    >
      <View style={{ flex: 1, paddingBottom: kbOffset }}>
      <ScrollView
        ref={scrollRef}
        style={styles.screen}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        onScroll={onKbScroll}
        scrollEventThrottle={16}
      >
      <View style={styles.headerRow}>
        <View style={{ flex: 1 }}>
          <Text style={styles.kicker}>HOST TOOLKIT</Text>
          <Text style={styles.title}>Custom Prompt Deck</Text>
          <Text style={styles.sub}>
            Save your favorite inside-joke truths &amp; dares and toss them into any live Truth or Dare room with one tap!
          </Text>
        </View>
      </View>

      <ArcadeButton
        label="Play Classic Truth or Dare →"
        fullWidth
        onPress={() =>
          router.push({ pathname: '/room/create', params: { game: 'truth-dare' } })
        }
      />

      <ArcadeCard style={{ gap: 12 }}>
        <View style={styles.typeRow}>
          <Pressable
            style={[
              styles.typeChip,
              type === 'truth' && { backgroundColor: colors.purple, borderColor: colors.purple },
            ]}
            onPress={() => setType('truth')}
          >
            <Text
              style={[
                styles.typeText,
                type === 'truth' && { color: '#101014' },
              ]}
            >
              TRUTH
            </Text>
          </Pressable>
          <Pressable
            style={[
              styles.typeChip,
              type === 'dare' && { backgroundColor: colors.orange, borderColor: colors.orange },
            ]}
            onPress={() => setType('dare')}
          >
            <Text
              style={[
                styles.typeText,
                type === 'dare' && { color: '#101014' },
              ]}
            >
              DARE
            </Text>
          </Pressable>
        </View>

        <TextInput
          value={text}
          onChangeText={setText}
          placeholder={`Write a custom ${type} (min 5 chars)…`}
          placeholderTextColor={colors.textMuted}
          maxLength={280}
          multiline
          style={styles.input}
        />

        <ArcadeButton
          label="Save Prompt to Deck"
          icon={<Ionicons name="add-circle" size={17} color="#101014" />}
          disabled={text.trim().length < 5}
          onPress={addPrompt}
        />
      </ArcadeCard>

      {items.length === 0 ? (
        <ArcadeCard style={{ alignItems: 'center', paddingVertical: 26 }}>
          <Text style={styles.sub}>
            Your custom deck is empty. Add your first inside-joke prompt above!
          </Text>
        </ArcadeCard>
      ) : (
        items.map((item) => (
          <ArcadeCard key={item.id} style={styles.itemCard}>
            <View style={{ flex: 1, gap: 5 }}>
              <ArcadeBadge
                label={item.type}
                color={item.type === 'truth' ? colors.purple : colors.orange}
                bg={
                  item.type === 'truth'
                    ? 'rgba(155,114,255,0.16)'
                    : 'rgba(255,101,72,0.16)'
                }
              />
              <Text style={styles.itemText}>{item.text}</Text>
            </View>
            <Pressable
              onPress={() => {
                triggerHaptic('light');
                persist(items.filter((i) => i.id !== item.id));
              }}
              hitSlop={10}
              style={{ padding: 6 }}
            >
              <Ionicons name="trash-outline" size={19} color={colors.error} />
            </Pressable>
          </ArcadeCard>
        ))
      )}
      </ScrollView>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 15, gap: 14, paddingBottom: 36 },
  headerRow: { flexDirection: 'row', alignItems: 'center' },
  kicker: { color: colors.purple, fontSize: 10.5, fontWeight: '900', letterSpacing: 1.3 },
  title: { color: colors.text, fontSize: 24, fontWeight: '900', marginTop: 2 },
  sub: { color: colors.textSecondary, fontSize: 13, lineHeight: 18, marginTop: 3 },
  typeRow: { flexDirection: 'row', gap: 8 },
  typeChip: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: '#15151B',
    borderWidth: 1.5,
    borderColor: colors.border,
  },
  typeText: { color: colors.textSecondary, fontSize: 12, fontWeight: '900' },
  input: {
    backgroundColor: '#131318',
    color: colors.text,
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.12)',
    borderRadius: 12,
    padding: 12,
    minHeight: 74,
    textAlignVertical: 'top',
    fontSize: 14,
  },
  itemCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 14,
  },
  itemText: { color: colors.text, fontSize: 14, fontWeight: '700', lineHeight: 19 },
});
