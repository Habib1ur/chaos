'use client';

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

function getTrackSquareColor(index: number): string {
  if (index === START_OFFSET.red) return COLOR_THEME.red.fill;
  if (index === START_OFFSET.green) return COLOR_THEME.green.fill;
  if (index === START_OFFSET.yellow) return COLOR_THEME.yellow.fill;
  if (index === START_OFFSET.blue) return COLOR_THEME.blue.fill;
  if (STAR_TRACK_INDICES.has(index)) return '#334155';
  return '#1E293B';
}

function StarMark({ cx, cy }: { cx: number; cy: number }) {
  return (
    <text
      x={cx}
      y={cy + 1.8}
      textAnchor="middle"
      fontSize="5.4"
      fill="#F8FAFC"
      opacity={0.75}
      className="select-none pointer-events-none"
    >
      ★
    </text>
  );
}

const STACK_OFFSETS: Array<{ dx: number; dy: number }> = [
  { dx: -1.7, dy: -1.7 },
  { dx: 1.7, dy: -1.7 },
  { dx: -1.7, dy: 1.7 },
  { dx: 1.7, dy: 1.7 },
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

  const renderYard = (
    color: LudoColor,
    x: number,
    y: number
  ) => {
    const theme = COLOR_THEME[color];
    const owner = state.players.find((p) => p.color === color);
    const isActiveTurn = owner?.playerId === state.activePlayerId && state.phase !== 'finished';

    return (
      <g key={`yard-${color}`}>
        <rect
          x={x}
          y={y}
          width={60}
          height={60}
          rx={3}
          fill={theme.fill}
          fillOpacity={0.9}
          stroke={isActiveTurn ? '#FFFFFF' : '#0F172A'}
          strokeWidth={isActiveTurn ? 1.4 : 0.8}
        />
        <rect
          x={x + 9}
          y={y + 9}
          width={42}
          height={42}
          rx={5}
          fill="#0F172A"
          fillOpacity={0.82}
        />
        {YARD_TOKEN_SLOTS[color].map((slot, idx) => (
          <circle
            key={`slot-${color}-${idx}`}
            cx={slot.col * CELL + CELL / 2}
            cy={slot.row * CELL + CELL / 2}
            r={4.2}
            fill={theme.fill}
            fillOpacity={0.28}
            stroke={theme.fill}
            strokeWidth={0.6}
          />
        ))}
        {owner && (
          <text
            x={x + 30}
            y={y + 56.5}
            textAnchor="middle"
            fontSize="4.1"
            fontWeight="700"
            fill="#FFFFFF"
            className="select-none pointer-events-none"
          >
            {owner.nickname.slice(0, 12)}
          </text>
        )}
      </g>
    );
  };

  return (
    <div className="w-full max-w-[540px] mx-auto aspect-square rounded-2xl overflow-hidden border-2 border-white/15 bg-slate-950 shadow-2xl">
      <svg viewBox="0 0 150 150" className="w-full h-full block">
        {/* Background */}
        <rect x={0} y={0} width={150} height={150} fill="#0F172A" />

        {/* 4 Corner Yards */}
        {renderYard('red', 0, 0)}
        {renderYard('green', 90, 0)}
        {renderYard('yellow', 90, 90)}
        {renderYard('blue', 0, 90)}

        {/* 52 Outer Track Squares */}
        {MAIN_TRACK_COORDS.map((coord, idx) => {
          const x = coord.col * CELL;
          const y = coord.row * CELL;
          const fill = getTrackSquareColor(idx);
          const isStart =
            idx === START_OFFSET.red ||
            idx === START_OFFSET.green ||
            idx === START_OFFSET.yellow ||
            idx === START_OFFSET.blue;
          const isStar = STAR_TRACK_INDICES.has(idx);

          return (
            <g key={`track-${idx}`}>
              <rect
                x={x}
                y={y}
                width={CELL}
                height={CELL}
                fill={fill}
                fillOpacity={isStart ? 0.85 : 1}
                stroke="#0F172A"
                strokeWidth={0.55}
              />
              {(isStar || isStart) && <StarMark cx={x + CELL / 2} cy={y + CELL / 2} />}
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
              fill={COLOR_THEME[color].fill}
              fillOpacity={0.78}
              stroke="#0F172A"
              strokeWidth={0.55}
            />
          ))
        )}

        {/* Center 3x3 Finish Triangles */}
        <g>
          <polygon points="60,60 75,75 60,90" fill={COLOR_THEME.red.fill} stroke="#0F172A" strokeWidth={0.6} />
          <polygon points="60,60 90,60 75,75" fill={COLOR_THEME.green.fill} stroke="#0F172A" strokeWidth={0.6} />
          <polygon points="90,60 90,90 75,75" fill={COLOR_THEME.yellow.fill} stroke="#0F172A" strokeWidth={0.6} />
          <polygon points="60,90 90,90 75,75" fill={COLOR_THEME.blue.fill} stroke="#0F172A" strokeWidth={0.6} />
          <circle cx={75} cy={75} r={5.2} fill="#0F172A" stroke="#FFFFFF" strokeWidth={0.6} />
          <text
            x={75}
            y={76.8}
            textAnchor="middle"
            fontSize="4.8"
            fill="#FACC15"
            className="select-none pointer-events-none"
          >
            👑
          </text>
        </g>

        {/* Tokens */}
        {Array.from(tokenGroups.values()).flatMap((group) =>
          group.map((item, idx) => {
            const theme = COLOR_THEME[item.color];
            const isStacked = group.length > 1;
            const offset = isStacked ? STACK_OFFSETS[idx % 4]! : { dx: 0, dy: 0 };
            const radius = isStacked ? 2.75 : 3.55;
            const cx = item.x + offset.dx;
            const cy = item.y + offset.dy;

            return (
              <motion.g
                key={`token-${item.playerId}-${item.tokenId}`}
                initial={false}
                animate={{ x: cx, y: cy, scale: item.isMovable ? 1.12 : 1 }}
                transition={{ type: 'spring', stiffness: 320, damping: 24 }}
                onClick={() => {
                  if (item.isMovable) {
                    onMoveToken(item.tokenId);
                  }
                }}
                style={{ cursor: item.isMovable ? 'pointer' : 'default' }}
              >
                {item.isMovable && (
                  <circle
                    cx={0}
                    cy={0}
                    r={radius + 1.5}
                    fill="none"
                    stroke="#FFFFFF"
                    strokeWidth={0.9}
                    strokeDasharray="2 1.2"
                  />
                )}
                <circle
                  cx={0}
                  cy={0}
                  r={radius}
                  fill={theme.fill}
                  stroke="#FFFFFF"
                  strokeWidth={item.isMovable ? 1.1 : 0.75}
                />
                <circle
                  cx={0}
                  cy={0}
                  r={radius * 0.45}
                  fill="#FFFFFF"
                  fillOpacity={0.85}
                />
              </motion.g>
            );
          })
        )}
      </svg>
    </div>
  );
}
