import crypto from 'node:crypto';
import { Router } from 'express';
import { authLoginSchema, authRegisterSchema, nicknameSchema } from '@chaos/shared';
import { hashPassword, signToken, verifyPassword, verifyToken } from '../utils/crypto';
import { createRateLimitMiddleware } from '../utils/rateLimit';
import { env } from '../config/env';
import {
  type AuthUserRecord,
  friendsMap,
  incomingRequestsMap,
  loadUserByEmailOrIdFromDb,
  persistSocialState,
  syncDeleteUserFromDb,
  syncUserToDb,
  usersByEmail,
} from './socialStore';

export { type AuthUserRecord, usersByEmail };

export interface VerifiedAuthPayload extends Record<string, unknown> {
  type?: string;
  userId?: string;
  guestId?: string;
  email?: string;
  username?: string;
  displayName?: string;
  nickname?: string;
  avatarId?: string;
  isGuest?: boolean;
}

export function isRegisteredUserToken(payload: VerifiedAuthPayload | null | undefined): boolean {
  if (!payload) return false;
  if (payload.type === 'guest' || payload.isGuest === true) return false;
  return payload.type === 'user' || (Boolean(payload.userId) && payload.isGuest === false);
}

export function isGuestToken(payload: VerifiedAuthPayload | null | undefined): boolean {
  if (!payload) return false;
  return payload.type === 'guest' || payload.isGuest === true;
}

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

function isUsernameTaken(username: string): boolean {
  const norm = username.trim().toLowerCase();
  for (const u of usersByEmail.values()) {
    if (u.username.toLowerCase() === norm) return true;
  }
  return false;
}

function signUserToken(record: AuthUserRecord): string {
  return signToken({
    type: 'user',
    userId: record.id,
    email: record.email,
    username: record.username,
    displayName: record.displayName,
    avatarId: record.avatarId,
    isGuest: false,
  });
}

async function resolveRegisteredUser(payload: VerifiedAuthPayload): Promise<AuthUserRecord | undefined> {
  const email = typeof payload.email === 'string' ? payload.email.toLowerCase() : undefined;
  const userId = typeof payload.userId === 'string' ? payload.userId : undefined;
  let record = (email ? usersByEmail.get(email) : undefined) ?? (userId ? findUserById(userId) : undefined);
  if (!record && (email || userId)) {
    record = await loadUserByEmailOrIdFromDb(email, userId);
  }
  return record;
}

const authRateLimit = createRateLimitMiddleware({
  maxRequests: 20,
  windowMs: 15 * 60 * 1000,
  message: 'Too many authentication attempts. Please try again later.',
});

export const authRouter = Router();

authRouter.post('/guest', authRateLimit, (req, res) => {
  const parsed = nicknameSchema.safeParse(req.body?.nickname ?? 'ChaosGuest');
  const nickname = parsed.success ? parsed.data : 'ChaosGuest';
  const avatarId = typeof req.body?.avatarId === 'string' ? req.body.avatarId : 'fox';
  const guestId = `guest-${crypto.randomUUID().slice(0, 8)}`;
  const token = signToken({
    type: 'guest',
    guestId,
    userId: guestId,
    nickname,
    avatarId,
    isGuest: true,
  });
  res.json({
    ok: true,
    user: { id: guestId, nickname, avatarId, isGuest: true },
    token,
  });
});

authRouter.post('/register', authRateLimit, (req, res) => {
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
  if (isUsernameTaken(parsed.data.username)) {
    res.status(409).json({ ok: false, error: 'That username is already taken.' });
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

authRouter.post('/login', authRateLimit, (req, res) => {
  const parsed = authLoginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ ok: false, error: 'Email and password are required.' });
    return;
  }
  const email = parsed.data.email.toLowerCase();
  const record = usersByEmail.get(email);
  if (!record || !record.passwordHash || !verifyPassword(parsed.data.password, record.passwordHash)) {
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

authRouter.post('/google', authRateLimit, async (req, res) => {
  const allowedAuds = (env.GOOGLE_CLIENT_ID || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  if (allowedAuds.length === 0) {
    res.status(503).json({ ok: false, error: 'Google Sign-In is not configured.' });
    return;
  }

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
      iss?: string;
      email?: string;
      email_verified?: string | boolean;
      name?: string;
      given_name?: string;
    };

    if (!payload.aud || !allowedAuds.includes(payload.aud)) {
      res.status(401).json({ ok: false, error: 'Google token audience mismatch.' });
      return;
    }
    if (
      payload.iss &&
      payload.iss !== 'accounts.google.com' &&
      payload.iss !== 'https://accounts.google.com'
    ) {
      res.status(401).json({ ok: false, error: 'Invalid Google token issuer.' });
      return;
    }

    const emailVerified =
      payload.email_verified === true || payload.email_verified === 'true';
    if (!payload.email || !emailVerified) {
      res.status(401).json({ ok: false, error: 'Google email is not verified.' });
      return;
    }

    const email = payload.email.toLowerCase();
    let record = usersByEmail.get(email) ?? (await loadUserByEmailOrIdFromDb(email));

    if (!record) {
      const baseName = (payload.given_name || payload.name || email.split('@')[0] || 'player')
        .replace(/[^a-zA-Z0-9_-]/g, '')
        .slice(0, 16) || 'player';
      const displayName = (payload.name || baseName).slice(0, 24);
      let username = `${baseName}_${crypto.createHash('sha256').update(email).digest('hex').slice(0, 4)}`;
      let suffix = 1;
      while (isUsernameTaken(username)) {
        username = `${baseName.slice(0, 12)}${suffix++}`;
      }
      record = {
        id: deterministicUserId(email),
        email,
        username,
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

authRouter.post('/supabase', authRateLimit, async (req, res) => {
  const accessToken =
    typeof req.body?.accessToken === 'string' ? req.body.accessToken.trim() : '';
  if (!accessToken) {
    res.status(400).json({ ok: false, error: 'Missing Supabase access token.' });
    return;
  }
  const sbUrl = env.SUPABASE_URL?.trim();
  const sbKey = env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!sbUrl || !sbKey) {
    res.status(503).json({ ok: false, error: 'Supabase Auth is not configured.' });
    return;
  }

  try {
    const sbBase = sbUrl.replace(/\/+$/, '');
    const sbRes = await fetch(`${sbBase}/auth/v1/user`, {
      method: 'GET',
      headers: {
        apikey: sbKey,
        Authorization: `Bearer ${accessToken}`,
      },
    });
    if (!sbRes.ok) {
      res.status(401).json({ ok: false, error: 'Invalid or expired Supabase session.' });
      return;
    }

    const sbUser = (await sbRes.json()) as {
      email?: string;
      user_metadata?: { full_name?: string; name?: string };
    };
    const email = (sbUser.email || '').trim().toLowerCase();
    if (!email) {
      res.status(401).json({ ok: false, error: 'Supabase account has no email.' });
      return;
    }

    const displayHint =
      sbUser.user_metadata?.full_name ||
      sbUser.user_metadata?.name ||
      email.split('@')[0] ||
      'player';

    let record = usersByEmail.get(email) ?? (await loadUserByEmailOrIdFromDb(email));
    if (!record) {
      const base =
        displayHint
          .toLowerCase()
          .replace(/[^a-z0-9_-]/g, '')
          .slice(0, 14) || 'player';
      let username = base;
      let suffix = 1;
      while (isUsernameTaken(username)) {
        username = `${base}${suffix++}`;
      }
      record = {
        id: deterministicUserId(email),
        email,
        username,
        displayName: displayHint.slice(0, 24),
        avatarId: 'fox',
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
    res.status(500).json({ ok: false, error: 'Failed to verify Supabase login.' });
  }
});

authRouter.get('/me', async (req, res) => {
  try {
    const authHeader = req.headers.authorization;
    const token = authHeader?.startsWith('Bearer ') ? authHeader.slice(7) : null;
    if (!token) {
      res.status(401).json({ ok: false, error: 'Not authenticated' });
      return;
    }
    const payload = verifyToken<VerifiedAuthPayload>(token);
    if (!payload) {
      res.status(401).json({ ok: false, error: 'Invalid session token' });
      return;
    }
    if (isGuestToken(payload)) {
      res.json({
        ok: true,
        user: {
          id: payload.guestId ?? payload.userId,
          nickname: payload.nickname ?? 'Guest',
          avatarId: payload.avatarId ?? 'fox',
          isGuest: true,
        },
      });
      return;
    }
    if (!isRegisteredUserToken(payload)) {
      res.status(401).json({ ok: false, error: 'Invalid session token' });
      return;
    }
    const record = await resolveRegisteredUser(payload);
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
  } catch {
    res.status(500).json({ ok: false, error: 'Failed to load profile.' });
  }
});

authRouter.patch('/profile', async (req, res) => {
  try {
    const authHeader = req.headers.authorization;
    const token = authHeader?.startsWith('Bearer ') ? authHeader.slice(7) : null;
    if (!token) {
      res.status(401).json({ ok: false, error: 'Not authenticated' });
      return;
    }
    const payload = verifyToken<VerifiedAuthPayload>(token);
    if (!isRegisteredUserToken(payload) || !payload?.userId) {
      res.status(401).json({ ok: false, error: 'Invalid session token' });
      return;
    }

    const record = await resolveRegisteredUser(payload);
    if (!record) {
      res.status(404).json({ ok: false, error: 'Account not found.' });
      return;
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
  } catch {
    res.status(500).json({ ok: false, error: 'Failed to update profile.' });
  }
});

authRouter.delete('/account', async (req, res) => {
  try {
    const authHeader = req.headers.authorization;
    const token = authHeader?.startsWith('Bearer ') ? authHeader.slice(7) : null;
    if (!token) {
      res.status(401).json({ ok: false, error: 'Not authenticated' });
      return;
    }
    const payload = verifyToken<VerifiedAuthPayload>(token);
    if (!isRegisteredUserToken(payload) || !payload?.userId) {
      res.status(401).json({ ok: false, error: 'Invalid session token' });
      return;
    }

    const record = await resolveRegisteredUser(payload);
    const email = (record?.email ?? payload.email ?? '').toLowerCase();
    const userId = record?.id ?? payload.userId;

    if (email) usersByEmail.delete(email);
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
  } catch {
    res.status(500).json({ ok: false, error: 'Failed to delete account.' });
  }
});
