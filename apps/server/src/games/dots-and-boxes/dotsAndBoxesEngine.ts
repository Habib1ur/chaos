import type { DotsAndBoxesState } from '@chaos/shared';
import { buildRankings, type GameEngine, type GameRuntimeContext } from '../engine';

const PLAYER_COLORS = ['#FF6548', '#8354F5', '#C5F36A', '#38BDF8'] as const;

export function countBoxSides(
  gridSize: number,
  hLines: Array<string | null>,
  vLines: Array<string | null>,
  r: number,
  c: number
): number {
  let count = 0;
  if (hLines[r * gridSize + c]) count++; // top
  if (hLines[(r + 1) * gridSize + c]) count++; // bottom
  if (vLines[r * (gridSize + 1) + c]) count++; // left
  if (vLines[r * (gridSize + 1) + c + 1]) count++; // right
  return count;
}

export function getAdjacentBoxes(
  gridSize: number,
  kind: 'h' | 'v',
  index: number
): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  if (kind === 'h') {
    const r = Math.floor(index / gridSize);
    const c = index % gridSize;
    if (r > 0) out.push([r - 1, c]);
    if (r < gridSize) out.push([r, c]);
  } else {
    const stride = gridSize + 1;
    const r = Math.floor(index / stride);
    const c = index % stride;
    if (c > 0) out.push([r, c - 1]);
    if (c < gridSize) out.push([r, c]);
  }
  return out;
}

export class DotsAndBoxesEngine implements GameEngine<DotsAndBoxesState> {
  readonly gameId = 'dots-and-boxes' as const;
  private state!: DotsAndBoxesState;

  start(ctx: GameRuntimeContext): DotsAndBoxesState {
    const gridSize = 4; // 5x5 dots, 16 boxes
    const turnOrder = ctx.players.slice(0, 4).map((p) => p.id);
    const playerColors: Record<string, string> = {};
    const boxCounts: Record<string, number> = {};
    turnOrder.forEach((id, i) => {
      playerColors[id] = PLAYER_COLORS[i % PLAYER_COLORS.length]!;
      boxCounts[id] = 0;
    });

    this.state = {
      gameId: 'dots-and-boxes',
      phase: 'playing',
      gridSize,
      turnOrder,
      activePlayerId: turnOrder[0] ?? 'p1',
      playerColors,
      hLines: Array<string | null>((gridSize + 1) * gridSize).fill(null),
      vLines: Array<string | null>(gridSize * (gridSize + 1)).fill(null),
      boxes: Array<string | null>(gridSize * gridSize).fill(null),
      boxCounts,
      lastMove: null,
      lastActionText: 'Connect two dots to start claiming boxes!',
    };
    return this.getPublicState();
  }

  getPublicState(): DotsAndBoxesState {
    return {
      ...this.state,
      turnOrder: [...this.state.turnOrder],
      playerColors: { ...this.state.playerColors },
      hLines: [...this.state.hLines],
      vLines: [...this.state.vLines],
      boxes: [...this.state.boxes],
      boxCounts: { ...this.state.boxCounts },
      lastMove: this.state.lastMove ? { ...this.state.lastMove } : null,
    };
  }

  handleAction(
    ctx: GameRuntimeContext,
    playerId: string,
    action: string,
    data?: unknown
  ): { ok: boolean; error?: string } {
    if (action !== 'draw-line') {
      return { ok: false, error: 'Unknown action.' };
    }
    if (this.state.phase !== 'playing') {
      return { ok: false, error: 'Game has already ended.' };
    }
    if (playerId !== this.state.activePlayerId) {
      return { ok: false, error: 'It is not your turn.' };
    }

    const payload = (data ?? {}) as { kind?: 'h' | 'v'; index?: number };
    const kind = payload.kind;
    const index = typeof payload.index === 'number' ? Math.floor(payload.index) : -1;
    if (kind !== 'h' && kind !== 'v') {
      return { ok: false, error: 'Invalid line type.' };
    }

    const arr = kind === 'h' ? this.state.hLines : this.state.vLines;
    if (index < 0 || index >= arr.length) {
      return { ok: false, error: 'Invalid line index.' };
    }
    if (arr[index] !== null) {
      return { ok: false, error: 'That line is already claimed.' };
    }

    arr[index] = playerId;
    this.state.lastMove = { kind, index, playerId };

    // Check if any adjacent box was just completed
    const adj = getAdjacentBoxes(this.state.gridSize, kind, index);
    let completed = 0;
    for (const [r, c] of adj) {
      const boxIdx = r * this.state.gridSize + c;
      if (this.state.boxes[boxIdx] !== null) continue;
      if (countBoxSides(this.state.gridSize, this.state.hLines, this.state.vLines, r, c) === 4) {
        this.state.boxes[boxIdx] = playerId;
        this.state.boxCounts[playerId] = (this.state.boxCounts[playerId] ?? 0) + 1;
        ctx.awardScore(playerId, 15);
        completed += 1;
      }
    }

    const meName = ctx.players.find((p) => p.id === playerId)?.nickname ?? 'Player';
    const allFilled = this.state.boxes.every((b) => b !== null);

    if (allFilled) {
      this.state.phase = 'finished';
      const sorted = [...this.state.turnOrder].sort(
        (a, b) => (this.state.boxCounts[b] ?? 0) - (this.state.boxCounts[a] ?? 0)
      );
      const topId = sorted[0];
      const topName = ctx.players.find((p) => p.id === topId)?.nickname ?? 'Winner';
      const topBoxes = topId ? (this.state.boxCounts[topId] ?? 0) : 0;
      this.state.lastActionText = `🏆 ${topName} wins with ${topBoxes} boxes!`;
      ctx.broadcastState(this.getPublicState());
      ctx.finishGame({
        gameId: 'dots-and-boxes',
        gameName: 'Dots & Boxes',
        rankings: buildRankings(ctx.players, 'Territory Boss'),
        highlights: [
          {
            title: 'Most Territory',
            description: `${topName} claimed ${topBoxes} of ${this.state.boxes.length} boxes!`,
          },
        ],
        endedAt: Date.now(),
      });
      return { ok: true };
    }

    if (completed > 0) {
      this.state.lastActionText = `${meName} claimed ${completed} box${completed > 1 ? 'es' : ''}! Bonus turn!`;
    } else {
      const idx = this.state.turnOrder.indexOf(playerId);
      const nextId = this.state.turnOrder[(idx + 1) % this.state.turnOrder.length]!;
      this.state.activePlayerId = nextId;
      const nextName = ctx.players.find((p) => p.id === nextId)?.nickname ?? 'Player';
      this.state.lastActionText = `${nextName}'s turn`;
    }

    ctx.broadcastState(this.getPublicState());
    return { ok: true };
  }
}
