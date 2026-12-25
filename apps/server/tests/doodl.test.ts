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

  it('sync action sends both private word state and strokes to requesting player', () => {
    const { ctx, privateMessages } = makeContext();
    const engine = new DoodlEngine();
    engine.start(ctx);

    const chosen = engine.getPrivateState('p1').wordOptions[0]!;
    engine.handleAction(ctx, 'p1', 'select-word', { word: chosen });
    engine.startStroke('p1', {
      id: 'sync-s1',
      tool: 'pencil',
      color: '#172B25',
      size: 6,
      point: { x: 0.2, y: 0.3 },
    });

    privateMessages.length = 0;
    expect(engine.handleAction(ctx, 'p2', 'sync').ok).toBe(true);
    expect(privateMessages.some((m) => m.playerId === 'p2' && m.event === 'game:doodl:private')).toBe(true);
    const strokeMsg = privateMessages.find(
      (m) => m.playerId === 'p2' && m.event === 'doodl:drawing:sync'
    );
    expect(strokeMsg).toBeDefined();
    expect((strokeMsg!.payload as { strokes: unknown[] }).strokes).toHaveLength(1);
    engine.cleanup();
  });

  it('compacts shape stroke points to [start, latest] and rejects invalid startStroke payloads', () => {
    const { ctx } = makeContext();
    const engine = new DoodlEngine();
    engine.start(ctx);

    const chosen = engine.getPrivateState('p1').wordOptions[0]!;
    engine.handleAction(ctx, 'p1', 'select-word', { word: chosen });

    // Invalid color and invalid tool rejected
    expect(
      engine.startStroke('p1', {
        id: 'bad-color',
        tool: 'pencil',
        color: 'javascript:alert(1)',
        size: 6,
        point: { x: 0.1, y: 0.1 },
      })
    ).toBeNull();
    expect(
      engine.startStroke('p1', {
        id: 'bad-tool',
        tool: 'bomb' as never,
        color: '#000000',
        size: 6,
        point: { x: 0.1, y: 0.1 },
      })
    ).toBeNull();

    // Shape tool compacts intermediate points to [start, latest]
    expect(
      engine.startStroke('p1', {
        id: 'rect-1',
        tool: 'rect',
        color: '#E65C68',
        size: 6,
        point: { x: 0.1, y: 0.1 },
        filled: true,
      })
    ).not.toBeNull();
    engine.appendPoint('p1', 'rect-1', { x: 0.3, y: 0.3 });
    engine.appendPoint('p1', 'rect-1', { x: 0.5, y: 0.5 });
    engine.appendPoint('p1', 'rect-1', { x: 0.8, y: 0.9 });

    const rect = engine.getStrokes().find((s) => s.id === 'rect-1')!;
    expect(rect.points).toHaveLength(2);
    expect(rect.points[0]).toEqual({ x: 0.1, y: 0.1 });
    expect(rect.points[1]).toEqual({ x: 0.8, y: 0.9 });
    engine.cleanup();
  });

  it('blocks chat spoilers containing the secret word inside a sentence', () => {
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

    // Drawer leaking the word inside a sentence
    expect(engine.evaluateAndApplyGuess(ctx, 'p1', `hint it is ${chosen}!`).status).toBe('drawer-blocked');

    // Already-guessed player spoiling in a sentence
    expect(engine.evaluateAndApplyGuess(ctx, 'p2', chosen).status).toBe('exact');
    expect(engine.evaluateAndApplyGuess(ctx, 'p2', `bro the answer is ${chosen} lol`).status).toBe('spoiler-blocked');
    engine.cleanup();
  });

  it('ends turn when last unguessed player leaves and finishes when < 2 players remain', () => {
    const finishSpy = vi.fn();
    const { ctx, players } = makeContext();
    ctx.finishGame = finishSpy;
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

    // p2 guesses; p3 is the only unguessed player left
    expect(engine.evaluateAndApplyGuess(ctx, 'p2', chosen).status).toBe('exact');
    expect(engine.getPublicState().phase).toBe('DRAWING');

    // p3 leaves -> remaining connected guessers (p2) all guessed -> ROUND_END
    engine.onPlayerLeave(ctx, 'p3');
    ctx.players = players.filter((p) => p.id !== 'p3');
    expect(engine.getPublicState().phase).toBe('ROUND_END');
    expect(engine.getPublicState().roundEndReason).toBe('all_guessed');

    // p2 leaves -> only 1 player remains -> GAME_END
    engine.onPlayerLeave(ctx, 'p2');
    expect(engine.getPublicState().phase).toBe('GAME_END');
    expect(finishSpy).toHaveBeenCalledTimes(1);
    engine.cleanup();
  });

  it('ignores disconnected guessers for all_guessed and clears stale private state on next turn', () => {
    const { ctx, players, privateMessages } = makeContext();
    players.push({
      id: 'p3',
      sessionId: 's3',
      nickname: 'Charlie',
      avatarId: 'ghost',
      isHost: false,
      isReady: true,
      isGuest: true,
      presence: 'disconnected',
      score: 0,
      joinedAt: Date.now(),
    });
    const engine = new DoodlEngine();
    engine.start(ctx);

    const chosen = engine.getPrivateState('p1').wordOptions[0]!;
    engine.handleAction(ctx, 'p1', 'select-word', { word: chosen });

    // p3 is disconnected, so p2 guessing ends the turn immediately
    expect(engine.evaluateAndApplyGuess(ctx, 'p2', chosen).status).toBe('exact');
    expect(engine.getPublicState().phase).toBe('ROUND_END');

    // Advance to next turn: p1 (previous drawer) receives cleared private state
    privateMessages.length = 0;
    (engine as unknown as { advanceTurnOrFinish: (c: GameRuntimeContext) => void }).advanceTurnOrFinish(ctx);
    const p1Cleared = privateMessages.find(
      (m) => m.playerId === 'p1' && m.event === 'game:doodl:private'
    );
    expect(p1Cleared).toBeDefined();
    expect(p1Cleared!.payload).toEqual({ wordOptions: [], secretWord: null });
    engine.cleanup();
  });

  it('supports new studio tools (marker, arrow, triangle, star) and mirror symmetry flag', () => {
    const { ctx } = makeContext();
    const engine = new DoodlEngine();
    engine.start(ctx);

    const chosen = engine.getPrivateState('p1').wordOptions[0]!;
    engine.handleAction(ctx, 'p1', 'select-word', { word: chosen });

    const marker = engine.startStroke('p1', {
      id: 'm1',
      tool: 'marker',
      color: '#3478F6',
      size: 14,
      point: { x: 0.2, y: 0.2 },
      mirror: true,
    });
    expect(marker).not.toBeNull();
    expect(marker?.mirror).toBe(true);

    for (const shapeTool of ['arrow', 'triangle', 'star'] as const) {
      const id = `sh-${shapeTool}`;
      expect(
        engine.startStroke('p1', {
          id,
          tool: shapeTool,
          color: '#E65C68',
          size: 8,
          point: { x: 0.1, y: 0.1 },
          filled: shapeTool !== 'arrow',
          mirror: true,
        })
      ).not.toBeNull();
      engine.appendPoint('p1', id, { x: 0.3, y: 0.3 });
      engine.appendPoint('p1', id, { x: 0.7, y: 0.6 });
      const saved = engine.getStrokes().find((s) => s.id === id)!;
      expect(saved.points).toHaveLength(2);
      expect(saved.points[1]).toEqual({ x: 0.7, y: 0.6 });
      expect(saved.mirror).toBe(true);
    }

    engine.cleanup();
  });
});
