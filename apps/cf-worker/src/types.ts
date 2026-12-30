export interface PublicRoomSummary {
  code: string;
  name: string;
  selectedGame: string;
  playerCount: number;
  maxPlayers: number;
  isPublic: boolean;
  hasPassword: boolean;
  status: 'lobby' | 'playing' | 'results';
  intensity: string;
  updatedAt?: number;
}

export interface Env {
  ROOMS: DurableObjectNamespace;
  SOCIAL: DurableObjectNamespace;
  AI?: {
    run: (model: string, input: Record<string, unknown>) => Promise<{ text?: string }>;
  };
  FRONTEND_URL?: string;
  GOOGLE_CLIENT_ID?: string;
  SESSION_SECRET?: string;
  SUPABASE_URL?: string;
  SUPABASE_SERVICE_ROLE_KEY?: string;
  CF_CALLS_APP_ID?: string;
  CF_CALLS_APP_SECRET?: string;
  CF_TURN_KEY_ID?: string;
  CF_TURN_API_TOKEN?: string;
  TURN_URL?: string;
  TURN_USERNAME?: string;
  TURN_CREDENTIAL?: string;
}

export interface WsClientFrame {
  e: string;
  d?: unknown;
  id?: number;
}

export type WsServerFrame =
  | { e: string; d?: unknown }
  | { ack: number; d?: unknown };

export interface AuthUserRecord {
  id: string;
  email: string;
  username: string;
  displayName: string;
  avatarId: string;
  passwordHash: string;
  gamesPlayed: number;
  gamesWon: number;
  totalScore: number;
  createdAt: number;
}

export interface PublicAuthUser {
  id: string;
  email: string;
  username: string;
  displayName: string;
  avatarId: string;
  isGuest: false;
  gamesPlayed: number;
  gamesWon: number;
  totalScore: number;
}

export interface FriendSummary {
  id: string;
  username: string;
  displayName: string;
  avatarId: string;
  isOnline?: boolean;
}

export function getSessionSecret(env: Env): string {
  const DEV_DEFAULT_SECRET = 'chaos-dev-session-secret-change-in-production-32';
  if (
    !env.SESSION_SECRET ||
    env.SESSION_SECRET.length < 16 ||
    env.SESSION_SECRET === DEV_DEFAULT_SECRET
  ) {
    throw new Error('SESSION_SECRET is not configured on Cloudflare Worker.');
  }
  return env.SESSION_SECRET;
}

export function toPublicUser(record: AuthUserRecord): PublicAuthUser {
  return {
    id: record.id,
    email: record.email,
    username: record.username,
    displayName: record.displayName,
    avatarId: record.avatarId,
    isGuest: false,
    gamesPlayed: record.gamesPlayed,
    gamesWon: record.gamesWon,
    totalScore: record.totalScore,
  };
}
