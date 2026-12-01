import fs from 'node:fs';
import path from 'node:path';
import type { RoomInvitePayload } from '@chaos/shared';
import { env } from '../config/env';

const INVITE_TTL_MS = 15 * 60 * 1000;
const DATA_DIR = path.resolve(process.cwd(), '.data');
const INVITES_FILE = path.join(DATA_DIR, 'invites-store.json');

const invitesByUserId = new Map<string, RoomInvitePayload[]>();

let roomActiveChecker: ((roomCode: string) => boolean) | null = null;

function loadInvitesFromDisk(): void {
  if (env.NODE_ENV === 'test') return;
  try {
    if (!fs.existsSync(INVITES_FILE)) return;
    const raw = fs.readFileSync(INVITES_FILE, 'utf8');
    if (!raw.trim()) return;
    const parsed = JSON.parse(raw) as Record<string, RoomInvitePayload[]>;
    for (const [uid, list] of Object.entries(parsed)) {
      if (Array.isArray(list)) {
        invitesByUserId.set(uid, list);
      }
    }
  } catch {
    // ignore corrupt cache
  }
}

function persistInvites(): void {
  if (env.NODE_ENV === 'test') return;
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const obj: Record<string, RoomInvitePayload[]> = {};
    for (const [uid, list] of invitesByUserId.entries()) {
      if (list.length > 0) obj[uid] = list;
    }
    fs.writeFileSync(INVITES_FILE, JSON.stringify(obj), 'utf8');
  } catch {
    // ignore disk errors
  }
}

loadInvitesFromDisk();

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
  persistInvites();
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
    persistInvites();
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
  persistInvites();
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
  persistInvites();
}
