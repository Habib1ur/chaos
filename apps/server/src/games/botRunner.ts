import crypto from 'node:crypto';
import type { ActiveGameState, DoodlPoint, DoodlTool, LudoState, UnoColor } from '@chaos/shared';
import type { InternalRoom } from '../rooms/roomManager';
import type { GameRuntimeContext } from './engine';
import { getGlobalTrackIndex } from './ludo/ludoEngine';
import { findTicTacToeWinner } from './tic-tac-toe/ticTacToeEngine';
import { countBoxSides, getAdjacentBoxes } from './dots-and-boxes/dotsAndBoxesEngine';
import { pickBestChessMove } from './chess/chessEngine';
import { findConnect4Winner, findDropRow } from './connect-4/connect4Engine';
import type { UnoEngine } from './uno/unoEngine';
import type { KingsGameEngine } from './kings-game/kingsGameEngine';
import type { DoodlEngine } from './doodl/doodlEngine';

const SAFE_TRACK_INDICES = new Set([0, 8, 13, 21, 26, 34, 39, 47]);

const BOT_CONFESSIONS = [
  'I still talk to myself when debugging at 3 AM.',
  'I once ate someone else’s leftovers and blamed the cat.',
  'I secretly rehearse arguments in the shower.',
  'I have 40+ unread group chat messages right now.',
  'I pretend to understand the rules before reading them.',
];

const BOT_CLUES = ['classic', 'everyday', 'obvious', 'interesting', 'familiar', 'tricky'];

const BOT_DARES = [
  'Speak in a dramatic movie trailer voice for 1 round.',
  'Send a random emoji in room chat with zero context.',
  'Do your best robot impression on voice chat.',
];

const BOT_TRUTHS = [
  'What is the funniest thing you believed as a kid?',
  'Who in this room would survive longest in a zombie apocalypse?',
  'What is your most-used emoji this week?',
];

const pendingTimers = new Map<string, NodeJS.Timeout>();
const botDoodlTimers = new Map<string, NodeJS.Timeout>();

interface BotDoodlStrokeTemplate {
  tool: DoodlTool;
  color: string;
  size: number;
  filled?: boolean;
  points: DoodlPoint[];
}

const DOODL_BOT_TEMPLATES: Record<string, BotDoodlStrokeTemplate[]> = {
  sun: [
    { tool: 'circle', color: '#F59E0B', size: 10, filled: true, points: [{ x: 0.39, y: 0.32 }, { x: 0.61, y: 0.68 }] },
    { tool: 'line', color: '#F97316', size: 8, points: [{ x: 0.5, y: 0.14 }, { x: 0.5, y: 0.27 }] },
    { tool: 'line', color: '#F97316', size: 8, points: [{ x: 0.5, y: 0.73 }, { x: 0.5, y: 0.86 }] },
    { tool: 'line', color: '#F97316', size: 8, points: [{ x: 0.28, y: 0.5 }, { x: 0.36, y: 0.5 }] },
    { tool: 'line', color: '#F97316', size: 8, points: [{ x: 0.64, y: 0.5 }, { x: 0.72, y: 0.5 }] },
    { tool: 'line', color: '#F97316', size: 7, points: [{ x: 0.34, y: 0.24 }, { x: 0.4, y: 0.33 }] },
    { tool: 'line', color: '#F97316', size: 7, points: [{ x: 0.66, y: 0.24 }, { x: 0.6, y: 0.33 }] },
    { tool: 'line', color: '#F97316', size: 7, points: [{ x: 0.34, y: 0.76 }, { x: 0.4, y: 0.67 }] },
    { tool: 'line', color: '#F97316', size: 7, points: [{ x: 0.66, y: 0.76 }, { x: 0.6, y: 0.67 }] },
  ],
  house: [
    { tool: 'rect', color: '#8B5E3C', size: 8, filled: false, points: [{ x: 0.32, y: 0.46 }, { x: 0.68, y: 0.84 }] },
    { tool: 'pencil', color: '#E65C68', size: 10, points: [{ x: 0.28, y: 0.46 }, { x: 0.5, y: 0.18 }, { x: 0.72, y: 0.46 }] },
    { tool: 'rect', color: '#3478F6', size: 6, filled: true, points: [{ x: 0.46, y: 0.62 }, { x: 0.54, y: 0.84 }] },
    { tool: 'rect', color: '#38BDF8', size: 5, filled: true, points: [{ x: 0.36, y: 0.54 }, { x: 0.43, y: 0.64 }] },
    { tool: 'rect', color: '#38BDF8', size: 5, filled: true, points: [{ x: 0.57, y: 0.54 }, { x: 0.64, y: 0.64 }] },
  ],
  star: [
    { tool: 'pencil', color: '#F59E0B', size: 10, points: [{ x: 0.5, y: 0.16 }, { x: 0.59, y: 0.4 }, { x: 0.78, y: 0.42 }, { x: 0.63, y: 0.58 }, { x: 0.68, y: 0.84 }, { x: 0.5, y: 0.7 }, { x: 0.32, y: 0.84 }, { x: 0.37, y: 0.58 }, { x: 0.22, y: 0.42 }, { x: 0.41, y: 0.4 }, { x: 0.5, y: 0.16 }] },
  ],
  heart: [
    { tool: 'pencil', color: '#E65C68', size: 12, points: [{ x: 0.5, y: 0.8 }, { x: 0.3, y: 0.56 }, { x: 0.26, y: 0.36 }, { x: 0.38, y: 0.24 }, { x: 0.5, y: 0.38 }, { x: 0.62, y: 0.24 }, { x: 0.74, y: 0.36 }, { x: 0.7, y: 0.56 }, { x: 0.5, y: 0.8 }] },
  ],
  tree: [
    { tool: 'rect', color: '#8B5E3C', size: 8, filled: true, points: [{ x: 0.46, y: 0.56 }, { x: 0.54, y: 0.86 }] },
    { tool: 'circle', color: '#16A36A', size: 10, filled: true, points: [{ x: 0.34, y: 0.22 }, { x: 0.66, y: 0.62 }] },
    { tool: 'circle', color: '#059669', size: 8, filled: true, points: [{ x: 0.28, y: 0.34 }, { x: 0.52, y: 0.6 }] },
    { tool: 'circle', color: '#059669', size: 8, filled: true, points: [{ x: 0.48, y: 0.34 }, { x: 0.72, y: 0.6 }] },
  ],
  moon: [
    { tool: 'circle', color: '#F2A93B', size: 10, filled: true, points: [{ x: 0.34, y: 0.22 }, { x: 0.66, y: 0.76 }] },
    { tool: 'circle', color: '#FFFFFF', size: 10, filled: true, points: [{ x: 0.44, y: 0.2 }, { x: 0.74, y: 0.72 }] },
  ],
  boat: [
    { tool: 'line', color: '#06B6D4', size: 8, points: [{ x: 0.16, y: 0.76 }, { x: 0.84, y: 0.76 }] },
    { tool: 'pencil', color: '#8B5E3C', size: 10, points: [{ x: 0.28, y: 0.6 }, { x: 0.36, y: 0.76 }, { x: 0.64, y: 0.76 }, { x: 0.72, y: 0.6 }, { x: 0.28, y: 0.6 }] },
    { tool: 'line', color: '#4B5563', size: 7, points: [{ x: 0.5, y: 0.6 }, { x: 0.5, y: 0.24 }] },
    { tool: 'pencil', color: '#3478F6', size: 8, points: [{ x: 0.5, y: 0.24 }, { x: 0.68, y: 0.52 }, { x: 0.5, y: 0.54 }] },
  ],
  car: [
    { tool: 'rect', color: '#E65C68', size: 8, filled: true, points: [{ x: 0.24, y: 0.52 }, { x: 0.76, y: 0.72 }] },
    { tool: 'rect', color: '#E65C68', size: 8, filled: true, points: [{ x: 0.34, y: 0.34 }, { x: 0.66, y: 0.54 }] },
    { tool: 'rect', color: '#38BDF8', size: 4, filled: true, points: [{ x: 0.38, y: 0.38 }, { x: 0.48, y: 0.5 }] },
    { tool: 'rect', color: '#38BDF8', size: 4, filled: true, points: [{ x: 0.52, y: 0.38 }, { x: 0.62, y: 0.5 }] },
    { tool: 'circle', color: '#172B25', size: 6, filled: true, points: [{ x: 0.3, y: 0.64 }, { x: 0.4, y: 0.8 }] },
    { tool: 'circle', color: '#172B25', size: 6, filled: true, points: [{ x: 0.6, y: 0.64 }, { x: 0.7, y: 0.8 }] },
  ],
  flower: [
    { tool: 'line', color: '#16A36A', size: 8, points: [{ x: 0.5, y: 0.54 }, { x: 0.5, y: 0.88 }] },
    { tool: 'circle', color: '#EC4899', size: 6, filled: true, points: [{ x: 0.43, y: 0.2 }, { x: 0.57, y: 0.4 }] },
    { tool: 'circle', color: '#EC4899', size: 6, filled: true, points: [{ x: 0.43, y: 0.48 }, { x: 0.57, y: 0.68 }] },
    { tool: 'circle', color: '#EC4899', size: 6, filled: true, points: [{ x: 0.34, y: 0.34 }, { x: 0.48, y: 0.54 }] },
    { tool: 'circle', color: '#EC4899', size: 6, filled: true, points: [{ x: 0.52, y: 0.34 }, { x: 0.66, y: 0.54 }] },
    { tool: 'circle', color: '#F2A93B', size: 6, filled: true, points: [{ x: 0.44, y: 0.36 }, { x: 0.56, y: 0.52 }] },
  ],
  cloud: [
    { tool: 'circle', color: '#38BDF8', size: 8, filled: true, points: [{ x: 0.26, y: 0.44 }, { x: 0.52, y: 0.72 }] },
    { tool: 'circle', color: '#38BDF8', size: 8, filled: true, points: [{ x: 0.38, y: 0.3 }, { x: 0.64, y: 0.68 }] },
    { tool: 'circle', color: '#38BDF8', size: 8, filled: true, points: [{ x: 0.5, y: 0.44 }, { x: 0.74, y: 0.72 }] },
  ],
};

const DOODL_BOT_FALLBACK_STROKES: BotDoodlStrokeTemplate[] = [
  { tool: 'circle', color: '#F59E0B', size: 9, filled: false, points: [{ x: 0.34, y: 0.22 }, { x: 0.66, y: 0.76 }] },
  { tool: 'circle', color: '#172B25', size: 6, filled: true, points: [{ x: 0.42, y: 0.4 }, { x: 0.46, y: 0.47 }] },
  { tool: 'circle', color: '#172B25', size: 6, filled: true, points: [{ x: 0.54, y: 0.4 }, { x: 0.58, y: 0.47 }] },
  { tool: 'pencil', color: '#172B25', size: 8, points: [{ x: 0.42, y: 0.58 }, { x: 0.5, y: 0.65 }, { x: 0.58, y: 0.58 }] },
];

const DOODL_BOT_WRONG_GUESSES = ['chair', 'apple', 'house', 'river', 'cloud', 'pizza'];

interface BotDoodlProgress {
  turnKey: string;
  strokeIndex: number;
  guessStage: number;
}
const botDoodlProgress = new Map<string, BotDoodlProgress>();

function clearBotDoodlTimer(roomCode: string): void {
  const t = botDoodlTimers.get(roomCode);
  if (t) {
    clearTimeout(t);
    botDoodlTimers.delete(roomCode);
  }
}

function pickRandom<T>(arr: readonly T[]): T {
  return arr[crypto.randomInt(0, arr.length)]!;
}

/**
 * Picks the smartest legal token move for a Ludo bot:
 * 1. Capture an opponent on a non-safe square
 * 2. Reach Home (progress === 56)
 * 3. Deploy a token from Yard (-1 -> 0)
 * 4. Land on a safe star/start square
 * 5. Advance the furthest token
 */
function pickBestLudoToken(state: LudoState, botId: string): number {
  const bot = state.players.find((p) => p.playerId === botId);
  const dice = state.diceValue ?? 1;
  if (!bot || state.movableTokenIds.length === 0) return 0;

  let bestId = state.movableTokenIds[0]!;
  let bestScore = -999;

  for (const tid of state.movableTokenIds) {
    const token = bot.tokens.find((t) => t.id === tid);
    if (!token) continue;
    const nextProgress = token.progress === -1 ? 0 : token.progress + dice;
    let score = nextProgress;

    if (nextProgress === 56) {
      score += 500;
    } else if (token.progress === -1) {
      score += 180;
    } else {
      const nextTrack = getGlobalTrackIndex(bot.color, nextProgress);
      if (nextTrack !== null) {
        if (SAFE_TRACK_INDICES.has(nextTrack)) {
          score += 90;
        } else {
          const canCapture = state.players.some(
            (other) =>
              other.playerId !== botId &&
              other.tokens.some(
                (ot) => getGlobalTrackIndex(other.color, ot.progress) === nextTrack
              )
          );
          if (canCapture) score += 600;
        }
      }
    }

    if (score > bestScore) {
      bestScore = score;
      bestId = tid;
    }
  }

  return bestId;
}

export function scheduleBotTurn(
  internal: InternalRoom,
  state: ActiveGameState,
  buildCtx: () => GameRuntimeContext
): void {
  const roomCode = internal.state.code;
  const existing = pendingTimers.get(roomCode);
  if (existing) {
    clearTimeout(existing);
    pendingTimers.delete(roomCode);
  }

  if (internal.state.status !== 'playing' || !internal.engine) return;
  const bots = internal.state.players.filter((p) => p.isBot);
  if (bots.length === 0) return;

  const delayMs = state.gameId === 'uno' ? 1850 : 900;

  const timer = setTimeout(() => {
    pendingTimers.delete(roomCode);
    if (internal.state.status !== 'playing' || !internal.engine) return;
    const ctx = buildCtx();
    const engine = internal.engine;

    try {
      const freshState = engine.getPublicState();
      runBotStep(engine, freshState, ctx, bots.map((b) => b.id));
    } catch {
      // Ignore stale timer errors if room/game changed mid-flight
    }
  }, delayMs);

  pendingTimers.set(roomCode, timer);
}

export function clearBotTimers(roomCode: string): void {
  const existing = pendingTimers.get(roomCode);
  if (existing) {
    clearTimeout(existing);
    pendingTimers.delete(roomCode);
  }
  clearBotDoodlTimer(roomCode);
  botDoodlProgress.delete(roomCode);
}

function runBotStep(
  engine: NonNullable<InternalRoom['engine']>,
  state: ActiveGameState,
  ctx: GameRuntimeContext,
  botIds: string[]
): void {
  const botSet = new Set(botIds);

  // 0. TIC TAC TOE (Smart Win / Block / Center / Corner AI)
  if (state.gameId === 'tic-tac-toe' && 'board' in state) {
    if (state.phase !== 'playing') return;
    if (!botSet.has(state.currentTurnPlayerId)) return;

    const mySym: 'X' | 'O' = state.currentTurnPlayerId === state.playerXId ? 'X' : 'O';
    const oppSym: 'X' | 'O' = mySym === 'X' ? 'O' : 'X';
    const empty = state.board
      .map((cell, idx) => (cell === null ? idx : -1))
      .filter((idx) => idx >= 0);
    if (empty.length === 0) return;

    for (const idx of empty) {
      const copy = [...state.board];
      copy[idx] = mySym;
      if (findTicTacToeWinner(copy)) {
        engine.handleAction(ctx, state.currentTurnPlayerId, 'move', { index: idx });
        return;
      }
    }
    for (const idx of empty) {
      const copy = [...state.board];
      copy[idx] = oppSym;
      if (findTicTacToeWinner(copy)) {
        engine.handleAction(ctx, state.currentTurnPlayerId, 'move', { index: idx });
        return;
      }
    }
    const preferred = [4, 0, 2, 6, 8].find((i) => state.board[i] === null);
    const chosen = preferred ?? pickRandom(empty);
    engine.handleAction(ctx, state.currentTurnPlayerId, 'move', { index: chosen });
    return;
  }

  // 0.5 DOTS & BOXES (Complete 3-sided boxes, otherwise pick safe edges)
  if (state.gameId === 'dots-and-boxes' && 'hLines' in state) {
    if (state.phase !== 'playing') return;
    if (!botSet.has(state.activePlayerId)) return;

    const moves: Array<{ kind: 'h' | 'v'; index: number }> = [];
    state.hLines.forEach((v, i) => {
      if (v === null) moves.push({ kind: 'h', index: i });
    });
    state.vLines.forEach((v, i) => {
      if (v === null) moves.push({ kind: 'v', index: i });
    });
    if (moves.length === 0) return;

    // 1. Any move that completes a box (adjacent box has 3 sides filled)
    for (const m of moves) {
      const adj = getAdjacentBoxes(state.gridSize, m.kind, m.index);
      if (adj.some(([r, c]) => countBoxSides(state.gridSize, state.hLines, state.vLines, r, c) === 3)) {
        engine.handleAction(ctx, state.activePlayerId, 'draw-line', m);
        return;
      }
    }
    // 2. Safe move (does NOT create a 3-sided box for the opponent)
    const safeMoves = moves.filter((m) => {
      const adj = getAdjacentBoxes(state.gridSize, m.kind, m.index);
      return adj.every(
        ([r, c]) => countBoxSides(state.gridSize, state.hLines, state.vLines, r, c) < 2
      );
    });
    const chosen = safeMoves.length > 0 ? pickRandom(safeMoves) : pickRandom(moves);
    engine.handleAction(ctx, state.activePlayerId, 'draw-line', chosen);
    return;
  }

  // 0.7 CHESS (Smart tactical AI: captures, checks, promotions, center control)
  if (state.gameId === 'chess' && 'legalMoves' in state) {
    if (state.phase !== 'playing') return;
    if (!botSet.has(state.currentTurnPlayerId)) return;
    const move = pickBestChessMove(state);
    if (!move) return;
    engine.handleAction(ctx, state.currentTurnPlayerId, 'move', move);
    return;
  }

  // 0.8 ROCK PAPER SCISSORS
  if (state.gameId === 'rock-paper-scissors' && 'lockedPlayerIds' in state) {
    if (state.phase !== 'choosing') return;
    const activeBot = [state.player1Id, state.player2Id].find(
      (id) => botSet.has(id) && !state.lockedPlayerIds.includes(id)
    );
    if (!activeBot) return;
    const choice = pickRandom(['rock', 'paper', 'scissors'] as const);
    engine.handleAction(ctx, activeBot, 'pick', { choice });
    return;
  }

  // 0.9 MEMORY MATCH
  if (state.gameId === 'memory-match' && 'pairCounts' in state) {
    if (state.phase !== 'playing') return;
    if (!botSet.has(state.activePlayerId)) return;
    const hidden = state.cards
      .filter((c) => !c.isFlipped && c.matchedBy === null)
      .map((c) => c.index);
    if (hidden.length === 0) return;
    engine.handleAction(ctx, state.activePlayerId, 'flip', { index: pickRandom(hidden) });
    return;
  }

  // 0.10 CONNECT 4 (Win / Block / Center AI)
  if (state.gameId === 'connect-4' && 'winningCells' in state) {
    if (state.phase !== 'playing') return;
    if (!botSet.has(state.currentTurnPlayerId)) return;
    const myMark: 1 | 2 = state.currentTurnPlayerId === state.player1Id ? 1 : 2;
    const oppMark: 1 | 2 = myMark === 1 ? 2 : 1;
    const validCols = [0, 1, 2, 3, 4, 5, 6].filter((c) => findDropRow(state.board, c) >= 0);
    if (validCols.length === 0) return;

    for (const c of validCols) {
      const r = findDropRow(state.board, c);
      const copy = [...state.board];
      copy[r * 7 + c] = myMark;
      if (findConnect4Winner(copy)) {
        engine.handleAction(ctx, state.currentTurnPlayerId, 'drop', { col: c });
        return;
      }
    }
    for (const c of validCols) {
      const r = findDropRow(state.board, c);
      const copy = [...state.board];
      copy[r * 7 + c] = oppMark;
      if (findConnect4Winner(copy)) {
        engine.handleAction(ctx, state.currentTurnPlayerId, 'drop', { col: c });
        return;
      }
    }
    const col = validCols.includes(3) ? 3 : pickRandom(validCols);
    engine.handleAction(ctx, state.currentTurnPlayerId, 'drop', { col });
    return;
  }

  // 0.11 HANGMAN
  if (state.gameId === 'hangman' && 'maskedWord' in state) {
    if (state.phase !== 'playing') return;
    if (!botSet.has(state.activePlayerId)) return;
    const common = 'ETAOINSHRDLCUMWFGYPBVKJXQZ'.split('');
    const left = common.filter((ch) => !state.guessedLetters.includes(ch));
    if (left.length === 0) return;
    engine.handleAction(ctx, state.activePlayerId, 'guess', { letter: left[0] });
    return;
  }

  // 0.12 BATTLESHIP
  if (state.gameId === 'battleship' && 'shipsRemaining' in state) {
    if (state.phase !== 'playing') return;
    if (!botSet.has(state.activePlayerId)) return;
    const shots = state.shotsByPlayer[state.activePlayerId] ?? {};
    const open = Array.from({ length: state.size * state.size }, (_, i) => i).filter(
      (i) => !shots[i]
    );
    if (open.length === 0) return;
    engine.handleAction(ctx, state.activePlayerId, 'fire', { cell: pickRandom(open) });
    return;
  }

  // 0.13 CHECKERS
  if (state.gameId === 'checkers' && 'redCount' in state) {
    if (state.phase !== 'playing') return;
    if (!botSet.has(state.currentTurnPlayerId)) return;
    if (state.legalMoves.length === 0) return;
    const chosen =
      state.legalMoves.find((m) => m.captureIndex !== undefined) ??
      pickRandom(state.legalMoves);
    engine.handleAction(ctx, state.currentTurnPlayerId, 'move', {
      from: chosen.from,
      to: chosen.to,
    });
    return;
  }

  // 1. LUDO
  if (state.gameId === 'ludo' && 'turnOrder' in state) {
    if (state.phase === 'finished') return;
    if (!botSet.has(state.activePlayerId)) return;

    if (state.phase === 'rolling') {
      engine.handleAction(ctx, state.activePlayerId, 'roll');
    } else if (state.phase === 'moving') {
      const tokenId = pickBestLudoToken(state, state.activePlayerId);
      engine.handleAction(ctx, state.activePlayerId, 'move', { tokenId });
    }
    return;
  }

  // 1b. UNO
  if (state.gameId === 'uno') {
    if (state.phase !== 'PLAYING') return;
    if (
      state.vulnerableUnoPlayerId &&
      !botSet.has(state.vulnerableUnoPlayerId) &&
      crypto.randomInt(0, 10) < 6
    ) {
      const catcher = botIds[0];
      if (catcher) engine.handleAction(ctx, catcher, 'catch-uno');
    }
    if (!state.currentPlayerId || !botSet.has(state.currentPlayerId)) return;

    const botId = state.currentPlayerId;
    const unoEngine = engine as unknown as UnoEngine;
    const priv = unoEngine.getPrivateState(botId);

    const pickColor = (): UnoColor => {
      const counts: Record<UnoColor, number> = { red: 0, yellow: 0, green: 0, blue: 0 };
      for (const c of priv.hand) {
        if (c.color !== 'wild') counts[c.color] += 1;
      }
      return (Object.entries(counts).sort((a, b) => b[1] - a[1])[0]?.[0] as UnoColor) ?? 'red';
    };

    const pickSwapTarget = (): string | undefined => {
      const others = state.turnOrder.filter((id) => id !== botId);
      others.sort((a, b) => (state.cardCounts[a] ?? 99) - (state.cardCounts[b] ?? 99));
      return others[0];
    };

    if (priv.playableCardIds.length > 0) {
      const playableCards = priv.hand.filter((c) => priv.playableCardIds.includes(c.id));
      const colored = playableCards.find((c) => c.color !== 'wild');
      const chosen = colored ?? playableCards[0]!;
      if (priv.hand.length === 2 && crypto.randomInt(0, 10) < 8) {
        engine.handleAction(ctx, botId, 'call-uno');
      }
      engine.handleAction(ctx, botId, 'play-card', {
        cardId: chosen.id,
        chosenColor: chosen.color === 'wild' ? pickColor() : undefined,
        swapTargetId: chosen.value === '7' ? pickSwapTarget() : undefined,
      });
    } else {
      engine.handleAction(ctx, botId, 'draw-card');
      const afterDraw = unoEngine.getPrivateState(botId);
      if (afterDraw.drawnPlayableCardId) {
        const drawn = afterDraw.hand.find((c) => c.id === afterDraw.drawnPlayableCardId);
        if (drawn) {
          engine.handleAction(ctx, botId, 'play-card', {
            cardId: drawn.id,
            chosenColor: drawn.color === 'wild' ? pickColor() : undefined,
            swapTargetId: drawn.value === '7' ? pickSwapTarget() : undefined,
          });
        }
      }
    }
    return;
  }

  // 2. TRUTH OR DARE
  if (state.gameId === 'truth-dare') {
    if (!state.activePlayerId || !botSet.has(state.activePlayerId)) return;
    if (state.phase === 'choosing-type') {
      engine.handleAction(ctx, state.activePlayerId, 'choose-type', {
        choice: crypto.randomInt(0, 2) === 0 ? 'truth' : 'dare',
      });
    } else if (state.phase === 'performing') {
      engine.handleAction(ctx, state.activePlayerId, 'complete');
    }
    return;
  }

  // 2b. DOODL (Bots sketch simple templates stroke-by-stroke and guess in solo+bot rooms)
  if (state.gameId === 'doodl' && 'currentDrawerId' in state && state.currentDrawerId) {
    const doodlEngine = engine as DoodlEngine;
    const turnKey = `${state.round}:${state.currentDrawerId}:${state.phase}`;
    const roomCode = ctx.roomCode;

    if (botSet.has(state.currentDrawerId)) {
      if (state.phase === 'WORD_SELECTION') {
        botDoodlProgress.delete(roomCode);
        clearBotDoodlTimer(roomCode);
        const priv =
          typeof doodlEngine.getPrivateState === 'function'
            ? doodlEngine.getPrivateState(state.currentDrawerId)
            : null;
        const options = priv?.wordOptions ?? [];
        const templated = options.find(
          (w) => DOODL_BOT_TEMPLATES[w.trim().toLowerCase()]
        );
        const word = templated ?? options[0];
        if (word) {
          engine.handleAction(ctx, state.currentDrawerId, 'select-word', { word });
        }
        return;
      }

      if (state.phase === 'DRAWING') {
        const drawerId = state.currentDrawerId;
        const priv =
          typeof doodlEngine.getPrivateState === 'function'
            ? doodlEngine.getPrivateState(drawerId)
            : null;
        const secretKey = priv?.secretWord?.trim().toLowerCase() ?? '';
        const template =
          DOODL_BOT_TEMPLATES[secretKey] ?? DOODL_BOT_FALLBACK_STROKES;

        let progress = botDoodlProgress.get(roomCode);
        if (!progress || progress.turnKey !== turnKey) {
          progress = { turnKey, strokeIndex: 0, guessStage: 0 };
          botDoodlProgress.set(roomCode, progress);
        }

        if (progress.strokeIndex < template.length) {
          const tpl = template[progress.strokeIndex]!;
          const strokeId = `bot-${Date.now()}-${progress.strokeIndex}`;
          const firstPt = tpl.points[0]!;
          const created = doodlEngine.startStroke(drawerId, {
            id: strokeId,
            tool: tpl.tool,
            color: tpl.color,
            size: tpl.size,
            point: firstPt,
            filled: tpl.filled,
          });
          if (created) {
            for (let i = 1; i < tpl.points.length; i++) {
              doodlEngine.appendPoint(drawerId, strokeId, tpl.points[i]!);
            }
            if (typeof doodlEngine.syncStrokesToRoom === 'function') {
              doodlEngine.syncStrokesToRoom(ctx);
            }
          }
          progress.strokeIndex += 1;

          clearBotDoodlTimer(roomCode);
          const nextDelay = progress.strokeIndex < template.length ? 1100 : 12_000;
          botDoodlTimers.set(
            roomCode,
            setTimeout(() => {
              botDoodlTimers.delete(roomCode);
              try {
                const fresh = engine.getPublicState();
                runBotStep(engine, fresh, ctx, botIds);
              } catch {
                // ignore stale timer
              }
            }, nextDelay)
          );
          return;
        }

        // All template strokes drawn: only force-end turn in untimed mode (endsAt === null)
        if (state.endsAt === null) {
          engine.handleAction(ctx, drawerId, 'end-turn');
        }
        return;
      }
      return;
    }

    // Human is drawing: if all non-drawer connected players are bots, schedule playful wrong guess then correct guess
    if (state.phase === 'DRAWING') {
      const nonDrawerHumans = ctx.players.filter(
        (p) => p.id !== state.currentDrawerId && !p.isBot && p.presence !== 'disconnected'
      );
      if (nonDrawerHumans.length > 0) return;

      const guessingBot = ctx.players.find(
        (p) => p.id !== state.currentDrawerId && p.isBot
      );
      if (!guessingBot) return;

      let progress = botDoodlProgress.get(roomCode);
      if (!progress || progress.turnKey !== turnKey) {
        progress = { turnKey, strokeIndex: 0, guessStage: 0 };
        botDoodlProgress.set(roomCode, progress);
      }

      if (progress.guessStage === 0) {
        progress.guessStage = 1;
        clearBotDoodlTimer(roomCode);
        botDoodlTimers.set(
          roomCode,
          setTimeout(() => {
            botDoodlTimers.delete(roomCode);
            try {
              const fresh = engine.getPublicState();
              if (fresh.gameId !== 'doodl' || fresh.phase !== 'DRAWING') return;
              const wrong = pickRandom(DOODL_BOT_WRONG_GUESSES);
              doodlEngine.evaluateAndApplyGuess(ctx, guessingBot.id, wrong);
              runBotStep(engine, engine.getPublicState(), ctx, botIds);
            } catch {
              // ignore stale timer
            }
          }, 12_000)
        );
      } else if (progress.guessStage === 1) {
        progress.guessStage = 2;
        clearBotDoodlTimer(roomCode);
        botDoodlTimers.set(
          roomCode,
          setTimeout(() => {
            botDoodlTimers.delete(roomCode);
            try {
              const fresh = engine.getPublicState();
              if (
                fresh.gameId !== 'doodl' ||
                fresh.phase !== 'DRAWING' ||
                !fresh.currentDrawerId
              ) {
                return;
              }
              const priv = doodlEngine.getPrivateState(fresh.currentDrawerId);
              if (priv.secretWord) {
                doodlEngine.evaluateAndApplyGuess(ctx, guessingBot.id, priv.secretWord);
              }
            } catch {
              // ignore stale timer
            }
          }, 10_000)
        );
      }
    }
    return;
  }

  // 3. KING'S GAME
  if (state.gameId === 'kings-game') {
    if (state.phase === 'coup-dares' && engine.handleSubmit) {
      const submitted = new Set(state.coupDaresSubmittedPlayerIds);
      const pendingBot = botIds.find((id) => !submitted.has(id));
      if (pendingBot) {
        engine.handleSubmit(ctx, pendingBot, { text: pickRandom(BOT_DARES) });
      }
      return;
    }

    if (
      (state.phase === 'king-announced' || state.phase === 'king-assigning') &&
      state.kingPlayerId &&
      botSet.has(state.kingPlayerId) &&
      !state.assignmentsSubmitted &&
      engine.handleSubmit
    ) {
      const kingsEngine = engine as KingsGameEngine;
      const kingPriv =
        typeof kingsEngine.getPrivateState === 'function'
          ? kingsEngine.getPrivateState(state.kingPlayerId)
          : null;
      const myNum = kingPriv?.myNumber ?? null;
      const validTargets = state.numberSlots
        .map((s) => s.number)
        .filter((n) => n !== myNum);
      if (validTargets.length === 0) return;

      const assignments = validTargets.map((targetNumber, i) => {
        const isDare = i % 2 === 0;
        return {
          targetNumber,
          type: isDare ? ('dare' as const) : ('truth' as const),
          level: 'funny' as const,
          isStarPick: i === 0,
          text: isDare ? pickRandom(BOT_DARES) : pickRandom(BOT_TRUTHS),
        };
      });
      engine.handleSubmit(ctx, state.kingPlayerId, { assignments });
      return;
    }

    if (state.phase === 'revealing' && state.kingPlayerId && botSet.has(state.kingPlayerId)) {
      const current = state.revealedAssignments[state.currentRevealIndex];
      if (current && !current.unmasked) {
        engine.handleAction(ctx, state.kingPlayerId, 'unmask-current');
      } else if (current && current.unmasked) {
        engine.handleAction(ctx, state.kingPlayerId, 'resolve-assignment', {
          outcome: 'completed',
        });
      } else {
        engine.handleAction(ctx, state.kingPlayerId, 'reveal-next');
      }
      return;
    }

    if (state.phase === 'king-twist' && state.kingPlayerId && botSet.has(state.kingPlayerId)) {
      if (state.kingTwist?.status === 'pending') {
        engine.handleAction(ctx, state.kingPlayerId, 'resolve-king-twist', {
          outcome: 'completed',
        });
      } else {
        engine.handleAction(ctx, state.kingPlayerId, 'next-round');
      }
    }
    return;
  }

  // 4. WHO SAID THAT
  if (state.gameId === 'who-said-that') {
    if (state.phase === 'submitting' && engine.handleSubmit) {
      const pendingBot = botIds.find(
        (id) =>
          id !== state.spotlightPlayerId && !state.submittedPlayerIds.includes(id)
      );
      if (pendingBot) {
        engine.handleSubmit(ctx, pendingBot, {
          text: pickRandom(BOT_CONFESSIONS),
          category: 'funny',
        });
      }
      return;
    }
    if (state.phase === 'guessing' && engine.handleVote) {
      const unvotedBot = botIds.find((id) => !state.guessedPlayerIds.includes(id));
      if (unvotedBot) {
        const candidates = ctx.players.filter((p) => p.id !== unvotedBot);
        if (candidates.length > 0) {
          engine.handleVote(ctx, unvotedBot, {
            targetPlayerId: pickRandom(candidates).id,
          });
        }
      }
    }
    return;
  }

  // 5. IMPOSTER
  if (state.gameId === 'imposter' && 'turnOrder' in state) {
    if (state.phase === 'ROLE_ASSIGNMENT') {
      const unconfirmed = botIds.find(
        (id) => state.activePlayerIds.includes(id) && !state.confirmedPlayerIds.includes(id)
      );
      if (unconfirmed) {
        engine.handleAction(ctx, unconfirmed, 'confirm-role');
      }
      return;
    }

    if (state.phase === 'CLUE_PHASE' && state.currentTurnPlayerId && botSet.has(state.currentTurnPlayerId)) {
      if (engine.handleSubmit) {
        engine.handleSubmit(ctx, state.currentTurnPlayerId, { clue: pickRandom(BOT_CLUES) });
      }
      return;
    }

    if ((state.phase === 'VOTING_PHASE' || state.phase === 'REVOTE_PHASE') && engine.handleVote) {
      const unvotedBot = botIds.find(
        (id) => state.activePlayerIds.includes(id) && !state.votedPlayerIds.includes(id)
      );
      if (unvotedBot) {
        const pool =
          state.phase === 'REVOTE_PHASE' && state.tiedPlayerIds.length > 0
            ? state.tiedPlayerIds.filter((id) => id !== unvotedBot)
            : state.activePlayerIds.filter((id) => id !== unvotedBot);
        if (pool.length > 0) {
          engine.handleVote(ctx, unvotedBot, { targetPlayerId: pickRandom(pool) });
        }
      }
      return;
    }

    if (
      state.phase === 'FINAL_GUESS_PHASE' &&
      state.finalGuessPlayerId &&
      botSet.has(state.finalGuessPlayerId) &&
      engine.handleSubmit
    ) {
      engine.handleSubmit(ctx, state.finalGuessPlayerId, { guess: 'apple' });
    }
    return;
  }

  // 6. PARTY GAMES (most-likely-to, never-have-i-ever, would-you-rather, hot-takes, two-truths-lie, quick-quiz, random-wheel, custom-polls)
  if ('options' in state && 'votedPlayerIds' in state) {
    if (
      state.phase === 'prompt' &&
      state.gameId === 'two-truths-lie' &&
      state.storytellerId &&
      botSet.has(state.storytellerId) &&
      engine.handleSubmit
    ) {
      engine.handleSubmit(ctx, state.storytellerId, {
        statements: [
          'I have stayed awake 24 hours straight.',
          'I can speak four languages fluently.',
          'I love late-night snacks.',
        ],
        lieIndex: 1,
      });
      return;
    }

    if (state.phase === 'voting' && engine.handleVote && state.options.length > 0) {
      const unvotedBot = botIds.find((id) => !state.votedPlayerIds.includes(id));
      if (unvotedBot) {
        engine.handleVote(ctx, unvotedBot, {
          optionId: pickRandom(state.options).id,
        });
      }
    }
  }
}
