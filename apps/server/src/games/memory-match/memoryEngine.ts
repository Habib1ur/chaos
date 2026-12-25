import crypto from 'node:crypto';
import { MEMORY_DECK_THEMES, type MemoryCardView, type MemoryMatchState } from '@chaos/shared';
import { buildRankings, type GameEngine, type GameRuntimeContext } from '../engine';

const PLAYER_COLORS = ['#FF6548', '#8354F5', '#C5F36A', '#38BDF8'];

function shuffle<T>(arr: T[]): T[] {
  const out = [...arr];
  for (let i = out.length - 1; i > 0; i--) {
    const j = crypto.randomInt(0, i + 1);
    const tmp = out[i]!;
    out[i] = out[j]!;
    out[j] = tmp;
  }
  return out;
}

export class MemoryMatchEngine implements GameEngine<MemoryMatchState> {
  readonly gameId = 'memory-match' as const;
  private state!: MemoryMatchState;
  private deck: string[] = [];
  private matchedBy: Array<string | null> = [];
  private mismatchTimer: ReturnType<typeof setTimeout> | null = null;

  start(ctx: GameRuntimeContext): MemoryMatchState {
    const turnOrder = ctx.players.slice(0, 4).map((p) => p.id);
    const playerColors: Record<string, string> = {};
    const pairCounts: Record<string, number> = {};
    turnOrder.forEach((id, i) => {
      playerColors[id] = PLAYER_COLORS[i % PLAYER_COLORS.length]!;
      pairCounts[id] = 0;
    });

    const settings = ctx.settings.memorySettings;
    const gridSize = settings?.gridSize ?? '4x4';
    const pairCount = gridSize === '6x6' ? 18 : gridSize === '4x6' ? 12 : 8;
    const gridCols = gridSize === '6x6' ? 6 : 4;

    const chosenTheme =
      (settings?.themeId && settings.themeId !== 'random'
        ? MEMORY_DECK_THEMES.find((t) => t.id === settings.themeId)
        : undefined) ??
      MEMORY_DECK_THEMES[crypto.randomInt(0, MEMORY_DECK_THEMES.length)]!;

    const pool = [...chosenTheme.symbols];
    if (pool.length < pairCount) {
      const used = new Set(pool);
      for (const other of MEMORY_DECK_THEMES) {
        for (const sym of other.symbols) {
          if (!used.has(sym)) {
            pool.push(sym);
            used.add(sym);
            if (pool.length >= pairCount) break;
          }
        }
        if (pool.length >= pairCount) break;
      }
    }

    const pickedSymbols = shuffle(pool).slice(0, pairCount);
    this.deck = shuffle([...pickedSymbols, ...pickedSymbols]);
    this.matchedBy = Array<null>(this.deck.length).fill(null);

    if (this.mismatchTimer) {
      clearTimeout(this.mismatchTimer);
      this.mismatchTimer = null;
    }

    const firstId = turnOrder[0] ?? 'p1';
    const firstName = ctx.players.find((p) => p.id === firstId)?.nickname ?? 'Player';

    this.state = {
      gameId: 'memory-match',
      phase: 'playing',
      themeId: chosenTheme.id,
      themeName: chosenTheme.name,
      themeAccent: chosenTheme.accent,
      themeBackIcon: chosenTheme.backIcon,
      gridCols,
      turnOrder,
      activePlayerId: firstId,
      playerColors,
      cards: this.buildCardViews([]),
      flippedIndices: [],
      pairCounts,
      winnerId: null,
      lastActionText: `${firstName}'s turn! Flip 2 cards.`,
    };
    return this.getPublicState();
  }

  private buildCardViews(flippedIndices: number[]): MemoryCardView[] {
    const flippedSet = new Set(flippedIndices);
    return this.deck.map((sym, index) => {
      const owner = this.matchedBy[index] ?? null;
      const isFlipped = flippedSet.has(index) || owner !== null;
      return {
        index,
        symbol: isFlipped ? sym : null,
        matchedBy: owner,
        isFlipped,
      };
    });
  }

  cleanup(): void {
    if (this.mismatchTimer) {
      clearTimeout(this.mismatchTimer);
      this.mismatchTimer = null;
    }
  }

  getPublicState(): MemoryMatchState {
    return {
      ...this.state,
      turnOrder: [...this.state.turnOrder],
      playerColors: { ...this.state.playerColors },
      pairCounts: { ...this.state.pairCounts },
      flippedIndices: [...this.state.flippedIndices],
      cards: this.buildCardViews(this.state.flippedIndices),
    };
  }

  handleAction(
    ctx: GameRuntimeContext,
    playerId: string,
    action: string,
    data?: unknown
  ): { ok: boolean; error?: string } {
    if (action !== 'flip') {
      return { ok: false, error: 'Unknown action.' };
    }
    if (this.state.phase !== 'playing') {
      return { ok: false, error: 'Wait for cards to flip back.' };
    }
    if (playerId !== this.state.activePlayerId) {
      return { ok: false, error: 'It is not your turn.' };
    }

    const payload = (data ?? {}) as { index?: number };
    const idx = typeof payload.index === 'number' ? Math.floor(payload.index) : -1;
    if (idx < 0 || idx >= this.deck.length) {
      return { ok: false, error: 'Invalid card.' };
    }
    if (this.matchedBy[idx] !== null || this.state.flippedIndices.includes(idx)) {
      return { ok: false, error: 'Card already flipped.' };
    }

    this.state.flippedIndices.push(idx);
    const moverName = ctx.players.find((p) => p.id === playerId)?.nickname ?? 'Player';

    if (this.state.flippedIndices.length < 2) {
      this.state.lastActionText = `${moverName} flipped a card — pick one more!`;
      ctx.broadcastState(this.getPublicState());
      return { ok: true };
    }

    const [a, b] = this.state.flippedIndices as [number, number];
    const match = this.deck[a] === this.deck[b];

    if (match) {
      this.matchedBy[a] = playerId;
      this.matchedBy[b] = playerId;
      this.state.flippedIndices = [];
      this.state.pairCounts[playerId] = (this.state.pairCounts[playerId] ?? 0) + 1;
      ctx.awardScore(playerId, 20);

      const allMatched = this.matchedBy.every((m) => m !== null);
      if (allMatched) {
        const sorted = Object.entries(this.state.pairCounts).sort((x, y) => y[1] - x[1]);
        const winId = sorted[0]?.[0] ?? playerId;
        const winPairs = sorted[0]?.[1] ?? 0;
        const winName = ctx.players.find((p) => p.id === winId)?.nickname ?? 'Player';
        this.state.phase = 'finished';
        this.state.winnerId = winId;
        this.state.lastActionText = `🏆 ${winName} wins with ${winPairs} pairs!`;
        ctx.broadcastState(this.getPublicState());
        ctx.finishGame({
          gameId: 'memory-match',
          gameName: 'Memory Match',
          rankings: buildRankings(ctx.players, 'Sharp Mind'),
          highlights: [
            {
              title: 'Memory Champion',
              description: `${winName} matched ${winPairs} pairs!`,
            },
          ],
          endedAt: Date.now(),
        });
        return { ok: true };
      }

      this.state.lastActionText = `✨ Match! ${moverName} goes again!`;
      ctx.broadcastState(this.getPublicState());
      return { ok: true };
    }

    // Mismatch: show both briefly, then flip back and advance turn
    this.state.phase = 'mismatch';
    this.state.lastActionText = `No match — ${moverName}'s turn ends.`;
    ctx.broadcastState(this.getPublicState());

    this.mismatchTimer = setTimeout(() => {
      this.mismatchTimer = null;
      if (this.state.phase !== 'mismatch') return;
      this.state.flippedIndices = [];
      this.state.phase = 'playing';
      const curIdx = this.state.turnOrder.indexOf(this.state.activePlayerId);
      const nextId = this.state.turnOrder[(curIdx + 1) % this.state.turnOrder.length]!;
      this.state.activePlayerId = nextId;
      const nextName = ctx.players.find((p) => p.id === nextId)?.nickname ?? 'Player';
      this.state.lastActionText = `${nextName}'s turn! Flip 2 cards.`;
      ctx.broadcastState(this.getPublicState());
    }, 1050);

    return { ok: true };
  }
}
