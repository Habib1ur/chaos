import { Platform } from 'react-native';
import Constants from 'expo-constants';
import { getCachedItem, getStoredItem, removeStoredItem, setStoredItem } from './storage';

const SERVER_URL_KEY = 'chaos_server_url';
const PRODUCTION_SERVER_URL = 'https://chaos-cf-worker.habiburrahman-1-chowdhury.workers.dev';

function detectDefaultServerUrl(): string {
  const envUrl =
    process.env.EXPO_PUBLIC_CF_WORKER_URL ||
    process.env.EXPO_PUBLIC_API_URL ||
    process.env.EXPO_PUBLIC_SOCKET_URL;
  if (envUrl && envUrl.trim()) {
    return envUrl.trim().replace(/\/+$/, '');
  }

  if (typeof __DEV__ !== 'undefined' && !__DEV__) {
    return PRODUCTION_SERVER_URL;
  }

  // When running via Expo Go / Metro on a physical Android phone over Wi-Fi,
  // hostUri contains e.g. "192.168.1.12:8081" so port 4000 points straight to the dev server.
  const hostUri = Constants.expoConfig?.hostUri;
  if (hostUri) {
    const host = hostUri.split(':')[0];
    if (host && host !== 'localhost' && host !== '127.0.0.1') {
      return `http://${host}:4000`;
    }
  }

  if (Platform.OS === 'android') {
    // Standard Android Emulator loopback alias to host machine
    return 'http://10.0.2.2:4000';
  }

  return 'http://localhost:4000';
}

export function hasCustomServerUrl(): boolean {
  const cached = getCachedItem(SERVER_URL_KEY);
  return Boolean(cached && cached.trim());
}

export async function hydrateServerUrl(): Promise<string> {
  const saved = await getStoredItem(SERVER_URL_KEY);
  if (saved && saved.trim()) {
    return saved.trim().replace(/\/+$/, '');
  }
  return detectDefaultServerUrl();
}

export function getServerUrl(): string {
  const cached = getCachedItem(SERVER_URL_KEY);
  if (cached && cached.trim()) {
    return cached.trim().replace(/\/+$/, '');
  }
  return detectDefaultServerUrl();
}

export async function setCustomServerUrl(url: string | null): Promise<string> {
  const trimmed = (url ?? '').trim().replace(/\/+$/, '');
  if (!trimmed) {
    await removeStoredItem(SERVER_URL_KEY);
    return detectDefaultServerUrl();
  }
  await setStoredItem(SERVER_URL_KEY, trimmed);
  return trimmed;
}