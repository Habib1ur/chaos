import crypto from 'node:crypto';
import type {
  GameResultSummary,
  UnoCard,
  UnoCardValue,
  UnoColor,
  UnoMoveEvent,
  UnoPrivateState,
  UnoSettings,
  UnoState,
} from '@chaos/shared';
import { buildRankings, type GameEngine, type GameRuntimeContext } from '../engine';

const UNO_COLORS: readonly UnoColor[] = ['red', 'yellow', 'green', 'blue'];

const DEFAULT_UNO_SETTINGS: UnoSettings = {
  stackDrawCards: true,
  drawMode: 'single',
  sevenZeroRule: false,
  turnSeconds: 25,
};

function shuffleCards<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = crypto.randomInt(0, i + 1);
    [copy[i], copy[j]] = [copy[j]!, copy[i]!];
  }
  return copy;
}

export function buildUnoDeck(): UnoCard[] {
  const deck: UnoCard[] = [];
  let seq = 1;
  const push = (color: UnoCard['color'], value: UnoCardValue) => {
    deck.push({ id: `u-${seq++}`, color, value });
  };

  for (const color of UNO_COLORS) {
    push(color, '0');
    const doubled: UnoCardValue[] = [
      '1',
      '2',
      '3',
      '4',
      '5',
      '6',
      '7',
      '8',
      '9',
      'skip',
      'reverse',
      'draw2',
    ];
    for (const val of doubled) {
      push(color, val);
      push(color, val);
    }
  }

  for (let i = 0; i < 4; i++) {
    push('wild', 'wild');
    push('wild', 'wild4');
  }

  return shuffleCards(deck);
}

function cardPoints(card: UnoCard): number {
  if (card.value === 'wild' || card.value === 'wild4') return 50;
  if (card.value === 'skip' || card.value === 'reverse' || card.value === 'draw2') return 20;
  return Number(card.value) || 0;
}

function isValidUnoColor(c: unknown): c is UnoColor {
  return c === 'red' || c === 'yellow' || c === 'green' || c === 'blue';
}

export class UnoEngine implements GameEngine<UnoState> {
  readonly gameId = 'uno' as const;
  private state!: UnoState;
  private drawPile: UnoCard[] = [];
  private discardPile: UnoCard[] = [];
  private hands = new Map<string, UnoCard[]>();
  private drawnPlayableCardId: string | null = null;
  private turnTimer: NodeJS.Timeout | null = null;
  private eventSeq = 0;

  private nextEvent(event: Omit<UnoMoveEvent, 'seq'>): UnoMoveEvent {
    return { seq: ++this.eventSeq, ...event };
  }

  private getSettings(ctx: GameRuntimeContext): UnoSettings {
    return {
      ...DEFAULT_UNO_SETTINGS,
      ...(ctx.settings.unoSettings ?? {}),
    };
  }

  private clearTimer(): void {
    if (this.turnTimer) {
      clearTimeout(this.turnTimer);
      this.turnTimer = null;
    }
  }

  start(ctx: GameRuntimeContext): UnoState {
    this.clearTimer();
    const deck = buildUnoDeck();
    this.hands.clear();
    this.drawnPlayableCardId = null;
    this.eventSeq = 0;

    const turnOrder = ctx.players.map((p) => p.id);
    for (const pid of turnOrder) {
      this.hands.set(pid, deck.splice(0, 7));
    }

    // Pick a colored starting card
    let firstIdx = deck.findIndex((c) => c.color !== 'wild');
    if (firstIdx < 0) firstIdx = 0;
    const [firstCard] = deck.splice(firstIdx, 1);
    const startCard = firstCard ?? { id: 'u-start', color: 'red' as const, value: '0' as const };

    this.drawPile = deck;
    this.discardPile = [startCard];

    const activeColor: UnoColor = isValidUnoColor(startCard.color) ? startCard.color : 'red';
    const settings = this.getSettings(ctx);

    this.state = {
      gameId: 'uno',
      phase: 'PLAYING',
      turnOrder,
      currentPlayerId: turnOrder[0] ?? null,
      direction: 1,
      topCard: startCard,
      recentDiscards: [startCard],
      activeColor,
      drawPileCount: this.drawPile.length,
      pendingDrawCount: 0,
      pendingDrawType: null,
      hasDrawnThisTurn: false,
      cardCounts: this.buildCardCounts(turnOrder),
      unoCalledIds: [],
      vulnerableUnoPlayerId: null,
      lastActionText: 'Match started! 7 cards dealt.',
      lastEvent: this.nextEvent({
        type: 'start',
        actorId: turnOrder[0] ?? '',
        card: startCard,
        chosenColor: activeColor,
      }),
      winnerId: null,
      endsAt: Date.now() + settings.turnSeconds * 1000,
    };

    this.syncAllPrivateHands(ctx);
    this.scheduleTurnTimeout(ctx);
    return this.getPublicState();
  }

  getPublicState(): UnoState {
    return {
      ...this.state,
      turnOrder: [...this.state.turnOrder],
      recentDiscards: [...this.state.recentDiscards],
      cardCounts: { ...this.state.cardCounts },
      unoCalledIds: [...this.state.unoCalledIds],
      lastEvent: this.state.lastEvent ? { ...this.state.lastEvent } : undefined,
    };
  }

  getPrivateState(playerId: string): UnoPrivateState {
    const hand = this.hands.get(playerId) ?? [];
    const isTurn = this.state.phase === 'PLAYING' && this.state.currentPlayerId === playerId;
    const playableCardIds = isTurn
      ? hand.filter((c) => this.isCardPlayable(c, this.getLatestSettingsPlaceholder())).map((c) => c.id)
      : [];
    return {
      hand: [...hand],
      playableCardIds,
      drawnPlayableCardId: isTurn ? this.drawnPlayableCardId : null,
    };
  }

  private lastSettings: UnoSettings = DEFAULT_UNO_SETTINGS;
  private getLatestSettingsPlaceholder(): UnoSettings {
    return this.lastSettings;
  }

  onPlayerReconnect(ctx: GameRuntimeContext, playerId: string): void {
    this.lastSettings = this.getSettings(ctx);
    ctx.sendPrivateToPlayer(playerId, 'game:uno:private', this.getPrivateState(playerId));
  }

  onPlayerLeave(ctx: GameRuntimeContext, playerId: string): void {
    if (this.state.phase !== 'PLAYING') return;
    const wasTurn = this.state.currentPlayerId === playerId;
    const idx = this.state.turnOrder.indexOf(playerId);
    this.state.turnOrder = this.state.turnOrder.filter((id) => id !== playerId);
    const leftCards = this.hands.get(playerId) ?? [];
    this.hands.delete(playerId);
    if (leftCards.length > 0) {
      this.drawPile.unshift(...leftCards);
    }
    delete this.state.cardCounts[playerId];
    this.state.unoCalledIds = this.state.unoCalledIds.filter((id) => id !== playerId);
    if (this.state.vulnerableUnoPlayerId === playerId) {
      this.state.vulnerableUnoPlayerId = null;
    }

    if (this.state.turnOrder.length <= 1) {
      const lastId = this.state.turnOrder[0] ?? null;
      this.finishUno(ctx, lastId, 'Everyone else left the table.');
      return;
    }

    if (wasTurn) {
      const nextIdx =
        this.state.direction === 1
          ? idx % this.state.turnOrder.length
          : (idx - 1 + this.state.turnOrder.length) % this.state.turnOrder.length;
      this.state.currentPlayerId = this.state.turnOrder[nextIdx] ?? this.state.turnOrder[0] ?? null;
      this.state.pendingDrawCount = 0;
      this.state.pendingDrawType = null;
      this.state.hasDrawnThisTurn = false;
      this.drawnPlayableCardId = null;
      this.resetTurnTimer(ctx);
    }

    this.state.drawPileCount = this.drawPile.length;
    this.syncAllPrivateHands(ctx);
    ctx.broadcastState(this.getPublicState());
  }

  handleAction(
    ctx: GameRuntimeContext,
    playerId: string,
    action: string,
    data?: unknown
  ): { ok: boolean; error?: string } {
    this.lastSettings = this.getSettings(ctx);
    if (this.state.phase !== 'PLAYING') {
      return { ok: false, error: 'Game is already over.' };
    }
    const player = ctx.players.find((p) => p.id === playerId);
    if (!player) return { ok: false, error: 'Player not found.' };

    if (action === 'sync') {
      ctx.sendPrivateToPlayer(playerId, 'game:uno:private', this.getPrivateState(playerId));
      return { ok: true };
    }

    if (action === 'call-uno') {
      const hand = this.hands.get(playerId) ?? [];
      const isOwnTurn = playerId === this.state.currentPlayerId;
      const canCall =
        (isOwnTurn && hand.length <= 2) ||
        (hand.length === 1 && this.state.vulnerableUnoPlayerId === playerId);
      if (!canCall) {
        return {
          ok: false,
          error: 'Call UNO on your turn with 1–2 cards left, or right after dropping to 1 card!',
        };
      }
      if (!this.state.unoCalledIds.includes(playerId)) {
        this.state.unoCalledIds.push(playerId);
      }
      if (this.state.vulnerableUnoPlayerId === playerId) {
        this.state.vulnerableUnoPlayerId = null;
      }
      this.state.lastActionText = `${player.nickname} yelled UNO!`;
      this.state.lastEvent = this.nextEvent({ type: 'uno', actorId: playerId });
      ctx.broadcastState(this.getPublicState());
      return { ok: true };
    }

    if (action === 'catch-uno') {
      const targetId = this.state.vulnerableUnoPlayerId;
      if (!targetId || targetId === playerId) {
        return { ok: false, error: 'Nobody is vulnerable to an UNO catch right now.' };
      }
      const targetPlayer = ctx.players.find((p) => p.id === targetId);
      this.drawCardsForPlayer(targetId, 2);
      this.state.vulnerableUnoPlayerId = null;
      this.state.unoCalledIds = this.state.unoCalledIds.filter((id) => id !== targetId);
      this.state.cardCounts = this.buildCardCounts();
      this.state.drawPileCount = this.drawPile.length;
      this.state.lastActionText = `${player.nickname} caught ${targetPlayer?.nickname ?? 'a player'}! +2 cards!`;
      this.state.lastEvent = this.nextEvent({
        type: 'catch',
        actorId: playerId,
        targetId,
        drawCount: 2,
      });
      this.syncAllPrivateHands(ctx);
      ctx.broadcastState(this.getPublicState());
      return { ok: true };
    }

    if (playerId !== this.state.currentPlayerId) {
      return { ok: false, error: 'Wait for your turn!' };
    }

    const settings = this.getSettings(ctx);

    if (action === 'play-card') {
      const payload = (data ?? {}) as {
        cardId?: unknown;
        chosenColor?: unknown;
        swapTargetId?: unknown;
      };
      const cardId = String(payload.cardId ?? '');
      const hand = this.hands.get(playerId) ?? [];
      const cardIdx = hand.findIndex((c) => c.id === cardId);
      if (cardIdx < 0) return { ok: false, error: 'Card not in your hand.' };

      const card = hand[cardIdx]!;
      if (!this.isCardPlayable(card, settings)) {
        return { ok: false, error: 'That card cannot be played right now.' };
      }

      let chosenColor: UnoColor = this.state.activeColor;
      if (card.color === 'wild') {
        chosenColor = isValidUnoColor(payload.chosenColor)
          ? payload.chosenColor
          : this.pickBestColorForHand(hand);
      } else {
        chosenColor = card.color;
      }

      // Play card onto discard pile
      hand.splice(cardIdx, 1);
      this.discardPile.push(card);
      this.state.topCard = card;
      this.state.recentDiscards = this.discardPile.slice(-4);
      this.state.activeColor = chosenColor;
      this.state.hasDrawnThisTurn = false;
      this.drawnPlayableCardId = null;
      this.state.vulnerableUnoPlayerId = null;

      // Check win immediately
      if (hand.length === 0) {
        this.state.cardCounts = this.buildCardCounts();
        this.state.drawPileCount = this.drawPile.length;
        this.finishUno(ctx, playerId, `${player.nickname} played their final card and won!`);
        return { ok: true };
      }

      // Apply 7-0 rule if enabled
      if (settings.sevenZeroRule) {
        if (card.value === '7') {
          const others = this.state.turnOrder.filter((id) => id !== playerId);
          const swapTarget =
            typeof payload.swapTargetId === 'string' && others.includes(payload.swapTargetId)
              ? payload.swapTargetId
              : others[0];
          if (swapTarget) {
            const myHand = this.hands.get(playerId) ?? [];
            const theirHand = this.hands.get(swapTarget) ?? [];
            this.hands.set(playerId, theirHand);
            this.hands.set(swapTarget, myHand);
            this.state.unoCalledIds = this.state.unoCalledIds.filter(
              (id) => id !== playerId && id !== swapTarget
            );
          }
        } else if (card.value === '0') {
          this.rotateAllHands(this.state.direction);
          this.state.unoCalledIds = [];
        }
      }

      // Evaluate UNO vulnerability on the resulting hands (after any 7-0 swap/rotation)
      const resultingHand = this.hands.get(playerId) ?? [];
      if (resultingHand.length === 1) {
        if (!this.state.unoCalledIds.includes(playerId)) {
          this.state.vulnerableUnoPlayerId = playerId;
        }
      } else {
        this.state.unoCalledIds = this.state.unoCalledIds.filter((id) => id !== playerId);
      }

      let steps = 1;
      let actionMsg = `${player.nickname} played ${this.formatCardLabel(card)}`;
      let victimId: string | undefined;
      let penaltyDrawCount: number | undefined;

      if (card.value === 'skip') {
        steps = 2;
        actionMsg = `${player.nickname} played Skip!`;
      } else if (card.value === 'reverse') {
        if (this.state.turnOrder.length === 2) {
          steps = 2; // In 2-player UNO, Reverse acts like Skip
        } else {
          this.state.direction = this.state.direction === 1 ? -1 : 1;
          steps = 1;
        }
        actionMsg = `${player.nickname} reversed direction!`;
      } else if (card.value === 'draw2') {
        if (settings.stackDrawCards) {
          this.state.pendingDrawCount += 2;
          this.state.pendingDrawType = 'draw2';
          steps = 1;
          actionMsg = `${player.nickname} stacked +2 (Total: +${this.state.pendingDrawCount})!`;
        } else {
          const nextId = this.peekNextPlayerId(1);
          if (nextId) {
            this.drawCardsForPlayer(nextId, 2);
            victimId = nextId;
            penaltyDrawCount = 2;
          }
          steps = 2;
          actionMsg = `${player.nickname} hit the next player with +2!`;
        }
      } else if (card.value === 'wild') {
        actionMsg = `${player.nickname} chose ${chosenColor.toUpperCase()}!`;
      } else if (card.value === 'wild4') {
        if (settings.stackDrawCards) {
          this.state.pendingDrawCount += 4;
          this.state.pendingDrawType = 'wild4';
          steps = 1;
          actionMsg = `${player.nickname} dropped +4 (${chosenColor.toUpperCase()}, Total: +${this.state.pendingDrawCount})!`;
        } else {
          const nextId = this.peekNextPlayerId(1);
          if (nextId) {
            this.drawCardsForPlayer(nextId, 4);
            victimId = nextId;
            penaltyDrawCount = 4;
          }
          steps = 2;
          actionMsg = `${player.nickname} hit the next player with +4 (${chosenColor.toUpperCase()})!`;
        }
      }

      this.state.lastActionText = actionMsg;
      this.state.lastEvent = this.nextEvent({
        type: 'play',
        actorId: playerId,
        targetId: victimId,
        card,
        chosenColor: card.color === 'wild' ? chosenColor : undefined,
        drawCount: penaltyDrawCount,
        penaltyTotal: this.state.pendingDrawCount > 0 ? this.state.pendingDrawCount : undefined,
      });
      this.advanceTurn(ctx, steps);
      return { ok: true };
    }

    if (action === 'draw-card') {
      if (this.state.pendingDrawCount > 0) {
        const penalty = this.state.pendingDrawCount;
        this.drawCardsForPlayer(playerId, penalty);
        this.state.pendingDrawCount = 0;
        this.state.pendingDrawType = null;
        this.state.vulnerableUnoPlayerId = null;
        this.state.unoCalledIds = this.state.unoCalledIds.filter((id) => id !== playerId);
        this.state.lastActionText = `${player.nickname} drew ${penalty} cards!`;
        this.state.lastEvent = this.nextEvent({
          type: 'draw',
          actorId: playerId,
          drawCount: penalty,
        });
        this.advanceTurn(ctx, 1);
        return { ok: true };
      }

      if (this.state.hasDrawnThisTurn) {
        return { ok: false, error: 'You already drew this turn.' };
      }

      this.state.vulnerableUnoPlayerId = null;
      this.state.unoCalledIds = this.state.unoCalledIds.filter((id) => id !== playerId);

      if (settings.drawMode === 'until-playable') {
        let drawnCount = 0;
        let playableCard: UnoCard | null = null;
        while (drawnCount < 12) {
          const card = this.drawOneFromPile();
          if (!card) break;
          (this.hands.get(playerId) ?? []).push(card);
          drawnCount += 1;
          if (this.isCardPlayable(card, settings)) {
            playableCard = card;
            break;
          }
        }
        if (playableCard) {
          this.state.hasDrawnThisTurn = true;
          this.drawnPlayableCardId = playableCard.id;
          this.state.cardCounts = this.buildCardCounts();
          this.state.drawPileCount = this.drawPile.length;
          this.state.lastActionText = `${player.nickname} drew ${drawnCount} card(s) and found a play!`;
          this.state.lastEvent = this.nextEvent({
            type: 'draw',
            actorId: playerId,
            drawCount: drawnCount,
          });
          this.syncAllPrivateHands(ctx);
          ctx.broadcastState(this.getPublicState());
          return { ok: true };
        }
        this.state.lastActionText = `${player.nickname} drew ${drawnCount} card(s) with no match.`;
        this.state.lastEvent = this.nextEvent({
          type: 'draw',
          actorId: playerId,
          drawCount: drawnCount,
        });
        this.advanceTurn(ctx, 1);
        return { ok: true };
      }

      // Single draw mode
      const drawn = this.drawOneFromPile();
      if (!drawn) {
        this.state.lastActionText = `${player.nickname} passed (deck empty).`;
        this.advanceTurn(ctx, 1);
        return { ok: true };
      }
      (this.hands.get(playerId) ?? []).push(drawn);

      if (this.isCardPlayable(drawn, settings)) {
        this.state.hasDrawnThisTurn = true;
        this.drawnPlayableCardId = drawn.id;
        this.state.cardCounts = this.buildCardCounts();
        this.state.drawPileCount = this.drawPile.length;
        this.state.lastActionText = `${player.nickname} drew a playable card!`;
        this.state.lastEvent = this.nextEvent({
          type: 'draw',
          actorId: playerId,
          drawCount: 1,
        });
        this.syncAllPrivateHands(ctx);
        ctx.broadcastState(this.getPublicState());
        return { ok: true };
      }

      this.state.lastActionText = `${player.nickname} drew 1 card.`;
      this.state.lastEvent = this.nextEvent({
        type: 'draw',
        actorId: playerId,
        drawCount: 1,
      });
      this.advanceTurn(ctx, 1);
      return { ok: true };
    }

    if (action === 'pass-turn') {
      if (!this.state.hasDrawnThisTurn) {
        return { ok: false, error: 'Draw a card first before passing.' };
      }
      this.state.lastActionText = `${player.nickname} kept the card and passed.`;
      this.state.lastEvent = this.nextEvent({ type: 'pass', actorId: playerId });
      this.advanceTurn(ctx, 1);
      return { ok: true };
    }

    return { ok: false, error: `Unknown action: ${action}` };
  }

  handleSubmit(): { ok: boolean; error?: string } {
    return { ok: false, error: 'Use UNO card actions.' };
  }

  handleVote(): { ok: boolean; error?: string } {
    return { ok: false, error: 'UNO does not use voting.' };
  }

  cleanup(): void {
    this.clearTimer();
  }

  // ---- Helpers ----

  isCardPlayable(card: UnoCard, settings: UnoSettings): boolean {
    if (this.state.pendingDrawCount > 0) {
      if (!settings.stackDrawCards) return false;
      if (this.state.pendingDrawType === 'draw2') {
        return card.value === 'draw2' || card.value === 'wild4';
      }
      if (this.state.pendingDrawType === 'wild4') {
        return card.value === 'wild4';
      }
      return false;
    }

    if (this.drawnPlayableCardId && card.id !== this.drawnPlayableCardId) {
      return false;
    }

    if (card.color === 'wild') return true;
    if (card.color === this.state.activeColor) return true;
    if (card.value === this.state.topCard.value) return true;
    return false;
  }

  private pickBestColorForHand(hand: UnoCard[]): UnoColor {
    const counts: Record<UnoColor, number> = { red: 0, yellow: 0, green: 0, blue: 0 };
    for (const c of hand) {
      if (c.color !== 'wild') counts[c.color] += 1;
    }
    let best: UnoColor = 'red';
    let max = -1;
    for (const color of UNO_COLORS) {
      if (counts[color] > max) {
        max = counts[color];
        best = color;
      }
    }
    return best;
  }

  private formatCardLabel(card: UnoCard): string {
    const val = card.value === 'draw2' ? '+2' : card.value === 'wild4' ? '+4' : card.value.toUpperCase();
    return card.color === 'wild' ? val : `${card.color.toUpperCase()} ${val}`;
  }

  private drawOneFromPile(): UnoCard | null {
    if (this.drawPile.length === 0) {
      if (this.discardPile.length <= 1) return null;
      const top = this.discardPile.pop()!;
      this.drawPile = shuffleCards(this.discardPile);
      this.discardPile = [top];
    }
    return this.drawPile.pop() ?? null;
  }

  private drawCardsForPlayer(playerId: string, count: number): void {
    const hand = this.hands.get(playerId);
    if (!hand) return;
    for (let i = 0; i < count; i++) {
      const c = this.drawOneFromPile();
      if (!c) break;
      hand.push(c);
    }
  }

  private rotateAllHands(dir: 1 | -1): void {
    const order = this.state.turnOrder;
    if (order.length < 2) return;
    const snapshot = order.map((id) => this.hands.get(id) ?? []);
    for (let i = 0; i < order.length; i++) {
      const sourceIdx =
        dir === 1
          ? (i - 1 + order.length) % order.length
          : (i + 1) % order.length;
      this.hands.set(order[i]!, snapshot[sourceIdx]!);
    }
  }

  private peekNextPlayerId(steps: number): string | null {
    const order = this.state.turnOrder;
    if (order.length === 0) return null;
    const curIdx = order.indexOf(this.state.currentPlayerId ?? '');
    const base = curIdx < 0 ? 0 : curIdx;
    const nextIdx =
      ((base + steps * this.state.direction) % order.length + order.length) % order.length;
    return order[nextIdx] ?? null;
  }

  private advanceTurn(ctx: GameRuntimeContext, steps: number): void {
    this.state.currentPlayerId = this.peekNextPlayerId(steps);
    this.state.hasDrawnThisTurn = false;
    this.drawnPlayableCardId = null;
    this.state.cardCounts = this.buildCardCounts();
    this.state.drawPileCount = this.drawPile.length;
    this.resetTurnTimer(ctx);
    this.syncAllPrivateHands(ctx);
    ctx.broadcastState(this.getPublicState());
  }

  private resetTurnTimer(ctx: GameRuntimeContext): void {
    this.clearTimer();
    const settings = this.getSettings(ctx);
    this.state.endsAt = Date.now() + settings.turnSeconds * 1000;
    this.scheduleTurnTimeout(ctx);
  }

  private scheduleTurnTimeout(ctx: GameRuntimeContext): void {
    if (this.state.phase !== 'PLAYING' || !this.state.endsAt) return;
    const ms = Math.max(1000, this.state.endsAt - Date.now());
    const expectedPlayerId = this.state.currentPlayerId;
    this.turnTimer = setTimeout(() => {
      if (this.state.phase !== 'PLAYING' || this.state.currentPlayerId !== expectedPlayerId) return;
      if (!expectedPlayerId) return;
      const settings = this.getSettings(ctx);
      const hand = this.hands.get(expectedPlayerId) ?? [];
      const playable = hand.find((c) => this.isCardPlayable(c, settings));
      if (playable && this.state.pendingDrawCount === 0) {
        const chosenColor = playable.color === 'wild' ? this.pickBestColorForHand(hand) : undefined;
        this.handleAction(ctx, expectedPlayerId, 'play-card', {
          cardId: playable.id,
          chosenColor,
        });
      } else {
        this.handleAction(ctx, expectedPlayerId, 'draw-card');
        if (this.state.phase === 'PLAYING' && this.state.currentPlayerId === expectedPlayerId) {
          this.handleAction(ctx, expectedPlayerId, 'pass-turn');
        }
      }
    }, ms);
  }

  private buildCardCounts(order = this.state?.turnOrder ?? []): Record<string, number> {
    const counts: Record<string, number> = {};
    for (const pid of order) {
      counts[pid] = this.hands.get(pid)?.length ?? 0;
    }
    return counts;
  }

  private syncAllPrivateHands(ctx: GameRuntimeContext): void {
    this.lastSettings = this.getSettings(ctx);
    for (const p of ctx.players) {
      if (!p.isBot) {
        ctx.sendPrivateToPlayer(p.id, 'game:uno:private', this.getPrivateState(p.id));
      }
    }
  }

  private finishUno(ctx: GameRuntimeContext, winnerId: string | null, reason: string): void {
    this.clearTimer();
    this.state.phase = 'GAME_END';
    this.state.winnerId = winnerId;
    this.state.endsAt = null;
    this.state.lastActionText = reason;
    this.state.lastEvent = this.nextEvent({
      type: 'win',
      actorId: winnerId ?? '',
      card: this.state.topCard,
    });

    let pointsWon = 0;
    if (winnerId) {
      for (const [pid, hand] of this.hands.entries()) {
        if (pid !== winnerId) {
          for (const card of hand) pointsWon += cardPoints(card);
        }
      }
      ctx.awardScore(winnerId, Math.max(50, pointsWon));
    }

    ctx.broadcastState(this.getPublicState());

    const winnerPlayer = ctx.players.find((p) => p.id === winnerId);
    const summary: GameResultSummary = {
      gameId: 'uno',
      gameName: 'UNO',
      rankings: buildRankings(ctx.players, 'UNO Champion'),
      highlights: [
        {
          title: 'UNO Winner',
          description: winnerPlayer
            ? `${winnerPlayer.nickname} emptied their hand for +${Math.max(50, pointsWon)} pts!`
            : reason,
        },
      ],
      endedAt: Date.now(),
    };
    ctx.finishGame(summary);
  }
}
