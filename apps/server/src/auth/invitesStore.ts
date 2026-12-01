import type { RoomInvitePayload } from '@chaos/shared';

const INVITE_TTL_MS = 15 * 60 * 1000;

const invitesByUserId = new Map<string, RoomInvitePayload[]>();

let roomActiveChecker: ((roomCode: string) => boolean) | null = null;

export function setInviteRoomChecker(checker: (roomCode: string) => boolean): void {
  roomActiveChecker = checker;
}

function isInviteValid(invite: RoomInvitePayload, now = Date.now()): boolean {
  if (now - invite.createdAt > INVITE_TTL_MS) return false;
  if (roomActiveChecker && !roomActiveChecker(invite.roomCode)) return false;
  return true;
}

export function addRoomInvite(targetUserId: string, invite: RoomInvitePayload): void {
  const existing = invitesByUserId.get(targetUserId) ?? [];
  const filtered = existing.filter(
    (item) => isInviteValid(item) && item.roomCode !== invite.roomCode
  );
  filtered.unshift(invite);
  invitesByUserId.set(targetUserId, filtered.slice(0, 10));
}

export function getActiveRoomInvites(userId: string): RoomInvitePayload[] {
  const list = invitesByUserId.get(userId);
  if (!list || list.length === 0) return [];
  const now = Date.now();
  const active = list.filter((item) => isInviteValid(item, now));
  if (active.length !== list.length) {
    if (active.length === 0) {
      invitesByUserId.delete(userId);
    } else {
      invitesByUserId.set(userId, active);
    }
  }
  return active;
}

export function dismissRoomInvite(userId: string, inviteId: string): void {
  const list = invitesByUserId.get(userId);
  if (!list) return;
  const next = list.filter((item) => item.id !== inviteId);
  if (next.length === 0) {
    invitesByUserId.delete(userId);
  } else {
    invitesByUserId.set(userId, next);
  }
}

export function clearRoomInviteByCode(userId: string, roomCode: string): void {
  const list = invitesByUserId.get(userId);
  if (!list) return;
  const upper = roomCode.toUpperCase();
  const next = list.filter((item) => item.roomCode.toUpperCase() !== upper);
  if (next.length === 0) {
    invitesByUserId.delete(userId);
  } else {
    invitesByUserId.set(userId, next);
  }
}
