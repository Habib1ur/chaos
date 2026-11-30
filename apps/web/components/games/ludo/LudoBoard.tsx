'use client';

import { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import type { LudoColor, LudoState } from '@chaos/shared';
import { chaosSound } from '@/lib/sound';
import {
  COLOR_THEME,
  getTokenBoardCoord,
  HOME_STRETCH_COORDS,
  MAIN_TRACK_COORDS,
  STAR_TRACK_INDICES,
  START_OFFSET,
  YARD_TOKEN_SLOTS,
} from './ludoGeometry';

const CELL = 10;

const LUDO_PALETTE: Record<
  LudoColor,
  { bg: string; dark: string; soft: string; gradId: string }
> = {
  red: { bg: '#F43F5E', dark: '#BE123C', soft: '#FFE4E6', gradId: 'grad-red' },
  green: { bg: '#22C55E', dark: '#15803D', soft: '#DCFCE7', gradId: 'grad-green' },
  yellow: { bg: '#FACC15', dark: '#CA8A04', soft: '#FEF9C3', gradId: 'grad-yellow' },
  blue: { bg: '#3B82F6', dark: '#1D4ED8', soft: '#DBEAFE', gradId: 'grad-blue' },
};

const HOME_ENTRY_ARROW: Record<number, { symbol: string; color: LudoColor }> = {
  50: { symbol: '→', color: 'red' },
  11: { symbol: '↓', color: 'green' },
  24: { symbol: '←', color: 'yellow' },
  37: { symbol: '↑', color: 'blue' },
};

function getStartColor(index: number): LudoColor | null {
  if (index === START_OFFSET.red) return 'red';
  if (index === START_OFFSET.green) return 'green';
  if (index === START_OFFSET.yellow) return 'yellow';
  if (index === START_OFFSET.blue) return 'blue';
  return null;
}

function StarBadge({
  cx,
  cy,
  fill,
  stroke,
}: {
  cx: number;
  cy: number;
  fill: string;
  stroke: string;
}) {
  const points: string[] = [];
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? 3.2 : 1.4;
    const angle = (Math.PI / 5) * i - Math.PI / 2;
    points.push(
      `${(cx + r * Math.cos(angle)).toFixed(2)},${(cy + r * Math.sin(angle)).toFixed(2)}`
    );
  }
  return (
    <polygon
      points={points.join(' ')}
      fill={fill}
      stroke={stroke}
      strokeWidth={0.55}
      strokeLinejoin="round"
      className="pointer-events-none"
    />
  );
}

const STACK_OFFSETS: Array<{ dx: number; dy: number }> = [
  { dx: -1.8, dy: -1.3 },
  { dx: 1.8, dy: -1.3 },
  { dx: -1.8, dy: 1.6 },
  { dx: 1.8, dy: 1.6 },
];

export function LudoBoard({
  state,
  myPlayerId,
  visualActivePlayerId,
  isAnimatingSequence,
  onMoveToken,
}: {
  state: LudoState;
  myPlayerId: string;
  visualActivePlayerId: string;
  isAnimatingSequence: boolean;
  onMoveToken: (tokenId: number) => void;
}) {
  const [hoveredTokenId, setHoveredTokenId] = useState<number | null>(null);

  const [visualProgress, setVisualProgress] = useState<Record<string, number>>(() => {
    const initial: Record<string, number> = {};
    for (const p of state.players) {
      for (const t of p.tokens) {
        initial[`${p.playerId}-${t.id}`] = t.progress;
      }
    }
    return initial;
  });
  const visualRef = useRef(visualProgress);
  visualRef.current = visualProgress;

  useEffect(() => {
    const timer = setInterval(() => {
      let changed = false;
      const next = { ...visualRef.current };

      for (const p of state.players) {
        for (const t of p.tokens) {
          const key = `${p.playerId}-${t.id}`;
          const cur = next[key] ?? t.progress;

          if (cur !== t.progress) {
            changed = true;
            if (cur === -1 && t.progress >= 0) {
              next[key] = 0;
              chaosSound.tokenHop();
            } else if (t.progress === -1) {
              next[key] = -1;
            } else if (cur < t.progress) {
              next[key] = cur + 1;
              chaosSound.tokenHop();
            } else {
              next[key] = t.progress;
            }
          }
        }
      }

      if (changed) {
        setVisualProgress(next);
      }
    }, 155);

    return () => clearInterval(timer);
  }, [state.players]);

  const isMyTurnToMove =
    !isAnimatingSequence &&
    state.phase === 'moving' &&
    state.activePlayerId === myPlayerId;

  const tokenGroups = new Map<
    string,
    Array<{
      playerId: string;
      color: LudoColor;
      tokenId: number;
      progress: number;
      x: number;
      y: number;
      isMovable: boolean;
    }>
  >();

  for (const player of state.players) {
    for (const token of player.tokens) {
      const key = `${player.playerId}-${token.id}`;
      const shownProgress = visualProgress[key] ?? token.progress;
      const coord = getTokenBoardCoord(player.color, token.id, shownProgress);
      const cx = coord.col * CELL + CELL / 2;
      const cy = coord.row * CELL + CELL / 2;
      const posKey = `${coord.row.toFixed(2)},${coord.col.toFixed(2)}`;
      const isMovable =
        isMyTurnToMove &&
        player.playerId === myPlayerId &&
        state.movableTokenIds.includes(token.id);

      const list = tokenGroups.get(posKey) ?? [];
      list.push({
        playerId: player.playerId,
        color: player.color,
        tokenId: token.id,
        progress: shownProgress,
        x: cx,
        y: cy,
        isMovable,
      });
      tokenGroups.set(posKey, list);
    }
  }

  let previewCoord: { x: number; y: number; color: LudoColor } | null = null;
  if (isMyTurnToMove && hoveredTokenId !== null && state.diceValue !== null) {
    const me = state.players.find((p) => p.playerId === myPlayerId);
    const tok = me?.tokens.find((t) => t.id === hoveredTokenId);
    if (me && tok && state.movableTokenIds.includes(tok.id)) {
      const targetProgress = tok.progress === -1 ? 0 : tok.progress + state.diceValue;
      const coord = getTokenBoardCoord(me.color, tok.id, targetProgress);
      previewCoord = {
        x: coord.col * CELL + CELL / 2,
        y: coord.row * CELL + CELL / 2,
        color: me.color,
      };
    }
  }

  const renderYard = (color: LudoColor, x: number, y: number) => {
    const palette = LUDO_PALETTE[color];
    const owner = state.players.find((p) => p.color === color);
    const isActiveTurn =
      owner?.playerId === visualActivePlayerId && state.phase !== 'finished';

    return (
      <g key={`yard-${color}`}>
        <rect
          x={x + 0.4}
          y={y + 0.4}
          width={59.2}
          height={59.2}
          rx={4}
          fill={`url(#${palette.gradId})`}
          stroke={palette.dark}
          strokeWidth={0.5}
        />
        {isActiveTurn && (
          <rect
            x={x + 1.4}
            y={y + 1.4}
            width={57.2}
            height={57.2}
            rx={3.5}
            fill="none"
            stroke="#FFFFFF"
            strokeWidth={1.5}
            strokeDasharray="4 2"
          />
        )}
        {/* Frosted white inner card */}
        <rect
          x={x + 9.5}
          y={y + 9.5}
          width={41}
          height={41}
          rx={6}
          fill="#FFFFFF"
          stroke={palette.dark}
          strokeOpacity={0.35}
          strokeWidth={0.6}
        />
        {YARD_TOKEN_SLOTS[color].map((slot, idx) => {
          const cx = slot.col * CELL + CELL / 2;
          const cy = slot.row * CELL + CELL / 2;
          return (
            <g key={`slot-${color}-${idx}`}>
              <circle
                cx={cx}
                cy={cy}
                r={5.1}
                fill={palette.soft}
                stroke={`url(#${palette.gradId})`}
                strokeWidth={0.9}
              />
              <circle
                cx={cx}
                cy={cy}
                r={2.8}
                fill={`url(#${palette.gradId})`}
                fillOpacity={0.28}
              />
            </g>
          );
        })}
      </g>
    );
  };

  return (
    <div className="w-[min(100%,calc(100dvh-250px))] sm:w-[min(100%,calc(100dvh-275px))] max-w-[600px] mx-auto aspect-square rounded-3xl p-1.5 sm:p-2 bg-gradient-to-br from-slate-800 via-slate-900 to-slate-950 border border-white/15 shadow-[0_20px_60px_rgba(0,0,0,0.65)]">
      <div className="w-full h-full rounded-2xl overflow-hidden border border-slate-300/60 bg-slate-50">
        <svg viewBox="0 0 150 150" className="w-full h-full block">
          <defs>
            <linearGradient id="grad-red" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#FB7185" />
              <stop offset="100%" stopColor="#E11D48" />
            </linearGradient>
            <linearGradient id="grad-green" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#4ADE80" />
              <stop offset="100%" stopColor="#16A34A" />
            </linearGradient>
            <linearGradient id="grad-yellow" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#FDE047" />
              <stop offset="100%" stopColor="#EAB308" />
            </linearGradient>
            <linearGradient id="grad-blue" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#60A5FA" />
              <stop offset="100%" stopColor="#2563EB" />
            </linearGradient>
          </defs>

          <rect x={0} y={0} width={150} height={150} fill="#F8FAFC" />

          {renderYard('red', 0, 0)}
          {renderYard('green', 90, 0)}
          {renderYard('yellow', 90, 90)}
          {renderYard('blue', 0, 90)}

          {/* 52 Outer Track Squares */}
          {MAIN_TRACK_COORDS.map((coord, idx) => {
            const x = coord.col * CELL;
            const y = coord.row * CELL;
            const startColor = getStartColor(idx);
            const isStar = STAR_TRACK_INDICES.has(idx);
            const arrow = HOME_ENTRY_ARROW[idx];

            return (
              <g key={`track-${idx}`}>
                <rect
                  x={x}
                  y={y}
                  width={CELL}
                  height={CELL}
                  fill={
                    startColor
                      ? `url(#${LUDO_PALETTE[startColor].gradId})`
                      : isStar
                      ? '#F1F5F9'
                      : '#FFFFFF'
                  }
                  stroke="#CBD5E1"
                  strokeWidth={0.4}
                />
                {startColor && (
                  <StarBadge
                    cx={x + CELL / 2}
                    cy={y + CELL / 2}
                    fill="rgba(255,255,255,0.28)"
                    stroke="#FFFFFF"
                  />
                )}
                {isStar && (
                  <StarBadge
                    cx={x + CELL / 2}
                    cy={y + CELL / 2}
                    fill="#E2E8F0"
                    stroke="#64748B"
                  />
                )}
                {arrow && (
                  <text
                    x={x + CELL / 2}
                    y={y + CELL / 2 + 1.9}
                    textAnchor="middle"
                    fontSize="5.6"
                    fontWeight="800"
                    fill={LUDO_PALETTE[arrow.color].dark}
                    className="select-none pointer-events-none"
                  >
                    {arrow.symbol}
                  </text>
                )}
              </g>
            );
          })}

          {/* 4 Colored Home Stretches */}
          {(['red', 'green', 'yellow', 'blue'] as LudoColor[]).map((color) =>
            HOME_STRETCH_COORDS[color].map((coord, idx) => (
              <rect
                key={`home-${color}-${idx}`}
                x={coord.col * CELL}
                y={coord.row * CELL}
                width={CELL}
                height={CELL}
                fill={`url(#${LUDO_PALETTE[color].gradId})`}
                stroke="#FFFFFF"
                strokeWidth={0.5}
              />
            ))
          )}

          {/* Center Finish Pinwheel */}
          <g>
            <polygon
              points="60,60 75,75 60,90"
              fill="url(#grad-red)"
              stroke="#FFFFFF"
              strokeWidth={0.65}
            />
            <polygon
              points="60,60 90,60 75,75"
              fill="url(#grad-green)"
              stroke="#FFFFFF"
              strokeWidth={0.65}
            />
            <polygon
              points="90,60 90,90 75,75"
              fill="url(#grad-yellow)"
              stroke="#FFFFFF"
              strokeWidth={0.65}
            />
            <polygon
              points="60,90 90,90 75,75"
              fill="url(#grad-blue)"
              stroke="#FFFFFF"
              strokeWidth={0.65}
            />
            <rect
              x={60}
              y={60}
              width={30}
              height={30}
              rx={1.5}
              fill="none"
              stroke="#CBD5E1"
              strokeWidth={0.55}
            />
            <circle
              cx={75}
              cy={75}
              r={3.6}
              fill="#0F172A"
              fillOpacity={0.65}
              stroke="#FFFFFF"
              strokeWidth={0.5}
            />
            <text
              x={75}
              y={76.5}
              textAnchor="middle"
              fontSize="4"
              className="select-none pointer-events-none"
            >
              👑
            </text>
          </g>

          {/* Target Landing Preview */}
          {previewCoord && (
            <circle
              cx={previewCoord.x}
              cy={previewCoord.y}
              r={4}
              fill={COLOR_THEME[previewCoord.color].fill}
              fillOpacity={0.25}
              stroke={COLOR_THEME[previewCoord.color].border}
              strokeWidth={0.9}
              strokeDasharray="1.8 1.2"
              className="pointer-events-none"
            />
          )}

          {/* Glossy Pawn Pin Tokens */}
          {Array.from(tokenGroups.values()).flatMap((group) =>
            group.map((item, idx) => {
              const palette = LUDO_PALETTE[item.color];
              const isStacked = group.length > 1;
              const offset = isStacked ? STACK_OFFSETS[idx % 4]! : { dx: 0, dy: 0 };
              const tokenScale = isStacked ? 0.78 : 1;
              const cx = item.x + offset.dx;
              const cy = item.y + offset.dy;

              return (
                <motion.g
                  key={`token-${item.playerId}-${item.tokenId}`}
                  initial={false}
                  animate={{
                    x: cx,
                    y: item.isMovable ? [cy, cy - 1.1, cy] : cy,
                    scale: item.isMovable ? tokenScale * 1.12 : tokenScale,
                  }}
                  transition={
                    item.isMovable
                      ? {
                          x: { type: 'spring', stiffness: 420, damping: 28 },
                          y: { repeat: Infinity, duration: 0.9, ease: 'easeInOut' },
                        }
                      : { type: 'spring', stiffness: 420, damping: 28 }
                  }
                  onClick={() => {
                    if (item.isMovable) {
                      setHoveredTokenId(null);
                      onMoveToken(item.tokenId);
                    }
                  }}
                  onMouseEnter={() => {
                    if (item.isMovable) setHoveredTokenId(item.tokenId);
                  }}
                  onMouseLeave={() => {
                    if (hoveredTokenId === item.tokenId) setHoveredTokenId(null);
                  }}
                  style={{ cursor: item.isMovable ? 'pointer' : 'default' }}
                >
                  {item.isMovable && (
                    <circle
                      cx={0}
                      cy={-1.5}
                      r={5.5}
                      fill="none"
                      stroke="#0F172A"
                      strokeWidth={0.9}
                      strokeDasharray="2.2 1.4"
                    />
                  )}
                  <ellipse
                    cx={0}
                    cy={3.2}
                    rx={2.5}
                    ry={0.95}
                    fill="#0F172A"
                    fillOpacity={0.32}
                  />
                  <path
                    d="M 0 3.1 C -2.8 0.3 -3.7 -1.6 -3.7 -3.1 A 3.7 3.7 0 1 1 3.7 -3.1 C 3.7 -1.6 2.8 0.3 0 3.1 Z"
                    fill="#FFFFFF"
                    stroke="#0F172A"
                    strokeWidth={0.6}
                  />
                  <circle
                    cx={0}
                    cy={-3.1}
                    r={2.3}
                    fill={`url(#${palette.gradId})`}
                    stroke={palette.dark}
                    strokeWidth={0.45}
                  />
                  <circle
                    cx={-0.75}
                    cy={-3.9}
                    r={0.68}
                    fill="#FFFFFF"
                    fillOpacity={0.85}
                  />
                </motion.g>
              );
            })
          )}
        </svg>
      </div>
    </div>
  );
}
