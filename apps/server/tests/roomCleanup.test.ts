import { describe, expect, it, vi, afterEach } from 'vitest';
import { RoomManager } from '../src/rooms/roomManager';

describe('RoomManager inactive room cleanup', () => {
  const managers: RoomManager[] = [];

  afterEach(() => {
    for (const m of managers) m.destroy();
    managers.length = 0;
  });

  function createManager(opts?: { emptyRoomTtlMs?: number; inactiveRoomTtlMs?: number }) {
    const rm = new RoomManager({
      sweepIntervalMs: 60_000,
      emptyRoomTtlMs: opts?.emptyRoomTtlMs ?? 5_000,
      inactiveRoomTtlMs: opts?.inactiveRoomTtlMs ?? 20_000,
    });
    managers.push(rm);
    return rm;
  }

  it('kills abandoned rooms (all humans disconnected) after emptyRoomTtlMs', () => {
    const rm = createManager({ emptyRoomTtlMs: 5_000, inactiveRoomTtlMs: 20_000 });
    const killedSpy = vi.fn();
    rm.setOnRoomKilled(killedSpy);

    const created = rm.createRoom({
      roomName: 'Abandoned Room',
      nickname: 'Alice',
      avatarId: 'fox',
      selectedGame: 'truth-dare',
      visibility: 'public',
      maxPlayers: 8,
      intensity: 'medium',
      categories: ['funny'],
      socketId: 'sock-1',
    });

    const start = Date.now();
    rm.markDisconnected('sock-1');

    // Before emptyRoomTtlMs expires: room stays alive for reconnect grace period
    expect(rm.cleanupInactiveRooms(start + 4_999)).toEqual([]);
    expect(rm.getByCode(created.room.code)).toBeDefined();

    // At emptyRoomTtlMs: room is killed
    expect(rm.cleanupInactiveRooms(start + 5_001)).toEqual([created.room.code]);
    expect(rm.getByCode(created.room.code)).toBeUndefined();
    expect(rm.listPublicRooms()).toEqual([]);
    expect(killedSpy).toHaveBeenCalledTimes(1);
    expect(killedSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        code: created.room.code,
        reason: 'Room closed due to inactivity.',
      })
    );
  });

  it('kills inactive rooms even with connected humans after inactiveRoomTtlMs', () => {
    const rm = createManager({ emptyRoomTtlMs: 5_000, inactiveRoomTtlMs: 20_000 });
    const killedSpy = vi.fn();
    rm.setOnRoomKilled(killedSpy);

    const created = rm.createRoom({
      roomName: 'AFK Room',
      nickname: 'Bob',
      avatarId: 'crown',
      selectedGame: 'doodl',
      visibility: 'public',
      maxPlayers: 8,
      intensity: 'medium',
      categories: ['funny'],
      socketId: 'sock-2',
    });

    const start = Date.now();
    expect(rm.listPublicRooms()).toHaveLength(1);

    // Still alive before inactiveRoomTtlMs
    expect(rm.cleanupInactiveRooms(start + 10_000)).toEqual([]);
    expect(rm.getBySocket('sock-2')).not.toBeNull();

    // Killed once idle reaches inactiveRoomTtlMs
    expect(rm.cleanupInactiveRooms(start + 20_001)).toEqual([created.room.code]);
    expect(rm.getByCode(created.room.code)).toBeUndefined();
    expect(rm.getBySocket('sock-2')).toBeNull();
    expect(rm.listPublicRooms()).toEqual([]);
    expect(killedSpy).toHaveBeenCalledTimes(1);
  });

  it('keeps active rooms alive when touchRoom is called before TTL expires', () => {
    const rm = createManager({ emptyRoomTtlMs: 5_000, inactiveRoomTtlMs: 20_000 });
    const created = rm.createRoom({
      roomName: 'Active Room',
      nickname: 'Carol',
      avatarId: 'ghost',
      selectedGame: 'uno',
      visibility: 'public',
      maxPlayers: 8,
      intensity: 'medium',
      categories: ['funny'],
      socketId: 'sock-3',
    });

    rm.touchRoom(created.room.code);
    const touchedAt = Date.now();
    expect(rm.cleanupInactiveRooms(touchedAt + 15_000)).toEqual([]);
    expect(rm.getByCode(created.room.code)).toBeDefined();
    expect(rm.getBySocket('sock-3')).not.toBeNull();
  });

  it('ignores stale socket disconnect after player already reconnected on a newer socket', () => {
    const rm = createManager({ emptyRoomTtlMs: 5_000, inactiveRoomTtlMs: 20_000 });
    const created = rm.createRoom({
      roomName: 'App Switch Room',
      nickname: 'Habib',
      avatarId: 'fox',
      selectedGame: 'truth-dare',
      visibility: 'private',
      maxPlayers: 8,
      intensity: 'medium',
      categories: ['funny'],
      socketId: 'sock-old',
    });

    // Player switches back to app and reconnects on a fresh socket before old TCP socket times out
    const reconnected = rm.reconnectPlayer(
      created.room.code,
      created.sessionToken,
      'sock-new'
    );
    expect(reconnected.ok).toBe(true);
    expect(rm.getBySocket('sock-new')?.playerId).toBe(created.playerId);

    // Late disconnect from the stale socket must NOT mark the player disconnected
    expect(rm.markDisconnected('sock-old')).toBeNull();

    const room = rm.getByCode(created.room.code);
    expect(room).toBeDefined();
    expect(room?.state.players[0]?.presence).toBe('online');

    // Because player is still online, emptyRoomTtlMs must NOT kill the room
    const now = Date.now();
    expect(rm.cleanupInactiveRooms(now + 10_000)).toEqual([]);
    expect(rm.getByCode(created.room.code)).toBeDefined();
  });

  it('keeps room alive when solo player disconnects and reconnects before emptyRoomTtlMs', () => {
    const rm = createManager({ emptyRoomTtlMs: 5_000, inactiveRoomTtlMs: 20_000 });
    const created = rm.createRoom({
      roomName: 'Resume Room',
      nickname: 'Dana',
      avatarId: 'cat',
      selectedGame: 'uno',
      visibility: 'public',
      maxPlayers: 8,
      intensity: 'medium',
      categories: ['funny'],
      socketId: 'sock-a',
    });

    const start = Date.now();
    const disc = rm.markDisconnected('sock-a');
    expect(disc).not.toBeNull();
    expect(rm.getByCode(created.room.code)?.state.players[0]?.presence).toBe('disconnected');

    // Player returns before TTL expires and reconnects on a new socket
    const res = rm.reconnectPlayer(created.room.code, created.sessionToken, 'sock-b');
    expect(res.ok).toBe(true);
    expect(rm.getByCode(created.room.code)?.state.players[0]?.presence).toBe('online');
    expect(rm.getBySocket('sock-b')?.playerId).toBe(created.playerId);

    // Past emptyRoomTtlMs, room must still stay alive because player is connected again
    expect(rm.cleanupInactiveRooms(start + 10_000)).toEqual([]);
    expect(rm.getByCode(created.room.code)).toBeDefined();
  });
});
