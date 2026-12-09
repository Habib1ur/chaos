import { Platform } from 'react-native';
import { createAudioPlayer, type AudioPlayer } from 'expo-audio';

export type SoundKey = 'click' | 'chime' | 'reveal' | 'crown' | 'error';

const SOUND_ASSETS: Record<SoundKey, number> = {
  click: require('../../assets/sounds/click.wav'),
  chime: require('../../assets/sounds/chime.wav'),
  reveal: require('../../assets/sounds/reveal.wav'),
  crown: require('../../assets/sounds/crown.wav'),
  error: require('../../assets/sounds/error.wav'),
};

const players: Partial<Record<SoundKey, AudioPlayer>> = {};
let soundEnabledFlag = true;

export function setGlobalSoundEnabled(enabled: boolean): void {
  soundEnabledFlag = enabled;
}

function playSound(key: SoundKey): void {
  if (!soundEnabledFlag || Platform.OS === 'web') return;
  try {
    let player = players[key];
    if (!player) {
      player = createAudioPlayer(SOUND_ASSETS[key]);
      players[key] = player;
    }
    void player.seekTo(0);
    player.play();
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
};
