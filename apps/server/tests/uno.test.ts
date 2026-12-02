import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PlayerInfo, RoomSettings, UnoPrivateState } from '@chaos/shared';
import type { GameRuntimeContext } from '../src/games/engine';
import { buildUnoDeck, UnoEngine } from '../src/games/uno/unoEngine';

function makeContext(playerCount = 3, stackDrawCards = true): {
  ctx: GameRuntimeContext;
  players: PlayerInfo[];
  privateHands: Map<string, UnoPrivateState>;
  finished: boolean[];
} {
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
    maxPlayers: 10,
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
    timerSeconds: 25,
    anonymousMessagesPerPlayer: 1,
    anonymousMode: 'classic',
    revealAuthorsInAnonymous: false,
    noConsecutiveKing: true,
    unoSettings: {
      stackDrawCards,
      drawMode: 'single',
      sevenZeroRule: false,
      turnSeconds: 25,
    },
  };

  const privateHands = new Map<string, UnoPrivateState>();
  const finished: boolean[] = [];

  const ctx: GameRuntimeContext = {
    roomId: 'r-uno',
    roomCode: 'UNO123',
    settings,
    players,
    awardScore: (playerId, delta) => {
      const p = players.find((pl) => pl.id === playerId);
      if (p) p.score += delta;
    },
    sendPrivateToPlayer: (playerId, event, payload) => {
      if (event === 'game:uno:private') {
        privateHands.set(playerId, payload as UnoPrivateState);
      }
    },
    broadcastState: () => {},
    finishGame: () => {
      finished.push(true);
    },
  };

  return { ctx, players, privateHands, finished };
}

afterEach(() => {
  vi.useRealTimers();
});

describe('UnoEngine', () => {
  it('builds a standard 108-card UNO deck', () => {
    const deck = buildUnoDeck();
    expect(deck).toHaveLength(108);
    expect(deck.filter((c) => c.value === 'wild')).toHaveLength(4);
    expect(deck.filter((c) => c.value === 'wild4')).toHaveLength(4);
    expect(deck.filter((c) => c.value === '0')).toHaveLength(4);
  });

  it('deals 7 cards to each player and sends private hands', () => {
    const { ctx, privateHands } = makeContext(3);
    const engine = new UnoEngine();
    const state = engine.start(ctx);

    expect(state.phase).toBe('PLAYING');
    expect(state.currentPlayerId).toBe('p1');
    expect(state.cardCounts).toEqual({ p1: 7, p2: 7, p3: 7 });
    expect(state.topCard.color).not.toBe('wild');
    expect(privateHands.get('p1')?.hand).toHaveLength(7);
    expect(privateHands.get('p2')?.hand).toHaveLength(7);
    engine.cleanup();
  });

  it('rejects out-of-turn plays and supports drawing/passing', () => {
    const { ctx } = makeContext(2);
    const engine = new UnoEngine();
    engine.start(ctx);

    const outOfTurn = engine.handleAction(ctx, 'p2', 'draw-card');
    expect(outOfTurn.ok).toBe(false);

    const drawRes = engine.handleAction(ctx, 'p1', 'draw-card');
    expect(drawRes.ok).toBe(true);
    engine.cleanup();
  });

  it('supports +2 stacking and UNO call/catch penalties', () => {
    const { ctx, privateHands } = makeContext(3, true);
    const engine = new UnoEngine();
    engine.start(ctx);

    // Inject controlled hands for deterministic stacking + UNO catch testing
    const internalHands = (engine as unknown as { hands: Map<string, Array<{ id: string; color: string; value: string }>> }).hands;
    const stateRef = (engine as unknown as { state: { activeColor: string; topCard: { id: string; color: string; value: string } } }).state;
    stateRef.activeColor = 'red';
    stateRef.topCard = { id: 'top-r5', color: 'red', value: '5' };

    internalHands.set('p1', [
      { id: 'c1', color: 'red', value: 'draw2' },
      { id: 'c2', color: 'blue', value: '3' },
    ]);
    internalHands.set('p2', [
      { id: 'c3', color: 'green', value: 'draw2' },
      { id: 'c4', color: 'yellow', value: '4' },
    ]);

    // p1 plays red draw2 without calling UNO -> drops to 1 card & becomes vulnerable
    expect(engine.handleAction(ctx, 'p1', 'play-card', { cardId: 'c1' }).ok).toBe(true);
    let pub = engine.getPublicState();
    expect(pub.pendingDrawCount).toBe(2);
    expect(pub.currentPlayerId).toBe('p2');
    expect(pub.vulnerableUnoPlayerId).toBe('p1');

    // p3 catches p1 before p2 plays -> p1 gets +2 cards!
    expect(engine.handleAction(ctx, 'p3', 'catch-uno').ok).toBe(true);
    pub = engine.getPublicState();
    expect(pub.cardCounts.p1).toBe(3);
    expect(pub.vulnerableUnoPlayerId).toBeNull();

    // p2 stacks green draw2 -> pendingDrawCount becomes 4
    expect(engine.handleAction(ctx, 'p2', 'play-card', { cardId: 'c3' }).ok).toBe(true);
    pub = engine.getPublicState();
    expect(pub.pendingDrawCount).toBe(4);
    expect(pub.currentPlayerId).toBe('p3');

    // p3 draws the 4-card stack
    expect(engine.handleAction(ctx, 'p3', 'draw-card').ok).toBe(true);
    pub = engine.getPublicState();
    expect(pub.pendingDrawCount).toBe(0);
    expect(pub.cardCounts.p3).toBe(11);
    expect(privateHands.get('p1')?.hand).toHaveLength(3);
    engine.cleanup();
  });

  it('ends the game and awards score when a player plays their last card', () => {
    const { ctx, players, finished } = makeContext(2, true);
    const engine = new UnoEngine();
    engine.start(ctx);

    const internalHands = (engine as unknown as { hands: Map<string, Array<{ id: string; color: string; value: string }>> }).hands;
    const stateRef = (engine as unknown as { state: { activeColor: string; topCard: { id: string; color: string; value: string } } }).state;
    stateRef.activeColor = 'blue';
    stateRef.topCard = { id: 'top-b2', color: 'blue', value: '2' };
    internalHands.set('p1', [{ id: 'last', color: 'wild', value: 'wild' }]);
    internalHands.set('p2', [{ id: 'opp1', color: 'wild', value: 'wild4' }]);

    const res = engine.handleAction(ctx, 'p1', 'play-card', {
      cardId: 'last',
      chosenColor: 'green',
    });
    expect(res.ok).toBe(true);
    expect(engine.getPublicState().phase).toBe('GAME_END');
    expect(engine.getPublicState().winnerId).toBe('p1');
    expect(players[0]!.score).toBeGreaterThanOrEqual(50);
    expect(finished).toHaveLength(1);
    engine.cleanup();
  });
});
