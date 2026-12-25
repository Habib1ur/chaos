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
});
