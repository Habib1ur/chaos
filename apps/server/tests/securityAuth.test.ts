import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { io as ioc, type Socket } from 'socket.io-client';
import type { ClientToServerEvents, ServerToClientEvents } from '@chaos/shared';
import { createChaosServer } from '../src/index';
import { hashPassword, signToken, verifyPassword, verifyToken } from '../src/utils/crypto';
import { friendsMap, incomingRequestsMap, usersByEmail } from '../src/auth/socialStore';

type ClientSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

describe('Wave 1 Security & Auth Parity', () => {
  let baseUrl = '';
  let closeServer: () => Promise<void>;

  beforeAll(async () => {
    const { server } = createChaosServer();
    await new Promise<void>((resolve) => {
      server.listen(0, () => {
        const addr = server.address();
        const port = typeof addr === 'object' && addr ? addr.port : 4009;
        baseUrl = `http://localhost:${port}`;
        resolve();
      });
    });
    closeServer = () =>
      new Promise<void>((resolve) => {
        server.close(() => resolve());
      });
  });

  afterAll(async () => {
    usersByEmail.clear();
    friendsMap.clear();
    incomingRequestsMap.clear();
    await closeServer();
  });

  it('verifyToken rejects malformed/short signatures and expired tokens without throwing', () => {
    expect(() => verifyToken('a.b')).not.toThrow();
    expect(verifyToken('a.b')).toBeNull();
    expect(verifyToken('not-even-a-token')).toBeNull();
    expect(verifyToken('.')).toBeNull();

    const expired = signToken({ type: 'user', userId: 'u-exp', exp: Math.floor(Date.now() / 1000) - 60 });
    expect(verifyToken(expired)).toBeNull();

    const valid = signToken({ type: 'user', userId: 'u-ok' }, 60);
    const decoded = verifyToken<{ type: string; userId: string; iat: number; exp: number }>(valid);
    expect(decoded?.userId).toBe('u-ok');
    expect(typeof decoded?.iat).toBe('number');
    expect(typeof decoded?.exp).toBe('number');
  });

  it('verifyPassword rejects malformed stored hashes without throwing', () => {
    const validHash = hashPassword('SuperSecret123!');
    expect(verifyPassword('SuperSecret123!', validHash)).toBe(true);
    expect(verifyPassword('WrongPass', validHash)).toBe(false);
    expect(() => verifyPassword('x', 'salt:short')).not.toThrow();
    expect(verifyPassword('x', 'salt:short')).toBe(false);
    expect(verifyPassword('x', 'no-colon')).toBe(false);
  });

  it('supports cross-backend token compatibility and prevents account resurrection after delete', async () => {
    const regRes = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'wave1_alice@example.com',
        username: 'wave1alice',
        displayName: 'Wave Alice',
        password: 'Password123!',
      }),
    });
    expect(regRes.status).toBe(201);
    const regJson = (await regRes.json()) as {
      ok: boolean;
      token: string;
      user: { id: string; email: string; username: string; displayName: string; avatarId: string };
    };
    expect(regJson.ok).toBe(true);

    // Verify Render user token includes both type: 'user' and isGuest: false
    const decoded = verifyToken<Record<string, unknown>>(regJson.token);
    expect(decoded?.type).toBe('user');
    expect(decoded?.isGuest).toBe(false);
    expect(decoded?.userId).toBe(regJson.user.id);

    // Verify Render guest token includes both type: 'guest', userId, and isGuest: true
    const guestRes = await fetch(`${baseUrl}/api/auth/guest`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ nickname: 'GuestTester', avatarId: 'fox' }),
    });
    const guestJson = (await guestRes.json()) as { ok: boolean; token: string; user: { id: string } };
    const guestDecoded = verifyToken<Record<string, unknown>>(guestJson.token);
    expect(guestDecoded?.type).toBe('guest');
    expect(guestDecoded?.isGuest).toBe(true);
    expect(guestDecoded?.userId).toBe(guestJson.user.id);

    // CF Worker format token (no `type` field, has `userId` and `isGuest: false`) must work on Render
    const cfFormatToken = signToken({
      userId: regJson.user.id,
      email: regJson.user.email,
      username: regJson.user.username,
      displayName: regJson.user.displayName,
      avatarId: regJson.user.avatarId,
      isGuest: false,
    });
    const meWithCf = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Authorization: `Bearer ${cfFormatToken}` },
    });
    expect(meWithCf.status).toBe(200);

    const friendsWithCf = await fetch(`${baseUrl}/api/friends`, {
      headers: { Authorization: `Bearer ${cfFormatToken}` },
    });
    expect(friendsWithCf.status).toBe(200);

    // Duplicate username with different email must be rejected
    const dupRes = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'wave1_alice_dup@example.com',
        username: 'wave1alice',
        displayName: 'Dup Alice',
        password: 'Password123!',
      }),
    });
    expect(dupRes.status).toBe(409);

    // Delete account and verify old token cannot resurrect it
    const delRes = await fetch(`${baseUrl}/api/auth/account`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${regJson.token}` },
    });
    expect(delRes.status).toBe(200);

    const meAfterDel = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Authorization: `Bearer ${regJson.token}` },
    });
    expect([401, 404]).toContain(meAfterDel.status);

    const patchAfterDel = await fetch(`${baseUrl}/api/auth/profile`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${regJson.token}`,
      },
      body: JSON.stringify({ displayName: 'Zombie' }),
    });
    expect([401, 404]).toContain(patchAfterDel.status);
  });

  it('POST /api/auth/google fails closed (503) when GOOGLE_CLIENT_ID is unset', async () => {
    const res = await fetch(`${baseUrl}/api/auth/google`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ credential: 'fake-id-token' }),
    });
    expect(res.status).toBe(503);
  });

  it('GET /api/friends/search matches username/displayName but not email substring', async () => {
    const aliceRes = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'secret_email_token_xyz@example.com',
        username: 'searchalice',
        displayName: 'Search Alice',
        password: 'Password123!',
      }),
    });
    const aliceJson = (await aliceRes.json()) as { token: string; user: { id: string } };

    const bobRes = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'bob_search@example.com',
        username: 'searchbob',
        displayName: 'Search Bob',
        password: 'Password123!',
      }),
    });
    const bobJson = (await bobRes.json()) as { token: string; user: { id: string } };

    const byUsername = await fetch(`${baseUrl}/api/friends/search?q=searchalice`, {
      headers: { Authorization: `Bearer ${bobJson.token}` },
    });
    const byUsernameJson = (await byUsername.json()) as { results: Array<{ id: string }> };
    expect(byUsernameJson.results.some((r) => r.id === aliceJson.user.id)).toBe(true);

    const byEmail = await fetch(`${baseUrl}/api/friends/search?q=secret_email_token_xyz`, {
      headers: { Authorization: `Bearer ${bobJson.token}` },
    });
    const byEmailJson = (await byEmail.json()) as { results: Array<{ id: string }> };
    expect(byEmailJson.results).toHaveLength(0);
  });

  it('survives null socket payloads and missing ack callbacks, and restricts room:invite:send to accepted friends', async () => {
    // Register two users and a stranger
    const mkUser = async (email: string, username: string) => {
      const r = await fetch(`${baseUrl}/api/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, username, displayName: username, password: 'Password123!' }),
      });
      return (await r.json()) as { token: string; user: { id: string } };
    };
    const hostUser = await mkUser('inv_host@example.com', 'invhost');
    const friendUser = await mkUser('inv_friend@example.com', 'invfriend');
    const strangerUser = await mkUser('inv_stranger@example.com', 'invstranger');

    // Make hostUser and friendUser accepted friends
    await fetch(`${baseUrl}/api/friends/request`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${hostUser.token}`,
      },
      body: JSON.stringify({ targetUserId: friendUser.user.id }),
    });
    await fetch(`${baseUrl}/api/friends/accept`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${friendUser.token}`,
      },
      body: JSON.stringify({ fromUserId: hostUser.user.id }),
    });

    const sock: ClientSocket = ioc(baseUrl, { transports: ['websocket'] });
    const guestSock: ClientSocket = ioc(baseUrl, { transports: ['websocket'] });

    await Promise.all([
      new Promise<void>((r) => sock.on('connect', () => r())),
      new Promise<void>((r) => guestSock.on('connect', () => r())),
    ]);

    try {
      // Malformed/null payloads and omitted callbacks must not crash the server
      const rawSock = sock as unknown as { emit: (ev: string, ...args: unknown[]) => void };
      rawSock.emit('room:create', null);
      rawSock.emit('room:join', null);
      rawSock.emit('game:action', null);
      rawSock.emit('room:kick', null);
      rawSock.emit('voice:join');
      await new Promise((r) => setTimeout(r, 100));

      // Verify server is still alive and healthy
      const health = await fetch(`${baseUrl}/health`);
      expect(health.status).toBe(200);

      // Guest host cannot invite anyone
      await new Promise<void>((resolve) => {
        guestSock.emit(
          'room:create',
          {
            roomName: 'Guest Room',
            nickname: 'GuestHost',
            avatarId: 'fox',
            selectedGame: 'truth-dare',
            visibility: 'private',
            maxPlayers: 8,
            intensity: 'chill',
            categories: ['funny'],
          },
          () => resolve()
        );
      });
      const guestInviteRes = await new Promise<{ ok: boolean }>((resolve) => {
        guestSock.emit('room:invite:send', { targetUserId: strangerUser.user.id }, (res) =>
          resolve(res ?? { ok: false })
        );
      });
      expect(guestInviteRes.ok).toBe(false);

      // Authenticated host can invite accepted friend, but NOT stranger
      sock.emit('auth:identify', { token: hostUser.token });
      await new Promise((r) => setTimeout(r, 50));

      await new Promise<void>((resolve) => {
        sock.emit(
          'room:create',
          {
            roomName: 'Host Room',
            nickname: 'HostUser',
            avatarId: 'fox',
            selectedGame: 'truth-dare',
            visibility: 'private',
            maxPlayers: 8,
            intensity: 'chill',
            categories: ['funny'],
          },
          () => resolve()
        );
      });

      const strangerRes = await new Promise<{ ok: boolean }>((resolve) => {
        sock.emit('room:invite:send', { targetUserId: strangerUser.user.id }, (res) =>
          resolve(res ?? { ok: false })
        );
      });
      expect(strangerRes.ok).toBe(false);

      const friendRes = await new Promise<{ ok: boolean }>((resolve) => {
        sock.emit('room:invite:send', { targetUserId: friendUser.user.id }, (res) =>
          resolve(res ?? { ok: false })
        );
      });
      expect(friendRes.ok).toBe(true);
    } finally {
      sock.disconnect();
      guestSock.disconnect();
    }
  });
});
