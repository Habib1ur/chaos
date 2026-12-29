import type {
  DoodlPoint,
  DoodlPrivateState,
  DoodlSettings,
  DoodlState,
  DoodlStroke,
  DoodlTool,
} from '@chaos/shared';
import { buildRankings, type GameEngine, type GameRuntimeContext } from '../engine';
import { sanitizeText } from '../../utils/moderation';
import {
  containsSecretSpoiler,
  createInitialHint,
  evaluateGuess,
  pickDoodlWordOptions,
  revealOneHintLetter,
} from './doodlWords';

const DEFAULT_DOODL_SETTINGS: DoodlSettings = {
  language: 'en',
  categories: ['random'],
  rounds: 3,
  drawTime: 80,
  hintsCount: 2,
  customWords: [],
  useCustomWordsOnly: false,
  allowCustomPlayerWord: true,
};

const GUESS_POINTS = [100, 80, 60, 40] as const;
const MAX_STROKES_PER_TURN = 400;
const MAX_POINTS_PER_STROKE = 600;
const VALID_TOOLS = new Set<DoodlTool>([
  'pencil',
  'marker',
  'spray',
  'fill',
  'line',
  'arrow',
  'rect',
  'circle',
  'triangle',
  'star',
  'eraser',
]);
const SHAPE_TOOLS = new Set<DoodlTool>([
  'line',
  'arrow',
  'rect',
  'circle',
  'triangle',
  'star',
]);
const HEX_COLOR_RE = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;

export class DoodlEngine implements GameEngine<DoodlState> {
  readonly gameId = 'doodl' as const;
  private state!: DoodlState;
  private secretWord: string | null = null;
  private wordOptions: string[] = [];
  private usedWords = new Set<string>();
  private strokes: DoodlStroke[] = [];
  private undoneStrokes: DoodlStroke[] = [];
  private drawerIndex = 0;
  private drawStartedAt = 0;
  private drawerPoints: Record<string, number> = {};
  private timers: NodeJS.Timeout[] = [];
  private hintTimers: NodeJS.Timeout[] = [];

  private getSettings(ctx: GameRuntimeContext): DoodlSettings {
    return {
      ...DEFAULT_DOODL_SETTINGS,
      ...(ctx.settings.doodlSettings ?? {}),
    };
  }

  start(ctx: GameRuntimeContext): DoodlState {
    const settings = this.getSettings(ctx);
    const turnOrder = ctx.players.map((p) => p.id);
    this.drawerIndex = 0;
    this.usedWords.clear();
    this.strokes = [];
    this.undoneStrokes = [];
    this.drawerPoints = {};

    this.state = {
      gameId: 'doodl',
      phase: 'WORD_SELECTION',
      round: 1,
      totalRounds: settings.rounds,
      turnOrder,
      currentDrawerId: turnOrder[0] ?? null,
      currentDrawerName: ctx.players[0]?.nickname ?? null,
      wordHint: '',
      wordLength: 0,
      guessedPlayerIds: [],
      roundScores: {},
      revealedWord: null,
      roundEndReason: null,
      endsAt: null,
    };

    this.beginWordSelection(ctx);
    return this.getPublicState();
  }

  getPublicState(): DoodlState {
    return {
      ...this.state,
      turnOrder: [...this.state.turnOrder],
      guessedPlayerIds: [...this.state.guessedPlayerIds],
      roundScores: { ...this.state.roundScores },
    };
  }

  getPrivateState(playerId: string): DoodlPrivateState {
    if (playerId !== this.state.currentDrawerId) {
      return { wordOptions: [], secretWord: null };
    }
    return {
      wordOptions: [...this.wordOptions],
      secretWord: this.secretWord,
    };
  }

  getStrokes(): DoodlStroke[] {
    return this.strokes.map((s) => ({ ...s, points: [...s.points] }));
  }

  onPlayerReconnect(ctx: GameRuntimeContext, playerId: string): void {
    ctx.sendPrivateToPlayer(playerId, 'game:doodl:private', this.getPrivateState(playerId));
    ctx.sendPrivateToPlayer(playerId, 'doodl:drawing:sync', { strokes: this.getStrokes() });
  }

  /**
   * Authoritative server-side voice spoiler check for Doodl:
   * Punishes the drawer or any player who already guessed the word if they say it aloud in voice.
   */
  public checkVoiceSpoiler(
    playerId: string,
    transcript: string
  ): { spoiled: boolean; reason?: string } {
    if (this.state.phase !== 'DRAWING' || !this.secretWord) {
      return { spoiled: false };
    }
    const knowsAnswer =
      playerId === this.state.currentDrawerId ||
      this.state.guessedPlayerIds.includes(playerId);
    if (!knowsAnswer) {
      return { spoiled: false };
    }
    if (containsSecretSpoiler(transcript, this.secretWord)) {
      return {
        spoiled: true,
        reason:
          playerId === this.state.currentDrawerId
            ? 'The artist said the secret Doodl word out loud in voice!'
            : 'Spoiled the secret Doodl word in voice after guessing!',
      };
    }
    return { spoiled: false };
  }

  /** If the artist spoiled their own drawing word, forfeit the turn immediately. */
  public penalizeVoiceSpoiler(ctx: GameRuntimeContext, playerId: string): void {
    if (this.state.phase !== 'DRAWING') return;
    if (playerId === this.state.currentDrawerId) {
      this.drawerPoints[playerId] = 0;
      this.state.roundScores[playerId] = 0;
      this.endDrawingTurn(ctx, 'time_up');
    }
  }

  syncStrokesToRoom(ctx: GameRuntimeContext): void {
    const strokes = this.getStrokes();
    for (const p of ctx.players) {
      ctx.sendPrivateToPlayer(p.id, 'doodl:drawing:sync', { strokes });
    }
  }

  private areAllActiveGuessersDone(ctx: GameRuntimeContext, drawerId: string | null): boolean {
    const connectedGuessers = ctx.players.filter(
      (p) => p.id !== drawerId && p.presence !== 'disconnected'
    );
    const connectedHumans = connectedGuessers.filter((p) => !p.isBot);
    const target = connectedHumans.length > 0 ? connectedHumans : connectedGuessers;
    return (
      target.length > 0 &&
      target.every((p) => this.state.guessedPlayerIds.includes(p.id))
    );
  }

  onPlayerLeave(ctx: GameRuntimeContext, playerId: string): void {
    const removedIdx = this.state.turnOrder.indexOf(playerId);
    this.state.turnOrder = this.state.turnOrder.filter((id) => id !== playerId);
    if (removedIdx >= 0 && removedIdx <= this.drawerIndex) {
      this.drawerIndex = Math.max(-1, this.drawerIndex - 1);
    }
    const remainingPlayers = ctx.players.filter((p) => p.id !== playerId);
    if (remainingPlayers.length < 2 && this.state.phase !== 'GAME_END') {
      this.finishDoodl({ ...ctx, players: remainingPlayers });
      return;
    }
    if (
      playerId === this.state.currentDrawerId &&
      (this.state.phase === 'WORD_SELECTION' || this.state.phase === 'DRAWING')
    ) {
      this.endDrawingTurn(ctx, 'drawer_left');
      return;
    }
    if (
      this.state.phase === 'DRAWING' &&
      this.areAllActiveGuessersDone({ ...ctx, players: remainingPlayers }, this.state.currentDrawerId)
    ) {
      const drawerId = this.state.currentDrawerId;
      if (drawerId) {
        this.state.roundScores[drawerId] = (this.state.roundScores[drawerId] ?? 0) + 25;
        this.drawerPoints[drawerId] = (this.drawerPoints[drawerId] ?? 0) + 25;
        ctx.awardScore(drawerId, 25);
      }
      this.endDrawingTurn(ctx, 'all_guessed');
    }
  }

  isCurrentDrawer(playerId: string): boolean {
    return this.state.phase === 'DRAWING' && this.state.currentDrawerId === playerId;
  }

  handleAction(
    ctx: GameRuntimeContext,
    playerId: string,
    action: string,
    data?: unknown
  ): { ok: boolean; error?: string } {
    const player = ctx.players.find((p) => p.id === playerId);
    if (!player) return { ok: false, error: 'Player not found in room.' };

    if (action === 'select-word') {
      if (this.state.phase !== 'WORD_SELECTION') {
        return { ok: false, error: 'Not currently selecting a word.' };
      }
      if (playerId !== this.state.currentDrawerId) {
        return { ok: false, error: 'Only the drawer can select a word.' };
      }
      const rawWord = String((data as { word?: unknown })?.word ?? '').trim();
      const settings = this.getSettings(ctx);
      const isValidChoice = this.wordOptions.includes(rawWord);
      if (!isValidChoice && !settings.allowCustomPlayerWord) {
        return { ok: false, error: 'Invalid word selection.' };
      }
      const cleaned = sanitizeText(rawWord);
      if (cleaned.length < 2 || cleaned.length > 32) {
        return { ok: false, error: 'Word must be between 2 and 32 characters.' };
      }
      this.startDrawingPhase(ctx, cleaned);
      return { ok: true };
    }

    if (action === 'sync') {
      ctx.sendPrivateToPlayer(playerId, 'game:doodl:private', this.getPrivateState(playerId));
      ctx.sendPrivateToPlayer(playerId, 'doodl:drawing:sync', { strokes: this.getStrokes() });
      return { ok: true };
    }

    if (action === 'end-turn' || action === 'skip-drawer') {
      if (this.state.phase !== 'DRAWING' && this.state.phase !== 'WORD_SELECTION') {
        return { ok: false, error: 'No active turn to skip.' };
      }
      if (playerId !== this.state.currentDrawerId && !player.isHost) {
        return { ok: false, error: 'Only the drawer or host can end the turn.' };
      }
      this.endDrawingTurn(ctx, this.state.phase === 'WORD_SELECTION' ? 'drawer_left' : 'time_up');
      return { ok: true };
    }

    return { ok: false, error: `Unknown action: ${action}` };
  }

  handleSubmit(
    ctx: GameRuntimeContext,
    playerId: string,
    payload: unknown
  ): { ok: boolean; error?: string } {
    const text = String((payload as { guess?: unknown; text?: unknown })?.guess ?? (payload as { text?: unknown })?.text ?? '');
    const res = this.evaluateAndApplyGuess(ctx, playerId, text);
    if (res.status === 'inactive') {
      return { ok: false, error: 'Guessing is not active right now.' };
    }
    if (res.status === 'drawer-blocked') {
      return { ok: false, error: 'You are the drawer this turn.' };
    }
    if (res.status === 'already-guessed') {
      return { ok: false, error: 'You already guessed this word!' };
    }
    return { ok: true };
  }

  evaluateAndApplyGuess(
    ctx: GameRuntimeContext,
    playerId: string,
    rawText: string
  ): {
    status:
      | 'exact'
      | 'close'
      | 'miss'
      | 'drawer-blocked'
      | 'spoiler-blocked'
      | 'already-guessed'
      | 'inactive';
    points?: number;
  } {
    if (this.state.phase !== 'DRAWING' || !this.secretWord) {
      return { status: 'inactive' };
    }
    if (playerId === this.state.currentDrawerId) {
      if (containsSecretSpoiler(rawText, this.secretWord)) {
        return { status: 'drawer-blocked' };
      }
      return { status: 'miss' };
    }
    if (this.state.guessedPlayerIds.includes(playerId)) {
      if (containsSecretSpoiler(rawText, this.secretWord)) {
        return { status: 'spoiler-blocked' };
      }
      return { status: 'already-guessed' };
    }

    const result = evaluateGuess(rawText, this.secretWord);
    if (result === 'exact') {
      const guessRank = this.state.guessedPlayerIds.length;
      const basePoints = GUESS_POINTS[guessRank] ?? 40;
      const settings = this.getSettings(ctx);

      let remainingRatio = 0;
      if (settings.drawTime === 0) {
        const elapsedMs = this.drawStartedAt ? Math.max(0, Date.now() - this.drawStartedAt) : 60_000;
        remainingRatio = Math.max(0, Math.min(1, 1 - elapsedMs / 60_000));
      } else {
        const totalMs = settings.drawTime * 1000;
        const remainingMs = this.state.endsAt ? Math.max(0, this.state.endsAt - Date.now()) : 0;
        remainingRatio = Math.max(0, Math.min(1, remainingMs / totalMs));
      }
      const speedMultiplier = 1 + 2 * remainingRatio * remainingRatio;
      const points = Math.round(basePoints * speedMultiplier);

      this.state.guessedPlayerIds.push(playerId);
      this.state.roundScores[playerId] = (this.state.roundScores[playerId] ?? 0) + points;
      ctx.awardScore(playerId, points);

      const drawerId = this.state.currentDrawerId;
      if (drawerId) {
        this.state.roundScores[drawerId] = (this.state.roundScores[drawerId] ?? 0) + 25;
        this.drawerPoints[drawerId] = (this.drawerPoints[drawerId] ?? 0) + 25;
        ctx.awardScore(drawerId, 25);
      }

      const allGuessed = this.areAllActiveGuessersDone(ctx, drawerId);

      if (allGuessed) {
        if (drawerId) {
          this.state.roundScores[drawerId] = (this.state.roundScores[drawerId] ?? 0) + 25;
          this.drawerPoints[drawerId] = (this.drawerPoints[drawerId] ?? 0) + 25;
          ctx.awardScore(drawerId, 25);
        }
        this.endDrawingTurn(ctx, 'all_guessed');
      } else {
        ctx.broadcastState(this.getPublicState());
      }

      return { status: 'exact', points };
    }

    if (result === 'close') {
      return { status: 'close' };
    }

    return { status: 'miss' };
  }

  // ---- Live Canvas Stroke Methods ----

  startStroke(
    playerId: string,
    payload: {
      id: string;
      tool: DoodlTool;
      color: string;
      size: number;
      point: DoodlPoint;
      filled?: boolean;
      opacity?: number;
      mirror?: boolean;
    }
  ): DoodlStroke | null {
    if (this.state.phase !== 'DRAWING' || playerId !== this.state.currentDrawerId) {
      return null;
    }
    if (this.strokes.length >= MAX_STROKES_PER_TURN) {
      return null;
    }
    if (!payload || typeof payload !== 'object') {
      return null;
    }
    if (typeof payload.id !== 'string' || payload.id.length === 0 || payload.id.length > 64) {
      return null;
    }
    if (!VALID_TOOLS.has(payload.tool)) {
      return null;
    }
    if (typeof payload.color !== 'string' || !HEX_COLOR_RE.test(payload.color)) {
      return null;
    }
    if (
      !payload.point ||
      !Number.isFinite(payload.point.x) ||
      !Number.isFinite(payload.point.y) ||
      payload.point.x < -0.1 ||
      payload.point.x > 1.1 ||
      payload.point.y < -0.1 ||
      payload.point.y > 1.1
    ) {
      return null;
    }
    if (!Number.isFinite(payload.size)) {
      return null;
    }
    const size = Math.max(1, Math.min(64, payload.size));
    const opacity =
      payload.opacity === undefined
        ? undefined
        : Number.isFinite(payload.opacity)
          ? Math.max(0.1, Math.min(1, payload.opacity))
          : 1;
    const stroke: DoodlStroke = {
      id: payload.id,
      playerId,
      tool: payload.tool,
      color: payload.color,
      size,
      points: [payload.point],
      filled: Boolean(payload.filled),
      opacity,
      mirror: payload.mirror ? true : undefined,
    };
    this.strokes.push(stroke);
    this.undoneStrokes = [];
    return stroke;
  }

  appendPoint(playerId: string, strokeId: string, point: DoodlPoint): boolean {
    if (this.state.phase !== 'DRAWING' || playerId !== this.state.currentDrawerId) {
      return false;
    }
    if (
      !point ||
      !Number.isFinite(point.x) ||
      !Number.isFinite(point.y) ||
      point.x < -0.1 ||
      point.x > 1.1 ||
      point.y < -0.1 ||
      point.y > 1.1
    ) {
      return false;
    }
    const stroke = this.strokes.find((s) => s.id === strokeId);
    if (!stroke) return false;
    if (SHAPE_TOOLS.has(stroke.tool)) {
      if (stroke.points.length >= 2) {
        stroke.points[1] = point;
      } else {
        stroke.points.push(point);
      }
      return true;
    }
    if (stroke.points.length >= MAX_POINTS_PER_STROKE) return false;
    stroke.points.push(point);
    return true;
  }

  undoStroke(playerId: string): boolean {
    if (this.state.phase !== 'DRAWING' || playerId !== this.state.currentDrawerId) {
      return false;
    }
    const popped = this.strokes.pop();
    if (!popped) return false;
    this.undoneStrokes.push(popped);
    return true;
  }

  redoStroke(playerId: string): boolean {
    if (this.state.phase !== 'DRAWING' || playerId !== this.state.currentDrawerId) {
      return false;
    }
    const restored = this.undoneStrokes.pop();
    if (!restored) return false;
    this.strokes.push(restored);
    return true;
  }

  clearStrokes(playerId: string): boolean {
    if (this.state.phase !== 'DRAWING' || playerId !== this.state.currentDrawerId) {
      return false;
    }
    this.strokes = [];
    this.undoneStrokes = [];
    return true;
  }

  cleanup(): void {
    for (const t of this.timers) clearTimeout(t);
    for (const t of this.hintTimers) clearTimeout(t);
    this.timers = [];
    this.hintTimers = [];
  }

  // ---- Turn Lifecycle ----

  private beginWordSelection(ctx: GameRuntimeContext): void {
    this.cleanup();
    const settings = this.getSettings(ctx);
    const drawerId = this.state.turnOrder[this.drawerIndex] ?? null;
    if (ctx.players.length < 2 || !drawerId) {
      this.finishDoodl(ctx);
      return;
    }
    const drawer = ctx.players.find((p) => p.id === drawerId);

    this.strokes = [];
    this.undoneStrokes = [];
    this.secretWord = null;
    this.state.phase = 'WORD_SELECTION';
    this.state.currentDrawerId = drawerId;
    this.state.currentDrawerName = drawer?.nickname ?? 'Drawer';
    this.state.wordHint = '';
    this.state.wordLength = 0;
    this.state.guessedPlayerIds = [];
    this.state.roundScores = {};
    this.state.revealedWord = null;
    this.state.roundEndReason = null;

    this.wordOptions = pickDoodlWordOptions(
      settings.language,
      settings.categories,
      this.usedWords,
      settings.customWords,
      settings.useCustomWordsOnly,
      3
    );

    const selectionMs = settings.allowCustomPlayerWord ? 30_000 : 15_000;
    this.state.endsAt = Date.now() + selectionMs;

    for (const p of ctx.players) {
      ctx.sendPrivateToPlayer(p.id, 'game:doodl:private', this.getPrivateState(p.id));
    }
    ctx.broadcastState(this.getPublicState());

    const autoTimer = setTimeout(() => {
      if (this.state.phase === 'WORD_SELECTION') {
        const fallback = this.wordOptions[0] ?? 'pizza';
        this.startDrawingPhase(ctx, fallback);
      }
    }, selectionMs);
    this.timers.push(autoTimer);
  }

  private startDrawingPhase(ctx: GameRuntimeContext, word: string): void {
    this.cleanup();
    const settings = this.getSettings(ctx);

    this.secretWord = word;
    this.usedWords.add(word.toLowerCase());
    this.strokes = [];
    this.undoneStrokes = [];
    this.drawStartedAt = Date.now();

    this.state.phase = 'DRAWING';
    this.state.wordHint = createInitialHint(word);
    this.state.wordLength = word.length;
    this.state.endsAt = settings.drawTime > 0 ? Date.now() + settings.drawTime * 1000 : null;

    if (this.state.currentDrawerId) {
      ctx.sendPrivateToPlayer(
        this.state.currentDrawerId,
        'game:doodl:private',
        this.getPrivateState(this.state.currentDrawerId)
      );
    }
    ctx.broadcastState(this.getPublicState());

    if (settings.drawTime > 0) {
      const hintsCount = Math.min(settings.hintsCount, Math.max(0, word.length - 2));
      if (hintsCount > 0) {
        const intervalMs = Math.floor((settings.drawTime * 1000) / (hintsCount + 1));
        for (let i = 1; i <= hintsCount; i++) {
          const ht = setTimeout(() => {
            if (this.state.phase === 'DRAWING' && this.secretWord) {
              this.state.wordHint = revealOneHintLetter(this.secretWord, this.state.wordHint);
              ctx.broadcastState(this.getPublicState());
            }
          }, intervalMs * i);
          this.hintTimers.push(ht);
        }
      }

      const endTimer = setTimeout(() => {
        if (this.state.phase === 'DRAWING') {
          this.endDrawingTurn(ctx, 'time_up');
        }
      }, settings.drawTime * 1000);
      this.timers.push(endTimer);
    }
  }

  private endDrawingTurn(
    ctx: GameRuntimeContext,
    reason: 'all_guessed' | 'time_up' | 'drawer_left'
  ): void {
    this.cleanup();
    this.state.phase = 'ROUND_END';
    this.state.revealedWord = this.secretWord;
    this.state.roundEndReason = reason;
    this.state.endsAt = Date.now() + 4500;
    ctx.broadcastState(this.getPublicState());

    const nextTimer = setTimeout(() => {
      this.advanceTurnOrFinish(ctx);
    }, 4500);
    this.timers.push(nextTimer);
  }

  private advanceTurnOrFinish(ctx: GameRuntimeContext): void {
    // Filter turnOrder to still-present players
    const presentIds = new Set(ctx.players.map((p) => p.id));
    this.state.turnOrder = this.state.turnOrder.filter((id) => presentIds.has(id));
    if (this.state.turnOrder.length === 0) {
      this.finishDoodl(ctx);
      return;
    }

    this.drawerIndex += 1;
    if (this.drawerIndex >= this.state.turnOrder.length) {
      this.drawerIndex = 0;
      this.state.round += 1;
      // Include any late joiners in the rotation for the new round
      for (const p of ctx.players) {
        if (!this.state.turnOrder.includes(p.id)) {
          this.state.turnOrder.push(p.id);
        }
      }
    }

    if (this.state.round > this.state.totalRounds) {
      this.finishDoodl(ctx);
      return;
    }

    this.beginWordSelection(ctx);
  }

  private finishDoodl(ctx: GameRuntimeContext): void {
    this.cleanup();
    this.state.phase = 'GAME_END';
    this.state.endsAt = null;

    const topDrawerEntry = Object.entries(this.drawerPoints).sort((a, b) => b[1] - a[1])[0];
    const topDrawer = topDrawerEntry
      ? ctx.players.find((p) => p.id === topDrawerEntry[0])
      : null;

    const highlights: Array<{ title: string; description: string }> = [];
    if (topDrawer && topDrawerEntry && topDrawerEntry[1] > 0) {
      highlights.push({
        title: 'Best Artist',
        description: `${topDrawer.nickname} earned ${topDrawerEntry[1]} pts from drawings.`,
      });
    }

    ctx.finishGame({
      gameId: 'doodl',
      gameName: 'Doodl',
      rankings: buildRankings(ctx.players, 'Doodl Champion'),
      highlights,
      endedAt: Date.now(),
    });
  }
}
