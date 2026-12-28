import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  PanResponder,
  StyleSheet,
  View,
  type GestureResponderEvent,
} from 'react-native';
import Svg, { Circle, Ellipse, G, Line, Path, Polygon, Rect } from 'react-native-svg';
import type { DoodlPoint, DoodlStroke, DoodlTool } from '@chaos/shared';
import { triggerHaptic } from '../../lib/feedback';

export const DOODL_SHAPE_TOOLS = new Set<DoodlTool>([
  'line',
  'arrow',
  'rect',
  'circle',
  'triangle',
  'star',
]);

export const DOODL_FILLABLE_SHAPES = new Set<DoodlTool>([
  'rect',
  'circle',
  'triangle',
  'star',
]);

const SVG_W = 800;
const MIN_POINT_DIST = 0.0045;
const AUTO_SPLIT_POINTS = 550;
const MOVE_EMIT_INTERVAL_MS = 18;

interface NativeTouchLike {
  identifier?: string | number;
  locationX: number;
  locationY: number;
  pageX: number;
  pageY: number;
}

interface BoxMetrics {
  x: number;
  y: number;
  w: number;
  h: number;
}

function hashString(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function computeSprayPathData(
  stroke: DoodlStroke,
  svgW: number,
  svgH: number
): { d: string; strokeWidth: number } {
  const lineWidth = Math.max(1.5, stroke.size);
  const radius = Math.max(6, lineWidth * 1.6);
  const dotsPerPoint = Math.min(24, Math.max(8, Math.round(stroke.size * 0.95)));
  const dotRadius = Math.max(1.1, lineWidth * 0.11);
  let seed = hashString(stroke.id);
  const nextRand = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  const parts: string[] = [];
  const step = Math.max(1, Math.ceil(stroke.points.length / 45));
  for (let i = 0; i < stroke.points.length; i += step) {
    const pt = stroke.points[i]!;
    const cx = pt.x * svgW;
    const cy = pt.y * svgH;
    for (let d = 0; d < dotsPerPoint; d++) {
      const angle = nextRand() * Math.PI * 2;
      const dist = Math.sqrt(nextRand()) * radius;
      const x = cx + Math.cos(angle) * dist;
      const y = cy + Math.sin(angle) * dist;
      parts.push(`M${x.toFixed(1)} ${y.toFixed(1)}L${(x + 0.1).toFixed(1)} ${y.toFixed(1)}`);
    }
  }
  return { d: parts.join(' '), strokeWidth: dotRadius * 2 };
}

function pointsToSmoothSvgPath(points: DoodlPoint[], svgW: number, svgH: number): string {
  if (points.length === 0) return '';
  const first = points[0]!;
  const x0 = (first.x * svgW).toFixed(1);
  const y0 = (first.y * svgH).toFixed(1);
  if (points.length === 1) return `M ${x0} ${y0} L ${(first.x * svgW + 0.1).toFixed(1)} ${y0}`;

  let d = `M ${x0} ${y0}`;
  for (let i = 1; i < points.length - 1; i++) {
    const curr = points[i]!;
    const next = points[i + 1]!;
    const cx = (curr.x * svgW).toFixed(1);
    const cy = (curr.y * svgH).toFixed(1);
    const mx = (((curr.x + next.x) / 2) * svgW).toFixed(1);
    const my = (((curr.y + next.y) / 2) * svgH).toFixed(1);
    d += ` Q ${cx} ${cy} ${mx} ${my}`;
  }
  const last = points[points.length - 1]!;
  d += ` L ${(last.x * svgW).toFixed(1)} ${(last.y * svgH).toFixed(1)}`;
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

function renderSingleSvgStroke(st: DoodlStroke, key: string, svgW: number, svgH: number) {
  if (!st.points || st.points.length === 0) return null;
  const strokeColor = st.tool === 'eraser' ? '#FFFFFF' : st.color;
  const baseAlpha = st.tool === 'eraser' ? 1 : (st.opacity ?? 1);
  const alpha = st.tool === 'marker' ? baseAlpha * 0.45 : baseAlpha;
  const baseSw = Math.max(2, st.size * 1.25);
  const sw = st.tool === 'marker' ? baseSw * 1.65 : baseSw;

  if (st.tool === 'spray') {
    const spray = computeSprayPathData(st, svgW, svgH);
    if (!spray.d) return null;
    return (
      <Path
        key={key}
        d={spray.d}
        stroke={strokeColor}
        strokeWidth={spray.strokeWidth}
        strokeLinecap="round"
        fill="none"
        opacity={alpha}
      />
    );
  }

  if (st.tool === 'line' && st.points.length >= 2) {
    const p0 = st.points[0]!;
    const p1 = st.points[st.points.length - 1]!;
    return (
      <Line
        key={key}
        x1={p0.x * svgW}
        y1={p0.y * svgH}
        x2={p1.x * svgW}
        y2={p1.y * svgH}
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
    const x1 = p0.x * svgW;
    const y1 = p0.y * svgH;
    const x2 = p1.x * svgW;
    const y2 = p1.y * svgH;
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
        x={Math.min(p0.x, p1.x) * svgW}
        y={Math.min(p0.y, p1.y) * svgH}
        width={Math.abs(p1.x - p0.x) * svgW}
        height={Math.abs(p1.y - p0.y) * svgH}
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
    const cx = ((p0.x + p1.x) / 2) * svgW;
    const cy = ((p0.y + p1.y) / 2) * svgH;
    const rx = Math.max(0.5, (Math.abs(p1.x - p0.x) / 2) * svgW);
    const ry = Math.max(0.5, (Math.abs(p1.y - p0.y) / 2) * svgH);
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
    const minX = Math.min(p0.x, p1.x) * svgW;
    const maxX = Math.max(p0.x, p1.x) * svgW;
    const minY = Math.min(p0.y, p1.y) * svgH;
    const maxY = Math.max(p0.y, p1.y) * svgH;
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
    const cx = ((p0.x + p1.x) / 2) * svgW;
    const cy = ((p0.y + p1.y) / 2) * svgH;
    const rx = Math.max(2, (Math.abs(p1.x - p0.x) / 2) * svgW);
    const ry = Math.max(2, (Math.abs(p1.y - p0.y) / 2) * svgH);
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

  if (st.points.length === 1) {
    const pt = st.points[0]!;
    return (
      <Circle
        key={key}
        cx={pt.x * svgW}
        cy={pt.y * svgH}
        r={sw / 2}
        fill={strokeColor}
        opacity={alpha}
      />
    );
  }

  return (
    <Path
      key={key}
      d={pointsToSmoothSvgPath(st.points, svgW, svgH)}
      stroke={strokeColor}
      strokeWidth={sw}
      strokeLinecap="round"
      strokeLinejoin="round"
      fill="none"
      opacity={alpha}
    />
  );
}

function renderStrokeWithMirror(st: DoodlStroke, svgW: number, svgH: number) {
  if (!st.mirror) {
    return renderSingleSvgStroke(st, st.id, svgW, svgH);
  }
  const mirrored: DoodlStroke = {
    ...st,
    id: `${st.id}:m`,
    mirror: false,
    points: st.points.map((p) => ({ x: 1 - p.x, y: p.y })),
  };
  return (
    <G key={st.id}>
      {renderSingleSvgStroke(st, `${st.id}:a`, svgW, svgH)}
      {renderSingleSvgStroke(mirrored, `${st.id}:b`, svgW, svgH)}
    </G>
  );
}

const CommittedStrokesLayer = memo(function CommittedStrokesLayer({
  strokes,
  svgW,
  svgH,
}: {
  strokes: DoodlStroke[];
  svgW: number;
  svgH: number;
}) {
  const lastFillIdx = strokes.reduce(
    (acc, st, i) => (st.tool === 'fill' ? i : acc),
    -1
  );
  const bgFill = lastFillIdx >= 0 ? strokes[lastFillIdx] : null;
  const fgStrokes = strokes.filter((st) => st.tool !== 'fill');

  return (
    <G>
      <Rect x={0} y={0} width={svgW} height={svgH} fill="#FFFFFF" />
      {bgFill && (
        <Rect
          x={0}
          y={0}
          width={svgW}
          height={svgH}
          fill={bgFill.color}
          opacity={bgFill.opacity ?? 1}
        />
      )}
      {fgStrokes.map((st) => renderStrokeWithMirror(st, svgW, svgH))}
    </G>
  );
});

export interface DoodlCanvasSurfaceProps {
  canvasW: number;
  canvasH: number;
  canDraw: boolean;
  playerId: string;
  tool: DoodlTool;
  brushColor: string;
  brushSize: number;
  opacity: number;
  shapeFilled: boolean;
  mirrorMode: boolean;
  showGrid: boolean;
  committedStrokes: DoodlStroke[];
  remoteActiveStrokes: Record<string, DoodlStroke>;
  measureNonce?: number;
  onCommitStroke: (stroke: DoodlStroke) => void;
  onStrokeStartEmit: (stroke: DoodlStroke) => void;
  onStrokeMoveEmit: (strokeId: string, point: DoodlPoint) => void;
  onStrokeEndEmit: (strokeId: string) => void;
  onDrawingLockChange?: (locked: boolean) => void;
}

function makeStrokeId(): string {
  return `str-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

export function DoodlCanvasSurface({
  canvasW,
  canvasH,
  canDraw,
  playerId,
  tool,
  brushColor,
  brushSize,
  opacity,
  shapeFilled,
  mirrorMode,
  showGrid,
  committedStrokes,
  remoteActiveStrokes,
  measureNonce = 0,
  onCommitStroke,
  onStrokeStartEmit,
  onStrokeMoveEmit,
  onStrokeEndEmit,
  onDrawingLockChange,
}: DoodlCanvasSurfaceProps) {
  const svgW = SVG_W;
  const svgH = Math.max(1, Math.round(SVG_W * (canvasH / Math.max(1, canvasW))));

  const [activeStroke, setActiveStroke] = useState<DoodlStroke | null>(null);
  const [activeCursor, setActiveCursor] = useState<DoodlPoint | null>(null);

  const surfaceRef = useRef<React.ComponentRef<typeof View>>(null);
  const boxRef = useRef<BoxMetrics | null>(null);
  const activeStrokeRef = useRef<DoodlStroke | null>(null);
  const activeTouchIdRef = useRef<string | number | null>(null);
  const lastEmittedPointRef = useRef<DoodlPoint | null>(null);
  const lastEmitAtRef = useRef(0);
  const rafRef = useRef<number | null>(null);

  const callbacksRef = useRef({
    canDraw,
    playerId,
    tool,
    brushColor,
    brushSize,
    opacity,
    shapeFilled,
    mirrorMode,
    canvasW,
    canvasH,
    onCommitStroke,
    onStrokeStartEmit,
    onStrokeMoveEmit,
    onStrokeEndEmit,
    onDrawingLockChange,
  });
  callbacksRef.current = {
    canDraw,
    playerId,
    tool,
    brushColor,
    brushSize,
    opacity,
    shapeFilled,
    mirrorMode,
    canvasW,
    canvasH,
    onCommitStroke,
    onStrokeStartEmit,
    onStrokeMoveEmit,
    onStrokeEndEmit,
    onDrawingLockChange,
  };

  const measureSurface = useCallback(() => {
    surfaceRef.current?.measureInWindow((x, y, w, h) => {
      if (w > 0 && h > 0) {
        boxRef.current = { x, y, w, h };
      }
    });
  }, []);

  useEffect(() => {
    const t = setTimeout(measureSurface, 60);
    return () => clearTimeout(t);
  }, [canvasW, canvasH, measureNonce, measureSurface]);

  const flushActivePreview = useCallback(() => {
    if (rafRef.current !== null) return;
    rafRef.current = requestAnimationFrame(() => {
      rafRef.current = null;
      const st = activeStrokeRef.current;
      if (st) {
        setActiveStroke({ ...st, points: [...st.points] });
      } else {
        setActiveStroke(null);
      }
    });
  }, []);

  const finalizeActiveStroke = useCallback(() => {
    const cb = callbacksRef.current;
    cb.onDrawingLockChange?.(false);
    activeTouchIdRef.current = null;
    setActiveCursor(null);

    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }

    const st = activeStrokeRef.current;
    activeStrokeRef.current = null;
    setActiveStroke(null);

    if (st) {
      const lastPt = st.points[st.points.length - 1];
      const lastEmitted = lastEmittedPointRef.current;
      if (
        lastPt &&
        (!lastEmitted || lastPt.x !== lastEmitted.x || lastPt.y !== lastEmitted.y)
      ) {
        cb.onStrokeMoveEmit(st.id, lastPt);
      }
      cb.onStrokeEndEmit(st.id);
      cb.onCommitStroke({ ...st, points: [...st.points] });
    }
    lastEmittedPointRef.current = null;
  }, []);

  useEffect(() => {
    if (!canDraw) {
      finalizeActiveStroke();
    }
  }, [canDraw, finalizeActiveStroke]);

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      callbacksRef.current.onDrawingLockChange?.(false);
    };
  }, []);

  const extractNormalizedPoint = (
    evt: GestureResponderEvent,
    touch: NativeTouchLike
  ): DoodlPoint => {
    const cur = callbacksRef.current;
    const box = boxRef.current;
    const useMeasured =
      box &&
      box.w > 0 &&
      box.h > 0 &&
      Math.abs(box.w - cur.canvasW) <= 4 &&
      Math.abs(box.h - cur.canvasH) <= 4;

    const relX = useMeasured ? touch.pageX - box.x : (touch.locationX ?? evt.nativeEvent.locationX);
    const relY = useMeasured ? touch.pageY - box.y : (touch.locationY ?? evt.nativeEvent.locationY);
    return {
      x: Math.min(1, Math.max(0, relX / Math.max(1, cur.canvasW))),
      y: Math.min(1, Math.max(0, relY / Math.max(1, cur.canvasH))),
    };
  };

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => callbacksRef.current.canDraw,
        onStartShouldSetPanResponderCapture: () => callbacksRef.current.canDraw,
        onMoveShouldSetPanResponder: () => callbacksRef.current.canDraw,
        onMoveShouldSetPanResponderCapture: () => callbacksRef.current.canDraw,
        onPanResponderTerminationRequest: () => false,
        onShouldBlockNativeResponder: () => true,
        onPanResponderGrant: (evt) => {
          const cur = callbacksRef.current;
          if (!cur.canDraw) return;

          cur.onDrawingLockChange?.(true);
          // Refresh window metrics asynchronously in case layout shifted
          measureSurface();

          const nativeEvt = evt.nativeEvent as unknown as NativeTouchLike;
          activeTouchIdRef.current = nativeEvt.identifier ?? null;
          const pt = extractNormalizedPoint(evt, nativeEvt);

          const strokeId = makeStrokeId();
          const newStroke: DoodlStroke = {
            id: strokeId,
            playerId: cur.playerId,
            tool: cur.tool,
            color: cur.tool === 'eraser' ? '#FFFFFF' : cur.brushColor,
            size: cur.brushSize,
            points: [pt],
            filled: DOODL_FILLABLE_SHAPES.has(cur.tool) ? cur.shapeFilled : undefined,
            opacity: cur.tool === 'eraser' ? 1 : cur.opacity,
            mirror: cur.mirrorMode && cur.tool !== 'fill' ? true : undefined,
          };

          if (cur.tool === 'fill') {
            triggerHaptic('light');
            cur.onStrokeStartEmit(newStroke);
            cur.onStrokeEndEmit(strokeId);
            cur.onCommitStroke(newStroke);
            activeStrokeRef.current = null;
            activeTouchIdRef.current = null;
            setActiveStroke(null);
            setActiveCursor(null);
            cur.onDrawingLockChange?.(false);
            return;
          }

          activeStrokeRef.current = newStroke;
          lastEmittedPointRef.current = pt;
          lastEmitAtRef.current = Date.now();
          setActiveCursor(pt);
          setActiveStroke(newStroke);
          cur.onStrokeStartEmit(newStroke);
        },
        onPanResponderMove: (evt) => {
          const cur = callbacksRef.current;
          const active = activeStrokeRef.current;
          if (!cur.canDraw || !active) return;

          const nativeEvt = evt.nativeEvent as unknown as NativeTouchLike & {
            touches?: NativeTouchLike[];
          };
          let matchedTouch: NativeTouchLike = nativeEvt;
          if (
            activeTouchIdRef.current !== null &&
            Array.isArray(nativeEvt.touches) &&
            nativeEvt.touches.length > 0
          ) {
            const found = nativeEvt.touches.find(
              (t) => t.identifier === activeTouchIdRef.current
            );
            if (!found) {
              return;
            }
            matchedTouch = found;
          }

          const pt = extractNormalizedPoint(evt, matchedTouch);
          setActiveCursor(pt);

          if (DOODL_SHAPE_TOOLS.has(active.tool)) {
            const anchor = active.points[0] ?? pt;
            active.points = [anchor, pt];
          } else {
            const prevPt = active.points[active.points.length - 1];
            if (prevPt) {
              const dx = pt.x - prevPt.x;
              const dy = pt.y - prevPt.y;
              if (Math.hypot(dx, dy) < MIN_POINT_DIST) {
                return;
              }
            }

            if (active.points.length >= AUTO_SPLIT_POINTS && prevPt) {
              // Seamless segment rollover before server MAX_POINTS_PER_STROKE (600)
              const lastEmitted = lastEmittedPointRef.current;
              if (
                !lastEmitted ||
                prevPt.x !== lastEmitted.x ||
                prevPt.y !== lastEmitted.y
              ) {
                cur.onStrokeMoveEmit(active.id, prevPt);
              }
              cur.onStrokeEndEmit(active.id);
              cur.onCommitStroke({ ...active, points: [...active.points] });

              const contId = makeStrokeId();
              const contStroke: DoodlStroke = {
                ...active,
                id: contId,
                points: [prevPt, pt],
              };
              activeStrokeRef.current = contStroke;
              lastEmittedPointRef.current = pt;
              lastEmitAtRef.current = Date.now();
              cur.onStrokeStartEmit(contStroke);
              cur.onStrokeMoveEmit(contId, pt);
              flushActivePreview();
              return;
            }

            active.points.push(pt);
          }

          flushActivePreview();

          const now = Date.now();
          if (now - lastEmitAtRef.current >= MOVE_EMIT_INTERVAL_MS) {
            lastEmitAtRef.current = now;
            lastEmittedPointRef.current = pt;
            cur.onStrokeMoveEmit(active.id, pt);
          }
        },
        onPanResponderRelease: () => {
          finalizeActiveStroke();
        },
        onPanResponderTerminate: () => {
          finalizeActiveStroke();
        },
      }),
    [finalizeActiveStroke, flushActivePreview, measureSurface]
  );

  const remoteList = Object.values(remoteActiveStrokes);
  const cursorR = Math.max(6, (brushSize * 1.25 * (tool === 'marker' ? 1.65 : 1)) / 2);

  return (
    <View style={[styles.canvasFrame, { width: canvasW + 4, height: canvasH + 4 }]}>
      <View
        ref={surfaceRef}
        collapsable={false}
        onLayout={measureSurface}
        onTouchStart={() => {
          if (callbacksRef.current.canDraw) {
            callbacksRef.current.onDrawingLockChange?.(true);
          }
        }}
        onTouchEnd={() => {
          if (!activeStrokeRef.current) {
            callbacksRef.current.onDrawingLockChange?.(false);
          }
        }}
        onTouchCancel={() => {
          finalizeActiveStroke();
        }}
        style={{ width: canvasW, height: canvasH, backgroundColor: '#FFFFFF' }}
        {...panResponder.panHandlers}
      >
        <Svg
          pointerEvents="none"
          width={canvasW}
          height={canvasH}
          viewBox={`0 0 ${svgW} ${svgH}`}
        >
          <CommittedStrokesLayer strokes={committedStrokes} svgW={svgW} svgH={svgH} />

          {remoteList.map((st) => renderStrokeWithMirror(st, svgW, svgH))}
          {activeStroke && renderStrokeWithMirror(activeStroke, svgW, svgH)}

          {/* Drawer-only Reference Grid */}
          {canDraw && showGrid && (
            <G opacity={0.18}>
              {Array.from({ length: 15 }, (_, i) => (
                <Line
                  key={`gv-${i}`}
                  x1={((i + 1) * svgW) / 16}
                  y1={0}
                  x2={((i + 1) * svgW) / 16}
                  y2={svgH}
                  stroke="#0F172A"
                  strokeWidth={1}
                />
              ))}
              {Array.from({ length: 9 }, (_, i) => (
                <Line
                  key={`gh-${i}`}
                  x1={0}
                  y1={((i + 1) * svgH) / 10}
                  x2={svgW}
                  y2={((i + 1) * svgH) / 10}
                  stroke="#0F172A"
                  strokeWidth={1}
                />
              ))}
            </G>
          )}

          {/* Drawer-only Mirror Axis Guide */}
          {canDraw && mirrorMode && tool !== 'fill' && (
            <Line
              x1={svgW / 2}
              y1={0}
              x2={svgW / 2}
              y2={svgH}
              stroke="#9B72FF"
              strokeWidth={2.5}
              strokeDasharray="10 8"
              opacity={0.75}
            />
          )}

          {/* Live Brush Cursor Ring while Drawing */}
          {canDraw && activeCursor && tool !== 'fill' && (
            <G opacity={0.75}>
              <Circle
                cx={activeCursor.x * svgW}
                cy={activeCursor.y * svgH}
                r={cursorR}
                fill="none"
                stroke="#0F172A"
                strokeWidth={2}
                strokeDasharray="5 4"
              />
              <Circle
                cx={activeCursor.x * svgW}
                cy={activeCursor.y * svgH}
                r={Math.max(2, cursorR - 2)}
                fill="none"
                stroke="#FFFFFF"
                strokeWidth={1.2}
              />
            </G>
          )}
        </Svg>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  canvasFrame: {
    borderRadius: 14,
    overflow: 'hidden',
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.22)',
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
