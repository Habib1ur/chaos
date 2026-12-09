import { Platform } from 'react-native';
import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { apiFetch } from './api';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: true,
  }),
});

export type PushPermissionState = 'granted' | 'denied' | 'undetermined';

export async function ensureNotificationChannel(): Promise<void> {
  if (Platform.OS !== 'android') return;
  await Notifications.setNotificationChannelAsync('chaos-invites', {
    name: 'CHAOS Room Invites & Friends',
    importance: Notifications.AndroidImportance.MAX,
    vibrationPattern: [0, 220, 120, 220],
    lightColor: '#FF6548',
    sound: 'default',
  });
}

export async function getNotificationPermissionState(): Promise<PushPermissionState> {
  try {
    const settings = await Notifications.getPermissionsAsync();
    if (settings.granted || settings.status === 'granted') return 'granted';
    if (settings.status === 'denied' && !settings.canAskAgain) return 'denied';
    return 'undetermined';
  } catch {
    return 'undetermined';
  }
}

export async function registerPushNotificationsAsync(): Promise<{
  status: PushPermissionState;
  token: string | null;
  fcmConfigured: boolean;
}> {
  await ensureNotificationChannel();

  const existing = await Notifications.getPermissionsAsync();
  let finalStatus = existing.status;

  if (finalStatus !== 'granted') {
    const req = await Notifications.requestPermissionsAsync();
    finalStatus = req.status;
  }

  if (finalStatus !== 'granted') {
    return { status: 'denied', token: null, fcmConfigured: false };
  }

  if (!Device.isDevice) {
    return { status: 'granted', token: null, fcmConfigured: false };
  }

  const projectId =
    Constants?.expoConfig?.extra?.eas?.projectId ??
    Constants?.easConfig?.projectId ??
    '3f11470a-fb78-4f00-a4f8-3fe4bac0c76f';

  try {
    const pushToken = await Notifications.getExpoPushTokenAsync({ projectId });
    if (pushToken?.data) {
      await apiFetch('/api/friends/push/expo/subscribe', {
        method: 'POST',
        body: JSON.stringify({ token: pushToken.data }),
      }).catch(() => {});
      return { status: 'granted', token: pushToken.data, fcmConfigured: true };
    }
  } catch {
    // On standalone Android builds without google-services.json/FCM linked yet,
    // OS permission is still granted and local/in-app notifications remain active.
  }

  return { status: 'granted', token: null, fcmConfigured: false };
}

export async function scheduleLocalNotification(payload: {
  title: string;
  body: string;
  url?: string;
}): Promise<void> {
  try {
    const perm = await Notifications.getPermissionsAsync();
    if (!perm.granted && perm.status !== 'granted') return;
    await ensureNotificationChannel();
    await Notifications.scheduleNotificationAsync({
      content: {
        title: payload.title,
        body: payload.body,
        sound: 'default',
        data: payload.url ? { url: payload.url } : {},
      },
      trigger: null,
    });
  } catch {
    // ignore local notification failures
  }
}
