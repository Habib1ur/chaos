'use client';

import { useEffect, useRef, useState } from 'react';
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
  { dx: -2.1, dy: -1.4 },
  { dx: 2.1, dy: -1.4 },
  { dx: -2.1, dy: 1.5 },
  { dx: 2.1, dy: 1.5 },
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
        {/* Outer colored zone */}
        <rect
          x={x}
          y={y}
          width={90}
          height={60}
          fill={theme.fill}
          fillOpacity={owner ? 0.95 : 0.68}
          stroke="#0F172A"
          strokeWidth={0.6}
        />
        {/* Active turn coral/white perimeter indicator */}
        {isActiveTurn && (
          <rect
            x={x + 1.2}
            y={y + 1.2}
            width={87.6}
            height={57.6}
            rx={2}
            fill="none"
            stroke="#FFFFFF"
            strokeWidth={1.5}
          />
        )}
        {/* Soft tinted inner yard card */}
        <rect
          x={x + 8}
          y={y + 7}
          width={74}
          height={46}
          rx={4}
          fill={theme.soft}
          stroke={theme.dark}
          strokeOpacity={0.35}
          strokeWidth={0.5}
        />
        {/* 4 token home bases */}
        {YARD_TOKEN_POINTS[color].map((pt, idx) => (
          <g key={`base-${color}-${idx}`}>
            <circle
              cx={pt.x}
              cy={pt.y}
              r={5.8}
              fill="#FFFFFF"
              stroke={theme.fill}
              strokeWidth={1.1}
            />
            <circle
              cx={pt.x}
              cy={pt.y}
              r={3.2}
              fill={theme.fill}
              fillOpacity={0.18}
            />
          </g>
        ))}
        {/* Subtle player label pill in corner */}
        {owner && (
          <text
            x={x + 45}
            y={y + 57.5}
            textAnchor="middle"
            fontSize="3.8"
            fontWeight="700"
            fill="#FFFFFF"
            className="select-none pointer-events-none"
          >
            {owner.nickname.slice(0, 14)}
          </text>
        )}
      </g>
    );
  };

  return (
    <div className="w-full h-full flex items-center justify-center min-h-0">
      <div className="w-full h-full max-w-full max-h-full aspect-[210/150] rounded-xl overflow-hidden border border-slate-700/80 bg-slate-950 shadow-[0_14px_40px_rgba(0,0,0,0.45)]">
        <svg
          viewBox={`0 0 ${BOARD_W} ${BOARD_H}`}
          preserveAspectRatio="xMidYMid meet"
          className="w-full h-full block"
        >
          {/* Clean neutral board base */}
          <rect x={0} y={0} width={BOARD_W} height={BOARD_H} fill="#F8FAFC" />

          {/* Four Balanced Rectangular Home Zones */}
          {renderHomeZone('red', 0, 0)}
          {renderHomeZone('green', 120, 0)}
          {renderHomeZone('yellow', 120, 90)}
          {renderHomeZone('blue', 0, 90)}

          {/* 52 Outer Playable Track Cells */}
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
                      ? '#E2E8F0'
                      : '#FFFFFF'
                  }
                  stroke="#CBD5E1"
                  strokeWidth={0.4}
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
                    fill="#94A3B8"
                    stroke="#475569"
                  />
                )}
                {arrow && (
                  <text
                    x={cx}
                    y={cy + 1.9}
                    textAnchor="middle"
                    fontSize="5.4"
                    fontWeight="800"
                    fill={COLOR_THEME[arrow.color].dark}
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
                  fillOpacity={0.9}
                  stroke="#FFFFFF"
                  strokeWidth={0.45}
                />
              );
            })
          )}

          {/* Prominent Center Finish Area (90..120, 60..90) */}
          <g>
            <polygon
              points="90,60 105,75 90,90"
              fill={COLOR_THEME.red.fill}
              stroke="#FFFFFF"
              strokeWidth={0.6}
            />
            <polygon
              points="90,60 120,60 105,75"
              fill={COLOR_THEME.green.fill}
              stroke="#FFFFFF"
              strokeWidth={0.6}
            />
            <polygon
              points="120,60 120,90 105,75"
              fill={COLOR_THEME.yellow.fill}
              stroke="#FFFFFF"
              strokeWidth={0.6}
            />
            <polygon
              points="90,90 120,90 105,75"
              fill={COLOR_THEME.blue.fill}
              stroke="#FFFFFF"
              strokeWidth={0.6}
            />
            <rect
              x={90}
              y={60}
              width={30}
              height={30}
              fill="none"
              stroke="#0F172A"
              strokeWidth={0.55}
            />
            <circle
              cx={105}
              cy={75}
              r={4.2}
              fill="#0F172A"
              fillOpacity={0.85}
              stroke="#FFFFFF"
              strokeWidth={0.6}
            />
            <text
              x={105}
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

          {/* Vector Ludo Tokens (isotropic 1:1 circles & pins) */}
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
                  {/* Subtle drop shadow */}
                  <circle cx={0} cy={0.7} r={3.6} fill="#0F172A" fillOpacity={0.28} />
                  {/* Crisp outer ring */}
                  <circle
                    cx={0}
                    cy={0}
                    r={3.6}
                    fill="#FFFFFF"
                    stroke="#0F172A"
                    strokeWidth={0.65}
                  />
                  {/* Colored pawn body */}
                  <circle
                    cx={0}
                    cy={0}
                    r={2.6}
                    fill={theme.fill}
                    stroke={theme.dark}
                    strokeWidth={0.45}
                  />
                  {/* Inner center pip */}
                  <circle cx={0} cy={0} r={0.95} fill="#FFFFFF" fillOpacity={0.85} />
                </motion.g>
              );
            })
          )}
        </svg>
      </div>
    </div>
  );
}
