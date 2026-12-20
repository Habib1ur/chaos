import type { GameId } from '@chaos/shared';

const ART_STYLES: Record<
  GameId,
  { bg: string; accent: string; secondary: string; emoji: string; tag: string }
> = {
  imposter: {
    bg: '#1D1528',
    accent: '#FF6548',
    secondary: '#C5F36A',
    emoji: '🕵️‍♂️',
    tag: 'DEDUCTION',
  },
  'kings-game': {
    bg: '#1E1730',
    accent: '#9B72FF',
    secondary: '#F4BD68',
    emoji: '👑',
    tag: 'ROYAL DECREES',
  },
  'who-said-that': {
    bg: '#191729',
    accent: '#9B72FF',
    secondary: '#C5F36A',
    emoji: '🎭',
    tag: 'ANONYMOUS',
  },
  ludo: {
    bg: '#141E2E',
    accent: '#22C55E',
    secondary: '#EAB308',
    emoji: '🎲',
    tag: 'BOARD CLASSIC',
  },
  uno: {
    bg: '#231319',
    accent: '#FF4D5A',
    secondary: '#F7C948',
    emoji: '🃏',
    tag: 'CARD CLASSIC',
  },
  'tic-tac-toe': {
    bg: '#161726',
    accent: '#FF6548',
    secondary: '#9B72FF',
    emoji: '❌',
    tag: 'CLASSIC 1V1',
  },
  'dots-and-boxes': {
    bg: '#131D28',
    accent: '#38BDF8',
    secondary: '#C5F36A',
    emoji: '🟦',
    tag: 'STRATEGY',
  },
  doodl: {
    bg: '#132421',
    accent: '#10B981',
    secondary: '#38BDF8',
    emoji: '🎨',
    tag: 'DRAW & GUESS',
  },
  chess: {
    bg: '#181622',
    accent: '#C5F36A',
    secondary: '#9B72FF',
    emoji: '♞',
    tag: 'STRATEGY 1V1',
  },
  'rock-paper-scissors': {
    bg: '#23171F',
    accent: '#FF6548',
    secondary: '#C5F36A',
    emoji: '✌️',
    tag: 'QUICK 1V1',
  },
  'memory-match': {
    bg: '#162126',
    accent: '#C5F36A',
    secondary: '#8354F5',
    emoji: '🧠',
    tag: 'MEMORY 2–4P',
  },
  'connect-4': {
    bg: '#161C2B',
    accent: '#FF6548',
    secondary: '#C5F36A',
    emoji: '🔴',
    tag: 'STRATEGY 1V1',
  },
  hangman: {
    bg: '#231A26',
    accent: '#9B72FF',
    secondary: '#FF6548',
    emoji: '📝',
    tag: 'WORD RUSH',
  },
  battleship: {
    bg: '#101F29',
    accent: '#38BDF8',
    secondary: '#FF6548',
    emoji: '🚢',
    tag: 'TACTICAL 1V1',
  },
  checkers: {
    bg: '#22171B',
    accent: '#FF6548',
    secondary: '#C5F36A',
    emoji: '⚫',
    tag: 'BOARD 1V1',
  },
  'truth-dare': {
    bg: '#26181A',
    accent: '#FF6548',
    secondary: '#9B72FF',
    emoji: '🔥',
    tag: 'CLASSIC',
  },
  'most-likely-to': {
    bg: '#241B19',
    accent: '#FF6548',
    secondary: '#F4BD68',
    emoji: '🫵',
    tag: 'VOTING',
  },
  'never-have-i-ever': {
    bg: '#17221E',
    accent: '#C5F36A',
    secondary: '#FF6548',
    emoji: '🤫',
    tag: 'CONFESS',
  },
  'would-you-rather': {
    bg: '#1B1C28',
    accent: '#FF6548',
    secondary: '#9B72FF',
    emoji: '⚖️',
    tag: 'DILEMMA',
  },
  'hot-takes': {
    bg: '#271919',
    accent: '#FF6548',
    secondary: '#C5F36A',
    emoji: '🌶️',
    tag: 'DEBATE',
  },
  'two-truths-lie': {
    bg: '#1B1926',
    accent: '#9B72FF',
    secondary: '#FF6548',
    emoji: '🕵️',
    tag: 'BLUFF',
  },
  'quick-quiz': {
    bg: '#182124',
    accent: '#C5F36A',
    secondary: '#9B72FF',
    emoji: '⚡',
    tag: 'TRIVIA',
  },
  'random-wheel': {
    bg: '#231A26',
    accent: '#FF6548',
    secondary: '#C5F36A',
    emoji: '🎡',
    tag: 'FATE',
  },
  'custom-polls': {
    bg: '#1A1C24',
    accent: '#9B72FF',
    secondary: '#F4BD68',
    emoji: '📊',
    tag: 'POLLS',
  },
};

export function GameArtwork({
  gameId,
  compact = false,
  className = '',
}: {
  gameId: GameId;
  compact?: boolean;
  className?: string;
}) {
  const style = ART_STYLES[gameId] ?? ART_STYLES['truth-dare'];

  return (
    <div
      className={`relative w-full overflow-hidden border-b border-arcade-border ${
        compact ? 'h-full min-h-[72px] rounded-t-[10px]' : 'aspect-video rounded-t-[15px]'
      } ${className}`}
      style={{ backgroundColor: style.bg }}
      aria-hidden="true"
    >
      {/* Decorative geometric accents */}
      <div
        className="absolute -right-8 -top-8 w-36 h-36 rounded-full opacity-20 blur-2xl"
        style={{ backgroundColor: style.accent }}
      />
      <div
        className="absolute -left-6 -bottom-10 w-28 h-28 rounded-full opacity-15 blur-xl"
        style={{ backgroundColor: style.secondary }}
      />

      {/* Custom SVG motif per game */}
      {gameId === 'random-wheel' ? (
        <svg
          className={`absolute top-1/2 -translate-y-1/2 opacity-85 ${
            compact ? 'right-3 w-12 h-12 sm:w-14 sm:h-14' : 'right-4 w-24 h-24'
          }`}
          viewBox="0 0 100 100"
        >
          <circle cx="50" cy="50" r="42" fill="#19191F" stroke={style.accent} strokeWidth="4" />
          <path d="M50 50 L50 8 A42 42 0 0 1 92 50 Z" fill="#FF6548" opacity="0.85" />
          <path d="M50 50 L92 50 A42 42 0 0 1 50 92 Z" fill="#9B72FF" opacity="0.85" />
          <path d="M50 50 L50 92 A42 42 0 0 1 8 50 Z" fill="#C5F36A" opacity="0.85" />
          <path d="M50 50 L8 50 A42 42 0 0 1 50 8 Z" fill="#292733" />
          <circle cx="50" cy="50" r="10" fill="#F5F0E8" />
        </svg>
      ) : gameId === 'would-you-rather' ? (
        <div className="absolute inset-0 grid grid-cols-2">
          <div
            className={`bg-arcade-orange/15 border-r border-white/10 flex items-center justify-center font-display font-bold text-arcade-orange ${
              compact ? 'text-sm' : 'text-lg'
            }`}
          >
            A
          </div>
          <div
            className={`bg-arcade-purple/15 flex items-center justify-center font-display font-bold text-arcade-purple ${
              compact ? 'text-sm' : 'text-lg'
            }`}
          >
            B
          </div>
        </div>
      ) : (
        <div
          className={`absolute top-1/2 -translate-y-1/2 bg-arcade-surface/80 border border-white/10 flex items-center justify-center shadow-chaos ${
            compact
              ? 'right-3 w-11 h-11 sm:w-12 sm:h-12 rounded-xl text-2xl'
              : 'right-5 w-16 h-16 rounded-2xl text-3xl'
          }`}
        >
          {style.emoji}
        </div>
      )}

      <div className={`absolute flex items-center gap-2 ${compact ? 'left-2.5 bottom-2' : 'left-4 bottom-3'}`}>
        <span
          className={`font-mono font-bold tracking-widest rounded bg-black/45 border border-white/10 ${
            compact ? 'text-[9px] px-2 py-0.5' : 'text-[10px] px-2.5 py-1'
          }`}
          style={{ color: style.secondary }}
        >
          {style.tag}
        </span>
      </div>
    </div>
  );
}
