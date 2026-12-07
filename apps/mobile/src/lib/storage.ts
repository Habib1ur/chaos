import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';

const memoryCache = new Map<string, string>();

function sanitizeKey(key: string): string {
  // SecureStore requires alphanumeric, '.', '-', '_'
  return key.replace(/[^a-zA-Z0-9._-]/g, '_');
}

export async function getStoredItem(key: string): Promise<string | null> {
  const cleanKey = sanitizeKey(key);
  if (memoryCache.has(cleanKey)) {
    return memoryCache.get(cleanKey) ?? null;
  }
  try {
    if (Platform.OS === 'web') {
      const val = typeof localStorage !== 'undefined' ? localStorage.getItem(cleanKey) : null;
      if (val !== null) memoryCache.set(cleanKey, val);
      return val;
    }
    const val = await SecureStore.getItemAsync(cleanKey);
    if (val !== null) memoryCache.set(cleanKey, val);
    return val;
  } catch {
    return memoryCache.get(cleanKey) ?? null;
  }
}

export function getCachedItem(key: string): string | null {
  return memoryCache.get(sanitizeKey(key)) ?? null;
}

export async function setStoredItem(key: string, value: string): Promise<void> {
  const cleanKey = sanitizeKey(key);
  memoryCache.set(cleanKey, value);
  try {
    if (Platform.OS === 'web') {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(cleanKey, value);
      }
      return;
    }
    await SecureStore.setItemAsync(cleanKey, value);
  } catch {
    // fallback remains in memoryCache
  }
}

export async function removeStoredItem(key: string): Promise<void> {
  const cleanKey = sanitizeKey(key);
  memoryCache.delete(cleanKey);
  try {
    if (Platform.OS === 'web') {
      if (typeof localStorage !== 'undefined') {
        localStorage.removeItem(cleanKey);
      }
      return;
    }
    await SecureStore.deleteItemAsync(cleanKey);
  } catch {
    // ignore
  }
}
