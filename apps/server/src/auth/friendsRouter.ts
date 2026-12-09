import { Router, type Request, type Response, type NextFunction } from 'express';
import type { Server } from 'socket.io';
import type { ClientToServerEvents, ServerToClientEvents } from '@chaos/shared';
import { verifyToken } from '../utils/crypto';
import {
  findUserById,
  findUserByUsernameOrEmail,
  usersByEmail,
  type AuthUserRecord,
} from './authRouter';
import {
  friendsMap,
  getOrCreateSet,
  incomingRequestsMap,
  persistSocialState,
  syncDeleteFriendRelationToDb,
  syncFriendStatusToDb,
  syncUserToDb,
} from './socialStore';
import { dismissRoomInvite, getActiveRoomInvites } from './invitesStore';
import {
  getVapidPublicKey,
  removeExpoPushToken,
  removePushSubscription,
  saveExpoPushToken,
  savePushSubscription,
  sendPushToUser,
} from './pushStore';

export interface PublicFriendSummary {
  id: string;
  username: string;
  displayName: string;
  avatarId: string;
  isOnline?: boolean;
}

/** userId -> Set of active socketIds across the website */
const onlineUserSockets = new Map<string, Set<string>>();
const socketToUserId = new Map<string, string>();
let friendsIo: Server<ClientToServerEvents, ServerToClientEvents> | null = null;

export function setFriendsSocketServer(
  io: Server<ClientToServerEvents, ServerToClientEvents>
): void {
  friendsIo = io;
}

export function registerUserSocket(userId: string, socketId: string): void {
  const prevUser = socketToUserId.get(socketId);
  if (prevUser && prevUser !== userId) {
    onlineUserSockets.get(prevUser)?.delete(socketId);
  }
  socketToUserId.set(socketId, userId);
  let set = onlineUserSockets.get(userId);
  if (!set) {
    set = new Set<string>();
    onlineUserSockets.set(userId, set);
  }
  set.add(socketId);
}

export function unregisterUserSocket(socketId: string): void {
  const userId = socketToUserId.get(socketId);
  if (!userId) return;
  socketToUserId.delete(socketId);
  const set = onlineUserSockets.get(userId);
  if (set) {
    set.delete(socketId);
    if (set.size === 0) onlineUserSockets.delete(userId);
  }
}

export function getUserSocketIds(userId: string): string[] {
  return Array.from(onlineUserSockets.get(userId) ?? []);
}

export function getUserIdBySocket(socketId: string): string | undefined {
  return socketToUserId.get(socketId);
}

export function isUserOnline(userId: string): boolean {
  return (onlineUserSockets.get(userId)?.size ?? 0) > 0;
}

function toSummary(u: AuthUserRecord): PublicFriendSummary {
  return {
    id: u.id,
    username: u.username,
    displayName: u.displayName,
    avatarId: u.avatarId,
    isOnline: isUserOnline(u.id),
  };
}

interface AuthedRequest extends Request {
  authUser?: AuthUserRecord;
}

function requireAuthUser(req: AuthedRequest, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;
  const token = authHeader?.startsWith('Bearer ') ? authHeader.slice(7) : null;
  if (!token) {
    res.status(401).json({ ok: false, error: 'Sign in to use Friends.' });
    return;
  }

  const payload = verifyToken<{
    type: string;
    userId?: string;
    email?: string;
    username?: string;
    displayName?: string;
    avatarId?: string;
  }>(token);

  if (!payload || payload.type !== 'user' || !payload.email || !payload.userId) {
    res.status(401).json({ ok: false, error: 'Registered account required for Friends.' });
    return;
  }

  const email = payload.email.toLowerCase();
  let record = usersByEmail.get(email);
  if (!record) {
    record = {
      id: payload.userId,
      email,
      username: payload.username || email.split('@')[0] || 'player',
      displayName: payload.displayName || payload.username || 'Player',
      avatarId: payload.avatarId || 'fox',
      passwordHash: '',
      role: 'user',
      gamesPlayed: 0,
      gamesWon: 0,
      totalScore: 0,
      createdAt: Date.now(),
    };
    usersByEmail.set(email, record);
    persistSocialState();
    syncUserToDb(record);
  }

  req.authUser = record;
  next();
}

export const friendsRouter = Router();

friendsRouter.get('/push/vapid-key', (_req, res) => {
  res.json({ ok: true, publicKey: getVapidPublicKey() });
});

friendsRouter.use(requireAuthUser);

friendsRouter.get('/', (req: AuthedRequest, res) => {
  const me = req.authUser!;
  const myFriends = Array.from(getOrCreateSet(friendsMap, me.id))
    .map((id) => findUserById(id))
    .filter((u): u is AuthUserRecord => Boolean(u))
    .map(toSummary);

  const incoming = Array.from(getOrCreateSet(incomingRequestsMap, me.id))
    .map((id) => findUserById(id))
    .filter((u): u is AuthUserRecord => Boolean(u))
    .map(toSummary);

  const outgoing: PublicFriendSummary[] = [];
  for (const [targetId, requesters] of incomingRequestsMap.entries()) {
    if (requesters.has(me.id)) {
      const target = findUserById(targetId);
      if (target) outgoing.push(toSummary(target));
    }
  }

  res.json({
    ok: true,
    friends: myFriends,
    incomingRequests: incoming,
    outgoingRequests: outgoing,
  });
});

friendsRouter.get('/search', (req: AuthedRequest, res) => {
  const me = req.authUser!;
  const q = String(req.query.q ?? '').trim().toLowerCase().replace(/^@/, '');
  if (q.length < 2) {
    res.json({ ok: true, results: [] });
    return;
  }

  const myFriends = getOrCreateSet(friendsMap, me.id);
  const myIncoming = getOrCreateSet(incomingRequestsMap, me.id);

  const results = Array.from(usersByEmail.values())
    .filter(
      (u) =>
        u.id !== me.id &&
        (u.username.toLowerCase().includes(q) ||
          u.displayName.toLowerCase().includes(q) ||
          u.email.toLowerCase().includes(q))
    )
    .slice(0, 12)
    .map((u) => {
      const targetIncoming = getOrCreateSet(incomingRequestsMap, u.id);
      const relation = myFriends.has(u.id)
        ? 'friend'
        : myIncoming.has(u.id)
        ? 'incoming'
        : targetIncoming.has(me.id)
        ? 'outgoing'
        : 'none';
      return { ...toSummary(u), relation };
    });

  res.json({ ok: true, results });
});

friendsRouter.post('/request', (req: AuthedRequest, res) => {
  const me = req.authUser!;
  const targetUserId = typeof req.body?.targetUserId === 'string' ? req.body.targetUserId : '';
  const query = typeof req.body?.query === 'string' ? req.body.query : '';

  const target = targetUserId ? findUserById(targetUserId) : findUserByUsernameOrEmail(query);
  if (!target) {
    res.status(404).json({ ok: false, error: 'Player not found. Make sure they signed in at least once.' });
    return;
  }
  if (target.id === me.id) {
    res.status(400).json({ ok: false, error: 'You cannot add yourself.' });
    return;
  }

  const myFriends = getOrCreateSet(friendsMap, me.id);
  if (myFriends.has(target.id)) {
    res.status(400).json({ ok: false, error: 'You are already friends.' });
    return;
  }

  // If they already sent us a request, accept it automatically
  const myIncoming = getOrCreateSet(incomingRequestsMap, me.id);
  if (myIncoming.has(target.id)) {
    myIncoming.delete(target.id);
    myFriends.add(target.id);
    getOrCreateSet(friendsMap, target.id).add(me.id);
    persistSocialState();
    syncFriendStatusToDb(target.id, me.id, 'accepted');
    res.json({ ok: true, status: 'accepted', friend: toSummary(target) });
    return;
  }

  getOrCreateSet(incomingRequestsMap, target.id).add(me.id);
  persistSocialState();
  syncFriendStatusToDb(me.id, target.id, 'pending');
  sendPushToUser(target.id, {
    title: 'New Friend Request',
    body: `${me.displayName} (@${me.username}) wants to be your friend on CHAOS!`,
    url: '/profile',
    tag: `friend-req-${me.id}`,
  });
  if (friendsIo) {
    const summary = toSummary(me);
    for (const sid of getUserSocketIds(target.id)) {
      friendsIo.to(sid).emit('friend:request:received', summary);
    }
  }
  res.json({ ok: true, status: 'sent', target: toSummary(target) });
});

friendsRouter.post('/accept', (req: AuthedRequest, res) => {
  const me = req.authUser!;
  const fromUserId = typeof req.body?.fromUserId === 'string' ? req.body.fromUserId : '';
  const myIncoming = getOrCreateSet(incomingRequestsMap, me.id);
  if (!myIncoming.has(fromUserId)) {
    res.status(404).json({ ok: false, error: 'Friend request not found.' });
    return;
  }
  myIncoming.delete(fromUserId);
  getOrCreateSet(friendsMap, me.id).add(fromUserId);
  getOrCreateSet(friendsMap, fromUserId).add(me.id);
  persistSocialState();
  syncFriendStatusToDb(fromUserId, me.id, 'accepted');
  sendPushToUser(fromUserId, {
    title: 'Friend Request Accepted',
    body: `${me.displayName} (@${me.username}) accepted your friend request!`,
    url: '/profile',
    tag: `friend-acc-${me.id}`,
  });
  if (friendsIo) {
    const summary = toSummary(me);
    for (const sid of getUserSocketIds(fromUserId)) {
      friendsIo.to(sid).emit('friend:request:accepted', summary);
    }
  }
  res.json({ ok: true });
});

friendsRouter.post('/decline', (req: AuthedRequest, res) => {
  const me = req.authUser!;
  const fromUserId = typeof req.body?.fromUserId === 'string' ? req.body.fromUserId : '';
  getOrCreateSet(incomingRequestsMap, me.id).delete(fromUserId);
  persistSocialState();
  syncDeleteFriendRelationToDb(fromUserId, me.id);
  res.json({ ok: true });
});

friendsRouter.delete('/:friendId', (req: AuthedRequest, res) => {
  const me = req.authUser!;
  const friendId = String(req.params.friendId ?? '');
  getOrCreateSet(friendsMap, me.id).delete(friendId);
  getOrCreateSet(friendsMap, friendId).delete(me.id);
  persistSocialState();
  syncDeleteFriendRelationToDb(me.id, friendId);
  res.json({ ok: true });
});

friendsRouter.get('/invites', (req: AuthedRequest, res) => {
  const me = req.authUser!;
  res.json({
    ok: true,
    invites: getActiveRoomInvites(me.id),
  });
});

friendsRouter.delete('/invites/:inviteId', (req: AuthedRequest, res) => {
  const me = req.authUser!;
  const inviteId = String(req.params.inviteId ?? '');
  dismissRoomInvite(me.id, inviteId);
  res.json({ ok: true });
});

friendsRouter.post('/push/subscribe', (req: AuthedRequest, res) => {
  const me = req.authUser!;
  const sub = req.body?.subscription;
  if (!sub || typeof sub.endpoint !== 'string') {
    res.status(400).json({ ok: false, error: 'Invalid push subscription.' });
    return;
  }
  savePushSubscription(me.id, sub);
  res.json({ ok: true });
});

friendsRouter.delete('/push/subscribe', (req: AuthedRequest, res) => {
  const me = req.authUser!;
  const endpoint = typeof req.body?.endpoint === 'string' ? req.body.endpoint : '';
  if (endpoint) removePushSubscription(me.id, endpoint);
  res.json({ ok: true });
});

friendsRouter.post('/push/expo/subscribe', (req: AuthedRequest, res) => {
  const me = req.authUser!;
  const token = typeof req.body?.token === 'string' ? req.body.token.trim() : '';
  if (!token) {
    res.status(400).json({ ok: false, error: 'Missing Expo push token.' });
    return;
  }
  saveExpoPushToken(me.id, token);
  res.json({ ok: true });
});

friendsRouter.delete('/push/expo/subscribe', (req: AuthedRequest, res) => {
  const me = req.authUser!;
  const token = typeof req.body?.token === 'string' ? req.body.token.trim() : '';
  if (token) removeExpoPushToken(me.id, token);
  res.json({ ok: true });
});

friendsRouter.post('/push/test', async (req: AuthedRequest, res) => {
  const me = req.authUser!;
  const result = await sendPushToUser(me.id, {
    title: 'CHAOS Notifications Active!',
    body: 'You will receive friend requests and room invites here.',
    url: '/profile',
    tag: 'chaos-test',
  });
  res.json({ ok: true, ...result });
});
