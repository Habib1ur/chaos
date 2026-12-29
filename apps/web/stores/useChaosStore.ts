'use client';

import { create } from 'zustand';
import type {
  ActiveGameState,
  ChatMessage,
  GameResultSummary,
  ImposterPrivateState,
  KingsPrivateState,
  ReactionPayload,
  RoomState,
} from '@chaos/shared';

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

interface ChaosStoreState {
  room: RoomState | null;
  playerId: string | null;
  sessionToken: string | null;
  gameState: ActiveGameState | null;
  kingsPrivate: KingsPrivateState | null;
  imposterPrivate: ImposterPrivateState | null;
  results: GameResultSummary | null;
  chatMessages: ChatMessage[];
  reactions: ReactionPayload[];
  soundEnabled: boolean;
  compactUi: boolean;
  user: AuthUser | null;
  authHydrated: boolean;

  setSession: (payload: {
    room: RoomState;
    playerId: string;
    sessionToken: string;
  }) => void;
  setRoom: (room: RoomState | null) => void;
  setGameState: (state: ActiveGameState | null) => void;
  setKingsPrivate: (priv: KingsPrivateState | null) => void;
  setImposterPrivate: (priv: ImposterPrivateState | null) => void;
  setResults: (results: GameResultSummary | null) => void;
  addChatMessage: (msg: ChatMessage) => void;
  addReaction: (rx: ReactionPayload) => void;
  toggleSound: () => void;
  setSoundEnabled: (enabled: boolean) => void;
  setCompactUi: (compact: boolean) => void;
  setUser: (user: AuthUser | null) => void;
  setAuthHydrated: (hydrated: boolean) => void;
  clearRoom: () => void;
}

export const useChaosStore = create<ChaosStoreState>((set) => ({
  room: null,
  playerId: null,
  sessionToken: null,
  gameState: null,
  kingsPrivate: null,
  imposterPrivate: null,
  results: null,
  chatMessages: [],
  reactions: [],
  soundEnabled: true,
  compactUi: false,
  user: null,
  authHydrated: false,

  setSession: ({ room, playerId, sessionToken }) => {
    if (typeof window !== 'undefined') {
      sessionStorage.setItem(
        `chaos_room_${room.code}`,
        JSON.stringify({ playerId, sessionToken })
      );
    }
    set((s) => ({
      room,
      playerId,
      sessionToken,
      ...(s.room?.id !== room.id
        ? {
            gameState: null,
            kingsPrivate: null,
            imposterPrivate: null,
            results: null,
            chatMessages: [],
            reactions: [],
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

  setResults: (results) => set({ results }),

  addChatMessage: (msg) =>
    set((s) => ({
      chatMessages: [...s.chatMessages.slice(-79), msg],
    })),

  addReaction: (rx) => {
    set((s) => ({
      reactions: [...s.reactions.slice(-14), rx],
    }));
    if (typeof window !== 'undefined') {
      setTimeout(() => {
        set((s) => ({
          reactions: s.reactions.filter((r) => r.id !== rx.id),
        }));
      }, 3500);
    }
  },

  toggleSound: () =>
    set((s) => {
      const next = !s.soundEnabled;
      if (typeof window !== 'undefined') {
        localStorage.setItem('chaos_sound_muted', next ? '0' : '1');
      }
      return { soundEnabled: next };
    }),

  setSoundEnabled: (enabled) => {
    if (typeof window !== 'undefined') {
      localStorage.setItem('chaos_sound_muted', enabled ? '0' : '1');
    }
    set({ soundEnabled: enabled });
  },

  setCompactUi: (compact) => {
    if (typeof window !== 'undefined') {
      localStorage.setItem('chaos_compact_ui', compact ? '1' : '0');
    }
    set({ compactUi: compact });
  },

  setUser: (user) => set({ user }),

  setAuthHydrated: (authHydrated) => set({ authHydrated }),

  clearRoom: () =>
    set({
      room: null,
      playerId: null,
      sessionToken: null,
      gameState: null,
      kingsPrivate: null,
      imposterPrivate: null,
      results: null,
      chatMessages: [],
      reactions: [],
    }),
}));
