import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  PanResponder,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Circle, Ellipse, G, Line, Path, Rect } from 'react-native-svg';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  DOODL_BRUSH_SIZES,
  DOODL_PALETTE,
  type DoodlPoint,
  type DoodlPrivateState,
  type DoodlState,
  type DoodlStroke,
  type DoodlTool,
  type RoomState,
} from '@chaos/shared';
import { ArcadeButton, ArcadeCard } from '../arcade/ArcadeUI';
import { CountdownTimer } from '../arcade/CountdownTimer';
import { getChaosSocket } from '../../lib/socket';
import { chaosSound } from '../../lib/sound';
import { colors } from '../../theme/colors';
import { triggerHaptic } from '../../lib/feedback';

const SHAPE_TOOLS = new Set<DoodlTool>(['line', 'rect', 'circle']);

interface Props {
  room: RoomState;
  state: DoodlState;
  priv: DoodlPrivateState | null;
  playerId: string | null;
  isHost: boolean;
}

const VIRTUAL_W = 800;
const VIRTUAL_H = 500; // 16:10 matching web DoodlCanvas

function hashString(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function computeSprayDots(stroke: DoodlStroke): Array<{ x: number; y: number; r: number }> {
  const dots: Array<{ x: number; y: number; r: number }> = [];
  const lineWidth = Math.max(1.5, stroke.size);
  const radius = Math.max(6, lineWidth * 1.6);
  const dotsPerPoint = Math.min(24, Math.max(8, Math.round(stroke.size * 0.95)));
  const dotRadius = Math.max(1.1, lineWidth * 0.11);
  let seed = hashString(stroke.id);
  const nextRand = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  // Sample points so ultra-long strokes stay silky smooth at 60fps
  const step = Math.max(1, Math.ceil(stroke.points.length / 45));
  for (let i = 0; i < stroke.points.length; i += step) {
    const pt = stroke.points[i]!;
    const cx = pt.x * VIRTUAL_W;
    const cy = pt.y * VIRTUAL_H;
    for (let d = 0; d < dotsPerPoint; d++) {
      const angle = nextRand() * Math.PI * 2;
      const dist = Math.sqrt(nextRand()) * radius;
      dots.push({
        x: cx + Math.cos(angle) * dist,
        y: cy + Math.sin(angle) * dist,
        r: dotRadius,
      });
    }
  }
  return dots;
}

function pointsToSmoothSvgPath(points: DoodlPoint[]): string {
  if (points.length === 0) return '';
  const first = points[0]!;
  const x0 = (first.x * VIRTUAL_W).toFixed(1);
  const y0 = (first.y * VIRTUAL_H).toFixed(1);
  if (points.length === 1) return `M ${x0} ${y0} L ${x0} ${y0}`;

  let d = `M ${x0} ${y0}`;
  for (let i = 1; i < points.length - 1; i++) {
    const curr = points[i]!;
    const next = points[i + 1]!;
    const cx = (curr.x * VIRTUAL_W).toFixed(1);
    const cy = (curr.y * VIRTUAL_H).toFixed(1);
    const mx = (((curr.x + next.x) / 2) * VIRTUAL_W).toFixed(1);
    const my = (((curr.y + next.y) / 2) * VIRTUAL_H).toFixed(1);
    d += ` Q ${cx} ${cy} ${mx} ${my}`;
  }
  const last = points[points.length - 1]!;
  d += ` L ${(last.x * VIRTUAL_W).toFixed(1)} ${(last.y * VIRTUAL_H).toFixed(1)}`;
  return d;
}

export function DoodlView({ room, state, priv, playerId, isHost }: Props) {
  const socket = getChaosSocket();
  const { width, height } = useWindowDimensions();

  const [fullscreen, setFullscreen] = useState(false);
  const [drawingActive, setDrawingActive] = useState(false);
  const maxFsW = Math.min(width - 16, 680);
  const maxFsH = Math.max(220, height - 240);
  const canvasW = fullscreen
    ? Math.min(maxFsW, Math.round(maxFsH * (VIRTUAL_W / VIRTUAL_H)))
    : Math.min(width - 22, 480);
  const canvasH = Math.round(canvasW * (VIRTUAL_H / VIRTUAL_W));

  const isDrawer = state.currentDrawerId === playerId;
  const canDraw = isDrawer && state.phase === 'DRAWING';
  const hasGuessed = Boolean(playerId && state.guessedPlayerIds.includes(playerId));
  const allowCustomWord =
    room.settings.doodlSettings?.allowCustomPlayerWord !== false;

  const [strokes, setStrokes] = useState<DoodlStroke[]>([]);
  const [tool, setTool] = useState<DoodlTool>('pencil');
  const [brushColor, setBrushColor] = useState<string>(DOODL_PALETTE[0].hex);
  const [brushSize, setBrushSize] = useState<number>(6);
  const [opacity, setOpacity] = useState<number>(1);
  const [shapeFilled, setShapeFilled] = useState(false);
  const [customWordInput, setCustomWordInput] = useState('');
  const [guessText, setGuessText] = useState('');
  const [feedback, setFeedback] = useState<{ status: string; message: string } | null>(
    null
  );

  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const activeStrokeIdRef = useRef<string | null>(null);
  const grantOriginRef = useRef<{ x: number; y: number } | null>(null);
  const lastPointRef = useRef<DoodlPoint | null>(null);
  const lastEmittedPointRef = useRef<DoodlPoint | null>(null);
  const lastEmitRef = useRef(0);
  const feedbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const drawStateRef = useRef({
    canDraw,
    playerId: playerId ?? '',
    tool,
    brushColor,
    brushSize,
    opacity,
    shapeFilled,
    canvasW,
    canvasH,
  });
  drawStateRef.current = {
    canDraw,
    playerId: playerId ?? '',
    tool,
    brushColor,
    brushSize,
    opacity,
    shapeFilled,
    canvasW,
    canvasH,
  };

  useEffect(() => {
    if (!canDraw) {
      activeStrokeIdRef.current = null;
      grantOriginRef.current = null;
      lastPointRef.current = null;
      lastEmittedPointRef.current = null;
      setDrawingActive(false);
      scrollRef.current?.setNativeProps({ scrollEnabled: true });
    }
  }, [canDraw]);

  useEffect(() => {
    const showFeedback = (fb: { status: string; message: string }) => {
      setFeedback(fb);
      if (fb.status === 'correct') {
        triggerHaptic('success');
        chaosSound.chime();
      } else if (fb.status === 'close') {
        triggerHaptic('light');
        chaosSound.click();
      } else {
        triggerHaptic('light');
      }
      if (feedbackTimerRef.current) clearTimeout(feedbackTimerRef.current);
      feedbackTimerRef.current = setTimeout(() => {
        setFeedback((cur) => (cur?.message === fb.message ? null : cur));
      }, 3000);
    };

    const onStart = (stroke: DoodlStroke) => {
      if (!stroke?.id || !Array.isArray(stroke.points)) return;
      setStrokes((prev) => [...prev.filter((s) => s.id !== stroke.id), stroke]);
    };
    const onMove = ({ strokeId, point }: { strokeId: string; point: DoodlPoint }) => {
      if (!strokeId || !point) return;
      setStrokes((prev) =>
        prev.map((s) => {
          if (s.id !== strokeId) return s;
          const nextPoints = SHAPE_TOOLS.has(s.tool)
            ? [s.points[0] ?? point, point]
            : [...s.points, point];
          return { ...s, points: nextPoints };
        })
      );
    };
    const onSync = ({ strokes: synced }: { strokes: DoodlStroke[] }) => {
      setStrokes(Array.isArray(synced) ? synced : []);
    };
    const onClear = () => setStrokes([]);

    socket.on('doodl:drawing:start', onStart);
    socket.on('doodl:drawing:move', onMove);
    socket.on('doodl:drawing:sync', onSync);
    socket.on('doodl:drawing:clear', onClear);
    socket.on('doodl:guess:feedback', showFeedback);

    // Sync strokes + private word state when mounting or returning from Chat/Squad tabs
    socket.emit('game:action', { action: 'sync' });

    return () => {
      socket.off('doodl:drawing:start', onStart);
      socket.off('doodl:drawing:move', onMove);
      socket.off('doodl:drawing:sync', onSync);
      socket.off('doodl:drawing:clear', onClear);
      socket.off('doodl:guess:feedback', showFeedback);
      if (feedbackTimerRef.current) clearTimeout(feedbackTimerRef.current);
    };
  }, [socket]);

  useEffect(() => {
    if (state.phase === 'WORD_SELECTION') {
      setStrokes([]);
      setFeedback(null);
      setCustomWordInput('');
      setGuessText('');
    } else if (state.phase === 'ROUND_END') {
      chaosSound.reveal();
    }
  }, [state.phase, state.round, state.currentDrawerId]);

  useEffect(() => {
    if (state.phase !== 'DRAWING' || !state.endsAt) return;
    const interval = setInterval(() => {
      const secs = Math.ceil((state.endsAt! - Date.now()) / 1000);
      if (secs > 0 && secs <= 5) {
        chaosSound.tick();
      }
    }, 1000);
    return () => clearInterval(interval);
  }, [state.phase, state.endsAt]);

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => drawStateRef.current.canDraw,
        onStartShouldSetPanResponderCapture: () => drawStateRef.current.canDraw,
        onMoveShouldSetPanResponder: () => drawStateRef.current.canDraw,
        onMoveShouldSetPanResponderCapture: () => drawStateRef.current.canDraw,
        onPanResponderTerminationRequest: () => false,
        onShouldBlockNativeResponder: () => true,
        onPanResponderGrant: (evt) => {
          const cur = drawStateRef.current;
          if (!cur.canDraw) return;
          scrollRef.current?.setNativeProps({ scrollEnabled: false });
          setDrawingActive(true);
          const { locationX, locationY, pageX, pageY } = evt.nativeEvent;
          grantOriginRef.current = { x: pageX - locationX, y: pageY - locationY };
          const pt: DoodlPoint = {
            x: Math.min(1, Math.max(0, locationX / cur.canvasW)),
            y: Math.min(1, Math.max(0, locationY / cur.canvasH)),
          };
          const id = `str-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
          const isShape = SHAPE_TOOLS.has(cur.tool);
          const newStroke: DoodlStroke = {
            id,
            playerId: cur.playerId,
            tool: cur.tool,
            color: cur.tool === 'eraser' ? '#FFFFFF' : cur.brushColor,
            size: cur.brushSize,
            points: [pt],
            filled: isShape ? cur.shapeFilled : undefined,
            opacity: cur.tool === 'eraser' ? 1 : cur.opacity,
          };

          lastPointRef.current = pt;
          lastEmittedPointRef.current = pt;
          lastEmitRef.current = Date.now();
          setStrokes((prev) => [...prev, newStroke]);
          socket.emit('doodl:drawing:start', {
            id,
            tool: cur.tool,
            color: newStroke.color,
            size: cur.brushSize,
            point: pt,
            filled: newStroke.filled,
            opacity: newStroke.opacity,
          });

          if (cur.tool === 'fill') {
            socket.emit('doodl:drawing:end', { strokeId: id });
            activeStrokeIdRef.current = null;
            grantOriginRef.current = null;
            lastPointRef.current = null;
            lastEmittedPointRef.current = null;
          } else {
            activeStrokeIdRef.current = id;
          }
        },
        onPanResponderMove: (evt) => {
          const cur = drawStateRef.current;
          const strokeId = activeStrokeIdRef.current;
          if (!cur.canDraw || !strokeId) return;

          const origin = grantOriginRef.current;
          const relX = origin
            ? evt.nativeEvent.pageX - origin.x
            : evt.nativeEvent.locationX;
          const relY = origin
            ? evt.nativeEvent.pageY - origin.y
            : evt.nativeEvent.locationY;
          const pt: DoodlPoint = {
            x: Math.min(1, Math.max(0, relX / cur.canvasW)),
            y: Math.min(1, Math.max(0, relY / cur.canvasH)),
          };
          lastPointRef.current = pt;
          setStrokes((prev) =>
            prev.map((s) => {
              if (s.id !== strokeId) return s;
              const nextPoints = SHAPE_TOOLS.has(s.tool)
                ? [s.points[0] ?? pt, pt]
                : [...s.points, pt];
              return { ...s, points: nextPoints };
            })
          );

          const now = Date.now();
          if (now - lastEmitRef.current >= 20) {
            lastEmitRef.current = now;
            lastEmittedPointRef.current = pt;
            socket.emit('doodl:drawing:move', { strokeId, point: pt });
          }
        },
        onPanResponderRelease: () => {
          scrollRef.current?.setNativeProps({ scrollEnabled: true });
          setDrawingActive(false);
          const strokeId = activeStrokeIdRef.current;
          if (strokeId) {
            const lastPt = lastPointRef.current;
            const lastEmitted = lastEmittedPointRef.current;
            if (
              lastPt &&
              (!lastEmitted || lastPt.x !== lastEmitted.x || lastPt.y !== lastEmitted.y)
            ) {
              socket.emit('doodl:drawing:move', { strokeId, point: lastPt });
            }
            socket.emit('doodl:drawing:end', { strokeId });
            activeStrokeIdRef.current = null;
          }
          grantOriginRef.current = null;
          lastPointRef.current = null;
          lastEmittedPointRef.current = null;
        },
        onPanResponderTerminate: () => {
          scrollRef.current?.setNativeProps({ scrollEnabled: true });
          setDrawingActive(false);
          const strokeId = activeStrokeIdRef.current;
          if (strokeId) {
            const lastPt = lastPointRef.current;
            const lastEmitted = lastEmittedPointRef.current;
            if (
              lastPt &&
              (!lastEmitted || lastPt.x !== lastEmitted.x || lastPt.y !== lastEmitted.y)
            ) {
              socket.emit('doodl:drawing:move', { strokeId, point: lastPt });
            }
            socket.emit('doodl:drawing:end', { strokeId });
            activeStrokeIdRef.current = null;
          }
          grantOriginRef.current = null;
          lastPointRef.current = null;
          lastEmittedPointRef.current = null;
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
        setFeedback({ status: 'blocked', message: res.error });
      }
    });
  };

  const selectWord = (word: string) => {
    const clean = word.trim();
    if (clean.length < 2) return;
    triggerHaptic('medium');
    socket.emit('game:action', {
      action: 'select-word',
      data: { word: clean },
    });
  };

  const spacedHint = state.wordHint
    ? `${state.wordHint.split('').join(' ')} (${state.wordLength})`
    : `${state.wordLength} letters`;

  const renderSvgCanvas = () => {
    // Render background fill strokes behind drawing strokes so fills never hide prior art
    const lastFillIdx = strokes.reduce(
      (acc, st, i) => (st.tool === 'fill' ? i : acc),
      -1
    );
    const bgFill = lastFillIdx >= 0 ? strokes[lastFillIdx] : null;
    const fgStrokes = strokes.filter((st) => st.tool !== 'fill');

    return (
      <View
        pointerEvents="box-only"
        style={[styles.canvasBox, { width: canvasW, height: canvasH }]}
        {...panResponder.panHandlers}
      >
        <Svg
          pointerEvents="none"
          width={canvasW}
          height={canvasH}
          viewBox={`0 0 ${VIRTUAL_W} ${VIRTUAL_H}`}
        >
          <Rect x={0} y={0} width={VIRTUAL_W} height={VIRTUAL_H} fill="#FFFFFF" />
          {bgFill && (
            <Rect
              x={0}
              y={0}
              width={VIRTUAL_W}
              height={VIRTUAL_H}
              fill={bgFill.color}
              opacity={bgFill.opacity ?? 1}
            />
          )}
          {fgStrokes.map((st) => {
            const strokeColor = st.tool === 'eraser' ? '#FFFFFF' : st.color;
            const alpha = st.tool === 'eraser' ? 1 : (st.opacity ?? 1);
            const sw = Math.max(2, st.size * 1.25);

            if (st.tool === 'spray') {
              const sprayDots = computeSprayDots(st);
              return (
                <G key={st.id} opacity={alpha}>
                  {sprayDots.map((dot, idx) => (
                    <Circle
                      key={idx}
                      cx={dot.x}
                      cy={dot.y}
                      r={dot.r}
                      fill={strokeColor}
                    />
                  ))}
                </G>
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
                  strokeWidth={sw}
                  strokeLinecap="round"
                  opacity={alpha}
                />
              );
            }
            if (st.tool === 'rect' && st.points.length >= 2) {
              const p0 = st.points[0]!;
              const p1 = st.points[st.points.length - 1]!;
              return (
                <Rect
                  key={st.id}
                  x={Math.min(p0.x, p1.x) * VIRTUAL_W}
                  y={Math.min(p0.y, p1.y) * VIRTUAL_H}
                  width={Math.abs(p1.x - p0.x) * VIRTUAL_W}
                  height={Math.abs(p1.y - p0.y) * VIRTUAL_H}
                  fill={st.filled ? strokeColor : 'none'}
                  stroke={strokeColor}
                  strokeWidth={sw}
                  opacity={alpha}
                />
              );
            }
            if (st.tool === 'circle' && st.points.length >= 2) {
              const p0 = st.points[0]!;
              const p1 = st.points[st.points.length - 1]!;
              const cx = ((p0.x + p1.x) / 2) * VIRTUAL_W;
              const cy = ((p0.y + p1.y) / 2) * VIRTUAL_H;
              const rx = Math.max(0.5, (Math.abs(p1.x - p0.x) / 2) * VIRTUAL_W);
              const ry = Math.max(0.5, (Math.abs(p1.y - p0.y) / 2) * VIRTUAL_H);
              return (
                <Ellipse
                  key={st.id}
                  cx={cx}
                  cy={cy}
                  rx={rx}
                  ry={ry}
                  fill={st.filled ? strokeColor : 'none'}
                  stroke={strokeColor}
                  strokeWidth={sw}
                  opacity={alpha}
                />
              );
            }
            return (
              <Path
                key={st.id}
                d={pointsToSmoothSvgPath(st.points)}
                stroke={strokeColor}
                strokeWidth={sw}
                strokeLinecap="round"
                strokeLinejoin="round"
                fill="none"
                opacity={alpha}
              />
            );
          })}
        </Svg>
      </View>
    );
  };

  const renderToolbar = () => (
    <ArcadeCard style={styles.toolbarCard}>
      {/* 24-Color Scrollable Palette */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: 7, paddingVertical: 2 }}
      >
        {DOODL_PALETTE.map((sw) => {
          const active = brushColor === sw.hex && tool !== 'eraser';
          return (
            <Pressable
              key={sw.hex}
              style={[
                styles.colorDot,
                { backgroundColor: sw.hex },
                active && styles.colorDotActive,
              ]}
              onPress={() => {
                if (tool === 'eraser') setTool('pencil');
                setBrushColor(sw.hex);
              }}
            />
          );
        })}
      </ScrollView>

      {/* All 7 Tools + Fill/Outline Toggle */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: 6 }}
      >
        {(
          ['pencil', 'spray', 'fill', 'line', 'rect', 'circle', 'eraser'] as DoodlTool[]
        ).map((t) => (
          <Pressable
            key={t}
            style={[styles.toolBtn, tool === t && styles.toolBtnActive]}
            onPress={() => setTool(t)}
          >
            <Text style={styles.toolText}>{t}</Text>
          </Pressable>
        ))}

        {(tool === 'rect' || tool === 'circle') && (
          <Pressable
            style={[styles.toolBtn, shapeFilled && styles.toolBtnActive]}
            onPress={() => setShapeFilled((f) => !f)}
          >
            <Text style={styles.toolText}>
              {shapeFilled ? '■ Filled' : '□ Outline'}
            </Text>
          </Pressable>
        )}
      </ScrollView>

      {/* Brush Sizes, Opacity, Undo / Redo / Clear */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: 6 }}
      >
        {DOODL_BRUSH_SIZES.map((sz) => (
          <Pressable
            key={sz}
            style={[styles.toolBtn, brushSize === sz && styles.toolBtnActive]}
            onPress={() => setBrushSize(sz)}
          >
            <Text style={styles.toolText}>{sz}px</Text>
          </Pressable>
        ))}

        {[
          { l: '100%', v: 1 },
          { l: '60%', v: 0.6 },
          { l: '30%', v: 0.3 },
        ].map((op) => (
          <Pressable
            key={op.l}
            style={[styles.toolBtn, opacity === op.v && styles.toolBtnActive]}
            onPress={() => setOpacity(op.v)}
          >
            <Text style={styles.toolText}>{op.l}</Text>
          </Pressable>
        ))}

        <Pressable
          style={styles.toolBtn}
          onPress={() => socket.emit('doodl:drawing:undo')}
        >
          <Text style={styles.toolText}>↶ Undo</Text>
        </Pressable>
        <Pressable
          style={styles.toolBtn}
          onPress={() => socket.emit('doodl:drawing:redo')}
        >
          <Text style={styles.toolText}>↷ Redo</Text>
        </Pressable>
        <Pressable
          style={styles.toolBtn}
          onPress={() => {
            setStrokes([]);
            socket.emit('doodl:drawing:clear');
          }}
        >
          <Text style={[styles.toolText, { color: colors.error }]}>✕ Clear</Text>
        </Pressable>
      </ScrollView>
    </ArcadeCard>
  );

  return (
    <>
      <ScrollView
        ref={scrollRef}
        contentContainerStyle={styles.container}
        scrollEnabled={!drawingActive}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.topRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.roundLabel}>
              Round {state.round}/{state.totalRounds} • Artist:{' '}
              {state.currentDrawerName ?? '...'}
            </Text>
            <Text style={styles.wordDisplay}>
              {isDrawer && priv?.secretWord
                ? `DRAW: ${priv.secretWord.toUpperCase()}`
                : state.revealedWord
                  ? `ANSWER: ${state.revealedWord.toUpperCase()}`
                  : spacedHint}
            </Text>
          </View>

          <Pressable
            style={styles.fsBtn}
            onPress={() => setFullscreen(true)}
          >
            <Ionicons name="expand" size={17} color={colors.text} />
          </Pressable>
        </View>

        <CountdownTimer
          endsAt={state.endsAt}
          totalSeconds={
            state.phase === 'WORD_SELECTION'
              ? allowCustomWord
                ? 30
                : 15
              : state.phase === 'ROUND_END'
                ? 5
                : room.settings.doodlSettings?.drawTime || 80
          }
        />

        {/* Word Selection */}
        {state.phase === 'WORD_SELECTION' && (
          <ArcadeCard accentBorder={colors.orange} style={{ width: '100%', gap: 11 }}>
            {isDrawer ? (
              <>
                <Text style={styles.wordSelectTitle}>
                  🎨 Choose Your Secret Word:
                </Text>
                {priv?.wordOptions && priv.wordOptions.length > 0 ? (
                  <View style={styles.wordBtnsRow}>
                    {priv.wordOptions.map((w) => (
                      <ArcadeButton
                        key={w}
                        label={w}
                        size="sm"
                        onPress={() => selectWord(w)}
                      />
                    ))}
                  </View>
                ) : (
                  <Text style={styles.waitingText}>
                    Loading word options…
                  </Text>
                )}

                {allowCustomWord && (
                  <View style={styles.guessRow}>
                    <TextInput
                      value={customWordInput}
                      onChangeText={setCustomWordInput}
                      placeholder="Or type your own secret word…"
                      placeholderTextColor={colors.textMuted}
                      maxLength={32}
                      style={styles.guessInput}
                    />
                    <ArcadeButton
                      label="Use"
                      variant="purple"
                      size="sm"
                      disabled={customWordInput.trim().length < 2}
                      onPress={() => selectWord(customWordInput)}
                    />
                  </View>
                )}
              </>
            ) : (
              <Text style={styles.waitingText}>
                🎨 {state.currentDrawerName ?? 'Artist'} is picking a secret word…
              </Text>
            )}
          </ArcadeCard>
        )}

        {/* Round End Banner */}
        {state.phase === 'ROUND_END' && state.revealedWord && (
          <ArcadeCard accentBorder={colors.lime} style={{ width: '100%', gap: 4 }}>
            <Text style={styles.guessedBanner}>
              🎯 The word was: {state.revealedWord.toUpperCase()}
            </Text>
          </ArcadeCard>
        )}

        {renderSvgCanvas()}

        {canDraw && renderToolbar()}

        {/* Guesser Bar */}
        {!isDrawer && state.phase === 'DRAWING' && (
          <ArcadeCard style={{ width: '100%', gap: 8 }}>
            {hasGuessed ? (
              <Text style={styles.guessedBanner}>
                🎉 You nailed it! Keep quiet so others don&apos;t get spoiled!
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
                  maxLength={64}
                  style={styles.guessInput}
                />
                <ArcadeButton label="Guess" size="sm" onPress={submitGuess} />
              </View>
            )}
            {feedback && (
              <Text
                style={[
                  styles.feedbackText,
                  feedback.status === 'correct' && { color: colors.lime },
                  feedback.status === 'blocked' && { color: colors.error },
                  feedback.status === 'miss' && { color: colors.textSecondary },
                ]}
              >
                {feedback.message}
              </Text>
            )}
          </ArcadeCard>
        )}

        {((isDrawer && state.phase === 'DRAWING') ||
          (isHost && (state.phase === 'DRAWING' || state.phase === 'WORD_SELECTION'))) && (
          <ArcadeButton
            label={
              state.phase === 'WORD_SELECTION'
                ? 'Host: Skip AFK Artist'
                : isDrawer
                  ? 'End My Turn Early'
                  : 'Host: Skip AFK Artist'
            }
            variant="ghost"
            size="sm"
            onPress={() => socket.emit('game:action', { action: 'skip-drawer' })}
          />
        )}
      </ScrollView>

      {/* Fullscreen Studio Modal */}
      <Modal
        visible={fullscreen}
        animationType="slide"
        onRequestClose={() => setFullscreen(false)}
      >
        <SafeAreaView style={styles.fsScreen}>
          <KeyboardAvoidingView
            style={{ flex: 1, gap: 10 }}
            behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          >
            <View style={styles.fsHeader}>
              <Text style={styles.wordDisplay}>
                {isDrawer && priv?.secretWord
                  ? priv.secretWord.toUpperCase()
                  : spacedHint}
              </Text>
              <ArcadeButton
                label="Exit Fullscreen"
                variant="secondary"
                size="sm"
                onPress={() => setFullscreen(false)}
              />
            </View>
            <View style={{ alignItems: 'center', maxHeight: height - 200 }}>
              {renderSvgCanvas()}
            </View>
            {canDraw ? (
              <View style={{ paddingHorizontal: 10 }}>{renderToolbar()}</View>
            ) : (
              !isDrawer &&
              !hasGuessed && (
                <View style={[styles.guessRow, { paddingHorizontal: 14 }]}>
                  <TextInput
                    value={guessText}
                    onChangeText={setGuessText}
                    onSubmitEditing={submitGuess}
                    placeholder="Type your guess…"
                    placeholderTextColor={colors.textMuted}
                    style={styles.guessInput}
                  />
                  <ArcadeButton label="Guess" size="sm" onPress={submitGuess} />
                </View>
              )
            )}
          </KeyboardAvoidingView>
        </SafeAreaView>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  container: { padding: 14, gap: 11, alignItems: 'center', paddingBottom: 32 },
  topRow: {
    width: '100%',
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  roundLabel: { color: colors.textSecondary, fontSize: 12, fontWeight: '800' },
  wordDisplay: {
    color: colors.lime,
    fontSize: 17,
    fontWeight: '900',
    letterSpacing: 1.5,
    marginTop: 2,
  },
  fsBtn: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: '#22212A',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.border,
  },
  wordSelectTitle: { color: colors.text, fontSize: 15.5, fontWeight: '900' },
  wordBtnsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  waitingText: { color: colors.textSecondary, fontSize: 13 },
  canvasBox: {
    borderRadius: 14,
    overflow: 'hidden',
    borderWidth: 2.5,
    borderColor: 'rgba(255,255,255,0.18)',
    backgroundColor: '#FFFFFF',
  },
  toolbarCard: { width: '100%', padding: 11, gap: 9 },
  colorDot: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.28)',
  },
  colorDotActive: {
    borderColor: colors.lime,
    borderWidth: 3,
    transform: [{ scale: 1.12 }],
  },
  toolBtn: {
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 9,
    backgroundColor: '#22212A',
    borderWidth: 1,
    borderColor: colors.border,
  },
  toolBtnActive: {
    borderColor: colors.orange,
    backgroundColor: 'rgba(255, 101, 72, 0.20)',
  },
  toolText: {
    color: colors.text,
    fontSize: 11.5,
    fontWeight: '900',
    textTransform: 'capitalize',
  },
  guessRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  guessInput: {
    flex: 1,
    backgroundColor: '#131318',
    color: colors.text,
    paddingHorizontal: 13,
    paddingVertical: 10,
    borderRadius: 11,
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.12)',
    fontSize: 14,
  },
  guessedBanner: {
    color: colors.lime,
    fontWeight: '900',
    fontSize: 14,
    textAlign: 'center',
  },
  feedbackText: { color: colors.warning, fontSize: 12, fontWeight: '800' },
  fsScreen: {
    flex: 1,
    backgroundColor: colors.bg,
    justifyContent: 'space-between',
    paddingVertical: 10,
  },
  fsHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
  },
});
