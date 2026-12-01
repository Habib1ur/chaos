import { describe, expect, it } from 'vitest';
import { RoomManager } from '../src/rooms/roomManager';

describe('RoomManager Bot Support', () => {
  it('allows host to add and remove bots in lobby and cleans up room when last human leaves', () => {
    const rm = new RoomManager();
    const { room, playerId: hostId } = rm.createRoom({
      roomName: 'Bot Arena',
      nickname: 'HostUser',
      avatarId: 'fox',
      selectedGame: 'ludo',
      visibility: 'private',
      maxPlayers: 4,
      intensity: 'medium',
      categories: ['funny'],
      socketId: 'sock-host',
    });

    // Non-host cannot add bot
    const nonHostRes = rm.addBot(room.code, 'random-id');
    expect(nonHostRes.ok).toBe(false);

    // Host adds 2 bots
    const bot1 = rm.addBot(room.code, hostId);
    expect(bot1.ok).toBe(true);
    const bot2 = rm.addBot(room.code, hostId);
    expect(bot2.ok).toBe(true);

    const updated = rm.getByCode(room.code);
    expect(updated?.state.players.length).toBe(3);
    expect(updated?.state.players.filter((p) => p.isBot).length).toBe(2);

    // Host removes bot1
    if (bot1.ok) {
      const removedBot = rm.removeBot(room.code, hostId, bot1.player.id);
      expect(removedBot.ok).toBe(true);
      expect(rm.getByCode(room.code)?.state.players.length).toBe(2);
    }

    // When last human leaves, room is deleted even if a bot remains
    const left = rm.removePlayer(room.code, hostId);
    expect(left?.deletedRoom).toBe(true);
    expect(rm.getByCode(room.code)).toBeUndefined();
  });
});
