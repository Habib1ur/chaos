import type {
  ChessColor,
  ChessMoveOption,
  ChessPiece,
  ChessPieceType,
  ChessState,
} from '@chaos/shared';
import { buildRankings, type GameEngine, type GameRuntimeContext } from '../engine';

const FILES = 'abcdefgh';
const RANKS = '87654321';

export const PIECE_VALUE: Record<ChessPieceType, number> = {
  P: 100,
  N: 320,
  B: 330,
  R: 500,
  Q: 900,
  K: 20000,
};

function sqToCoord(sq: number): string {
  const r = Math.floor(sq / 8);
  const c = sq % 8;
  return `${FILES[c]}${RANKS[r]}`;
}

function pieceColor(p: ChessPiece | null): ChessColor | null {
  return p ? (p[0] as ChessColor) : null;
}

function pieceType(p: ChessPiece | null): ChessPieceType | null {
  return p ? (p[1] as ChessPieceType) : null;
}

function oppColor(c: ChessColor): ChessColor {
  return c === 'w' ? 'b' : 'w';
}

function initialBoard(): Array<ChessPiece | null> {
  const back = ['R', 'N', 'B', 'Q', 'K', 'B', 'N', 'R'] as ChessPieceType[];
  const board = Array<ChessPiece | null>(64).fill(null);
  for (let c = 0; c < 8; c++) {
    board[c] = `b${back[c]}` as ChessPiece;
    board[8 + c] = 'bP';
    board[48 + c] = 'wP';
    board[56 + c] = `w${back[c]}` as ChessPiece;
  }
  return board;
}

interface RawMove {
  from: number;
  to: number;
  isCapture: boolean;
  isPromotion: boolean;
  isEnPassant?: boolean;
  castleSide?: 'K' | 'Q';
}

export function isSquareAttacked(
  board: Array<ChessPiece | null>,
  targetSq: number,
  byColor: ChessColor
): boolean {
  const tr = Math.floor(targetSq / 8);
  const tc = targetSq % 8;

  // Pawn attacks
  const pawnDir = byColor === 'w' ? 1 : -1;
  const pr = tr + pawnDir;
  if (pr >= 0 && pr < 8) {
    for (const dc of [-1, 1]) {
      const pc = tc + dc;
      if (pc >= 0 && pc < 8 && board[pr * 8 + pc] === `${byColor}P`) {
        return true;
      }
    }
  }

  // Knight attacks
  const knightOffsets = [
    [-2, -1], [-2, 1], [-1, -2], [-1, 2],
    [1, -2], [1, 2], [2, -1], [2, 1],
  ];
  for (const [dr, dc] of knightOffsets) {
    const nr = tr + dr;
    const nc = tc + dc;
    if (nr >= 0 && nr < 8 && nc >= 0 && nc < 8 && board[nr * 8 + nc] === `${byColor}N`) {
      return true;
    }
  }

  // King attacks
  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      if (dr === 0 && dc === 0) continue;
      const kr = tr + dr;
      const kc = tc + dc;
      if (kr >= 0 && kr < 8 && kc >= 0 && kc < 8 && board[kr * 8 + kc] === `${byColor}K`) {
        return true;
      }
    }
  }

  // Sliding orthogonal (Rook / Queen)
  const ortho = [[-1, 0], [1, 0], [0, -1], [0, 1]];
  for (const [dr, dc] of ortho) {
    let r = tr + dr;
    let c = tc + dc;
    while (r >= 0 && r < 8 && c >= 0 && c < 8) {
      const p = board[r * 8 + c];
      if (p) {
        if (pieceColor(p) === byColor && (pieceType(p) === 'R' || pieceType(p) === 'Q')) {
          return true;
        }
        break;
      }
      r += dr;
      c += dc;
    }
  }

  // Sliding diagonal (Bishop / Queen)
  const diag = [[-1, -1], [-1, 1], [1, -1], [1, 1]];
  for (const [dr, dc] of diag) {
    let r = tr + dr;
    let c = tc + dc;
    while (r >= 0 && r < 8 && c >= 0 && c < 8) {
      const p = board[r * 8 + c];
      if (p) {
        if (pieceColor(p) === byColor && (pieceType(p) === 'B' || pieceType(p) === 'Q')) {
          return true;
        }
        break;
      }
      r += dr;
      c += dc;
    }
  }

  return false;
}

function findKing(board: Array<ChessPiece | null>, color: ChessColor): number {
  const target: ChessPiece = `${color}K`;
  for (let i = 0; i < 64; i++) {
    if (board[i] === target) return i;
  }
  return -1;
}

function isInCheck(board: Array<ChessPiece | null>, color: ChessColor): boolean {
  const kSq = findKing(board, color);
  if (kSq === -1) return false;
  return isSquareAttacked(board, kSq, oppColor(color));
}

function applyRawMove(
  board: Array<ChessPiece | null>,
  move: RawMove,
  promoType: ChessPieceType = 'Q'
): { nextBoard: Array<ChessPiece | null>; captured: ChessPiece | null } {
  const nextBoard = [...board];
  const moving = nextBoard[move.from];
  if (!moving) return { nextBoard, captured: null };
  const color = pieceColor(moving)!;

  let captured: ChessPiece | null = nextBoard[move.to];
  if (move.isEnPassant) {
    const capSq = color === 'w' ? move.to + 8 : move.to - 8;
    captured = nextBoard[capSq];
    nextBoard[capSq] = null;
  }

  nextBoard[move.from] = null;
  nextBoard[move.to] = move.isPromotion ? (`${color}${promoType}` as ChessPiece) : moving;

  if (move.castleSide === 'K') {
    const row = color === 'w' ? 7 : 0;
    nextBoard[row * 8 + 5] = nextBoard[row * 8 + 7];
    nextBoard[row * 8 + 7] = null;
  } else if (move.castleSide === 'Q') {
    const row = color === 'w' ? 7 : 0;
    nextBoard[row * 8 + 3] = nextBoard[row * 8 + 0];
    nextBoard[row * 8 + 0] = null;
  }

  return { nextBoard, captured };
}

function generateLegalMoves(
  board: Array<ChessPiece | null>,
  color: ChessColor,
  castling: ChessState['castling'],
  enPassantTarget: number | null
): RawMove[] {
  const pseudo: RawMove[] = [];
  const enemy = oppColor(color);

  for (let sq = 0; sq < 64; sq++) {
    const p = board[sq];
    if (!p || pieceColor(p) !== color) continue;
    const type = pieceType(p)!;
    const r = Math.floor(sq / 8);
    const c = sq % 8;

    if (type === 'P') {
      const dir = color === 'w' ? -1 : 1;
      const startRow = color === 'w' ? 6 : 1;
      const promoRow = color === 'w' ? 0 : 7;

      // Single push
      const oneR = r + dir;
      if (oneR >= 0 && oneR < 8) {
        const oneSq = oneR * 8 + c;
        if (!board[oneSq]) {
          pseudo.push({
            from: sq,
            to: oneSq,
            isCapture: false,
            isPromotion: oneR === promoRow,
          });
          // Double push
          if (r === startRow) {
            const twoR = r + dir * 2;
            const twoSq = twoR * 8 + c;
            if (!board[twoSq]) {
              pseudo.push({ from: sq, to: twoSq, isCapture: false, isPromotion: false });
            }
          }
        }
        // Captures & en passant
        for (const dc of [-1, 1]) {
          const nc = c + dc;
          if (nc < 0 || nc >= 8) continue;
          const capSq = oneR * 8 + nc;
          if (board[capSq] && pieceColor(board[capSq]) === enemy) {
            pseudo.push({
              from: sq,
              to: capSq,
              isCapture: true,
              isPromotion: oneR === promoRow,
            });
          } else if (enPassantTarget === capSq) {
            pseudo.push({
              from: sq,
              to: capSq,
              isCapture: true,
              isPromotion: false,
              isEnPassant: true,
            });
          }
        }
      }
    } else if (type === 'N') {
      const offs = [
        [-2, -1], [-2, 1], [-1, -2], [-1, 2],
        [1, -2], [1, 2], [2, -1], [2, 1],
      ];
      for (const [dr, dc] of offs) {
        const nr = r + dr;
        const nc = c + dc;
        if (nr < 0 || nr >= 8 || nc < 0 || nc >= 8) continue;
        const to = nr * 8 + nc;
        const dest = board[to];
        if (!dest || pieceColor(dest) === enemy) {
          pseudo.push({ from: sq, to, isCapture: !!dest, isPromotion: false });
        }
      }
    } else if (type === 'B' || type === 'R' || type === 'Q') {
      const dirs: number[][] = [];
      if (type === 'B' || type === 'Q') dirs.push([-1, -1], [-1, 1], [1, -1], [1, 1]);
      if (type === 'R' || type === 'Q') dirs.push([-1, 0], [1, 0], [0, -1], [0, 1]);
      for (const [dr, dc] of dirs) {
        let nr = r + dr;
        let nc = c + dc;
        while (nr >= 0 && nr < 8 && nc >= 0 && nc < 8) {
          const to = nr * 8 + nc;
          const dest = board[to];
          if (!dest) {
            pseudo.push({ from: sq, to, isCapture: false, isPromotion: false });
          } else {
            if (pieceColor(dest) === enemy) {
              pseudo.push({ from: sq, to, isCapture: true, isPromotion: false });
            }
            break;
          }
          nr += dr;
          nc += dc;
        }
      }
    } else if (type === 'K') {
      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          if (dr === 0 && dc === 0) continue;
          const nr = r + dr;
          const nc = c + dc;
          if (nr < 0 || nr >= 8 || nc < 0 || nc >= 8) continue;
          const to = nr * 8 + nc;
          const dest = board[to];
          if (!dest || pieceColor(dest) === enemy) {
            pseudo.push({ from: sq, to, isCapture: !!dest, isPromotion: false });
          }
        }
      }
      // Castling
      const homeRow = color === 'w' ? 7 : 0;
      if (r === homeRow && c === 4 && !isSquareAttacked(board, sq, enemy)) {
        const canK = color === 'w' ? castling.wK : castling.bK;
        const canQ = color === 'w' ? castling.wQ : castling.bQ;
        if (
          canK &&
          !board[homeRow * 8 + 5] &&
          !board[homeRow * 8 + 6] &&
          board[homeRow * 8 + 7] === `${color}R` &&
          !isSquareAttacked(board, homeRow * 8 + 5, enemy) &&
          !isSquareAttacked(board, homeRow * 8 + 6, enemy)
        ) {
          pseudo.push({
            from: sq,
            to: homeRow * 8 + 6,
            isCapture: false,
            isPromotion: false,
            castleSide: 'K',
          });
        }
        if (
          canQ &&
          !board[homeRow * 8 + 3] &&
          !board[homeRow * 8 + 2] &&
          !board[homeRow * 8 + 1] &&
          board[homeRow * 8 + 0] === `${color}R` &&
          !isSquareAttacked(board, homeRow * 8 + 3, enemy) &&
          !isSquareAttacked(board, homeRow * 8 + 2, enemy)
        ) {
          pseudo.push({
            from: sq,
            to: homeRow * 8 + 2,
            isCapture: false,
            isPromotion: false,
            castleSide: 'Q',
          });
        }
      }
    }
  }

  // Filter out moves that leave own king in check
  return pseudo.filter((m) => {
    const { nextBoard } = applyRawMove(board, m, 'Q');
    return !isInCheck(nextBoard, color);
  });
}

function isInsufficientMaterial(board: Array<ChessPiece | null>): boolean {
  const pieces = board.filter((p): p is ChessPiece => p !== null);
  if (pieces.length <= 2) return true; // K vs K
  if (pieces.length === 3) {
    return pieces.some((p) => pieceType(p) === 'N' || pieceType(p) === 'B');
  }
  return false;
}

function toMoveOptions(moves: RawMove[]): ChessMoveOption[] {
  return moves.map((m) => ({
    from: m.from,
    to: m.to,
    isCapture: m.isCapture,
    isPromotion: m.isPromotion,
  }));
}

/** Lightweight tactical evaluator used by botRunner.ts */
export function pickBestChessMove(state: ChessState): {
  from: number;
  to: number;
  promotion?: 'Q';
} | null {
  if (state.legalMoves.length === 0) return null;
  const enemy = oppColor(state.turn);
  const center = new Set([27, 28, 35, 36]);
  const nearCenter = new Set([18, 19, 20, 21, 26, 29, 34, 37, 42, 43, 44, 45]);

  let best = state.legalMoves[0]!;
  let bestScore = -99999;

  for (const m of state.legalMoves) {
    const moving = state.board[m.from];
    const target = state.board[m.to];
    let score = Math.random() * 12;

    if (target) {
      const targetVal = PIECE_VALUE[pieceType(target)!];
      const moverVal = moving ? PIECE_VALUE[pieceType(moving)!] : 100;
      score += targetVal * 1.2 - moverVal * 0.1;
    } else if (m.isCapture) {
      // en passant capture
      score += 110;
    }
    if (m.isPromotion) score += 850;
    if (center.has(m.to)) score += 35;
    else if (nearCenter.has(m.to)) score += 15;

    // Bonus for giving check
    const raw: RawMove = {
      from: m.from,
      to: m.to,
      isCapture: Boolean(m.isCapture),
      isPromotion: Boolean(m.isPromotion),
    };
    const { nextBoard } = applyRawMove(state.board, raw, 'Q');
    if (isInCheck(nextBoard, enemy)) score += 90;

    // Small penalty if moved piece lands attacked by enemy
    if (isSquareAttacked(nextBoard, m.to, enemy)) {
      const val = moving ? PIECE_VALUE[pieceType(moving)!] : 100;
      score -= val * 0.45;
    }

    if (score > bestScore) {
      bestScore = score;
      best = m;
    }
  }

  return {
    from: best.from,
    to: best.to,
    promotion: best.isPromotion ? 'Q' : undefined,
  };
}

export class ChessEngine implements GameEngine<ChessState> {
  readonly gameId = 'chess' as const;
  private state!: ChessState;
  private clockTimer: ReturnType<typeof setTimeout> | null = null;

  cleanup(): void {
    if (this.clockTimer) {
      clearTimeout(this.clockTimer);
      this.clockTimer = null;
    }
  }

  private scheduleClockTimeout(ctx: GameRuntimeContext): void {
    this.cleanup();
    if (
      this.state.phase !== 'playing' ||
      !this.state.timeControlSec ||
      this.state.timeControlSec <= 0
    ) {
      return;
    }
    const isWhiteTurn = this.state.turn === 'w';
    const remaining = isWhiteTurn ? this.state.whiteTimeMs : this.state.blackTimeMs;
    if (remaining === undefined) return;
    const expectedTurn = this.state.turn;
    const expectedRound = this.state.round;

    this.clockTimer = setTimeout(() => {
      this.clockTimer = null;
      if (
        this.state.phase !== 'playing' ||
        this.state.turn !== expectedTurn ||
        this.state.round !== expectedRound
      ) {
        return;
      }
      if (expectedTurn === 'w') this.state.whiteTimeMs = 0;
      else this.state.blackTimeMs = 0;
      const winnerId =
        expectedTurn === 'w' ? this.state.blackPlayerId : this.state.whitePlayerId;
      this.state.phase = 'round-over';
      this.state.winnerId = winnerId;
      this.state.endReason = 'timeout';
      this.state.legalMoves = [];
      this.state.wins[winnerId] = (this.state.wins[winnerId] ?? 0) + 1;
      ctx.awardScore(winnerId, 75);
      this.state.lastActionText =
        expectedTurn === 'w'
          ? 'Time out! Black wins on the clock!'
          : 'Time out! White wins on the clock!';
      ctx.broadcastState(this.getPublicState());
    }, Math.max(50, remaining));
  }

  start(ctx: GameRuntimeContext): ChessState {
    const ids = ctx.players.map((p) => p.id);
    const white = ids[0] ?? 'p1';
    const black = ids[1] ?? white;
    const wins: Record<string, number> = {};
    for (const p of ctx.players) wins[p.id] = 0;

    const board = initialBoard();
    const castling = { wK: true, wQ: true, bK: true, bQ: true };
    const legal = generateLegalMoves(board, 'w', castling, null);

    const tc = ctx.settings.chessTimeControlSec ?? 0;
    this.state = {
      gameId: 'chess',
      phase: 'playing',
      board,
      whitePlayerId: white,
      blackPlayerId: black,
      turn: 'w',
      currentTurnPlayerId: white,
      castling,
      enPassantTarget: null,
      halfMoveClock: 0,
      fullMoveNumber: 1,
      inCheckColor: null,
      lastMove: null,
      legalMoves: toMoveOptions(legal),
      capturedByWhite: [],
      capturedByBlack: [],
      moveHistory: [],
      round: 1,
      wins,
      draws: 0,
      winnerId: null,
      isDraw: false,
      endReason: null,
      timeControlSec: tc,
      whiteTimeMs: tc > 0 ? tc * 1000 : undefined,
      blackTimeMs: tc > 0 ? tc * 1000 : undefined,
      clockUpdatedAt: tc > 0 ? Date.now() : undefined,
      queuePlayerIds: ids.slice(2),
      lastActionText: 'Match started! White moves first.',
    };
    this.scheduleClockTimeout(ctx);
    return this.getPublicState();
  }

  getPublicState(): ChessState {
    return {
      ...this.state,
      board: [...this.state.board],
      castling: { ...this.state.castling },
      lastMove: this.state.lastMove ? { ...this.state.lastMove } : null,
      legalMoves: this.state.legalMoves.map((m) => ({ ...m })),
      capturedByWhite: [...this.state.capturedByWhite],
      capturedByBlack: [...this.state.capturedByBlack],
      moveHistory: [...this.state.moveHistory],
      wins: { ...this.state.wins },
      queuePlayerIds: [...this.state.queuePlayerIds],
    };
  }

  handleAction(
    ctx: GameRuntimeContext,
    playerId: string,
    action: string,
    data?: unknown
  ): { ok: boolean; error?: string } {
    if (action === 'move') {
      if (this.state.phase !== 'playing') {
        return { ok: false, error: 'Game is not active.' };
      }
      if (playerId !== this.state.currentTurnPlayerId) {
        return { ok: false, error: 'It is not your turn.' };
      }
      const payload = (data ?? {}) as { from?: number; to?: number; promotion?: string };
      const from = typeof payload.from === 'number' ? Math.floor(payload.from) : -1;
      const to = typeof payload.to === 'number' ? Math.floor(payload.to) : -1;

      const rawLegal = generateLegalMoves(
        this.state.board,
        this.state.turn,
        this.state.castling,
        this.state.enPassantTarget
      );
      const chosen = rawLegal.find((m) => m.from === from && m.to === to);
      if (!chosen) {
        return { ok: false, error: 'Illegal move.' };
      }

      const promoValid: ChessPieceType =
        payload.promotion === 'R' || payload.promotion === 'B' || payload.promotion === 'N'
          ? payload.promotion
          : 'Q';
      const moving = this.state.board[from]!;
      const mType = pieceType(moving)!;
      const mColor = this.state.turn;

      // Update blitz clock if enabled
      if (this.state.timeControlSec && this.state.timeControlSec > 0 && this.state.clockUpdatedAt) {
        const now = Date.now();
        const elapsed = Math.max(0, now - this.state.clockUpdatedAt);
        if (mColor === 'w' && this.state.whiteTimeMs !== undefined) {
          this.state.whiteTimeMs = Math.max(0, this.state.whiteTimeMs - elapsed);
          if (this.state.whiteTimeMs === 0) {
            this.cleanup();
            this.state.phase = 'round-over';
            this.state.winnerId = this.state.blackPlayerId;
            this.state.endReason = 'timeout';
            this.state.legalMoves = [];
            this.state.wins[this.state.blackPlayerId] = (this.state.wins[this.state.blackPlayerId] ?? 0) + 1;
            ctx.awardScore(this.state.blackPlayerId, 75);
            this.state.lastActionText = 'Time out! Black wins on the clock!';
            ctx.broadcastState(this.getPublicState());
            return { ok: true };
          }
        } else if (mColor === 'b' && this.state.blackTimeMs !== undefined) {
          this.state.blackTimeMs = Math.max(0, this.state.blackTimeMs - elapsed);
          if (this.state.blackTimeMs === 0) {
            this.cleanup();
            this.state.phase = 'round-over';
            this.state.winnerId = this.state.whitePlayerId;
            this.state.endReason = 'timeout';
            this.state.legalMoves = [];
            this.state.wins[this.state.whitePlayerId] = (this.state.wins[this.state.whitePlayerId] ?? 0) + 1;
            ctx.awardScore(this.state.whitePlayerId, 75);
            this.state.lastActionText = 'Time out! White wins on the clock!';
            ctx.broadcastState(this.getPublicState());
            return { ok: true };
          }
        }
        this.state.clockUpdatedAt = now;
      }

      const { nextBoard, captured } = applyRawMove(this.state.board, chosen, promoValid);
      this.state.board = nextBoard;

      if (captured) {
        if (mColor === 'w') this.state.capturedByWhite.push(captured);
        else this.state.capturedByBlack.push(captured);
      }

      // Update castling rights
      if (moving === 'wK') {
        this.state.castling.wK = false;
        this.state.castling.wQ = false;
      } else if (moving === 'bK') {
        this.state.castling.bK = false;
        this.state.castling.bQ = false;
      }
      if (from === 63 || to === 63) this.state.castling.wK = false;
      if (from === 56 || to === 56) this.state.castling.wQ = false;
      if (from === 7 || to === 7) this.state.castling.bK = false;
      if (from === 0 || to === 0) this.state.castling.bQ = false;

      // Update en passant target
      if (mType === 'P' && Math.abs(to - from) === 16) {
        this.state.enPassantTarget = (from + to) / 2;
      } else {
        this.state.enPassantTarget = null;
      }

      // Half-move clock
      if (mType === 'P' || chosen.isCapture) this.state.halfMoveClock = 0;
      else this.state.halfMoveClock += 1;

      const notation = chosen.castleSide === 'K'
        ? 'O-O'
        : chosen.castleSide === 'Q'
          ? 'O-O-O'
          : `${sqToCoord(from)}${chosen.isCapture ? '×' : '→'}${sqToCoord(to)}${
              chosen.isPromotion ? `=${promoValid}` : ''
            }`;
      this.state.moveHistory.push(notation);
      this.state.lastMove = { from, to };

      // Switch turn
      const nextColor = oppColor(mColor);
      this.state.turn = nextColor;
      this.state.currentTurnPlayerId =
        nextColor === 'w' ? this.state.whitePlayerId : this.state.blackPlayerId;
      if (nextColor === 'w') this.state.fullMoveNumber += 1;

      const nextLegal = generateLegalMoves(
        this.state.board,
        nextColor,
        this.state.castling,
        this.state.enPassantTarget
      );
      const nextCheck = isInCheck(this.state.board, nextColor);
      this.state.inCheckColor = nextCheck ? nextColor : null;
      this.state.legalMoves = toMoveOptions(nextLegal);

      const moverName = ctx.players.find((p) => p.id === playerId)?.nickname ?? (mColor === 'w' ? 'White' : 'Black');

      if (nextLegal.length === 0) {
        this.cleanup();
        this.state.phase = 'round-over';
        if (nextCheck) {
          this.state.winnerId = playerId;
          this.state.endReason = 'checkmate';
          this.state.wins[playerId] = (this.state.wins[playerId] ?? 0) + 1;
          ctx.awardScore(playerId, 100);
          this.state.lastActionText = `Checkmate! ${moverName} wins!`;
        } else {
          this.state.isDraw = true;
          this.state.endReason = 'stalemate';
          this.state.draws += 1;
          this.state.lastActionText = 'Stalemate! Draw.';
        }
        ctx.broadcastState(this.getPublicState());
        return { ok: true };
      }

      if (this.state.halfMoveClock >= 100) {
        this.cleanup();
        this.state.phase = 'round-over';
        this.state.isDraw = true;
        this.state.endReason = '50-move';
        this.state.draws += 1;
        this.state.lastActionText = 'Draw by 50-move rule.';
        ctx.broadcastState(this.getPublicState());
        return { ok: true };
      }

      if (isInsufficientMaterial(this.state.board)) {
        this.cleanup();
        this.state.phase = 'round-over';
        this.state.isDraw = true;
        this.state.endReason = 'insufficient';
        this.state.draws += 1;
        this.state.lastActionText = 'Draw by insufficient material.';
        ctx.broadcastState(this.getPublicState());
        return { ok: true };
      }

      this.state.lastActionText = nextCheck
        ? `${notation} — Check!`
        : `${moverName}: ${notation}`;
      if (this.state.timeControlSec && this.state.timeControlSec > 0) {
        this.state.clockUpdatedAt = Date.now();
        this.scheduleClockTimeout(ctx);
      }
      ctx.broadcastState(this.getPublicState());
      return { ok: true };
    }

    if (action === 'resign') {
      if (this.state.phase !== 'playing') {
        return { ok: false, error: 'Game is not active.' };
      }
      if (playerId !== this.state.whitePlayerId && playerId !== this.state.blackPlayerId) {
        return { ok: false, error: 'Only active players can resign.' };
      }
      this.cleanup();
      const winnerId =
        playerId === this.state.whitePlayerId
          ? this.state.blackPlayerId
          : this.state.whitePlayerId;
      const loserName = ctx.players.find((p) => p.id === playerId)?.nickname ?? 'Player';
      this.state.phase = 'round-over';
      this.state.winnerId = winnerId;
      this.state.endReason = 'resign';
      this.state.wins[winnerId] = (this.state.wins[winnerId] ?? 0) + 1;
      this.state.legalMoves = [];
      ctx.awardScore(winnerId, 60);
      this.state.lastActionText = `${loserName} resigned.`;
      ctx.broadcastState(this.getPublicState());
      return { ok: true };
    }

    if (action === 'finish') {
      const actor = ctx.players.find((p) => p.id === playerId);
      if (!actor?.isHost && this.state.phase !== 'round-over') {
        return { ok: false, error: 'Only the host can end the match early.' };
      }
      this.cleanup();
      ctx.finishGame(this.finishGame(ctx));
      return { ok: true };
    }

    if (action === 'next-round') {
      if (this.state.phase !== 'round-over') {
        return { ok: false, error: 'Round is still in progress.' };
      }
      const actor = ctx.players.find((p) => p.id === playerId);
      if (
        !actor?.isHost &&
        playerId !== this.state.whitePlayerId &&
        playerId !== this.state.blackPlayerId
      ) {
        return { ok: false, error: 'Only active players or the host can start the next round.' };
      }
      const prevWhite = this.state.whitePlayerId;
      const prevBlack = this.state.blackPlayerId;
      let nextWhite = prevBlack;
      let nextBlack = prevWhite;

      if (this.state.queuePlayerIds.length > 0) {
        const challenger = this.state.queuePlayerIds.shift()!;
        const winner = this.state.winnerId ?? prevWhite;
        const loser = winner === prevWhite ? prevBlack : prevWhite;
        this.state.queuePlayerIds.push(loser);
        nextWhite = winner;
        nextBlack = challenger;
      }

      const board = initialBoard();
      const castling = { wK: true, wQ: true, bK: true, bQ: true };
      const legal = generateLegalMoves(board, 'w', castling, null);

      this.state.phase = 'playing';
      this.state.board = board;
      this.state.whitePlayerId = nextWhite;
      this.state.blackPlayerId = nextBlack;
      this.state.turn = 'w';
      this.state.currentTurnPlayerId = nextWhite;
      this.state.castling = castling;
      this.state.enPassantTarget = null;
      this.state.halfMoveClock = 0;
      this.state.fullMoveNumber = 1;
      this.state.inCheckColor = null;
      this.state.lastMove = null;
      this.state.legalMoves = toMoveOptions(legal);
      this.state.capturedByWhite = [];
      this.state.capturedByBlack = [];
      this.state.moveHistory = [];
      this.state.round += 1;
      this.state.winnerId = null;
      this.state.isDraw = false;
      this.state.endReason = null;
      if (this.state.timeControlSec && this.state.timeControlSec > 0) {
        this.state.whiteTimeMs = this.state.timeControlSec * 1000;
        this.state.blackTimeMs = this.state.timeControlSec * 1000;
        this.state.clockUpdatedAt = Date.now();
        this.scheduleClockTimeout(ctx);
      }
      this.state.lastActionText = `Round ${this.state.round} — White moves first!`;
      ctx.broadcastState(this.getPublicState());
      return { ok: true };
    }

    return { ok: false, error: `Unknown chess action: ${action}` };
  }

  finishGame(ctx: GameRuntimeContext) {
    this.state.phase = 'finished';
    return {
      gameId: 'chess' as const,
      gameName: 'Chess',
      rankings: buildRankings(ctx.players),
      highlights: [
        {
          title: 'Total Rounds',
          description: `${this.state.round} played · ${this.state.draws} draws`,
        },
      ],
      endedAt: Date.now(),
    };
  }
}
