import crypto from 'node:crypto';
import {
  pickImposterWord,
  type GameResultSummary,
  type ImposterAward,
  type ImposterClueEntry,
  type ImposterEliminationInfo,
  type ImposterPhase,
  type ImposterPrivateState,
  type ImposterSettings,
  type ImposterState,
} from '@chaos/shared';
import { buildRankings, type GameEngine, type GameRuntimeContext } from '../engine';
import { sanitizeText } from '../../utils/moderation';

const DEFAULT_IMPOSTER_SETTINGS: ImposterSettings = {
  mode: 'classic',
  clueMode: 'text',
  imposterCount: 'auto',
  clueRounds: 2,
  clueDurationSeconds: 30,
  discussionDurationSeconds: 60,
  votingDurationSeconds: 30,
  category: 'all',
  difficulty: 'mixed',
  anonymousVoting: true,
  revealEliminatedRole: true,
  finalImposterGuess: true,
  customWords: [],
};

function shuffle<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = crypto.randomInt(0, i + 1);
    [arr[i], arr[j]] = [arr[j]!, arr[i]!];
  }
  return arr;
}

function normalizeWord(text: string): string {
  return text
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, '')
    .replace(/\s+/g, ' ');
}

export class ImposterEngine implements GameEngine<ImposterState> {
  public readonly gameId = 'imposter' as const;

  private settings: ImposterSettings = { ...DEFAULT_IMPOSTER_SETTINGS };
  private phase: ImposterPhase = 'ROLE_ASSIGNMENT';
  private round = 1;
  private categoryLabel = 'Mixed';
  private secretWord = '';
  private roles = new Map<string, 'innocent' | 'imposter'>();
  private confirmedPlayers = new Set<string>();
  private activePlayerIds: string[] = [];
  private eliminatedPlayerIds: string[] = [];
  private turnOrder: string[] = [];
  private currentTurnIndex = 0;
  private clues: ImposterClueEntry[] = [];
  private votes = new Map<string, string>();
  private allVotesHistory: Array<{ voterId: string; targetId: string }> = [];
  private tiedPlayerIds: string[] = [];
  private lastElimination: ImposterEliminationInfo | null = null;
  private finalGuessPlayerId: string | null = null;
  private finalGuessAttempt: { guess: string; correct: boolean } | null = null;
  private winningTeam: 'innocents' | 'imposters' | null = null;
  private winReason: string | null = null;
  private awards: ImposterAward[] = [];
  private startedAt = 0;
  private endsAt: number | null = null;
  private ended = false;
  private timer: NodeJS.Timeout | null = null;
  private usedWords: string[] = [];

  constructor(usedWords: string[] = []) {
    this.usedWords = usedWords;
  }

  private clearTimer() {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  }

  private resolveImposterCount(playerCount: number): number {
    const maxAllowed = Math.max(1, Math.floor((playerCount - 1) / 2));
    if (this.settings.imposterCount === 'auto') {
      if (playerCount <= 6) return 1;
      return Math.min(2, maxAllowed);
    }
    return Math.min(this.settings.imposterCount, maxAllowed);
  }

  start(ctx: GameRuntimeContext): ImposterState {
    this.clearTimer();
    this.ended = false;
    this.startedAt = Date.now();
    this.settings = {
      ...DEFAULT_IMPOSTER_SETTINGS,
      ...(ctx.settings.imposterSettings ?? {}),
    };

    const picked = pickImposterWord({
      category: this.settings.category,
      difficulty: this.settings.difficulty,
      customWords: this.settings.customWords,
      usedWords: this.usedWords,
    });
    this.secretWord = picked.word;
    this.categoryLabel = picked.categoryLabel;
    this.usedWords.push(this.secretWord);

    const playerIds = ctx.players.map((p) => p.id);
    this.activePlayerIds = [...playerIds];
    this.eliminatedPlayerIds = [];
    this.confirmedPlayers.clear();
    this.clues = [];
    this.votes.clear();
    this.allVotesHistory = [];
    this.tiedPlayerIds = [];
    this.lastElimination = null;
    this.finalGuessPlayerId = null;
    this.finalGuessAttempt = null;
    this.winningTeam = null;
    this.winReason = null;
    this.awards = [];

    const imposterTotal = this.resolveImposterCount(playerIds.length);
    const shuffledForRoles = shuffle(playerIds);
    const imposterSet = new Set(shuffledForRoles.slice(0, imposterTotal));

    this.roles.clear();
    for (const id of playerIds) {
      this.roles.set(id, imposterSet.has(id) ? 'imposter' : 'innocent');
    }

    this.turnOrder = shuffle(playerIds);
    this.currentTurnIndex = 0;
    this.round = 1;
    this.phase = 'ROLE_ASSIGNMENT';
    this.endsAt = null;

    this.sendAllPrivateStates(ctx);
    return this.getPublicState();
  }

  public getPrivateState(playerId: string): ImposterPrivateState {
    if (!this.roles.has(playerId)) {
      return {
        role: 'imposter',
        secretWord: null,
        confirmed: true,
        hasVoted: true,
        votedForId: null,
        isEliminated: true,
      };
    }
    const role = this.roles.get(playerId)!;
    return {
      role,
      secretWord: role === 'innocent' ? this.secretWord : null,
      confirmed: this.confirmedPlayers.has(playerId),
      hasVoted: this.votes.has(playerId),
      votedForId: this.votes.get(playerId) ?? null,
      isEliminated: this.eliminatedPlayerIds.includes(playerId),
    };
  }

  private sendPrivateState(ctx: GameRuntimeContext, playerId: string) {
    ctx.sendPrivateToPlayer(playerId, 'game:imposter:private', this.getPrivateState(playerId));
  }

  private sendAllPrivateStates(ctx: GameRuntimeContext) {
    for (const p of ctx.players) {
      this.sendPrivateState(ctx, p.id);
    }
  }

  onPlayerReconnect(ctx: GameRuntimeContext, playerId: string) {
    this.sendPrivateState(ctx, playerId);
  }

  /**
   * Authoritative server-side voice spoiler check:
   * Only punishes active Innocents who say the secret word aloud before FINAL_GUESS_PHASE.
   */
  public checkVoiceSpoiler(
    playerId: string,
    transcript: string
  ): { spoiled: boolean; reason?: string } {
    if (
      this.ended ||
      !this.secretWord ||
      this.phase === 'FINAL_GUESS_PHASE' ||
      this.phase === 'RESULTS_PHASE'
    ) {
      return { spoiled: false };
    }
    if (!this.activePlayerIds.includes(playerId)) {
      return { spoiled: false };
    }
    if (this.roles.get(playerId) !== 'innocent') {
      return { spoiled: false };
    }
    const normSecret = normalizeWord(this.secretWord);
    const normTranscript = normalizeWord(transcript);
    if (!normSecret || !normTranscript) return { spoiled: false };
    const escaped = normSecret.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const wholeWordRe = new RegExp(`(?:^|\\s)${escaped}(?:s|es)?(?:$|\\s)`, 'i');
    if (wholeWordRe.test(normTranscript)) {
      return {
        spoiled: true,
        reason: 'Said the secret Imposter word out loud in voice!',
      };
    }
    // Catch 1-letter speech-to-text slips on words >= 5 characters
    if (normSecret.length >= 5 && !normSecret.includes(' ')) {
      const tokens = normTranscript.split(/\s+/).filter(Boolean);
      for (const tok of tokens) {
        const cleanTok = tok.endsWith('s') && tok.length > 4 ? tok.slice(0, -1) : tok;
        if (Math.abs(cleanTok.length - normSecret.length) <= 1) {
          let diffs = 0;
          if (cleanTok.length === normSecret.length) {
            for (let i = 0; i < cleanTok.length; i++) {
              if (cleanTok[i] !== normSecret[i]) diffs++;
            }
          } else {
            const [shorter, longer] =
              cleanTok.length < normSecret.length ? [cleanTok, normSecret] : [normSecret, cleanTok];
            let i = 0;
            let j = 0;
            while (i < shorter.length && j < longer.length) {
              if (shorter[i] === longer[j]) {
                i++;
                j++;
              } else {
                diffs++;
                j++;
              }
            }
            diffs += longer.length - j + (shorter.length - i);
          }
          if (diffs <= 1) {
            return {
              spoiled: true,
              reason: 'Said the secret Imposter word out loud in voice!',
            };
          }
        }
      }
    }
    return { spoiled: false };
  }

  /** If the offending player is currently up to give a clue, skip their turn immediately. */
  public penalizeVoiceSpoiler(ctx: GameRuntimeContext, playerId: string): void {
    if (this.ended || this.phase !== 'CLUE_PHASE') return;
    const currentTurnPlayerId = this.turnOrder[this.currentTurnIndex];
    if (currentTurnPlayerId !== playerId) return;
    const player = ctx.players.find((p) => p.id === playerId);
    if (player) {
      this.clues.push({
        id: `clue-${crypto.randomUUID().slice(0, 8)}`,
        round: this.round,
        playerId: player.id,
        playerName: player.nickname,
        avatarId: player.avatarId,
        clue: '(Muted — spoiled the answer!)',
        skipped: true,
        submittedAt: Date.now(),
      });
    }
    this.advanceClueTurn(ctx);
  }

  getPublicState(): ImposterState {
    const currentTurnPlayerId =
      this.phase === 'CLUE_PHASE' ? (this.turnOrder[this.currentTurnIndex] ?? null) : null;
    const impostersRemaining = this.activePlayerIds.filter(
      (id) => this.roles.get(id) === 'imposter'
    ).length;

    const revealedRoles =
      this.phase === 'RESULTS_PHASE'
        ? Object.fromEntries(this.roles.entries())
        : null;

    return {
      gameId: 'imposter',
      mode: this.settings.mode,
      clueMode: this.settings.clueMode,
      phase: this.phase,
      round: this.round,
      totalClueRounds: this.settings.clueRounds,
      categoryLabel: this.categoryLabel,
      activePlayerIds: [...this.activePlayerIds],
      eliminatedPlayerIds: [...this.eliminatedPlayerIds],
      confirmedPlayerIds: [...this.confirmedPlayers],
      turnOrder: [...this.turnOrder],
      currentTurnIndex: this.currentTurnIndex,
      currentTurnPlayerId,
      clues: [...this.clues],
      votedPlayerIds: [...this.votes.keys()],
      tiedPlayerIds: [...this.tiedPlayerIds],
      lastElimination: this.lastElimination,
      finalGuessPlayerId: this.finalGuessPlayerId,
      finalGuessAttempt: this.finalGuessAttempt,
      winningTeam: this.winningTeam,
      winReason: this.winReason,
      secretWord: this.phase === 'RESULTS_PHASE' ? this.secretWord : null,
      revealedRoles,
      awards: this.awards,
      impostersRemaining,
      startedAt: this.startedAt,
      endsAt: this.endsAt,
    };
  }

  private beginCluePhase(ctx: GameRuntimeContext) {
    this.clearTimer();
    this.phase = 'CLUE_PHASE';
    // Keep turnOrder filtered to active players
    this.turnOrder = this.turnOrder.filter((id) => this.activePlayerIds.includes(id));
    if (this.turnOrder.length === 0) {
      this.finishWithOutcome(ctx, 'imposters', 'No active players left.');
      return;
    }
    this.currentTurnIndex = 0;
    this.scheduleClueTurnTimer(ctx);
    ctx.broadcastState(this.getPublicState());
  }

  private scheduleClueTurnTimer(ctx: GameRuntimeContext) {
    this.clearTimer();
    const durationMs = this.settings.clueDurationSeconds * 1000;
    this.endsAt = Date.now() + durationMs;
    const expectedRound = this.round;
    const expectedTurn = this.currentTurnIndex;

    this.timer = setTimeout(() => {
      if (
        this.ended ||
        this.phase !== 'CLUE_PHASE' ||
        this.round !== expectedRound ||
        this.currentTurnIndex !== expectedTurn
      ) {
        return;
      }
      const timedOutPlayerId = this.turnOrder[this.currentTurnIndex];
      const player = ctx.players.find((p) => p.id === timedOutPlayerId);
      if (timedOutPlayerId && player) {
        this.clues.push({
          id: `clue-${crypto.randomUUID().slice(0, 8)}`,
          round: this.round,
          playerId: player.id,
          playerName: player.nickname,
          avatarId: player.avatarId,
          clue: '(Timed out)',
          skipped: true,
          submittedAt: Date.now(),
        });
      }
      this.advanceClueTurn(ctx);
    }, durationMs);
  }

  private advanceClueTurn(ctx: GameRuntimeContext) {
    if (this.currentTurnIndex + 1 < this.turnOrder.length) {
      this.currentTurnIndex += 1;
      this.scheduleClueTurnTimer(ctx);
      ctx.broadcastState(this.getPublicState());
      return;
    }

    if (this.round < this.settings.clueRounds) {
      this.round += 1;
      this.currentTurnIndex = 0;
      this.scheduleClueTurnTimer(ctx);
      ctx.broadcastState(this.getPublicState());
      return;
    }

    this.beginDiscussionPhase(ctx);
  }

  private beginDiscussionPhase(ctx: GameRuntimeContext) {
    this.clearTimer();
    this.phase = 'DISCUSSION_PHASE';
    const durationMs = this.settings.discussionDurationSeconds * 1000;
    this.endsAt = Date.now() + durationMs;
    ctx.broadcastState(this.getPublicState());

    this.timer = setTimeout(() => {
      if (this.ended || this.phase !== 'DISCUSSION_PHASE') return;
      this.beginVotingPhase(ctx, false);
    }, durationMs);
  }

  private beginVotingPhase(ctx: GameRuntimeContext, isRevote: boolean) {
    this.clearTimer();
    this.votes.clear();
    this.phase = isRevote ? 'REVOTE_PHASE' : 'VOTING_PHASE';
    if (!isRevote) {
      this.tiedPlayerIds = [];
    }
    const durationMs = this.settings.votingDurationSeconds * 1000;
    this.endsAt = Date.now() + durationMs;

    for (const pid of this.activePlayerIds) {
      this.sendPrivateState(ctx, pid);
    }
    ctx.broadcastState(this.getPublicState());

    this.timer = setTimeout(() => {
      if (this.ended) return;
      if (this.phase === 'VOTING_PHASE' || this.phase === 'REVOTE_PHASE') {
        this.tallyVotes(ctx);
      }
    }, durationMs);
  }

  private tallyVotes(ctx: GameRuntimeContext) {
    this.clearTimer();
    const counts: Record<string, number> = {};
    const votersByTarget: Record<string, string[]> = {};

    for (const [voterId, targetId] of this.votes.entries()) {
      counts[targetId] = (counts[targetId] ?? 0) + 1;
      if (!votersByTarget[targetId]) votersByTarget[targetId] = [];
      const voterName = ctx.players.find((p) => p.id === voterId)?.nickname ?? 'Player';
      votersByTarget[targetId]!.push(voterName);
      this.allVotesHistory.push({ voterId, targetId });
    }

    let maxVotes = 0;
    for (const count of Object.values(counts)) {
      if (count > maxVotes) maxVotes = count;
    }

    const topTargets =
      maxVotes > 0
        ? Object.entries(counts)
            .filter(([, count]) => count === maxVotes)
            .map(([id]) => id)
        : [];

    // Tie in initial voting -> Revote
    if (topTargets.length > 1 && this.phase === 'VOTING_PHASE') {
      this.tiedPlayerIds = topTargets;
      this.beginVotingPhase(ctx, true);
      return;
    }

    // No votes or tie in revote -> No elimination
    if (topTargets.length !== 1) {
      this.lastElimination = null;
      this.phase = 'ELIMINATION_PHASE';
      this.endsAt = Date.now() + 4000;
      ctx.broadcastState(this.getPublicState());

      this.timer = setTimeout(() => {
        if (this.ended || this.phase !== 'ELIMINATION_PHASE') return;
        this.round = 1;
        this.beginCluePhase(ctx);
      }, 4000);
      return;
    }

    const eliminatedId = topTargets[0]!;
    const eliminatedPlayer = ctx.players.find((p) => p.id === eliminatedId);
    const eliminatedRole = this.roles.get(eliminatedId) ?? 'innocent';

    this.activePlayerIds = this.activePlayerIds.filter((id) => id !== eliminatedId);
    if (!this.eliminatedPlayerIds.includes(eliminatedId)) {
      this.eliminatedPlayerIds.push(eliminatedId);
    }

    this.lastElimination = {
      playerId: eliminatedId,
      nickname: eliminatedPlayer?.nickname ?? 'Player',
      avatarId: eliminatedPlayer?.avatarId ?? 'fox',
      role: this.settings.revealEliminatedRole ? eliminatedRole : null,
      wasImposter: this.settings.revealEliminatedRole ? eliminatedRole === 'imposter' : null,
      voteCounts: counts,
      votersByTarget: this.settings.anonymousVoting ? undefined : votersByTarget,
    };

    this.sendPrivateState(ctx, eliminatedId);
    this.phase = 'ELIMINATION_PHASE';
    this.endsAt = Date.now() + 4500;
    ctx.broadcastState(this.getPublicState());

    this.timer = setTimeout(() => {
      if (this.ended || this.phase !== 'ELIMINATION_PHASE') return;
      this.resolveAfterElimination(ctx, eliminatedId, eliminatedRole);
    }, 4500);
  }

  private resolveAfterElimination(
    ctx: GameRuntimeContext,
    eliminatedId: string,
    eliminatedRole: 'innocent' | 'imposter'
  ) {
    const impostersLeft = this.activePlayerIds.filter(
      (id) => this.roles.get(id) === 'imposter'
    ).length;
    const innocentsLeft = this.activePlayerIds.filter(
      (id) => this.roles.get(id) === 'innocent'
    ).length;

    if (impostersLeft === 0) {
      if (this.settings.finalImposterGuess && eliminatedRole === 'imposter') {
        this.beginFinalGuessPhase(ctx, eliminatedId);
        return;
      }
      this.finishWithOutcome(ctx, 'innocents', 'All Imposters were eliminated!');
      return;
    }

    if (impostersLeft >= innocentsLeft) {
      this.finishWithOutcome(
        ctx,
        'imposters',
        'Imposters equaled or outnumbered the Innocents!'
      );
      return;
    }

    this.round = 1;
    this.beginCluePhase(ctx);
  }

  private beginFinalGuessPhase(ctx: GameRuntimeContext, imposterId: string) {
    this.clearTimer();
    this.phase = 'FINAL_GUESS_PHASE';
    this.finalGuessPlayerId = imposterId;
    const durationMs = 25_000;
    this.endsAt = Date.now() + durationMs;
    ctx.broadcastState(this.getPublicState());

    this.timer = setTimeout(() => {
      if (this.ended || this.phase !== 'FINAL_GUESS_PHASE') return;
      this.finishWithOutcome(
        ctx,
        'innocents',
        'The caught Imposter ran out of time on their final guess!'
      );
    }, durationMs);
  }

  private buildAwards(ctx: GameRuntimeContext): ImposterAward[] {
    const awards: ImposterAward[] = [];
    const votesAgainst: Record<string, number> = {};
    const correctVotesByVoter: Record<string, number> = {};
    const wrongVotesByVoter: Record<string, number> = {};

    for (const v of this.allVotesHistory) {
      votesAgainst[v.targetId] = (votesAgainst[v.targetId] ?? 0) + 1;
      const targetRole = this.roles.get(v.targetId);
      if (targetRole === 'imposter') {
        correctVotesByVoter[v.voterId] = (correctVotesByVoter[v.voterId] ?? 0) + 1;
      } else {
        wrongVotesByVoter[v.voterId] = (wrongVotesByVoter[v.voterId] ?? 0) + 1;
      }
    }

    const topBy = (map: Record<string, number>) => {
      const entries = Object.entries(map).sort((a, b) => b[1] - a[1]);
      return entries[0];
    };

    const bestDet = topBy(correctVotesByVoter);
    if (bestDet) {
      const p = ctx.players.find((pl) => pl.id === bestDet[0]);
      if (p) {
        awards.push({
          title: 'Best Detective',
          playerId: p.id,
          nickname: p.nickname,
          description: `Locked onto an Imposter ${bestDet[1]} time(s).`,
        });
      }
    }

    const mostAccused = topBy(votesAgainst);
    if (mostAccused) {
      const p = ctx.players.find((pl) => pl.id === mostAccused[0]);
      if (p) {
        awards.push({
          title: this.roles.get(p.id) === 'imposter' ? 'Most Suspicious' : 'Most Accused',
          playerId: p.id,
          nickname: p.nickname,
          description: `Attracted ${mostAccused[1]} total vote(s) under pressure.`,
        });
      }
    }

    const worstDet = topBy(wrongVotesByVoter);
    if (worstDet && worstDet[0] !== bestDet?.[0]) {
      const p = ctx.players.find((pl) => pl.id === worstDet[0]);
      if (p) {
        awards.push({
          title: 'Worst Detective',
          playerId: p.id,
          nickname: p.nickname,
          description: 'Accused innocent teammates with full confidence.',
        });
      }
    }

    if (this.winningTeam === 'imposters') {
      const imp = ctx.players.find((p) => this.roles.get(p.id) === 'imposter');
      if (imp) {
        awards.push({
          title: 'Master Bluffer',
          playerId: imp.id,
          nickname: imp.nickname,
          description: 'Fooled the table and secured the Imposter victory.',
        });
      }
    }

    return awards;
  }

  private finishWithOutcome(
    ctx: GameRuntimeContext,
    winner: 'innocents' | 'imposters',
    reason: string
  ) {
    if (this.ended) return;
    this.ended = true;
    this.clearTimer();

    this.winningTeam = winner;
    this.winReason = reason;
    this.phase = 'RESULTS_PHASE';
    this.endsAt = null;
    this.awards = this.buildAwards(ctx);

    // Award points
    for (const p of ctx.players) {
      const role = this.roles.get(p.id);
      if (
        (winner === 'innocents' && role === 'innocent') ||
        (winner === 'imposters' && role === 'imposter')
      ) {
        ctx.awardScore(p.id, 150);
      }
    }
    for (const v of this.allVotesHistory) {
      if (this.roles.get(v.targetId) === 'imposter' && this.roles.get(v.voterId) === 'innocent') {
        ctx.awardScore(v.voterId, 50);
      }
    }

    ctx.broadcastState(this.getPublicState());

    const summary: GameResultSummary = {
      gameId: 'imposter',
      gameName: 'Imposter',
      rankings: buildRankings(ctx.players, winner === 'imposters' ? 'Master Bluffer' : 'Top Detective'),
      highlights: [
        {
          title: winner === 'imposters' ? 'Imposters Win!' : 'Innocents Win!',
          description: `${reason} Secret word: ${this.secretWord}`,
        },
        ...this.awards.map((a) => ({
          title: `${a.title}: ${a.nickname}`,
          description: a.description,
        })),
      ],
      endedAt: Date.now(),
    };

    ctx.finishGame(summary);
  }

  handleAction(
    ctx: GameRuntimeContext,
    playerId: string,
    action: string,
    data?: unknown
  ): { ok: boolean; error?: string } {
    if (this.ended) {
      return { ok: false, error: 'Game has already ended.' };
    }

    if (action === 'confirm-role') {
      if (this.phase !== 'ROLE_ASSIGNMENT') {
        return { ok: false, error: 'Not in role assignment phase.' };
      }
      if (!this.activePlayerIds.includes(playerId)) {
        return { ok: false, error: 'Not an active player.' };
      }
      this.confirmedPlayers.add(playerId);
      this.sendPrivateState(ctx, playerId);

      const connectedActive = this.activePlayerIds.filter((id) => {
        const pl = ctx.players.find((p) => p.id === id);
        return pl && pl.presence !== 'disconnected';
      });
      const everyoneConfirmed =
        connectedActive.length > 0 && connectedActive.every((id) => this.confirmedPlayers.has(id));

      if (everyoneConfirmed) {
        this.beginCluePhase(ctx);
      } else {
        ctx.broadcastState(this.getPublicState());
      }
      return { ok: true };
    }

    if (action === 'submit-clue') {
      return this.handleClueSubmission(ctx, playerId, data);
    }

    if (action === 'finish-clue-turn') {
      if (this.phase !== 'CLUE_PHASE' || this.settings.clueMode !== 'voice') {
        return { ok: false, error: 'Voice clue turn is not active.' };
      }
      const currentTurnPlayerId = this.turnOrder[this.currentTurnIndex];
      const caller = ctx.players.find((p) => p.id === playerId);
      if (currentTurnPlayerId !== playerId && !caller?.isHost) {
        return { ok: false, error: 'Only the current speaker or host can advance the turn.' };
      }
      const speaker = ctx.players.find((p) => p.id === currentTurnPlayerId);
      if (speaker) {
        const alreadyLogged = this.clues.some(
          (c) => c.round === this.round && c.playerId === speaker.id
        );
        if (!alreadyLogged) {
          this.clues.push({
            id: `clue-${crypto.randomUUID().slice(0, 8)}`,
            round: this.round,
            playerId: speaker.id,
            playerName: speaker.nickname,
            avatarId: speaker.avatarId,
            clue: '🎤 Spoken aloud',
            skipped: false,
            submittedAt: Date.now(),
          });
        }
      }
      this.advanceClueTurn(ctx);
      return { ok: true };
    }

    if (action === 'proceed-to-vote') {
      if (this.phase !== 'DISCUSSION_PHASE') {
        return { ok: false, error: 'Not in discussion phase.' };
      }
      const player = ctx.players.find((p) => p.id === playerId);
      if (!player?.isHost) {
        return { ok: false, error: 'Only the host can start voting early.' };
      }
      this.beginVotingPhase(ctx, false);
      return { ok: true };
    }

    if (action === 'final-guess') {
      return this.handleFinalGuess(ctx, playerId, data);
    }

    return { ok: false, error: 'Unsupported action for Imposter.' };
  }

  handleSubmit(
    ctx: GameRuntimeContext,
    playerId: string,
    payload: unknown
  ): { ok: boolean; error?: string } {
    if (this.phase === 'CLUE_PHASE') {
      return this.handleClueSubmission(ctx, playerId, payload);
    }
    if (this.phase === 'FINAL_GUESS_PHASE') {
      return this.handleFinalGuess(ctx, playerId, payload);
    }
    return { ok: false, error: 'Submissions are not open in this phase.' };
  }

  private handleClueSubmission(
    ctx: GameRuntimeContext,
    playerId: string,
    payload: unknown
  ): { ok: boolean; error?: string } {
    if (this.ended || this.phase !== 'CLUE_PHASE') {
      return { ok: false, error: 'Clues can only be submitted during the Clue Phase.' };
    }
    if (!this.activePlayerIds.includes(playerId)) {
      return { ok: false, error: 'Eliminated players cannot submit clues.' };
    }
    const currentTurnPlayerId = this.turnOrder[this.currentTurnIndex];
    if (currentTurnPlayerId !== playerId) {
      return { ok: false, error: 'It is not your turn to give a clue.' };
    }

    const alreadySubmittedThisRound = this.clues.some(
      (c) => c.round === this.round && c.playerId === playerId
    );
    if (alreadySubmittedThisRound) {
      return { ok: false, error: 'You already submitted a clue this round.' };
    }

    const raw =
      typeof payload === 'object' && payload !== null && 'clue' in payload
        ? String((payload as { clue: unknown }).clue ?? '')
        : '';
    const cleaned = sanitizeText(raw.trim());
    if (cleaned.length < 1 || cleaned.length > 48) {
      return { ok: false, error: 'Clue must be between 1 and 48 characters.' };
    }

    const normClue = normalizeWord(cleaned);
    const normSecret = normalizeWord(this.secretWord);
    if (
      normSecret.length > 0 &&
      (normClue === normSecret || (normSecret.length >= 3 && normClue.includes(normSecret)))
    ) {
      return { ok: false, error: "Don't include the secret word in your clue!" };
    }

    const player = ctx.players.find((p) => p.id === playerId);
    if (!player) {
      return { ok: false, error: 'Player not found.' };
    }

    this.clues.push({
      id: `clue-${crypto.randomUUID().slice(0, 8)}`,
      round: this.round,
      playerId: player.id,
      playerName: player.nickname,
      avatarId: player.avatarId,
      clue: cleaned,
      skipped: false,
      submittedAt: Date.now(),
    });

    this.advanceClueTurn(ctx);
    return { ok: true };
  }

  handleVote(
    ctx: GameRuntimeContext,
    playerId: string,
    payload: unknown
  ): { ok: boolean; error?: string } {
    if (this.ended || (this.phase !== 'VOTING_PHASE' && this.phase !== 'REVOTE_PHASE')) {
      return { ok: false, error: 'Voting is not currently open.' };
    }
    if (!this.activePlayerIds.includes(playerId)) {
      return { ok: false, error: 'Eliminated players cannot vote.' };
    }
    if (this.votes.has(playerId)) {
      return { ok: false, error: 'You have already locked in your vote.' };
    }

    const targetId =
      typeof payload === 'object' && payload !== null && 'targetPlayerId' in payload
        ? String((payload as { targetPlayerId: unknown }).targetPlayerId ?? '')
        : '';

    if (!targetId || targetId === playerId) {
      return { ok: false, error: 'You cannot vote for yourself.' };
    }
    if (!this.activePlayerIds.includes(targetId)) {
      return { ok: false, error: 'Invalid vote target.' };
    }
    if (this.phase === 'REVOTE_PHASE' && !this.tiedPlayerIds.includes(targetId)) {
      return { ok: false, error: 'During a revote, you can only vote for tied players.' };
    }

    this.votes.set(playerId, targetId);
    this.sendPrivateState(ctx, playerId);

    const eligibleVoters = this.activePlayerIds.filter((id) => {
      if (this.phase === 'REVOTE_PHASE' && this.tiedPlayerIds.length === 1) return false;
      const pl = ctx.players.find((p) => p.id === id);
      return pl && pl.presence !== 'disconnected';
    });

    const allVoted =
      eligibleVoters.length > 0 && eligibleVoters.every((id) => this.votes.has(id));

    if (allVoted) {
      this.tallyVotes(ctx);
    } else {
      ctx.broadcastState(this.getPublicState());
    }

    return { ok: true };
  }

  private handleFinalGuess(
    ctx: GameRuntimeContext,
    playerId: string,
    payload: unknown
  ): { ok: boolean; error?: string } {
    if (this.ended || this.phase !== 'FINAL_GUESS_PHASE') {
      return { ok: false, error: 'Not in final guess phase.' };
    }
    if (this.finalGuessPlayerId !== playerId) {
      return { ok: false, error: 'Only the caught Imposter can submit the final guess.' };
    }
    if (this.finalGuessAttempt) {
      return { ok: false, error: 'Final guess already submitted.' };
    }

    const raw =
      typeof payload === 'object' && payload !== null && 'guess' in payload
        ? String((payload as { guess: unknown }).guess ?? '')
        : '';
    const cleaned = sanitizeText(raw.trim());
    if (!cleaned) {
      return { ok: false, error: 'Enter your guess for the secret word.' };
    }

    const correct = normalizeWord(cleaned) === normalizeWord(this.secretWord);
    this.finalGuessAttempt = { guess: cleaned, correct };

    if (correct) {
      this.finishWithOutcome(
        ctx,
        'imposters',
        `Caught Imposter guessed the secret word "${this.secretWord}"!`
      );
    } else {
      this.finishWithOutcome(
        ctx,
        'innocents',
        `Caught Imposter guessed "${cleaned}" and missed!`
      );
    }

    return { ok: true };
  }

  cleanup() {
    this.clearTimer();
  }
}
