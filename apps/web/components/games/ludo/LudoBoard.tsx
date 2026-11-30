'use client';

import { useState } from 'react';
import { motion } from 'framer-motion';
import type { LudoColor, LudoState } from '@chaos/shared';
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

const LUDO_KING_COLORS: Record<LudoColor, { bg: string; dark: string; pad: string }> = {
  red: { bg: '#E11D48', dark: '#9F1239', pad: '#FB7185' },
  green: { bg: '#16A34A', dark: '#166534', pad: '#4ADE80' },
  yellow: { bg: '#EAB308', dark: '#A16207', pad: '#FDE047' },
  blue: { bg: '#2563EB', dark: '#1E40AF', pad: '#60A5FA' },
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

function StarOutline({ cx, cy, stroke }: { cx: number; cy: number; stroke: string }) {
  // 5-point star centered at (cx, cy), outer radius 3.3, inner radius 1.45
  const points: string[] = [];
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? 3.4 : 1.45;
    const angle = (Math.PI / 5) * i - Math.PI / 2;
    points.push(`${(cx + r * Math.cos(angle)).toFixed(2)},${(cy + r * Math.sin(angle)).toFixed(2)}`);
  }
  return (
    <polygon
      points={points.join(' ')}
      fill="none"
      stroke={stroke}
      strokeWidth={0.75}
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
  onMoveToken,
}: {
  state: LudoState;
  myPlayerId: string;
  onMoveToken: (tokenId: number) => void;
}) {
  const [hoveredTokenId, setHoveredTokenId] = useState<number | null>(null);
  const isMyTurnToMove =
    state.phase === 'moving' && state.activePlayerId === myPlayerId;

  // Group tokens by rounded board coordinate so stacked tokens spread neatly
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
      const coord = getTokenBoardCoord(player.color, token.id, token.progress);
      const cx = coord.col * CELL + CELL / 2;
      const cy = coord.row * CELL + CELL / 2;
      const key = `${coord.row.toFixed(2)},${coord.col.toFixed(2)}`;
      const isMovable =
        isMyTurnToMove &&
        player.playerId === myPlayerId &&
        state.movableTokenIds.includes(token.id);

      const list = tokenGroups.get(key) ?? [];
      list.push({
        playerId: player.playerId,
        color: player.color,
        tokenId: token.id,
        progress: token.progress,
        x: cx,
        y: cy,
        isMovable,
      });
      tokenGroups.set(key, list);
    }
  }

  // Optional target preview coordinate when hovering a movable token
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
    const palette = LUDO_KING_COLORS[color];
    const owner = state.players.find((p) => p.color === color);
    const isActiveTurn =
      owner?.playerId === state.activePlayerId && state.phase !== 'finished';

    return (
      <g key={`yard-${color}`}>
        <rect
          x={x}
          y={y}
          width={60}
          height={60}
          fill={palette.bg}
          stroke="#0F172A"
          strokeWidth={0.6}
        />
        {isActiveTurn && (
          <rect
            x={x + 1}
            y={y + 1}
            width={58}
            height={58}
            fill="none"
            stroke="#FFFFFF"
            strokeWidth={1.6}
            strokeDasharray="4 2"
          />
        )}
        {/* Bright white inner square like Ludo King */}
        <rect
          x={x + 10}
          y={y + 10}
          width={40}
          height={40}
          rx={3.5}
          fill="#FFFFFF"
          stroke={palette.dark}
          strokeWidth={0.6}
        />
        {YARD_TOKEN_SLOTS[color].map((slot, idx) => (
          <circle
            key={`slot-${color}-${idx}`}
            cx={slot.col * CELL + CELL / 2}
            cy={slot.row * CELL + CELL / 2}
            r={4.6}
            fill={palette.bg}
            stroke={palette.dark}
            strokeWidth={0.5}
          />
        ))}
      </g>
    );
  };

  return (
    <div className="w-full max-w-[660px] mx-auto aspect-square rounded-2xl overflow-hidden border-[3px] border-amber-400/70 bg-white shadow-[0_16px_50px_rgba(0,0,0,0.55)]">
      <svg viewBox="0 0 150 150" className="w-full h-full block">
        {/* Crisp white board base */}
        <rect x={0} y={0} width={150} height={150} fill="#FFFFFF" />

        {/* 4 Corner Yards */}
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
                fill={startColor ? LUDO_KING_COLORS[startColor].bg : '#FFFFFF'}
                stroke="#94A3B8"
                strokeWidth={0.4}
              />
              {startColor && (
                <StarOutline cx={x + CELL / 2} cy={y + CELL / 2} stroke="#FFFFFF" />
              )}
              {isStar && (
                <StarOutline cx={x + CELL / 2} cy={y + CELL / 2} stroke="#64748B" />
              )}
              {arrow && (
                <text
                  x={x + CELL / 2}
                  y={y + CELL / 2 + 1.9}
                  textAnchor="middle"
                  fontSize="5.6"
                  fontWeight="800"
                  fill={LUDO_KING_COLORS[arrow.color].bg}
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
              fill={LUDO_KING_COLORS[color].bg}
              stroke="#FFFFFF"
              strokeWidth={0.45}
            />
          ))
        )}

        {/* Center 3x3 Finish Triangles */}
        <g>
          <polygon
            points="60,60 75,75 60,90"
            fill={LUDO_KING_COLORS.red.bg}
            stroke="#FFFFFF"
            strokeWidth={0.6}
          />
          <polygon
            points="60,60 90,60 75,75"
            fill={LUDO_KING_COLORS.green.bg}
            stroke="#FFFFFF"
            strokeWidth={0.6}
          />
          <polygon
            points="90,60 90,90 75,75"
            fill={LUDO_KING_COLORS.yellow.bg}
            stroke="#FFFFFF"
            strokeWidth={0.6}
          />
          <polygon
            points="60,90 90,90 75,75"
            fill={LUDO_KING_COLORS.blue.bg}
            stroke="#FFFFFF"
            strokeWidth={0.6}
          />
          <rect
            x={60}
            y={60}
            width={30}
            height={30}
            fill="none"
            stroke="#0F172A"
            strokeWidth={0.6}
          />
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

        {/* Pawn Pin Tokens */}
        {Array.from(tokenGroups.values()).flatMap((group) =>
          group.map((item, idx) => {
            const palette = LUDO_KING_COLORS[item.color];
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
                        x: { type: 'spring', stiffness: 320, damping: 24 },
                        y: { repeat: Infinity, duration: 0.9, ease: 'easeInOut' },
                      }
                    : { type: 'spring', stiffness: 320, damping: 24 }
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
                {/* Movable Halo Ring */}
                {item.isMovable && (
                  <circle
                    cx={0}
                    cy={-1.5}
                    r={5.4}
                    fill="none"
                    stroke="#0F172A"
                    strokeWidth={0.9}
                    strokeDasharray="2.2 1.4"
                  />
                )}
                {/* Ground Shadow */}
                <ellipse
                  cx={0}
                  cy={3.2}
                  rx={2.5}
                  ry={0.95}
                  fill="#0F172A"
                  fillOpacity={0.32}
                />
                {/* Outer White Teardrop Pin Body */}
                <path
                  d="M 0 3.1 C -2.8 0.3 -3.7 -1.6 -3.7 -3.1 A 3.7 3.7 0 1 1 3.7 -3.1 C 3.7 -1.6 2.8 0.3 0 3.1 Z"
                  fill="#FFFFFF"
                  stroke="#0F172A"
                  strokeWidth={0.65}
                />
                {/* Colored Inner Pin Gem */}
                <circle
                  cx={0}
                  cy={-3.1}
                  r={2.25}
                  fill={palette.bg}
                  stroke={palette.dark}
                  strokeWidth={0.4}
                />
                {/* Specular Gloss Highlight */}
                <circle
                  cx={-0.7}
                  cy={-3.85}
                  r={0.65}
                  fill="#FFFFFF"
                  fillOpacity={0.75}
                />
              </motion.g>
            );
          })
        )}
      </svg>
    </div>
  );
}
