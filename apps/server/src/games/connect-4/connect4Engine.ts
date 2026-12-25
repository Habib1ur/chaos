import type { Connect4State } from '@chaos/shared';
import { buildRankings, type GameEngine, type GameRuntimeContext } from '../engine';

const ROWS = 6;
const COLS = 7;

export function findConnect4Winner(
  board: Array<1 | 2 | null>
): { player: 1 | 2; cells: number[] } | null {
  const dirs = [
    [0, 1],
    [1, 0],
    [1, 1],
    [1, -1],
  ];
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const val = board[r * COLS + c];
      if (!val) continue;
      for (const [dr, dc] of dirs) {
        const cells = [r * COLS + c];
        for (let k = 1; k < 4; k++) {
          const nr = r + dr * k;
          const nc = c + dc * k;
          if (nr < 0 || nr >= ROWS || nc < 0 || nc >= COLS) break;
          if (board[nr * COLS + nc] !== val) break;
          cells.push(nr * COLS + nc);
        }
        if (cells.length === 4) {
          return { player: val, cells };
        }
      }
    }
  }
  return null;
}

export function findDropRow(board: Array<1 | 2 | null>, col: number): number {
  for (let r = ROWS - 1; r >= 0; r--) {
    if (board[r * COLS + col] === null) return r;
  }
  return -1;
}

export class Connect4Engine implements GameEngine<Connect4State> {
  readonly gameId = 'connect-4' as const;
  private state!: Connect4State;

  start(ctx: GameRuntimeContext): Connect4State {
    const ids = ctx.players.map((p) => p.id);
    const p1 = ids[0] ?? 'p1';
    const p2 = ids[1] ?? p1;
    const wins: Record<string, number> = {};
    for (const p of ctx.players) wins[p.id] = 0;

    this.state = {
      gameId: 'connect-4',
      phase: 'playing',
      rows: ROWS,
      cols: COLS,
      board: Array<null>(ROWS * COLS).fill(null),
      player1Id: p1,
      player2Id: p2,
      currentTurnPlayerId: p1,
      round: 1,
      targetWins: 3,
      wins,
      draws: 0,
      winnerId: null,
      isDraw: false,
      winningCells: null,
      lastMoveIndex: null,
      queuePlayerIds: ids.slice(2),
      lastActionText: 'Drop your disc! First to 4 in a row wins.',
    };
    return this.getPublicState();
  }

  getPublicState(): Connect4State {
    return {
      ...this.state,
      board: [...this.state.board],
      wins: { ...this.state.wins },
      winningCells: this.state.winningCells ? [...this.state.winningCells] : null,
      queuePlayerIds: [...this.state.queuePlayerIds],
    };
  }

  handleAction(
    ctx: GameRuntimeContext,
    playerId: string,
    action: string,
    data?: unknown
  ): { ok: boolean; error?: string } {
    if (action === 'drop') {
      if (this.state.phase !== 'playing') {
        return { ok: false, error: 'Round is not active.' };
      }
      if (playerId !== this.state.currentTurnPlayerId) {
        return { ok: false, error: 'It is not your turn.' };
      }
      const payload = (data ?? {}) as { col?: number };
      const col = typeof payload.col === 'number' ? Math.floor(payload.col) : -1;
      if (col < 0 || col >= COLS) {
        return { ok: false, error: 'Invalid column.' };
      }
      const row = findDropRow(this.state.board, col);
      if (row === -1) {
        return { ok: false, error: 'Column is full.' };
      }
      const idx = row * COLS + col;
      const mark: 1 | 2 = playerId === this.state.player1Id ? 1 : 2;
      this.state.board[idx] = mark;
      this.state.lastMoveIndex = idx;

      const win = findConnect4Winner(this.state.board);
      if (win) {
        const winnerId = win.player === 1 ? this.state.player1Id : this.state.player2Id;
        const winName = ctx.players.find((p) => p.id === winnerId)?.nickname ?? 'Player';
        this.state.winnerId = winnerId;
        this.state.winningCells = win.cells;
        this.state.wins[winnerId] = (this.state.wins[winnerId] ?? 0) + 1;
        ctx.awardScore(winnerId, 30);

        if (this.state.wins[winnerId] >= this.state.targetWins) {
          this.state.phase = 'finished';
          this.state.lastActionText = `🏆 ${winName} wins the match!`;
          ctx.broadcastState(this.getPublicState());
          ctx.finishGame({
            gameId: 'connect-4',
            gameName: 'Connect 4',
            rankings: buildRankings(ctx.players, 'Grid Tactician'),
            highlights: [{ title: 'Match Champion', description: `${winName} reached ${this.state.wins[winnerId]} wins!` }],
            endedAt: Date.now(),
          });
          return { ok: true };
        }
        this.state.phase = 'round-over';
        this.state.lastActionText = `${winName} wins round ${this.state.round}!`;
        ctx.broadcastState(this.getPublicState());
        return { ok: true };
      }

      if (this.state.board.every((cell) => cell !== null)) {
        this.state.phase = 'round-over';
        this.state.isDraw = true;
        this.state.draws += 1;
        this.state.lastActionText = `Round ${this.state.round} ended in a draw!`;
        ctx.broadcastState(this.getPublicState());
        return { ok: true };
      }

      const nextId =
        playerId === this.state.player1Id ? this.state.player2Id : this.state.player1Id;
      this.state.currentTurnPlayerId = nextId;
      const nextName = ctx.players.find((p) => p.id === nextId)?.nickname ?? 'Player';
      this.state.lastActionText = `${nextName}'s turn!`;
      ctx.broadcastState(this.getPublicState());
      return { ok: true };
    }

    if (action === 'next-round') {
      if (this.state.phase !== 'round-over') {
        return { ok: false, error: 'Round is still active.' };
      }
      const actor = ctx.players.find((p) => p.id === playerId);
      if (
        !actor?.isHost &&
        playerId !== this.state.player1Id &&
        playerId !== this.state.player2Id
      ) {
        return { ok: false, error: 'Only active players or the host can start the next round.' };
      }
      if (this.state.queuePlayerIds.length > 0 && this.state.winnerId) {
        const challenger = this.state.queuePlayerIds.shift()!;
        const loser =
          this.state.winnerId === this.state.player1Id
            ? this.state.player2Id
            : this.state.player1Id;
        this.state.queuePlayerIds.push(loser);
        this.state.player1Id = this.state.winnerId;
        this.state.player2Id = challenger;
      } else {
        const prev = this.state.player1Id;
        this.state.player1Id = this.state.player2Id;
        this.state.player2Id = prev;
      }
      this.state.round += 1;
      this.state.phase = 'playing';
      this.state.board = Array<null>(ROWS * COLS).fill(null);
      this.state.currentTurnPlayerId = this.state.player1Id;
      this.state.winnerId = null;
      this.state.isDraw = false;
      this.state.winningCells = null;
      this.state.lastMoveIndex = null;
      const starter = ctx.players.find((p) => p.id === this.state.player1Id)?.nickname ?? 'P1';
      this.state.lastActionText = `Round ${this.state.round}! ${starter} moves first.`;
      ctx.broadcastState(this.getPublicState());
      return { ok: true };
    }

    return { ok: false, error: 'Unknown action.' };
  }
}
