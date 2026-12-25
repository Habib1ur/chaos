import type { TicTacToeState } from '@chaos/shared';
import { buildRankings, type GameEngine, type GameRuntimeContext } from '../engine';

const WIN_LINES: ReadonlyArray<[number, number, number]> = [
  [0, 1, 2],
  [3, 4, 5],
  [6, 7, 8],
  [0, 3, 6],
  [1, 4, 7],
  [2, 5, 8],
  [0, 4, 8],
  [2, 4, 6],
];

export function findTicTacToeWinner(
  board: Array<'X' | 'O' | null>
): { symbol: 'X' | 'O'; line: number[] } | null {
  for (const [a, b, c] of WIN_LINES) {
    const val = board[a];
    if (val && val === board[b] && val === board[c]) {
      return { symbol: val, line: [a, b, c] };
    }
  }
  return null;
}

export class TicTacToeEngine implements GameEngine<TicTacToeState> {
  readonly gameId = 'tic-tac-toe' as const;
  private state!: TicTacToeState;

  start(ctx: GameRuntimeContext): TicTacToeState {
    const ids = ctx.players.map((p) => p.id);
    const pX = ids[0] ?? 'p1';
    const pO = ids[1] ?? pX;
    const wins: Record<string, number> = {};
    for (const p of ctx.players) wins[p.id] = 0;

    this.state = {
      gameId: 'tic-tac-toe',
      phase: 'playing',
      board: Array<null>(9).fill(null),
      playerXId: pX,
      playerOId: pO,
      currentTurnPlayerId: pX,
      round: 1,
      targetWins: Math.max(1, Math.min(5, Math.ceil(ctx.settings.rounds / 2))),
      wins,
      draws: 0,
      winnerId: null,
      isDraw: false,
      winningLine: null,
      lastMoveIndex: null,
      queuePlayerIds: ids.slice(2),
      lastActionText: 'Match started! X moves first.',
    };
    return this.getPublicState();
  }

  getPublicState(): TicTacToeState {
    return {
      ...this.state,
      board: [...this.state.board],
      wins: { ...this.state.wins },
      winningLine: this.state.winningLine ? [...this.state.winningLine] : null,
      queuePlayerIds: [...this.state.queuePlayerIds],
    };
  }

  handleAction(
    ctx: GameRuntimeContext,
    playerId: string,
    action: string,
    data?: unknown
  ): { ok: boolean; error?: string } {
    const payload = (data ?? {}) as { index?: number };

    if (action === 'move') {
      if (this.state.phase !== 'playing') {
        return { ok: false, error: 'Round is not active.' };
      }
      if (playerId !== this.state.currentTurnPlayerId) {
        return { ok: false, error: 'It is not your turn.' };
      }
      const idx = typeof payload.index === 'number' ? Math.floor(payload.index) : -1;
      if (idx < 0 || idx > 8) {
        return { ok: false, error: 'Invalid square.' };
      }
      if (this.state.board[idx] !== null) {
        return { ok: false, error: 'Square already taken.' };
      }

      const symbol: 'X' | 'O' = playerId === this.state.playerXId ? 'X' : 'O';
      this.state.board[idx] = symbol;
      this.state.lastMoveIndex = idx;

      const win = findTicTacToeWinner(this.state.board);
      if (win) {
        const winnerId = win.symbol === 'X' ? this.state.playerXId : this.state.playerOId;
        const winnerName = ctx.players.find((p) => p.id === winnerId)?.nickname ?? win.symbol;
        this.state.winnerId = winnerId;
        this.state.isDraw = false;
        this.state.winningLine = win.line;
        this.state.wins[winnerId] = (this.state.wins[winnerId] ?? 0) + 1;
        ctx.awardScore(winnerId, 25);

        if (this.state.wins[winnerId] >= this.state.targetWins) {
          this.state.phase = 'finished';
          this.state.lastActionText = `🏆 ${winnerName} wins the match (${this.state.wins[winnerId]} wins)!`;
          ctx.broadcastState(this.getPublicState());
          ctx.finishGame({
            gameId: 'tic-tac-toe',
            gameName: 'Tic Tac Toe',
            rankings: buildRankings(ctx.players, 'Grid Master'),
            highlights: [
              {
                title: 'Match Champion',
                description: `${winnerName} reached ${this.state.wins[winnerId]} wins!`,
              },
              {
                title: 'Total Rounds',
                description: `${this.state.round} rounds played · ${this.state.draws} draws`,
              },
            ],
            endedAt: Date.now(),
          });
          return { ok: true };
        }

        this.state.phase = 'round-over';
        this.state.lastActionText = `${winnerName} (${win.symbol}) wins round ${this.state.round}!`;
        ctx.broadcastState(this.getPublicState());
        return { ok: true };
      }

      const isDraw = this.state.board.every((cell) => cell !== null);
      if (isDraw) {
        this.state.phase = 'round-over';
        this.state.winnerId = null;
        this.state.isDraw = true;
        this.state.winningLine = null;
        this.state.draws += 1;
        this.state.lastActionText = `Round ${this.state.round} ended in a draw!`;
        ctx.broadcastState(this.getPublicState());
        return { ok: true };
      }

      this.state.currentTurnPlayerId =
        playerId === this.state.playerXId ? this.state.playerOId : this.state.playerXId;
      const nextName =
        ctx.players.find((p) => p.id === this.state.currentTurnPlayerId)?.nickname ?? 'Player';
      const nextSym = this.state.currentTurnPlayerId === this.state.playerXId ? 'X' : 'O';
      this.state.lastActionText = `${nextName}'s turn (${nextSym})`;
      ctx.broadcastState(this.getPublicState());
      return { ok: true };
    }

    if (action === 'next-round') {
      if (this.state.phase !== 'round-over') {
        return { ok: false, error: 'Cannot start next round right now.' };
      }
      const actor = ctx.players.find((p) => p.id === playerId);
      if (
        !actor?.isHost &&
        playerId !== this.state.playerXId &&
        playerId !== this.state.playerOId
      ) {
        return { ok: false, error: 'Only active players or the host can start the next round.' };
      }

      // If 3+ players, rotate the loser (or O on draw) to the back of the queue!
      if (this.state.queuePlayerIds.length > 0) {
        const nextChallenger = this.state.queuePlayerIds.shift()!;
        if (this.state.winnerId === this.state.playerXId) {
          this.state.queuePlayerIds.push(this.state.playerOId);
          this.state.playerOId = nextChallenger;
        } else {
          this.state.queuePlayerIds.push(this.state.playerXId);
          this.state.playerXId = nextChallenger;
        }
      } else {
        // 2-player match: swap X and O so both go first fairly
        const prevX = this.state.playerXId;
        this.state.playerXId = this.state.playerOId;
        this.state.playerOId = prevX;
      }

      this.state.round += 1;
      this.state.phase = 'playing';
      this.state.board = Array<null>(9).fill(null);
      this.state.currentTurnPlayerId = this.state.playerXId;
      this.state.winnerId = null;
      this.state.isDraw = false;
      this.state.winningLine = null;
      this.state.lastMoveIndex = null;
      const starter =
        ctx.players.find((p) => p.id === this.state.playerXId)?.nickname ?? 'X';
      this.state.lastActionText = `Round ${this.state.round}! ${starter} (X) starts.`;
      ctx.broadcastState(this.getPublicState());
      return { ok: true };
    }

    return { ok: false, error: 'Unknown action.' };
  }
}
