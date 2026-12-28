import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Keyboard,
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
import Svg, { Circle, Ellipse, G, Line, Path, Polygon, Rect } from 'react-native-svg';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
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

type DockTab = 'draw' | 'shapes' | 'colors' | 'brush';

const SHAPE_TOOLS = new Set<DoodlTool>([
  'line',
  'arrow',
  'rect',
  'circle',
  'triangle',
  'star',
]);

const FILLABLE_SHAPES = new Set<DoodlTool>(['rect', 'circle', 'triangle', 'star']);

const DRAW_TOOL_LIST: Array<{
  id: DoodlTool;
  label: string;
  icon: React.ComponentProps<typeof Ionicons>['name'];
}> = [
  { id: 'pencil', label: 'Pencil', icon: 'pencil' },
  { id: 'marker', label: 'Marker', icon: 'brush' },
  { id: 'spray', label: 'Spray', icon: 'sparkles' },
  { id: 'fill', label: 'Fill', icon: 'color-fill' },
  { id: 'eraser', label: 'Eraser', icon: 'backspace-outline' },
];

const SHAPE_TOOL_LIST: Array<{
  id: DoodlTool;
  label: string;
  icon: React.ComponentProps<typeof Ionicons>['name'];
}> = [
  { id: 'line', label: 'Line', icon: 'remove-outline' },
  { id: 'arrow', label: 'Arrow', icon: 'arrow-forward-outline' },
  { id: 'rect', label: 'Rect', icon: 'square-outline' },
  { id: 'circle', label: 'Circle', icon: 'ellipse-outline' },
  { id: 'triangle', label: 'Tri', icon: 'triangle-outline' },
  { id: 'star', label: 'Star', icon: 'star-outline' },
];

const BRUSH_PRESETS = [3, 6, 12, 20, 32, 44] as const;
const OPACITY_PRESETS = [
  { l: '100%', v: 1 },
  { l: '70%', v: 0.7 },
  { l: '40%', v: 0.4 },
  { l: '20%', v: 0.2 },
] as const;

interface Props {
  room: RoomState;
  state: DoodlState;
  priv: DoodlPrivateState | null;
  playerId: string | null;
  isHost: boolean;
  header?: React.ReactNode;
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

function starPolygonPoints(cx: number, cy: number, rx: number, ry: number): string {
  const pts: string[] = [];
  const spikes = 5;
  const inner = 0.42;
  for (let i = 0; i < spikes * 2; i++) {
    const angle = -Math.PI / 2 + (i * Math.PI) / spikes;
    const scale = i % 2 === 0 ? 1 : inner;
    pts.push(
      `${(cx + Math.cos(angle) * rx * scale).toFixed(1)},${(cy + Math.sin(angle) * ry * scale).toFixed(1)}`
    );
  }
  return pts.join(' ');
}

function renderSingleSvgStroke(st: DoodlStroke, key: string) {
  const strokeColor = st.tool === 'eraser' ? '#FFFFFF' : st.color;
  const baseAlpha = st.tool === 'eraser' ? 1 : (st.opacity ?? 1);
  const alpha = st.tool === 'marker' ? baseAlpha * 0.45 : baseAlpha;
  const baseSw = Math.max(2, st.size * 1.25);
  const sw = st.tool === 'marker' ? baseSw * 1.65 : baseSw;

  if (st.tool === 'spray') {
    const sprayDots = computeSprayDots(st);
    return (
      <G key={key} opacity={alpha}>
        {sprayDots.map((dot, idx) => (
          <Circle key={idx} cx={dot.x} cy={dot.y} r={dot.r} fill={strokeColor} />
        ))}
      </G>
    );
  }

  if (st.tool === 'line' && st.points.length >= 2) {
    const p0 = st.points[0]!;
    const p1 = st.points[st.points.length - 1]!;
    return (
      <Line
        key={key}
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

  if (st.tool === 'arrow' && st.points.length >= 2) {
    const p0 = st.points[0]!;
    const p1 = st.points[st.points.length - 1]!;
    const x1 = p0.x * VIRTUAL_W;
    const y1 = p0.y * VIRTUAL_H;
    const x2 = p1.x * VIRTUAL_W;
    const y2 = p1.y * VIRTUAL_H;
    const angle = Math.atan2(y2 - y1, x2 - x1);
    const headLen = Math.max(12, sw * 2.8);
    const hx1 = x2 - headLen * Math.cos(angle - Math.PI / 6);
    const hy1 = y2 - headLen * Math.sin(angle - Math.PI / 6);
    const hx2 = x2 - headLen * Math.cos(angle + Math.PI / 6);
    const hy2 = y2 - headLen * Math.sin(angle + Math.PI / 6);
    return (
      <G key={key} opacity={alpha}>
        <Line
          x1={x1}
          y1={y1}
          x2={x2}
          y2={y2}
          stroke={strokeColor}
          strokeWidth={sw}
          strokeLinecap="round"
        />
        <Polygon
          points={`${x2.toFixed(1)},${y2.toFixed(1)} ${hx1.toFixed(1)},${hy1.toFixed(1)} ${hx2.toFixed(1)},${hy2.toFixed(1)}`}
          fill={strokeColor}
        />
      </G>
    );
  }

  if (st.tool === 'rect' && st.points.length >= 2) {
    const p0 = st.points[0]!;
    const p1 = st.points[st.points.length - 1]!;
    return (
      <Rect
        key={key}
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
        key={key}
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

  if (st.tool === 'triangle' && st.points.length >= 2) {
    const p0 = st.points[0]!;
    const p1 = st.points[st.points.length - 1]!;
    const minX = Math.min(p0.x, p1.x) * VIRTUAL_W;
    const maxX = Math.max(p0.x, p1.x) * VIRTUAL_W;
    const minY = Math.min(p0.y, p1.y) * VIRTUAL_H;
    const maxY = Math.max(p0.y, p1.y) * VIRTUAL_H;
    const points = `${((minX + maxX) / 2).toFixed(1)},${minY.toFixed(1)} ${maxX.toFixed(1)},${maxY.toFixed(1)} ${minX.toFixed(1)},${maxY.toFixed(1)}`;
    return (
      <Polygon
        key={key}
        points={points}
        fill={st.filled ? strokeColor : 'none'}
        stroke={strokeColor}
        strokeWidth={sw}
        strokeLinejoin="round"
        opacity={alpha}
      />
    );
  }

  if (st.tool === 'star' && st.points.length >= 2) {
    const p0 = st.points[0]!;
    const p1 = st.points[st.points.length - 1]!;
    const cx = ((p0.x + p1.x) / 2) * VIRTUAL_W;
    const cy = ((p0.y + p1.y) / 2) * VIRTUAL_H;
    const rx = Math.max(2, (Math.abs(p1.x - p0.x) / 2) * VIRTUAL_W);
    const ry = Math.max(2, (Math.abs(p1.y - p0.y) / 2) * VIRTUAL_H);
    return (
      <Polygon
        key={key}
        points={starPolygonPoints(cx, cy, rx, ry)}
        fill={st.filled ? strokeColor : 'none'}
        stroke={strokeColor}
        strokeWidth={sw}
        strokeLinejoin="round"
        opacity={alpha}
      />
    );
  }

  return (
    <Path
      key={key}
      d={pointsToSmoothSvgPath(st.points)}
      stroke={strokeColor}
      strokeWidth={sw}
      strokeLinecap="round"
      strokeLinejoin="round"
      fill="none"
      opacity={alpha}
    />
  );
}

export function DoodlView({ room, state, priv, playerId, isHost, header }: Props) {
  const socket = getChaosSocket();
  const { width, height } = useWindowDimensions();

  const [fullscreen, setFullscreen] = useState(false);
  const [drawingActive, setDrawingActive] = useState(false);
  const [keyboardHeight, setKeyboardHeight] = useState(0);
  const [isGuessFocused, setIsGuessFocused] = useState(false);

  const isDrawer = state.currentDrawerId === playerId;
  const canDraw = isDrawer && state.phase === 'DRAWING';
  const hasGuessed = Boolean(playerId && state.guessedPlayerIds.includes(playerId));
  const showGuessDock = !isDrawer && state.phase === 'DRAWING';
  const allowCustomWord =
    room.settings.doodlSettings?.allowCustomPlayerWord !== false;

  // Shrink canvas slightly when Android keyboard is open for guessers so drawing stays visible
  const maxFsW = Math.min(width - 16, 680);
  const maxFsH = Math.max(200, height - 240 - (Platform.OS === 'android' ? keyboardHeight : 0));
  const inlineTargetW = Math.min(width - 24, 480);
  const inlineW =
    showGuessDock && keyboardHeight > 0
      ? Math.min(inlineTargetW, Math.max(220, (height - keyboardHeight - 230) * (VIRTUAL_W / VIRTUAL_H)))
      : inlineTargetW;
  const canvasW = fullscreen
    ? Math.min(maxFsW, Math.round(maxFsH * (VIRTUAL_W / VIRTUAL_H)))
    : Math.round(inlineW);
  const canvasH = Math.round(canvasW * (VIRTUAL_H / VIRTUAL_W));

  const [strokes, setStrokes] = useState<DoodlStroke[]>([]);
  const [tool, setTool] = useState<DoodlTool>('pencil');
  const [dockTab, setDockTab] = useState<DockTab>('draw');
  const [brushColor, setBrushColor] = useState<string>(DOODL_PALETTE[0].hex);
  const [recentColors, setRecentColors] = useState<string[]>([
    DOODL_PALETTE[0].hex,
    '#E65C68',
    '#3478F6',
    '#16A36A',
    '#F59E0B',
  ]);
  const [brushSize, setBrushSize] = useState<number>(8);
  const [opacity, setOpacity] = useState<number>(1);
  const [shapeFilled, setShapeFilled] = useState(false);
  const [mirrorMode, setMirrorMode] = useState(false);
  const [showGrid, setShowGrid] = useState(false);
  const [customWordInput, setCustomWordInput] = useState('');
  const [guessText, setGuessText] = useState('');
  const [feedback, setFeedback] = useState<{ status: string; message: string } | null>(
    null
  );

  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const guessInputRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const fsGuessInputRef = useRef<React.ComponentRef<typeof TextInput>>(null);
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
    mirrorMode,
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
    mirrorMode,
    canvasW,
    canvasH,
  };

  const selectColor = (hex: string) => {
    const clean = hex.toUpperCase();
    if (tool === 'eraser') setTool('pencil');
    setBrushColor(clean);
    setRecentColors((prev) =>
      [clean, ...prev.filter((c) => c.toUpperCase() !== clean)].slice(0, 6)
    );
  };

  // Track keyboard height on Android so the pinned guess box always rides above the keyboard
  useEffect(() => {
    const showEv = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEv = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const s1 = Keyboard.addListener(showEv, (e) => {
      setKeyboardHeight(e.endCoordinates?.height ?? 0);
    });
    const s2 = Keyboard.addListener(hideEv, () => {
      setKeyboardHeight(0);
    });
    return () => {
      s1.remove();
      s2.remove();
    };
  }, []);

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
          const newStroke: DoodlStroke = {
            id,
            playerId: cur.playerId,
            tool: cur.tool,
            color: cur.tool === 'eraser' ? '#FFFFFF' : cur.brushColor,
            size: cur.brushSize,
            points: [pt],
            filled: FILLABLE_SHAPES.has(cur.tool) ? cur.shapeFilled : undefined,
            opacity: cur.tool === 'eraser' ? 1 : cur.opacity,
            mirror: cur.mirrorMode && cur.tool !== 'fill' ? true : undefined,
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
            mirror: newStroke.mirror,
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

  const submitGuess = (keepFsFocus = false) => {
    const clean = guessText.trim();
    if (!clean) return;
    socket.emit('game:submit', { guess: clean }, (res) => {
      if (res?.ok) {
        setGuessText('');
      } else if (res?.error) {
        setFeedback({ status: 'blocked', message: res.error });
      }
      requestAnimationFrame(() => {
        if (keepFsFocus) fsGuessInputRef.current?.focus();
        else guessInputRef.current?.focus();
      });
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
            if (!st.mirror) {
              return renderSingleSvgStroke(st, st.id);
            }
            const mirrored: DoodlStroke = {
              ...st,
              id: `${st.id}:m`,
              mirror: false,
              points: st.points.map((p) => ({ x: 1 - p.x, y: p.y })),
            };
            return (
              <G key={st.id}>
                {renderSingleSvgStroke(st, `${st.id}:a`)}
                {renderSingleSvgStroke(mirrored, `${st.id}:b`)}
              </G>
            );
          })}

          {/* Drawer-only Reference Grid */}
          {canDraw && showGrid && (
            <G opacity={0.18}>
              {Array.from({ length: 15 }, (_, i) => (
                <Line
                  key={`gv-${i}`}
                  x1={(i + 1) * 50}
                  y1={0}
                  x2={(i + 1) * 50}
                  y2={VIRTUAL_H}
                  stroke="#0F172A"
                  strokeWidth={1}
                />
              ))}
              {Array.from({ length: 9 }, (_, i) => (
                <Line
                  key={`gh-${i}`}
                  x1={0}
                  y1={(i + 1) * 50}
                  x2={VIRTUAL_W}
                  y2={(i + 1) * 50}
                  stroke="#0F172A"
                  strokeWidth={1}
                />
              ))}
            </G>
          )}

          {/* Drawer-only Mirror Axis Guide */}
          {canDraw && mirrorMode && tool !== 'fill' && (
            <Line
              x1={VIRTUAL_W / 2}
              y1={0}
              x2={VIRTUAL_W / 2}
              y2={VIRTUAL_H}
              stroke="#9B72FF"
              strokeWidth={2.5}
              strokeDasharray="10 8"
              opacity={0.75}
            />
          )}
        </Svg>
      </View>
    );
  };

  const renderStudioDock = () => {
    const previewSize = Math.max(6, Math.min(34, brushSize * 0.78));
    return (
      <ArcadeCard style={styles.dockCard}>
        {/* Quick Action Bar */}
        <View style={styles.quickBar}>
          <Pressable
            style={[
              styles.quickColorBtn,
              dockTab === 'colors' && styles.quickBtnActive,
            ]}
            onPress={() => {
              triggerHaptic('light');
              setDockTab('colors');
            }}
          >
            <View
              style={[
                styles.quickColorDot,
                { backgroundColor: tool === 'eraser' ? '#FFFFFF' : brushColor },
              ]}
            />
          </Pressable>

          <Pressable
            style={[
              styles.quickSizeBtn,
              dockTab === 'brush' && styles.quickBtnActive,
            ]}
            onPress={() => {
              triggerHaptic('light');
              setDockTab('brush');
            }}
          >
            <View
              style={{
                width: Math.max(5, Math.min(14, brushSize * 0.35)),
                height: Math.max(5, Math.min(14, brushSize * 0.35)),
                borderRadius: 99,
                backgroundColor: colors.text,
              }}
            />
            <Text style={styles.quickSizeText}>{brushSize}</Text>
          </Pressable>

          <Pressable
            style={[styles.quickIconBtn, mirrorMode && styles.quickPurpleActive]}
            onPress={() => {
              triggerHaptic('light');
              setMirrorMode((v) => !v);
            }}
            accessibilityLabel="Toggle Mirror Symmetry"
          >
            <Ionicons
              name="swap-horizontal"
              size={16}
              color={mirrorMode ? '#FFFFFF' : colors.textSecondary}
            />
          </Pressable>

          <Pressable
            style={[styles.quickIconBtn, showGrid && styles.quickLimeActive]}
            onPress={() => {
              triggerHaptic('light');
              setShowGrid((v) => !v);
            }}
            accessibilityLabel="Toggle Grid"
          >
            <Ionicons
              name="grid-outline"
              size={15}
              color={showGrid ? '#101014' : colors.textSecondary}
            />
          </Pressable>

          <View style={styles.quickDivider} />

          <Pressable
            style={styles.quickIconBtn}
            onPress={() => socket.emit('doodl:drawing:undo')}
            accessibilityLabel="Undo"
          >
            <Ionicons name="arrow-undo" size={16} color={colors.text} />
          </Pressable>
          <Pressable
            style={styles.quickIconBtn}
            onPress={() => socket.emit('doodl:drawing:redo')}
            accessibilityLabel="Redo"
          >
            <Ionicons name="arrow-redo" size={16} color={colors.text} />
          </Pressable>
          <Pressable
            style={[styles.quickIconBtn, styles.clearIconBtn]}
            onPress={() => {
              setStrokes([]);
              socket.emit('doodl:drawing:clear');
            }}
            accessibilityLabel="Clear Canvas"
          >
            <Ionicons name="trash-outline" size={16} color={colors.error} />
          </Pressable>
        </View>

        {/* Organized Dock Tabs */}
        <View style={styles.dockTabs}>
          {(
            [
              { key: 'draw', label: 'Draw', icon: 'pencil' },
              { key: 'shapes', label: 'Shapes', icon: 'shapes-outline' },
              { key: 'colors', label: 'Colors', icon: 'color-palette-outline' },
              { key: 'brush', label: 'Brush', icon: 'options-outline' },
            ] as const
          ).map((t) => {
            const active = dockTab === t.key;
            return (
              <Pressable
                key={t.key}
                style={[styles.dockTab, active && styles.dockTabActive]}
                onPress={() => {
                  triggerHaptic('light');
                  setDockTab(t.key);
                }}
              >
                <Ionicons
                  name={t.icon}
                  size={13}
                  color={active ? '#101014' : colors.textSecondary}
                />
                <Text
                  style={[
                    styles.dockTabText,
                    active && styles.dockTabTextActive,
                  ]}
                >
                  {t.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {/* Active Dock Panel */}
        {dockTab === 'draw' && (
          <View style={styles.toolGrid}>
            {DRAW_TOOL_LIST.map((t) => {
              const active = tool === t.id;
              return (
                <Pressable
                  key={t.id}
                  style={[styles.toolCard, active && styles.toolCardActive]}
                  onPress={() => {
                    triggerHaptic('light');
                    setTool(t.id);
                  }}
                >
                  <Ionicons
                    name={t.icon}
                    size={16}
                    color={active ? '#101014' : colors.text}
                  />
                  <Text style={[styles.toolCardText, active && { color: '#101014' }]}>
                    {t.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        )}

        {dockTab === 'shapes' && (
          <View style={{ gap: 8 }}>
            <View style={styles.toolGrid}>
              {SHAPE_TOOL_LIST.map((t) => {
                const active = tool === t.id;
                return (
                  <Pressable
                    key={t.id}
                    style={[styles.toolCard, active && styles.shapeCardActive]}
                    onPress={() => {
                      triggerHaptic('light');
                      setTool(t.id);
                    }}
                  >
                    <Ionicons
                      name={t.icon}
                      size={16}
                      color={active ? '#FFFFFF' : colors.text}
                    />
                    <Text style={[styles.toolCardText, active && { color: '#FFFFFF' }]}>
                      {t.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            {FILLABLE_SHAPES.has(tool) && (
              <View style={styles.fillToggleRow}>
                <Pressable
                  style={[styles.fillOption, !shapeFilled && styles.fillOptionActive]}
                  onPress={() => setShapeFilled(false)}
                >
                  <Text
                    style={[
                      styles.fillOptionText,
                      !shapeFilled && { color: '#101014' },
                    ]}
                  >
                    □ Outline
                  </Text>
                </Pressable>
                <Pressable
                  style={[styles.fillOption, shapeFilled && styles.fillOptionActive]}
                  onPress={() => setShapeFilled(true)}
                >
                  <Text
                    style={[
                      styles.fillOptionText,
                      shapeFilled && { color: '#101014' },
                    ]}
                  >
                    ■ Filled
                  </Text>
                </Pressable>
              </View>
            )}
          </View>
        )}

        {dockTab === 'colors' && (
          <View style={{ gap: 9 }}>
            <View style={styles.recentRow}>
              <Text style={styles.panelSubLabel}>RECENT</Text>
              <View style={styles.recentDots}>
                {recentColors.map((hex) => {
                  const active = brushColor.toUpperCase() === hex.toUpperCase() && tool !== 'eraser';
                  return (
                    <Pressable
                      key={hex}
                      style={[
                        styles.recentDot,
                        { backgroundColor: hex },
                        active && styles.colorDotActive,
                      ]}
                      onPress={() => selectColor(hex)}
                    />
                  );
                })}
              </View>
            </View>

            <View style={styles.paletteGrid}>
              {DOODL_PALETTE.map((sw) => {
                const active =
                  brushColor.toUpperCase() === sw.hex.toUpperCase() && tool !== 'eraser';
                return (
                  <Pressable
                    key={sw.hex}
                    style={[
                      styles.paletteDot,
                      { backgroundColor: sw.hex },
                      active && styles.colorDotActive,
                    ]}
                    onPress={() => selectColor(sw.hex)}
                  />
                );
              })}
            </View>
          </View>
        )}

        {dockTab === 'brush' && (
          <View style={{ gap: 9 }}>
            <View style={styles.brushTopRow}>
              <View style={styles.brushPreviewBox}>
                <View
                  style={{
                    width: previewSize,
                    height: previewSize,
                    borderRadius: 99,
                    backgroundColor: tool === 'eraser' ? '#E2E8F0' : brushColor,
                    opacity: tool === 'eraser' ? 1 : tool === 'marker' ? opacity * 0.5 : opacity,
                    borderWidth: tool === 'eraser' ? 1.5 : 0,
                    borderColor: '#0F172A',
                  }}
                />
              </View>

              <View style={{ flex: 1, gap: 6 }}>
                <View style={styles.brushFineRow}>
                  <Text style={styles.panelSubLabel}>SIZE: {brushSize}px</Text>
                  <View style={{ flexDirection: 'row', gap: 6 }}>
                    <Pressable
                      style={styles.stepBtn}
                      onPress={() => setBrushSize((s) => Math.max(2, s - 2))}
                    >
                      <Text style={styles.stepBtnText}>−</Text>
                    </Pressable>
                    <Pressable
                      style={styles.stepBtn}
                      onPress={() => setBrushSize((s) => Math.min(44, s + 2))}
                    >
                      <Text style={styles.stepBtnText}>+</Text>
                    </Pressable>
                  </View>
                </View>

                <View style={styles.presetRow}>
                  {BRUSH_PRESETS.map((sz) => (
                    <Pressable
                      key={sz}
                      style={[
                        styles.presetPill,
                        brushSize === sz && styles.presetPillActive,
                      ]}
                      onPress={() => setBrushSize(sz)}
                    >
                      <Text
                        style={[
                          styles.presetPillText,
                          brushSize === sz && { color: '#101014' },
                        ]}
                      >
                        {sz}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              </View>
            </View>

            <View style={styles.presetRow}>
              <Text style={[styles.panelSubLabel, { alignSelf: 'center', marginRight: 4 }]}>
                OPACITY
              </Text>
              {OPACITY_PRESETS.map((op) => (
                <Pressable
                  key={op.l}
                  style={[
                    styles.presetPill,
                    opacity === op.v && styles.opacityPillActive,
                  ]}
                  onPress={() => setOpacity(op.v)}
                >
                  <Text
                    style={[
                      styles.presetPillText,
                      opacity === op.v && { color: '#FFFFFF' },
                    ]}
                  >
                    {op.l}
                  </Text>
                </Pressable>
              ))}
            </View>
          </View>
        )}
      </ArcadeCard>
    );
  };

  const renderPinnedGuessDock = () => (
    <View
      style={[
        styles.guessDock,
        Platform.OS === 'android' && keyboardHeight > 0
          ? { marginBottom: keyboardHeight }
          : null,
      ]}
    >
      {feedback && (
        <View
          style={[
            styles.feedbackPill,
            feedback.status === 'correct' && styles.feedbackCorrect,
            feedback.status === 'blocked' && styles.feedbackBlocked,
            feedback.status === 'miss' && styles.feedbackMiss,
          ]}
        >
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
        </View>
      )}

      {hasGuessed ? (
        <Text style={styles.guessedBanner}>
          🎉 You nailed it! Keep quiet so others don&apos;t get spoiled!
        </Text>
      ) : (
        <View style={styles.guessRow}>
          <TextInput
            ref={guessInputRef}
            value={guessText}
            onChangeText={setGuessText}
            onSubmitEditing={() => submitGuess(false)}
            onFocus={() => setIsGuessFocused(true)}
            onBlur={() => setIsGuessFocused(false)}
            blurOnSubmit={false}
            returnKeyType="send"
            placeholder="Type your guess…"
            placeholderTextColor={colors.textMuted}
            autoCapitalize="none"
            autoCorrect={false}
            maxLength={64}
            style={[
              styles.guessInput,
              isGuessFocused && styles.guessInputFocused,
            ]}
          />
          <ArcadeButton
            label="Guess"
            size="sm"
            onPress={() => submitGuess(false)}
          />
        </View>
      )}
    </View>
  );

  return (
    <>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 92 : 0}
      >
        <ScrollView
          ref={scrollRef}
          style={{ flex: 1 }}
          contentContainerStyle={{ flexGrow: 1 }}
          scrollEnabled={!drawingActive}
          keyboardShouldPersistTaps="always"
        >
          {header}
          <View
            style={[
              styles.container,
              { width: '100%' },
              showGuessDock && { paddingBottom: 14 },
            ]}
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

            <Pressable style={styles.fsBtn} onPress={() => setFullscreen(true)}>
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
                    <Text style={styles.waitingText}>Loading word options…</Text>
                  )}

                  {allowCustomWord && (
                    <View style={styles.guessRow}>
                      <TextInput
                        value={customWordInput}
                        onChangeText={setCustomWordInput}
                        onSubmitEditing={() => selectWord(customWordInput)}
                        returnKeyType="done"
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

          {canDraw && renderStudioDock()}

          {((isDrawer && state.phase === 'DRAWING') ||
            (isHost &&
              (state.phase === 'DRAWING' || state.phase === 'WORD_SELECTION'))) && (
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
          </View>
        </ScrollView>

        {/* Pinned Bottom Guess Dock (always focused & above keyboard) */}
        {showGuessDock && renderPinnedGuessDock()}
      </KeyboardAvoidingView>

      {/* Fullscreen Studio Modal */}
      <Modal
        visible={fullscreen}
        animationType="slide"
        onRequestClose={() => setFullscreen(false)}
      >
        <SafeAreaView style={styles.fsScreen} edges={['top', 'bottom']}>
          <KeyboardAvoidingView
            style={{ flex: 1, justifyContent: 'space-between', gap: 8 }}
            behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          >
            <View style={styles.fsHeader}>
              <Text style={styles.wordDisplay} numberOfLines={1}>
                {isDrawer && priv?.secretWord
                  ? priv.secretWord.toUpperCase()
                  : spacedHint}
              </Text>
              <ArcadeButton
                label="Exit"
                variant="secondary"
                size="sm"
                onPress={() => setFullscreen(false)}
              />
            </View>

            <View style={{ alignItems: 'center', flex: 1, justifyContent: 'center' }}>
              {renderSvgCanvas()}
            </View>

            {canDraw ? (
              <View style={{ paddingHorizontal: 10 }}>{renderStudioDock()}</View>
            ) : (
              showGuessDock && (
                <View
                  style={[
                    styles.guessDock,
                    Platform.OS === 'android' && keyboardHeight > 0
                      ? { marginBottom: keyboardHeight }
                      : null,
                  ]}
                >
                  {feedback && (
                    <View
                      style={[
                        styles.feedbackPill,
                        feedback.status === 'correct' && styles.feedbackCorrect,
                        feedback.status === 'blocked' && styles.feedbackBlocked,
                        feedback.status === 'miss' && styles.feedbackMiss,
                      ]}
                    >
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
                    </View>
                  )}
                  {hasGuessed ? (
                    <Text style={styles.guessedBanner}>
                      🎉 You nailed it! Keep quiet so others don&apos;t get spoiled!
                    </Text>
                  ) : (
                    <View style={styles.guessRow}>
                      <TextInput
                        ref={fsGuessInputRef}
                        value={guessText}
                        onChangeText={setGuessText}
                        onSubmitEditing={() => submitGuess(true)}
                        blurOnSubmit={false}
                        returnKeyType="send"
                        placeholder="Type your guess…"
                        placeholderTextColor={colors.textMuted}
                        autoCapitalize="none"
                        autoCorrect={false}
                        maxLength={64}
                        style={[styles.guessInput, styles.guessInputFocused]}
                      />
                      <ArcadeButton
                        label="Guess"
                        size="sm"
                        onPress={() => submitGuess(true)}
                      />
                    </View>
                  )}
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
  container: { padding: 12, gap: 10, alignItems: 'center', paddingBottom: 28 },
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
    fontSize: 16.5,
    fontWeight: '900',
    letterSpacing: 1.4,
    marginTop: 2,
    flexShrink: 1,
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
  // Modern Studio Dock
  dockCard: { width: '100%', padding: 10, gap: 9 },
  quickBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  quickColorBtn: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: '#22212A',
    borderWidth: 1.5,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickColorDot: {
    width: 20,
    height: 20,
    borderRadius: 99,
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.55)',
  },
  quickSizeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    height: 34,
    paddingHorizontal: 9,
    borderRadius: 10,
    backgroundColor: '#22212A',
    borderWidth: 1.5,
    borderColor: colors.border,
  },
  quickSizeText: { color: colors.text, fontSize: 11, fontWeight: '900' },
  quickBtnActive: {
    borderColor: colors.orange,
    backgroundColor: 'rgba(255,101,72,0.14)',
  },
  quickIconBtn: {
    flex: 1,
    height: 34,
    borderRadius: 10,
    backgroundColor: '#22212A',
    borderWidth: 1.5,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickPurpleActive: {
    backgroundColor: colors.purple,
    borderColor: colors.purple,
  },
  quickLimeActive: {
    backgroundColor: colors.lime,
    borderColor: colors.lime,
  },
  clearIconBtn: {
    backgroundColor: 'rgba(255,98,106,0.12)',
    borderColor: 'rgba(255,98,106,0.4)',
  },
  quickDivider: { width: 1, height: 22, backgroundColor: colors.border },
  dockTabs: {
    flexDirection: 'row',
    gap: 5,
    backgroundColor: '#131318',
    padding: 3.5,
    borderRadius: 11,
    borderWidth: 1,
    borderColor: colors.border,
  },
  dockTab: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingVertical: 7,
    borderRadius: 8,
  },
  dockTabActive: { backgroundColor: colors.orange },
  dockTabText: { color: colors.textSecondary, fontSize: 11, fontWeight: '800' },
  dockTabTextActive: { color: '#101014', fontWeight: '900' },
  toolGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  toolCard: {
    flexGrow: 1,
    minWidth: '18%',
    paddingVertical: 9,
    paddingHorizontal: 6,
    borderRadius: 10,
    backgroundColor: '#22212A',
    borderWidth: 1.5,
    borderColor: colors.border,
    alignItems: 'center',
    gap: 3,
  },
  toolCardActive: {
    backgroundColor: colors.orange,
    borderColor: '#FF8A73',
  },
  shapeCardActive: {
    backgroundColor: colors.purple,
    borderColor: '#B89AFF',
  },
  toolCardText: { color: colors.text, fontSize: 10.5, fontWeight: '800' },
  fillToggleRow: { flexDirection: 'row', gap: 6 },
  fillOption: {
    flex: 1,
    paddingVertical: 7,
    borderRadius: 9,
    backgroundColor: '#22212A',
    borderWidth: 1.5,
    borderColor: colors.border,
    alignItems: 'center',
  },
  fillOptionActive: { backgroundColor: colors.lime, borderColor: colors.lime },
  fillOptionText: { color: colors.text, fontSize: 11.5, fontWeight: '900' },
  recentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  recentDots: { flexDirection: 'row', gap: 7 },
  recentDot: {
    width: 24,
    height: 24,
    borderRadius: 7,
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.28)',
  },
  paletteGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 7,
    justifyContent: 'space-between',
  },
  paletteDot: {
    width: 29,
    height: 29,
    borderRadius: 9,
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.25)',
  },
  colorDotActive: {
    borderColor: colors.lime,
    borderWidth: 3,
    transform: [{ scale: 1.1 }],
  },
  panelSubLabel: {
    color: colors.textMuted,
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 0.9,
  },
  brushTopRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  brushPreviewBox: {
    width: 48,
    height: 48,
    borderRadius: 12,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: colors.border,
  },
  brushFineRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  stepBtn: {
    width: 28,
    height: 24,
    borderRadius: 7,
    backgroundColor: '#22212A',
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepBtnText: { color: colors.text, fontSize: 15, fontWeight: '900', lineHeight: 17 },
  presetRow: { flexDirection: 'row', gap: 5, flexWrap: 'wrap' },
  presetPill: {
    flex: 1,
    minWidth: 34,
    paddingVertical: 6.5,
    borderRadius: 8,
    backgroundColor: '#22212A',
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
  },
  presetPillActive: { backgroundColor: colors.orange, borderColor: colors.orange },
  opacityPillActive: { backgroundColor: colors.purple, borderColor: colors.purple },
  presetPillText: { color: colors.text, fontSize: 11, fontWeight: '800' },
  // Pinned Guess Dock
  guessDock: {
    width: '100%',
    paddingHorizontal: 12,
    paddingTop: 8,
    paddingBottom: 10,
    backgroundColor: '#15151B',
    borderTopWidth: 1.5,
    borderTopColor: 'rgba(255,255,255,0.1)',
    gap: 7,
  },
  guessRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  guessInput: {
    flex: 1,
    backgroundColor: '#101014',
    color: colors.text,
    paddingHorizontal: 13,
    paddingVertical: 10,
    borderRadius: 11,
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.14)',
    fontSize: 14,
  },
  guessInputFocused: {
    borderColor: colors.orange,
    backgroundColor: '#19141A',
  },
  guessedBanner: {
    color: colors.lime,
    fontWeight: '900',
    fontSize: 13.5,
    textAlign: 'center',
    paddingVertical: 4,
  },
  feedbackPill: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    alignSelf: 'center',
    backgroundColor: 'rgba(244,189,104,0.16)',
  },
  feedbackCorrect: { backgroundColor: 'rgba(16,185,129,0.2)' },
  feedbackBlocked: { backgroundColor: 'rgba(255,98,106,0.18)' },
  feedbackMiss: { backgroundColor: '#22212A' },
  feedbackText: { color: colors.warning, fontSize: 12, fontWeight: '800' },
  fsScreen: {
    flex: 1,
    backgroundColor: colors.bg,
    paddingVertical: 8,
  },
  fsHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    gap: 10,
  },
});
