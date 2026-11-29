'use client';

import { create } from 'zustand';
import type { VoiceConnectionStatus, VoiceParticipant } from '@chaos/shared';

interface VoiceStoreState {
  status: VoiceConnectionStatus;
  error: string | null;
  participants: VoiceParticipant[];
  isMuted: boolean;
  isDeafened: boolean;
  peerVolumes: Record<string, number>;
  selectedInputId: string;
  selectedOutputId: string;
  echoCancellation: boolean;
  noiseSuppression: boolean;
  autoGainControl: boolean;
  micLevel: number;

  setStatus: (status: VoiceConnectionStatus, error?: string | null) => void;
  setParticipants: (participants: VoiceParticipant[]) => void;
  upsertParticipant: (participant: VoiceParticipant) => void;
  removeParticipant: (playerId: string) => void;
  setMuted: (isMuted: boolean) => void;
  setDeafened: (isDeafened: boolean) => void;
  setPeerVolume: (playerId: string, volume: number) => void;
  setAudioConfig: (
    patch: Partial<{
      selectedInputId: string;
      selectedOutputId: string;
      echoCancellation: boolean;
      noiseSuppression: boolean;
      autoGainControl: boolean;
    }>
  ) => void;
  setMicLevel: (level: number) => void;
  resetVoice: () => void;
}

export const useVoiceStore = create<VoiceStoreState>((set) => ({
  status: 'disconnected',
  error: null,
  participants: [],
  isMuted: true,
  isDeafened: false,
  peerVolumes: {},
  selectedInputId: '',
  selectedOutputId: '',
  echoCancellation: true,
  noiseSuppression: true,
  autoGainControl: true,
  micLevel: 0,

  setStatus: (status, error = null) => set({ status, error }),

  setParticipants: (participants) => set({ participants }),

  upsertParticipant: (participant) =>
    set((s) => {
      const exists = s.participants.some((p) => p.playerId === participant.playerId);
      if (!exists) {
        return { participants: [...s.participants, participant] };
      }
      return {
        participants: s.participants.map((p) =>
          p.playerId === participant.playerId ? participant : p
        ),
      };
    }),

  removeParticipant: (playerId) =>
    set((s) => ({
      participants: s.participants.filter((p) => p.playerId !== playerId),
    })),

  setMuted: (isMuted) => set({ isMuted }),
  setDeafened: (isDeafened) => set({ isDeafened }),

  setPeerVolume: (playerId, volume) =>
    set((s) => ({
      peerVolumes: {
        ...s.peerVolumes,
        [playerId]: Math.max(0, Math.min(150, volume)),
      },
    })),

  setAudioConfig: (patch) => set((s) => ({ ...s, ...patch })),
  setMicLevel: (micLevel) => set({ micLevel }),

  resetVoice: () =>
    set({
      status: 'disconnected',
      error: null,
      isMuted: true,
      isDeafened: false,
      micLevel: 0,
    }),
}));
