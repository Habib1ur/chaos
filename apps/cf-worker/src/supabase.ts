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
    const rows = await this.rest<SbUserRow[]>(
      `User?email=ilike.${encodeURIComponent(email.trim().toLowerCase())}&limit=1`
    );
    if (!rows?.[0]) return null;
    const profile = await this.getProfile(rows[0].id);
    return this.combine(rows[0], profile);
  }

  async getUserByUsernameOrEmail(identifier: string): Promise<AuthUserRecord | null> {
    const norm = identifier.trim().toLowerCase().replace(/^@/, '');
    const byUser = await this.rest<SbUserRow[]>(
      `User?or=(email.ilike.${encodeURIComponent(norm)},username.ilike.${encodeURIComponent(norm)})&limit=1`
    );
    if (!byUser?.[0]) return null;
    const profile = await this.getProfile(byUser[0].id);
    return this.combine(byUser[0], profile);
  }

  async upsertUser(u: AuthUserRecord): Promise<boolean> {
    const now = new Date().toISOString();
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
    if (!userRes.ok) return false;

    const profRes = await fetch(`${this.baseUrl}/rest/v1/UserProfile`, {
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

    for (const r of rows) {
      const otherId = r.requesterId === meId ? r.addresseeId : r.requesterId;
      const other = await this.getUserById(otherId);
      if (!other) continue;
      const summary: FriendSummary = {
        id: other.id,
        username: other.username,
        displayName: other.displayName,
        avatarId: other.avatarId,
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
    const q = query.trim().toLowerCase().replace(/^@/, '');
    if (!q) return [];
    const users = await this.rest<SbUserRow[]>(
      `User?id=neq.${encodeURIComponent(meId)}&username=ilike.*${encodeURIComponent(q)}*&limit=15`
    );
    if (!users) return null;

    const relRows =
      (await this.rest<SbFriendRow[]>(
        `Friend?or=(requesterId.eq.${encodeURIComponent(meId)},addresseeId.eq.${encodeURIComponent(meId)})`
      )) ?? [];

    const results: Array<FriendSummary & { relation: 'friend' | 'incoming' | 'outgoing' | 'none' }> = [];
    for (const u of users) {
      const prof = await this.getProfile(u.id);
      const rel = relRows.find(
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
      results.push({
        id: u.id,
        username: u.username,
        displayName: prof?.displayName || u.username,
        avatarId: prof?.avatarId || 'fox',
        isOnline: false,
        relation,
      });
    }
    return results;
  }

  async setFriendStatus(requesterId: string, addresseeId: string, status: 'pending' | 'accepted'): Promise<boolean> {
    const res = await fetch(`${this.baseUrl}/rest/v1/Friend`, {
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
