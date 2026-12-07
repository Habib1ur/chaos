import { Platform } from 'react-native';
import * as Haptics from 'expo-haptics';
import * as Speech from 'expo-speech';

export function triggerHaptic(type: 'light' | 'medium' | 'success' | 'error' = 'light'): void {
  if (Platform.OS === 'web') return;
  try {
    if (type === 'success') {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } else if (type === 'error') {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    } else if (type === 'medium') {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    } else {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    }
  } catch {
    // ignore on unsupported devices
  }
}

export function speakAnnouncement(text: string, enabled: boolean): void {
  if (!enabled || !text.trim()) return;
  try {
    Speech.stop();
    Speech.speak(text, {
      rate: 1.04,
      pitch: 1.0,
    });
  } catch {
    // ignore speech errors
  }
}

export function stopAnnouncement(): void {
  try {
    Speech.stop();
  } catch {
    // ignore
  }
}
