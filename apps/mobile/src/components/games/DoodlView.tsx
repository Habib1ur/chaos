import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  PanResponder,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from 'react-native';
import Svg, { Circle, Line, Path, Rect } from 'react-native-svg';
import type {
  DoodlPoint,
  DoodlPrivateState,
  DoodlState,
  DoodlStroke,
  DoodlTool,
} from '@chaos/shared';
import { getChaosSocket } from '../../lib/socket';
import { CountdownBadge } from '../CountdownBadge';
import { colors } from '../../theme/colors';
import { triggerHaptic } from '../../lib/feedback';

interface Props {
  state: DoodlState;
  priv: DoodlPrivateState | null;
  playerId: string | null;
  isHost: boolean;
}

const PALETTE = [
  '#111827',
  '#EF4444',
  '#F97316',
  '#EAB308',
  '#22C55E',
  '#06B6D4',
  '#3B82F6',
  '#8B5CF6',
  '#EC4899',
  '#FFFFFF',
];

const VIRTUAL_W = 800;
const VIRTUAL_H = 600;

function pointsToSvgPath(points: DoodlPoint[]): string {
  if (points.length === 0) return '';
  const first = points[0]!;
  if (points.length === 1) {
    const x = (first.x * VIRTUAL_W).toFixed(1);
    const y = (first.y * VIRTUAL_H).toFixed(1);
    return `M ${x} ${y} L ${x} ${y}`;
  }
  return points
    .map((pt, idx) => {
      const x = (pt.x * VIRTUAL_W).toFixed(1);
      const y = (pt.y * VIRTUAL_H).toFixed(1);
      return `${idx === 0 ? 'M' : 'L'} ${x} ${y}`;
    })
    .join(' ');
}

export function DoodlView({ state, priv, playerId, isHost }: Props) {
  const socket = getChaosSocket();
  const { width } = useWindowDimensions();
  const canvasW = Math.min(width - 28, 420);
  const canvasH = Math.round((canvasW * 3) / 4);

  const isDrawer = state.currentDrawerId === playerId;
  const canDraw = isDrawer && state.phase === 'DRAWING';
  const hasGuessed = Boolean(playerId && state.guessedPlayerIds.includes(playerId));

  const [strokes, setStrokes] = useState<DoodlStroke[]>([]);
  const [tool, setTool] = useState<DoodlTool>('pencil');
  const [brushColor, setBrushColor] = useState('#111827');
  const [brushSize, setBrushSize] = useState(8);
  const [guessText, setGuessText] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);

  const activeStrokeIdRef = useRef<string | null>(null);
  const drawStateRef = useRef({
    canDraw,
    playerId: playerId ?? '',
    tool,
    brushColor,
    brushSize,
    canvasW,
    canvasH,
  });
  drawStateRef.current = {
    canDraw,
    playerId: playerId ?? '',
    tool,
    brushColor,
    brushSize,
    canvasW,
    canvasH,
  };

  useEffect(() => {
    const onStart = (stroke: DoodlStroke) => {
      setStrokes((prev) => [...prev.filter((s) => s.id !== stroke.id), stroke]);
    };
    const onMove = ({ strokeId, point }: { strokeId: string; point: DoodlPoint }) => {
      setStrokes((prev) =>
        prev.map((s) =>
          s.id === strokeId ? { ...s, points: [...s.points, point] } : s
        )
      );
    };
    const onSync = ({ strokes: synced }: { strokes: DoodlStroke[] }) => {
      setStrokes(synced);
    };
    const onClear = () => {
      setStrokes([]);
    };
    const onGuessFeedback = (payload: { status: string; message: string }) => {
      setFeedback(payload.message);
      if (payload.status === 'correct') triggerHaptic('success');
    };

    socket.on('doodl:drawing:start', onStart);
    socket.on('doodl:drawing:move', onMove);
    socket.on('doodl:drawing:sync', onSync);
    socket.on('doodl:drawing:clear', onClear);
    socket.on('doodl:guess:feedback', onGuessFeedback);

    return () => {
      socket.off('doodl:drawing:start', onStart);
      socket.off('doodl:drawing:move', onMove);
      socket.off('doodl:drawing:sync', onSync);
      socket.off('doodl:drawing:clear', onClear);
      socket.off('doodl:guess:feedback', onGuessFeedback);
    };
  }, [socket]);

  useEffect(() => {
    if (state.phase === 'WORD_SELECTION') {
      setStrokes([]);
      setFeedback(null);
    }
  }, [state.phase, state.round, state.currentDrawerId]);

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => drawStateRef.current.canDraw,
        onMoveShouldSetPanResponder: () => drawStateRef.current.canDraw,
        onPanResponderGrant: (evt) => {
          const cur = drawStateRef.current;
          if (!cur.canDraw) return;
          const pt: DoodlPoint = {
            x: Math.min(1, Math.max(0, evt.nativeEvent.locationX / cur.canvasW)),
            y: Math.min(1, Math.max(0, evt.nativeEvent.locationY / cur.canvasH)),
          };
          const id = `str-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
          activeStrokeIdRef.current = id;

          const newStroke: DoodlStroke = {
            id,
            playerId: cur.playerId,
            tool: cur.tool,
            color: cur.tool === 'eraser' ? '#FFFFFF' : cur.brushColor,
            size: cur.brushSize,
            points: [pt],
          };
          setStrokes((prev) => [...prev, newStroke]);
          socket.emit('doodl:drawing:start', {
            id,
            tool: cur.tool,
            color: newStroke.color,
            size: cur.brushSize,
            point: pt,
          });
        },
        onPanResponderMove: (evt) => {
          const cur = drawStateRef.current;
          const strokeId = activeStrokeIdRef.current;
          if (!cur.canDraw || !strokeId) return;
          const pt: DoodlPoint = {
            x: Math.min(1, Math.max(0, evt.nativeEvent.locationX / cur.canvasW)),
            y: Math.min(1, Math.max(0, evt.nativeEvent.locationY / cur.canvasH)),
          };
          setStrokes((prev) =>
            prev.map((s) =>
              s.id === strokeId ? { ...s, points: [...s.points, pt] } : s
            )
          );
          socket.emit('doodl:drawing:move', { strokeId, point: pt });
        },
        onPanResponderRelease: () => {
          const strokeId = activeStrokeIdRef.current;
          if (strokeId) {
            socket.emit('doodl:drawing:end', { strokeId });
            activeStrokeIdRef.current = null;
          }
        },
      }),
    [socket]
  );

  const submitGuess = () => {
    const clean = guessText.trim();
    if (!clean) return;
    socket.emit('game:submit', { guess: clean }, (res) => {
      if (res?.ok) {
        setGuessText('');
      } else if (res?.error) {
        setFeedback(res.error);
      }
    });
  };

  return (
    <ScrollView
      contentContainerStyle={styles.container}
      scrollEnabled={!canDraw}
    >
      {/* Top Info Bar */}
      <View style={styles.topRow}>
        <View>
          <Text style={styles.roundLabel}>
            Round {state.round}/{state.totalRounds} • Drawer:{' '}
            {state.currentDrawerName ?? '...'}
          </Text>
          <Text style={styles.wordDisplay}>
            {isDrawer && priv?.secretWord
              ? `Draw: ${priv.secretWord.toUpperCase()}`
              : state.revealedWord
                ? `Answer: ${state.revealedWord.toUpperCase()}`
                : state.wordHint || `${state.wordLength} letters`}
          </Text>
        </View>
        <CountdownBadge endsAt={state.endsAt} />
      </View>

      {/* Word Selection Modal Card */}
      {state.phase === 'WORD_SELECTION' && (
        <View style={styles.wordSelectCard}>
          {isDrawer && priv?.wordOptions && priv.wordOptions.length > 0 ? (
            <>
              <Text style={styles.wordSelectTitle}>🎨 Pick a Word to Draw:</Text>
              <View style={styles.wordBtnsRow}>
                {priv.wordOptions.map((w) => (
                  <Pressable
                    key={w}
                    style={styles.wordOptionBtn}
                    onPress={() => {
                      triggerHaptic('medium');
                      socket.emit('game:action', {
                        action: 'select-word',
                        data: { word: w },
                      });
                    }}
                  >
                    <Text style={styles.wordOptionText}>{w}</Text>
                  </Pressable>
                ))}
              </View>
            </>
          ) : (
            <Text style={styles.waitingText}>
              🎨 {state.currentDrawerName ?? 'Drawer'} is choosing a secret word…
            </Text>
          )}
        </View>
      )}

      {/* Live Shared SVG Drawing Canvas */}
      <View
        style={[styles.canvasBox, { width: canvasW, height: canvasH }]}
        {...panResponder.panHandlers}
      >
        <Svg
          width={canvasW}
          height={canvasH}
          viewBox={`0 0 ${VIRTUAL_W} ${VIRTUAL_H}`}
        >
          <Rect x={0} y={0} width={VIRTUAL_W} height={VIRTUAL_H} fill="#FFFFFF" />
          {strokes.map((st) => {
            const strokeColor = st.tool === 'eraser' ? '#FFFFFF' : st.color;
            if (st.tool === 'fill') {
              return (
                <Rect
                  key={st.id}
                  x={0}
                  y={0}
                  width={VIRTUAL_W}
                  height={VIRTUAL_H}
                  fill={st.color}
                  opacity={st.opacity ?? 1}
                />
              );
            }
            if (st.tool === 'line' && st.points.length >= 2) {
              const p0 = st.points[0]!;
              const p1 = st.points[st.points.length - 1]!;
              return (
                <Line
                  key={st.id}
                  x1={p0.x * VIRTUAL_W}
                  y1={p0.y * VIRTUAL_H}
                  x2={p1.x * VIRTUAL_W}
                  y2={p1.y * VIRTUAL_H}
                  stroke={strokeColor}
                  strokeWidth={st.size * 1.4}
                  strokeLinecap="round"
                />
              );
            }
            if (st.tool === 'rect' && st.points.length >= 2) {
              const p0 = st.points[0]!;
              const p1 = st.points[st.points.length - 1]!;
              const rx = Math.min(p0.x, p1.x) * VIRTUAL_W;
              const ry = Math.min(p0.y, p1.y) * VIRTUAL_H;
              const rw = Math.abs(p1.x - p0.x) * VIRTUAL_W;
              const rh = Math.abs(p1.y - p0.y) * VIRTUAL_H;
              return (
                <Rect
                  key={st.id}
                  x={rx}
                  y={ry}
                  width={rw}
                  height={rh}
                  fill={st.filled ? strokeColor : 'none'}
                  stroke={strokeColor}
                  strokeWidth={st.size * 1.4}
                />
              );
            }
            if (st.tool === 'circle' && st.points.length >= 2) {
              const p0 = st.points[0]!;
              const p1 = st.points[st.points.length - 1]!;
              const cx = ((p0.x + p1.x) / 2) * VIRTUAL_W;
              const cy = ((p0.y + p1.y) / 2) * VIRTUAL_H;
              const r =
                Math.hypot(
                  (p1.x - p0.x) * VIRTUAL_W,
                  (p1.y - p0.y) * VIRTUAL_H
                ) / 2;
              return (
                <Circle
                  key={st.id}
                  cx={cx}
                  cy={cy}
                  r={r}
                  fill={st.filled ? strokeColor : 'none'}
                  stroke={strokeColor}
                  strokeWidth={st.size * 1.4}
                />
              );
            }
            return (
              <Path
                key={st.id}
                d={pointsToSvgPath(st.points)}
                stroke={strokeColor}
                strokeWidth={st.size * 1.5}
                strokeLinecap="round"
                strokeLinejoin="round"
                fill="none"
              />
            );
          })}
        </Svg>
      </View>

      {/* Drawer Toolbar */}
      {canDraw && (
        <View style={styles.toolbarCard}>
          <View style={styles.paletteRow}>
            {PALETTE.map((hex) => (
              <Pressable
                key={hex}
                style={[
                  styles.colorDot,
                  { backgroundColor: hex },
                  brushColor === hex && tool !== 'eraser' && styles.colorDotActive,
                ]}
                onPress={() => {
                  setTool('pencil');
                  setBrushColor(hex);
                }}
              />
            ))}
          </View>

          <View style={styles.toolsRow}>
            {(['pencil', 'eraser', 'line', 'rect', 'circle'] as DoodlTool[]).map(
              (t) => (
                <Pressable
                  key={t}
                  style={[styles.toolBtn, tool === t && styles.toolBtnActive]}
                  onPress={() => setTool(t)}
                >
                  <Text style={styles.toolText}>{t}</Text>
                </Pressable>
              )
            )}
          </View>

          <View style={styles.toolsRow}>
            {[4, 8, 16].map((sz) => (
              <Pressable
                key={sz}
                style={[styles.toolBtn, brushSize === sz && styles.toolBtnActive]}
                onPress={() => setBrushSize(sz)}
              >
                <Text style={styles.toolText}>{sz}px</Text>
              </Pressable>
            ))}
            <Pressable
              style={styles.toolBtn}
              onPress={() => socket.emit('doodl:drawing:undo')}
            >
              <Text style={styles.toolText}>Undo</Text>
            </Pressable>
            <Pressable
              style={styles.toolBtn}
              onPress={() => socket.emit('doodl:drawing:clear')}
            >
              <Text style={[styles.toolText, { color: colors.error }]}>Clear</Text>
            </Pressable>
          </View>
        </View>
      )}

      {/* Guesser Input */}
      {!isDrawer && state.phase === 'DRAWING' && (
        <View style={styles.guessCard}>
          {hasGuessed ? (
            <Text style={styles.guessedBanner}>
              🎉 You guessed it! Waiting for everyone else…
            </Text>
          ) : (
            <View style={styles.guessRow}>
              <TextInput
                value={guessText}
                onChangeText={setGuessText}
                onSubmitEditing={submitGuess}
                returnKeyType="send"
                placeholder="Type your guess…"
                placeholderTextColor={colors.textMuted}
                autoCapitalize="none"
                style={styles.guessInput}
              />
              <Pressable style={styles.guessBtn} onPress={submitGuess}>
                <Text style={styles.guessBtnText}>Guess</Text>
              </Pressable>
            </View>
          )}
          {feedback ? <Text style={styles.feedbackText}>{feedback}</Text> : null}
        </View>
      )}

      {isHost && !isDrawer && state.phase === 'DRAWING' && (
        <Pressable
          style={styles.skipDrawerBtn}
          onPress={() => socket.emit('game:action', { action: 'skip-drawer' })}
        >
          <Text style={styles.skipDrawerText}>Host: Skip AFK Drawer</Text>
        </Pressable>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 14, gap: 12, alignItems: 'center', paddingBottom: 32 },
  topRow: {
    width: '100%',
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  roundLabel: { color: colors.textSecondary, fontSize: 12, fontWeight: '700' },
  wordDisplay: {
    color: colors.lime,
    fontSize: 18,
    fontWeight: '900',
    letterSpacing: 2,
    marginTop: 2,
  },
  wordSelectCard: {
    width: '100%',
    backgroundColor: colors.surface,
    borderRadius: 16,
    padding: 15,
    borderWidth: 1,
    borderColor: colors.orange,
    gap: 10,
  },
  wordSelectTitle: { color: colors.text, fontSize: 15, fontWeight: '900' },
  wordBtnsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  wordOptionBtn: {
    backgroundColor: colors.orange,
    paddingHorizontal: 15,
    paddingVertical: 10,
    borderRadius: 11,
  },
  wordOptionText: { color: '#fff', fontWeight: '900', fontSize: 14 },
  waitingText: { color: colors.textSecondary, fontSize: 13 },
  canvasBox: {
    borderRadius: 14,
    overflow: 'hidden',
    borderWidth: 2.5,
    borderColor: colors.border,
    backgroundColor: '#FFFFFF',
  },
  toolbarCard: {
    width: '100%',
    backgroundColor: colors.surface,
    borderRadius: 16,
    padding: 12,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 10,
  },
  paletteRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 6,
  },
  colorDot: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.25)',
  },
  colorDotActive: {
    borderColor: colors.lime,
    borderWidth: 3,
    transform: [{ scale: 1.12 }],
  },
  toolsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  toolBtn: {
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 9,
    backgroundColor: colors.surfaceSecondary,
    borderWidth: 1,
    borderColor: colors.border,
  },
  toolBtnActive: {
    borderColor: colors.orange,
    backgroundColor: 'rgba(255, 101, 72, 0.18)',
  },
  toolText: {
    color: colors.text,
    fontSize: 12,
    fontWeight: '800',
    textTransform: 'capitalize',
  },
  guessCard: {
    width: '100%',
    backgroundColor: colors.surface,
    borderRadius: 15,
    padding: 12,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 8,
  },
  guessRow: { flexDirection: 'row', gap: 8 },
  guessInput: {
    flex: 1,
    backgroundColor: colors.bgSecondary,
    color: colors.text,
    paddingHorizontal: 13,
    paddingVertical: 10,
    borderRadius: 11,
    borderWidth: 1,
    borderColor: colors.border,
    fontSize: 14,
  },
  guessBtn: {
    backgroundColor: colors.orange,
    paddingHorizontal: 18,
    justifyContent: 'center',
    borderRadius: 11,
  },
  guessBtnText: { color: '#fff', fontWeight: '900', fontSize: 14 },
  guessedBanner: {
    color: colors.lime,
    fontWeight: '900',
    fontSize: 14,
    textAlign: 'center',
  },
  feedbackText: { color: colors.warning, fontSize: 12, fontWeight: '700' },
  skipDrawerBtn: { paddingVertical: 6 },
  skipDrawerText: { color: colors.textMuted, fontSize: 12, fontWeight: '700' },
});
