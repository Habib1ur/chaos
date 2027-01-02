import { Platform } from 'react-native';
import { createAudioPlayer, type AudioPlayer } from 'expo-audio';

export type SoundKey =
  | 'click'
  | 'chime'
  | 'reveal'
  | 'crown'
  | 'error'
  | 'move'
  | 'box'
  | 'capture'
  | 'check'
  | 'draw'
  | 'tick'
  | 'go'
  | 'join'
  | 'card'
  | 'victory'
  | 'clap';

const SOUND_ASSETS: Record<SoundKey, number> = {
  click: require('../../assets/sounds/click.wav'),
  chime: require('../../assets/sounds/chime.wav'),
  reveal: require('../../assets/sounds/reveal.wav'),
  crown: require('../../assets/sounds/crown.wav'),
  error: require('../../assets/sounds/error.wav'),
  move: require('../../assets/sounds/move.wav'),
  box: require('../../assets/sounds/box.wav'),
  capture: require('../../assets/sounds/capture.wav'),
  check: require('../../assets/sounds/check.wav'),
  draw: require('../../assets/sounds/draw.wav'),
  tick: require('../../assets/sounds/tick.wav'),
  go: require('../../assets/sounds/go.wav'),
  join: require('../../assets/sounds/join.wav'),
  card: require('../../assets/sounds/card.wav'),
  victory: require('../../assets/sounds/victory.wav'),
  clap: require('../../assets/sounds/clap.wav'),
};

const players: Partial<Record<SoundKey, AudioPlayer>> = {};
let soundEnabledFlag = true;
let voiceCallActiveFlag = false;

export function setGlobalSoundEnabled(enabled: boolean): void {
  soundEnabledFlag = enabled;
}

/** Suppresses expo-audio UI SFX during active Android WebRTC voice calls so AudioFocus is never stolen. */
export function setVoiceCallAudioActive(active: boolean): void {
  voiceCallActiveFlag = active;
}

function playSound(key: SoundKey): void {
  if (!soundEnabledFlag || Platform.OS === 'web') return;
  if (voiceCallActiveFlag && Platform.OS === 'android') return;
  try {
    let player = players[key];
    if (!player) {
      player = createAudioPlayer(SOUND_ASSETS[key]);
      players[key] = player;
    }
    void player
      .seekTo(0)
      .then(() => {
        try {
          player?.play();
        } catch {
          // ignore
        }
      })
      .catch(() => {
        try {
          player?.play();
        } catch {
          // ignore
        }
      });
  } catch {
    // ignore playback errors on unsupported devices
  }
}

export const chaosSound = {
  click: () => playSound('click'),
  chime: () => playSound('chime'),
  reveal: () => playSound('reveal'),
  crown: () => playSound('crown'),
  error: () => playSound('error'),
  move: () => playSound('move'),
  boxClaim: () => playSound('box'),
  capture: () => playSound('capture'),
  check: () => playSound('check'),
  draw: () => playSound('draw'),
  tick: () => playSound('tick'),
  go: () => playSound('go'),
  join: () => playSound('join'),
  cardFlip: () => playSound('card'),
  victory: () => playSound('victory'),
  clap: () => playSound('clap'),
};
