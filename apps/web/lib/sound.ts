'use client';

import { useChaosStore } from '@/stores/useChaosStore';

let audioCtx: AudioContext | null = null;

function getCtx(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!useChaosStore.getState().soundEnabled) return null;
  if (!audioCtx) {
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (Ctx) audioCtx = new Ctx();
  }
  if (audioCtx?.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function tone(freq: number, duration: number, type: OscillatorType = 'sine', delay = 0, gainVal = 0.08) {
  const ctx = getCtx();
  if (!ctx) return;
  const now = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  gain.gain.setValueAtTime(gainVal, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + duration);
}

function vibrate(pattern: number | number[]) {
  if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return;
  if (!useChaosStore.getState().soundEnabled) return;
  try {
    navigator.vibrate(pattern);
  } catch {
    // Ignore on unsupported devices
  }
}

export const chaosSound = {
  click: () => {
    tone(540, 0.06, 'triangle', 0, 0.05);
    vibrate(10);
  },
  chime: () => {
    tone(523.25, 0.14, 'sine', 0, 0.07);
    tone(659.25, 0.18, 'sine', 0.08, 0.07);
    vibrate([20, 40, 20]);
  },
  crown: () => {
    tone(440, 0.14, 'triangle', 0, 0.08);
    tone(554.37, 0.14, 'triangle', 0.1, 0.08);
    tone(659.25, 0.25, 'triangle', 0.2, 0.09);
    vibrate([30, 50, 40]);
  },
  reveal: () => {
    tone(392, 0.1, 'sine', 0, 0.06);
    tone(783.99, 0.22, 'sine', 0.09, 0.08);
    vibrate([25, 30, 35]);
  },
  victory: () => {
    tone(523.25, 0.12, 'triangle', 0, 0.08);
    tone(659.25, 0.12, 'triangle', 0.1, 0.08);
    tone(783.99, 0.12, 'triangle', 0.2, 0.08);
    tone(1046.5, 0.3, 'triangle', 0.3, 0.1);
    vibrate([40, 60, 40, 60, 80]);
  },
  arenaEnter: () => {
    // Punchy arcade synth riser + hype chord
    tone(110, 0.14, 'sawtooth', 0, 0.05);
    tone(220, 0.12, 'triangle', 0.03, 0.06);
    tone(440, 0.12, 'triangle', 0.08, 0.07);
    tone(659.25, 0.16, 'triangle', 0.14, 0.08);
    tone(880, 0.22, 'sine', 0.2, 0.07);
  },
  hype: () => {
    // Crisp game-show power hit
    tone(146.83, 0.14, 'sawtooth', 0, 0.045);
    tone(523.25, 0.12, 'triangle', 0.04, 0.07);
    tone(783.99, 0.2, 'triangle', 0.1, 0.08);
  },
  diceRoll: () => {
    // Rapid wooden/plastic dice rattle + crisp landing tap
    const taps = [0, 0.055, 0.11, 0.175, 0.245, 0.32];
    const freqs = [240, 310, 210, 340, 260, 480];
    taps.forEach((delay, i) => {
      tone(freqs[i]!, 0.045, i === taps.length - 1 ? 'triangle' : 'square', delay, i === taps.length - 1 ? 0.08 : 0.035);
    });
  },
  tokenHop: () => {
    tone(480, 0.045, 'sine', 0, 0.06);
    tone(660, 0.055, 'triangle', 0.03, 0.05);
  },
  capture: () => {
    tone(220, 0.1, 'sawtooth', 0, 0.06);
    tone(587.33, 0.14, 'triangle', 0.07, 0.08);
    tone(880, 0.2, 'triangle', 0.14, 0.08);
  },
};
