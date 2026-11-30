import crypto from 'node:crypto';
import { describe, expect, it, vi, afterEach } from 'vitest';
import { LudoEngine, getGlobalTrackIndex } from '../src/games/ludo/ludoEngine';
import type { GameRuntimeContext } from '../src/games/engine';
import type { PlayerInfo, RoomSettings } from '@chaos/shared';

function makeContext(playerCount = 2): { ctx: GameRuntimeContext; players: PlayerInfo[] } {
  const players: PlayerInfo[] = Array.from({ length: playerCount }, (_, idx) => ({
    id: `p${idx + 1}`,
    sessionId: `s${idx + 1}`,
    nickname: `Player${idx + 1}`,
    avatarId: 'fox',
    isHost: idx === 0,
    isReady: true,
    isGuest: true,
    presence: 'playing',
    score: 0,
    joinedAt: Date.now(),
  }));

  const settings: RoomSettings = {
    visibility: 'private',
    maxPlayers: 4,
    hasPassword: false,
    isLocked: false,
    allowGuestJoin: true,
    allowPlayerSubmissions: false,
    requireHostApproval: false,
    allowAnonymousSubmissions: false,
    allowSkip: false,
    maxSkips: 0,
    enableScoring: true,
    enableChat: true,
    intensity: 'medium',
    categories: ['funny'],
    rounds: 1,
    timerSeconds: 0,
    anonymousMessagesPerPlayer: 1,
    anonymousMode: 'classic',
    revealAuthorsInAnonymous: false,
    noConsecutiveKing: true,
  };

  const ctx: GameRuntimeContext = {
    roomId: 'r-ludo',
    roomCode: 'LUDO01',
    settings,
    players,
    awardScore: (playerId, delta) => {
      const p = players.find((pl) => pl.id === playerId);
      if (p) p.score += delta;
    },
    sendPrivateToPlayer: () => {},
    broadcastState: () => {},
    finishGame: () => {},
  };

  return { ctx, players };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('LudoEngine', () => {
  it('assigns opposite corners for 2 players and 4 colors for 4 players', () => {
    const two = makeContext(2);
    const e2 = new LudoEngine();
    const s2 = e2.start(two.ctx);
    expect(s2.players.map((p) => p.color)).toEqual(['red', 'yellow']);

    const four = makeContext(4);
    const e4 = new LudoEngine();
    const s4 = e4.start(four.ctx);
    expect(s4.players.map((p) => p.color)).toEqual(['red', 'green', 'yellow', 'blue']);
  });

  it('deploys a token on rolling 6 and grants a bonus roll', () => {
    const { ctx } = makeContext(2);
    const engine = new LudoEngine();
    engine.start(ctx);

    // Out-of-turn roll rejected
    expect(engine.handleAction(ctx, 'p2', 'roll').ok).toBe(false);

    vi.spyOn(crypto, 'randomInt').mockReturnValue(6 as never);
    expect(engine.handleAction(ctx, 'p1', 'roll').ok).toBe(true);

    let state = engine.getPublicState();
    expect(state.phase).toBe('moving');
    expect(state.movableTokenIds).toEqual([0, 1, 2, 3]);

    expect(engine.handleAction(ctx, 'p1', 'move', { tokenId: 0 }).ok).toBe(true);
    state = engine.getPublicState();
    expect(state.players[0]!.tokens[0]!.progress).toBe(0);
    expect(state.phase).toBe('rolling');
    expect(state.activePlayerId).toBe('p1'); // bonus roll for 6
  });

  it('forfeits turn on three consecutive sixes', () => {
    const { ctx } = makeContext(2);
    const engine = new LudoEngine();
    engine.start(ctx);

    vi.spyOn(crypto, 'randomInt').mockReturnValue(6 as never);

    engine.handleAction(ctx, 'p1', 'roll');
    engine.handleAction(ctx, 'p1', 'move', { tokenId: 0 });
    engine.handleAction(ctx, 'p1', 'roll');
    engine.handleAction(ctx, 'p1', 'move', { tokenId: 0 });

    // Third 6 forfeits
    engine.handleAction(ctx, 'p1', 'roll');
    const state = engine.getPublicState();
    expect(state.phase).toBe('rolling');
    expect(state.activePlayerId).toBe('p2');
    expect(state.consecutiveSixes).toBe(0);
  });

  it('captures opponent on non-safe track square and awards bonus roll + points', () => {
    const { ctx, players } = makeContext(2);
    const engine = new LudoEngine();
    engine.start(ctx);

    // Red token 0 at progress 1 (track index 1, not safe). Yellow token 0 at progress 26 -> track (26+26)%52 = 0 (safe), so let's put Yellow at progress 27 (track index 1)
    // Actually: Red at progress 0, Yellow at progress 27 (track 1). Red rolls 1 -> lands on track 1 and captures Yellow!
    const internalState = (engine as unknown as { state: ReturnType<LudoEngine['getPublicState']> }).state;
    internalState.players[0]!.tokens[0]!.progress = 0;
    internalState.players[1]!.tokens[0]!.progress = 27;

    expect(getGlobalTrackIndex('yellow', 27)).toBe(1);

    vi.spyOn(crypto, 'randomInt').mockReturnValue(1 as never);
    // Only 1 token is on the board, so rolling 1 auto-moves it and captures Yellow
    engine.handleAction(ctx, 'p1', 'roll');

    const state = engine.getPublicState();
    expect(state.players[1]!.tokens[0]!.progress).toBe(-1); // sent back to yard
    expect(state.players[0]!.captures).toBe(1);
    expect(players[0]!.score).toBe(25);
    expect(state.activePlayerId).toBe('p1'); // bonus roll for capture
  });

  it('declares winner when all 4 tokens reach progress 56', () => {
    const { ctx, players } = makeContext(2);
    const engine = new LudoEngine();
    engine.start(ctx);

    const internalState = (engine as unknown as { state: ReturnType<LudoEngine['getPublicState']> }).state;
    internalState.players[0]!.tokens[0]!.progress = 56;
    internalState.players[0]!.tokens[1]!.progress = 56;
    internalState.players[0]!.tokens[2]!.progress = 56;
    internalState.players[0]!.tokens[3]!.progress = 54;

    vi.spyOn(crypto, 'randomInt').mockReturnValue(2 as never);
    // Only token 3 is movable, so rolling 2 auto-moves it into home (56)
    engine.handleAction(ctx, 'p1', 'roll');

    const state = engine.getPublicState();
    expect(state.phase).toBe('finished');
    expect(state.winnerId).toBe('p1');
    expect(players[0]!.score).toBe(200); // 50 for home + 150 winner bonus
  });

  it('allows only the host to skip a stuck turn', () => {
    const { ctx } = makeContext(2);
    const engine = new LudoEngine();
    engine.start(ctx);

    expect(engine.handleAction(ctx, 'p2', 'skip-turn').ok).toBe(false);
    expect(engine.handleAction(ctx, 'p1', 'skip-turn').ok).toBe(true);
    expect(engine.getPublicState().activePlayerId).toBe('p2');
    expect(engine.getPublicState().phase).toBe('rolling');
  });
});
