import fs from 'node:fs';
import path from 'node:path';
import webPush, { type PushSubscription } from 'web-push';
import { env } from '../config/env';

interface PushStoreSnapshot {
  vapidKeys: { publicKey: string; privateKey: string };
  subscriptions: Record<string, PushSubscription[]>;
  expoTokens?: Record<string, string[]>;
}

const DATA_DIR = path.resolve(process.cwd(), '.data');
const PUSH_FILE = path.join(DATA_DIR, 'push-store.json');

let vapidKeys: { publicKey: string; privateKey: string } | null = null;
const subscriptionsByUserId = new Map<string, PushSubscription[]>();
const expoTokensByUserId = new Map<string, string[]>();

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
        if (parsed.expoTokens && typeof parsed.expoTokens === 'object') {
          for (const [uid, list] of Object.entries(parsed.expoTokens)) {
            if (Array.isArray(list)) {
              expoTokensByUserId.set(
                uid,
                list.filter((t): t is string => typeof t === 'string' && t.length > 0)
              );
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
    const expoTokens: Record<string, string[]> = {};
    for (const [uid, list] of expoTokensByUserId.entries()) {
      if (list.length > 0) expoTokens[uid] = list;
    }
    const snapshot: PushStoreSnapshot = {
      vapidKeys: vapidKeys ?? ensureVapidReady(),
      subscriptions,
      expoTokens,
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

const ALLOWED_WEB_PUSH_SUFFIXES = [
  '.googleapis.com',
  '.mozilla.com',
  '.push.apple.com',
  '.notify.windows.com',
  '.push.samsungosp.com',
];

function isValidWebPushEndpoint(raw: string): boolean {
  try {
    const u = new URL(raw);
    if (u.protocol !== 'https:') return false;
    const host = u.hostname.toLowerCase();
    if (!host || host === 'localhost' || /^\d+\.\d+\.\d+\.\d+$/.test(host) || host.includes(':')) {
      return false;
    }
    return ALLOWED_WEB_PUSH_SUFFIXES.some((suffix) => host.endsWith(suffix));
  } catch {
    return false;
  }
}

export function savePushSubscription(userId: string, sub: PushSubscription): void {
  if (!sub?.endpoint || !sub?.keys?.p256dh || !sub?.keys?.auth) return;
  if (!isValidWebPushEndpoint(sub.endpoint)) return;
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

export function saveExpoPushToken(userId: string, token: string): void {
  const clean = token.trim();
  if (!clean.startsWith('ExponentPushToken[') && !clean.startsWith('ExpoPushToken[')) {
    return;
  }
  const list = expoTokensByUserId.get(userId) ?? [];
  const next = list.filter((t) => t !== clean);
  next.push(clean);
  expoTokensByUserId.set(userId, next.slice(-5));
  persistPushStore();
}

export function removeExpoPushToken(userId: string, token: string): void {
  const list = expoTokensByUserId.get(userId);
  if (!list) return;
  const next = list.filter((t) => t !== token.trim());
  if (next.length === 0) {
    expoTokensByUserId.delete(userId);
  } else {
    expoTokensByUserId.set(userId, next);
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
  const list = subscriptionsByUserId.get(userId) ?? [];
  const expoList = expoTokensByUserId.get(userId) ?? [];
  if (list.length === 0 && expoList.length === 0) return { sent: 0, failed: 0 };

  let sent = 0;
  let failed = 0;

  if (list.length > 0) {
    ensureVapidReady();
    const bodyStr = JSON.stringify(payload);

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
  }

  if (expoList.length > 0) {
    try {
      const messages = expoList.map((to) => ({
        to,
        sound: 'default',
        title: payload.title,
        body: payload.body,
        data: { url: payload.url, tag: payload.tag },
        channelId: 'chaos-invites',
      }));
      const expoRes = await fetch('https://exp.host/--/api/v2/push/send', {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(messages),
      });
      if (expoRes.ok) {
        const json = (await expoRes.json()) as {
          data?: Array<{ status?: string; details?: { error?: string } }>;
        };
        const tickets = json.data ?? [];
        tickets.forEach((ticket, idx) => {
          if (ticket.status === 'ok') {
            sent += 1;
          } else {
            failed += 1;
            if (ticket.details?.error === 'DeviceNotRegistered' && expoList[idx]) {
              removeExpoPushToken(userId, expoList[idx]);
            }
          }
        });
      } else {
        failed += expoList.length;
      }
    } catch (err) {
      failed += expoList.length;
      console.warn('[pushStore] Expo push send failed:', err);
    }
  }

  return { sent, failed };
}
