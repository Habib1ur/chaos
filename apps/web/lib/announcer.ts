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

function selectCommentatorVoice(): SpeechSynthesisVoice | null {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return null;
  const voices = window.speechSynthesis.getVoices();
  if (!voices.length) return null;

  // Prefer expressive Online/Natural or Google voices over flat legacy desktop voices
  const preferredNames = [
    'Microsoft Aria Online',
    'Microsoft Guy Online',
    'Microsoft Jenny Online',
    'Microsoft Ryan Online',
    'Google US English',
    'Google UK English Male',
    'Google UK English Female',
    'Natural',
    'Samantha',
    'Daniel',
  ];

  for (const name of preferredNames) {
    const match = voices.find((v) => v.name.includes(name) && v.lang.startsWith('en'));
    if (match) return match;
  }

  return voices.find((v) => v.lang.startsWith('en')) ?? voices[0] ?? null;
}

export function primeAnnouncer() {
  if (typeof window === 'undefined' || primed) return;
  primed = true;

  const unlock = () => {
    if ('speechSynthesis' in window) {
      window.speechSynthesis.getVoices();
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

  // Slight beat after stinger so commentator voice hits cleanly
  const startDelay = next.stinger && next.stinger !== 'none' ? 160 : 0;

  setTimeout(() => {
    if (!useChaosStore.getState().soundEnabled || typeof window === 'undefined') {
      isSpeaking = false;
      queue.length = 0;
      return;
    }

    const finishAndAdvance = () => {
      clearSafetyTimer();
      isSpeaking = false;
      setTimeout(() => {
        processNext();
      }, 240);
    };

    try {
      const utterance = new SpeechSynthesisUtterance(next.text);
      const voice = selectCommentatorVoice();
      if (voice) utterance.voice = voice;
      utterance.lang = voice?.lang || 'en-US';
      // Energetic, upbeat arcade host cadence
      utterance.pitch = 1.08;
      utterance.rate = 1.15;
      utterance.volume = 1.0;

      utterance.onend = finishAndAdvance;
      utterance.onerror = finishAndAdvance;

      // Safety timeout in case a mobile browser stalls onend
      safetyTimer = setTimeout(finishAndAdvance, 6500);

      window.speechSynthesis.speak(utterance);
    } catch {
      finishAndAdvance();
    }
  }, startDelay);
}

export function enqueueAnnouncement(item: QueuedAnnouncement) {
  if (typeof window === 'undefined') return;
  if (!useChaosStore.getState().soundEnabled) return;

  // Burst protection for rapid simultaneous joins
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
  isSpeaking = false;
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // ignore
    }
  }
}
