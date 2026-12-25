import type { CheckersMoveOption, CheckersPiece, CheckersState } from '@chaos/shared';
import { buildRankings, type GameEngine, type GameRuntimeContext } from '../engine';

function initialBoard(): Array<CheckersPiece | null> {
  const b = Array<CheckersPiece | null>(64).fill(null);
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      if ((r + c) % 2 === 1) {
        if (r < 3) b[r * 8 + c] = 'b';
        else if (r > 4) b[r * 8 + c] = 'r';
      }
    }
  }
  return b;
}

function isColor(p: CheckersPiece | null, color: 'r' | 'b'): boolean {
  if (!p) return false;
  return color === 'r' ? p === 'r' || p === 'R' : p === 'b' || p === 'B';
}

function generateMoves(
  board: Array<CheckersPiece | null>,
  color: 'r' | 'b'
): CheckersMoveOption[] {
  const jumps: CheckersMoveOption[] = [];
  const simples: CheckersMoveOption[] = [];
  const enemy: 'r' | 'b' = color === 'r' ? 'b' : 'r';

  for (let sq = 0; sq < 64; sq++) {
    const p = board[sq];
    if (!isColor(p, color)) continue;
    const r = Math.floor(sq / 8);
    const c = sq % 8;
    const isKing = p === 'R' || p === 'B';
    const dirs = isKing
      ? [[-1, -1], [-1, 1], [1, -1], [1, 1]]
      : color === 'r'
        ? [[-1, -1], [-1, 1]]
        : [[1, -1], [1, 1]];

    for (const [dr, dc] of dirs) {
      const nr = r + dr;
      const nc = c + dc;
      if (nr >= 0 && nr < 8 && nc >= 0 && nc < 8) {
        const to = nr * 8 + nc;
        if (!board[to]) {
          simples.push({ from: sq, to });
        } else if (isColor(board[to], enemy)) {
          const jr = r + dr * 2;
          const jc = c + dc * 2;
          if (jr >= 0 && jr < 8 && jc >= 0 && jc < 8 && !board[jr * 8 + jc]) {
            jumps.push({ from: sq, to: jr * 8 + jc, captureIndex: to });
          }
        }
      }
    }
  }
  return jumps.length > 0 ? jumps : simples;
}

export class CheckersEngine implements GameEngine<CheckersState> {
  readonly gameId = 'checkers' as const;
  private state!: CheckersState;

  start(ctx: GameRuntimeContext): CheckersState {
    const ids = ctx.players.map((p) => p.id);
    const rId = ids[0] ?? 'p1';
    const bId = ids[1] ?? rId;
    const wins: Record<string, number> = {};
    for (const p of ctx.players) wins[p.id] = 0;

    const board = initialBoard();
    this.state = {
      gameId: 'checkers',
      phase: 'playing',
      board,
      redPlayerId: rId,
      blackPlayerId: bId,
      turn: 'r',
      currentTurnPlayerId: rId,
      legalMoves: generateMoves(board, 'r'),
      redCount: 12,
      blackCount: 12,
      round: 1,
      wins,
      winnerId: null,
      lastMove: null,
      queuePlayerIds: ids.slice(2),
      lastActionText: 'Red moves first! Jump to capture.',
    };
    return this.getPublicState();
  }

  getPublicState(): CheckersState {
    return {
      ...this.state,
      board: [...this.state.board],
      legalMoves: this.state.legalMoves.map((m) => ({ ...m })),
      wins: { ...this.state.wins },
      lastMove: this.state.lastMove ? { ...this.state.lastMove } : null,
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
        return { ok: false, error: 'Round is not active.' };
      }
      if (playerId !== this.state.currentTurnPlayerId) {
        return { ok: false, error: 'It is not your turn.' };
      }
      const payload = (data ?? {}) as { from?: number; to?: number };
      const chosen = this.state.legalMoves.find(
        (m) => m.from === payload.from && m.to === payload.to
      );
      if (!chosen) {
        return { ok: false, error: 'Illegal move.' };
      }

      const piece = this.state.board[chosen.from]!;
      this.state.board[chosen.from] = null;
      const toRow = Math.floor(chosen.to / 8);
      let nextPiece: CheckersPiece = piece;
      if (piece === 'r' && toRow === 0) nextPiece = 'R';
      if (piece === 'b' && toRow === 7) nextPiece = 'B';
      this.state.board[chosen.to] = nextPiece;

      if (chosen.captureIndex !== undefined) {
        this.state.board[chosen.captureIndex] = null;
        ctx.awardScore(playerId, 15);
      }
      this.state.lastMove = { from: chosen.from, to: chosen.to };

      this.state.redCount = this.state.board.filter((p) => isColor(p, 'r')).length;
      this.state.blackCount = this.state.board.filter((p) => isColor(p, 'b')).length;

      // Multi-jump continuation: if the piece captured and was not newly crowned, check for chained captures
      if (chosen.captureIndex !== undefined && nextPiece === piece) {
        const chainCaptures = generateMoves(this.state.board, this.state.turn).filter(
          (m) => m.from === chosen.to && m.captureIndex !== undefined
        );
        if (chainCaptures.length > 0) {
          this.state.legalMoves = chainCaptures;
          const sameName = ctx.players.find((p) => p.id === playerId)?.nickname ?? 'Player';
          this.state.lastActionText = `Multi-jump! ${sameName} must continue jumping.`;
          ctx.broadcastState(this.getPublicState());
          return { ok: true };
        }
      }

      const nextTurn: 'r' | 'b' = this.state.turn === 'r' ? 'b' : 'r';
      const nextLegal = generateMoves(this.state.board, nextTurn);

      if (nextLegal.length === 0 || this.state.redCount === 0 || this.state.blackCount === 0) {
        const winName = ctx.players.find((p) => p.id === playerId)?.nickname ?? 'Player';
        this.state.phase = 'round-over';
        this.state.winnerId = playerId;
        this.state.wins[playerId] = (this.state.wins[playerId] ?? 0) + 1;
        this.state.legalMoves = [];
        ctx.awardScore(playerId, 50);
        this.state.lastActionText = `🏆 ${winName} wins the round!`;
        ctx.broadcastState(this.getPublicState());
        return { ok: true };
      }

      this.state.turn = nextTurn;
      this.state.currentTurnPlayerId =
        nextTurn === 'r' ? this.state.redPlayerId : this.state.blackPlayerId;
      this.state.legalMoves = nextLegal;
      const nextName =
        ctx.players.find((p) => p.id === this.state.currentTurnPlayerId)?.nickname ?? 'Player';
      this.state.lastActionText =
        chosen.captureIndex !== undefined
          ? `Capture! ${nextName}'s turn.`
          : `${nextName}'s turn.`;
      ctx.broadcastState(this.getPublicState());
      return { ok: true };
    }

    if (action === 'next-round') {
      if (this.state.phase !== 'round-over') {
        return { ok: false, error: 'Round still active.' };
      }
      const actor = ctx.players.find((p) => p.id === playerId);
      if (
        !actor?.isHost &&
        playerId !== this.state.redPlayerId &&
        playerId !== this.state.blackPlayerId
      ) {
        return { ok: false, error: 'Only active players or the host can start the next round.' };
      }
      if (this.state.queuePlayerIds.length > 0 && this.state.winnerId) {
        const challenger = this.state.queuePlayerIds.shift()!;
        const loser =
          this.state.winnerId === this.state.redPlayerId
            ? this.state.blackPlayerId
            : this.state.redPlayerId;
        this.state.queuePlayerIds.push(loser);
        this.state.redPlayerId = this.state.winnerId;
        this.state.blackPlayerId = challenger;
      } else {
        const prev = this.state.redPlayerId;
        this.state.redPlayerId = this.state.blackPlayerId;
        this.state.blackPlayerId = prev;
      }
      const board = initialBoard();
      this.state.round += 1;
      this.state.phase = 'playing';
      this.state.board = board;
      this.state.turn = 'r';
      this.state.currentTurnPlayerId = this.state.redPlayerId;
      this.state.legalMoves = generateMoves(board, 'r');
      this.state.redCount = 12;
      this.state.blackCount = 12;
      this.state.winnerId = null;
      this.state.lastMove = null;
      this.state.lastActionText = `Round ${this.state.round}! Red moves first.`;
      ctx.broadcastState(this.getPublicState());
      return { ok: true };
    }

    if (action === 'finish') {
      const actor = ctx.players.find((p) => p.id === playerId);
      if (!actor?.isHost) {
        return { ok: false, error: 'Only the host can finish the game.' };
      }
      this.state.phase = 'finished';
      ctx.finishGame({
        gameId: 'checkers',
        gameName: 'Checkers',
        rankings: buildRankings(ctx.players, 'Kingmaker'),
        highlights: [{ title: 'Total Rounds', description: `${this.state.round} rounds played.` }],
        endedAt: Date.now(),
      });
      return { ok: true };
    }

    return { ok: false, error: 'Unknown action.' };
  }
}
