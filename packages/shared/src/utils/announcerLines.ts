import type { GameId } from '../constants/games';
import type { GameResultSummary } from '../types';

const lastPicked = new Map<string, number>();

function pickVaried(bucket: string, lines: readonly string[]): string {
  if (lines.length === 0) return '';
  if (lines.length === 1) return lines[0]!;
  const prev = lastPicked.get(bucket) ?? -1;
  let idx = Math.floor(Math.random() * lines.length);
  if (idx === prev) idx = (idx + 1) % lines.length;
  lastPicked.set(bucket, idx);
  return lines[idx]!;
}

export function getArenaEntryLine(nickname: string): string {
  const name = nickname.trim() || 'A challenger';
  const lines = [
    `${name} entered the arena!`,
    `Watch out — ${name} just pulled up!`,
    `Step aside, ${name} is in the building!`,
    `Fresh challenger alert: welcome ${name}!`,
    `${name} joined the chaos!`,
    `Look who arrived — ${name} is ready to play!`,
    `Game on! ${name} has stepped onto the stage!`,
    `The lobby just got louder — hello ${name}!`,
  ];
  return pickVaried('entry', lines);
}

export function getGameStartLine(gameName: string): string {
  const name = gameName.trim() || 'the match';
  const lines = [
    `Lock in everyone! Starting ${name}!`,
    `Let the chaos begin! ${name} is live!`,
    `Eyes up, hands ready — it's time for ${name}!`,
    `Here we go! ${name} starts right now!`,
  ];
  return pickVaried('start', lines);
}

export function getRoundWinLine(winnerName: string, subtitle?: string): string {
  const name = winnerName.trim() || 'Player';
  const sub = (subtitle || '').toLowerCase();

  if (sub.includes('checkmate')) {
    return pickVaried('checkmate', [
      `Checkmate! ${name} wins the board!`,
      `King down! Brilliant checkmate by ${name}!`,
      `Game over — ${name} delivers checkmate!`,
    ]);
  }
  if (sub.includes('resign')) {
    return pickVaried('resign', [
      `${name} takes the win by resignation!`,
      `Victory conceded! ${name} claims the round!`,
    ]);
  }
  if (sub.includes('check')) {
    return pickVaried('check', [
      `Check!`,
      `Watch your king — check!`,
      `Danger on the board — check!`,
    ]);
  }

  return pickVaried('round-win', [
    `${name} takes the round!`,
    `Point goes to ${name}!`,
    `Clean play! ${name} wins that round!`,
    `Unstoppable! ${name} grabs the win!`,
    `Nice move! ${name} leads the way!`,
  ]);
}

export function getDrawLine(): string {
  return pickVaried('draw', [
    `It's a draw! Dead even!`,
    `Standoff! Nobody backs down!`,
    `Split decision — that round is a tie!`,
  ]);
}

const GAME_WINNER_TEMPLATES: Partial<Record<GameId, readonly string[]>> = {
  chess: [
    'Checkmate! {name} takes the chess crown with {score} points!',
    'Grandmaster energy! {name} outsmarted everyone with {score} points!',
    'The board belongs to {name}! Victory with {score} points!',
  ],
  'tic-tac-toe': [
    'Three in a row! {name} owns the grid with {score} points!',
    'Zero mercy! {name} dominates Tic Tac Toe with {score} points!',
    'Clean sweep! {name} wins the showdown with {score} points!',
  ],
  'dots-and-boxes': [
    'Territory claimed! {name} rules Dots and Boxes with {score} points!',
    'Boxed everyone out! {name} wins with {score} points!',
    'Total grid control! {name} takes the victory with {score} points!',
  ],
  ludo: [
    'All tokens home! {name} conquers the Ludo board with {score} points!',
    'Rolling hot! {name} claims the Ludo crown with {score} points!',
    'No captures left to stop {name}! Ludo champion with {score} points!',
  ],
  uno: [
    'Zero cards left! {name} yells UNO and takes the crown with {score} points!',
    'Reversed the whole lobby! {name} wins UNO with {score} points!',
    'Wild finish! {name} is your UNO champion with {score} points!',
  ],
  doodl: [
    'Absolute masterpiece! {name} wins Doodl with {score} points!',
    'Brush of a champion! {name} tops Doodl with {score} points!',
  ],
  'truth-dare': [
    'Fearless! {name} survived the dares and wins with {score} points!',
    'No skips, all glory! {name} takes Truth or Dare with {score} points!',
  ],
  'kings-game': [
    'All hail! {name} rules the throne in King’s Game with {score} points!',
    'Bow down to the crown! {name} wins with {score} points!',
  ],
  'who-said-that': [
    'Top detective! {name} saw right through everyone with {score} points!',
    'Secrets exposed! {name} wins Who Said That with {score} points!',
  ],
  'quick-quiz': [
    'Big brain alert! {name} dominates Quick Quiz with {score} points!',
    'Fastest mind in the room! {name} wins with {score} points!',
  ],
  'rock-paper-scissors': [
    'Mind reader! {name} wins Rock Paper Scissors with {score} points!',
    'Clutched the showdown! {name} takes it with {score} points!',
  ],
  'memory-match': [
    'Photographic memory! {name} wins Memory Match with {score} points!',
    'Unbelievable recall! {name} matched their way to victory with {score} points!',
  ],
  'connect-4': [
    'Four in a row! {name} wins Connect 4 with {score} points!',
    'Gravity master! {name} dominates the grid with {score} points!',
  ],
  hangman: [
    'Word wizard! {name} solved it and wins with {score} points!',
    'Saved from the gallows! {name} takes Hangman with {score} points!',
  ],
  battleship: [
    'Direct hit! {name} sank the entire fleet with {score} points!',
    'Admiral of the seas! {name} wins Battleship with {score} points!',
  ],
  checkers: [
    'Crown the king! {name} wins Checkers with {score} points!',
    'Double jump domination! {name} takes Checkers with {score} points!',
  ],
};

export function getWinnerLine(results: GameResultSummary): string {
  const champ = results.rankings[0];
  const topHighlight = results.highlights[0]?.title;

  if (results.gameId === 'imposter' && topHighlight) {
    const mvpPart = champ ? ` ${champ.nickname} earns MVP with ${champ.score} points!` : '';
    return pickVaried('winner-imposter', [
      `Case closed! ${topHighlight}.${mvpPart}`,
      `The truth is out! ${topHighlight}.${mvpPart}`,
      `What a bluff! ${topHighlight}.${mvpPart}`,
    ]);
  }

  if (!champ) {
    return `Match complete in ${results.gameName}! What a round!`;
  }

  const gameLines = GAME_WINNER_TEMPLATES[results.gameId];
  const generalLines = [
    `Boom! {name} takes the crown in ${results.gameName} with {score} points!`,
    `Victory! {name} conquers ${results.gameName} scoring {score} points!`,
    `Give it up for {name}, your ${results.gameName} champion with {score} points!`,
    `Unbelievable finish! {name} wins ${results.gameName} with {score} points!`,
  ];
  const template = pickVaried(`winner-${results.gameId}`, gameLines ?? generalLines);
  return template
    .replace('{name}', champ.nickname)
    .replace('{score}', String(champ.score));
}

export function getWinnerLineFromBanner(headline: string, subtitle: string, kind: 'match' | 'round'): string {
  if (kind === 'match') {
    const cleanHead = headline.trim();
    const cleanSub = subtitle.trim();
    return pickVaried('banner-match', [
      `${cleanHead} ${cleanSub}!`,
      `Champion alert! ${cleanHead}`,
      `That's game! ${cleanHead}`,
    ]);
  }
  const name = headline.replace(/\s*wins!?$/i, '').trim() || headline;
  return getRoundWinLine(name, subtitle);
}
