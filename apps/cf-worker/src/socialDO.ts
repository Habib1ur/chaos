import { DurableObject } from 'cloudflare:workers';
import type { RoomInvitePayload } from '@chaos/shared';
import {
  deterministicUserId,
  hashPassword,
  signToken,
  verifyPassword,
  verifyToken,
} from './crypto';
import { SupabaseClient } from './supabase';
import {
  getSessionSecret,
  toPublicUser,
  type AuthUserRecord,
  type Env,
  type FriendSummary,
  type PublicRoomSummary,
} from './types';

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

/**
 * Global Durable Object managing accounts, friendships, pending room invites,
 * Expo push tokens, and open public rooms directory.
 *
 * When SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY are set, all Users, UserProfiles,
 * and Friends read/write directly against the SAME Supabase PostgreSQL database
 * used by Render (Prisma) so accounts & friends stay 100% synced!
 * Falls back gracefully to SQLite DO storage if Supabase is not set or paused.
 */
export class SocialDurableObject extends DurableObject<Env> {
  private readonly publicRooms = new Map<string, PublicRoomSummary>();

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.initSchema();
  }

  private get sb(): SupabaseClient | null {
    return SupabaseClient.fromEnv(this.env);
  }

  private initSchema(): void {
    const sql = this.ctx.storage.sql;
    sql.exec(`
      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        email TEXT UNIQUE NOT NULL,
        username TEXT UNIQUE NOT NULL,
        display_name TEXT NOT NULL,
        avatar_id TEXT NOT NULL,
        password_hash TEXT NOT NULL,
        games_played INTEGER NOT NULL DEFAULT 0,
        games_won INTEGER NOT NULL DEFAULT 0,
        total_score INTEGER NOT NULL DEFAULT 0,
        created_at INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS friends (
        user_a TEXT NOT NULL,
        user_b TEXT NOT NULL,
        status TEXT NOT NULL,
        PRIMARY KEY (user_a, user_b)
      );
      CREATE TABLE IF NOT EXISTS invites (
        id TEXT PRIMARY KEY,
        target_user_id TEXT NOT NULL,
        payload_json TEXT NOT NULL,
        created_at INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS expo_tokens (
        user_id TEXT NOT NULL,
        token TEXT NOT NULL,
        PRIMARY KEY (user_id, token)
      );
      CREATE TABLE IF NOT EXISTS sfu_quota (
        month TEXT PRIMARY KEY,
        sessions INTEGER NOT NULL DEFAULT 0,
        track_pulls INTEGER NOT NULL DEFAULT 0
      );
    `);
  }

  private getLocalUserById(id: string): AuthUserRecord | null {
    const rows = this.ctx.storage.sql
      .exec(`SELECT * FROM users WHERE id = ? LIMIT 1`, id)
      .toArray();
    const r = rows[0] as Record<string, unknown> | undefined;
    return r ? this.rowToUser(r) : null;
  }

  private getLocalUserByEmail(email: string): AuthUserRecord | null {
    const rows = this.ctx.storage.sql
      .exec(`SELECT * FROM users WHERE lower(email) = ? LIMIT 1`, email.trim().toLowerCase())
      .toArray();
    const r = rows[0] as Record<string, unknown> | undefined;
    return r ? this.rowToUser(r) : null;
  }

  private getLocalUserByUsernameOrEmail(q: string): AuthUserRecord | null {
    const norm = q.trim().toLowerCase().replace(/^@/, '');
    const rows = this.ctx.storage.sql
      .exec(
        `SELECT * FROM users WHERE lower(email) = ? OR lower(username) = ? LIMIT 1`,
        norm,
        norm
      )
      .toArray();
    const r = rows[0] as Record<string, unknown> | undefined;
    return r ? this.rowToUser(r) : null;
  }

  private async findUserById(id: string): Promise<AuthUserRecord | null> {
    if (this.sb) {
      const remote = await this.sb.getUserById(id);
      if (remote) return remote;
    }
    return this.getLocalUserById(id);
  }

  private async findUserByEmail(email: string): Promise<AuthUserRecord | null> {
    if (this.sb) {
      const remote = await this.sb.getUserByEmail(email);
      if (remote) return remote;
    }
    return this.getLocalUserByEmail(email);
  }

  private async findUserByUsernameOrEmail(q: string): Promise<AuthUserRecord | null> {
    if (this.sb) {
      const remote = await this.sb.getUserByUsernameOrEmail(q);
      if (remote) return remote;
    }
    return this.getLocalUserByUsernameOrEmail(q);
  }

  private rowToUser(r: Record<string, unknown>): AuthUserRecord {
    return {
      id: String(r.id),
      email: String(r.email),
      username: String(r.username),
      displayName: String(r.display_name),
      avatarId: String(r.avatar_id),
      passwordHash: String(r.password_hash),
      gamesPlayed: Number(r.games_played ?? 0),
      gamesWon: Number(r.games_won ?? 0),
      totalScore: Number(r.total_score ?? 0),
      createdAt: Number(r.created_at ?? Date.now()),
    };
  }

  private async saveUser(u: AuthUserRecord): Promise<void> {
    this.ctx.storage.sql.exec(
      `INSERT OR REPLACE INTO users
        (id, email, username, display_name, avatar_id, password_hash, games_played, games_won, total_score, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      u.id,
      u.email.toLowerCase(),
      u.username.toLowerCase(),
      u.displayName,
      u.avatarId,
      u.passwordHash,
      u.gamesPlayed,
      u.gamesWon,
      u.totalScore,
      u.createdAt
    );
    if (this.sb) {
      await this.sb.upsertUser(u);
    }
  }

  private toSummary(u: AuthUserRecord): FriendSummary {
    return {
      id: u.id,
      username: u.username,
      displayName: u.displayName,
      avatarId: u.avatarId,
      isOnline: false,
    };
  }

  private async getAuthedUser(req: Request): Promise<AuthUserRecord | null> {
    const header = req.headers.get('Authorization') || '';
    const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
    if (!token) return null;
    const payload = verifyToken<{ userId?: string; isGuest?: boolean }>(
      token,
      getSessionSecret(this.env)
    );
    if (!payload?.userId || payload.isGuest) return null;
    return this.findUserById(payload.userId);
  }

  private async sendExpoPush(
    userId: string,
    payload: { title: string; body: string; url: string; tag?: string }
  ): Promise<{ sent: number; failed: number }> {
    const rows = this.ctx.storage.sql
      .exec(`SELECT token FROM expo_tokens WHERE user_id = ?`, userId)
      .toArray();
    const tokens = rows.map((r) => String((r as { token: string }).token));
    if (tokens.length === 0) return { sent: 0, failed: 0 };
    try {
      const messages = tokens.map((to) => ({
        to,
        sound: 'default',
        title: payload.title,
        body: payload.body,
        data: { url: payload.url, tag: payload.tag },
        channelId: 'chaos-invites',
      }));
      const res = await fetch('https://exp.host/--/api/v2/push/send', {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(messages),
      });
      if (!res.ok) return { sent: 0, failed: tokens.length };
      const data = (await res.json()) as { data?: Array<{ status?: string }> };
      const sent = (data.data ?? []).filter((t) => t.status === 'ok').length;
      return { sent, failed: tokens.length - sent };
    } catch {
      return { sent: 0, failed: tokens.length };
    }
  }

  async fetch(req: Request): Promise<Response> {
    const url = new URL(req.url);
    const p = url.pathname;
    const secret = getSessionSecret(this.env);

    // Internal DO endpoints for public room list & invites
    if (p === '/internal/rooms/upsert' && req.method === 'POST') {
      const summary = (await req.json()) as PublicRoomSummary;
      if (summary.isPublic) {
        this.publicRooms.set(summary.code.toUpperCase(), summary);
      } else {
        this.publicRooms.delete(summary.code.toUpperCase());
      }
      return json({ ok: true });
    }
    if (p === '/internal/rooms/remove' && req.method === 'POST') {
      const { code } = (await req.json()) as { code: string };
      this.publicRooms.delete(code.toUpperCase());
      return json({ ok: true });
    }
    if (p === '/internal/invites/add' && req.method === 'POST') {
      const { targetUserId, invite } = (await req.json()) as {
        targetUserId: string;
        invite: RoomInvitePayload;
      };
      this.ctx.storage.sql.exec(
        `INSERT OR REPLACE INTO invites (id, target_user_id, payload_json, created_at) VALUES (?, ?, ?, ?)`,
        invite.id,
        targetUserId,
        JSON.stringify(invite),
        invite.createdAt
      );
      await this.sendExpoPush(targetUserId, {
        title: `${invite.hostName} invited you to ${invite.roomName}`,
        body: `Join ${invite.gameName} · Room ${invite.roomCode}`,
        url: `/room/join?code=${invite.roomCode}`,
        tag: `room-invite-${invite.roomCode}`,
      });
      return json({ ok: true });
    }

    if (p === '/api/rooms/public' && req.method === 'GET') {
      return json({ ok: true, rooms: Array.from(this.publicRooms.values()) });
    }

    // AUTH ROUTES
    if (p === '/api/auth/guest' && req.method === 'POST') {
      const body = (await req.json()) as { nickname?: string; avatarId?: string };
      const nickname = (body.nickname || 'Guest').trim().slice(0, 24) || 'Guest';
      const avatarId = (body.avatarId || 'fox').trim();
      const id = `guest-${crypto.randomUUID().slice(0, 8)}`;
      const user = { id, nickname, displayName: nickname, avatarId, isGuest: true };
      const token = signToken({ userId: id, nickname, avatarId, isGuest: true }, secret);
      return json({ ok: true, user, token });
    }

    if (p === '/api/auth/register' && req.method === 'POST') {
      const body = (await req.json()) as {
        email?: string;
        username?: string;
        displayName?: string;
        password?: string;
      };
      const email = (body.email || '').trim().toLowerCase();
      const username = (body.username || '')
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9_-]/g, '')
        .slice(0, 20);
      const displayName = (body.displayName || username || 'Player').trim().slice(0, 24);
      const password = body.password || '';
      if (!email || !email.includes('@') || !username || password.length < 6) {
        return json({ ok: false, error: 'Valid email, username, and 6+ char password required.' }, 400);
      }
      if (await this.findUserByEmail(email)) {
        return json({ ok: false, error: 'An account with this email already exists.' }, 409);
      }
      if (await this.findUserByUsernameOrEmail(username)) {
        return json({ ok: false, error: 'That username is already taken.' }, 409);
      }
      const record: AuthUserRecord = {
        id: deterministicUserId(email),
        email,
        username,
        displayName,
        avatarId: 'fox',
        passwordHash: hashPassword(password),
        gamesPlayed: 0,
        gamesWon: 0,
        totalScore: 0,
        createdAt: Date.now(),
      };
      await this.saveUser(record);
      const user = toPublicUser(record);
      const token = signToken(
        {
          userId: user.id,
          email: user.email,
          username: user.username,
          displayName: user.displayName,
          avatarId: user.avatarId,
          isGuest: false,
        },
        secret
      );
      return json({ ok: true, user, token });
    }

    if (p === '/api/auth/login' && req.method === 'POST') {
      const body = (await req.json()) as { email?: string; password?: string };
      const record = await this.findUserByEmail(body.email || '');
      if (!record || !record.passwordHash || !verifyPassword(body.password || '', record.passwordHash)) {
        return json({ ok: false, error: 'Invalid email or password.' }, 401);
      }
      const user = toPublicUser(record);
      const token = signToken(
        {
          userId: user.id,
          email: user.email,
          username: user.username,
          displayName: user.displayName,
          avatarId: user.avatarId,
          isGuest: false,
        },
        secret
      );
      return json({ ok: true, user, token });
    }

    if (p === '/api/auth/supabase' && req.method === 'POST') {
      const body = (await req.json()) as { accessToken?: string };
      const accessToken = (body.accessToken || '').trim();
      if (!accessToken) {
        return json({ ok: false, error: 'Missing Supabase access token.' }, 400);
      }
      if (!this.env.SUPABASE_URL || !this.env.SUPABASE_SERVICE_ROLE_KEY) {
        return json({ ok: false, error: 'Supabase Auth is not configured on worker.' }, 503);
      }

      const sbBase = this.env.SUPABASE_URL.replace(/\/+$/, '');
      const sbRes = await fetch(`${sbBase}/auth/v1/user`, {
        method: 'GET',
        headers: {
          apikey: this.env.SUPABASE_SERVICE_ROLE_KEY,
          Authorization: `Bearer ${accessToken}`,
        },
      });
      if (!sbRes.ok) {
        return json({ ok: false, error: 'Invalid or expired Supabase session.' }, 401);
      }

      const sbUser = (await sbRes.json()) as {
        email?: string;
        user_metadata?: { full_name?: string; name?: string };
      };
      const email = (sbUser.email || '').trim().toLowerCase();
      if (!email) {
        return json({ ok: false, error: 'Supabase account has no email.' }, 401);
      }

      const displayHint =
        sbUser.user_metadata?.full_name ||
        sbUser.user_metadata?.name ||
        email.split('@')[0] ||
        'player';

      let record = await this.findUserByEmail(email);
      if (!record) {
        const base =
          displayHint
            .toLowerCase()
            .replace(/[^a-z0-9_-]/g, '')
            .slice(0, 14) || 'player';
        let username = base;
        let suffix = 1;
        while (await this.findUserByUsernameOrEmail(username)) {
          username = `${base}${suffix++}`;
        }
        record = {
          id: deterministicUserId(email),
          email,
          username,
          displayName: displayHint.slice(0, 24),
          avatarId: 'fox',
          passwordHash: '',
          gamesPlayed: 0,
          gamesWon: 0,
          totalScore: 0,
          createdAt: Date.now(),
        };
        await this.saveUser(record);
      }

      const user = toPublicUser(record);
      const token = signToken(
        {
          userId: user.id,
          email: user.email,
          username: user.username,
          displayName: user.displayName,
          avatarId: user.avatarId,
          isGuest: false,
        },
        secret
      );
      return json({ ok: true, user, token });
    }

    if (p === '/api/auth/google' && req.method === 'POST') {
      const body = (await req.json()) as { credential?: string };
      const credential = (body.credential || '').trim();
      if (!credential) {
        return json({ ok: false, error: 'Missing Google credential.' }, 400);
      }
      const verifyRes = await fetch(
        `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(credential)}`
      );
      if (!verifyRes.ok) {
        return json({ ok: false, error: 'Invalid Google token.' }, 401);
      }
      const payload = (await verifyRes.json()) as {
        aud?: string;
        email?: string;
        email_verified?: string | boolean;
        name?: string;
        given_name?: string;
      };
      const allowedAuds = (this.env.GOOGLE_CLIENT_ID || '')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      if (allowedAuds.length > 0 && (!payload.aud || !allowedAuds.includes(payload.aud))) {
        return json({ ok: false, error: 'Google token audience mismatch.' }, 401);
      }
      const verified = payload.email_verified === true || payload.email_verified === 'true';
      if (!payload.email || !verified) {
        return json({ ok: false, error: 'Google email is not verified.' }, 401);
      }
      const email = payload.email.toLowerCase();
      let record = await this.findUserByEmail(email);
      if (!record) {
        const base =
          (payload.given_name || payload.name || email.split('@')[0] || 'player')
            .toLowerCase()
            .replace(/[^a-z0-9_-]/g, '')
            .slice(0, 14) || 'player';
        let username = base;
        let suffix = 1;
        while (await this.findUserByUsernameOrEmail(username)) {
          username = `${base}${suffix++}`;
        }
        record = {
          id: deterministicUserId(email),
          email,
          username,
          displayName: (payload.name || base).slice(0, 24),
          avatarId: 'fox',
          passwordHash: '',
          gamesPlayed: 0,
          gamesWon: 0,
          totalScore: 0,
          createdAt: Date.now(),
        };
        await this.saveUser(record);
      }
      const user = toPublicUser(record);
      const token = signToken(
        {
          userId: user.id,
          email: user.email,
          username: user.username,
          displayName: user.displayName,
          avatarId: user.avatarId,
          isGuest: false,
        },
        secret
      );
      return json({ ok: true, user, token });
    }

    if (p === '/api/auth/me' && req.method === 'GET') {
      const header = req.headers.get('Authorization') || '';
      const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
      if (!token) return json({ ok: false, error: 'Unauthorized' }, 401);
      const payload = verifyToken<Record<string, unknown>>(token, secret);
      if (!payload?.userId) return json({ ok: false, error: 'Invalid token' }, 401);
      if (payload.isGuest) {
        return json({
          ok: true,
          user: {
            id: String(payload.userId),
            nickname: String(payload.nickname || 'Guest'),
            displayName: String(payload.nickname || 'Guest'),
            avatarId: String(payload.avatarId || 'fox'),
            isGuest: true,
          },
        });
      }
      let record = await this.findUserById(String(payload.userId));
      if (!record && typeof payload.email === 'string' && typeof payload.username === 'string') {
        record = {
          id: String(payload.userId),
          email: String(payload.email).toLowerCase(),
          username: String(payload.username).toLowerCase(),
          displayName: String(payload.displayName || payload.username),
          avatarId: String(payload.avatarId || 'fox'),
          passwordHash: '',
          gamesPlayed: 0,
          gamesWon: 0,
          totalScore: 0,
          createdAt: Date.now(),
        };
        await this.saveUser(record);
      }
      if (!record) return json({ ok: false, error: 'Account not found' }, 404);
      return json({ ok: true, user: toPublicUser(record) });
    }

    if (p === '/api/auth/profile' && req.method === 'PATCH') {
      const me = await this.getAuthedUser(req);
      if (!me) return json({ ok: false, error: 'Unauthorized' }, 401);
      const body = (await req.json()) as { displayName?: string; avatarId?: string };
      if (body.displayName?.trim()) me.displayName = body.displayName.trim().slice(0, 24);
      if (body.avatarId?.trim()) me.avatarId = body.avatarId.trim();
      await this.saveUser(me);
      const user = toPublicUser(me);
      const token = signToken(
        {
          userId: user.id,
          email: user.email,
          username: user.username,
          displayName: user.displayName,
          avatarId: user.avatarId,
          isGuest: false,
        },
        secret
      );
      return json({ ok: true, user, token });
    }

    if (p === '/api/auth/account' && req.method === 'DELETE') {
      const me = await this.getAuthedUser(req);
      if (!me) return json({ ok: false, error: 'Unauthorized' }, 401);
      const sql = this.ctx.storage.sql;
      sql.exec(`DELETE FROM friends WHERE user_a = ? OR user_b = ?`, me.id, me.id);
      sql.exec(`DELETE FROM invites WHERE target_user_id = ?`, me.id);
      sql.exec(`DELETE FROM expo_tokens WHERE user_id = ?`, me.id);
      sql.exec(`DELETE FROM users WHERE id = ?`, me.id);
      if (this.sb) {
        await this.sb.deleteUser(me.id);
      }
      return json({ ok: true });
    }

    // FRIENDS ROUTES
    if (p.startsWith('/api/friends')) {
      const me = await this.getAuthedUser(req);
      if (!me) return json({ ok: false, error: 'Unauthorized' }, 401);
      const sql = this.ctx.storage.sql;

      if (p === '/api/friends' && req.method === 'GET') {
        if (this.sb) {
          const remote = await this.sb.getFriendsData(me.id);
          if (remote) return json({ ok: true, ...remote });
        }
        const rows = sql
          .exec(`SELECT user_a, user_b, status FROM friends WHERE user_a = ? OR user_b = ?`, me.id, me.id)
          .toArray() as Array<{ user_a: string; user_b: string; status: string }>;
        const friends: FriendSummary[] = [];
        const incomingRequests: FriendSummary[] = [];
        const outgoingRequests: FriendSummary[] = [];
        for (const r of rows) {
          const otherId = r.user_a === me.id ? r.user_b : r.user_a;
          const other = this.getLocalUserById(otherId);
          if (!other) continue;
          const summary = this.toSummary(other);
          if (r.status === 'accepted') friends.push(summary);
          else if (r.user_b === me.id) incomingRequests.push(summary);
          else outgoingRequests.push(summary);
        }
        return json({ ok: true, friends, incomingRequests, outgoingRequests });
      }

      if (p === '/api/friends/search' && req.method === 'GET') {
        const q = (url.searchParams.get('q') || '').trim().toLowerCase().replace(/^@/, '');
        if (!q) return json({ ok: true, results: [], users: [] });
        if (this.sb) {
          const remote = await this.sb.searchUsers(me.id, q);
          if (remote) return json({ ok: true, results: remote, users: remote });
        }
        const rows = sql
          .exec(
            `SELECT * FROM users WHERE id != ? AND (lower(username) LIKE ? OR lower(display_name) LIKE ?) LIMIT 15`,
            me.id,
            `%${q}%`,
            `%${q}%`
          )
          .toArray() as Array<Record<string, unknown>>;
        const results = rows.map((row) => {
          const u = this.rowToUser(row);
          const relRows = sql
            .exec(
              `SELECT user_a, status FROM friends WHERE (user_a = ? AND user_b = ?) OR (user_a = ? AND user_b = ?) LIMIT 1`,
              me.id,
              u.id,
              u.id,
              me.id
            )
            .toArray() as Array<{ user_a: string; status: string }>;
          let relation: 'friend' | 'incoming' | 'outgoing' | 'none' = 'none';
          if (relRows[0]) {
            if (relRows[0].status === 'accepted') relation = 'friend';
            else if (relRows[0].user_a === me.id) relation = 'outgoing';
            else relation = 'incoming';
          }
          return { ...this.toSummary(u), relation };
        });
        return json({ ok: true, results, users: results });
      }

      if (p === '/api/friends/request' && req.method === 'POST') {
        const body = (await req.json()) as {
          identifier?: string;
          query?: string;
          targetUserId?: string;
        };
        const target = body.targetUserId
          ? await this.findUserById(body.targetUserId)
          : await this.findUserByUsernameOrEmail(body.query || body.identifier || '');
        if (!target || target.id === me.id) {
          return json({ ok: false, error: 'Player not found.' }, 404);
        }
        sql.exec(
          `INSERT OR IGNORE INTO friends (user_a, user_b, status) VALUES (?, ?, 'pending')`,
          me.id,
          target.id
        );
        if (this.sb) {
          await this.sb.setFriendStatus(me.id, target.id, 'pending');
        }
        await this.sendExpoPush(target.id, {
          title: 'New Friend Request',
          body: `${me.displayName} (@${me.username}) wants to be your friend on CHAOS!`,
          url: '/profile',
          tag: `friend-req-${me.id}`,
        });
        return json({ ok: true, status: 'sent', target: this.toSummary(target) });
      }

      if (p === '/api/friends/accept' && req.method === 'POST') {
        const body = (await req.json()) as { fromUserId?: string };
        const fromId = body.fromUserId || '';
        sql.exec(
          `UPDATE friends SET status = 'accepted' WHERE user_a = ? AND user_b = ?`,
          fromId,
          me.id
        );
        if (this.sb) {
          await this.sb.setFriendStatus(fromId, me.id, 'accepted');
        }
        await this.sendExpoPush(fromId, {
          title: 'Friend Request Accepted',
          body: `${me.displayName} (@${me.username}) accepted your friend request!`,
          url: '/profile',
          tag: `friend-acc-${me.id}`,
        });
        return json({ ok: true });
      }

      if (p === '/api/friends/decline' && req.method === 'POST') {
        const body = (await req.json()) as { fromUserId?: string };
        const fromId = body.fromUserId || '';
        sql.exec(`DELETE FROM friends WHERE user_a = ? AND user_b = ?`, fromId, me.id);
        if (this.sb) {
          await this.sb.deleteFriendRelation(fromId, me.id);
        }
        return json({ ok: true });
      }

      if (p === '/api/friends/invites' && req.method === 'GET') {
        const rows = sql
          .exec(
            `SELECT payload_json FROM invites WHERE target_user_id = ? ORDER BY created_at DESC LIMIT 10`,
            me.id
          )
          .toArray() as Array<{ payload_json: string }>;
        const invites = rows
          .map((r) => {
            try {
              return JSON.parse(r.payload_json) as RoomInvitePayload;
            } catch {
              return null;
            }
          })
          .filter((v): v is RoomInvitePayload => v !== null);
        return json({ ok: true, invites });
      }

      if (p.startsWith('/api/friends/invites/') && req.method === 'DELETE') {
        const id = decodeURIComponent(p.slice('/api/friends/invites/'.length));
        sql.exec(`DELETE FROM invites WHERE id = ? AND target_user_id = ?`, id, me.id);
        return json({ ok: true });
      }

      if (p === '/api/friends/push/expo/subscribe' && req.method === 'POST') {
        const body = (await req.json()) as { token?: string };
        const tok = (body.token || '').trim();
        if (tok) {
          sql.exec(
            `INSERT OR IGNORE INTO expo_tokens (user_id, token) VALUES (?, ?)`,
            me.id,
            tok
          );
        }
        return json({ ok: true });
      }

      if (p === '/api/friends/push/expo/subscribe' && req.method === 'DELETE') {
        const body = (await req.json()) as { token?: string };
        if (body.token) {
          sql.exec(
            `DELETE FROM expo_tokens WHERE user_id = ? AND token = ?`,
            me.id,
            body.token.trim()
          );
        }
        return json({ ok: true });
      }

      if (p === '/api/friends/push/test' && req.method === 'POST') {
        const result = await this.sendExpoPush(me.id, {
          title: 'CHAOS Notifications Active!',
          body: 'You will receive friend requests and room invites here.',
          url: '/profile',
          tag: 'chaos-test',
        });
        return json({ ok: true, ...result });
      }

      if (p.startsWith('/api/friends/') && req.method === 'DELETE') {
        const friendId = decodeURIComponent(p.slice('/api/friends/'.length));
        sql.exec(
          `DELETE FROM friends WHERE (user_a = ? AND user_b = ?) OR (user_a = ? AND user_b = ?)`,
          me.id,
          friendId,
          friendId,
          me.id
        );
        if (this.sb) {
          await this.sb.deleteFriendRelation(me.id, friendId);
        }
        return json({ ok: true });
      }
    }

    // Internal monthly SFU free-tier safety cap (hard-stops BEFORE Cloudflare 1,000 GB free limit)
    if (p === '/internal/sfu/quota' || p === '/internal/sfu/record') {
      const sql = this.ctx.storage.sql;
      const MAX_SESSIONS = 15000;
      const MAX_PULLS = 60000;
      const LIMIT_GB = 700;
      const month = new Date().toISOString().slice(0, 7);

      sql.exec(
        `INSERT OR IGNORE INTO sfu_quota (month, sessions, track_pulls) VALUES (?, 0, 0)`,
        month
      );
      const readRow = () => {
        const r = sql
          .exec(`SELECT sessions, track_pulls FROM sfu_quota WHERE month = ?`, month)
          .toArray()[0] as { sessions?: number; track_pulls?: number } | undefined;
        const sessions = Number(r?.sessions ?? 0);
        const trackPulls = Number(r?.track_pulls ?? 0);
        const estGb = Number((sessions * 0.018 + trackPulls * 0.008).toFixed(2));
        const allowed = sessions < MAX_SESSIONS && trackPulls < MAX_PULLS && estGb < LIMIT_GB;
        return {
          allowed,
          month,
          sessions,
          trackPulls,
          estGb,
          limitGb: LIMIT_GB,
          maxSessions: MAX_SESSIONS,
          maxTrackPulls: MAX_PULLS,
        };
      };

      if (p === '/internal/sfu/quota') {
        return json(readRow());
      }

      const current = readRow();
      if (!current.allowed) {
        return json(current, 429);
      }
      const body = (await req.json().catch(() => ({}))) as { kind?: 'session' | 'pull' };
      if (body.kind === 'session') {
        sql.exec(`UPDATE sfu_quota SET sessions = sessions + 1 WHERE month = ?`, month);
      } else if (body.kind === 'pull') {
        sql.exec(`UPDATE sfu_quota SET track_pulls = track_pulls + 1 WHERE month = ?`, month);
      }
      return json(readRow());
    }

    return json({ ok: false, error: 'Not found' }, 404);
  }
}
