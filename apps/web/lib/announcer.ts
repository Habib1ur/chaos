'use client';

import type { GameResultSummary } from '@chaos/shared';
import { useChaosStore } from '@/stores/useChaosStore';
import { chaosSound } from './sound';

interface QueuedAnnouncement {
  text: string;
  stinger?: 'arena' | 'hype' | 'none';
  kind?: 'entry' | 'moment' | 'winner';
}

const MAX_PENDING_ENTRIES = 4;
const queue: QueuedAnnouncement[] = [];
let isSpeaking = false;
let safetyTimer: ReturnType<typeof setTimeout> | null = null;
let primed = false;
let cachedVoice: SpeechSynthesisVoice | null = null;
// Keep a strong reference so Chromium doesn't GC the utterance before onend fires
let activeUtterance: SpeechSynthesisUtterance | null = null;

function resolveFastVoice(): SpeechSynthesisVoice | null {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return null;
  if (cachedVoice) return cachedVoice;

  const voices = window.speechSynthesis.getVoices();
  if (!voices.length) return null;

  // Prefer localService === true so speech triggers in <50ms without network TTS lag
  const localEnglish = voices.filter((v) => v.localService && v.lang.startsWith('en'));
  const preferredLocal = ['David', 'Mark', 'Zira', 'Daniel', 'Samantha', 'Alex', 'Google'];
  for (const name of preferredLocal) {
    const match = localEnglish.find((v) => v.name.includes(name));
    if (match) {
      cachedVoice = match;
      return match;
    }
  }
  if (localEnglish.length > 0) {
    cachedVoice = localEnglish[0]!;
    return cachedVoice;
  }

  cachedVoice = voices.find((v) => v.lang.startsWith('en')) ?? voices[0] ?? null;
  return cachedVoice;
}

export function primeAnnouncer() {
  if (typeof window === 'undefined' || primed) return;
  primed = true;

  if ('speechSynthesis' in window) {
    resolveFastVoice();
    window.speechSynthesis.addEventListener?.('voiceschanged', () => {
      cachedVoice = null;
      resolveFastVoice();
    });
  }

  const unlock = () => {
    if ('speechSynthesis' in window) {
      resolveFastVoice();
      // Silent zero-volume warm-up so first real announcement has zero cold-start lag
      try {
        const warm = new SpeechSynthesisUtterance('');
        warm.volume = 0;
        window.speechSynthesis.speak(warm);
      } catch {
        // ignore
      }
    }
    window.removeEventListener('pointerdown', unlock);
    window.removeEventListener('keydown', unlock);
  };

  window.addEventListener('pointerdown', unlock, { passive: true });
  window.addEventListener('keydown', unlock, { passive: true });
}

function clearSafetyTimer() {
  if (safetyTimer) {
    clearTimeout(safetyTimer);
    safetyTimer = null;
  }
}

function processNext() {
  if (isSpeaking) return;
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    queue.length = 0;
    return;
  }
  if (!useChaosStore.getState().soundEnabled) {
    queue.length = 0;
    return;
  }

  const next = queue.shift();
  if (!next) return;

  isSpeaking = true;

  if (next.stinger === 'arena') {
    chaosSound.arenaEnter();
  } else if (next.stinger === 'hype') {
    chaosSound.hype();
  }

  const finishAndAdvance = () => {
    clearSafetyTimer();
    activeUtterance = null;
    isSpeaking = false;
    if (queue.length > 0) {
      setTimeout(() => {
        processNext();
      }, 80);
    }
  };

  try {
    const synth = window.speechSynthesis;
    if (synth.paused) synth.resume();

    const utterance = new SpeechSynthesisUtterance(next.text);
    activeUtterance = utterance;

    const voice = resolveFastVoice();
    if (voice) utterance.voice = voice;
    utterance.lang = voice?.lang || 'en-US';
    utterance.pitch = 1.1;
    utterance.rate = 1.18;
    utterance.volume = 1.0;

    utterance.onend = finishAndAdvance;
    utterance.onerror = finishAndAdvance;

    // Safety fallback in case a browser drops onend
    safetyTimer = setTimeout(finishAndAdvance, 4500);

    synth.speak(utterance);
  } catch {
    finishAndAdvance();
  }
}

export function enqueueAnnouncement(item: QueuedAnnouncement) {
  if (typeof window === 'undefined') return;
  if (!useChaosStore.getState().soundEnabled) return;

  if (item.kind === 'entry') {
    const pendingEntries = queue.filter((q) => q.kind === 'entry').length;
    if (pendingEntries >= MAX_PENDING_ENTRIES) {
      const alreadyGrouped = queue.some((q) => q.text.includes('more challengers'));
      if (!alreadyGrouped) {
        queue.push({
          text: 'And even more challengers entered the arena!',
          stinger: 'none',
          kind: 'entry',
        });
      }
      processNext();
      return;
    }
  }

  queue.push(item);
  processNext();
}

const ENTRY_CALLOUTS = [
  (name: string) => `Yo! ${name} just entered the arena!`,
  (name: string) => `Watch out! ${name} entered the arena!`,
  (name: string) => `Let's go! ${name} just stepped into the arena!`,
];
let entryCalloutIdx = 0;

export function announceArenaEntry(nickname: string) {
  const clean = nickname.trim();
  if (!clean) return;
  const buildLine = ENTRY_CALLOUTS[entryCalloutIdx % ENTRY_CALLOUTS.length]!;
  entryCalloutIdx += 1;
  enqueueAnnouncement({
    text: buildLine(clean),
    stinger: 'arena',
    kind: 'entry',
  });
}

export function announceMoment(text: string, withStinger = true) {
  const clean = text.trim();
  if (!clean) return;
  enqueueAnnouncement({
    text: clean,
    stinger: withStinger ? 'hype' : 'none',
    kind: 'moment',
  });
}

export function announceWinner(results: GameResultSummary) {
  const champ = results.rankings[0];
  const topHighlight = results.highlights[0]?.title;

  if (results.gameId === 'imposter' && topHighlight) {
    const mvpPart = champ ? ` ${champ.nickname} takes MVP with ${champ.score} points!` : '';
    enqueueAnnouncement({
      text: `What a match! ${topHighlight}${mvpPart}`,
      stinger: 'hype',
      kind: 'winner',
    });
    return;
  }

  if (champ) {
    enqueueAnnouncement({
      text: `Boom! ${champ.nickname} takes the crown in ${results.gameName} with ${champ.score} points!`,
      stinger: 'hype',
      kind: 'winner',
    });
  }
}

export function clearAnnouncer() {
  queue.length = 0;
  clearSafetyTimer();
  activeUtterance = null;
  isSpeaking = false;
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // ignore
    }
  }
}
