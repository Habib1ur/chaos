'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Circle,
  Download,
  Eraser,
  Maximize2,
  Minimize2,
  Minus,
  PaintBucket,
  Pencil,
  Redo2,
  SprayCan,
  Square,
  Trash2,
  Undo2,
} from 'lucide-react';
import {
  DOODL_BRUSH_SIZES,
  DOODL_PALETTE,
  type DoodlPoint,
  type DoodlStroke,
  type DoodlTool,
} from '@chaos/shared';
import { drawDoodlStroke } from '@/lib/doodlCanvasRenderer';
import { getChaosSocket } from '@/lib/socket';

const OPACITY_OPTIONS = [
  { label: '100%', value: 1 },
  { label: '60%', value: 0.6 },
  { label: '30%', value: 0.3 },
] as const;

const TOOL_BUTTONS: {
  id: DoodlTool;
  label: string;
  shortcut: string;
  icon: typeof Pencil;
}[] = [
  { id: 'pencil', label: 'Pencil', shortcut: 'P', icon: Pencil },
  { id: 'spray', label: 'Spray', shortcut: 'S', icon: SprayCan },
  { id: 'fill', label: 'Fill', shortcut: 'G', icon: PaintBucket },
  { id: 'line', label: 'Line', shortcut: 'L', icon: Minus },
  { id: 'rect', label: 'Rect', shortcut: 'R', icon: Square },
  { id: 'circle', label: 'Circle', shortcut: 'C', icon: Circle },
  { id: 'eraser', label: 'Eraser', shortcut: 'E', icon: Eraser },
];

const isShapeTool = (t: DoodlTool) => t === 'line' || t === 'rect' || t === 'circle';

export function DoodlCanvas({
  canDraw,
  allowDownload = false,
  strokes,
  activeStrokes,
  playerId,
  isFullscreen = false,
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
  onToggleFullscreen?: () => void;
  onLocalStrokeStart: (stroke: DoodlStroke) => void;
  onLocalStrokeMove: (strokeId: string, point: DoodlPoint) => void;
  onLocalStrokeEnd: (strokeId: string) => void;
  onLocalClear: () => void;
}) {
  const socket = getChaosSocket();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const [tool, setTool] = useState<DoodlTool>('pencil');
  const [color, setColor] = useState<string>(DOODL_PALETTE[0].hex);
  const [brushSize, setBrushSize] = useState<number>(DOODL_BRUSH_SIZES[1]);
  const [shapeFilled, setShapeFilled] = useState<boolean>(false);
  const [opacity, setOpacity] = useState<number>(1);
  const [cursorPos, setCursorPos] = useState<{ x: number; y: number; pxSize: number } | null>(null);

  const drawingStrokeIdRef = useRef<string | null>(null);
  const lastEmitAtRef = useRef<number>(0);

  const redrawAll = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, w, h);

    for (const s of strokes) {
      drawDoodlStroke(ctx, s, w, h);
    }
    for (const s of Object.values(activeStrokes)) {
      drawDoodlStroke(ctx, s, w, h);
    }
  }, [strokes, activeStrokes]);

  // Resize canvas to crisp internal resolution matching container aspect
  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;

    const syncSize = () => {
      const rect = container.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(rect.width * dpr);
      canvas.height = Math.round(rect.height * dpr);
      redrawAll();
    };

    syncSize();
    const ro = new ResizeObserver(syncSize);
    ro.observe(container);
    return () => ro.disconnect();
  }, [redrawAll]);

  useEffect(() => {
    redrawAll();
  }, [redrawAll]);

  // Keyboard shortcuts for drawer
  useEffect(() => {
    if (!canDraw) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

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

      const key = e.key.toUpperCase();
      const matched = TOOL_BUTTONS.find((t) => t.shortcut === key);
      if (matched) setTool(matched.id);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [canDraw, socket]);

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
    e.currentTarget.setPointerCapture(e.pointerId);
    const pt = getNormPoint(e);
    const id = `str-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

    const stroke: DoodlStroke = {
      id,
      playerId,
      tool,
      color,
      size: brushSize,
      points: [pt],
      filled: isShapeTool(tool) ? shapeFilled : undefined,
      opacity,
    };

    drawingStrokeIdRef.current = id;
    onLocalStrokeStart(stroke);
    socket.emit('doodl:drawing:start', {
      id,
      tool,
      color,
      size: brushSize,
      point: pt,
      filled: stroke.filled,
      opacity,
    });

    if (tool === 'fill') {
      drawingStrokeIdRef.current = null;
      onLocalStrokeEnd(id);
      socket.emit('doodl:drawing:end', { strokeId: id });
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (canDraw && canvas) {
      const rect = canvas.getBoundingClientRect();
      const pxSize = Math.max(4, (brushSize * rect.width) / 800);
      setCursorPos({
        x: e.clientX - rect.left,
        y: e.clientY - rect.top,
        pxSize,
      });
    }
    const strokeId = drawingStrokeIdRef.current;
    if (!canDraw || !strokeId) return;
    const pt = getNormPoint(e);
    onLocalStrokeMove(strokeId, pt);

    const now = Date.now();
    if (now - lastEmitAtRef.current >= 16) {
      lastEmitAtRef.current = now;
      socket.emit('doodl:drawing:move', { strokeId, point: pt });
    }
  };

  const handlePointerUp = () => {
    const strokeId = drawingStrokeIdRef.current;
    if (!strokeId) return;
    drawingStrokeIdRef.current = null;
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

  return (
    <div className="space-y-2.5">
      {/* Canvas Surface */}
      <div
        ref={containerRef}
        className={`relative w-full rounded-xl overflow-hidden border-2 border-arcade-border bg-white shadow-lg ${
          isFullscreen ? 'h-[72vh]' : 'aspect-[4/4.2] min-h-[340px] sm:min-h-0 sm:aspect-[16/10]'
        }`}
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

        {/* Live Brush Cursor Ring */}
        {canDraw && cursorPos && tool !== 'fill' && (
          <div
            className="pointer-events-none absolute rounded-full -translate-x-1/2 -translate-y-1/2 border"
            style={{
              left: cursorPos.x,
              top: cursorPos.y,
              width: cursorPos.pxSize,
              height: cursorPos.pxSize,
              borderColor: tool === 'eraser' ? '#0F172A' : color,
              backgroundColor: tool === 'eraser' ? 'rgba(255,255,255,0.45)' : 'transparent',
            }}
          />
        )}

        {/* Top-right Download / Fullscreen quick controls */}
        <div className="absolute top-2 right-2 flex items-center gap-1.5">
          {(canDraw || allowDownload) && (
            <button
              type="button"
              onClick={downloadPng}
              title="Download drawing as PNG"
              className="p-2 rounded-lg bg-slate-900/80 hover:bg-slate-900 text-white border border-white/15 shadow-sm transition-colors"
            >
              <Download className="w-4 h-4" />
            </button>
          )}
          {onToggleFullscreen && (
            <button
              type="button"
              onClick={onToggleFullscreen}
              title={isFullscreen ? 'Exit Fullscreen' : 'Fullscreen Canvas'}
              className="p-2 rounded-lg bg-slate-900/80 hover:bg-slate-900 text-white border border-white/15 shadow-sm transition-colors"
            >
              {isFullscreen ? (
                <Minimize2 className="w-4 h-4" />
              ) : (
                <Maximize2 className="w-4 h-4" />
              )}
            </button>
          )}
        </div>
      </div>

      {/* Drawer Toolbar */}
      {canDraw && (
        <div className="p-3 rounded-xl bg-arcade-bg-secondary border border-arcade-border space-y-2.5">
          {/* Row 1: Tools + Undo/Redo/Clear */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1">
              {TOOL_BUTTONS.map((t) => {
                const Icon = t.icon;
                const active = tool === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setTool(t.id)}
                    title={`${t.label} (${t.shortcut})`}
                    className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1 border transition-colors ${
                      active
                        ? 'bg-arcade-orange text-arcade-bg border-arcade-orange'
                        : 'bg-arcade-surface border-arcade-border text-arcade-text-secondary hover:text-arcade-text'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">{t.label}</span>
                  </button>
                );
              })}

              {isShapeTool(tool) && (
                <button
                  type="button"
                  onClick={() => setShapeFilled(!shapeFilled)}
                  className={`px-2 py-1.5 rounded-lg text-[11px] font-bold border ${
                    shapeFilled
                      ? 'bg-arcade-purple text-white border-arcade-purple'
                      : 'bg-arcade-surface border-arcade-border text-arcade-text-secondary'
                  }`}
                >
                  {shapeFilled ? 'Filled' : 'Outline'}
                </button>
              )}
            </div>

            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => socket.emit('doodl:drawing:undo')}
                title="Undo (Ctrl+Z)"
                className="p-1.5 rounded-lg bg-arcade-surface border border-arcade-border text-arcade-text-secondary hover:text-arcade-text"
              >
                <Undo2 className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => socket.emit('doodl:drawing:redo')}
                title="Redo (Ctrl+Y)"
                className="p-1.5 rounded-lg bg-arcade-surface border border-arcade-border text-arcade-text-secondary hover:text-arcade-text"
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
                className="p-1.5 rounded-lg bg-arcade-surface border border-arcade-border text-red-400 hover:bg-red-500/15"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Row 2: 24-Color Palette + Custom Picker + Brush Size + Opacity */}
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-1">
              {DOODL_PALETTE.map((c) => (
                <button
                  key={c.hex}
                  type="button"
                  onClick={() => {
                    setColor(c.hex);
                    if (tool === 'eraser') setTool('pencil');
                  }}
                  title={c.name}
                  className={`w-5 h-5 rounded-full border transition-transform ${
                    color === c.hex && tool !== 'eraser'
                      ? 'scale-125 ring-2 ring-white border-slate-900'
                      : 'border-white/20 hover:scale-110'
                  }`}
                  style={{ backgroundColor: c.hex }}
                />
              ))}
              <input
                type="color"
                value={color}
                onChange={(e) => {
                  setColor(e.target.value);
                  if (tool === 'eraser') setTool('pencil');
                }}
                title="Custom Color"
                className="w-6 h-6 rounded cursor-pointer bg-transparent border-0 p-0"
              />
            </div>

            <div className="flex items-center gap-2">
              <div className="flex items-center gap-1">
                {DOODL_BRUSH_SIZES.map((sz) => (
                  <button
                    key={sz}
                    type="button"
                    onClick={() => setBrushSize(sz)}
                    title={`Size ${sz}`}
                    className={`w-7 h-7 rounded-lg flex items-center justify-center border ${
                      brushSize === sz
                        ? 'bg-arcade-orange/20 border-arcade-orange'
                        : 'bg-arcade-surface border-arcade-border'
                    }`}
                  >
                    <span
                      className="rounded-full bg-white block"
                      style={{
                        width: Math.max(4, Math.min(16, sz * 0.55)),
                        height: Math.max(4, Math.min(16, sz * 0.55)),
                      }}
                    />
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-1">
                {OPACITY_OPTIONS.map((op) => (
                  <button
                    key={op.label}
                    type="button"
                    onClick={() => setOpacity(op.value)}
                    className={`px-2 py-1 rounded text-[10px] font-mono font-bold border ${
                      opacity === op.value
                        ? 'bg-arcade-purple text-white border-arcade-purple'
                        : 'bg-arcade-surface border-arcade-border text-arcade-text-secondary'
                    }`}
                  >
                    {op.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
