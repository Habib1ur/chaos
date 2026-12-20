import type { GameId } from '@chaos/shared';
import type { GameEngine } from '../../server/src/games/engine';
import { TruthDareEngine } from '../../server/src/games/truth-dare/truthDareEngine';
import { KingsGameEngine } from '../../server/src/games/kings-game/kingsGameEngine';
import { WhoSaidThatEngine } from '../../server/src/games/who-said-that/whoSaidThatEngine';
import { ImposterEngine } from '../../server/src/games/imposter/imposterEngine';
import { UnoEngine } from '../../server/src/games/uno/unoEngine';
import { LudoEngine } from '../../server/src/games/ludo/ludoEngine';
import { TicTacToeEngine } from '../../server/src/games/tic-tac-toe/ticTacToeEngine';
import { DotsAndBoxesEngine } from '../../server/src/games/dots-and-boxes/dotsAndBoxesEngine';
import { ChessEngine } from '../../server/src/games/chess/chessEngine';
import { RpsEngine } from '../../server/src/games/rock-paper-scissors/rpsEngine';
import { MemoryMatchEngine } from '../../server/src/games/memory-match/memoryEngine';
import { Connect4Engine } from '../../server/src/games/connect-4/connect4Engine';
import { HangmanEngine } from '../../server/src/games/hangman/hangmanEngine';
import { BattleshipEngine } from '../../server/src/games/battleship/battleshipEngine';
import { CheckersEngine } from '../../server/src/games/checkers/checkersEngine';
import { DoodlEngine } from '../../server/src/games/doodl/doodlEngine';
import { PartyGamesEngine } from '../../server/src/games/party-games/partyGamesEngine';

export function createGameEngine(gameId: GameId): GameEngine {
  switch (gameId) {
    case 'truth-dare':
      return new TruthDareEngine();
    case 'kings-game':
      return new KingsGameEngine();
    case 'who-said-that':
      return new WhoSaidThatEngine();
    case 'imposter':
      return new ImposterEngine();
    case 'uno':
      return new UnoEngine();
    case 'ludo':
      return new LudoEngine();
    case 'doodl':
      return new DoodlEngine();
    case 'tic-tac-toe':
      return new TicTacToeEngine();
    case 'dots-and-boxes':
      return new DotsAndBoxesEngine();
    case 'chess':
      return new ChessEngine();
    case 'rock-paper-scissors':
      return new RpsEngine();
    case 'memory-match':
      return new MemoryMatchEngine();
    case 'connect-4':
      return new Connect4Engine();
    case 'hangman':
      return new HangmanEngine();
    case 'battleship':
      return new BattleshipEngine();
    case 'checkers':
      return new CheckersEngine();
    default:
      return new PartyGamesEngine(gameId);
  }
}
