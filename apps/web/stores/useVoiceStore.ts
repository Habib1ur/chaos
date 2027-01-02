'use client';

import { create } from 'zustand';
import type {
  VoiceConnectionStatus,
  VoiceParticipant,
  VoiceSpoilerAlertPayload,
} from '@chaos/shared';

interface VoiceStoreState {
  status: VoiceConnectionStatus;
  error: string | null;
  transport: 'sfu' | 'p2p' | 'none';
  iceState: 'connecting' | 'connected' | 'failed';
  participants: VoiceParticipant[];
  isMuted: boolean;
  isVoiceBanned: boolean;
  voiceBanReason: string | null;
  spoilerAlert: VoiceSpoilerAlertPayload | null;
  isDeafened: boolean;
  peerVolumes: Record<string, number>;
  selectedInputId: string;
  selectedOutputId: string;
  echoCancellation: boolean;
  noiseSuppression: boolean;
  autoGainControl: boolean;
  micLevel: number;

  setStatus: (status: VoiceConnectionStatus, error?: string | null) => void;
  setTransport: (transport: 'sfu' | 'p2p' | 'none') => void;
  setIceState: (iceState: 'connecting' | 'connected' | 'failed') => void;
  setParticipants: (participants: VoiceParticipant[]) => void;
  upsertParticipant: (participant: VoiceParticipant) => void;
  removeParticipant: (playerId: string) => void;
  setMuted: (isMuted: boolean) => void;
  setVoiceBan: (isVoiceBanned: boolean, reason?: string | null) => void;
  setSpoilerAlert: (alert: VoiceSpoilerAlertPayload | null) => void;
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
  transport: 'none',
  iceState: 'connecting',
  participants: [],
  isMuted: true,
  isVoiceBanned: false,
  voiceBanReason: null,
  spoilerAlert: null,
  isDeafened: false,
  peerVolumes: {},
  selectedInputId: '',
  selectedOutputId: '',
  echoCancellation: true,
  noiseSuppression: true,
  autoGainControl: false,
  micLevel: 0,

  setStatus: (status, error = null) => set({ status, error }),
  setTransport: (transport) => set({ transport }),
  setIceState: (iceState) => set({ iceState }),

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
  setVoiceBan: (isVoiceBanned, reason = null) =>
    set((s) => ({
      isVoiceBanned,
      voiceBanReason: isVoiceBanned ? reason : null,
      isMuted: isVoiceBanned ? true : s.isMuted,
    })),
  setSpoilerAlert: (spoilerAlert) => set({ spoilerAlert }),
  setDeafened: (isDeafened) => set({ isDeafened }),

  setPeerVolume: (playerId, volume) =>
    set((s) => ({
      peerVolumes: {
        ...s.peerVolumes,
        [playerId]: Math.max(0, Math.min(100, volume)),
      },
    })),

  setAudioConfig: (patch) => set((s) => ({ ...s, ...patch })),
  setMicLevel: (micLevel) => set({ micLevel }),

  resetVoice: () =>
    set({
      status: 'disconnected',
      error: null,
      transport: 'none',
      iceState: 'connecting',
      participants: [],
      isMuted: true,
      isVoiceBanned: false,
      voiceBanReason: null,
      spoilerAlert: null,
      isDeafened: false,
      micLevel: 0,
    }),
}));
