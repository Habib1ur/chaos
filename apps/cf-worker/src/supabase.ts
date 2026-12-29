import type { AuthUserRecord, Env, FriendSummary } from './types';

interface SbUserRow {
  id: string;
  email: string;
  username: string;
  passwordHash: string;
  createdAt?: string;
}

interface SbProfileRow {
  id: string;
  userId: string;
  displayName: string;
  avatarId: string;
  gamesPlayed: number;
  gamesWon: number;
  totalScore: number;
}

interface SbFriendRow {
  id: string;
  requesterId: string;
  addresseeId: string;
  status: string;
}

function sanitizePostgrestValue(raw: string): string {
  return raw.replace(/[,()*"'\\]/g, '').trim();
}

function sanitizePostgrestLike(raw: string): string {
  return raw.replace(/[,()*"'\\%_]/g, '').trim();
}

export class SupabaseClient {
  private readonly baseUrl: string;
  private readonly serviceKey: string;

  constructor(url: string, serviceKey: string) {
    this.baseUrl = url.replace(/\/+$/, '');
    this.serviceKey = serviceKey.trim();
  }

  static fromEnv(env: Env): SupabaseClient | null {
    const url = (env.SUPABASE_URL || '').trim();
    const key = (env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
    if (!url || !key) return null;
    return new SupabaseClient(url, key);
  }

  private headers(prefer?: string): Record<string, string> {
    return {
      apikey: this.serviceKey,
      Authorization: `Bearer ${this.serviceKey}`,
      'Content-Type': 'application/json',
      ...(prefer ? { Prefer: prefer } : {}),
    };
  }

  private async rest<T>(path: string, init?: RequestInit & { prefer?: string }): Promise<T | null> {
    try {
      const res = await fetch(`${this.baseUrl}/rest/v1/${path}`, {
        ...init,
        headers: {
          ...this.headers(init?.prefer),
          ...(init?.headers as Record<string, string> | undefined),
        },
      });
      if (!res.ok) return null;
      const text = await res.text();
      if (!text) return null;
      return JSON.parse(text) as T;
    } catch {
      return null;
    }
  }

  private combine(user: SbUserRow, profile?: SbProfileRow | null): AuthUserRecord {
    return {
      id: user.id,
      email: user.email,
      username: user.username,
      displayName: profile?.displayName || user.username,
      avatarId: profile?.avatarId || 'fox',
      passwordHash: user.passwordHash || '',
      gamesPlayed: profile?.gamesPlayed ?? 0,
      gamesWon: profile?.gamesWon ?? 0,
      totalScore: profile?.totalScore ?? 0,
      createdAt: user.createdAt ? Date.parse(user.createdAt) || Date.now() : Date.now(),
    };
  }

  async getProfile(userId: string): Promise<SbProfileRow | null> {
    const rows = await this.rest<SbProfileRow[]>(
      `UserProfile?userId=eq.${encodeURIComponent(userId)}&limit=1`
    );
    return rows?.[0] ?? null;
  }

  async getUserById(id: string): Promise<AuthUserRecord | null> {
    const rows = await this.rest<SbUserRow[]>(
      `User?id=eq.${encodeURIComponent(id)}&limit=1`
    );
    if (!rows?.[0]) return null;
    const profile = await this.getProfile(rows[0].id);
    return this.combine(rows[0], profile);
  }

  async getUserByEmail(email: string): Promise<AuthUserRecord | null> {
    const clean = sanitizePostgrestValue(email.toLowerCase());
    if (!clean) return null;
    const rows = await this.rest<SbUserRow[]>(
      `User?email=eq.${encodeURIComponent(clean)}&limit=1`
    );
    if (!rows?.[0]) return null;
    const profile = await this.getProfile(rows[0].id);
    return this.combine(rows[0], profile);
  }

  async getUserByUsernameOrEmail(identifier: string): Promise<AuthUserRecord | null> {
    const norm = sanitizePostgrestValue(identifier.toLowerCase().replace(/^@/, ''));
    if (!norm) return null;
    const byUser = await this.rest<SbUserRow[]>(
      `User?or=(email.eq.${encodeURIComponent(norm)},username.eq.${encodeURIComponent(norm)})&limit=1`
    );
    if (!byUser?.[0]) return null;
    const profile = await this.getProfile(byUser[0].id);
    return this.combine(byUser[0], profile);
  }

  async upsertUser(u: AuthUserRecord, opts?: { skipPasswordHashIfEmpty?: boolean }): Promise<boolean> {
    const now = new Date().toISOString();
    let userOk = false;

    if (opts?.skipPasswordHashIfEmpty && !u.passwordHash) {
      const patchRes = await fetch(
        `${this.baseUrl}/rest/v1/User?id=eq.${encodeURIComponent(u.id)}`,
        {
          method: 'PATCH',
          headers: this.headers('return=representation'),
          body: JSON.stringify({
            email: u.email.toLowerCase(),
            username: u.username.toLowerCase(),
            updatedAt: now,
          }),
        }
      );
      if (patchRes.ok) {
        const updated = (await patchRes.json().catch(() => [])) as unknown[];
        if (Array.isArray(updated) && updated.length > 0) {
          userOk = true;
        } else {
          // User does not exist yet (e.g. new Google/Supabase OAuth account) — insert now
          const insertRes = await fetch(`${this.baseUrl}/rest/v1/User`, {
            method: 'POST',
            headers: this.headers('resolution=merge-duplicates,return=minimal'),
            body: JSON.stringify({
              id: u.id,
              email: u.email.toLowerCase(),
              username: u.username.toLowerCase(),
              passwordHash: '',
              updatedAt: now,
            }),
          });
          userOk = insertRes.ok;
        }
      }
    } else {
      const userRes = await fetch(`${this.baseUrl}/rest/v1/User`, {
        method: 'POST',
        headers: this.headers('resolution=merge-duplicates,return=minimal'),
        body: JSON.stringify({
          id: u.id,
          email: u.email.toLowerCase(),
          username: u.username.toLowerCase(),
          passwordHash: u.passwordHash,
          updatedAt: now,
        }),
      });
      userOk = userRes.ok;
    }
    if (!userOk) return false;

    const profRes = await fetch(`${this.baseUrl}/rest/v1/UserProfile?on_conflict=userId`, {
      method: 'POST',
      headers: this.headers('resolution=merge-duplicates,return=minimal'),
      body: JSON.stringify({
        id: `prof-${u.id}`,
        userId: u.id,
        displayName: u.displayName,
        avatarId: u.avatarId,
        gamesPlayed: u.gamesPlayed,
        gamesWon: u.gamesWon,
        totalScore: u.totalScore,
        updatedAt: now,
      }),
    });
    return profRes.ok;
  }

  async deleteUser(userId: string): Promise<boolean> {
    const res = await fetch(
      `${this.baseUrl}/rest/v1/User?id=eq.${encodeURIComponent(userId)}`,
      {
        method: 'DELETE',
        headers: this.headers(),
      }
    );
    return res.ok;
  }

  async getFriendsData(meId: string): Promise<{
    friends: FriendSummary[];
    incomingRequests: FriendSummary[];
    outgoingRequests: FriendSummary[];
  } | null> {
    const rows = await this.rest<SbFriendRow[]>(
      `Friend?or=(requesterId.eq.${encodeURIComponent(meId)},addresseeId.eq.${encodeURIComponent(meId)})`
    );
    if (!rows) return null;

    const friends: FriendSummary[] = [];
    const incomingRequests: FriendSummary[] = [];
    const outgoingRequests: FriendSummary[] = [];

    if (rows.length === 0) {
      return { friends, incomingRequests, outgoingRequests };
    }

    const otherIds = Array.from(
      new Set(rows.map((r) => (r.requesterId === meId ? r.addresseeId : r.requesterId)))
    ).map((id) => sanitizePostgrestValue(id)).filter(Boolean);

    const [users, profiles] = await Promise.all([
      this.rest<SbUserRow[]>(
        `User?id=in.(${otherIds.map((id) => encodeURIComponent(id)).join(',')})&select=id,email,username`
      ),
      this.rest<SbProfileRow[]>(
        `UserProfile?userId=in.(${otherIds.map((id) => encodeURIComponent(id)).join(',')})`
      ),
    ]);

    const userMap = new Map<string, SbUserRow>((users ?? []).map((u) => [u.id, u]));
    const profMap = new Map<string, SbProfileRow>((profiles ?? []).map((p) => [p.userId, p]));

    for (const r of rows) {
      const otherId = r.requesterId === meId ? r.addresseeId : r.requesterId;
      const u = userMap.get(otherId);
      if (!u) continue;
      const prof = profMap.get(otherId);
      const summary: FriendSummary = {
        id: u.id,
        username: u.username,
        displayName: prof?.displayName || u.username,
        avatarId: prof?.avatarId || 'fox',
        isOnline: false,
      };
      if (r.status === 'accepted') friends.push(summary);
      else if (r.addresseeId === meId) incomingRequests.push(summary);
      else outgoingRequests.push(summary);
    }

    return { friends, incomingRequests, outgoingRequests };
  }

  async searchUsers(
    meId: string,
    query: string
  ): Promise<Array<FriendSummary & { relation: 'friend' | 'incoming' | 'outgoing' | 'none' }> | null> {
    const q = sanitizePostgrestLike(query.toLowerCase().replace(/^@/, ''));
    if (!q) return [];
    const users = await this.rest<SbUserRow[]>(
      `User?id=neq.${encodeURIComponent(meId)}&username=ilike.*${encodeURIComponent(q)}*&limit=15`
    );
    if (!users) return null;
    if (users.length === 0) return [];

    const ids = users.map((u) => sanitizePostgrestValue(u.id)).filter(Boolean);
    const [profiles, relRows] = await Promise.all([
      this.rest<SbProfileRow[]>(
        `UserProfile?userId=in.(${ids.map((id) => encodeURIComponent(id)).join(',')})`
      ),
      this.rest<SbFriendRow[]>(
        `Friend?or=(requesterId.eq.${encodeURIComponent(meId)},addresseeId.eq.${encodeURIComponent(meId)})`
      ),
    ]);

    const profMap = new Map<string, SbProfileRow>((profiles ?? []).map((p) => [p.userId, p]));
    const rels = relRows ?? [];

    return users.map((u) => {
      const prof = profMap.get(u.id);
      const rel = rels.find(
        (r) =>
          (r.requesterId === meId && r.addresseeId === u.id) ||
          (r.requesterId === u.id && r.addresseeId === meId)
      );
      let relation: 'friend' | 'incoming' | 'outgoing' | 'none' = 'none';
      if (rel) {
        if (rel.status === 'accepted') relation = 'friend';
        else if (rel.requesterId === meId) relation = 'outgoing';
        else relation = 'incoming';
      }
      return {
        id: u.id,
        username: u.username,
        displayName: prof?.displayName || u.username,
        avatarId: prof?.avatarId || 'fox',
        isOnline: false,
        relation,
      };
    });
  }

  async hasPendingFriendRequest(requesterId: string, addresseeId: string): Promise<boolean> {
    const rows = await this.rest<SbFriendRow[]>(
      `Friend?requesterId=eq.${encodeURIComponent(requesterId)}&addresseeId=eq.${encodeURIComponent(addresseeId)}&status=eq.pending&limit=1`
    );
    return Boolean(rows && rows.length > 0);
  }

  async areFriends(userA: string, userB: string): Promise<boolean> {
    const a = encodeURIComponent(userA);
    const b = encodeURIComponent(userB);
    const rows = await this.rest<SbFriendRow[]>(
      `Friend?status=eq.accepted&or=(and(requesterId.eq.${a},addresseeId.eq.${b}),and(requesterId.eq.${b},addresseeId.eq.${a}))&limit=1`
    );
    return Boolean(rows && rows.length > 0);
  }

  async setFriendStatus(requesterId: string, addresseeId: string, status: 'pending' | 'accepted'): Promise<boolean> {
    const res = await fetch(`${this.baseUrl}/rest/v1/Friend?on_conflict=requesterId,addresseeId`, {
      method: 'POST',
      headers: this.headers('resolution=merge-duplicates,return=minimal'),
      body: JSON.stringify({
        id: `fr-${requesterId.slice(-6)}-${addresseeId.slice(-6)}`,
        requesterId,
        addresseeId,
        status,
      }),
    });
    return res.ok;
  }

  async deleteFriendRelation(userA: string, userB: string): Promise<boolean> {
    const res = await fetch(
      `${this.baseUrl}/rest/v1/Friend?or=(and(requesterId.eq.${encodeURIComponent(userA)},addresseeId.eq.${encodeURIComponent(userB)}),and(requesterId.eq.${encodeURIComponent(userB)},addresseeId.eq.${encodeURIComponent(userA)}))`,
      {
        method: 'DELETE',
        headers: this.headers(),
      }
    );
    return res.ok;
  }
}
