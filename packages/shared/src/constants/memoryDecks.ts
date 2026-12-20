export interface MemoryDeckTheme {
  id: string;
  name: string;
  accent: string;
  backIcon: string;
  symbols: readonly string[];
}

export const MEMORY_DECK_THEMES: readonly MemoryDeckTheme[] = [
  {
    id: 'cosmic',
    name: 'Cosmic Voyage',
    accent: '#8354F5',
    backIcon: '✦',
    symbols: ['🚀', '🪐', '☄️', '🌌', '🛰️', '🛸', '🌙', '⭐', '🔭', '🌠', '☀️', '🌍', '👨‍🚀', '🌑', '💫', '🪨'],
  },
  {
    id: 'food',
    name: 'Midnight Feast',
    accent: '#FF6548',
    backIcon: '◈',
    symbols: ['🍕', '🍔', '🌮', '🍣', '🍜', '🍩', '🍦', '🥐', '🍟', '🥟', '🧇', '🍓', '🥑', '🍿', '🥨', '🧁'],
  },
  {
    id: 'fantasy',
    name: 'Myth & Magic',
    accent: '#C5F36A',
    backIcon: '✧',
    symbols: ['🐉', '🧙', '🦄', '🧚', '🗡️', '🛡️', '🧪', '🔮', '🏰', '🧜', '🧛', '🧝', '🪄', '📜', '🗝️', '👑'],
  },
  {
    id: 'ocean',
    name: 'Deep Reef',
    accent: '#38BDF8',
    backIcon: '≈',
    symbols: ['🐙', '🐬', '🦈', '🐢', '🪼', '🦀', '🦞', '🐳', '🐠', '🐡', '🦭', '🐚', '🪸', '⚓', '🦑', '🌊'],
  },
  {
    id: 'arcade',
    name: 'Retro Arcade',
    accent: '#10B981',
    backIcon: '◆',
    symbols: ['🎮', '🕹️', '👾', '🎧', '💻', '📱', '⌨️', '🔋', '📡', '🤖', '💾', '🎯', '🎲', '♟️', '🧩', '📺'],
  },
  {
    id: 'wildlife',
    name: 'Wild Safari',
    accent: '#F59E0B',
    backIcon: '❖',
    symbols: ['🦁', '🐼', '🐨', '🦒', '🐘', '🦓', '🦘', '🦩', '🦚', '🦜', '🦋', '🦉', '🐺', '🦔', '🐸', '🐝'],
  },
  {
    id: 'music',
    name: 'Festival Stage',
    accent: '#EC4899',
    backIcon: '♪',
    symbols: ['🎸', '🎹', '🥁', '🎺', '🎻', '🎤', '🎷', '🎵', '🪩', '🎉', '🎊', '🎈', '🎭', '🎪', '🎡', '🎟️'],
  },
  {
    id: 'sports',
    name: 'Sports Arena',
    accent: '#F97316',
    backIcon: '⬢',
    symbols: ['⚽', '🏀', '🏈', '⚾', '🎾', '🏐', '🏓', '🏸', '🥊', '🏹', '🛹', '🏄', '🏆', '🥇', '⛳', '🎱'],
  },
  {
    id: 'treasure',
    name: 'Hidden Treasures',
    accent: '#EAB308',
    backIcon: '◇',
    symbols: ['💎', '🪙', '💍', '⚱️', '🏺', '🧿', '🔱', '💰', '📦', '🎁', '🗝️', '🏅', '🎖️', '💠', '🧭', '⏳'],
  },
  {
    id: 'travel',
    name: 'World Wonders',
    accent: '#14B8A6',
    backIcon: '⌖',
    symbols: ['🗼', '🗽', '🗿', '🏯', '🕌', '⛩️', '🌋', '🏝️', '🏜️', '🏔️', '✈️', '🚂', '🚢', '🧭', '🗺️', '⛺'],
  },
];
