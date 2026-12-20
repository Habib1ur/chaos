'use client';

import { useState } from 'react';
import type { DotsAndBoxesState, RoomState } from '@chaos/shared';
import { getChaosSocket } from '@/lib/socket';
import { chaosSound } from '@/lib/sound';
import { AvatarBadge } from '@/components/shared/AvatarBadge';

interface Props {
  room: RoomState;
  state: DotsAndBoxesState;
  playerId: string | null;
}

export function DotsAndBoxesView({ room, state, playerId }: Props) {
  const socket = getChaosSocket();
  const [error, setError] = useState<string | null>(null);
  const [hoverLine, setHoverLine] = useState<string | null>(null);

  const isMyTurn = state.phase === 'playing' && state.activePlayerId === playerId;
  const n = state.gridSize; // 4 boxes => 5x5 dots
  const pad = 28;
  const step = 76;
  const boardSize = pad * 2 + n * step;

  const drawLine = (kind: 'h' | 'v', index: number) => {
    if (!isMyTurn) return;
    const arr = kind === 'h' ? state.hLines : state.vLines;
    if (arr[index] !== null) return;
    setError(null);
    chaosSound.lineDraw();
    socket.emit('game:action', { action: 'draw-line', data: { kind, index } }, (res) => {
      if (res && !res.ok && res.error) setError(res.error);
    });
  };

  return (
    <div className="max-w-lg mx-auto space-y-4">
      {/* Player Score Strip */}
      <div className="arcade-card p-4 space-y-3">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {state.turnOrder.map((pid) => {
            const p = room.players.find((pl) => pl.id === pid);
            const active = state.activePlayerId === pid && state.phase === 'playing';
            const col = state.playerColors[pid] ?? '#FF6548';
            const count = state.boxCounts[pid] ?? 0;
            return (
              <div
                key={pid}
                className="rounded-xl p-2 border-2 flex items-center gap-2 transition-all bg-[#14141A]"
                style={{
                  borderColor: active ? col : 'rgba(255,255,255,0.1)',
                  boxShadow: active ? `0 0 16px ${col}44` : undefined,
                }}
              >
                <AvatarBadge avatarId={p?.avatarId ?? 'fox'} size="sm" />
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-bold text-arcade-text truncate">
                    {p?.nickname ?? 'Player'}
                  </p>
                  <p className="font-mono text-xs font-black" style={{ color: col }}>
                    ■ {count}
                  </p>
                </div>
              </div>
            );
          })}
        </div>

        <div className="text-center">
          <span
            className="inline-flex items-center px-3 py-1 rounded-full text-xs font-bold"
            style={{
              backgroundColor: isMyTurn
                ? state.playerColors[playerId ?? ''] ?? '#FF6548'
                : 'rgba(255,255,255,0.08)',
              color: isMyTurn ? '#101014' : '#B9B9C8',
            }}
          >
            {isMyTurn ? 'Your Turn — Tap any empty line!' : state.lastActionText}
          </span>
        </div>
      </div>

      {/* Interactive SVG Board */}
      <div className="arcade-card p-3 sm:p-5 flex justify-center">
        <svg
          viewBox={`0 0 ${boardSize} ${boardSize}`}
          className="w-full max-w-[380px] select-none touch-manipulation"
        >
          {/* Claimed Boxes */}
          {state.boxes.map((owner, idx) => {
            const r = Math.floor(idx / n);
            const c = idx % n;
            const x = pad + c * step;
            const y = pad + r * step;
            const col = owner ? state.playerColors[owner] ?? '#FF6548' : 'transparent';
            const ownerName = owner
              ? (room.players.find((p) => p.id === owner)?.nickname ?? '?').slice(0, 1).toUpperCase()
              : '';
            return (
              <g key={`b-${idx}`}>
                <rect
                  x={x + 6}
                  y={y + 6}
                  width={step - 12}
                  height={step - 12}
                  rx={10}
                  fill={owner ? `${col}33` : 'rgba(255,255,255,0.02)'}
                  stroke={owner ? `${col}66` : 'none'}
                  strokeWidth={2}
                />
                {owner && (
                  <text
                    x={x + step / 2}
                    y={y + step / 2 + 8}
                    textAnchor="middle"
                    fill={col}
                    fontSize={24}
                    fontWeight={900}
                    fontFamily="sans-serif"
                  >
                    {ownerName}
                  </text>
                )}
              </g>
            );
          })}

          {/* Horizontal Lines */}
          {state.hLines.map((owner, idx) => {
            const r = Math.floor(idx / n);
            const c = idx % n;
            const x1 = pad + c * step;
            const y1 = pad + r * step;
            const x2 = x1 + step;
            const key = `h-${idx}`;
            const isHover = hoverLine === key && !owner && isMyTurn;
            const isLast = state.lastMove?.kind === 'h' && state.lastMove.index === idx;
            const col = owner
              ? state.playerColors[owner] ?? '#FF6548'
              : isHover
                ? state.playerColors[playerId ?? ''] ?? '#FF6548'
                : 'rgba(255,255,255,0.12)';
            return (
              <g
                key={key}
                className={!owner && isMyTurn ? 'cursor-pointer' : undefined}
                onMouseEnter={() => setHoverLine(key)}
                onMouseLeave={() => setHoverLine(null)}
                onClick={() => drawLine('h', idx)}
              >
                {/* Fat invisible hit target */}
                <line x1={x1 + 8} y1={y1} x2={x2 - 8} y2={y1} stroke="transparent" strokeWidth={24} />
                <line
                  x1={x1 + 6}
                  y1={y1}
                  x2={x2 - 6}
                  y2={y1}
                  stroke={col}
                  strokeWidth={owner ? (isLast ? 10 : 8) : isHover ? 7 : 4}
                  strokeLinecap="round"
                  opacity={owner ? 1 : isHover ? 0.8 : 0.45}
                />
              </g>
            );
          })}

          {/* Vertical Lines */}
          {state.vLines.map((owner, idx) => {
            const stride = n + 1;
            const r = Math.floor(idx / stride);
            const c = idx % stride;
            const x1 = pad + c * step;
            const y1 = pad + r * step;
            const y2 = y1 + step;
            const key = `v-${idx}`;
            const isHover = hoverLine === key && !owner && isMyTurn;
            const isLast = state.lastMove?.kind === 'v' && state.lastMove.index === idx;
            const col = owner
              ? state.playerColors[owner] ?? '#FF6548'
              : isHover
                ? state.playerColors[playerId ?? ''] ?? '#FF6548'
                : 'rgba(255,255,255,0.12)';
            return (
              <g
                key={key}
                className={!owner && isMyTurn ? 'cursor-pointer' : undefined}
                onMouseEnter={() => setHoverLine(key)}
                onMouseLeave={() => setHoverLine(null)}
                onClick={() => drawLine('v', idx)}
              >
                <line x1={x1} y1={y1 + 8} x2={x1} y2={y2 - 8} stroke="transparent" strokeWidth={24} />
                <line
                  x1={x1}
                  y1={y1 + 6}
                  x2={x1}
                  y2={y2 - 6}
                  stroke={col}
                  strokeWidth={owner ? (isLast ? 10 : 8) : isHover ? 7 : 4}
                  strokeLinecap="round"
                  opacity={owner ? 1 : isHover ? 0.8 : 0.45}
                />
              </g>
            );
          })}

          {/* Corner Dots */}
          {Array.from({ length: n + 1 }).map((_, r) =>
            Array.from({ length: n + 1 }).map((__, c) => (
              <circle
                key={`d-${r}-${c}`}
                cx={pad + c * step}
                cy={pad + r * step}
                r={7}
                fill="#FFFFFF"
                stroke="#101014"
                strokeWidth={2}
              />
            ))
          )}
        </svg>
      </div>

      {error && <p className="text-center text-xs font-bold text-arcade-error">{error}</p>}
    </div>
  );
}
