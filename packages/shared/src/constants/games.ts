export const GAME_IDS = [
  'imposter',
  'doodl',
  'truth-dare',
  'kings-game',
  'who-said-that',
  'ludo',
  'uno',
  'tic-tac-toe',
  'dots-and-boxes',
  'chess',
  'rock-paper-scissors',
  'memory-match',
  'connect-4',
  'hangman',
  'battleship',
  'checkers',
  'most-likely-to',
  'never-have-i-ever',
  'would-you-rather',
  'hot-takes',
  'two-truths-lie',
  'quick-quiz',
  'random-wheel',
  'custom-polls',
] as const;

export type GameId = (typeof GAME_IDS)[number];

export const CONTENT_INTENSITIES = ['chill', 'medium', 'spicy', 'custom'] as const;
export type ContentIntensity = (typeof CONTENT_INTENSITIES)[number];

export const CONTENT_CATEGORIES = [
  'funny',
  'embarrassing',
  'friendship',
  'university',
  'relationships',
  'creative',
  'lighthearted',
  'deep',
  'random',
  'custom',
] as const;
export type ContentCategory = (typeof CONTENT_CATEGORIES)[number];

export const GAME_CATEGORIES = [
  'featured',
  'truth-dare',
  'anonymous',
  'party',
  'voting',
  'social',
  'quick',
  'custom',
] as const;
export type GameCatalogCategory = (typeof GAME_CATEGORIES)[number];

export const REACTION_EMOJIS = ['😂', '❤️', '😭', '🔥', '👀', '💀', '👏', '🤯'] as const;
export type ReactionEmoji = (typeof REACTION_EMOJIS)[number];

export const AVATAR_PRESETS = [
  { id: 'fox', label: 'Chaos Fox', emoji: '🦊', bg: '#3478F6' },
  { id: 'crown', label: 'Royal Crown', emoji: '👑', bg: '#16A36A' },
  { id: 'ghost', label: 'Mystery Ghost', emoji: '👻', bg: '#132B4F' },
  { id: 'alien', label: 'Cosmic Alien', emoji: '👾', bg: '#087F5B' },
  { id: 'lightning', label: 'Volt', emoji: '⚡', bg: '#2455C5' },
  { id: 'fire', label: 'Blaze', emoji: '🔥', bg: '#E65C68' },
  { id: 'unicorn', label: 'Mythic', emoji: '🦄', bg: '#16B8A6' },
  { id: 'cat', label: 'Smirk Cat', emoji: '😼', bg: '#5BB7F5' },
  { id: 'robot', label: 'Bot', emoji: '🤖', bg: '#10B981' },
  { id: 'devil', label: 'Mischief', emoji: '😈', bg: '#37C6D0' },
  { id: 'star', label: 'Superstar', emoji: '🌟', bg: '#F2A93B' },
  { id: 'masks', label: 'Theater', emoji: '🎭', bg: '#1E3046' },
  { id: 'tiger', label: 'Tiger', emoji: '🐯', bg: '#FF6548' },
  { id: 'ninja', label: 'Ninja', emoji: '🥷', bg: '#2B2936' },
  { id: 'wizard', label: 'Wizard', emoji: '🧙', bg: '#9B72FF' },
  { id: 'dragon', label: 'Dragon', emoji: '🐉', bg: '#16A36A' },
] as const;

export interface GameCatalogItem {
  id: GameId;
  name: string;
  tagline: string;
  description: string;
  categories: GameCatalogCategory[];
  minPlayers: number;
  maxPlayers: number;
  estimatedMinutes: string;
  featured: boolean;
  signature?: boolean;
  badge?: string;
}

export const GAME_CATALOG: GameCatalogItem[] = [
  {
    id: 'imposter',
    name: 'Imposter',
    tagline: 'Everyone knows something. Someone knows nothing.',
    description:
      'All innocents share a secret word while the Imposter bluffs their way through clue rounds, discussion, and secret voting.',
    categories: ['featured', 'social', 'voting', 'party'],
    minPlayers: 3,
    maxPlayers: 12,
    estimatedMinutes: '10–20 min',
    featured: true,
    badge: 'Social Deduction',
  },
  {
    id: 'truth-dare',
    name: 'Classic Truth or Dare',
    tagline: 'Confess or commit. No backing down.',
    description:
      'Take turns choosing Truth or Dare from the CHAOS bank or player-submitted prompts. Complete challenges, earn points, or use your skips wisely.',
    categories: ['featured', 'truth-dare', 'party', 'social'],
    minPlayers: 2,
    maxPlayers: 16,
    estimatedMinutes: '10–30 min',
    featured: true,
    signature: true,
    badge: 'Core',
  },
  {
    id: 'kings-game',
    name: "King's Truth or Dare",
    tagline: 'One crown. Secret orders. Total suspense.',
    description:
      'Every player gets a secret number. The server crowns one random King who writes hidden Truths or Dares for each number before the dramatic reveal.',
    categories: ['featured', 'truth-dare', 'party', 'social'],
    minPlayers: 3,
    maxPlayers: 16,
    estimatedMinutes: '15–35 min',
    featured: true,
    signature: true,
    badge: 'Signature',
  },
  {
    id: 'who-said-that',
    name: 'Who Said That?',
    tagline: 'Anonymous confessions. Detective chaos.',
    description:
      'Everyone submits anonymous confessions, hot opinions, or compliments. Statements are shuffled and the room votes on who actually wrote each one.',
    categories: ['featured', 'anonymous', 'social', 'voting'],
    minPlayers: 3,
    maxPlayers: 16,
    estimatedMinutes: '10–25 min',
    featured: true,
    signature: true,
    badge: 'Anonymous',
  },
  {
    id: 'ludo',
    name: 'Ludo',
    tagline: 'Roll sixes. Capture rivals. Race home.',
    description:
      'Classic 2–4 player Ludo with server-verified dice rolls, safe star squares, captures, bonus rolls, and live voice banter.',
    categories: ['featured', 'party', 'social'],
    minPlayers: 2,
    maxPlayers: 4,
    estimatedMinutes: '10–25 min',
    featured: true,
    badge: 'Board Classic',
  },
  {
    id: 'uno',
    name: 'UNO',
    tagline: 'Match colors. Stack +2s. Yell UNO!',
    description:
      'Classic 2–10 player UNO card showdown with +2/+4 stacking, 7-0 swaps, UNO! call & catch penalties, AI bots, and live voice banter.',
    categories: ['featured', 'party', 'social', 'quick'],
    minPlayers: 2,
    maxPlayers: 10,
    estimatedMinutes: '8–20 min',
    featured: true,
    badge: 'Card Classic',
  },
  {
    id: 'doodl',
    name: 'Doodl',
    tagline: 'Draw it. Guess it. Own it.',
    description:
      'Take turns sketching secret words on a live shared canvas while everyone races to guess in chat or the guess bar.',
    categories: ['featured', 'party', 'social', 'quick'],
    minPlayers: 2,
    maxPlayers: 15,
    estimatedMinutes: '8–20 min',
    featured: true,
    badge: 'Draw & Guess',
  },
  {
    id: 'tic-tac-toe',
    name: 'Tic Tac Toe',
    tagline: '3 in a row. Zero mercy.',
    description:
      'Classic head-to-head 3×3 neon showdown! First to 3 wins takes the match, with live spectators rotating in as challengers and smart AI bot support.',
    categories: ['featured', 'party', 'social', 'quick'],
    minPlayers: 2,
    maxPlayers: 12,
    estimatedMinutes: '2–6 min',
    featured: true,
    badge: 'Classic 1v1',
  },
  {
    id: 'dots-and-boxes',
    name: 'Dots & Boxes',
    tagline: 'Draw lines. Claim territory.',
    description:
      'Classic 2–4 player neon grid battle! Connect dots to close boxes, chain bonus turns, and outsmart friends or AI bots to own the board.',
    categories: ['featured', 'party', 'social', 'quick'],
    minPlayers: 2,
    maxPlayers: 4,
    estimatedMinutes: '3–8 min',
    featured: true,
    badge: 'Strategy 2–4p',
  },
  {
    id: 'chess',
    name: 'Chess',
    tagline: 'Think ahead. Deliver checkmate.',
    description:
      'Full classic 8×8 Chess with castling, en passant, pawn promotion, legal-move highlights, check alerts, AI bot support, and spectator rotation.',
    categories: ['featured', 'party', 'social'],
    minPlayers: 2,
    maxPlayers: 12,
    estimatedMinutes: '10–30 min',
    featured: true,
    badge: 'Strategy 1v1',
  },
  {
    id: 'rock-paper-scissors',
    name: 'Rock Paper Scissors',
    tagline: 'Pick fast. Read minds. Win big.',
    description:
      'Simultaneous secret showdown! First to 3 wins takes the match, with anti-cheat hidden picks, dramatic reveals, bots, and spectator rotation.',
    categories: ['featured', 'party', 'social', 'quick'],
    minPlayers: 2,
    maxPlayers: 12,
    estimatedMinutes: '1–4 min',
    featured: true,
    badge: 'Quick 1v1',
  },
  {
    id: 'memory-match',
    name: 'Memory Match',
    tagline: 'Flip pairs. Remember everything.',
    description:
      '4×4 neon card-matching battle for 2–4 players! Find matching pairs to earn points and chain bonus turns, or out-memorize AI bots.',
    categories: ['featured', 'party', 'social', 'quick'],
    minPlayers: 2,
    maxPlayers: 4,
    estimatedMinutes: '3–7 min',
    featured: true,
    badge: 'Memory 2–4p',
  },
  {
    id: 'connect-4',
    name: 'Connect 4',
    tagline: 'Drop discs. Line up four.',
    description:
      'Classic 7×6 gravity grid showdown! Drop glowing discs, block rivals, chain 4 in a row, and challenge friends or AI bots.',
    categories: ['featured', 'party', 'social', 'quick'],
    minPlayers: 2,
    maxPlayers: 12,
    estimatedMinutes: '2–6 min',
    featured: true,
    badge: 'Strategy 1v1',
  },
  {
    id: 'hangman',
    name: 'Hangman',
    tagline: 'Guess letters. Save the streak.',
    description:
      'Fast word-guessing showdown with category hints! Guess letters before 6 misses run out — play co-op or head-to-head with bots.',
    categories: ['featured', 'party', 'social', 'quick'],
    minPlayers: 1,
    maxPlayers: 12,
    estimatedMinutes: '2–5 min',
    featured: true,
    badge: 'Word Rush',
  },
  {
    id: 'battleship',
    name: 'Battleship',
    tagline: 'Aim blind. Sink the fleet.',
    description:
      'Secret 8×8 naval duel! Fire torpedoes at enemy waters, score bonus shots on hits, and sink all 4 enemy ships to win.',
    categories: ['featured', 'party', 'social'],
    minPlayers: 2,
    maxPlayers: 2,
    estimatedMinutes: '4–10 min',
    featured: true,
    badge: 'Tactical 1v1',
  },
  {
    id: 'checkers',
    name: 'Checkers',
    tagline: 'Jump rivals. Crown kings.',
    description:
      'Crisp 8×8 neon Checkers! Diagonal moves, tactical captures, king promotions, smart AI bots, and instant rematches.',
    categories: ['featured', 'party', 'social'],
    minPlayers: 2,
    maxPlayers: 12,
    estimatedMinutes: '5–12 min',
    featured: true,
    badge: 'Board 1v1',
  },
  {
    id: 'most-likely-to',
    name: 'Most Likely To',
    tagline: 'Point fingers. Reveal the consensus.',
    description:
      'Vote on which friend in the room is most likely to pull off something outrageous. Live vote distributions and crown winners every round.',
    categories: ['featured', 'party', 'voting', 'quick'],
    minPlayers: 3,
    maxPlayers: 16,
    estimatedMinutes: '8–20 min',
    featured: true,
  },
  {
    id: 'never-have-i-ever',
    name: 'Never Have I Ever',
    tagline: 'Own up or stay innocent.',
    description:
      'React to wild and relatable statements with "I have" or "I have never" and see who in your friend group has lived the wildest life.',
    categories: ['party', 'social', 'quick'],
    minPlayers: 2,
    maxPlayers: 16,
    estimatedMinutes: '8–20 min',
    featured: false,
  },
  {
    id: 'would-you-rather',
    name: 'Would You Rather',
    tagline: 'Two impossible choices. Instant debate.',
    description:
      'Pick between two dilemmas and watch live percentages split the room in real time.',
    categories: ['party', 'voting', 'quick'],
    minPlayers: 2,
    maxPlayers: 16,
    estimatedMinutes: '5–15 min',
    featured: false,
  },
  {
    id: 'hot-takes',
    name: 'Hot Takes',
    tagline: 'Unpopular opinions on trial.',
    description:
      'Debate spicy everyday opinions. Vote Agree, Disagree, or Unsure and defend your stance in room chat.',
    categories: ['party', 'voting', 'social'],
    minPlayers: 2,
    maxPlayers: 16,
    estimatedMinutes: '10–20 min',
    featured: false,
  },
  {
    id: 'two-truths-lie',
    name: 'Two Truths & A Lie',
    tagline: 'Spot the bluff before time runs out.',
    description:
      'One player shares three statements—two true, one fake. Everyone else tries to detect the lie to earn detective points.',
    categories: ['social', 'voting', 'party'],
    minPlayers: 2,
    maxPlayers: 16,
    estimatedMinutes: '10–25 min',
    featured: false,
  },
  {
    id: 'quick-quiz',
    name: 'Quick Quiz',
    tagline: 'Fast trivia. Live leaderboard.',
    description:
      'Race against the clock on multiple-choice trivia packs. Speed and accuracy both count toward the crown.',
    categories: ['party', 'quick'],
    minPlayers: 2,
    maxPlayers: 16,
    estimatedMinutes: '5–15 min',
    featured: false,
  },
  {
    id: 'random-wheel',
    name: 'Random Wheel',
    tagline: 'Spin for fate. Server-verified.',
    description:
      'Build a custom wheel of names, dares, or outcomes. The server picks the winning slice and syncs the spin across every screen.',
    categories: ['quick', 'custom', 'party'],
    minPlayers: 2,
    maxPlayers: 16,
    estimatedMinutes: '5–15 min',
    featured: false,
  },
  {
    id: 'custom-polls',
    name: 'Custom Polls',
    tagline: 'Instant room polls, your rules.',
    description:
      'Create quick custom polls with multiple choices, anonymous or named voting, and live results.',
    categories: ['voting', 'custom', 'quick'],
    minPlayers: 2,
    maxPlayers: 16,
    estimatedMinutes: '5–15 min',
    featured: false,
  },
];

export const ROOM_DEFAULTS = {
  maxPlayers: 12,
  minPlayers: 2,
  rounds: 8,
  roundTimerSeconds: 45,
  maxSkips: 2,
};

export const DOODL_PALETTE = [
  { name: 'Black', hex: '#172B25' },
  { name: 'Dark Gray', hex: '#4B5563' },
  { name: 'Gray', hex: '#95A49D' },
  { name: 'Light Gray', hex: '#D1D5DB' },
  { name: 'White', hex: '#FFFFFF' },
  { name: 'Crimson', hex: '#B91C1C' },
  { name: 'Red', hex: '#E65C68' },
  { name: 'Coral', hex: '#FB7185' },
  { name: 'Orange', hex: '#F97316' },
  { name: 'Amber', hex: '#F59E0B' },
  { name: 'Yellow', hex: '#F2A93B' },
  { name: 'Lime', hex: '#84CC16' },
  { name: 'Green', hex: '#16A36A' },
  { name: 'Emerald', hex: '#059669' },
  { name: 'Teal', hex: '#16B8A6' },
  { name: 'Cyan', hex: '#06B6D4' },
  { name: 'Sky', hex: '#38BDF8' },
  { name: 'Blue', hex: '#3478F6' },
  { name: 'Indigo', hex: '#4F46E5' },
  { name: 'Purple', hex: '#8B5CF6' },
  { name: 'Magenta', hex: '#D946EF' },
  { name: 'Pink', hex: '#EC4899' },
  { name: 'Brown', hex: '#8B5E3C' },
  { name: 'Peach', hex: '#FDBA74' },
] as const;

export const DOODL_BRUSH_SIZES = [3, 6, 12, 20, 32] as const;

export const DOODL_WORD_CATEGORIES = [
  'random',
  'easy',
  'medium',
  'hard',
  'animals',
  'food',
  'objects',
  'places',
  'technology',
  'entertainment',
  'sports',
  'nature',
] as const;

export type DoodlWordCategory = (typeof DOODL_WORD_CATEGORIES)[number];

export const DOODL_LANGUAGES = [
  { id: 'en', label: 'English' },
  { id: 'bn-en', label: 'Bengali-English' },
] as const;

export type DoodlLanguage = (typeof DOODL_LANGUAGES)[number]['id'];
