import crypto from 'node:crypto';
import { Router } from 'express';
import { authLoginSchema, authRegisterSchema, nicknameSchema } from '@chaos/shared';
import { hashPassword, signToken, verifyPassword, verifyToken } from '../utils/crypto';
import { env } from '../config/env';
import {
  type AuthUserRecord,
  friendsMap,
  incomingRequestsMap,
  persistSocialState,
  syncDeleteUserFromDb,
  syncUserToDb,
  usersByEmail,
} from './socialStore';

export { type AuthUserRecord, usersByEmail };

function deterministicUserId(email: string): string {
  return `usr-${crypto.createHash('sha256').update(email.toLowerCase()).digest('hex').slice(0, 12)}`;
}

export function findUserById(userId: string): AuthUserRecord | undefined {
  for (const u of usersByEmail.values()) {
    if (u.id === userId) return u;
  }
  return undefined;
}

export function findUserByUsernameOrEmail(query: string): AuthUserRecord | undefined {
  const clean = query.trim().toLowerCase().replace(/^@/, '');
  if (!clean) return undefined;
  const byEmail = usersByEmail.get(clean);
  if (byEmail) return byEmail;
  for (const u of usersByEmail.values()) {
    if (u.username.toLowerCase() === clean) return u;
  }
  return undefined;
}

function signUserToken(record: AuthUserRecord): string {
  return signToken({
    type: 'user',
    userId: record.id,
    email: record.email,
    username: record.username,
    displayName: record.displayName,
    avatarId: record.avatarId,
  });
}

export const authRouter = Router();

authRouter.post('/guest', (req, res) => {
  const parsed = nicknameSchema.safeParse(req.body?.nickname ?? 'ChaosGuest');
  const nickname = parsed.success ? parsed.data : 'ChaosGuest';
  const avatarId = typeof req.body?.avatarId === 'string' ? req.body.avatarId : 'fox';
  const guestId = `guest-${crypto.randomUUID().slice(0, 8)}`;
  const token = signToken({ type: 'guest', guestId, nickname, avatarId });
  res.json({
    ok: true,
    user: { id: guestId, nickname, avatarId, isGuest: true },
    token,
  });
});

authRouter.post('/register', (req, res) => {
  const parsed = authRegisterSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ ok: false, error: parsed.error.issues[0]?.message ?? 'Invalid input' });
    return;
  }
  const email = parsed.data.email.toLowerCase();
  if (usersByEmail.has(email)) {
    res.status(409).json({ ok: false, error: 'An account with that email already exists.' });
    return;
  }

  const record: AuthUserRecord = {
    id: deterministicUserId(email),
    email,
    username: parsed.data.username,
    displayName: parsed.data.displayName,
    avatarId: 'fox',
    passwordHash: hashPassword(parsed.data.password),
    role: 'user',
    gamesPlayed: 0,
    gamesWon: 0,
    totalScore: 0,
    createdAt: Date.now(),
  };
  usersByEmail.set(email, record);
  persistSocialState();
  syncUserToDb(record);

  const token = signUserToken(record);
  res.status(201).json({
    ok: true,
    user: {
      id: record.id,
      email: record.email,
      username: record.username,
      displayName: record.displayName,
      avatarId: record.avatarId,
      isGuest: false,
    },
    token,
  });
});

authRouter.post('/login', (req, res) => {
  const parsed = authLoginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ ok: false, error: 'Email and password are required.' });
    return;
  }
  const email = parsed.data.email.toLowerCase();
  const record = usersByEmail.get(email);
  if (!record || !verifyPassword(parsed.data.password, record.passwordHash)) {
    res.status(401).json({ ok: false, error: 'Invalid email or password.' });
    return;
  }
  const token = signUserToken(record);
  res.json({
    ok: true,
    user: {
      id: record.id,
      email: record.email,
      username: record.username,
      displayName: record.displayName,
      avatarId: record.avatarId,
      isGuest: false,
      gamesPlayed: record.gamesPlayed,
      gamesWon: record.gamesWon,
      totalScore: record.totalScore,
    },
    token,
  });
});

authRouter.post('/google', async (req, res) => {
  const credential = typeof req.body?.credential === 'string' ? req.body.credential.trim() : '';
  if (!credential) {
    res.status(400).json({ ok: false, error: 'Missing Google credential.' });
    return;
  }

  try {
    const verifyRes = await fetch(
      `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(credential)}`
    );
    if (!verifyRes.ok) {
      res.status(401).json({ ok: false, error: 'Invalid Google token.' });
      return;
    }

    const payload = (await verifyRes.json()) as {
      aud?: string;
      email?: string;
      email_verified?: string | boolean;
      name?: string;
      given_name?: string;
    };

    if (env.GOOGLE_CLIENT_ID && payload.aud !== env.GOOGLE_CLIENT_ID) {
      res.status(401).json({ ok: false, error: 'Google token audience mismatch.' });
      return;
    }

    const emailVerified =
      payload.email_verified === true || payload.email_verified === 'true';
    if (!payload.email || !emailVerified) {
      res.status(401).json({ ok: false, error: 'Google email is not verified.' });
      return;
    }

    const email = payload.email.toLowerCase();
    let record = usersByEmail.get(email);

    if (!record) {
      const baseName = (payload.given_name || payload.name || email.split('@')[0] || 'player')
        .replace(/[^a-zA-Z0-9_-]/g, '')
        .slice(0, 16) || 'player';
      const displayName = (payload.name || baseName).slice(0, 24);
      record = {
        id: deterministicUserId(email),
        email,
        username: `${baseName}_${crypto.createHash('sha256').update(email).digest('hex').slice(0, 4)}`,
        displayName,
        avatarId: 'fox',
        passwordHash: hashPassword(crypto.randomUUID()),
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

    const token = signUserToken(record);
    res.json({
      ok: true,
      user: {
        id: record.id,
        email: record.email,
        username: record.username,
        displayName: record.displayName,
        avatarId: record.avatarId,
        isGuest: false,
        gamesPlayed: record.gamesPlayed,
        gamesWon: record.gamesWon,
        totalScore: record.totalScore,
      },
      token,
    });
  } catch {
    res.status(500).json({ ok: false, error: 'Failed to verify Google login.' });
  }
});

authRouter.get('/me', (req, res) => {
  const authHeader = req.headers.authorization;
  const token = authHeader?.startsWith('Bearer ') ? authHeader.slice(7) : null;
  if (!token) {
    res.status(401).json({ ok: false, error: 'Not authenticated' });
    return;
  }
  const payload = verifyToken<{
    type: string;
    userId?: string;
    email?: string;
    username?: string;
    displayName?: string;
    guestId?: string;
    nickname?: string;
    avatarId?: string;
  }>(token);
  if (!payload) {
    res.status(401).json({ ok: false, error: 'Invalid session token' });
    return;
  }
  if (payload.type === 'guest') {
    res.json({
      ok: true,
      user: {
        id: payload.guestId,
        nickname: payload.nickname,
        avatarId: payload.avatarId ?? 'fox',
        isGuest: true,
      },
    });
    return;
  }
  const email = payload.email?.toLowerCase();
  let record = email ? usersByEmail.get(email) : undefined;
  if (!record && email && payload.userId) {
    // Restore user session seamlessly if Render restarted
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
  if (!record) {
    res.status(404).json({ ok: false, error: 'User not found' });
    return;
  }
  res.json({
    ok: true,
    user: {
      id: record.id,
      email: record.email,
      username: record.username,
      displayName: record.displayName,
      avatarId: record.avatarId,
      isGuest: false,
      gamesPlayed: record.gamesPlayed,
      gamesWon: record.gamesWon,
      totalScore: record.totalScore,
    },
  });
});

authRouter.patch('/profile', (req, res) => {
  const authHeader = req.headers.authorization;
  const token = authHeader?.startsWith('Bearer ') ? authHeader.slice(7) : null;
  if (!token) {
    res.status(401).json({ ok: false, error: 'Not authenticated' });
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
    res.status(401).json({ ok: false, error: 'Invalid session token' });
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

  if (typeof req.body?.displayName === 'string') {
    const parsedName = nicknameSchema.safeParse(req.body.displayName);
    if (!parsedName.success) {
      res.status(400).json({ ok: false, error: parsedName.error.issues[0]?.message ?? 'Invalid name.' });
      return;
    }
    record.displayName = parsedName.data;
  }

  if (typeof req.body?.avatarId === 'string' && req.body.avatarId.trim()) {
    record.avatarId = req.body.avatarId.trim().slice(0, 32);
  }

  persistSocialState();
  syncUserToDb(record);

  const freshToken = signUserToken(record);
  res.json({
    ok: true,
    user: {
      id: record.id,
      email: record.email,
      username: record.username,
      displayName: record.displayName,
      avatarId: record.avatarId,
      isGuest: false,
      gamesPlayed: record.gamesPlayed,
      gamesWon: record.gamesWon,
      totalScore: record.totalScore,
    },
    token: freshToken,
  });
});

authRouter.delete('/account', (req, res) => {
  const authHeader = req.headers.authorization;
  const token = authHeader?.startsWith('Bearer ') ? authHeader.slice(7) : null;
  if (!token) {
    res.status(401).json({ ok: false, error: 'Not authenticated' });
    return;
  }
  const payload = verifyToken<{
    type: string;
    userId?: string;
    email?: string;
  }>(token);
  if (!payload || payload.type !== 'user' || !payload.email || !payload.userId) {
    res.status(401).json({ ok: false, error: 'Invalid session token' });
    return;
  }

  const email = payload.email.toLowerCase();
  const userId = payload.userId;

  usersByEmail.delete(email);
  friendsMap.delete(userId);
  for (const set of friendsMap.values()) {
    set.delete(userId);
  }
  incomingRequestsMap.delete(userId);
  for (const set of incomingRequestsMap.values()) {
    set.delete(userId);
  }

  persistSocialState();
  syncDeleteUserFromDb(userId, email);

  res.json({ ok: true });
});
