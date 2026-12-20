import crypto from 'node:crypto';
import type { BattleshipShip, BattleshipState } from '@chaos/shared';
import { buildRankings, type GameEngine, type GameRuntimeContext } from '../engine';

const SIZE = 8;
const FLEET_SPEC = [
  { id: 'carrier', name: 'Carrier', len: 4 },
  { id: 'cruiser', name: 'Cruiser', len: 3 },
  { id: 'sub', name: 'Submarine', len: 3 },
  { id: 'patrol', name: 'Patrol', len: 2 },
] as const;

function placeRandomFleet(): BattleshipShip[] {
  const occupied = new Set<number>();
  const ships: BattleshipShip[] = [];

  for (const spec of FLEET_SPEC) {
    let placed = false;
    while (!placed) {
      const horiz = crypto.randomInt(0, 2) === 0;
      const r = crypto.randomInt(0, horiz ? SIZE : SIZE - spec.len + 1);
      const c = crypto.randomInt(0, horiz ? SIZE - spec.len + 1 : SIZE);
      const cells: number[] = [];
      for (let i = 0; i < spec.len; i++) {
        cells.push((horiz ? r : r + i) * SIZE + (horiz ? c + i : c));
      }
      if (cells.every((idx) => !occupied.has(idx))) {
        cells.forEach((idx) => occupied.add(idx));
        ships.push({ id: spec.id, name: spec.name, cells, hits: [] });
        placed = true;
      }
    }
  }
  return ships;
}

export class BattleshipEngine implements GameEngine<BattleshipState> {
  readonly gameId = 'battleship' as const;
  private state!: BattleshipState;
  private fleets: Record<string, BattleshipShip[]> = {};

  start(ctx: GameRuntimeContext): BattleshipState {
    const p1 = ctx.players[0]?.id ?? 'p1';
    const p2 = ctx.players[1]?.id ?? p1;
    this.fleets = {
      [p1]: placeRandomFleet(),
      [p2]: placeRandomFleet(),
    };

    this.state = {
      gameId: 'battleship',
      phase: 'playing',
      size: SIZE,
      player1Id: p1,
      player2Id: p2,
      activePlayerId: p1,
      shotsByPlayer: { [p1]: {}, [p2]: {} },
      shipsRemaining: { [p1]: FLEET_SPEC.length, [p2]: FLEET_SPEC.length },
      winnerId: null,
      lastShot: null,
      lastActionText: 'Fleet deployed! Fire your first torpedo!',
    };
    return this.getPublicState();
  }

  getPublicState(): BattleshipState {
    return {
      ...this.state,
      shotsByPlayer: {
        [this.state.player1Id]: { ...(this.state.shotsByPlayer[this.state.player1Id] ?? {}) },
        [this.state.player2Id]: { ...(this.state.shotsByPlayer[this.state.player2Id] ?? {}) },
      },
      shipsRemaining: { ...this.state.shipsRemaining },
      lastShot: this.state.lastShot ? { ...this.state.lastShot } : null,
    };
  }

  handleAction(
    ctx: GameRuntimeContext,
    playerId: string,
    action: string,
    data?: unknown
  ): { ok: boolean; error?: string } {
    if (action !== 'fire') {
      return { ok: false, error: 'Unknown action.' };
    }
    if (this.state.phase !== 'playing') {
      return { ok: false, error: 'Battle is over.' };
    }
    if (playerId !== this.state.activePlayerId) {
      return { ok: false, error: 'Wait for your turn.' };
    }

    const payload = (data ?? {}) as { cell?: number };
    const cell = typeof payload.cell === 'number' ? Math.floor(payload.cell) : -1;
    if (cell < 0 || cell >= SIZE * SIZE) {
      return { ok: false, error: 'Invalid target cell.' };
    }

    const myShots = this.state.shotsByPlayer[playerId] ?? {};
    if (myShots[cell]) {
      return { ok: false, error: 'Already fired there.' };
    }

    const enemyId =
      playerId === this.state.player1Id ? this.state.player2Id : this.state.player1Id;
    const enemyFleet = this.fleets[enemyId] ?? [];
    const hitShip = enemyFleet.find((s) => s.cells.includes(cell));
    const shooterName = ctx.players.find((p) => p.id === playerId)?.nickname ?? 'Captain';

    if (hitShip) {
      hitShip.hits.push(cell);
      const sunk = hitShip.hits.length >= hitShip.cells.length;
      if (sunk) {
        for (const sc of hitShip.cells) myShots[sc] = 'sunk';
        this.state.shipsRemaining[playerId] = Math.max(
          0,
          (this.state.shipsRemaining[playerId] ?? 1) - 1
        );
        ctx.awardScore(playerId, 35);
        this.state.lastShot = { shooterId: playerId, cell, result: 'sunk' };

        if (this.state.shipsRemaining[playerId] === 0) {
          this.state.phase = 'finished';
          this.state.winnerId = playerId;
          this.state.shotsByPlayer[playerId] = myShots;
          ctx.awardScore(playerId, 60);
          this.state.lastActionText = `💥 ${shooterName} sank the entire fleet!`;
          ctx.broadcastState(this.getPublicState());
          ctx.finishGame({
            gameId: 'battleship',
            gameName: 'Battleship',
            rankings: buildRankings(ctx.players, 'Fleet Admiral'),
            highlights: [{ title: 'Naval Victory', description: `${shooterName} sank all 4 ships!` }],
            endedAt: Date.now(),
          });
          return { ok: true };
        }
        this.state.lastActionText = `🔥 ${shooterName} SUNK the ${hitShip.name}! Bonus shot!`;
      } else {
        myShots[cell] = 'hit';
        ctx.awardScore(playerId, 15);
        this.state.lastShot = { shooterId: playerId, cell, result: 'hit' };
        this.state.lastActionText = `🎯 Direct HIT by ${shooterName}! Fire again!`;
      }
      this.state.shotsByPlayer[playerId] = myShots;
      ctx.broadcastState(this.getPublicState());
      return { ok: true };
    }

    myShots[cell] = 'miss';
    this.state.shotsByPlayer[playerId] = myShots;
    this.state.lastShot = { shooterId: playerId, cell, result: 'miss' };
    this.state.activePlayerId = enemyId;
    const nextName = ctx.players.find((p) => p.id === enemyId)?.nickname ?? 'Enemy';
    this.state.lastActionText = `Splash — ${shooterName} missed. ${nextName}'s turn!`;
    ctx.broadcastState(this.getPublicState());
    return { ok: true };
  }
}
