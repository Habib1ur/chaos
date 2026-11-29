import { describe, expect, it } from 'vitest';
import { PartyGamesEngine } from '../src/games/party-games/partyGamesEngine';
import type { GameRuntimeContext } from '../src/games/engine';
import type { PlayerInfo, RoomSettings } from '@chaos/shared';

function makePartyContext(): { ctx: GameRuntimeContext; players: PlayerInfo[]; finished: boolean[] } {
  const players: PlayerInfo[] = ['Alice', 'Bob', 'Charlie'].map((name, i) => ({
    id: `p${i + 1}`,
    sessionId: `s${i + 1}`,
    nickname: name,
    avatarId: 'fox',
    isHost: i === 0,
    isReady: true,
    isGuest: true,
    presence: 'playing',
    score: 0,
    joinedAt: Date.now(),
  }));

  const finished: boolean[] = [];

  const settings: RoomSettings = {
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
    rounds: 1,
    timerSeconds: 0,
    anonymousMessagesPerPlayer: 2,
    anonymousMode: 'classic',
    revealAuthorsInAnonymous: true,
    noConsecutiveKing: true,
  };

  const ctx: GameRuntimeContext = {
    roomId: 'r-party',
    roomCode: 'PRTY01',
    settings,
    players,
    awardScore: (id, delta) => {
      const p = players.find((x) => x.id === id);
      if (p) p.score += delta;
    },
    sendPrivateToPlayer: () => {},
    broadcastState: () => {},
    finishGame: () => {
      finished.push(true);
    },
  };

  return { ctx, players, finished };
}

describe('PartyGamesEngine (all 8 party modes)', () => {
  it('runs Most Likely To, Never Have I Ever, Would You Rather, and Hot Takes', () => {
    for (const gameId of [
      'most-likely-to',
      'never-have-i-ever',
      'would-you-rather',
      'hot-takes',
    ] as const) {
      const engine = new PartyGamesEngine(gameId);
      const { ctx, finished } = makePartyContext();
      const start = engine.start(ctx);
      expect(start.phase).toBe('voting');
      expect(start.options.length).toBeGreaterThanOrEqual(2);

      const firstOpt = start.options[0].id;
      expect(engine.handleVote(ctx, 'p1', { optionId: firstOpt }).ok).toBe(true);
      expect(engine.handleVote(ctx, 'p2', { optionId: firstOpt }).ok).toBe(true);
      // 3rd vote triggers instant auto-reveal
      expect(engine.handleVote(ctx, 'p3', { optionId: firstOpt }).ok).toBe(true);
      expect(engine.getPublicState().phase).toBe('reveal');
      expect(engine.getPublicState().winnerOptionId).toBe(firstOpt);

      // Advance to finish
      expect(engine.handleAction(ctx, 'p1', 'next-round').ok).toBe(true);
      expect(finished.length).toBe(1);
      engine.cleanup();
    }
  });

  it('runs Two Truths & A Lie with storyteller bluff vote giving 0 points', () => {
    const engine = new PartyGamesEngine('two-truths-lie');
    const { ctx, players } = makePartyContext();
    const start = engine.start(ctx);
    expect(start.phase).toBe('prompt');
    expect(start.storytellerId).toBe('p1');

    // Non-storyteller cannot submit
    expect(
      engine.handleSubmit(ctx, 'p2', {
        statements: ['A11', 'B22', 'C33'],
        lieIndex: 2,
      }).ok
    ).toBe(false);

    // Storyteller submits
    expect(
      engine.handleSubmit(ctx, 'p1', {
        statements: ['I have a dog', 'I speak 3 languages', 'I climbed Everest'],
        lieIndex: 2,
      }).ok
    ).toBe(true);
    expect(engine.getPublicState().phase).toBe('voting');

    // p1 (storyteller) votes on lie (bluff -> 0 pts), p2 guesses correctly (+100), p3 misses (0)
    expect(engine.handleVote(ctx, 'p1', { optionId: 'stmt-2' }).ok).toBe(true);
    expect(engine.handleVote(ctx, 'p2', { optionId: 'stmt-2' }).ok).toBe(true);
    expect(engine.handleVote(ctx, 'p3', { optionId: 'stmt-0' }).ok).toBe(true);

    expect(engine.getPublicState().phase).toBe('reveal');
    expect(players.find((p) => p.id === 'p1')!.score).toBe(0);
    expect(players.find((p) => p.id === 'p2')!.score).toBe(100);
    expect(players.find((p) => p.id === 'p3')!.score).toBe(0);
    engine.cleanup();
  });

  it('runs Quick Quiz with speed multiplier when timed', () => {
    const engine = new PartyGamesEngine('quick-quiz');
    const { ctx, players } = makePartyContext();
    ctx.settings.timerSeconds = 30;
    const start = engine.start(ctx);
    expect(start.phase).toBe('voting');

    // First question correctOptionId is 'b'
    engine.handleVote(ctx, 'p1', { optionId: 'b' });
    engine.handleVote(ctx, 'p2', { optionId: 'a' });
    engine.handleVote(ctx, 'p3', { optionId: 'b' });

    expect(engine.getPublicState().phase).toBe('reveal');
    expect(players.find((p) => p.id === 'p1')!.score).toBe(150);
    expect(players.find((p) => p.id === 'p2')!.score).toBe(0);
    expect(players.find((p) => p.id === 'p3')!.score).toBe(150);
    engine.cleanup();
  });

  it('runs Random Wheel and Custom Polls', () => {
    const wheel = new PartyGamesEngine('random-wheel');
    const { ctx } = makePartyContext();
    wheel.start(ctx);
    expect(wheel.handleSubmit(ctx, 'p1', { items: ['Pizza', 'Tacos', 'Sushi'] }).ok).toBe(true);
    const wState = wheel.getPublicState();
    expect(wState.phase).toBe('reveal');
    expect(wState.wheelWinnerIndex).toBeGreaterThanOrEqual(0);
    expect(wState.wheelWinnerIndex).toBeLessThan(3);
    // Cannot re-submit once in reveal phase
    expect(wheel.handleSubmit(ctx, 'p1', { items: ['A', 'B'] }).ok).toBe(false);
    wheel.cleanup();

    const poll = new PartyGamesEngine('custom-polls');
    poll.start(ctx);
    expect(
      poll.handleSubmit(ctx, 'p1', { question: 'Best snack?', options: ['Chips', 'Popcorn'] }).ok
    ).toBe(true);
    expect(poll.getPublicState().phase).toBe('voting');
    poll.cleanup();
  });
});
