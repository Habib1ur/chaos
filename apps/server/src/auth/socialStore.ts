import fs from 'node:fs';
import path from 'node:path';
import { env } from '../config/env';
import { prisma } from '../db/prisma';

export interface AuthUserRecord {
  id: string;
  email: string;
  username: string;
  displayName: string;
  avatarId: string;
  passwordHash: string;
  role: 'user' | 'admin';
  gamesPlayed: number;
  gamesWon: number;
  totalScore: number;
  createdAt: number;
}

interface PersistedSocialSnapshot {
  users: AuthUserRecord[];
  friends: Record<string, string[]>;
  incomingRequests: Record<string, string[]>;
}

const DATA_DIR = path.resolve(process.cwd(), '.data');
const STORE_FILE = path.join(DATA_DIR, 'social-store.json');

export const usersByEmail = new Map<string, AuthUserRecord>();
/** userId -> Set of friend userIds */
export const friendsMap = new Map<string, Set<string>>();
/** targetUserId -> Set of requester userIds */
export const incomingRequestsMap = new Map<string, Set<string>>();

export function getOrCreateSet(map: Map<string, Set<string>>, key: string): Set<string> {
  let set = map.get(key);
  if (!set) {
    set = new Set<string>();
    map.set(key, set);
  }
  return set;
}

function loadFromDisk(): void {
  if (env.NODE_ENV === 'test') return;
  try {
    if (!fs.existsSync(STORE_FILE)) return;
    const raw = fs.readFileSync(STORE_FILE, 'utf8');
    if (!raw.trim()) return;
    const parsed = JSON.parse(raw) as Partial<PersistedSocialSnapshot>;

    if (Array.isArray(parsed.users)) {
      for (const u of parsed.users) {
        if (u && typeof u.email === 'string' && typeof u.id === 'string') {
          usersByEmail.set(u.email.toLowerCase(), u);
        }
      }
    }

    if (parsed.friends && typeof parsed.friends === 'object') {
      for (const [uid, list] of Object.entries(parsed.friends)) {
        if (Array.isArray(list)) {
          const set = getOrCreateSet(friendsMap, uid);
          for (const fid of list) {
            if (typeof fid === 'string') set.add(fid);
          }
        }
      }
    }

    if (parsed.incomingRequests && typeof parsed.incomingRequests === 'object') {
      for (const [targetId, list] of Object.entries(parsed.incomingRequests)) {
        if (Array.isArray(list)) {
          const set = getOrCreateSet(incomingRequestsMap, targetId);
          for (const reqId of list) {
            if (typeof reqId === 'string') set.add(reqId);
          }
        }
      }
    }
  } catch (err) {
    console.warn('[socialStore] Failed to load social-store.json:', err);
  }
}

export function persistSocialState(): void {
  if (env.NODE_ENV === 'test') return;
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const friends: Record<string, string[]> = {};
    for (const [uid, set] of friendsMap.entries()) {
      if (set.size > 0) friends[uid] = Array.from(set);
    }
    const incomingRequests: Record<string, string[]> = {};
    for (const [targetId, set] of incomingRequestsMap.entries()) {
      if (set.size > 0) incomingRequests[targetId] = Array.from(set);
    }
    const snapshot: PersistedSocialSnapshot = {
      users: Array.from(usersByEmail.values()),
      friends,
      incomingRequests,
    };
    fs.writeFileSync(STORE_FILE, JSON.stringify(snapshot), 'utf8');
  } catch (err) {
    console.warn('[socialStore] Failed to persist social-store.json:', err);
  }
}

// Load disk snapshot immediately on module import
loadFromDisk();

let dbInitialized = false;

export async function initSocialStoreFromDb(): Promise<void> {
  if (dbInitialized || !prisma || env.NODE_ENV === 'test') return;
  dbInitialized = true;
  try {
    const dbUsers = await prisma.user.findMany({
      include: { profile: true },
    });
    for (const u of dbUsers) {
      const email = u.email.toLowerCase();
      if (!usersByEmail.has(email)) {
        usersByEmail.set(email, {
          id: u.id,
          email,
          username: u.username,
          displayName: u.profile?.displayName ?? u.username,
          avatarId: u.profile?.avatarId ?? 'fox',
          passwordHash: u.passwordHash,
          role: u.role === 'admin' ? 'admin' : 'user',
          gamesPlayed: u.profile?.gamesPlayed ?? 0,
          gamesWon: u.profile?.gamesWon ?? 0,
          totalScore: u.profile?.totalScore ?? 0,
          createdAt: u.createdAt.getTime(),
        });
      }
    }

    const dbFriends = await prisma.friend.findMany();
    for (const f of dbFriends) {
      if (f.status === 'accepted') {
        getOrCreateSet(friendsMap, f.requesterId).add(f.addresseeId);
        getOrCreateSet(friendsMap, f.addresseeId).add(f.requesterId);
      } else if (f.status === 'pending') {
        getOrCreateSet(incomingRequestsMap, f.addresseeId).add(f.requesterId);
      }
    }

    persistSocialState();
  } catch (err) {
    console.warn('[socialStore] PostgreSQL sync unavailable, using disk/memory store:', err);
  }
}

function findCachedUserById(userId: string): AuthUserRecord | undefined {
  for (const u of usersByEmail.values()) {
    if (u.id === userId) return u;
  }
  return undefined;
}

export async function loadUserByEmailOrIdFromDb(
  email?: string,
  userId?: string
): Promise<AuthUserRecord | undefined> {
  if (!prisma || env.NODE_ENV === 'test') return undefined;
  const conditions: Array<{ email?: string; id?: string }> = [];
  if (email) conditions.push({ email: email.toLowerCase() });
  if (userId) conditions.push({ id: userId });
  if (conditions.length === 0) return undefined;

  try {
    const dbUser = await prisma.user.findFirst({
      where: { OR: conditions },
      include: { profile: true },
    });
    if (!dbUser) return undefined;
    const normalizedEmail = dbUser.email.toLowerCase();
    const record: AuthUserRecord = {
      id: dbUser.id,
      email: normalizedEmail,
      username: dbUser.username,
      displayName: dbUser.profile?.displayName ?? dbUser.username,
      avatarId: dbUser.profile?.avatarId ?? 'fox',
      passwordHash: dbUser.passwordHash,
      role: dbUser.role === 'admin' ? 'admin' : 'user',
      gamesPlayed: dbUser.profile?.gamesPlayed ?? 0,
      gamesWon: dbUser.profile?.gamesWon ?? 0,
      totalScore: dbUser.profile?.totalScore ?? 0,
      createdAt: dbUser.createdAt.getTime(),
    };
    usersByEmail.set(normalizedEmail, record);
    return record;
  } catch (err) {
    console.warn('[socialStore] Failed to load user from DB:', err);
    return undefined;
  }
}

async function ensureUserInDb(record: AuthUserRecord): Promise<void> {
  if (!prisma || env.NODE_ENV === 'test') return;
  try {
    await prisma.user.upsert({
      where: { email: record.email },
      update: {
        username: record.username,
        ...(record.passwordHash ? { passwordHash: record.passwordHash } : {}),
        profile: {
          upsert: {
            create: {
              displayName: record.displayName,
              avatarId: record.avatarId,
              gamesPlayed: record.gamesPlayed,
              gamesWon: record.gamesWon,
              totalScore: record.totalScore,
            },
            update: {
              displayName: record.displayName,
              avatarId: record.avatarId,
              gamesPlayed: record.gamesPlayed,
              gamesWon: record.gamesWon,
              totalScore: record.totalScore,
            },
          },
        },
      },
      create: {
        id: record.id,
        email: record.email,
        username: record.username,
        passwordHash: record.passwordHash,
        role: record.role,
        profile: {
          create: {
            displayName: record.displayName,
            avatarId: record.avatarId,
            gamesPlayed: record.gamesPlayed,
            gamesWon: record.gamesWon,
            totalScore: record.totalScore,
          },
        },
      },
    });
  } catch (err) {
    console.warn('[socialStore] Failed to sync user to DB:', err);
  }
}

export function syncUserToDb(record: AuthUserRecord): void {
  if (!prisma || env.NODE_ENV === 'test') return;
  void ensureUserInDb(record);
}

export function syncFriendStatusToDb(
  requesterId: string,
  addresseeId: string,
  status: 'pending' | 'accepted'
): void {
  if (!prisma || env.NODE_ENV === 'test') return;
  void (async () => {
    try {
      const requester = findCachedUserById(requesterId);
      const addressee = findCachedUserById(addresseeId);
      if (requester) await ensureUserInDb(requester);
      if (addressee) await ensureUserInDb(addressee);

      await prisma.friend.upsert({
        where: {
          requesterId_addresseeId: { requesterId, addresseeId },
        },
        update: { status },
        create: { requesterId, addresseeId, status },
      });
    } catch (err) {
      console.warn('[socialStore] Failed to sync friend status to DB:', err);
    }
  })();
}

export function syncDeleteFriendRelationToDb(userA: string, userB: string): void {
  if (!prisma || env.NODE_ENV === 'test') return;
  void (async () => {
    try {
      await prisma.friend.deleteMany({
        where: {
          OR: [
            { requesterId: userA, addresseeId: userB },
            { requesterId: userB, addresseeId: userA },
          ],
        },
      });
    } catch (err) {
      console.warn('[socialStore] Failed to delete friend relation from DB:', err);
    }
  })();
}

export function syncDeleteUserFromDb(userId: string, email: string): void {
  if (!prisma || env.NODE_ENV === 'test') return;
  void (async () => {
    try {
      await prisma.user.deleteMany({
        where: {
          OR: [{ id: userId }, { email: email.toLowerCase() }],
        },
      });
    } catch (err) {
      console.warn('[socialStore] Failed to delete user from DB:', err);
    }
  })();
}
