import { describe, expect, it, vi, afterEach } from 'vitest';
import { DoodlEngine } from '../src/games/doodl/doodlEngine';
import type { GameRuntimeContext } from '../src/games/engine';
import type { PlayerInfo, RoomSettings } from '@chaos/shared';

function makeContext(): {
  ctx: GameRuntimeContext;
  players: PlayerInfo[];
  privateMessages: Array<{ playerId: string; event: string; payload: unknown }>;
} {
  const players: PlayerInfo[] = [
    {
      id: 'p1',
      sessionId: 's1',
      nickname: 'Alice',
      avatarId: 'fox',
      isHost: true,
      isReady: true,
      isGuest: true,
      presence: 'playing',
      score: 0,
      joinedAt: Date.now(),
    },
    {
      id: 'p2',
      sessionId: 's2',
      nickname: 'Bob',
      avatarId: 'crown',
      isHost: false,
      isReady: true,
      isGuest: true,
      presence: 'playing',
      score: 0,
      joinedAt: Date.now(),
    },
  ];

  const privateMessages: Array<{ playerId: string; event: string; payload: unknown }> = [];

  const settings: RoomSettings = {
    visibility: 'private',
    maxPlayers: 10,
    hasPassword: false,
    isLocked: false,
    allowGuestJoin: true,
    allowPlayerSubmissions: true,
    requireHostApproval: false,
    allowAnonymousSubmissions: true,
    allowSkip: true,
    maxSkips: 1,
    enableScoring: true,
    enableChat: true,
    intensity: 'medium',
    categories: ['funny'],
    rounds: 2,
    timerSeconds: 45,
    anonymousMessagesPerPlayer: 2,
    anonymousMode: 'classic',
    revealAuthorsInAnonymous: true,
    noConsecutiveKing: true,
    doodlSettings: {
      language: 'en',
      categories: ['random'],
      rounds: 2,
      drawTime: 60,
      hintsCount: 2,
      customWords: [],
      useCustomWordsOnly: false,
      allowCustomPlayerWord: false,
    },
  };

  const ctx: GameRuntimeContext = {
    roomId: 'r-doodl',
    roomCode: 'DOODL1',
    settings,
    players,
    awardScore: (playerId, delta) => {
      const p = players.find((pl) => pl.id === playerId);
      if (p) p.score += delta;
    },
    sendPrivateToPlayer: (playerId, event, payload) => {
      privateMessages.push({ playerId, event, payload });
    },
    broadcastState: () => {},
    finishGame: () => {},
  };

  return { ctx, players, privateMessages };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('DoodlEngine', () => {
  it('sends word options only to the drawer and transitions to DRAWING on select-word', () => {
    const { ctx } = makeContext();
    const engine = new DoodlEngine();
    const state = engine.start(ctx);

    expect(state.phase).toBe('WORD_SELECTION');
    expect(state.currentDrawerId).toBe('p1');

    const p1Priv = engine.getPrivateState('p1');
    const p2Priv = engine.getPrivateState('p2');
    expect(p1Priv.wordOptions.length).toBe(3);
    expect(p2Priv.wordOptions.length).toBe(0);

    const chosen = p1Priv.wordOptions[0]!;
    expect(engine.handleAction(ctx, 'p2', 'select-word', { word: chosen }).ok).toBe(false);
    expect(engine.handleAction(ctx, 'p1', 'select-word', { word: chosen }).ok).toBe(true);

    const drawingState = engine.getPublicState();
    expect(drawingState.phase).toBe('DRAWING');
    expect(drawingState.wordLength).toBe(chosen.length);
    engine.cleanup();
  });

  it('evaluates exact, close, miss, and drawer-blocked guesses and awards points', () => {
    const { ctx, players } = makeContext();
    const engine = new DoodlEngine();
    engine.start(ctx);

    const chosen = engine.getPrivateState('p1').wordOptions[0]!;
    engine.handleAction(ctx, 'p1', 'select-word', { word: chosen });

    // Drawer cannot leak the secret word
    expect(engine.evaluateAndApplyGuess(ctx, 'p1', chosen).status).toBe('drawer-blocked');

    // Close guess (1 char off if word >= 4 chars)
    if (chosen.length >= 4) {
      const closeWord = chosen.slice(0, -1) + (chosen.endsWith('z') ? 'a' : 'z');
      expect(engine.evaluateAndApplyGuess(ctx, 'p2', closeWord).status).toBe('close');
    }

    // Exact guess awards speed-multiplied points (100..300) to guesser + 25 + 25 to drawer
    const res = engine.evaluateAndApplyGuess(ctx, 'p2', chosen);
    expect(res.status).toBe('exact');
    expect(res.points).toBeGreaterThanOrEqual(100);
    expect(players[1]!.score).toBe(res.points);
    expect(players[0]!.score).toBe(50);
    expect(engine.getPublicState().phase).toBe('ROUND_END');
    expect(engine.getPublicState().revealedWord).toBe(chosen);
    engine.cleanup();
  });

  it('blocks spoilers from already-guessed players and ends turn if drawer leaves', () => {
    const { ctx, players } = makeContext();
    players.push({
      id: 'p3',
      sessionId: 's3',
      nickname: 'Charlie',
      avatarId: 'ghost',
      isHost: false,
      isReady: true,
      isGuest: true,
      presence: 'playing',
      score: 0,
      joinedAt: Date.now(),
    });
    const engine = new DoodlEngine();
    engine.start(ctx);

    const chosen = engine.getPrivateState('p1').wordOptions[0]!;
    engine.handleAction(ctx, 'p1', 'select-word', { word: chosen });

    // p2 guesses, p3 hasn't yet -> p2 cannot spoil the word in chat
    expect(engine.evaluateAndApplyGuess(ctx, 'p2', chosen).status).toBe('exact');
    expect(engine.evaluateAndApplyGuess(ctx, 'p2', chosen).status).toBe('spoiler-blocked');

    // If drawer leaves mid-turn, turn ends with drawer_left
    engine.onPlayerLeave(ctx, 'p1');
    expect(engine.getPublicState().phase).toBe('ROUND_END');
    expect(engine.getPublicState().roundEndReason).toBe('drawer_left');
    engine.cleanup();
  });

  it('allows host to skip an AFK drawer during WORD_SELECTION', () => {
    const { ctx } = makeContext();
    const engine = new DoodlEngine();
    engine.start(ctx);

    expect(engine.getPublicState().phase).toBe('WORD_SELECTION');
    expect(engine.handleAction(ctx, 'p1', 'skip-drawer').ok).toBe(true);
    expect(engine.getPublicState().phase).toBe('ROUND_END');
    expect(engine.getPublicState().roundEndReason).toBe('drawer_left');
    engine.cleanup();
  });

  it('records, undoes, redoes, and clears strokes only for the active drawer', () => {
    const { ctx } = makeContext();
    const engine = new DoodlEngine();
    engine.start(ctx);

    const chosen = engine.getPrivateState('p1').wordOptions[0]!;
    engine.handleAction(ctx, 'p1', 'select-word', { word: chosen });

    expect(
      engine.startStroke('p2', {
        id: 's-bad',
        tool: 'pencil',
        color: '#000000',
        size: 6,
        point: { x: 0.1, y: 0.1 },
      })
    ).toBeNull();

    const s1 = engine.startStroke('p1', {
      id: 's1',
      tool: 'pencil',
      color: '#000000',
      size: 6,
      point: { x: 0.1, y: 0.1 },
    });
    expect(s1).not.toBeNull();
    expect(engine.appendPoint('p1', 's1', { x: 0.5, y: 0.5 })).toBe(true);
    expect(engine.getStrokes().length).toBe(1);

    expect(engine.undoStroke('p1')).toBe(true);
    expect(engine.getStrokes().length).toBe(0);

    expect(engine.redoStroke('p1')).toBe(true);
    expect(engine.getStrokes().length).toBe(1);

    expect(engine.clearStrokes('p1')).toBe(true);
    expect(engine.getStrokes().length).toBe(0);
    engine.cleanup();
  });
});
