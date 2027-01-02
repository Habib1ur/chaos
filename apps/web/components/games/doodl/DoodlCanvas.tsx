'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Circle,
  Download,
  Eraser,
  FlipHorizontal2,
  Grid3x3,
  Highlighter,
  Maximize2,
  Minimize2,
  Minus,
  MoveUpRight,
  PaintBucket,
  Pencil,
  Pipette,
  Redo2,
  SprayCan,
  Square,
  Star,
  Trash2,
  Triangle,
  Undo2,
} from 'lucide-react';
import {
  DOODL_PALETTE,
  type DoodlPoint,
  type DoodlStroke,
  type DoodlTool,
} from '@chaos/shared';
import { drawDoodlStroke } from '@/lib/doodlCanvasRenderer';
import { getChaosSocket } from '@/lib/socket';

type UiTool = DoodlTool | 'eyedropper';
type MobileDockTab = 'draw' | 'shapes' | 'brush' | 'colors';

const QUICK_MOBILE_COLORS = [
  { hex: '#111111', name: 'Black' },
  { hex: '#FFFFFF', name: 'White' },
  { hex: '#E63946', name: 'Red' },
  { hex: '#F97316', name: 'Orange' },
  { hex: '#FACC15', name: 'Yellow' },
  { hex: '#16A34A', name: 'Green' },
  { hex: '#2563EB', name: 'Blue' },
  { hex: '#9333EA', name: 'Purple' },
] as const;

const OPACITY_OPTIONS = [
  { label: '100%', value: 1 },
  { label: '70%', value: 0.7 },
  { label: '40%', value: 0.4 },
  { label: '20%', value: 0.2 },
] as const;

const PRESET_SIZES = [4, 10, 20, 34] as const;

const DRAW_TOOLS: {
  id: UiTool;
  label: string;
  shortcut: string;
  icon: typeof Pencil;
}[] = [
  { id: 'pencil', label: 'Pencil', shortcut: 'P', icon: Pencil },
  { id: 'marker', label: 'Marker', shortcut: 'B', icon: Highlighter },
  { id: 'spray', label: 'Spray', shortcut: 'S', icon: SprayCan },
  { id: 'fill', label: 'Fill', shortcut: 'G', icon: PaintBucket },
  { id: 'eyedropper', label: 'Pick', shortcut: 'I', icon: Pipette },
  { id: 'eraser', label: 'Eraser', shortcut: 'E', icon: Eraser },
];

const SHAPE_TOOL_BUTTONS: {
  id: DoodlTool;
  label: string;
  shortcut: string;
  icon: typeof Minus;
}[] = [
  { id: 'line', label: 'Line', shortcut: 'L', icon: Minus },
  { id: 'arrow', label: 'Arrow', shortcut: 'A', icon: MoveUpRight },
  { id: 'rect', label: 'Rect', shortcut: 'R', icon: Square },
  { id: 'circle', label: 'Circle', shortcut: 'C', icon: Circle },
  { id: 'triangle', label: 'Tri', shortcut: 'T', icon: Triangle },
  { id: 'star', label: 'Star', shortcut: 'X', icon: Star },
];

const ALL_SHORTCUT_TOOLS = [...DRAW_TOOLS, ...SHAPE_TOOL_BUTTONS];

const isShapeTool = (t: UiTool): t is DoodlTool =>
  t === 'line' ||
  t === 'arrow' ||
  t === 'rect' ||
  t === 'circle' ||
  t === 'triangle' ||
  t === 'star';

const isFillableShape = (t: UiTool) =>
  t === 'rect' || t === 'circle' || t === 'triangle' || t === 'star';

function rgbToHex(r: number, g: number, b: number): string {
  return `#${[r, g, b]
    .map((v) => Math.max(0, Math.min(255, v)).toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase()}`;
}

export function DoodlCanvas({
  canDraw,
  allowDownload = false,
  strokes,
  activeStrokes,
  playerId,
  isFullscreen = false,
  isKeyboardOpen = false,
  onToggleFullscreen,
  onLocalStrokeStart,
  onLocalStrokeMove,
  onLocalStrokeEnd,
  onLocalClear,
}: {
  canDraw: boolean;
  allowDownload?: boolean;
  strokes: DoodlStroke[];
  activeStrokes: Record<string, DoodlStroke>;
  playerId: string;
  isFullscreen?: boolean;
  isKeyboardOpen?: boolean;
  onToggleFullscreen?: () => void;
  onLocalStrokeStart: (stroke: DoodlStroke) => void;
  onLocalStrokeMove: (strokeId: string, point: DoodlPoint) => void;
  onLocalStrokeEnd: (strokeId: string) => void;
  onLocalClear: () => void;
}) {
  const socket = getChaosSocket();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const committedCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const committedSizeRef = useRef<{ w: number; h: number }>({ w: 0, h: 0 });

  const [tool, setTool] = useState<UiTool>('pencil');
  const [prevDrawTool, setPrevDrawTool] = useState<DoodlTool>('pencil');
  const [color, setColor] = useState<string>(DOODL_PALETTE[0].hex);
  const [recentColors, setRecentColors] = useState<string[]>([
    DOODL_PALETTE[0].hex,
    '#E65C68',
    '#3478F6',
    '#16A36A',
    '#F59E0B',
  ]);
  const [brushSize, setBrushSize] = useState<number>(8);
  const [shapeFilled, setShapeFilled] = useState<boolean>(false);
  const [opacity, setOpacity] = useState<number>(1);
  const [mirrorMode, setMirrorMode] = useState<boolean>(false);
  const [showGrid, setShowGrid] = useState<boolean>(false);
  const [mobileDockTab, setMobileDockTab] = useState<MobileDockTab>('draw');
  const [cursorPos, setCursorPos] = useState<{ x: number; y: number; pxSize: number } | null>(null);

  const drawingStrokeIdRef = useRef<string | null>(null);
  const activePointerIdRef = useRef<number | null>(null);
  const lastEmitAtRef = useRef<number>(0);
  const lastPointRef = useRef<DoodlPoint | null>(null);
  const lastEmittedPointRef = useRef<DoodlPoint | null>(null);

  const selectColor = useCallback((hex: string) => {
    const clean = hex.toUpperCase();
    setColor(clean);
    setRecentColors((prev) => [clean, ...prev.filter((c) => c.toUpperCase() !== clean)].slice(0, 6));
  }, []);

  const selectTool = useCallback(
    (next: UiTool) => {
      if (next !== 'eyedropper') {
        setPrevDrawTool(next);
      }
      setTool(next);
    },
    []
  );

  const ensureCommittedCanvas = useCallback((w: number, h: number): HTMLCanvasElement | null => {
    if (typeof document === 'undefined' || w <= 0 || h <= 0) return null;
    if (!committedCanvasRef.current) {
      committedCanvasRef.current = document.createElement('canvas');
    }
    const off = committedCanvasRef.current;
    if (off.width !== w || off.height !== h) {
      off.width = w;
      off.height = h;
    }
    return off;
  }, []);

  const renderCommittedLayer = useCallback(
    (strokeList: DoodlStroke[], w: number, h: number) => {
      const off = ensureCommittedCanvas(w, h);
      if (!off) return;
      const offCtx = off.getContext('2d');
      if (!offCtx) return;
      offCtx.fillStyle = '#FFFFFF';
      offCtx.fillRect(0, 0, w, h);
      for (const s of strokeList) {
        drawDoodlStroke(offCtx, s, w, h);
      }
      committedSizeRef.current = { w, h };
    },
    [ensureCommittedCanvas]
  );

  const compositeFrame = useCallback((activeMap: Record<string, DoodlStroke>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const w = canvas.width;
    const h = canvas.height;
    if (w <= 0 || h <= 0) return;

    const off = committedCanvasRef.current;
    if (off && committedSizeRef.current.w === w && committedSizeRef.current.h === h) {
      ctx.drawImage(off, 0, 0);
    } else {
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, w, h);
    }

    for (const s of Object.values(activeMap)) {
      drawDoodlStroke(ctx, s, w, h);
    }
  }, []);

  const strokesRef = useRef(strokes);
  strokesRef.current = strokes;
  const activeStrokesRef = useRef(activeStrokes);
  activeStrokesRef.current = activeStrokes;

  const syncSizeRef = useRef<() => void>(() => {});
  syncSizeRef.current = () => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;
    const rect = container.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const nextW = Math.round(rect.width * dpr);
    const nextH = Math.round(rect.height * dpr);
    if (canvas.width !== nextW || canvas.height !== nextH) {
      canvas.width = nextW;
      canvas.height = nextH;
      renderCommittedLayer(strokesRef.current, nextW, nextH);
      compositeFrame(activeStrokesRef.current);
    }
  };

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    syncSizeRef.current();
    const ro = new ResizeObserver(() => syncSizeRef.current());
    ro.observe(container);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || canvas.width <= 0 || canvas.height <= 0) return;
    renderCommittedLayer(strokes, canvas.width, canvas.height);
    compositeFrame(activeStrokesRef.current);
  }, [strokes, renderCommittedLayer, compositeFrame]);

  useEffect(() => {
    compositeFrame(activeStrokes);
  }, [activeStrokes, compositeFrame]);

  useEffect(() => {
    if (!canDraw) {
      drawingStrokeIdRef.current = null;
      activePointerIdRef.current = null;
      lastPointRef.current = null;
      lastEmittedPointRef.current = null;
      setCursorPos(null);
    }
  }, [canDraw]);

  // Keyboard shortcuts for drawer
  useEffect(() => {
    if (!canDraw) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        socket.emit('doodl:drawing:redo');
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        socket.emit('doodl:drawing:undo');
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        socket.emit('doodl:drawing:redo');
        return;
      }
      if (e.key === '[') {
        setBrushSize((s) => Math.max(2, s - 2));
        return;
      }
      if (e.key === ']') {
        setBrushSize((s) => Math.min(44, s + 2));
        return;
      }

      const upper = e.key.toUpperCase();
      if (upper === 'M') {
        setMirrorMode((v) => !v);
        return;
      }
      const matched = ALL_SHORTCUT_TOOLS.find((t) => t.shortcut === upper);
      if (matched) selectTool(matched.id);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [canDraw, socket, selectTool]);

  const getNormPoint = (e: React.PointerEvent<HTMLCanvasElement>): DoodlPoint => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    return {
      x: Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width)),
      y: Math.min(1, Math.max(0, (e.clientY - rect.top) / rect.height)),
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!canDraw) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (activePointerIdRef.current !== null && activePointerIdRef.current !== e.pointerId) return;

    const pt = getNormPoint(e);

    // Eyedropper picks color from rendered canvas without emitting a stroke
    if (tool === 'eyedropper') {
      const canvas = canvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          const px = Math.min(canvas.width - 1, Math.max(0, Math.round(pt.x * canvas.width)));
          const py = Math.min(canvas.height - 1, Math.max(0, Math.round(pt.y * canvas.height)));
          const [r, g, b] = ctx.getImageData(px, py, 1, 1).data;
          selectColor(rgbToHex(r ?? 0, g ?? 0, b ?? 0));
        }
      }
      setTool(prevDrawTool === 'eraser' ? 'pencil' : prevDrawTool);
      return;
    }

    activePointerIdRef.current = e.pointerId;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore pointer capture errors
    }

    const id = `str-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const activeTool = tool;
    const stroke: DoodlStroke = {
      id,
      playerId,
      tool: activeTool,
      color,
      size: brushSize,
      points: [pt],
      filled: isFillableShape(activeTool) ? shapeFilled : undefined,
      opacity: activeTool === 'eraser' ? 1 : opacity,
      mirror: mirrorMode && activeTool !== 'fill' ? true : undefined,
    };

    drawingStrokeIdRef.current = id;
    lastPointRef.current = pt;
    lastEmittedPointRef.current = pt;
    lastEmitAtRef.current = Date.now();
    onLocalStrokeStart(stroke);
    socket.emit('doodl:drawing:start', {
      id,
      tool: activeTool,
      color,
      size: brushSize,
      point: pt,
      filled: stroke.filled,
      opacity: stroke.opacity,
      mirror: stroke.mirror,
    });

    if (activeTool === 'fill') {
      drawingStrokeIdRef.current = null;
      activePointerIdRef.current = null;
      lastPointRef.current = null;
      lastEmittedPointRef.current = null;
      onLocalStrokeEnd(id);
      socket.emit('doodl:drawing:end', { strokeId: id });
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (canDraw && canvas) {
      const rect = canvas.getBoundingClientRect();
      const mult = tool === 'marker' ? 1.65 : 1;
      const pxSize = Math.max(4, (brushSize * mult * rect.width) / 800);
      setCursorPos({
        x: e.clientX - rect.left,
        y: e.clientY - rect.top,
        pxSize,
      });
    }
    const strokeId = drawingStrokeIdRef.current;
    if (!canDraw || !strokeId) return;
    if (activePointerIdRef.current !== null && activePointerIdRef.current !== e.pointerId) return;
    const pt = getNormPoint(e);
    lastPointRef.current = pt;
    onLocalStrokeMove(strokeId, pt);

    const now = Date.now();
    if (now - lastEmitAtRef.current >= 16) {
      lastEmitAtRef.current = now;
      lastEmittedPointRef.current = pt;
      socket.emit('doodl:drawing:move', { strokeId, point: pt });
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (activePointerIdRef.current !== null && activePointerIdRef.current !== e.pointerId) return;
    const strokeId = drawingStrokeIdRef.current;
    if (!strokeId) {
      activePointerIdRef.current = null;
      return;
    }
    const lastPt = lastPointRef.current;
    const lastEmitted = lastEmittedPointRef.current;
    if (
      lastPt &&
      (!lastEmitted || lastPt.x !== lastEmitted.x || lastPt.y !== lastEmitted.y)
    ) {
      socket.emit('doodl:drawing:move', { strokeId, point: lastPt });
    }
    drawingStrokeIdRef.current = null;
    activePointerIdRef.current = null;
    lastPointRef.current = null;
    lastEmittedPointRef.current = null;
    onLocalStrokeEnd(strokeId);
    socket.emit('doodl:drawing:end', { strokeId });
  };

  const downloadPng = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const link = document.createElement('a');
    link.download = `chaos-doodl-${Date.now()}.png`;
    link.href = canvas.toDataURL('image/png');
    link.click();
  };

  const previewDiameter = Math.max(6, Math.min(34, brushSize * (tool === 'marker' ? 1.05 : 0.8)));

  const stageSizeClass = isFullscreen
    ? canDraw
      ? 'w-full h-[62dvh] min-h-[380px] sm:h-auto sm:min-h-0 sm:aspect-[16/10] sm:max-h-[62dvh] sm:max-w-[calc(62dvh*1.6)] mx-auto'
      : isKeyboardOpen
        ? 'w-full h-[44dvh] min-h-[240px] sm:h-auto sm:min-h-0 sm:aspect-[16/10] sm:max-h-[72dvh] sm:max-w-[calc(72dvh*1.6)] mx-auto'
        : 'w-full h-[70dvh] min-h-[420px] sm:h-auto sm:min-h-0 sm:aspect-[16/10] sm:max-h-[72dvh] sm:max-w-[calc(72dvh*1.6)] mx-auto'
    : !canDraw && isKeyboardOpen
      ? 'w-full h-[38dvh] min-h-[220px] max-h-[360px] sm:h-auto sm:min-h-0 sm:max-h-none sm:aspect-[4/3] lg:aspect-[16/10]'
      : 'w-full h-[54dvh] min-h-[340px] max-h-[540px] sm:h-auto sm:min-h-0 sm:max-h-none sm:aspect-[4/3] lg:aspect-[16/10]';

  return (
    <div className="space-y-2 sm:space-y-2.5">
      {/* Canvas Stage */}
      <div
        ref={containerRef}
        className={`relative rounded-xl sm:rounded-2xl overflow-hidden border-2 border-arcade-border bg-white shadow-xl ${stageSizeClass}`}
      >
        <canvas
          ref={canvasRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          onPointerLeave={() => setCursorPos(null)}
          style={{ touchAction: 'none' }}
          className={`w-full h-full block ${canDraw ? 'cursor-crosshair' : 'cursor-default'}`}
        />

        {/* Drawer-only Reference Grid Overlay (excluded from PNG download) */}
        {canDraw && showGrid && (
          <div
            className="pointer-events-none absolute inset-0 opacity-30"
            style={{
              backgroundImage:
                'linear-gradient(to right, rgba(15,23,42,0.18) 1px, transparent 1px), linear-gradient(to bottom, rgba(15,23,42,0.18) 1px, transparent 1px)',
              backgroundSize: '6.25% 10%',
            }}
          />
        )}

        {/* Drawer-only Mirror Symmetry Axis Guide */}
        {canDraw && mirrorMode && tool !== 'fill' && (
          <div className="pointer-events-none absolute inset-y-0 left-1/2 -translate-x-1/2 border-l-2 border-dashed border-arcade-purple/60" />
        )}

        {/* Live Brush Cursor Ring */}
        {canDraw && cursorPos && tool !== 'fill' && tool !== 'eyedropper' && (
          <div
            className="pointer-events-none absolute rounded-full -translate-x-1/2 -translate-y-1/2 border"
            style={{
              left: cursorPos.x,
              top: cursorPos.y,
              width: cursorPos.pxSize,
              height: cursorPos.pxSize,
              borderColor: tool === 'eraser' ? '#0F172A' : color,
              backgroundColor:
                tool === 'eraser'
                  ? 'rgba(255,255,255,0.5)'
                  : tool === 'marker'
                    ? `${color}33`
                    : 'transparent',
            }}
          />
        )}

        {/* Active Tool Status Chip (top-left, drawer only) */}
        {canDraw && (
          <div className="pointer-events-none absolute top-2 left-2 flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-slate-900/75 text-white text-[10px] font-mono font-bold backdrop-blur-sm border border-white/10">
            <span
              className="w-2.5 h-2.5 rounded-full border border-white/40"
              style={{ backgroundColor: tool === 'eraser' ? '#FFFFFF' : color }}
            />
            <span className="uppercase">{tool}</span>
            <span className="opacity-65">· {brushSize}px</span>
            {mirrorMode && <span className="text-purple-300">· MIRROR</span>}
          </div>
        )}

        {/* Top-right Download / Fullscreen quick controls */}
        <div className="absolute top-2 right-2 flex items-center gap-1.5">
          {(canDraw || allowDownload) && (
            <button
              type="button"
              onClick={downloadPng}
              title="Download drawing as PNG"
              aria-label="Download drawing as PNG"
              className="min-w-[44px] min-h-[44px] sm:min-w-[36px] sm:min-h-[36px] p-2 rounded-lg bg-slate-900/80 hover:bg-slate-900 text-white border border-white/15 shadow-sm transition-colors inline-flex items-center justify-center touch-manipulation"
            >
              <Download className="w-4 h-4" aria-hidden="true" />
            </button>
          )}
          {onToggleFullscreen && (
            <button
              type="button"
              onClick={onToggleFullscreen}
              title={isFullscreen ? 'Exit Fullscreen' : 'Fullscreen Canvas'}
              aria-label={isFullscreen ? 'Exit Fullscreen' : 'Fullscreen Canvas'}
              className="min-w-[44px] min-h-[44px] sm:min-w-[36px] sm:min-h-[36px] px-2.5 sm:px-2 py-2 rounded-lg bg-slate-900/80 hover:bg-slate-900 text-white border border-white/15 shadow-sm transition-colors inline-flex items-center justify-center gap-1.5 text-xs font-bold touch-manipulation"
            >
              {isFullscreen ? (
                <Minimize2 className="w-4 h-4" aria-hidden="true" />
              ) : (
                <Maximize2 className="w-4 h-4" aria-hidden="true" />
              )}
              <span className="sm:hidden">{isFullscreen ? 'Exit' : 'Big'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Mobile Instant Color + Undo/Redo/Clear Strip (keeps canvas dominant without scrolling) */}
      {canDraw && (
        <div className="sm:hidden flex items-center justify-between gap-1.5 px-2 py-1.5 rounded-xl bg-arcade-bg-secondary border border-arcade-border">
          <div
            role="region"
            aria-label="Quick colors"
            tabIndex={0}
            className="flex items-center gap-1.5 overflow-x-auto py-0.5 min-w-0"
          >
            {QUICK_MOBILE_COLORS.map(({ hex, name }) => {
              const active = color.toUpperCase() === hex.toUpperCase() && tool !== 'eraser';
              return (
                <button
                  key={hex}
                  type="button"
                  onClick={() => {
                    selectColor(hex);
                    if (tool === 'eraser') selectTool('pencil');
                  }}
                  aria-label={`Color ${name}`}
                  className={`min-w-[36px] min-h-[36px] w-9 h-9 shrink-0 rounded-full border-2 transition-transform touch-manipulation ${
                    active
                      ? 'scale-105 ring-2 ring-arcade-lime border-slate-900'
                      : 'border-white/25'
                  }`}
                  style={{ backgroundColor: hex }}
                />
              );
            })}
          </div>
          <div className="flex items-center gap-1 shrink-0 pl-1 border-l border-arcade-divider">
            <button
              type="button"
              onClick={() => socket.emit('doodl:drawing:undo')}
              aria-label="Undo"
              className="min-w-[44px] min-h-[44px] rounded-lg bg-arcade-surface border border-arcade-border text-arcade-text-secondary active:text-arcade-text inline-flex items-center justify-center touch-manipulation"
            >
              <Undo2 className="w-4 h-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => socket.emit('doodl:drawing:redo')}
              aria-label="Redo"
              className="min-w-[44px] min-h-[44px] rounded-lg bg-arcade-surface border border-arcade-border text-arcade-text-secondary active:text-arcade-text inline-flex items-center justify-center touch-manipulation"
            >
              <Redo2 className="w-4 h-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => {
                onLocalClear();
                socket.emit('doodl:drawing:clear');
              }}
              aria-label="Clear canvas"
              className="min-w-[44px] min-h-[44px] rounded-lg bg-red-500/15 border border-red-400/30 text-red-400 inline-flex items-center justify-center touch-manipulation"
            >
              <Trash2 className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      {/* Modern Organized Studio Dock */}
      {canDraw && (
        <div className="rounded-xl sm:rounded-2xl bg-arcade-bg-secondary border border-arcade-border p-2 sm:p-3 space-y-2 sm:space-y-3 shadow-md">
          {/* Mobile Tab Bar (collapses studio panels on phones so canvas stays huge) */}
          <div
            role="tablist"
            aria-label="Drawing studio tools"
            className="sm:hidden grid grid-cols-4 gap-1 p-1 rounded-xl bg-arcade-surface border border-arcade-border"
          >
            {(
              [
                { id: 'draw', label: 'Draw' },
                { id: 'shapes', label: 'Shapes' },
                { id: 'brush', label: 'Brush' },
                { id: 'colors', label: 'Colors' },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={mobileDockTab === t.id}
                onClick={() => setMobileDockTab(t.id)}
                className={`min-h-[44px] rounded-lg font-mono text-xs font-bold transition-colors touch-manipulation ${
                  mobileDockTab === t.id
                    ? 'bg-arcade-orange text-arcade-bg shadow-sm'
                    : 'text-arcade-text-secondary hover:text-arcade-text'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {/* Top Bar: Grouped Draw Tools | Shapes | Guides & History */}
          <div className={`flex-wrap items-center justify-between gap-2 sm:pb-2.5 sm:border-b sm:border-arcade-divider ${
            mobileDockTab === 'draw' || mobileDockTab === 'shapes' ? 'flex' : 'hidden sm:flex'
          }`}>
            {/* Draw Group */}
            <div className={`flex-wrap items-center gap-1 bg-arcade-surface/80 p-1 rounded-xl border border-arcade-border ${
              mobileDockTab === 'draw' ? 'flex w-full sm:w-auto justify-between sm:justify-start' : 'hidden sm:flex'
            }`}>
              <span className="hidden xl:inline px-1.5 font-mono text-[0.6875rem] font-bold uppercase tracking-wider text-arcade-text-muted">
                Draw
              </span>
              {DRAW_TOOLS.map((t) => {
                const Icon = t.icon;
                const active = tool === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => selectTool(t.id)}
                    title={`${t.label} (${t.shortcut})`}
                    aria-label={t.label}
                    className={`min-h-[44px] min-w-[44px] sm:min-h-[36px] sm:min-w-[36px] px-2.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1 transition-all touch-manipulation ${
                      active
                        ? 'bg-arcade-orange text-arcade-bg shadow-sm font-bold'
                        : 'text-arcade-text-secondary hover:text-arcade-text hover:bg-arcade-bg-secondary'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">{t.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Shapes Group */}
            <div className={`flex-wrap items-center gap-1 bg-arcade-surface/80 p-1 rounded-xl border border-arcade-border ${
              mobileDockTab === 'shapes' ? 'flex w-full sm:w-auto justify-between sm:justify-start' : 'hidden sm:flex'
            }`}>
              <span className="hidden xl:inline px-1.5 font-mono text-[0.6875rem] font-bold uppercase tracking-wider text-arcade-text-muted">
                Shapes
              </span>
              {SHAPE_TOOL_BUTTONS.map((t) => {
                const Icon = t.icon;
                const active = tool === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => selectTool(t.id)}
                    title={`${t.label} (${t.shortcut})`}
                    aria-label={t.label}
                    className={`min-h-[44px] min-w-[44px] sm:min-h-[36px] sm:min-w-[36px] p-1.5 sm:px-2 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1 transition-all touch-manipulation ${
                      active
                        ? 'bg-arcade-purple text-white shadow-sm font-bold'
                        : 'text-arcade-text-secondary hover:text-arcade-text hover:bg-arcade-bg-secondary'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span className="hidden 2xl:inline">{t.label}</span>
                  </button>
                );
              })}
              {isFillableShape(tool) && (
                <button
                  type="button"
                  onClick={() => setShapeFilled((v) => !v)}
                  className={`min-h-[36px] px-2.5 py-1 rounded-lg text-[0.6875rem] font-mono font-bold border transition-colors touch-manipulation ${
                    shapeFilled
                      ? 'bg-arcade-lime text-arcade-bg border-arcade-lime'
                      : 'bg-arcade-bg-secondary border-arcade-border text-arcade-text-secondary hover:text-arcade-text'
                  }`}
                >
                  {shapeFilled ? 'Filled' : 'Outline'}
                </button>
              )}
            </div>

            {/* Guides & History Group */}
            <div className={`items-center gap-1 bg-arcade-surface/80 p-1 rounded-xl border border-arcade-border ${
              mobileDockTab === 'draw' ? 'flex w-full sm:w-auto justify-between sm:justify-start' : 'hidden sm:flex'
            }`}>
              <button
                type="button"
                onClick={() => setMirrorMode((v) => !v)}
                title="Mirror Symmetry (M)"
                aria-label="Toggle Mirror Symmetry"
                className={`min-h-[36px] p-1.5 px-2.5 rounded-lg text-xs font-bold inline-flex items-center gap-1 transition-colors touch-manipulation ${
                  mirrorMode
                    ? 'bg-arcade-purple text-white'
                    : 'text-arcade-text-secondary hover:text-arcade-text hover:bg-arcade-bg-secondary'
                }`}
              >
                <FlipHorizontal2 className="w-3.5 h-3.5" />
                <span className="hidden md:inline">Mirror</span>
              </button>
              <button
                type="button"
                onClick={() => setShowGrid((v) => !v)}
                title="Toggle Reference Grid"
                aria-label="Toggle Reference Grid"
                className={`p-1.5 rounded-lg transition-colors ${
                  showGrid
                    ? 'bg-arcade-lime text-arcade-bg'
                    : 'text-arcade-text-secondary hover:text-arcade-text hover:bg-arcade-bg-secondary'
                }`}
              >
                <Grid3x3 className="w-3.5 h-3.5" />
              </button>
              <div className="w-px h-5 bg-arcade-divider mx-0.5" />
              <button
                type="button"
                onClick={() => socket.emit('doodl:drawing:undo')}
                title="Undo (Ctrl+Z)"
                aria-label="Undo"
                className="p-1.5 rounded-lg text-arcade-text-secondary hover:text-arcade-text hover:bg-arcade-bg-secondary"
              >
                <Undo2 className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => socket.emit('doodl:drawing:redo')}
                title="Redo (Ctrl+Y / Ctrl+Shift+Z)"
                aria-label="Redo"
                className="p-1.5 rounded-lg text-arcade-text-secondary hover:text-arcade-text hover:bg-arcade-bg-secondary"
              >
                <Redo2 className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => {
                  onLocalClear();
                  socket.emit('doodl:drawing:clear');
                }}
                title="Clear Canvas"
                aria-label="Clear canvas"
                className="p-1.5 rounded-lg text-red-400 hover:bg-red-500/15"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Bottom Tray: Brush Studio | Color Studio */}
          <div className={`grid-cols-1 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)] gap-2 sm:gap-3 ${
            mobileDockTab === 'brush' || mobileDockTab === 'colors' ? 'grid' : 'hidden sm:grid'
          }`}>
            {/* Brush Controls */}
            <div className={`flex-wrap items-center gap-2.5 sm:gap-3 bg-arcade-surface/60 rounded-xl border border-arcade-border px-2.5 sm:px-3 py-2 ${
              mobileDockTab === 'brush' ? 'flex' : 'hidden sm:flex'
            }`}>
              <div
                className="w-10 h-10 rounded-lg bg-white border border-arcade-border flex items-center justify-center shrink-0 shadow-inner"
                title="Live brush preview"
              >
                <span
                  className="rounded-full block transition-all"
                  style={{
                    width: previewDiameter,
                    height: previewDiameter,
                    backgroundColor: tool === 'eraser' ? '#E2E8F0' : color,
                    border: tool === 'eraser' ? '1.5px solid #0F172A' : 'none',
                    opacity: tool === 'eraser' ? 1 : tool === 'marker' ? opacity * 0.5 : opacity,
                  }}
                />
              </div>

              <div className="flex-1 min-w-[140px] space-y-1.5">
                <div className="flex items-center justify-between text-[0.6875rem] font-mono font-bold text-arcade-text-secondary">
                  <span className="tabular-nums">BRUSH · {brushSize}px</span>
                  <div className="flex items-center gap-1">
                    {PRESET_SIZES.map((sz) => (
                      <button
                        key={sz}
                        type="button"
                        onClick={() => setBrushSize(sz)}
                        aria-label={`Brush size ${sz}px`}
                        className={`w-7 h-7 rounded-md flex items-center justify-center border touch-manipulation ${
                          brushSize === sz
                            ? 'bg-arcade-orange/25 border-arcade-orange'
                            : 'bg-arcade-bg-secondary border-arcade-border hover:border-white/30'
                        }`}
                      >
                        <span
                          className="rounded-full bg-arcade-text block"
                          style={{
                            width: Math.max(3, Math.min(11, sz * 0.34)),
                            height: Math.max(3, Math.min(11, sz * 0.34)),
                          }}
                        />
                      </button>
                    ))}
                  </div>
                </div>
                <input
                  type="range"
                  min={2}
                  max={44}
                  value={brushSize}
                  onChange={(e) => setBrushSize(Number(e.target.value))}
                  aria-label="Brush size slider"
                  className="w-full h-1.5 rounded-lg appearance-none bg-arcade-bg-secondary accent-arcade-orange cursor-pointer"
                />
              </div>

              <div className="flex items-center gap-1">
                {OPACITY_OPTIONS.map((op) => (
                  <button
                    key={op.label}
                    type="button"
                    onClick={() => setOpacity(op.value)}
                    className={`px-1.5 py-1 rounded text-[10px] font-mono font-bold border transition-colors ${
                      opacity === op.value
                        ? 'bg-arcade-purple text-white border-arcade-purple'
                        : 'bg-arcade-bg-secondary border-arcade-border text-arcade-text-secondary hover:text-arcade-text'
                    }`}
                  >
                    {op.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Color Studio */}
            <div className={`bg-arcade-surface/60 rounded-xl border border-arcade-border px-2.5 sm:px-3 py-2 flex-col gap-2 ${
              mobileDockTab === 'colors' ? 'flex' : 'hidden sm:flex'
            }`}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <label
                    className="w-7 h-7 rounded-lg border-2 border-white/60 overflow-hidden cursor-pointer relative shrink-0 shadow-sm"
                    style={{ backgroundColor: color }}
                    title="Pick custom color"
                  >
                    <input
                      type="color"
                      value={color}
                      onChange={(e) => {
                        selectColor(e.target.value);
                        if (tool === 'eraser') selectTool('pencil');
                      }}
                      aria-label="Custom brush color"
                      className="opacity-0 absolute inset-0 w-full h-full cursor-pointer"
                    />
                  </label>
                  <span className="font-mono text-[10px] font-bold text-arcade-text-secondary uppercase">
                    {color}
                  </span>
                </div>

                {/* Recent Colors */}
                <div className="flex items-center gap-1">
                  <span className="font-mono text-[0.6875rem] font-bold uppercase text-arcade-text-muted mr-1">
                    Recent
                  </span>
                  {recentColors.map((rc) => (
                    <button
                      key={rc}
                      type="button"
                      onClick={() => {
                        selectColor(rc);
                        if (tool === 'eraser') selectTool('pencil');
                      }}
                      title={rc}
                      aria-label={`Recent color ${rc}`}
                      className={`w-7 h-7 rounded-md border transition-transform touch-manipulation ${
                        color.toUpperCase() === rc.toUpperCase() && tool !== 'eraser'
                          ? 'scale-110 ring-2 ring-arcade-lime border-slate-900'
                          : 'border-white/25 hover:scale-110'
                      }`}
                      style={{ backgroundColor: rc }}
                    />
                  ))}
                </div>
              </div>

              {/* Organized 24-color palette */}
              <div className="grid grid-cols-6 sm:grid-cols-8 lg:grid-cols-12 gap-1.5">
                {DOODL_PALETTE.map((c) => {
                  const active = color.toUpperCase() === c.hex.toUpperCase() && tool !== 'eraser';
                  return (
                    <button
                      key={c.hex}
                      type="button"
                      onClick={() => {
                        selectColor(c.hex);
                        if (tool === 'eraser') selectTool('pencil');
                      }}
                      title={c.name}
                      aria-label={`Color ${c.name}`}
                      className={`min-h-[34px] sm:min-h-[28px] w-full rounded-md border transition-transform touch-manipulation ${
                        active
                          ? 'scale-110 ring-2 ring-white border-slate-900 z-10'
                          : 'border-white/20 hover:scale-110'
                      }`}
                      style={{ backgroundColor: c.hex }}
                    />
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
