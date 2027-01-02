import { create } from 'zustand';
import type {
  ActiveGameState,
  ChatMessage,
  DoodlPrivateState,
  GameResultSummary,
  ImposterPrivateState,
  KingsPrivateState,
  ReactionPayload,
  RoomInvitePayload,
  RoomState,
  UnoPrivateState,
} from '@chaos/shared';
import { AUTH_TOKEN_KEY, apiFetch } from '../lib/api';
import { probeAndResolveBackend } from '../lib/backendResolver';
import { getServerUrl, hydrateServerUrl, setCustomServerUrl } from '../lib/config';
import { getChaosSocket, identifySocketWithToken, reconnectChaosSocket } from '../lib/socket';
import { getStoredItem, removeStoredItem, setStoredItem } from '../lib/storage';
import { setGlobalSoundEnabled } from '../lib/sound';

export interface AuthUser {
  id: string;
  nickname?: string;
  displayName?: string;
  username?: string;
  email?: string;
  avatarId: string;
  isGuest: boolean;
  gamesPlayed?: number;
  gamesWon?: number;
  totalScore?: number;
}

export interface ResumableRoomRef {
  code: string;
  name: string;
}

interface ChaosStoreState {
  hydrated: boolean;
  serverUrl: string;
  user: AuthUser | null;
  room: RoomState | null;
  resumableRoom: ResumableRoomRef | null;
  playerId: string | null;
  sessionToken: string | null;
  gameState: ActiveGameState | null;
  kingsPrivate: KingsPrivateState | null;
  imposterPrivate: ImposterPrivateState | null;
  doodlPrivate: DoodlPrivateState | null;
  unoPrivate: UnoPrivateState | null;
  results: GameResultSummary | null;
  chatMessages: ChatMessage[];
  reactions: ReactionPayload[];
  incomingInvite: RoomInvitePayload | null;
  pendingAlertCount: number;
  soundEnabled: boolean;

  bootstrap: () => Promise<void>;
  refreshPendingAlerts: () => Promise<void>;
  updateServerUrl: (url: string | null) => Promise<void>;
  signInGuest: (nickname: string, avatarId: string) => Promise<AuthUser>;
  signInEmail: (email: string, password: string) => Promise<AuthUser>;
  signInGoogle: (credential: string) => Promise<AuthUser>;
  signInSupabase: (accessToken: string) => Promise<AuthUser>;
  registerEmail: (payload: {
    email: string;
    username: string;
    displayName: string;
    password: string;
  }) => Promise<AuthUser>;
  updateProfile: (payload: { displayName?: string; avatarId?: string }) => Promise<void>;
  deleteAccount: () => Promise<void>;
  signOut: () => Promise<void>;

  setSession: (payload: { room: RoomState; playerId: string; sessionToken: string }) => void;
  setRoom: (room: RoomState | null) => void;
  setGameState: (state: ActiveGameState | null) => void;
  setKingsPrivate: (priv: KingsPrivateState | null) => void;
  setImposterPrivate: (priv: ImposterPrivateState | null) => void;
  setDoodlPrivate: (priv: DoodlPrivateState | null) => void;
  setUnoPrivate: (priv: UnoPrivateState | null) => void;
  setResults: (results: GameResultSummary | null) => void;
  addChatMessage: (msg: ChatMessage) => void;
  addReaction: (rx: ReactionPayload) => void;
  setIncomingInvite: (invite: RoomInvitePayload | null) => void;
  toggleSound: () => void;
  clearRoom: () => void;
}

const LAST_ACTIVE_ROOM_KEY = 'chaos_last_active_room';
const RESUMABLE_ROOM_MAX_AGE_MS = 20 * 60_000;

export function roomSessionKey(code: string): string {
  return `chaos_room_${code.toUpperCase()}`;
}

async function loadResumableRoom(): Promise<ResumableRoomRef | null> {
  try {
    const raw = await getStoredItem(LAST_ACTIVE_ROOM_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { code?: string; name?: string; savedAt?: number };
    if (!parsed.code || !parsed.savedAt) return null;
    if (Date.now() - parsed.savedAt > RESUMABLE_ROOM_MAX_AGE_MS) {
      await removeStoredItem(LAST_ACTIVE_ROOM_KEY);
      return null;
    }
    const sessionRaw = await getStoredItem(roomSessionKey(parsed.code));
    if (!sessionRaw) {
      await removeStoredItem(LAST_ACTIVE_ROOM_KEY);
      return null;
    }
    return { code: parsed.code.toUpperCase(), name: parsed.name || 'Chaos Party' };
  } catch {
    return null;
  }
}

export const useChaosStore = create<ChaosStoreState>((set, get) => ({
  hydrated: false,
  serverUrl: getServerUrl(),
  user: null,
  room: null,
  resumableRoom: null,
  playerId: null,
  sessionToken: null,
  gameState: null,
  kingsPrivate: null,
  imposterPrivate: null,
  doodlPrivate: null,
  unoPrivate: null,
  results: null,
  chatMessages: [],
  reactions: [],
  incomingInvite: null,
  pendingAlertCount: 0,
  soundEnabled: true,

  refreshPendingAlerts: async () => {
    const u = get().user;
    if (!u || u.isGuest) {
      set({ pendingAlertCount: 0 });
      return;
    }
    try {
      const [frRes, invRes] = await Promise.all([
        apiFetch<{
          ok: boolean;
          incomingRequests?: Array<{ id: string }>;
        }>('/api/friends').catch(() => null),
        apiFetch<{
          ok: boolean;
          invites?: Array<{ id: string }>;
        }>('/api/friends/invites').catch(() => null),
      ]);
      const reqCount = frRes?.ok ? (frRes.incomingRequests?.length ?? 0) : 0;
      const invCount = invRes?.ok ? (invRes.invites?.length ?? 0) : 0;
      set({ pendingAlertCount: reqCount + invCount });
    } catch {
      // ignore network error
    }
  },

  bootstrap: async () => {
    const resolvedUrl = await hydrateServerUrl();
    set({ serverUrl: resolvedUrl });
    await probeAndResolveBackend();

    const mutedPref = await getStoredItem('chaos_sound_muted');
    if (mutedPref === '1') {
      setGlobalSoundEnabled(false);
      set({ soundEnabled: false });
    }

    const resumableRoom = await loadResumableRoom();
    if (resumableRoom) {
      set({ resumableRoom });
    }

    const token = await getStoredItem(AUTH_TOKEN_KEY);
    if (token) {
      try {
        const res = await apiFetch<{ ok: boolean; user: AuthUser }>('/api/auth/me');
        if (res.ok && res.user) {
          set({ user: res.user, hydrated: true });
          getChaosSocket();
          identifySocketWithToken(token);
          return;
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : '';
        if (msg.includes('401') || msg.toLowerCase().includes('unauthorized') || msg.toLowerCase().includes('invalid')) {
          await removeStoredItem(AUTH_TOKEN_KEY);
        }
      }
    }

    getChaosSocket();
    set({ hydrated: true });
  },

  updateServerUrl: async (url) => {
    const nextUrl = await setCustomServerUrl(url);
    set({ serverUrl: nextUrl });
    reconnectChaosSocket();
    const token = await getStoredItem(AUTH_TOKEN_KEY);
    if (token) {
      identifySocketWithToken(token);
    }
  },

  signInGuest: async (nickname, avatarId) => {
    const res = await apiFetch<{ ok: boolean; user: AuthUser; token: string }>('/api/auth/guest', {
      method: 'POST',
      body: JSON.stringify({ nickname, avatarId }),
    });
    await setStoredItem(AUTH_TOKEN_KEY, res.token);
    set({ user: res.user });
    identifySocketWithToken(res.token);
    return res.user;
  },

  signInEmail: async (email, password) => {
    const res = await apiFetch<{ ok: boolean; user: AuthUser; token: string }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    await setStoredItem(AUTH_TOKEN_KEY, res.token);
    set({ user: res.user });
    identifySocketWithToken(res.token);
    return res.user;
  },

  signInGoogle: async (credential) => {
    const res = await apiFetch<{ ok: boolean; user: AuthUser; token: string }>(
      '/api/auth/google',
      {
        method: 'POST',
        body: JSON.stringify({ credential }),
      }
    );
    await setStoredItem(AUTH_TOKEN_KEY, res.token);
    set({ user: res.user });
    identifySocketWithToken(res.token);
    return res.user;
  },

  signInSupabase: async (accessToken) => {
    const res = await apiFetch<{ ok: boolean; user: AuthUser; token: string }>(
      '/api/auth/supabase',
      {
        method: 'POST',
        body: JSON.stringify({ accessToken }),
      }
    );
    await setStoredItem(AUTH_TOKEN_KEY, res.token);
    set({ user: res.user });
    identifySocketWithToken(res.token);
    return res.user;
  },

  registerEmail: async (payload) => {
    const res = await apiFetch<{ ok: boolean; user: AuthUser; token: string }>(
      '/api/auth/register',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    );
    await setStoredItem(AUTH_TOKEN_KEY, res.token);
    set({ user: res.user });
    identifySocketWithToken(res.token);
    return res.user;
  },

  updateProfile: async (payload) => {
    const current = get().user;
    if (!current) return;
    if (current.isGuest) {
      set({
        user: {
          ...current,
          nickname: payload.displayName ?? current.nickname,
          displayName: payload.displayName ?? current.displayName,
          avatarId: payload.avatarId ?? current.avatarId,
        },
      });
      return;
    }
    const res = await apiFetch<{ ok: boolean; user: AuthUser; token?: string }>(
      '/api/auth/profile',
      {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }
    );
    if (res.token) {
      await setStoredItem(AUTH_TOKEN_KEY, res.token);
      identifySocketWithToken(res.token);
    }
    set({ user: res.user });
  },

  signOut: async () => {
    await removeStoredItem(AUTH_TOKEN_KEY);
    set({ user: null, pendingAlertCount: 0 });
    reconnectChaosSocket();
  },

  deleteAccount: async () => {
    const current = get().user;
    if (current && !current.isGuest) {
      await apiFetch<{ ok: boolean }>('/api/auth/account', {
        method: 'DELETE',
      });
    }
    await removeStoredItem(AUTH_TOKEN_KEY);
    set({ user: null, pendingAlertCount: 0 });
    reconnectChaosSocket();
  },

  setSession: ({ room, playerId, sessionToken }) => {
    void setStoredItem(
      roomSessionKey(room.code),
      JSON.stringify({ playerId, sessionToken })
    );
    void setStoredItem(
      LAST_ACTIVE_ROOM_KEY,
      JSON.stringify({ code: room.code, name: room.name, savedAt: Date.now() })
    );
    set((s) => ({
      room,
      resumableRoom: { code: room.code, name: room.name },
      playerId,
      sessionToken,
      ...(s.room?.id !== room.id
        ? {
            results: null,
            chatMessages: [],
            reactions: [],
            kingsPrivate: null,
            imposterPrivate: null,
            doodlPrivate: null,
            unoPrivate: null,
          }
        : room.status !== 'results'
          ? { results: null }
          : {}),
    }));
  },

  setRoom: (room) => set({ room }),
  setGameState: (gameState) => set({ gameState }),
  setKingsPrivate: (kingsPrivate) => set({ kingsPrivate }),
  setImposterPrivate: (imposterPrivate) => set({ imposterPrivate }),
  setDoodlPrivate: (doodlPrivate) => set({ doodlPrivate }),
  setUnoPrivate: (unoPrivate) => set({ unoPrivate }),
  setResults: (results) => set({ results }),

  addChatMessage: (msg) =>
    set((s) => ({
      chatMessages: [...s.chatMessages.slice(-79), msg],
    })),

  addReaction: (rx) => {
    set((s) => ({
      reactions: [...s.reactions.slice(-11), rx],
    }));
    setTimeout(() => {
      set((s) => ({
        reactions: s.reactions.filter((r) => r.id !== rx.id),
      }));
    }, 3400);
  },

  setIncomingInvite: (incomingInvite) => set({ incomingInvite }),

  toggleSound: () =>
    set((s) => {
      const next = !s.soundEnabled;
      setGlobalSoundEnabled(next);
      void setStoredItem('chaos_sound_muted', next ? '0' : '1');
      return { soundEnabled: next };
    }),

  clearRoom: () => {
    void removeStoredItem(LAST_ACTIVE_ROOM_KEY);
    set({
      room: null,
      resumableRoom: null,
      playerId: null,
      sessionToken: null,
      gameState: null,
      kingsPrivate: null,
      imposterPrivate: null,
      doodlPrivate: null,
      unoPrivate: null,
      results: null,
      chatMessages: [],
      reactions: [],
    });
  },
}));
