import crypto from 'node:crypto';
import type { HangmanState } from '@chaos/shared';
import { buildRankings, type GameEngine, type GameRuntimeContext } from '../engine';

const WORD_BANK: ReadonlyArray<{ category: string; word: string }> = [
  { category: 'Space', word: 'GALAXY' },
  { category: 'Space', word: 'ASTEROID' },
  { category: 'Space', word: 'NEBULA' },
  { category: 'Space', word: 'SATURN' },
  { category: 'Food', word: 'PANCAKE' },
  { category: 'Food', word: 'BURRITO' },
  { category: 'Food', word: 'LASAGNA' },
  { category: 'Food', word: 'AVOCADO' },
  { category: 'Animals', word: 'DOLPHIN' },
  { category: 'Animals', word: 'PENGUIN' },
  { category: 'Animals', word: 'GIRAFFE' },
  { category: 'Animals', word: 'PANTHER' },
  { category: 'Tech', word: 'KEYBOARD' },
  { category: 'Tech', word: 'DATABASE' },
  { category: 'Tech', word: 'BROWSER' },
  { category: 'Tech', word: 'NETWORK' },
  { category: 'Sports', word: 'FOOTBALL' },
  { category: 'Sports', word: 'CRICKET' },
  { category: 'Sports', word: 'ARCHERY' },
  { category: 'Travel', word: 'VOLCANO' },
  { category: 'Travel', word: 'COMPASS' },
  { category: 'Travel', word: 'PYRAMID' },
  { category: 'Movies', word: 'WIZARD' },
  { category: 'Movies', word: 'PHANTOM' },
  { category: 'Music', word: 'GUITAR' },
  { category: 'Music', word: 'DRUMMER' },
];

export class HangmanEngine implements GameEngine<HangmanState> {
  readonly gameId = 'hangman' as const;
  private state!: HangmanState;
  private secretWord = 'GALAXY';

  private pickWord(): { category: string; word: string } {
    return WORD_BANK[crypto.randomInt(0, WORD_BANK.length)]!;
  }

  start(ctx: GameRuntimeContext): HangmanState {
    const turnOrder = ctx.players.map((p) => p.id);
    const wins: Record<string, number> = {};
    for (const p of ctx.players) wins[p.id] = 0;

    const picked = this.pickWord();
    this.secretWord = picked.word;

    this.state = {
      gameId: 'hangman',
      phase: 'playing',
      category: picked.category,
      wordLength: picked.word.length,
      maskedWord: Array<string>(picked.word.length).fill('_'),
      guessedLetters: [],
      wrongLetters: [],
      maxWrong: 6,
      wrongCount: 0,
      revealedWord: null,
      turnOrder,
      activePlayerId: turnOrder[0] ?? 'p1',
      round: 1,
      wins,
      winnerId: null,
      isLoss: false,
      lastActionText: `Category: ${picked.category}. Guess a letter!`,
    };
    return this.getPublicState();
  }

  public checkVoiceSpoiler(
    _playerId: string,
    transcript: string
  ): { spoiled: boolean; reason?: string } {
    if (this.state.phase !== 'playing' || !this.secretWord) {
      return { spoiled: false };
    }
    const clean = transcript
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .replace(/\s+/g, ' ');
    const target = this.secretWord.toLowerCase();
    const escaped = target.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(`(?:^|\\s)${escaped}(?:s|es)?(?:$|\\s)`, 'i');
    if (re.test(clean)) {
      return {
        spoiled: true,
        reason: 'Said the secret Hangman word out loud in voice!',
      };
    }
    // Catch 1-letter speech-to-text slips on words >= 5 characters
    if (target.length >= 5) {
      for (const tok of clean.split(' ').filter(Boolean)) {
        const w = tok.endsWith('s') && tok.length > 4 ? tok.slice(0, -1) : tok;
        if (Math.abs(w.length - target.length) <= 1) {
          let diffs = 0;
          if (w.length === target.length) {
            for (let i = 0; i < w.length; i++) if (w[i] !== target[i]) diffs++;
          } else {
            const [shorter, longer] = w.length < target.length ? [w, target] : [target, w];
            let i = 0;
            let j = 0;
            while (i < shorter.length && j < longer.length) {
              if (shorter[i] === longer[j]) { i++; j++; } else { diffs++; j++; }
            }
            diffs += longer.length - j + (shorter.length - i);
          }
          if (diffs <= 1) {
            return {
              spoiled: true,
              reason: 'Said the secret Hangman word out loud in voice!',
            };
          }
        }
      }
    }
    return { spoiled: false };
  }

  getPublicState(): HangmanState {
    return {
      ...this.state,
      maskedWord: [...this.state.maskedWord],
      guessedLetters: [...this.state.guessedLetters],
      wrongLetters: [...this.state.wrongLetters],
      turnOrder: [...this.state.turnOrder],
      wins: { ...this.state.wins },
    };
  }

  handleAction(
    ctx: GameRuntimeContext,
    playerId: string,
    action: string,
    data?: unknown
  ): { ok: boolean; error?: string } {
    if (action === 'guess') {
      if (this.state.phase !== 'playing') {
        return { ok: false, error: 'Round is not active.' };
      }
      if (this.state.turnOrder.length > 1 && playerId !== this.state.activePlayerId) {
        return { ok: false, error: 'Wait for your turn.' };
      }
      const payload = (data ?? {}) as { letter?: string };
      const letter = String(payload.letter || '').trim().toUpperCase();
      if (!/^[A-Z]$/.test(letter)) {
        return { ok: false, error: 'Pick a single letter A–Z.' };
      }
      if (this.state.guessedLetters.includes(letter)) {
        return { ok: false, error: 'Letter already guessed.' };
      }

      this.state.guessedLetters.push(letter);
      const name = ctx.players.find((p) => p.id === playerId)?.nickname ?? 'Player';

      let hits = 0;
      for (let i = 0; i < this.secretWord.length; i++) {
        if (this.secretWord[i] === letter) {
          this.state.maskedWord[i] = letter;
          hits += 1;
        }
      }

      if (hits > 0) {
        ctx.awardScore(playerId, hits * 10);
        if (!this.state.maskedWord.includes('_')) {
          this.state.phase = 'round-over';
          this.state.winnerId = playerId;
          this.state.revealedWord = this.secretWord;
          this.state.wins[playerId] = (this.state.wins[playerId] ?? 0) + 1;
          ctx.awardScore(playerId, 30);
          this.state.lastActionText = `🎉 ${name} solved "${this.secretWord}"!`;
          ctx.broadcastState(this.getPublicState());
          return { ok: true };
        }
        this.state.lastActionText = `✓ ${name} found ${hits} "${letter}"! Guess again!`;
        ctx.broadcastState(this.getPublicState());
        return { ok: true };
      }

      this.state.wrongLetters.push(letter);
      this.state.wrongCount += 1;
      if (this.state.wrongCount >= this.state.maxWrong) {
        this.state.phase = 'round-over';
        this.state.isLoss = true;
        this.state.revealedWord = this.secretWord;
        this.state.lastActionText = `Out of tries! The word was "${this.secretWord}".`;
        ctx.broadcastState(this.getPublicState());
        return { ok: true };
      }

      const curIdx = this.state.turnOrder.indexOf(this.state.activePlayerId);
      const nextId = this.state.turnOrder[(curIdx + 1) % this.state.turnOrder.length]!;
      this.state.activePlayerId = nextId;
      const nextName = ctx.players.find((p) => p.id === nextId)?.nickname ?? 'Player';
      this.state.lastActionText = `✗ No "${letter}". ${nextName}'s turn!`;
      ctx.broadcastState(this.getPublicState());
      return { ok: true };
    }

    if (action === 'next-round') {
      if (this.state.phase !== 'round-over') {
        return { ok: false, error: 'Round still active.' };
      }
      const actor = ctx.players.find((p) => p.id === playerId);
      if (!actor?.isHost && !this.state.turnOrder.includes(playerId)) {
        return { ok: false, error: 'Only players or the host can start the next round.' };
      }
      const picked = this.pickWord();
      this.secretWord = picked.word;
      this.state.round += 1;
      this.state.phase = 'playing';
      this.state.category = picked.category;
      this.state.wordLength = picked.word.length;
      this.state.maskedWord = Array<string>(picked.word.length).fill('_');
      this.state.guessedLetters = [];
      this.state.wrongLetters = [];
      this.state.wrongCount = 0;
      this.state.revealedWord = null;
      this.state.winnerId = null;
      this.state.isLoss = false;
      this.state.lastActionText = `Round ${this.state.round} (${picked.category}) — Go!`;
      ctx.broadcastState(this.getPublicState());
      return { ok: true };
    }

    if (action === 'finish') {
      const actor = ctx.players.find((p) => p.id === playerId);
      if (!actor?.isHost) {
        return { ok: false, error: 'Only the host can finish the game.' };
      }
      this.state.phase = 'finished';
      ctx.finishGame({
        gameId: 'hangman',
        gameName: 'Hangman',
        rankings: buildRankings(ctx.players, 'Word Wizard'),
        highlights: [{ title: 'Rounds Played', description: `${this.state.round} words tackled!` }],
        endedAt: Date.now(),
      });
      return { ok: true };
    }

    return { ok: false, error: 'Unknown action.' };
  }
}
