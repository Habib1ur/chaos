import type { GameId } from '@chaos/shared';

const ART_STYLES: Record<
  GameId,
  { bg: string; accent: string; secondary: string; emoji: string; tag: string }
> = {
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
  className = '',
}: {
  gameId: GameId;
  className?: string;
}) {
  const style = ART_STYLES[gameId] ?? ART_STYLES['truth-dare'];

  return (
    <div
      className={`relative aspect-video w-full overflow-hidden rounded-t-[15px] border-b border-arcade-border ${className}`}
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
        <svg className="absolute right-4 top-1/2 -translate-y-1/2 w-24 h-24 opacity-85" viewBox="0 0 100 100">
          <circle cx="50" cy="50" r="42" fill="#19191F" stroke={style.accent} strokeWidth="4" />
          <path d="M50 50 L50 8 A42 42 0 0 1 92 50 Z" fill="#FF6548" opacity="0.85" />
          <path d="M50 50 L92 50 A42 42 0 0 1 50 92 Z" fill="#9B72FF" opacity="0.85" />
          <path d="M50 50 L50 92 A42 42 0 0 1 8 50 Z" fill="#C5F36A" opacity="0.85" />
          <path d="M50 50 L8 50 A42 42 0 0 1 50 8 Z" fill="#292733" />
          <circle cx="50" cy="50" r="10" fill="#F5F0E8" />
        </svg>
      ) : gameId === 'would-you-rather' ? (
        <div className="absolute inset-0 grid grid-cols-2">
          <div className="bg-arcade-orange/15 border-r border-white/10 flex items-center justify-center font-display font-bold text-arcade-orange text-lg">
            A
          </div>
          <div className="bg-arcade-purple/15 flex items-center justify-center font-display font-bold text-arcade-purple text-lg">
            B
          </div>
        </div>
      ) : (
        <div className="absolute right-5 top-1/2 -translate-y-1/2 w-16 h-16 rounded-2xl bg-arcade-surface/80 border border-white/10 flex items-center justify-center text-3xl shadow-chaos">
          {style.emoji}
        </div>
      )}

      <div className="absolute left-4 bottom-3 flex items-center gap-2">
        <span
          className="font-mono text-[10px] font-bold tracking-widest px-2.5 py-1 rounded bg-black/40 border border-white/10"
          style={{ color: style.secondary }}
        >
          {style.tag}
        </span>
      </div>
    </div>
  );
}
