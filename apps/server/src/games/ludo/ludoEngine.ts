import crypto from 'node:crypto';
import type {
  LudoColor,
  LudoPlayerState,
  LudoState,
  LudoToken,
} from '@chaos/shared';
import { buildRankings, type GameEngine, type GameRuntimeContext } from '../engine';

const START_OFFSET: Record<LudoColor, number> = {
  red: 0,
  green: 13,
  yellow: 26,
  blue: 39,
};

/** 4 starting squares + 4 star squares on the 52-tile outer track */
const SAFE_TRACK_INDICES = new Set([0, 8, 13, 21, 26, 34, 39, 47]);

function getColorsForCount(count: number): LudoColor[] {
  if (count <= 2) return ['red', 'yellow'];
  if (count === 3) return ['red', 'green', 'yellow'];
  return ['red', 'green', 'yellow', 'blue'];
}

export function getGlobalTrackIndex(color: LudoColor, progress: number): number | null {
  if (progress < 0 || progress > 50) return null;
  return (START_OFFSET[color] + progress) % 52;
}

export class LudoEngine implements GameEngine<LudoState> {
  readonly gameId = 'ludo' as const;
  private state!: LudoState;

  start(ctx: GameRuntimeContext): LudoState {
    const activeRoomPlayers = ctx.players.slice(0, 4);
    const colors = getColorsForCount(activeRoomPlayers.length);

    const ludoPlayers: LudoPlayerState[] = activeRoomPlayers.map((p, idx) => ({
      playerId: p.id,
      nickname: p.nickname,
      avatarId: p.avatarId,
      color: colors[idx]!,
      tokens: [0, 1, 2, 3].map((id): LudoToken => ({ id, progress: -1 })),
      finishedCount: 0,
      captures: 0,
    }));

    const turnOrder = ludoPlayers.map((p) => p.playerId);
    const firstPlayer = ludoPlayers[0];

    this.state = {
      gameId: 'ludo',
      phase: 'rolling',
      turnOrder,
      activePlayerIndex: 0,
      activePlayerId: firstPlayer?.playerId ?? '',
      diceValue: null,
      consecutiveSixes: 0,
      rollCount: 0,
      movableTokenIds: [],
      players: ludoPlayers,
      winnerId: null,
      lastEvent: firstPlayer
        ? `Match started! ${firstPlayer.nickname} rolls first.`
        : 'Match started!',
    };

    return this.getPublicState();
  }

  getPublicState(): LudoState {
    return {
      ...this.state,
      players: this.state.players.map((p) => ({
        ...p,
        tokens: p.tokens.map((t) => ({ ...t })),
      })),
      movableTokenIds: [...this.state.movableTokenIds],
      turnOrder: [...this.state.turnOrder],
    };
  }

  handleAction(
    ctx: GameRuntimeContext,
    playerId: string,
    action: string,
    data?: unknown
  ): { ok: boolean; error?: string } {
    const roomPlayer = ctx.players.find((p) => p.id === playerId);
    if (!roomPlayer) return { ok: false, error: 'Player not found in room.' };

    if (action === 'roll') {
      return this.handleRoll(ctx, playerId);
    }

    if (action === 'move') {
      const tokenId = (data as { tokenId?: unknown })?.tokenId;
      if (typeof tokenId !== 'number' || !Number.isInteger(tokenId)) {
        return { ok: false, error: 'Invalid tokenId.' };
      }
      return this.handleMove(ctx, playerId, tokenId);
    }

    if (action === 'finish') {
      if (!roomPlayer.isHost) {
        return { ok: false, error: 'Only the host can view final results.' };
      }
      if (this.state.phase !== 'finished') {
        return { ok: false, error: 'Game has not finished yet.' };
      }
      this.emitFinalResults(ctx);
      return { ok: true };
    }

    if (action === 'skip-turn') {
      if (!roomPlayer.isHost) {
        return { ok: false, error: 'Only the host can skip a turn.' };
      }
      if (this.state.phase === 'finished') {
        return { ok: false, error: 'Game is already finished.' };
      }
      const skipped = this.state.players[this.state.activePlayerIndex];
      this.state.consecutiveSixes = 0;
      this.state.movableTokenIds = [];
      this.state.phase = 'rolling';
      this.advanceTurn();
      const next = this.state.players[this.state.activePlayerIndex];
      this.state.lastEvent = `Host skipped ${skipped?.nickname ?? 'player'}'s turn. Now ${next?.nickname ?? 'next player'}'s turn.`;
      ctx.broadcastState(this.getPublicState());
      return { ok: true };
    }

    return { ok: false, error: `Unknown action: ${action}` };
  }

  private handleRoll(
    ctx: GameRuntimeContext,
    playerId: string
  ): { ok: boolean; error?: string } {
    if (this.state.phase !== 'rolling') {
      return { ok: false, error: 'Not currently waiting for a dice roll.' };
    }
    if (this.state.activePlayerId !== playerId) {
      return { ok: false, error: 'Wait for your turn to roll.' };
    }

    const player = this.state.players[this.state.activePlayerIndex];
    if (!player) return { ok: false, error: 'Active player missing.' };

    const dice = crypto.randomInt(1, 7);
    this.state.diceValue = dice;
    this.state.rollCount += 1;

    // Triple-6 forfeit rule
    if (dice === 6 && this.state.consecutiveSixes + 1 >= 3) {
      this.state.consecutiveSixes = 0;
      this.state.movableTokenIds = [];
      this.state.lastEvent = `${player.nickname} rolled three 6s in a row — turn forfeited!`;
      this.advanceTurn();
      ctx.broadcastState(this.getPublicState());
      return { ok: true };
    }

    const movable = this.getMovableTokenIds(player, dice);
    if (movable.length === 0) {
      this.state.consecutiveSixes = 0;
      this.state.movableTokenIds = [];
      this.state.lastEvent = `${player.nickname} rolled ${dice} — no legal moves.`;
      this.advanceTurn();
      ctx.broadcastState(this.getPublicState());
      return { ok: true };
    }

    this.state.consecutiveSixes = dice === 6 ? this.state.consecutiveSixes + 1 : 0;
    this.state.movableTokenIds = movable;
    this.state.phase = 'moving';

    // Auto-move when only one legal token move exists
    if (movable.length === 1) {
      return this.handleMove(ctx, playerId, movable[0]!);
    }

    this.state.lastEvent = `${player.nickname} rolled a ${dice}! Pick a token to move.`;
    ctx.broadcastState(this.getPublicState());
    return { ok: true };
  }

  private handleMove(
    ctx: GameRuntimeContext,
    playerId: string,
    tokenId: number
  ): { ok: boolean; error?: string } {
    if (this.state.phase !== 'moving') {
      return { ok: false, error: 'Roll the dice before moving a token.' };
    }
    if (this.state.activePlayerId !== playerId) {
      return { ok: false, error: 'It is not your turn.' };
    }
    if (!this.state.movableTokenIds.includes(tokenId)) {
      return { ok: false, error: 'That token cannot make a legal move.' };
    }

    const player = this.state.players[this.state.activePlayerIndex];
    const dice = this.state.diceValue;
    if (!player || dice === null) {
      return { ok: false, error: 'Invalid turn state.' };
    }

    const token = player.tokens.find((t) => t.id === tokenId);
    if (!token) return { ok: false, error: 'Token not found.' };

    const wasInYard = token.progress === -1;
    token.progress = wasInYard ? 0 : token.progress + dice;

    let capturedNames: string[] = [];
    const trackIdx = getGlobalTrackIndex(player.color, token.progress);

    if (trackIdx !== null && !SAFE_TRACK_INDICES.has(trackIdx)) {
      for (const other of this.state.players) {
        if (other.playerId === player.playerId) continue;
        for (const oppToken of other.tokens) {
          const oppIdx = getGlobalTrackIndex(other.color, oppToken.progress);
          if (oppIdx === trackIdx) {
            oppToken.progress = -1;
            player.captures += 1;
            capturedNames.push(other.nickname);
            if (ctx.settings.enableScoring) {
              ctx.awardScore(player.playerId, 25);
            }
          }
        }
      }
    }

    const reachedHome = token.progress === 56;
    if (reachedHome) {
      player.finishedCount = player.tokens.filter((t) => t.progress === 56).length;
      if (ctx.settings.enableScoring) {
        ctx.awardScore(player.playerId, 50);
      }
    }

    // Check win condition
    if (player.finishedCount === 4) {
      this.state.phase = 'finished';
      this.state.winnerId = player.playerId;
      this.state.movableTokenIds = [];
      this.state.lastEvent = `🏆 ${player.nickname} brought all 4 tokens home and won!`;
      if (ctx.settings.enableScoring) {
        ctx.awardScore(player.playerId, 150);
      }
      ctx.broadcastState(this.getPublicState());
      return { ok: true };
    }

    const bonusRoll = dice === 6 || capturedNames.length > 0 || reachedHome;
    this.state.movableTokenIds = [];
    this.state.phase = 'rolling';

    if (capturedNames.length > 0) {
      this.state.lastEvent = `💥 ${player.nickname} captured ${capturedNames[0]} and earned a bonus roll!`;
    } else if (reachedHome) {
      this.state.lastEvent = `🏠 ${player.nickname} got a token home! Bonus roll!`;
    } else if (wasInYard) {
      this.state.lastEvent = `🎲 ${player.nickname} deployed a token! Roll again for rolling 6.`;
    } else if (dice === 6) {
      this.state.lastEvent = `🎲 ${player.nickname} moved ${dice} spaces — bonus roll for rolling 6!`;
    } else {
      this.state.lastEvent = `${player.nickname} moved ${dice} spaces.`;
    }

    if (!bonusRoll) {
      this.state.consecutiveSixes = 0;
      this.advanceTurn();
    }

    ctx.broadcastState(this.getPublicState());
    return { ok: true };
  }

  private getMovableTokenIds(player: LudoPlayerState, dice: number): number[] {
    return player.tokens
      .filter((t) => {
        if (t.progress === -1) return dice === 6;
        if (t.progress >= 56) return false;
        return t.progress + dice <= 56;
      })
      .map((t) => t.id);
  }

  private advanceTurn(): void {
    if (this.state.players.length === 0) return;
    this.state.activePlayerIndex =
      (this.state.activePlayerIndex + 1) % this.state.players.length;
    this.state.activePlayerId =
      this.state.players[this.state.activePlayerIndex]?.playerId ?? '';
  }

  private emitFinalResults(ctx: GameRuntimeContext): void {
    const winner = this.state.players.find((p) => p.playerId === this.state.winnerId);
    const topCapturer = [...this.state.players].sort((a, b) => b.captures - a.captures)[0];

    const highlights: Array<{ title: string; description: string }> = [];
    if (winner) {
      highlights.push({
        title: 'Ludo Champion',
        description: `${winner.nickname} raced all 4 tokens home first.`,
      });
    }
    if (topCapturer && topCapturer.captures > 0) {
      highlights.push({
        title: 'Most Ruthless',
        description: `${topCapturer.nickname} captured ${topCapturer.captures} rival token${topCapturer.captures === 1 ? '' : 's'}.`,
      });
    }

    ctx.finishGame({
      gameId: 'ludo',
      gameName: 'Ludo',
      rankings: buildRankings(ctx.players, 'Ludo Champion'),
      highlights,
      endedAt: Date.now(),
    });
  }
}
