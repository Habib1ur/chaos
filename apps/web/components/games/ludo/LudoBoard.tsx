'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { motion } from 'framer-motion';
import type { LudoColor, LudoState } from '@chaos/shared';
import { chaosSound } from '@/lib/sound';
import {
  BOARD_H,
  BOARD_W,
  COLOR_THEME,
  getCellRect,
  getTokenPixelCoord,
  HOME_STRETCH_COORDS,
  MAIN_TRACK_COORDS,
  STAR_TRACK_INDICES,
  START_OFFSET,
  YARD_TOKEN_POINTS,
} from './ludoGeometry';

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

function StarIcon({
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
    const r = i % 2 === 0 ? 3.1 : 1.35;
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
  { dx: -2.2, dy: -1.4 },
  { dx: 2.2, dy: -1.4 },
  { dx: -2.2, dy: 1.5 },
  { dx: 2.2, dy: 1.5 },
];

export function LudoBoard({
  state,
  myPlayerId,
  visualActivePlayerId,
  isAnimatingSequence,
  onMoveToken,
  children,
}: {
  state: LudoState;
  myPlayerId: string;
  visualActivePlayerId: string;
  isAnimatingSequence: boolean;
  onMoveToken: (tokenId: number) => void;
  children?: ReactNode;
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
    }, 150);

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
      x: number;
      y: number;
      isMovable: boolean;
    }>
  >();

  for (const player of state.players) {
    for (const token of player.tokens) {
      const key = `${player.playerId}-${token.id}`;
      const shownProgress = visualProgress[key] ?? token.progress;
      const pt = getTokenPixelCoord(player.color, token.id, shownProgress);
      const posKey = `${pt.x.toFixed(1)},${pt.y.toFixed(1)}`;
      const isMovable =
        isMyTurnToMove &&
        player.playerId === myPlayerId &&
        state.movableTokenIds.includes(token.id);

      const list = tokenGroups.get(posKey) ?? [];
      list.push({
        playerId: player.playerId,
        color: player.color,
        tokenId: token.id,
        x: pt.x,
        y: pt.y,
        isMovable,
      });
      tokenGroups.set(posKey, list);
    }
  }

  let previewPt: { x: number; y: number; color: LudoColor } | null = null;
  if (isMyTurnToMove && hoveredTokenId !== null && state.diceValue !== null) {
    const me = state.players.find((p) => p.playerId === myPlayerId);
    const tok = me?.tokens.find((t) => t.id === hoveredTokenId);
    if (me && tok && state.movableTokenIds.includes(tok.id)) {
      const targetProgress = tok.progress === -1 ? 0 : tok.progress + state.diceValue;
      const pt = getTokenPixelCoord(me.color, tok.id, targetProgress);
      previewPt = { x: pt.x, y: pt.y, color: me.color };
    }
  }

  const renderHomeZone = (color: LudoColor, x: number, y: number) => {
    const theme = COLOR_THEME[color];
    const owner = state.players.find((p) => p.color === color);
    const isActiveTurn =
      owner?.playerId === visualActivePlayerId && state.phase !== 'finished';

    return (
      <g key={`zone-${color}`}>
        <rect
          x={x + 0.5}
          y={y + 0.5}
          width={104}
          height={59}
          rx={3}
          fill={theme.fill}
          fillOpacity={owner ? 0.92 : 0.42}
          stroke={isActiveTurn ? '#FF6248' : theme.dark}
          strokeWidth={isActiveTurn ? 1.5 : 0.5}
        />
        {/* Dark inner pawn pit below the corner header */}
        <rect
          x={x + 5}
          y={y + 18}
          width={95}
          height={37.5}
          rx={3.5}
          fill="#0F172A"
          fillOpacity={0.92}
          stroke="rgba(255,255,255,0.12)"
          strokeWidth={0.45}
        />
        {YARD_TOKEN_POINTS[color].map((pt, idx) => (
          <circle
            key={`base-${color}-${idx}`}
            cx={pt.x}
            cy={pt.y}
            r={5.2}
            fill={theme.soft}
            stroke={theme.fill}
            strokeOpacity={0.75}
            strokeWidth={0.85}
          />
        ))}
      </g>
    );
  };

  return (
    <div className="relative w-full h-full flex items-center justify-center min-h-0">
      <div className="relative w-full h-full max-w-full max-h-full aspect-[240/150] rounded-xl overflow-hidden border border-white/15 bg-[#0F172A] shadow-2xl">
        <svg
          viewBox={`0 0 ${BOARD_W} ${BOARD_H}`}
          preserveAspectRatio="xMidYMid meet"
          className="w-full h-full block"
        >
          <rect x={0} y={0} width={BOARD_W} height={BOARD_H} fill="#0F172A" />

          {renderHomeZone('red', 0, 0)}
          {renderHomeZone('green', 135, 0)}
          {renderHomeZone('yellow', 135, 90)}
          {renderHomeZone('blue', 0, 90)}

          {/* 52 Outer Dark Track Cells */}
          {MAIN_TRACK_COORDS.map((coord, idx) => {
            const { x, y, w, h } = getCellRect(coord.row, coord.col);
            const cx = x + w / 2;
            const cy = y + h / 2;
            const startColor = getStartColor(idx);
            const isStar = STAR_TRACK_INDICES.has(idx);
            const arrow = HOME_ENTRY_ARROW[idx];

            return (
              <g key={`track-${idx}`}>
                <rect
                  x={x}
                  y={y}
                  width={w}
                  height={h}
                  fill={
                    startColor
                      ? COLOR_THEME[startColor].fill
                      : isStar
                      ? '#1E293B'
                      : '#161E31'
                  }
                  stroke="#2A3652"
                  strokeWidth={0.45}
                />
                {startColor && (
                  <StarIcon
                    cx={cx}
                    cy={cy}
                    fill="rgba(255,255,255,0.28)"
                    stroke="#FFFFFF"
                  />
                )}
                {isStar && (
                  <StarIcon
                    cx={cx}
                    cy={cy}
                    fill="rgba(148,163,184,0.25)"
                    stroke="#94A3B8"
                  />
                )}
                {arrow && (
                  <text
                    x={cx}
                    y={cy + 1.9}
                    textAnchor="middle"
                    fontSize="5.4"
                    fontWeight="800"
                    fill={COLOR_THEME[arrow.color].fill}
                    className="select-none pointer-events-none"
                  >
                    {arrow.symbol}
                  </text>
                )}
              </g>
            );
          })}

          {/* 4 Colored Home Paths */}
          {(['red', 'green', 'yellow', 'blue'] as LudoColor[]).map((color) =>
            HOME_STRETCH_COORDS[color].map((coord, idx) => {
              const { x, y, w, h } = getCellRect(coord.row, coord.col);
              return (
                <rect
                  key={`home-${color}-${idx}`}
                  x={x}
                  y={y}
                  width={w}
                  height={h}
                  fill={COLOR_THEME[color].fill}
                  fillOpacity={0.88}
                  stroke="#0F172A"
                  strokeWidth={0.45}
                />
              );
            })
          )}

          {/* Center Finish Area (105..135, 60..90) */}
          <g>
            <polygon
              points="105,60 120,75 105,90"
              fill={COLOR_THEME.red.fill}
              stroke="#0F172A"
              strokeWidth={0.6}
            />
            <polygon
              points="105,60 135,60 120,75"
              fill={COLOR_THEME.green.fill}
              stroke="#0F172A"
              strokeWidth={0.6}
            />
            <polygon
              points="135,60 135,90 120,75"
              fill={COLOR_THEME.yellow.fill}
              stroke="#0F172A"
              strokeWidth={0.6}
            />
            <polygon
              points="105,90 135,90 120,75"
              fill={COLOR_THEME.blue.fill}
              stroke="#0F172A"
              strokeWidth={0.6}
            />
            <circle
              cx={120}
              cy={75}
              r={4.2}
              fill="#0F172A"
              fillOpacity={0.85}
              stroke="rgba(255,255,255,0.45)"
              strokeWidth={0.5}
            />
            <text
              x={120}
              y={76.5}
              textAnchor="middle"
              fontSize="4.2"
              className="select-none pointer-events-none"
            >
              👑
            </text>
          </g>

          {/* Target Move Preview */}
          {previewPt && (
            <circle
              cx={previewPt.x}
              cy={previewPt.y}
              r={4}
              fill={COLOR_THEME[previewPt.color].fill}
              fillOpacity={0.25}
              stroke="#FF6248"
              strokeWidth={0.9}
              strokeDasharray="1.8 1.2"
              className="pointer-events-none"
            />
          )}

          {/* Vector Round Ludo Tokens */}
          {Array.from(tokenGroups.values()).flatMap((group) =>
            group.map((item, idx) => {
              const theme = COLOR_THEME[item.color];
              const isStacked = group.length > 1;
              const offset = isStacked ? STACK_OFFSETS[idx % 4]! : { dx: 0, dy: 0 };
              const scale = isStacked ? 0.8 : 1;
              const cx = item.x + offset.dx;
              const cy = item.y + offset.dy;

              return (
                <motion.g
                  key={`token-${item.playerId}-${item.tokenId}`}
                  initial={false}
                  animate={{
                    x: cx,
                    y: item.isMovable ? [cy, cy - 1, cy] : cy,
                    scale: item.isMovable ? scale * 1.12 : scale,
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
                      cy={0}
                      r={5.3}
                      fill="none"
                      stroke="#FF6248"
                      strokeWidth={1.1}
                      strokeDasharray="2.2 1.2"
                    />
                  )}
                  <circle cx={0} cy={0.7} r={3.6} fill="#000000" fillOpacity={0.35} />
                  <circle
                    cx={0}
                    cy={0}
                    r={3.6}
                    fill="#FFFFFF"
                    stroke="#0F172A"
                    strokeWidth={0.65}
                  />
                  <circle
                    cx={0}
                    cy={0}
                    r={2.6}
                    fill={theme.fill}
                    stroke={theme.dark}
                    strokeWidth={0.45}
                  />
                  <circle cx={0} cy={0} r={0.95} fill="#FFFFFF" fillOpacity={0.85} />
                </motion.g>
              );
            })
          )}
        </svg>

        {children}
      </div>
    </div>
  );
}
