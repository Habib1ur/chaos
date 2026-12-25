import type { RockPaperScissorsState, RpsChoice } from '@chaos/shared';
import { buildRankings, type GameEngine, type GameRuntimeContext } from '../engine';

const BEATS: Record<RpsChoice, RpsChoice> = {
  rock: 'scissors',
  paper: 'rock',
  scissors: 'paper',
};

const LABEL: Record<RpsChoice, string> = {
  rock: 'Rock ✊',
  paper: 'Paper ✋',
  scissors: 'Scissors ✌️',
};

function isValidChoice(val: unknown): val is RpsChoice {
  return val === 'rock' || val === 'paper' || val === 'scissors';
}

export class RpsEngine implements GameEngine<RockPaperScissorsState> {
  readonly gameId = 'rock-paper-scissors' as const;
  private state!: RockPaperScissorsState;
  private secretChoices: Record<string, RpsChoice> = {};

  start(ctx: GameRuntimeContext): RockPaperScissorsState {
    const ids = ctx.players.map((p) => p.id);
    const p1 = ids[0] ?? 'p1';
    const p2 = ids[1] ?? p1;
    const wins: Record<string, number> = {};
    for (const p of ctx.players) wins[p.id] = 0;

    this.secretChoices = {};
    this.state = {
      gameId: 'rock-paper-scissors',
      phase: 'choosing',
      player1Id: p1,
      player2Id: p2,
      lockedPlayerIds: [],
      revealedChoices: null,
      round: 1,
      targetWins: 3,
      wins,
      draws: 0,
      winnerId: null,
      isDraw: false,
      queuePlayerIds: ids.slice(2),
      lastActionText: 'Pick Rock, Paper, or Scissors!',
    };
    return this.getPublicState();
  }

  getPublicState(): RockPaperScissorsState {
    return {
      ...this.state,
      lockedPlayerIds: [...this.state.lockedPlayerIds],
      revealedChoices: this.state.revealedChoices ? { ...this.state.revealedChoices } : null,
      wins: { ...this.state.wins },
      queuePlayerIds: [...this.state.queuePlayerIds],
    };
  }

  handleAction(
    ctx: GameRuntimeContext,
    playerId: string,
    action: string,
    data?: unknown
  ): { ok: boolean; error?: string } {
    if (action === 'pick') {
      if (this.state.phase !== 'choosing') {
        return { ok: false, error: 'Round is not accepting picks right now.' };
      }
      if (playerId !== this.state.player1Id && playerId !== this.state.player2Id) {
        return { ok: false, error: 'You are spectating this round.' };
      }
      const payload = (data ?? {}) as { choice?: unknown };
      if (!isValidChoice(payload.choice)) {
        return { ok: false, error: 'Invalid choice.' };
      }

      this.secretChoices[playerId] = payload.choice;
      if (!this.state.lockedPlayerIds.includes(playerId)) {
        this.state.lockedPlayerIds.push(playerId);
      }

      const p1Choice = this.secretChoices[this.state.player1Id];
      const p2Choice = this.secretChoices[this.state.player2Id];

      // Wait until both active players have locked in
      if (!p1Choice || !p2Choice) {
        const name = ctx.players.find((p) => p.id === playerId)?.nickname ?? 'Player';
        this.state.lastActionText = `${name} locked in! Waiting for opponent…`;
        ctx.broadcastState(this.getPublicState());
        return { ok: true };
      }

      // Both locked — reveal!
      this.state.revealedChoices = {
        [this.state.player1Id]: p1Choice,
        [this.state.player2Id]: p2Choice,
      };

      const p1Name = ctx.players.find((p) => p.id === this.state.player1Id)?.nickname ?? 'P1';
      const p2Name = ctx.players.find((p) => p.id === this.state.player2Id)?.nickname ?? 'P2';

      if (p1Choice === p2Choice) {
        this.state.phase = 'reveal';
        this.state.isDraw = true;
        this.state.winnerId = null;
        this.state.draws += 1;
        this.state.lastActionText = `Tie! Both picked ${LABEL[p1Choice]}.`;
        ctx.broadcastState(this.getPublicState());
        return { ok: true };
      }

      const winnerId =
        BEATS[p1Choice] === p2Choice ? this.state.player1Id : this.state.player2Id;
      const winChoice = winnerId === this.state.player1Id ? p1Choice : p2Choice;
      const loseChoice = winnerId === this.state.player1Id ? p2Choice : p1Choice;
      const winName = winnerId === this.state.player1Id ? p1Name : p2Name;

      this.state.winnerId = winnerId;
      this.state.isDraw = false;
      this.state.wins[winnerId] = (this.state.wins[winnerId] ?? 0) + 1;
      ctx.awardScore(winnerId, 25);

      if (this.state.wins[winnerId] >= this.state.targetWins) {
        this.state.phase = 'finished';
        this.state.lastActionText = `🏆 ${winName} wins the match (${LABEL[winChoice]} beats ${LABEL[loseChoice]})!`;
        ctx.broadcastState(this.getPublicState());
        ctx.finishGame({
          gameId: 'rock-paper-scissors',
          gameName: 'Rock Paper Scissors',
          rankings: buildRankings(ctx.players, 'Mind Reader'),
          highlights: [
            {
              title: 'Match Champion',
              description: `${winName} reached ${this.state.wins[winnerId]} wins!`,
            },
            {
              title: 'Total Rounds',
              description: `${this.state.round} rounds · ${this.state.draws} ties`,
            },
          ],
          endedAt: Date.now(),
        });
        return { ok: true };
      }

      this.state.phase = 'reveal';
      this.state.lastActionText = `${winName} wins! ${LABEL[winChoice]} beats ${LABEL[loseChoice]}.`;
      ctx.broadcastState(this.getPublicState());
      return { ok: true };
    }

    if (action === 'next-round') {
      if (this.state.phase !== 'reveal') {
        return { ok: false, error: 'Cannot start next round right now.' };
      }
      const actor = ctx.players.find((p) => p.id === playerId);
      if (
        !actor?.isHost &&
        playerId !== this.state.player1Id &&
        playerId !== this.state.player2Id
      ) {
        return { ok: false, error: 'Only active players or the host can start the next round.' };
      }
      if (this.state.queuePlayerIds.length > 0 && this.state.winnerId) {
        const challenger = this.state.queuePlayerIds.shift()!;
        const loser =
          this.state.winnerId === this.state.player1Id
            ? this.state.player2Id
            : this.state.player1Id;
        this.state.queuePlayerIds.push(loser);
        this.state.player1Id = this.state.winnerId;
        this.state.player2Id = challenger;
      }

      this.secretChoices = {};
      this.state.round += 1;
      this.state.phase = 'choosing';
      this.state.lockedPlayerIds = [];
      this.state.revealedChoices = null;
      this.state.winnerId = null;
      this.state.isDraw = false;
      this.state.lastActionText = `Round ${this.state.round} — Pick fast!`;
      ctx.broadcastState(this.getPublicState());
      return { ok: true };
    }

    return { ok: false, error: 'Unknown action.' };
  }
}
