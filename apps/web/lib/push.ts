'use client';

import { apiFetch } from '@/lib/api';

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export function isPushSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    'Notification' in window &&
    'serviceWorker' in navigator &&
    'PushManager' in window
  );
}

async function subscribeAndSave(): Promise<boolean> {
  const token = localStorage.getItem('chaos_auth_token');
  if (!token || !isPushSupported()) return false;

  const vapidRes = await apiFetch<{ ok: boolean; publicKey: string }>(
    '/api/friends/push/vapid-key'
  );
  if (!vapidRes.ok || !vapidRes.publicKey) return false;

  const reg = await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  const appServerKey = urlBase64ToUint8Array(vapidRes.publicKey);

  if (sub) {
    // Re-subscribe cleanly if the server VAPID key changed
    try {
      await apiFetch('/api/friends/push/subscribe', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({ subscription: sub.toJSON() }),
      });
      return true;
    } catch {
      await sub.unsubscribe().catch(() => {});
      sub = null;
    }
  }

  sub = await reg.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: appServerKey,
  });

  await apiFetch('/api/friends/push/subscribe', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify({ subscription: sub.toJSON() }),
  });

  return true;
}

export async function enablePushNotifications(): Promise<'granted' | 'denied' | 'unsupported'> {
  if (!isPushSupported()) return 'unsupported';
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') return 'denied';
  try {
    await subscribeAndSave();
  } catch {
    // Ignore transient network errors
  }
  return 'granted';
}

export async function syncPushSubscriptionIfGranted(): Promise<void> {
  if (!isPushSupported()) return;
  if (Notification.permission !== 'granted') return;
  try {
    await subscribeAndSave();
  } catch {
    // Ignore transient errors
  }
}

const PERMISSIONS_PROMPTED_KEY = 'chaos_permissions_prompted';

export async function requestAllAppPermissionsOnce(): Promise<void> {
  if (typeof window === 'undefined') return;
  if (localStorage.getItem(PERMISSIONS_PROMPTED_KEY) === '1') return;

  let prompted = false;

  // 1. Notifications permission
  if (isPushSupported() && Notification.permission === 'default') {
    try {
      const perm = await Notification.requestPermission();
      prompted = true;
      if (perm === 'granted') {
        await subscribeAndSave().catch(() => {});
      }
    } catch {
      // May require user gesture on some browsers
    }
  } else {
    prompted = true;
  }

  // 2. Microphone permission (for Voice Chat)
  if (navigator.mediaDevices?.getUserMedia) {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream.getTracks().forEach((track) => track.stop());
      prompted = true;
    } catch {
      // User denied or browser requires gesture
    }
  }

  if (prompted) {
    localStorage.setItem(PERMISSIONS_PROMPTED_KEY, '1');
  }
}
