import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { io as ioc, type Socket } from 'socket.io-client';
import type {
  ClientToServerEvents,
  ImposterPrivateState,
  RoomState,
  ServerToClientEvents,
  VoiceParticipant,
  VoiceSpoilerAlertPayload,
} from '@chaos/shared';
import { createChaosServer } from '../src/index';

type ClientSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

function waitForEvent<T>(socket: ClientSocket, event: keyof ServerToClientEvents, timeoutMs = 2000): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Timed out waiting for ${String(event)}`)), timeoutMs);
    // @ts-expect-error generic event listener helper for tests
    socket.once(event, (payload: T) => {
      clearTimeout(timer);
      resolve(payload);
    });
  });
}

describe('Voice Chat Socket.IO Signaling & Lifecycle', () => {
  let baseUrl = '';
  let closeServer: () => Promise<void>;

  beforeAll(async () => {
    const { server } = createChaosServer();
    await new Promise<void>((resolve) => {
      server.listen(0, () => {
        const addr = server.address();
        const port = typeof addr === 'object' && addr ? addr.port : 4002;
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
    await closeServer();
  });

  it('handles voice:join, mute/speaking updates, same-room WebRTC signaling, voice:leave, and cross-room isolation', async () => {
    const hostSocket: ClientSocket = ioc(baseUrl, { transports: ['websocket'] });
    const guestSocket: ClientSocket = ioc(baseUrl, { transports: ['websocket'] });
    const outsiderSocket: ClientSocket = ioc(baseUrl, { transports: ['websocket'] });

    await Promise.all([
      new Promise<void>((r) => hostSocket.on('connect', () => r())),
      new Promise<void>((r) => guestSocket.on('connect', () => r())),
      new Promise<void>((r) => outsiderSocket.on('connect', () => r())),
    ]);

    try {
      // Create Room A with host + guest
    const roomACreated = await new Promise<{
      ok: boolean;
      data?: { room: { code: string }; playerId: string };
    }>((resolve) => {
      hostSocket.emit(
        'room:create',
        {
          roomName: 'Voice Room A',
          nickname: 'HostAlice',
          avatarId: 'fox',
          selectedGame: 'truth-dare',
          visibility: 'private',
          maxPlayers: 8,
          intensity: 'chill',
          categories: ['funny'],
        },
        (res) => resolve(res)
      );
    });
    expect(roomACreated.ok).toBe(true);
    const roomACode = roomACreated.data!.room.code;
    const hostId = roomACreated.data!.playerId;

    const guestJoined = await new Promise<{
      ok: boolean;
      data?: { playerId: string };
    }>((resolve) => {
      guestSocket.emit(
        'room:join',
        { code: roomACode, nickname: 'GuestBob', avatarId: 'ghost' },
        (res) => resolve(res)
      );
    });
    expect(guestJoined.ok).toBe(true);
    const guestId = guestJoined.data!.playerId;

    // Create Room B with outsider
    const roomBCreated = await new Promise<{
      ok: boolean;
      data?: { room: { code: string }; playerId: string };
    }>((resolve) => {
      outsiderSocket.emit(
        'room:create',
        {
          roomName: 'Voice Room B',
          nickname: 'OutsiderEve',
          avatarId: 'robot',
          selectedGame: 'truth-dare',
          visibility: 'private',
          maxPlayers: 8,
          intensity: 'chill',
          categories: ['funny'],
        },
        (res) => resolve(res)
      );
    });
    expect(roomBCreated.ok).toBe(true);

    // Host joins voice (starts muted by default)
    const hostVoiceJoin = await new Promise<{
      ok: boolean;
      data?: { participants: VoiceParticipant[]; iceServers: unknown[] };
    }>((resolve) => {
      hostSocket.emit('voice:join', (res) => resolve(res));
    });
    expect(hostVoiceJoin.ok).toBe(true);
    expect(hostVoiceJoin.data!.participants).toHaveLength(1);
    expect(hostVoiceJoin.data!.participants[0]?.playerId).toBe(hostId);
    expect(hostVoiceJoin.data!.participants[0]?.isMuted).toBe(true);
    expect(Array.isArray(hostVoiceJoin.data!.iceServers)).toBe(true);

    // Guest joins voice -> Host receives voice:participant:joined
    const joinedBroadcastPromise = waitForEvent<VoiceParticipant>(
      hostSocket,
      'voice:participant:joined'
    );
    const guestVoiceJoin = await new Promise<{
      ok: boolean;
      data?: { participants: VoiceParticipant[] };
    }>((resolve) => {
      guestSocket.emit('voice:join', (res) => resolve(res));
    });
    expect(guestVoiceJoin.ok).toBe(true);
    expect(guestVoiceJoin.data!.participants).toHaveLength(2);

    const joinedBroadcast = await joinedBroadcastPromise;
    expect(joinedBroadcast.playerId).toBe(guestId);
    expect(joinedBroadcast.isMuted).toBe(true);

    // Guest unmutes -> Host receives voice:participant:updated
    const muteUpdatePromise = waitForEvent<VoiceParticipant>(
      hostSocket,
      'voice:participant:updated'
    );
    guestSocket.emit('voice:mute', { isMuted: false });
    const muteUpdate = await muteUpdatePromise;
    expect(muteUpdate.playerId).toBe(guestId);
    expect(muteUpdate.isMuted).toBe(false);

    // Guest starts speaking -> Host receives voice:participant:updated
    const speakingUpdatePromise = waitForEvent<VoiceParticipant>(
      hostSocket,
      'voice:participant:updated'
    );
    guestSocket.emit('voice:speaking', { isSpeaking: true });
    const speakingUpdate = await speakingUpdatePromise;
    expect(speakingUpdate.playerId).toBe(guestId);
    expect(speakingUpdate.isSpeaking).toBe(true);

    // Same-room WebRTC signaling: Host sends offer -> Guest receives offer
    const offerPromise = waitForEvent<{ fromPlayerId: string; sdp: RTCSessionDescriptionInit }>(
      guestSocket,
      'voice:offer'
    );
    hostSocket.emit('voice:offer', {
      targetPlayerId: guestId,
      sdp: { type: 'offer', sdp: 'fake-offer-sdp' },
    });
    const offer = await offerPromise;
    expect(offer.fromPlayerId).toBe(hostId);
    expect(offer.sdp.sdp).toBe('fake-offer-sdp');

    // Guest sends answer -> Host receives answer
    const answerPromise = waitForEvent<{ fromPlayerId: string; sdp: RTCSessionDescriptionInit }>(
      hostSocket,
      'voice:answer'
    );
    guestSocket.emit('voice:answer', {
      targetPlayerId: hostId,
      sdp: { type: 'answer', sdp: 'fake-answer-sdp' },
    });
    const answer = await answerPromise;
    expect(answer.fromPlayerId).toBe(guestId);
    expect(answer.sdp.sdp).toBe('fake-answer-sdp');

    // Host sends ICE candidate -> Guest receives ICE candidate
    const icePromise = waitForEvent<{ fromPlayerId: string; candidate: RTCIceCandidateInit }>(
      guestSocket,
      'voice:ice-candidate'
    );
    hostSocket.emit('voice:ice-candidate', {
      targetPlayerId: guestId,
      candidate: { candidate: 'candidate:1 1 UDP 2122260223 127.0.0.1 50000 typ host' },
    });
    const ice = await icePromise;
    expect(ice.fromPlayerId).toBe(hostId);
    expect(ice.candidate.candidate).toContain('127.0.0.1');

    // Cross-room signaling isolation: Outsider in Room B joins voice and tries to signal Host in Room A
    await new Promise<void>((resolve) => {
      outsiderSocket.emit('voice:join', () => resolve());
    });
    let crossRoomReceived = false;
    hostSocket.once('voice:offer', () => {
      crossRoomReceived = true;
    });
    outsiderSocket.emit('voice:offer', {
      targetPlayerId: hostId,
      sdp: { type: 'offer', sdp: 'malicious-cross-room-sdp' },
    });
    await new Promise((r) => setTimeout(r, 150));
    expect(crossRoomReceived).toBe(false);

    // Guest leaves voice without leaving game room
    const leftBroadcastPromise = waitForEvent<{ playerId: string }>(
      hostSocket,
      'voice:participant:left'
    );
    guestSocket.emit('voice:leave');
    const leftBroadcast = await leftBroadcastPromise;
    expect(leftBroadcast.playerId).toBe(guestId);

    // Verify guest is still in the game room (can send a chat or trigger room state)
    const chatPromise = waitForEvent<{ senderId: string | null; content: string }>(hostSocket, 'chat:message');
    guestSocket.emit('chat:send', { content: 'Still in the game!' });
    const chat = await chatPromise;
    expect(chat.senderId).toBe(guestId);

    // Re-join voice then test automatic cleanup on disconnect
    const rejoinedPromise = waitForEvent<VoiceParticipant>(
      hostSocket,
      'voice:participant:joined'
    );
    guestSocket.emit('voice:join', () => {});
    await rejoinedPromise;

    const disconnectLeftPromise = waitForEvent<{ playerId: string }>(
      hostSocket,
      'voice:participant:left'
    );
    guestSocket.disconnect();
    const disconnectLeft = await disconnectLeftPromise;
    expect(disconnectLeft.playerId).toBe(guestId);
    } finally {
      hostSocket.disconnect();
      guestSocket.disconnect();
      outsiderSocket.disconnect();
    }
  });

  it('auto-mutes, voice-bans, penalizes, alerts room on spoken secret word, and restricts unmute to host only', async () => {
    const s1: ClientSocket = ioc(baseUrl, { transports: ['websocket'] });
    const s2: ClientSocket = ioc(baseUrl, { transports: ['websocket'] });
    const s3: ClientSocket = ioc(baseUrl, { transports: ['websocket'] });

    await Promise.all([
      new Promise<void>((r) => s1.on('connect', () => r())),
      new Promise<void>((r) => s2.on('connect', () => r())),
      new Promise<void>((r) => s3.on('connect', () => r())),
    ]);

    try {
      const created = await new Promise<{
        ok: boolean;
        data?: { room: RoomState; playerId: string };
      }>((resolve) => {
        s1.emit(
          'room:create',
          {
            roomName: 'Anti Spoiler Room',
            nickname: 'HostOne',
            avatarId: 'fox',
            selectedGame: 'imposter',
            visibility: 'private',
            maxPlayers: 6,
            intensity: 'chill',
            categories: ['funny'],
          },
          resolve
        );
      });
      expect(created.ok).toBe(true);
      const code = created.data!.room.code;
      const p1Id = created.data!.playerId;

      const j2 = await new Promise<{ ok: boolean; data?: { playerId: string } }>((resolve) =>
        s2.emit('room:join', { code, nickname: 'PlayerTwo', avatarId: 'ghost' }, resolve)
      );
      const j3 = await new Promise<{ ok: boolean; data?: { playerId: string } }>((resolve) =>
        s3.emit('room:join', { code, nickname: 'PlayerThree', avatarId: 'robot' }, resolve)
      );
      expect(j2.ok && j3.ok).toBe(true);
      const p2Id = j2.data!.playerId;
      const p3Id = j3.data!.playerId;

      await new Promise<void>((r) => s2.emit('room:ready', { isReady: true }, () => r()));
      await new Promise<void>((r) => s3.emit('room:ready', { isReady: true }, () => r()));

      // All join voice
      await Promise.all([
        new Promise<void>((r) => s1.emit('voice:join', () => r())),
        new Promise<void>((r) => s2.emit('voice:join', () => r())),
        new Promise<void>((r) => s3.emit('voice:join', () => r())),
      ]);

      const privs = new Map<string, ImposterPrivateState>();
      s1.on('game:imposter:private', (p) => privs.set(p1Id, p));
      s2.on('game:imposter:private', (p) => privs.set(p2Id, p));
      s3.on('game:imposter:private', (p) => privs.set(p3Id, p));

      const started = await new Promise<{ ok: boolean }>((resolve) =>
        s1.emit('game:start', resolve)
      );
      expect(started.ok).toBe(true);
      await new Promise((r) => setTimeout(r, 80));

      // Pick a non-host innocent who knows the secret word
      const innocentNonHost = [
        { id: p2Id, sock: s2 },
        { id: p3Id, sock: s3 },
      ].find((entry) => privs.get(entry.id)?.role === 'innocent')!;
      expect(innocentNonHost).toBeDefined();
      const secretWord = privs.get(innocentNonHost.id)!.secretWord!;
      expect(secretWord).toBeTruthy();

      // Innocent unmutes first
      const unmuteOk = await new Promise<{ ok: boolean }>((resolve) =>
        innocentNonHost.sock.emit('voice:mute', { isMuted: false }, resolve)
      );
      expect(unmuteOk.ok).toBe(true);

      // Innocent says the secret word aloud -> triggers auto-ban, -50 pts, room-wide alert
      const alertPromise = waitForEvent<VoiceSpoilerAlertPayload>(s1, 'voice:spoiler:alert');
      const roomUpdatePromise = waitForEvent<RoomState>(s1, 'room:updated');
      const checkRes = await new Promise<{ ok: boolean; data?: { spoiled?: boolean } }>(
        (resolve) =>
          innocentNonHost.sock.emit(
            'voice:spoiler:check',
            { transcript: `wait I think the word is ${secretWord}` },
            resolve
          )
      );
      expect(checkRes.ok).toBe(true);
      expect(checkRes.data?.spoiled).toBe(true);

      const alert = await alertPromise;
      expect(alert.playerId).toBe(innocentNonHost.id);
      expect(alert.penaltyPoints).toBe(50);
      expect(alert.source).toBe('auto');

      const updatedRoom = await roomUpdatePromise;
      const offender = updatedRoom.players.find((p) => p.id === innocentNonHost.id);
      expect(offender?.score).toBe(-50);

      // Offender CANNOT self-unmute while voice-banned
      const selfUnmute = await new Promise<{ ok: boolean; error?: string }>((resolve) =>
        innocentNonHost.sock.emit('voice:mute', { isMuted: false }, resolve)
      );
      expect(selfUnmute.ok).toBe(false);
      expect(selfUnmute.error).toMatch(/host/i);

      // Non-host CANNOT lift voice ban
      const nonHostUnmute = await new Promise<{ ok: boolean }>((resolve) =>
        innocentNonHost.sock.emit(
          'voice:host:unmute',
          { targetPlayerId: innocentNonHost.id },
          resolve
        )
      );
      expect(nonHostUnmute.ok).toBe(false);

      // Host CAN unmute & lift voice ban
      const participantUnbannedPromise = waitForEvent<VoiceParticipant>(
        innocentNonHost.sock,
        'voice:participant:updated'
      );
      const hostUnmuteRes = await new Promise<{ ok: boolean }>((resolve) =>
        s1.emit('voice:host:unmute', { targetPlayerId: innocentNonHost.id }, resolve)
      );
      expect(hostUnmuteRes.ok).toBe(true);
      const unbanned = await participantUnbannedPromise;
      expect(unbanned.isVoiceBanned).toBe(false);
      expect(unbanned.isMuted).toBe(false);

      // Host manual ban escalates penalty to -100 pts on 2nd offense
      const secondAlertPromise = waitForEvent<VoiceSpoilerAlertPayload>(s1, 'voice:spoiler:alert');
      const hostBanRes = await new Promise<{ ok: boolean }>((resolve) =>
        s1.emit('voice:host:ban', { targetPlayerId: innocentNonHost.id }, resolve)
      );
      expect(hostBanRes.ok).toBe(true);
      const secondAlert = await secondAlertPromise;
      expect(secondAlert.penaltyPoints).toBe(100);
      expect(secondAlert.spoilerCount).toBe(2);
      expect(secondAlert.source).toBe('host');
    } finally {
      s1.disconnect();
      s2.disconnect();
      s3.disconnect();
    }
  });
});
