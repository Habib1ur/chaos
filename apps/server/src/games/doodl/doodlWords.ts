import type { DoodlLanguage, DoodlWordCategory } from '@chaos/shared';

export interface DoodlWordEntry {
  text: string;
  language: DoodlLanguage;
  category: Exclude<DoodlWordCategory, 'random'>;
  aliases?: string[];
}

export const DOODL_BUILTIN_WORDS: DoodlWordEntry[] = [
  // Animals (en)
  { text: 'cat', language: 'en', category: 'animals' },
  { text: 'dog', language: 'en', category: 'animals' },
  { text: 'fish', language: 'en', category: 'animals' },
  { text: 'bird', language: 'en', category: 'animals' },
  { text: 'lion', language: 'en', category: 'animals' },
  { text: 'elephant', language: 'en', category: 'animals' },
  { text: 'penguin', language: 'en', category: 'animals' },
  { text: 'butterfly', language: 'en', category: 'animals' },
  { text: 'giraffe', language: 'en', category: 'animals' },
  { text: 'octopus', language: 'en', category: 'animals' },
  { text: 'kangaroo', language: 'en', category: 'animals' },
  { text: 'turtle', language: 'en', category: 'animals' },
  { text: 'dolphin', language: 'en', category: 'animals' },
  { text: 'monkey', language: 'en', category: 'animals' },
  { text: 'crocodile', language: 'en', category: 'animals' },
  { text: 'flamingo', language: 'en', category: 'animals' },
  { text: 'hedgehog', language: 'en', category: 'animals' },
  { text: 'panda', language: 'en', category: 'animals' },
  { text: 'shark', language: 'en', category: 'animals' },
  { text: 'owl', language: 'en', category: 'animals' },

  // Food (en)
  { text: 'pizza', language: 'en', category: 'food' },
  { text: 'burger', language: 'en', category: 'food' },
  { text: 'ice cream', language: 'en', category: 'food', aliases: ['icecream'] },
  { text: 'banana', language: 'en', category: 'food' },
  { text: 'watermelon', language: 'en', category: 'food' },
  { text: 'cupcake', language: 'en', category: 'food' },
  { text: 'pancake', language: 'en', category: 'food' },
  { text: 'sushi', language: 'en', category: 'food' },
  { text: 'mango', language: 'en', category: 'food' },
  { text: 'coffee', language: 'en', category: 'food' },
  { text: 'donut', language: 'en', category: 'food', aliases: ['doughnut'] },
  { text: 'taco', language: 'en', category: 'food' },
  { text: 'spaghetti', language: 'en', category: 'food', aliases: ['pasta'] },
  { text: 'french fries', language: 'en', category: 'food', aliases: ['fries'] },
  { text: 'strawberry', language: 'en', category: 'food' },
  { text: 'pineapple', language: 'en', category: 'food' },
  { text: 'avocado', language: 'en', category: 'food' },
  { text: 'sandwich', language: 'en', category: 'food' },
  { text: 'cookie', language: 'en', category: 'food' },
  { text: 'cheese', language: 'en', category: 'food' },

  // Objects (en)
  { text: 'umbrella', language: 'en', category: 'objects' },
  { text: 'bicycle', language: 'en', category: 'objects', aliases: ['bike'] },
  { text: 'backpack', language: 'en', category: 'objects' },
  { text: 'glasses', language: 'en', category: 'objects', aliases: ['eyeglasses'] },
  { text: 'guitar', language: 'en', category: 'objects' },
  { text: 'camera', language: 'en', category: 'objects' },
  { text: 'compass', language: 'en', category: 'objects' },
  { text: 'lantern', language: 'en', category: 'objects' },
  { text: 'scissors', language: 'en', category: 'objects' },
  { text: 'telescope', language: 'en', category: 'objects' },
  { text: 'toothbrush', language: 'en', category: 'objects' },
  { text: 'candle', language: 'en', category: 'objects' },
  { text: 'balloon', language: 'en', category: 'objects' },
  { text: 'key', language: 'en', category: 'objects' },
  { text: 'clock', language: 'en', category: 'objects' },
  { text: 'mirror', language: 'en', category: 'objects' },
  { text: 'pillow', language: 'en', category: 'objects' },
  { text: 'ladder', language: 'en', category: 'objects' },
  { text: 'hammer', language: 'en', category: 'objects' },
  { text: 'trophy', language: 'en', category: 'objects' },

  // Places (en)
  { text: 'beach', language: 'en', category: 'places' },
  { text: 'castle', language: 'en', category: 'places' },
  { text: 'airport', language: 'en', category: 'places' },
  { text: 'hospital', language: 'en', category: 'places' },
  { text: 'lighthouse', language: 'en', category: 'places' },
  { text: 'library', language: 'en', category: 'places' },
  { text: 'pyramid', language: 'en', category: 'places' },
  { text: 'island', language: 'en', category: 'places' },
  { text: 'stadium', language: 'en', category: 'places' },
  { text: 'museum', language: 'en', category: 'places' },
  { text: 'cinema', language: 'en', category: 'places', aliases: ['theater'] },
  { text: 'bridge', language: 'en', category: 'places' },
  { text: 'zoo', language: 'en', category: 'places' },
  { text: 'carnival', language: 'en', category: 'places' },

  // Technology (en)
  { text: 'laptop', language: 'en', category: 'technology' },
  { text: 'headphones', language: 'en', category: 'technology' },
  { text: 'keyboard', language: 'en', category: 'technology' },
  { text: 'robot', language: 'en', category: 'technology' },
  { text: 'rocket', language: 'en', category: 'technology' },
  { text: 'satellite', language: 'en', category: 'technology' },
  { text: 'smartphone', language: 'en', category: 'technology', aliases: ['phone'] },
  { text: 'drone', language: 'en', category: 'technology' },
  { text: 'vr headset', language: 'en', category: 'technology', aliases: ['vr'] },
  { text: 'smartwatch', language: 'en', category: 'technology', aliases: ['watch'] },
  { text: 'printer', language: 'en', category: 'technology' },
  { text: 'usb drive', language: 'en', category: 'technology', aliases: ['pendrive'] },
  { text: 'router', language: 'en', category: 'technology', aliases: ['wifi'] },
  { text: 'battery', language: 'en', category: 'technology' },

  // Entertainment (en)
  { text: 'popcorn', language: 'en', category: 'entertainment' },
  { text: 'microphone', language: 'en', category: 'entertainment', aliases: ['mic'] },
  { text: 'wizard', language: 'en', category: 'entertainment' },
  { text: 'pirate', language: 'en', category: 'entertainment' },
  { text: 'superhero', language: 'en', category: 'entertainment' },
  { text: 'clown', language: 'en', category: 'entertainment' },
  { text: 'ninja', language: 'en', category: 'entertainment' },
  { text: 'vampire', language: 'en', category: 'entertainment' },
  { text: 'astronaut', language: 'en', category: 'entertainment' },
  { text: 'detective', language: 'en', category: 'entertainment' },
  { text: 'magic hat', language: 'en', category: 'entertainment' },
  { text: 'joystick', language: 'en', category: 'entertainment', aliases: ['controller'] },

  // Sports (en)
  { text: 'cricket', language: 'en', category: 'sports' },
  { text: 'football', language: 'en', category: 'sports', aliases: ['soccer'] },
  { text: 'basketball', language: 'en', category: 'sports' },
  { text: 'tennis', language: 'en', category: 'sports' },
  { text: 'swimming', language: 'en', category: 'sports' },
  { text: 'archery', language: 'en', category: 'sports' },
  { text: 'badminton', language: 'en', category: 'sports' },
  { text: 'bowling', language: 'en', category: 'sports' },
  { text: 'boxing', language: 'en', category: 'sports' },
  { text: 'cycling', language: 'en', category: 'sports' },
  { text: 'chess', language: 'en', category: 'sports' },
  { text: 'table tennis', language: 'en', category: 'sports', aliases: ['ping pong'] },

  // Nature (en)
  { text: 'rainbow', language: 'en', category: 'nature' },
  { text: 'volcano', language: 'en', category: 'nature' },
  { text: 'waterfall', language: 'en', category: 'nature' },
  { text: 'cactus', language: 'en', category: 'nature' },
  { text: 'tornado', language: 'en', category: 'nature' },
  { text: 'sunrise', language: 'en', category: 'nature' },
  { text: 'mountain', language: 'en', category: 'nature' },
  { text: 'lightning', language: 'en', category: 'nature' },
  { text: 'snowflake', language: 'en', category: 'nature' },
  { text: 'palm tree', language: 'en', category: 'nature' },
  { text: 'campfire', language: 'en', category: 'nature', aliases: ['bonfire'] },
  { text: 'ocean', language: 'en', category: 'nature' },

  // Easy (en)
  { text: 'sun', language: 'en', category: 'easy' },
  { text: 'tree', language: 'en', category: 'easy' },
  { text: 'house', language: 'en', category: 'easy' },
  { text: 'star', language: 'en', category: 'easy' },
  { text: 'boat', language: 'en', category: 'easy' },
  { text: 'moon', language: 'en', category: 'easy' },
  { text: 'heart', language: 'en', category: 'easy' },
  { text: 'apple', language: 'en', category: 'easy' },
  { text: 'cloud', language: 'en', category: 'easy' },
  { text: 'flower', language: 'en', category: 'easy' },
  { text: 'car', language: 'en', category: 'easy' },
  { text: 'hat', language: 'en', category: 'easy' },
  { text: 'book', language: 'en', category: 'easy' },
  { text: 'chair', language: 'en', category: 'easy' },
  { text: 'cup', language: 'en', category: 'easy' },

  // Medium (en)
  { text: 'treehouse', language: 'en', category: 'medium' },
  { text: 'skateboard', language: 'en', category: 'medium' },
  { text: 'snowman', language: 'en', category: 'medium' },
  { text: 'submarine', language: 'en', category: 'medium' },
  { text: 'helicopter', language: 'en', category: 'medium' },
  { text: 'windmill', language: 'en', category: 'medium' },
  { text: 'scarecrow', language: 'en', category: 'medium' },
  { text: 'parachute', language: 'en', category: 'medium' },
  { text: 'rollercoaster', language: 'en', category: 'medium', aliases: ['roller coaster'] },
  { text: 'treasure chest', language: 'en', category: 'medium' },
  { text: 'traffic light', language: 'en', category: 'medium' },
  { text: 'hot air balloon', language: 'en', category: 'medium' },

  // Hard (en)
  { text: 'hourglass', language: 'en', category: 'hard' },
  { text: 'constellation', language: 'en', category: 'hard' },
  { text: 'chameleon', language: 'en', category: 'hard' },
  { text: 'eclipse', language: 'en', category: 'hard' },
  { text: 'aurora', language: 'en', category: 'hard', aliases: ['northern lights'] },
  { text: 'labyrinth', language: 'en', category: 'hard', aliases: ['maze'] },
  { text: 'silhouette', language: 'en', category: 'hard' },
  { text: 'gravity', language: 'en', category: 'hard' },
  { text: 'time travel', language: 'en', category: 'hard' },
  { text: 'brainstorm', language: 'en', category: 'hard' },
  { text: 'illusion', language: 'en', category: 'hard' },
  { text: 'origami', language: 'en', category: 'hard' },

  // Bengali-English (Banglish / Cultural)
  { text: 'biryani', language: 'bn-en', category: 'food', aliases: ['biriyani', 'kacchi'] },
  { text: 'fuchka', language: 'bn-en', category: 'food', aliases: ['phuchka', 'panipuri'] },
  { text: 'samosa', language: 'bn-en', category: 'food', aliases: ['singara'] },
  { text: 'jalebi', language: 'bn-en', category: 'food', aliases: ['jilapi'] },
  { text: 'mishti', language: 'bn-en', category: 'food', aliases: ['roshogolla', 'rasgulla'] },
  { text: 'chai', language: 'bn-en', category: 'food', aliases: ['cha', 'tea'] },
  { text: 'pitha', language: 'bn-en', category: 'food' },
  { text: 'khichuri', language: 'bn-en', category: 'food' },
  { text: 'halim', language: 'bn-en', category: 'food', aliases: ['haleem'] },
  { text: 'mango lassi', language: 'bn-en', category: 'food', aliases: ['lassi'] },
  { text: 'hilsa', language: 'bn-en', category: 'animals', aliases: ['ilish'] },
  { text: 'bengal tiger', language: 'bn-en', category: 'animals', aliases: ['tiger'] },
  { text: 'rickshaw', language: 'bn-en', category: 'objects', aliases: ['rikshaw'] },
  { text: 'cng', language: 'bn-en', category: 'objects', aliases: ['auto'] },
  { text: 'nouka', language: 'bn-en', category: 'objects', aliases: ['boat'] },
  { text: 'ektara', language: 'bn-en', category: 'objects' },
  { text: 'tabla', language: 'bn-en', category: 'objects' },
  { text: 'lungi', language: 'bn-en', category: 'objects' },
  { text: 'panjabi', language: 'bn-en', category: 'objects' },
  { text: 'sundarbans', language: 'bn-en', category: 'places' },
  { text: 'shaheed minar', language: 'bn-en', category: 'places' },
  { text: 'lalbagh fort', language: 'bn-en', category: 'places' },
  { text: 'coxs bazar', language: 'bn-en', category: 'places' },
  { text: 'cricket', language: 'bn-en', category: 'sports' },
  { text: 'kabaddi', language: 'bn-en', category: 'sports' },
  { text: 'ludo', language: 'bn-en', category: 'sports' },
  { text: 'carrom', language: 'bn-en', category: 'sports' },
  { text: 'monsoon', language: 'bn-en', category: 'nature', aliases: ['borsha'] },
  { text: 'shapla', language: 'bn-en', category: 'nature', aliases: ['water lily'] },
  { text: 'padma river', language: 'bn-en', category: 'nature', aliases: ['padma'] },
  { text: 'pohela boishakh', language: 'bn-en', category: 'entertainment' },
];

export function pickDoodlWordOptions(
  language: DoodlLanguage,
  categories: DoodlWordCategory[],
  usedWords: Set<string>,
  customWords: string[] = [],
  useCustomWordsOnly = false,
  count = 3
): string[] {
  const cleanedCustom = customWords
    .map((w) => w.trim())
    .filter((w) => w.length >= 2 && !usedWords.has(w.toLowerCase()));

  if (useCustomWordsOnly && cleanedCustom.length > 0) {
    return [...cleanedCustom].sort(() => Math.random() - 0.5).slice(0, count);
  }

  const includeAll = categories.includes('random');
  let pool = DOODL_BUILTIN_WORDS.filter((w) => {
    const langMatch =
      language === 'bn-en'
        ? w.language === 'bn-en' || w.language === 'en'
        : w.language === 'en';
    const catMatch = includeAll || categories.includes(w.category);
    return langMatch && catMatch && !usedWords.has(w.text.toLowerCase());
  }).map((w) => w.text);

  if (cleanedCustom.length > 0) {
    pool = [...cleanedCustom, ...pool];
  }

  if (pool.length < count) {
    pool = DOODL_BUILTIN_WORDS.filter((w) =>
      language === 'bn-en'
        ? w.language === 'bn-en' || w.language === 'en'
        : w.language === 'en'
    ).map((w) => w.text);
  }

  const shuffled = [...pool].sort(() => Math.random() - 0.5);
  const picked: string[] = [];
  const seen = new Set<string>();
  for (const text of shuffled) {
    if (!seen.has(text)) {
      seen.add(text);
      picked.push(text);
    }
    if (picked.length >= count) break;
  }
  return picked;
}

export function createInitialHint(word: string): string {
  return word
    .split('')
    .map((ch) => (ch === ' ' ? ' ' : '_'))
    .join('');
}

export function revealOneHintLetter(word: string, currentHint: string): string {
  const chars = currentHint.split('');
  const hiddenIndices: number[] = [];
  for (let i = 0; i < word.length; i++) {
    if (word[i] !== ' ' && chars[i] === '_') {
      hiddenIndices.push(i);
    }
  }
  if (hiddenIndices.length <= 1) {
    return currentHint;
  }
  const idx = hiddenIndices[Math.floor(Math.random() * hiddenIndices.length)];
  if (idx !== undefined && word[idx]) {
    chars[idx] = word[idx];
  }
  return chars.join('');
}

export function normalizeGuess(input: string): string {
  return input
    .trim()
    .toLowerCase()
    .replace(/['’`.,!?-]/g, '')
    .replace(/\s+/g, ' ');
}

function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  const dp: number[][] = Array.from({ length: m + 1 }, () => Array(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i]![0] = i;
  for (let j = 0; j <= n; j++) dp[0]![j] = j;

  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i]![j] = Math.min(
        dp[i - 1]![j]! + 1,
        dp[i]![j - 1]! + 1,
        dp[i - 1]![j - 1]! + cost
      );
    }
  }
  return dp[m]![n]!;
}

export type GuessResult = 'exact' | 'close' | 'miss';

export function evaluateGuess(guess: string, secretWord: string): GuessResult {
  const normGuess = normalizeGuess(guess);
  const normSecret = normalizeGuess(secretWord);
  if (!normGuess || !normSecret) return 'miss';

  if (normGuess === normSecret) {
    return 'exact';
  }

  const entry = DOODL_BUILTIN_WORDS.find((w) => normalizeGuess(w.text) === normSecret);
  if (entry?.aliases?.some((alias) => normalizeGuess(alias) === normGuess)) {
    return 'exact';
  }

  // Smarter close-guess detection:
  // 1) Up to 1 typo for 4–6 char words, up to 2 typos for 7+ char words
  const dist = levenshtein(normGuess, normSecret);
  if (normSecret.length >= 7 && dist <= 2) {
    return 'close';
  }
  if (normSecret.length >= 4 && dist === 1) {
    return 'close';
  }

  // 2) Multi-word partial match (e.g., guessing "minar" for "shaheed minar")
  const secretTokens = normSecret.split(' ');
  if (
    secretTokens.length > 1 &&
    normGuess.length >= 3 &&
    secretTokens.some((tok) => tok === normGuess)
  ) {
    return 'close';
  }

  return 'miss';
}

function containsWholeTerm(normText: string, normTerm: string): boolean {
  if (!normTerm || normTerm.length < 2) return false;
  const variants = [normTerm, `${normTerm}s`, `${normTerm}es`];
  for (const v of variants) {
    if (
      normText === v ||
      normText.includes(` ${v} `) ||
      normText.startsWith(`${v} `) ||
      normText.endsWith(` ${v}`)
    ) {
      return true;
    }
  }
  return false;
}

function matchesSpokenTerm(normText: string, normTerm: string): boolean {
  if (!normText || !normTerm) return false;
  if (containsWholeTerm(normText, normTerm)) return true;

  const words = normText.split(' ').filter(Boolean);
  const termWords = normTerm.split(' ').filter(Boolean);

  // Single-word fuzzy check for speech-to-text slips (e.g. "biriyani" vs "biryani", "elefant" vs "elephant")
  if (termWords.length === 1 && normTerm.length >= 5) {
    for (const w of words) {
      if (Math.abs(w.length - normTerm.length) <= 2 && levenshtein(w, normTerm) <= 1) {
        return true;
      }
      if (w.endsWith('s') && w.length > 4 && levenshtein(w.slice(0, -1), normTerm) <= 1) {
        return true;
      }
    }
  }

  // Multi-word sliding window check inside longer spoken sentences
  if (termWords.length > 1 && words.length >= termWords.length) {
    const winLen = termWords.length;
    for (let i = 0; i <= words.length - winLen; i++) {
      const slice = words.slice(i, i + winLen).join(' ');
      if (slice === normTerm || (normTerm.length >= 7 && levenshtein(slice, normTerm) <= 2)) {
        return true;
      }
    }
  }

  return false;
}

export function containsSecretSpoiler(rawText: string, secretWord: string): boolean {
  if (evaluateGuess(rawText, secretWord) !== 'miss') return true;

  const normText = normalizeGuess(rawText);
  const normSecret = normalizeGuess(secretWord);
  if (!normText || !normSecret) return false;

  if (matchesSpokenTerm(normText, normSecret)) return true;

  const entry = DOODL_BUILTIN_WORDS.find((w) => normalizeGuess(w.text) === normSecret);
  if (entry?.aliases?.some((alias) => matchesSpokenTerm(normText, normalizeGuess(alias)))) {
    return true;
  }

  return false;
}
