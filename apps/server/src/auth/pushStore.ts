import fs from 'node:fs';
import path from 'node:path';
import webPush, { type PushSubscription } from 'web-push';
import { env } from '../config/env';

interface PushStoreSnapshot {
  vapidKeys: { publicKey: string; privateKey: string };
  subscriptions: Record<string, PushSubscription[]>;
}

const DATA_DIR = path.resolve(process.cwd(), '.data');
const PUSH_FILE = path.join(DATA_DIR, 'push-store.json');

let vapidKeys: { publicKey: string; privateKey: string } | null = null;
const subscriptionsByUserId = new Map<string, PushSubscription[]>();

function loadPushStore(): void {
  if (env.NODE_ENV === 'test') return;
  try {
    if (fs.existsSync(PUSH_FILE)) {
      const raw = fs.readFileSync(PUSH_FILE, 'utf8');
      if (raw.trim()) {
        const parsed = JSON.parse(raw) as Partial<PushStoreSnapshot>;
        if (parsed.vapidKeys?.publicKey && parsed.vapidKeys?.privateKey) {
          vapidKeys = parsed.vapidKeys;
        }
        if (parsed.subscriptions && typeof parsed.subscriptions === 'object') {
          for (const [uid, list] of Object.entries(parsed.subscriptions)) {
            if (Array.isArray(list)) {
              subscriptionsByUserId.set(uid, list);
            }
          }
        }
      }
    }
  } catch {
    // ignore corrupt push store
  }
}

function persistPushStore(): void {
  if (env.NODE_ENV === 'test' || !vapidKeys) return;
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const subscriptions: Record<string, PushSubscription[]> = {};
    for (const [uid, list] of subscriptionsByUserId.entries()) {
      if (list.length > 0) subscriptions[uid] = list;
    }
    const snapshot: PushStoreSnapshot = {
      vapidKeys,
      subscriptions,
    };
    fs.writeFileSync(PUSH_FILE, JSON.stringify(snapshot), 'utf8');
  } catch {
    // ignore disk errors
  }
}

function ensureVapidReady(): { publicKey: string; privateKey: string } {
  if (env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY) {
    vapidKeys = {
      publicKey: env.VAPID_PUBLIC_KEY.trim(),
      privateKey: env.VAPID_PRIVATE_KEY.trim(),
    };
  } else if (!vapidKeys) {
    vapidKeys = webPush.generateVAPIDKeys();
    persistPushStore();
  }
  webPush.setVapidDetails('mailto:support@chaos.habib.ninja', vapidKeys.publicKey, vapidKeys.privateKey);
  return vapidKeys;
}

loadPushStore();

export function getVapidPublicKey(): string {
  return ensureVapidReady().publicKey;
}

export function savePushSubscription(userId: string, sub: PushSubscription): void {
  if (!sub?.endpoint || !sub?.keys?.p256dh || !sub?.keys?.auth) return;
  const list = subscriptionsByUserId.get(userId) ?? [];
  const filtered = list.filter((s) => s.endpoint !== sub.endpoint);
  filtered.push(sub);
  subscriptionsByUserId.set(userId, filtered.slice(-5));
  persistPushStore();
}

export function removePushSubscription(userId: string, endpoint: string): void {
  const list = subscriptionsByUserId.get(userId);
  if (!list) return;
  const next = list.filter((s) => s.endpoint !== endpoint);
  if (next.length === 0) {
    subscriptionsByUserId.delete(userId);
  } else {
    subscriptionsByUserId.set(userId, next);
  }
  persistPushStore();
}

export interface ChaosPushPayload {
  title: string;
  body: string;
  url: string;
  tag?: string;
}

export async function sendPushToUser(
  userId: string,
  payload: ChaosPushPayload
): Promise<{ sent: number; failed: number }> {
  if (env.NODE_ENV === 'test') return { sent: 0, failed: 0 };
  const list = subscriptionsByUserId.get(userId);
  if (!list || list.length === 0) return { sent: 0, failed: 0 };

  ensureVapidReady();
  const bodyStr = JSON.stringify(payload);
  let sent = 0;
  let failed = 0;

  await Promise.all(
    list.map(async (sub) => {
      try {
        await webPush.sendNotification(sub, bodyStr);
        sent += 1;
      } catch (err: unknown) {
        failed += 1;
        const statusCode = (err as { statusCode?: number })?.statusCode;
        console.warn('[pushStore] sendNotification failed:', statusCode ?? err);
        if (statusCode === 401 || statusCode === 403 || statusCode === 404 || statusCode === 410) {
          removePushSubscription(userId, sub.endpoint);
        }
      }
    })
  );

  return { sent, failed };
}
