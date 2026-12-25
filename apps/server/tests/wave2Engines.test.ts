import { describe, expect, it } from 'vitest';
import {
  updateRoomSettingsSchema,
  type PlayerInfo,
  type RoomSettings,
} from '@chaos/shared';
import { ImposterEngine } from '../src/games/imposter/imposterEngine';
import { DoodlEngine } from '../src/games/doodl/doodlEngine';
import { CheckersEngine } from '../src/games/checkers/checkersEngine';
import { MemoryMatchEngine } from '../src/games/memory-match/memoryEngine';
import { TicTacToeEngine } from '../src/games/tic-tac-toe/ticTacToeEngine';
import { PartyGamesEngine } from '../src/games/party-games/partyGamesEngine';
import type { GameRuntimeContext } from '../src/games/engine';

function makePlayers(count: number): PlayerInfo[] {
  return Array.from({ length: count }, (_, i) => ({
    id: `p${i + 1}`,
    sessionId: `s${i + 1}`,
    nickname: `Player${i + 1}`,
    avatarId: `av${i + 1}`,
    isHost: i === 0,
    isReady: true,
    isGuest: true,
    presence: 'online' as const,
    score: 0,
    joinedAt: Date.now(),
  }));
}

function makeSettings(overrides: Partial<RoomSettings> = {}): RoomSettings {
  return {
    visibility: 'private',
    maxPlayers: 12,
    hasPassword: false,
    isLocked: false,
    allowGuestJoin: true,
    allowPlayerSubmissions: true,
    requireHostApproval: false,
    allowAnonymousSubmissions: true,
    allowSkip: true,
    maxSkips: 2,
    enableScoring: true,
    enableChat: true,
    intensity: 'medium',
    categories: ['funny'],
    rounds: 5,
    timerSeconds: 30,
    anonymousMessagesPerPlayer: 1,
    anonymousMode: 'classic',
    revealAuthorsInAnonymous: true,
    noConsecutiveKing: false,
    ...overrides,
  };
}

function makeCtx(players: PlayerInfo[], settings = makeSettings()): GameRuntimeContext {
  return {
    roomId: 'room-test',
    roomCode: 'TEST01',
    settings,
    players,
    awardScore: (id, delta) => {
      const p = players.find((x) => x.id === id);
      if (p) p.score += delta;
    },
    sendPrivateToPlayer: () => {},
    broadcastState: () => {},
    finishGame: () => {},
  };
}

describe('Wave 2 Game Engine & Schema Fixes', () => {
  it('updateRoomSettingsSchema preserves memorySettings and chessTimeControlSec', () => {
    const parsed = updateRoomSettingsSchema.safeParse({
      memorySettings: { gridSize: '6x6', themeId: 'space' },
      chessTimeControlSec: 180,
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.memorySettings).toEqual({ gridSize: '6x6', themeId: 'space' });
      expect(parsed.data.chessTimeControlSec).toBe(180);
    }
  });

  it('ImposterEngine never leaks secretWord to non-participants / late joiners', () => {
    const players = makePlayers(4);
    const engine = new ImposterEngine([]);
    engine.start(makeCtx(players));
    const outsider = engine.getPrivateState('late-joiner');
    expect(outsider.secretWord).toBeNull();
    expect(outsider.isEliminated).toBe(true);
  });

  it('DoodlEngine caps stroke points and rejects invalid coordinates', () => {
    const players = makePlayers(2);
    const engine = new DoodlEngine();
    const ctx = makeCtx(players);
    engine.start(ctx);
    const drawerId = engine.getPublicState().currentDrawerId!;
    const priv = engine.getPrivateState(drawerId);
    engine.handleAction(ctx, drawerId, 'select-word', { word: priv.wordOptions[0] });

    const stroke = engine.startStroke(drawerId, {
      id: 'st-1',
      tool: 'pencil',
      color: '#000000',
      size: 4,
      point: { x: 0.5, y: 0.5 },
    });
    expect(stroke).not.toBeNull();
    expect(engine.appendPoint(drawerId, 'st-1', { x: Number.NaN, y: 0.5 })).toBe(false);
    expect(engine.appendPoint(drawerId, 'st-1', { x: 99, y: 0.5 })).toBe(false);

    let accepted = 1;
    for (let i = 0; i < 700; i++) {
      if (engine.appendPoint(drawerId, 'st-1', { x: 0.2, y: 0.3 })) accepted++;
    }
    expect(accepted).toBeLessThanOrEqual(600);
    expect(engine.isCurrentDrawer(drawerId)).toBe(true);
    expect(engine.isCurrentDrawer('other-player')).toBe(false);
    engine.cleanup();
  });

  it('DoodlEngine does not skip the next player when the current drawer leaves', () => {
    const players = makePlayers(3);
    const engine = new DoodlEngine();
    const ctx = makeCtx(players);
    engine.start(ctx);
    const order = engine.getPublicState().turnOrder;
    const first = order[0]!;
    const second = order[1]!;

    ctx.players = players.filter((p) => p.id !== first);
    engine.onPlayerLeave(ctx, first);
    // Advance turn immediately (mimicking the 4.5s round-end timer)
    (engine as unknown as { advanceTurnOrFinish: (c: GameRuntimeContext) => void }).advanceTurnOrFinish(ctx);
    expect(engine.getPublicState().currentDrawerId).toBe(second);
    engine.cleanup();
  });

  it('CheckersEngine enforces host-only finish and supports multi-jump continuation', () => {
    const players = makePlayers(2);
    const engine = new CheckersEngine();
    const ctx = makeCtx(players);
    engine.start(ctx);
    expect(engine.handleAction(ctx, 'p2', 'finish').ok).toBe(false);
    expect(engine.handleAction(ctx, 'p1', 'finish').ok).toBe(true);

    // Setup a forced double-jump board for red piece at sq 40 (r=5,c=0) -> 26 (capture 33) -> 12 (capture 19)
    const engine2 = new CheckersEngine();
    engine2.start(ctx);
    const b = Array<null | 'r' | 'b' | 'R' | 'B'>(64).fill(null);
    b[40] = 'r';
    b[33] = 'b';
    b[19] = 'b';
    (engine2 as unknown as { state: { board: typeof b; legalMoves: unknown[]; turn: string; currentTurnPlayerId: string } }).state.board = b;
    (engine2 as unknown as { state: { legalMoves: unknown[] } }).state.legalMoves = [
      { from: 40, to: 26, captureIndex: 33 },
    ];
    const moveRes = engine2.handleAction(ctx, 'p1', 'move', { from: 40, to: 26 });
    expect(moveRes.ok).toBe(true);
    const after = engine2.getPublicState();
    expect(after.currentTurnPlayerId).toBe('p1');
    expect(after.legalMoves).toEqual([{ from: 26, to: 12, captureIndex: 19 }]);
  });

  it('MemoryMatchEngine exposes cleanup() and TicTacToeEngine computes targetWins from rounds', () => {
    const players = makePlayers(2);
    const mem = new MemoryMatchEngine();
    mem.start(makeCtx(players));
    expect(() => mem.cleanup()).not.toThrow();

    const ttt = new TicTacToeEngine();
    const state = ttt.start(makeCtx(players, makeSettings({ rounds: 10 })));
    expect(state.targetWins).toBe(5);
    const stateShort = ttt.start(makeCtx(players, makeSettings({ rounds: 2 })));
    expect(stateShort.targetWins).toBe(1);
  });

  it('PartyGamesEngine restricts custom-polls and random-wheel submissions to host', () => {
    const players = makePlayers(2);
    const ctx = makeCtx(players);

    const poll = new PartyGamesEngine('custom-polls');
    poll.start(ctx);
    expect(
      poll.handleSubmit(ctx, 'p2', { question: 'Best pizza?', options: ['Pep', 'Cheese'] }).ok
    ).toBe(false);
    expect(
      poll.handleSubmit(ctx, 'p1', { question: 'Best pizza?', options: ['Pep', 'Cheese'] }).ok
    ).toBe(true);

    const wheel = new PartyGamesEngine('random-wheel');
    wheel.start(ctx);
    expect(wheel.handleSubmit(ctx, 'p2', { items: ['A', 'B'] }).ok).toBe(false);
    expect(wheel.handleSubmit(ctx, 'p1', { items: ['A', 'B'] }).ok).toBe(true);
  });
});
