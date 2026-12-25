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
  clap: () => {
    const ctx = getCtx();
    if (!ctx) return;

    const noiseDuration = 0.12;
    const bufferSize = Math.floor(ctx.sampleRate * noiseDuration);
    const noiseBuffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = Math.random() * 2 - 1;
    }

    const master = ctx.createGain();
    master.gain.setValueAtTime(0.42, ctx.currentTime);
    master.connect(ctx.destination);

    const clapCount = 26;
    const baseTime = ctx.currentTime;
    const totalWindow = 1.85;

    for (let i = 0; i < clapCount; i++) {
      // Slightly denser in the middle (0.15s - 1.25s), tapering naturally
      const progress = i / (clapCount - 1);
      const jitter = (Math.random() - 0.5) * 0.09;
      const startOffset = Math.max(0, Math.min(totalWindow, progress * totalWindow + jitter));
      const startTime = baseTime + startOffset;

      // Overall applause swell and fade curve
      let envelopeScale = 1;
      if (startOffset < 0.18) {
        envelopeScale = 0.45 + 0.55 * (startOffset / 0.18);
      } else if (startOffset > 1.25) {
        envelopeScale = Math.max(0.18, 1 - (startOffset - 1.25) / (totalWindow - 1.25) * 0.82);
      }

      const peakGain = (0.3 + Math.random() * 0.35) * envelopeScale;
      const decay = 0.065 + Math.random() * 0.045;

      const src = ctx.createBufferSource();
      src.buffer = noiseBuffer;

      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(950 + Math.random() * 900, startTime);
      filter.Q.setValueAtTime(1.4 + Math.random() * 1.0, startTime);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, startTime);
      gain.gain.linearRampToValueAtTime(peakGain, startTime + 0.004);
      gain.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.004 + decay);

      src.connect(filter);
      filter.connect(gain);
      gain.connect(master);

      src.start(startTime);
      src.stop(startTime + noiseDuration);
    }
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
    vibrate([25, 35, 25]);
  },
  error: () => {
    tone(190, 0.11, 'sawtooth', 0, 0.06);
    tone(145, 0.16, 'sawtooth', 0.08, 0.055);
    vibrate([30, 30, 30]);
  },
  move: () => {
    tone(320, 0.05, 'triangle', 0, 0.07);
    tone(520, 0.04, 'sine', 0.015, 0.04);
    vibrate(12);
  },
  lineDraw: () => {
    tone(420, 0.05, 'sine', 0, 0.06);
    tone(680, 0.045, 'triangle', 0.02, 0.045);
    vibrate(10);
  },
  boxClaim: () => {
    tone(523.25, 0.08, 'triangle', 0, 0.075);
    tone(659.25, 0.08, 'triangle', 0.05, 0.075);
    tone(783.99, 0.14, 'sine', 0.1, 0.08);
    vibrate([18, 25, 25]);
  },
  check: () => {
    tone(698.46, 0.12, 'sawtooth', 0, 0.055);
    tone(880, 0.2, 'triangle', 0.09, 0.075);
    vibrate([35, 45, 35]);
  },
  checkmate: () => {
    tone(392, 0.1, 'triangle', 0, 0.075);
    tone(523.25, 0.1, 'triangle', 0.09, 0.08);
    tone(659.25, 0.12, 'triangle', 0.18, 0.085);
    tone(783.99, 0.14, 'triangle', 0.28, 0.09);
    tone(1046.5, 0.36, 'triangle', 0.4, 0.11);
    vibrate([40, 50, 40, 50, 90]);
  },
  draw: () => {
    tone(440, 0.14, 'sine', 0, 0.065);
    tone(392, 0.22, 'sine', 0.12, 0.06);
    vibrate(25);
  },
  tick: () => {
    tone(880, 0.035, 'square', 0, 0.03);
  },
  go: () => {
    tone(523.25, 0.08, 'triangle', 0, 0.08);
    tone(1046.5, 0.24, 'triangle', 0.06, 0.1);
    vibrate([25, 30, 55]);
  },
  join: () => {
    tone(493.88, 0.08, 'sine', 0, 0.06);
    tone(739.99, 0.14, 'sine', 0.06, 0.065);
  },
  notification: () => {
    tone(659.25, 0.09, 'sine', 0, 0.06);
    tone(987.77, 0.15, 'sine', 0.08, 0.065);
    vibrate([15, 25, 15]);
  },
  cardFlip: () => {
    tone(620, 0.03, 'triangle', 0, 0.05);
    tone(920, 0.025, 'sine', 0.015, 0.035);
    vibrate(8);
  },
  whoosh: () => {
    tone(220, 0.07, 'sine', 0, 0.035);
    tone(380, 0.07, 'sine', 0.035, 0.045);
    tone(640, 0.09, 'sine', 0.07, 0.03);
  },
};
