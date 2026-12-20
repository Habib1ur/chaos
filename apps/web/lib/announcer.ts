'use client';

import {
  getArenaEntryLine,
  getDrawLine,
  getGameStartLine,
  getRoundWinLine,
  getWinnerLine,
  type GameResultSummary,
} from '@chaos/shared';
import { useChaosStore } from '@/stores/useChaosStore';
import { chaosSound } from './sound';

interface QueuedAnnouncement {
  text: string;
  stinger?: 'arena' | 'hype' | 'none';
  kind?: 'entry' | 'moment' | 'winner';
  rate?: number;
  pitch?: number;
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
    utterance.pitch =
      next.pitch ??
      (next.kind === 'winner' ? 1.14 : next.kind === 'entry' ? 1.08 : 1.04);
    utterance.rate =
      next.rate ??
      (next.kind === 'winner' ? 1.08 : next.kind === 'entry' ? 1.14 : 1.08);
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

export function announceArenaEntry(nickname: string) {
  const clean = nickname.trim();
  if (!clean) return;
  enqueueAnnouncement({
    text: getArenaEntryLine(clean),
    stinger: 'arena',
    kind: 'entry',
  });
}

export function announceGameStart(gameName: string) {
  const clean = gameName.trim();
  if (!clean) return;
  enqueueAnnouncement({
    text: getGameStartLine(clean),
    stinger: 'hype',
    kind: 'moment',
    pitch: 1.08,
    rate: 1.1,
  });
}

export function announceRoundWin(winnerName: string, subtitle?: string) {
  enqueueAnnouncement({
    text: getRoundWinLine(winnerName, subtitle),
    stinger: 'hype',
    kind: 'winner',
    pitch: 1.12,
    rate: 1.08,
  });
}

export function announceDraw() {
  enqueueAnnouncement({
    text: getDrawLine(),
    stinger: 'none',
    kind: 'moment',
    pitch: 0.98,
    rate: 1.02,
  });
}

export function announceMoment(text: string, withStinger = true, rate?: number, pitch?: number) {
  const clean = text.trim();
  if (!clean) return;
  enqueueAnnouncement({
    text: clean,
    stinger: withStinger ? 'hype' : 'none',
    kind: 'moment',
    rate,
    pitch,
  });
}

export function announceWinner(results: GameResultSummary) {
  enqueueAnnouncement({
    text: getWinnerLine(results),
    stinger: 'hype',
    kind: 'winner',
  });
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
