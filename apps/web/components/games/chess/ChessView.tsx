'use client';

import { useEffect, useMemo, useState } from 'react';
import { Flag, RotateCcw, Trophy, Users } from 'lucide-react';
import type { ChessPiece, ChessState, RoomState } from '@chaos/shared';
import { getChaosSocket } from '@/lib/socket';
import { chaosSound } from '@/lib/sound';
import { AvatarBadge } from '@/components/shared/AvatarBadge';

const FILES = 'abcdefgh';
const RANKS = '87654321';

const GLYPH: Record<string, string> = {
  K: '♚',
  Q: '♛',
  R: '♜',
  B: '♝',
  N: '♞',
  P: '♟',
};

function pieceGlyph(p: ChessPiece): string {
  return GLYPH[p[1]] ?? '?';
}

interface Props {
  room: RoomState;
  state: ChessState;
  playerId: string | null;
  isHost: boolean;
}

function formatClock(ms: number): string {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function ChessView({ room, state, playerId, isHost }: Props) {
  const socket = getChaosSocket();
  const [selectedSq, setSelectedSq] = useState<number | null>(null);
  const [pendingPromo, setPendingPromo] = useState<{ from: number; to: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    setSelectedSq(null);
    setPendingPromo(null);
  }, [state.turn, state.round, state.phase]);

  useEffect(() => {
    if (state.phase !== 'playing' || !state.timeControlSec) return;
    const t = setInterval(() => setNowMs(Date.now()), 250);
    return () => clearInterval(t);
  }, [state.phase, state.timeControlSec]);

  const liveClock = (color: 'w' | 'b'): number | null => {
    if (!state.timeControlSec || state.timeControlSec <= 0) return null;
    const base = color === 'w' ? state.whiteTimeMs : state.blackTimeMs;
    if (base === undefined) return null;
    if (state.phase !== 'playing' || state.turn !== color || !state.clockUpdatedAt) return base;
    return Math.max(0, base - Math.max(0, nowMs - state.clockUpdatedAt));
  };
  const topClockMs = liveClock(playerId === state.blackPlayerId ? 'w' : 'b');
  const bottomClockMs = liveClock(playerId === state.blackPlayerId ? 'b' : 'w');

  const whitePlayer = room.players.find((p) => p.id === state.whitePlayerId);
  const blackPlayer = room.players.find((p) => p.id === state.blackPlayerId);
  const isParticipant = playerId === state.whitePlayerId || playerId === state.blackPlayerId;
  const myColor: 'w' | 'b' | null =
    playerId === state.whitePlayerId ? 'w' : playerId === state.blackPlayerId ? 'b' : null;
  const isMyTurn = state.phase === 'playing' && state.currentTurnPlayerId === playerId;
  const flipped = myColor === 'b';

  const legalByFrom = useMemo(() => {
    const map = new Map<number, { to: number; isCapture?: boolean; isPromotion?: boolean }[]>();
    for (const m of state.legalMoves) {
      const list = map.get(m.from) ?? [];
      list.push(m);
      map.set(m.from, list);
    }
    return map;
  }, [state.legalMoves]);

  const targets = selectedSq !== null ? legalByFrom.get(selectedSq) ?? [] : [];
  const targetMap = useMemo(() => {
    const map = new Map<number, { isCapture?: boolean; isPromotion?: boolean }>();
    for (const t of targets) map.set(t.to, t);
    return map;
  }, [targets]);

  const checkKingSq = useMemo(() => {
    if (!state.inCheckColor) return -1;
    const target: ChessPiece = `${state.inCheckColor}K`;
    return state.board.findIndex((p) => p === target);
  }, [state.board, state.inCheckColor]);

  const sendMove = (from: number, to: number, promotion?: 'Q' | 'R' | 'B' | 'N') => {
    setError(null);
    setSelectedSq(null);
    setPendingPromo(null);
    const isCap = state.board[to] !== null;
    if (isCap) chaosSound.capture();
    else chaosSound.move();
    socket.emit('game:action', { action: 'move', data: { from, to, promotion } }, (res) => {
      if (res && !res.ok && res.error) {
        chaosSound.error();
        setError(res.error);
      }
    });
  };

  const handleSquareClick = (sq: number) => {
    if (!isMyTurn) return;
    const piece = state.board[sq];

    if (selectedSq !== null) {
      const move = targetMap.get(sq);
      if (move) {
        if (move.isPromotion) {
          setPendingPromo({ from: selectedSq, to: sq });
          return;
        }
        sendMove(selectedSq, sq);
        return;
      }
      if (sq === selectedSq) {
        setSelectedSq(null);
        return;
      }
    }

    if (piece && piece[0] === myColor && legalByFrom.has(sq)) {
      setSelectedSq(sq);
    } else {
      setSelectedSq(null);
    }
  };

  const handleResign = () => {
    setError(null);
    socket.emit('game:action', { action: 'resign' }, (res) => {
      if (res && !res.ok && res.error) setError(res.error);
    });
  };

  const handleNextRound = () => {
    setError(null);
    setSelectedSq(null);
    setPendingPromo(null);
    socket.emit('game:action', { action: 'next-round' }, (res) => {
      if (res && !res.ok && res.error) setError(res.error);
    });
  };

  const displayIndices = useMemo(() => {
    const arr: number[] = [];
    for (let i = 0; i < 64; i++) arr.push(flipped ? 63 - i : i);
    return arr;
  }, [flipped]);

  const topPlayer = flipped ? whitePlayer : blackPlayer;
  const bottomPlayer = flipped ? blackPlayer : whitePlayer;
  const topColor: 'w' | 'b' = flipped ? 'w' : 'b';
  const bottomColor: 'w' | 'b' = flipped ? 'b' : 'w';
  const topCaptured = flipped ? state.capturedByWhite : state.capturedByBlack;
  const bottomCaptured = flipped ? state.capturedByBlack : state.capturedByWhite;
  const topWins = topPlayer ? state.wins[topPlayer.id] ?? 0 : 0;
  const bottomWins = bottomPlayer ? state.wins[bottomPlayer.id] ?? 0 : 0;

  return (
    <div className="max-w-lg mx-auto space-y-3">
      {/* Meta Status Bar */}
      <div className="arcade-card px-4 py-2.5 flex items-center justify-between gap-2 text-xs">
        <span className="font-mono font-bold uppercase tracking-wider text-arcade-text-muted">
          Round {state.round}
        </span>
        <span
          className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full font-bold truncate ${
            state.phase === 'round-over'
              ? 'bg-arcade-lime text-[#101014]'
              : state.inCheckColor
                ? 'bg-arcade-error text-white'
                : isMyTurn
                  ? 'bg-arcade-orange text-[#101014]'
                  : 'bg-white/10 text-arcade-text-secondary'
          }`}
        >
          {state.phase === 'round-over' && <Trophy className="w-3.5 h-3.5 shrink-0" />}
          <span className="truncate">
            {state.phase === 'playing' && isMyTurn && !state.inCheckColor
              ? `Your Turn (${myColor === 'w' ? 'White' : 'Black'})`
              : state.lastActionText}
          </span>
        </span>
        <span className="font-mono font-bold text-arcade-text-muted">
          {state.draws}D
        </span>
      </div>

      {/* Top Player Strip */}
      <div
        className={`rounded-2xl px-3.5 py-2 border-2 flex items-center gap-2.5 transition-all ${
          state.turn === topColor && state.phase === 'playing'
            ? 'border-arcade-purple bg-arcade-purple/[0.12] shadow-[0_0_16px_rgba(131,84,245,0.22)]'
            : 'border-white/10 bg-[#14141A]'
        }`}
      >
        <AvatarBadge avatarId={topPlayer?.avatarId ?? 'ninja'} size="sm" />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <p className="font-display font-bold text-sm text-arcade-text truncate">
              {topPlayer?.nickname ?? (topColor === 'w' ? 'White' : 'Black')}
            </p>
            <span className="text-[10px] font-mono font-bold uppercase text-arcade-text-muted">
              {topColor === 'w' ? 'White' : 'Black'}
            </span>
          </div>
          <p className="text-xs leading-none h-4 truncate opacity-80">
            {topCaptured.map((p) => pieceGlyph(p)).join(' ')}
          </p>
        </div>
        {topClockMs !== null && (
          <span
            className={`font-mono tabular-nums text-xs font-black px-2 py-0.5 rounded-lg border ${
              topClockMs < 15000
                ? 'bg-red-500/20 border-red-400/50 text-red-300'
                : 'bg-white/5 border-white/15 text-white'
            }`}
          >
            {formatClock(topClockMs)}
          </span>
        )}
        <span className="font-mono tabular-nums text-xs font-black text-arcade-lime">{topWins}W</span>
      </div>

      {/* 8x8 Interactive Chessboard */}
      <div className="arcade-card p-2 sm:p-3 bg-[#0F0F14] border-white/10 relative">
        <div className="grid grid-cols-8 aspect-square w-full rounded-xl overflow-hidden border border-white/15 select-none touch-manipulation">
          {displayIndices.map((sq) => {
            const row = Math.floor(sq / 8);
            const col = sq % 8;
            const isLight = (row + col) % 2 === 0;
            const piece = state.board[sq];
            const isSelected = selectedSq === sq;
            const moveTarget = targetMap.get(sq);
            const isLast =
              state.lastMove !== null &&
              (state.lastMove.from === sq || state.lastMove.to === sq);
            const isCheckSq = sq === checkKingSq;
            const canPick = isMyTurn && piece && piece[0] === myColor && legalByFrom.has(sq);

            return (
              <button
                key={sq}
                type="button"
                onClick={() => handleSquareClick(sq)}
                className={`relative aspect-square flex items-center justify-center transition-colors ${
                  isCheckSq
                    ? 'bg-red-500/55'
                    : isSelected
                      ? 'bg-[#FF6548]/45'
                      : isLast
                        ? isLight
                          ? 'bg-[#465134]'
                          : 'bg-[#333C26]'
                        : isLight
                          ? 'bg-[#2C2A3B]'
                          : 'bg-[#171620]'
                } ${canPick || moveTarget ? 'cursor-pointer' : 'cursor-default'}`}
                aria-label={`${FILES[col]}${RANKS[row]}`}
              >
                {/* Rank & File Edge Coordinates */}
                {((!flipped && col === 0) || (flipped && col === 7)) && (
                  <span className="absolute top-0.5 left-1 text-[9px] font-mono font-bold text-white/35 pointer-events-none">
                    {RANKS[row]}
                  </span>
                )}
                {((!flipped && row === 7) || (flipped && row === 0)) && (
                  <span className="absolute bottom-0.5 right-1 text-[9px] font-mono font-bold text-white/35 pointer-events-none">
                    {FILES[col]}
                  </span>
                )}

                {/* Legal move indicator */}
                {moveTarget && !moveTarget.isCapture && (
                  <span className="w-[30%] h-[30%] rounded-full bg-[#C5F36A]/70 shadow-[0_0_8px_rgba(197,243,106,0.5)] pointer-events-none" />
                )}
                {moveTarget && moveTarget.isCapture && (
                  <span className="absolute inset-1 rounded-full border-[3px] border-[#FF6548]/85 pointer-events-none" />
                )}

                {/* Chess Piece */}
                {piece && (
                  <span
                    className={`relative z-10 text-[clamp(22px,6.8vw,40px)] leading-none pointer-events-none ${
                      piece[0] === 'w'
                        ? 'text-[#FFFDF7] drop-shadow-[0_2px_2px_rgba(0,0,0,0.95)]'
                        : 'text-[#12101A] [text-shadow:0_0_2px_rgba(196,181,253,0.95),0_1px_4px_rgba(131,84,245,0.55)]'
                    }`}
                  >
                    {pieceGlyph(piece)}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Pawn Promotion Picker */}
        {pendingPromo && (
          <div className="absolute inset-0 bg-black/75 rounded-2xl flex items-center justify-center z-20 p-4">
            <div className="bg-[#19191F] border border-white/15 rounded-2xl p-4 space-y-3 text-center">
              <p className="font-display font-bold text-sm text-arcade-text">
                Promote Pawn
              </p>
              <div className="flex items-center gap-2">
                {(['Q', 'R', 'B', 'N'] as const).map((pt) => (
                  <button
                    key={pt}
                    type="button"
                    aria-label={`Promote to ${pt === 'Q' ? 'Queen' : pt === 'R' ? 'Rook' : pt === 'B' ? 'Bishop' : 'Knight'}`}
                    onClick={() => sendMove(pendingPromo.from, pendingPromo.to, pt)}
                    className="w-12 h-12 rounded-xl bg-[#272534] hover:bg-arcade-orange/30 border border-white/15 text-3xl flex items-center justify-center text-[#FFFDF7] cursor-pointer transition-colors"
                  >
                    {GLYPH[pt]}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => setPendingPromo(null)}
                className="text-xs text-arcade-text-muted hover:text-arcade-text"
              >
                Cancel
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Bottom Player Strip */}
      <div
        className={`rounded-2xl px-3.5 py-2 border-2 flex items-center gap-2.5 transition-all ${
          state.turn === bottomColor && state.phase === 'playing'
            ? 'border-arcade-orange bg-arcade-orange/[0.12] shadow-[0_0_16px_rgba(255,101,72,0.22)]'
            : 'border-white/10 bg-[#14141A]'
        }`}
      >
        <AvatarBadge avatarId={bottomPlayer?.avatarId ?? 'fox'} size="sm" />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <p className="font-display font-bold text-sm text-arcade-text truncate">
              {bottomPlayer?.nickname ?? (bottomColor === 'w' ? 'White' : 'Black')}
            </p>
            <span className="text-[10px] font-mono font-bold uppercase text-arcade-text-muted">
              {bottomColor === 'w' ? 'White' : 'Black'}
            </span>
          </div>
          <p className="text-xs leading-none h-4 truncate opacity-80">
            {bottomCaptured.map((p) => pieceGlyph(p)).join(' ')}
          </p>
        </div>
        {bottomClockMs !== null && (
          <span
            className={`font-mono text-xs font-black px-2 py-0.5 rounded-lg border ${
              bottomClockMs < 15000
                ? 'bg-red-500/20 border-red-400/50 text-red-300'
                : 'bg-white/5 border-white/15 text-white'
            }`}
          >
            {formatClock(bottomClockMs)}
          </span>
        )}
        <span className="font-mono text-xs font-black text-arcade-lime">{bottomWins}W</span>
      </div>

      {/* Action Buttons */}
      <div className="flex items-center gap-2">
        {state.phase === 'playing' && isParticipant && (
          <button
            type="button"
            onClick={handleResign}
            className="arcade-btn-secondary flex-1 py-2.5 text-xs inline-flex items-center justify-center gap-1.5 border-white/15 hover:border-arcade-error/60"
          >
            <Flag className="w-3.5 h-3.5 text-arcade-error" />
            <span>Resign</span>
          </button>
        )}
        {state.phase === 'round-over' && (isHost || isParticipant) && (
          <button
            type="button"
            onClick={handleNextRound}
            className="arcade-btn-primary flex-1 py-3 text-sm inline-flex items-center justify-center gap-2"
          >
            <RotateCcw className="w-4 h-4" />
            <span>
              {state.queuePlayerIds.length > 0 ? 'Next Challenger →' : 'Rematch (Swap Colors) →'}
            </span>
          </button>
        )}
      </div>

      {/* Move History Strip */}
      {state.moveHistory.length > 0 && (
        <div className="arcade-card px-3.5 py-2.5 flex items-center gap-2 overflow-x-auto text-[11px] font-mono text-arcade-text-secondary">
          <span className="text-arcade-text-muted shrink-0 uppercase">Moves:</span>
          <span className="whitespace-nowrap">
            {state.moveHistory.slice(-10).join(' · ')}
          </span>
        </div>
      )}

      {/* Spectator Queue */}
      {state.queuePlayerIds.length > 0 && (
        <div className="arcade-card p-3 flex items-center justify-between gap-2 text-xs">
          <span className="inline-flex items-center gap-1.5 font-mono uppercase tracking-wider text-arcade-text-muted shrink-0">
            <Users className="w-3.5 h-3.5" />
            Queue:
          </span>
          <span className="font-bold text-arcade-text truncate">
            {state.queuePlayerIds
              .map((id) => room.players.find((p) => p.id === id)?.nickname ?? 'Player')
              .join(' · ')}
          </span>
        </div>
      )}

      {error && (
        <p className="text-center text-xs font-bold text-arcade-error">{error}</p>
      )}
    </div>
  );
}
