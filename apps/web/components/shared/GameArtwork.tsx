import type { CSSProperties } from 'react';
import {
  Brain,
  CircleDot,
  Crown,
  Dices,
  Disc,
  Drama,
  EyeOff,
  Flame,
  Grid3x3,
  Hand,
  Layers,
  Lightbulb,
  type LucideIcon,
  Palette,
  Pencil,
  PieChart,
  Scale,
  Search,
  ShieldAlert,
  Ship,
  Swords,
  Target,
  Users,
  Zap,
} from 'lucide-react';
import type { GameId } from '@chaos/shared';

type PatternKind = 'stripes' | 'checker' | 'dots' | 'burst';

const ART_STYLES: Record<
  GameId,
  {
    bg: string;
    accent: string;
    secondary: string;
    Icon: LucideIcon;
    tag: string;
    pattern: PatternKind;
  }
> = {
  imposter: {
    bg: '#1D1528',
    accent: '#FF6548',
    secondary: '#C5F36A',
    Icon: EyeOff,
    tag: 'DEDUCTION',
    pattern: 'stripes',
  },
  'kings-game': {
    bg: '#1E1730',
    accent: '#9B72FF',
    secondary: '#F4BD68',
    Icon: Crown,
    tag: 'ROYAL DECREES',
    pattern: 'stripes',
  },
  'who-said-that': {
    bg: '#191729',
    accent: '#9B72FF',
    secondary: '#C5F36A',
    Icon: Drama,
    tag: 'ANONYMOUS',
    pattern: 'dots',
  },
  ludo: {
    bg: '#141E2E',
    accent: '#22C55E',
    secondary: '#EAB308',
    Icon: Dices,
    tag: 'BOARD CLASSIC',
    pattern: 'checker',
  },
  uno: {
    bg: '#231319',
    accent: '#FF4D5A',
    secondary: '#F7C948',
    Icon: Layers,
    tag: 'CARD CLASSIC',
    pattern: 'stripes',
  },
  'tic-tac-toe': {
    bg: '#161726',
    accent: '#FF6548',
    secondary: '#9B72FF',
    Icon: Grid3x3,
    tag: 'CLASSIC 1V1',
    pattern: 'checker',
  },
  'dots-and-boxes': {
    bg: '#131D28',
    accent: '#38BDF8',
    secondary: '#C5F36A',
    Icon: Target,
    tag: 'STRATEGY',
    pattern: 'dots',
  },
  doodl: {
    bg: '#132421',
    accent: '#10B981',
    secondary: '#38BDF8',
    Icon: Palette,
    tag: 'DRAW & GUESS',
    pattern: 'dots',
  },
  chess: {
    bg: '#181622',
    accent: '#C5F36A',
    secondary: '#9B72FF',
    Icon: Swords,
    tag: 'STRATEGY 1V1',
    pattern: 'checker',
  },
  'rock-paper-scissors': {
    bg: '#23171F',
    accent: '#FF6548',
    secondary: '#C5F36A',
    Icon: Hand,
    tag: 'QUICK 1V1',
    pattern: 'burst',
  },
  'memory-match': {
    bg: '#162126',
    accent: '#C5F36A',
    secondary: '#9B72FF',
    Icon: Brain,
    tag: 'MEMORY 2–4P',
    pattern: 'checker',
  },
  'connect-4': {
    bg: '#161C2B',
    accent: '#FF6548',
    secondary: '#C5F36A',
    Icon: CircleDot,
    tag: 'STRATEGY 1V1',
    pattern: 'dots',
  },
  hangman: {
    bg: '#231A26',
    accent: '#9B72FF',
    secondary: '#FF6548',
    Icon: Pencil,
    tag: 'WORD RUSH',
    pattern: 'stripes',
  },
  battleship: {
    bg: '#101F29',
    accent: '#38BDF8',
    secondary: '#FF6548',
    Icon: Ship,
    tag: 'TACTICAL 1V1',
    pattern: 'checker',
  },
  checkers: {
    bg: '#22171B',
    accent: '#FF6548',
    secondary: '#C5F36A',
    Icon: Disc,
    tag: 'BOARD 1V1',
    pattern: 'checker',
  },
  'truth-dare': {
    bg: '#26181A',
    accent: '#FF6548',
    secondary: '#9B72FF',
    Icon: Flame,
    tag: 'CLASSIC',
    pattern: 'stripes',
  },
  'most-likely-to': {
    bg: '#241B19',
    accent: '#FF6548',
    secondary: '#F4BD68',
    Icon: Users,
    tag: 'VOTING',
    pattern: 'stripes',
  },
  'never-have-i-ever': {
    bg: '#17221E',
    accent: '#C5F36A',
    secondary: '#FF6548',
    Icon: ShieldAlert,
    tag: 'CONFESS',
    pattern: 'dots',
  },
  'would-you-rather': {
    bg: '#1B1C28',
    accent: '#FF6548',
    secondary: '#9B72FF',
    Icon: Scale,
    tag: 'DILEMMA',
    pattern: 'stripes',
  },
  'hot-takes': {
    bg: '#271919',
    accent: '#FF6548',
    secondary: '#C5F36A',
    Icon: Zap,
    tag: 'DEBATE',
    pattern: 'burst',
  },
  'two-truths-lie': {
    bg: '#1B1926',
    accent: '#9B72FF',
    secondary: '#FF6548',
    Icon: Search,
    tag: 'BLUFF',
    pattern: 'dots',
  },
  'quick-quiz': {
    bg: '#182124',
    accent: '#C5F36A',
    secondary: '#9B72FF',
    Icon: Lightbulb,
    tag: 'TRIVIA',
    pattern: 'burst',
  },
  'random-wheel': {
    bg: '#231A26',
    accent: '#FF6548',
    secondary: '#C5F36A',
    Icon: Dices,
    tag: 'FATE',
    pattern: 'burst',
  },
  'custom-polls': {
    bg: '#1A1C24',
    accent: '#9B72FF',
    secondary: '#F4BD68',
    Icon: PieChart,
    tag: 'POLLS',
    pattern: 'burst',
  },
};

function getPatternStyle(pattern: PatternKind): CSSProperties {
  switch (pattern) {
    case 'stripes':
      return {
        backgroundImage:
          'repeating-linear-gradient(-45deg, rgba(255,255,255,0.06) 0 8px, transparent 8px 18px)',
      };
    case 'checker':
      return {
        backgroundImage:
          'repeating-conic-gradient(rgba(255,255,255,0.055) 0 25%, transparent 0 50%)',
        backgroundSize: '20px 20px',
      };
    case 'burst':
      return {
        backgroundImage:
          'repeating-conic-gradient(from 0deg at 78% 50%, rgba(255,255,255,0.055) 0 12deg, transparent 12deg 24deg)',
      };
    case 'dots':
    default:
      return {
        backgroundImage:
          'radial-gradient(rgba(255,255,255,0.09) 1.5px, transparent 1.5px)',
        backgroundSize: '14px 14px',
      };
  }
}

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
  const Icon = style.Icon;

  return (
    <div
      className={`relative w-full overflow-hidden border-b border-arcade-border ring-1 ring-inset ring-white/10 ${
        compact ? 'h-full min-h-[72px] rounded-t-[10px]' : 'aspect-video rounded-t-[15px]'
      } ${className}`}
      style={{ backgroundColor: style.bg }}
      aria-hidden="true"
    >
      {/* Pure-CSS geometric pattern layer */}
      <div className="absolute inset-0 opacity-85" style={getPatternStyle(style.pattern)} />

      {/* Decorative ambient glows */}
      <div
        className="absolute -right-8 -top-8 w-36 h-36 rounded-full opacity-25 blur-2xl"
        style={{ backgroundColor: style.accent }}
      />
      <div
        className="absolute -left-6 -bottom-10 w-28 h-28 rounded-full opacity-20 blur-xl"
        style={{ backgroundColor: style.secondary }}
      />

      {/* Custom SVG motif per game */}
      {gameId === 'random-wheel' ? (
        <svg
          className={`absolute top-1/2 -translate-y-1/2 opacity-90 ${
            compact ? 'right-3 w-12 h-12 sm:w-14 sm:h-14' : 'right-4 w-24 h-24'
          }`}
          viewBox="0 0 100 100"
        >
          <circle cx="50" cy="50" r="42" fill="#19191F" stroke={style.accent} strokeWidth="4" />
          <path d="M50 50 L50 8 A42 42 0 0 1 92 50 Z" fill="#FF6548" opacity="0.88" />
          <path d="M50 50 L92 50 A42 42 0 0 1 50 92 Z" fill="#9B72FF" opacity="0.88" />
          <path d="M50 50 L50 92 A42 42 0 0 1 8 50 Z" fill="#C5F36A" opacity="0.88" />
          <path d="M50 50 L8 50 A42 42 0 0 1 50 8 Z" fill="#292733" />
          <circle cx="50" cy="50" r="10" fill="#F5F0E8" />
        </svg>
      ) : gameId === 'would-you-rather' ? (
        <div className="absolute inset-0 grid grid-cols-2">
          <div
            className={`bg-arcade-orange/15 border-r border-white/15 flex items-center justify-center font-display font-bold text-arcade-orange ${
              compact ? 'text-sm' : 'text-xl'
            }`}
          >
            A
          </div>
          <div
            className={`bg-arcade-purple/15 flex items-center justify-center font-display font-bold text-arcade-purple ${
              compact ? 'text-sm' : 'text-xl'
            }`}
          >
            B
          </div>
        </div>
      ) : (
        <div
          className={`absolute top-1/2 -translate-y-1/2 bg-arcade-surface/85 border border-white/15 ring-1 ring-inset ring-white/10 flex items-center justify-center shadow-chaos ${
            compact
              ? 'right-3 w-11 h-11 sm:w-12 sm:h-12 rounded-xl'
              : 'right-5 w-16 h-16 rounded-2xl'
          }`}
        >
          <Icon
            className={compact ? 'w-5 h-5 sm:w-6 sm:h-6' : 'w-8 h-8'}
            style={{ color: style.accent }}
            strokeWidth={2.2}
          />
        </div>
      )}

      <div className={`absolute flex items-center gap-2 ${compact ? 'left-2.5 bottom-2' : 'left-4 bottom-3'}`}>
        <span
          className={`arcade-pill font-mono font-bold tracking-widest rounded bg-black/55 border border-white/15 ${
            compact ? 'text-[0.6875rem] px-2 py-1' : 'text-xs px-2.5 py-1'
          }`}
          style={{ color: style.secondary }}
        >
          {style.tag}
        </span>
      </div>
    </div>
  );
}
