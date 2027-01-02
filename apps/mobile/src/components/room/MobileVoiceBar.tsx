import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Linking,
  NativeModules,
  PermissionsAndroid,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {
  AudioQuality,
  IOSOutputFormat,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioRecorder,
  type RecordingOptions,
} from 'expo-audio';
import Ionicons from '@expo/vector-icons/Ionicons';
import type {
  IceServerConfig,
  VoiceParticipant,
  VoiceSpoilerAlertPayload,
} from '@chaos/shared';
import { getChaosSocket } from '../../lib/socket';
import { getActiveBackendUrl } from '../../lib/backendResolver';
import { AUTH_TOKEN_KEY } from '../../lib/api';
import { getStoredItem } from '../../lib/storage';
import { useChaosStore } from '../../stores/useChaosStore';
import { colors } from '../../theme/colors';
import { triggerHaptic } from '../../lib/feedback';
import { chaosSound, setVoiceCallAudioActive } from '../../lib/sound';
import { showArcadeAlert } from '../arcade/ArcadeAlertHost';

interface SfuTrackRef {
  playerId: string;
  sessionId: string;
  trackName: string;
}

interface CfTracksRes {
  requiresImmediateRenegotiation?: boolean;
  sessionDescription?: { type: string; sdp: string };
  tracks?: Array<{ mid?: string; errorCode?: string; errorDescription?: string }>;
  errorCode?: string;
  errorDescription?: string;
}

interface NativeAudioTrack {
  id: string;
  kind?: string;
  enabled: boolean;
  stop: () => void;
  _setVolume?: (volume: number) => void;
}

interface NativeMediaStream {
  id: string;
  getAudioTracks: () => NativeAudioTrack[];
  getTracks: () => Array<{ stop: () => void }>;
  release?: () => void;
}

interface NativeTrackEvent {
  track?: NativeAudioTrack;
  streams?: NativeMediaStream[];
  transceiver?: { mid: string | null };
}

interface NativePeerConnection {
  localDescription: { type: string; sdp: string } | null;
  remoteDescription: { type: string; sdp: string } | null;
  signalingState?: string;
  connectionState?: string;
  iceConnectionState?: string;
  iceGatheringState?: string;
  addTransceiver: (
    track: unknown,
    init: { direction: string; streamIds?: string[] }
  ) => { mid: string | null; sender?: { track?: { id?: string } | null } };
  addTrack: (track: unknown, stream: NativeMediaStream) => unknown;
  getTransceivers?: () => Array<{
    mid: string | null;
    sender?: { track?: { id?: string } | null };
  }>;
  createOffer: () => Promise<{ type: string; sdp: string }>;
  createAnswer: () => Promise<{ type: string; sdp: string }>;
  setLocalDescription: (desc: unknown) => Promise<void>;
  setRemoteDescription: (desc: unknown) => Promise<void>;
  addIceCandidate: (candidate: unknown) => Promise<void>;
  restartIce?: () => void;
  getStats?: (selector?: unknown) => Promise<unknown>;
  addEventListener?: (type: string, listener: (ev: unknown) => void) => void;
  removeEventListener?: (type: string, listener: (ev: unknown) => void) => void;
  close: () => void;
  ontrack: ((e: NativeTrackEvent) => void) | null;
  onicecandidate: ((e: { candidate?: { toJSON?: () => unknown } | null }) => void) | null;
  onconnectionstatechange: (() => void) | null;
  oniceconnectionstatechange: (() => void) | null;
  onicegatheringstatechange: (() => void) | null;
}

interface WebRtcModule {
  RTCPeerConnection: new (config: unknown) => NativePeerConnection;
  RTCSessionDescription: new (init: { type: string; sdp: string }) => unknown;
  RTCIceCandidate: new (init: unknown) => unknown;
  mediaDevices: {
    getUserMedia: (constraints: unknown) => Promise<NativeMediaStream>;
  };
}

interface MobileVoiceContextValue {
  status: 'idle' | 'connecting' | 'connected';
  iceState: 'connecting' | 'connected' | 'failed';
  transport: 'sfu' | 'p2p' | 'none';
  isMuted: boolean;
  isVoiceBanned: boolean;
  voiceBanReason: string | null;
  spoilerAlert: VoiceSpoilerAlertPayload | null;
  speakerOn: boolean;
  participants: VoiceParticipant[];
  handleJoin: () => void;
  handleLeave: () => void;
  handleCancel: () => void;
  handleToggleMute: () => void;
  handleToggleSpeaker: () => void;
  handleHostBanSpoiler: (targetPlayerId: string) => void;
  handleHostUnmute: (targetPlayerId: string) => void;
  dismissSpoilerAlert: () => void;
}

const MobileVoiceContext = createContext<MobileVoiceContextValue | null>(null);
const RETRY_DELAYS_MS = [600, 1500, 3000, 5000, 8000] as const;

const MOBILE_SPOILER_RECORDING_OPTIONS: RecordingOptions = {
  extension: '.m4a',
  sampleRate: 16000,
  numberOfChannels: 1,
  bitRate: 32000,
  isMeteringEnabled: true,
  android: {
    outputFormat: 'mpeg4',
    audioEncoder: 'aac',
    audioSource: 'voice_recognition',
  },
  ios: {
    outputFormat: IOSOutputFormat.MPEG4AAC,
    audioQuality: AudioQuality.LOW,
    linearPCMBitDepth: 16,
    linearPCMIsBigEndian: false,
    linearPCMIsFloat: false,
  },
  web: {
    mimeType: 'audio/webm',
    bitsPerSecond: 32000,
  },
};

function tuneOpusSdp(sdp: string): string {
  if (!sdp) return sdp;
  const match = sdp.match(/a=rtpmap:(\d+)\s+opus\/48000/i);
  if (!match) return sdp;
  const pt = match[1];
  const desired: Record<string, string> = {
    minptime: '10',
    useinbandfec: '1',
    usedtx: '1',
    maxaveragebitrate: '32000',
    maxplaybackrate: '48000',
    'sprop-maxcapturerate': '48000',
    stereo: '0',
  };
  const fmtpRe = new RegExp(`a=fmtp:${pt} ([^\\r\\n]+)`, 'g');
  if (fmtpRe.test(sdp)) {
    return sdp.replace(new RegExp(`a=fmtp:${pt} ([^\\r\\n]+)`, 'g'), (_m, params: string) => {
      const kv = new Map<string, string>();
      for (const part of params.split(';')) {
        const trimmed = part.trim();
        if (!trimmed) continue;
        const eq = trimmed.indexOf('=');
        if (eq > 0) kv.set(trimmed.slice(0, eq).trim(), trimmed.slice(eq + 1).trim());
        else kv.set(trimmed, '');
      }
      for (const [k, v] of Object.entries(desired)) kv.set(k, v);
      return `a=fmtp:${pt} ${Array.from(kv.entries())
        .map(([k, v]) => (v === '' ? k : `${k}=${v}`))
        .join(';')}`;
    });
  }
  const paramStr = Object.entries(desired)
    .map(([k, v]) => `${k}=${v}`)
    .join(';');
  return sdp.replace(
    new RegExp(`(a=rtpmap:${pt}[^\\r\\n]+\\r?\\n)`),
    `$1a=fmtp:${pt} ${paramStr}\r\n`
  );
}

function readLocalFileArrayBuffer(uri: string): Promise<ArrayBuffer> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('GET', uri, true);
    xhr.responseType = 'arraybuffer';
    xhr.onload = () => {
      if (xhr.response instanceof ArrayBuffer) {
        resolve(xhr.response);
      } else {
        reject(new Error('Empty audio buffer'));
      }
    };
    xhr.onerror = () => reject(new Error('Failed to read local audio clip'));
    xhr.send(null);
  });
}

function cloneIceServers(servers: IceServerConfig[]): IceServerConfig[] {
  const base: IceServerConfig[] =
    servers.length > 0
      ? servers.map((s) => ({
          ...s,
          urls: Array.isArray(s.urls) ? [...s.urls] : s.urls,
        }))
      : [
          {
            urls: [
              'stun:stun.cloudflare.com:3478',
              'stun:stun.l.google.com:19302',
              'stun:stun1.l.google.com:19302',
            ],
          },
        ];

  const hasCloudflareStun = base.some((s) => {
    const list = Array.isArray(s.urls) ? s.urls : [s.urls];
    return list.some((u) => u.toLowerCase().includes('stun.cloudflare.com'));
  });
  if (!hasCloudflareStun) {
    base.unshift({ urls: 'stun:stun.cloudflare.com:3478' });
  }
  return base;
}

function waitForIceGathering(pc: NativePeerConnection, timeoutMs = 1200): Promise<void> {
  if (pc.iceGatheringState === 'complete') return Promise.resolve();
  return new Promise((resolve) => {
    let done = false;
    let softTimer: ReturnType<typeof setTimeout> | null = null;
    const useEvents =
      typeof pc.addEventListener === 'function' && typeof pc.removeEventListener === 'function';
    const prevGather = useEvents ? null : pc.onicegatheringstatechange;
    const prevCand = useEvents ? null : pc.onicecandidate;
    const onGather = () => {
      if (pc.iceGatheringState === 'complete') finish();
    };
    const onCand = (ev: unknown) => {
      const rec = ev as { candidate?: unknown } | null;
      if (!rec?.candidate) {
        finish();
      } else if (!softTimer) {
        softTimer = setTimeout(finish, 250);
      }
    };
    const finish = () => {
      if (done) return;
      done = true;
      clearTimeout(hardTimer);
      if (softTimer) clearTimeout(softTimer);
      if (useEvents) {
        pc.removeEventListener?.('icegatheringstatechange', onGather);
        pc.removeEventListener?.('icecandidate', onCand);
      } else {
        pc.onicegatheringstatechange = prevGather;
        pc.onicecandidate = prevCand;
      }
      resolve();
    };
    if (useEvents) {
      pc.addEventListener?.('icegatheringstatechange', onGather);
      pc.addEventListener?.('icecandidate', onCand);
    } else {
      pc.onicegatheringstatechange = () => {
        prevGather?.();
        onGather();
      };
      pc.onicecandidate = (ev) => {
        prevCand?.(ev);
        onCand(ev);
      };
    }
    const hardTimer = setTimeout(finish, timeoutMs);
  });
}

function waitForIceConnected(pc: NativePeerConnection, timeoutMs = 2500): Promise<void> {
  if (
    pc.iceConnectionState === 'connected' ||
    pc.iceConnectionState === 'completed' ||
    pc.iceConnectionState === 'failed' ||
    pc.iceConnectionState === 'closed'
  ) {
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    let done = false;
    const useEvents =
      typeof pc.addEventListener === 'function' && typeof pc.removeEventListener === 'function';
    const prevIce = useEvents ? null : pc.oniceconnectionstatechange;
    const onIce = () => {
      const s = pc.iceConnectionState;
      if (s === 'connected' || s === 'completed' || s === 'failed' || s === 'closed') {
        finish();
      }
    };
    const finish = () => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      if (useEvents) {
        pc.removeEventListener?.('iceconnectionstatechange', onIce);
      } else {
        pc.oniceconnectionstatechange = prevIce;
      }
      resolve();
    };
    if (useEvents) {
      pc.addEventListener?.('iceconnectionstatechange', onIce);
    } else {
      pc.oniceconnectionstatechange = () => {
        prevIce?.();
        onIce();
      };
    }
    const timer = setTimeout(finish, timeoutMs);
  });
}

function loadWebRtc(): WebRtcModule | null {
  if (!NativeModules.WebRTCModule) {
    return null;
  }
  try {
    // Dynamically loaded so Expo Go / older binaries without the native module don't crash
    return require('react-native-webrtc') as WebRtcModule;
  } catch {
    return null;
  }
}

async function applyVoiceAudioMode(useSpeaker: boolean): Promise<void> {
  try {
    await setAudioModeAsync({
      playsInSilentMode: true,
      allowsRecording: true,
      shouldRouteThroughEarpiece: !useSpeaker,
      interruptionMode: 'mixWithOthers',
    });
  } catch {
    // Ignore on platforms/devices that reject partial audio mode updates
  }
}

async function requestMicPermission(): Promise<{ granted: boolean; permanent: boolean }> {
  if (Platform.OS === 'android') {
    try {
      const res = await PermissionsAndroid.request(
        PermissionsAndroid.PERMISSIONS.RECORD_AUDIO,
        {
          title: 'Microphone Permission',
          message: 'CHAOS needs microphone access so you can talk with your squad in live rooms.',
          buttonPositive: 'Allow',
          buttonNegative: 'Deny',
        }
      );
      return {
        granted: res === PermissionsAndroid.RESULTS.GRANTED,
        permanent: res === PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN,
      };
    } catch {
      return { granted: false, permanent: false };
    }
  }
  try {
    const res = await requestRecordingPermissionsAsync();
    return {
      granted: Boolean(res?.granted),
      permanent: Boolean(res && !res.granted && res.canAskAgain === false),
    };
  } catch {
    return { granted: true, permanent: false };
  }
}

interface AudioEnergySample {
  level: number;
  totalEnergy: number | null;
  totalDuration: number | null;
}

function readAudioLevelFromStats(stats: unknown): AudioEnergySample {
  const result: AudioEnergySample = { level: 0, totalEnergy: null, totalDuration: null };
  if (!stats) return result;

  const inspectEntry = (entry: unknown) => {
    if (!entry || typeof entry !== 'object') return;
    const rec = entry as Record<string, unknown>;
    const type = rec.type;
    if (type !== 'media-source' && type !== 'outbound-rtp') return;
    const kind = rec.kind ?? rec.mediaType;
    if (kind !== undefined && kind !== 'audio') return;
    const level = Number(rec.audioLevel ?? 0);
    if (Number.isFinite(level) && level > result.level) {
      result.level = level;
    }
    const energy = Number(rec.totalAudioEnergy);
    const dur = Number(rec.totalSamplesDuration);
    if (Number.isFinite(energy) && Number.isFinite(dur) && dur > 0) {
      result.totalEnergy = energy;
      result.totalDuration = dur;
    }
  };

  if (stats instanceof Map) {
    stats.forEach((v) => inspectEntry(v));
  } else if (typeof stats === 'object') {
    for (const v of Object.values(stats as Record<string, unknown>)) {
      inspectEntry(v);
    }
  }
  return result;
}

export function MobileVoiceProvider({ children }: { children: React.ReactNode }) {
  const playerId = useChaosStore((s) => s.playerId);
  const roomCode = useChaosStore((s) => s.room?.code ?? null);
  const activeGameId = useChaosStore((s) =>
    s.room?.status === 'playing' ? s.room.selectedGame : null
  );
  const activeGamePhase = useChaosStore((s) => {
    const gs = s.gameState as { phase?: string } | null;
    return gs?.phase ?? null;
  });
  const imposterRole = useChaosStore((s) => s.imposterPrivate?.role ?? null);
  const spoilerRecorder = useAudioRecorder(MOBILE_SPOILER_RECORDING_OPTIONS);
  const spoilerRecorderRef = useRef(spoilerRecorder);
  spoilerRecorderRef.current = spoilerRecorder;
  const [status, setStatus] = useState<'idle' | 'connecting' | 'connected'>('idle');
  const [iceState, setIceState] = useState<'connecting' | 'connected' | 'failed'>('connecting');
  const [transport, setTransport] = useState<'sfu' | 'p2p' | 'none'>('none');
  const [isMuted, setIsMuted] = useState(true);
  const [isVoiceBanned, setIsVoiceBanned] = useState(false);
  const [voiceBanReason, setVoiceBanReason] = useState<string | null>(null);
  const [spoilerAlert, setSpoilerAlert] = useState<VoiceSpoilerAlertPayload | null>(null);
  const [speakerOn, setSpeakerOn] = useState(true);
  const isVoiceBannedRef = useRef(false);
  isVoiceBannedRef.current = isVoiceBanned;
  const [participants, setParticipants] = useState<VoiceParticipant[]>([]);

  const pcRef = useRef<NativePeerConnection | null>(null);
  const peersRef = useRef<Map<string, NativePeerConnection>>(new Map());
  const pendingIceRef = useRef<Map<string, unknown[]>>(new Map());
  const remoteStreamsRef = useRef<Map<string, unknown>>(new Map());
  const midToPlayerIdRef = useRef<Map<string, string>>(new Map());
  const knownSfuTracksRef = useRef<Map<string, SfuTrackRef>>(new Map());
  const participantsRef = useRef<VoiceParticipant[]>([]);
  const iceServersRef = useRef<IceServerConfig[]>([]);
  const streamRef = useRef<NativeMediaStream | null>(null);
  const sessionIdRef = useRef<string | null>(null);
  const localTrackNameRef = useRef<string | null>(null);
  const modeRef = useRef<'none' | 'sfu' | 'p2p'>('none');
  const subscribedRef = useRef<Set<string>>(new Set());
  const retryTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());
  const reconnectVoiceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pullChainRef = useRef<Promise<void>>(Promise.resolve());
  const speakingTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const lastSpeakingRef = useRef(false);
  const silentTicksRef = useRef(0);
  const prevEnergyRef = useRef<{ energy: number; duration: number } | null>(null);
  const sawWebRtcStatsEnergyRef = useRef(false);
  const attemptSeqRef = useRef(0);
  const statusRef = useRef<'idle' | 'connecting' | 'connected'>('idle');
  const isMutedRef = useRef(true);
  const speakerOnRef = useRef(true);
  statusRef.current = status;
  isMutedRef.current = isMuted;
  speakerOnRef.current = speakerOn;
  participantsRef.current = participants;

  const postSfu = useCallback(
    async <T,>(path: string, method: 'POST' | 'PUT', body?: unknown): Promise<T> => {
      const base = getActiveBackendUrl().replace(/\/+$/, '');
      const token =
        useChaosStore.getState().sessionToken || (await getStoredItem(AUTH_TOKEN_KEY));
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 6000);
      try {
        const res = await fetch(`${base}/api/sfu${path}`, {
          method,
          headers: {
            'Content-Type': 'application/json',
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: body === undefined ? undefined : JSON.stringify(body),
          signal: controller.signal,
        });
        if (!res.ok) {
          const snippet = (await res.text().catch(() => '')).slice(0, 140);
          throw new Error(`SFU ${res.status}${snippet ? `: ${snippet}` : ''}`);
        }
        return (await res.json()) as T;
      } finally {
        clearTimeout(timer);
      }
    },
    []
  );

  const applyRemoteGain = useCallback((useSpeaker: boolean) => {
    // WebRTC org.webrtc.AudioTrack.setVolume supports 0.0..10.0 (1.0 is often quiet on phone speakers)
    const gain = 1.0;
    void useSpeaker;
    for (const item of remoteStreamsRef.current.values()) {
      const obj = item as {
        _setVolume?: (v: number) => void;
        getAudioTracks?: () => NativeAudioTrack[];
      };
      if (typeof obj.getAudioTracks === 'function') {
        for (const t of obj.getAudioTracks()) t._setVolume?.(gain);
      } else {
        obj._setVolume?.(gain);
      }
    }
  }, []);

  const retainRemoteTrack = useCallback((key: string, ev: NativeTrackEvent) => {
    const gain = 1.0;
    if (ev.track) {
      ev.track.enabled = true;
      ev.track._setVolume?.(gain);
    }
    if (Array.isArray(ev.streams) && ev.streams.length > 0) {
      for (const s of ev.streams) {
        for (const t of s.getAudioTracks?.() ?? []) {
          t.enabled = true;
          t._setVolume?.(gain);
        }
      }
      remoteStreamsRef.current.set(key, ev.streams[0]);
    } else if (ev.track) {
      remoteStreamsRef.current.set(key, ev.track);
    }
  }, []);

  const syncAggregateIceState = useCallback(() => {
    if (modeRef.current === 'sfu' && pcRef.current) {
      const s = pcRef.current.iceConnectionState || pcRef.current.connectionState || '';
      if (s === 'connected' || s === 'completed') {
        setIceState('connected');
      } else if (s === 'failed' || s === 'disconnected') {
        setIceState('failed');
      } else {
        setIceState('connecting');
      }
      return;
    }
    if (modeRef.current === 'p2p' || peersRef.current.size > 0) {
      const pcs = Array.from(peersRef.current.values());
      if (pcs.length === 0) {
        setIceState('connecting');
        return;
      }
      const states = pcs.map((p) => p.iceConnectionState || p.connectionState || '');
      if (states.some((s) => s === 'connected' || s === 'completed')) {
        setIceState('connected');
      } else if (states.every((s) => s === 'failed' || s === 'closed')) {
        setIceState('failed');
      } else {
        setIceState('connecting');
      }
    }
  }, []);

  const cleanupPeer = useCallback((targetId: string, clearPendingIce = true) => {
    const pc = peersRef.current.get(targetId);
    if (pc) {
      try {
        pc.ontrack = null;
        pc.onicecandidate = null;
        pc.onconnectionstatechange = null;
        pc.oniceconnectionstatechange = null;
        pc.onicegatheringstatechange = null;
        pc.close();
      } catch {
        // ignore
      }
      peersRef.current.delete(targetId);
    }
    if (clearPendingIce) {
      pendingIceRef.current.delete(targetId);
    }
    remoteStreamsRef.current.delete(`p2p:${targetId}`);
  }, []);

  const stopSpeakingMonitor = useCallback(() => {
    if (speakingTimerRef.current) {
      clearInterval(speakingTimerRef.current);
      speakingTimerRef.current = null;
    }
    if (lastSpeakingRef.current) {
      lastSpeakingRef.current = false;
      silentTicksRef.current = 0;
      getChaosSocket().emit('voice:speaking', { isSpeaking: false });
    }
  }, []);

  const startSpeakingMonitor = useCallback(() => {
    if (speakingTimerRef.current) clearInterval(speakingTimerRef.current);
    speakingTimerRef.current = setInterval(() => {
      if (isMutedRef.current) {
        if (lastSpeakingRef.current) {
          lastSpeakingRef.current = false;
          silentTicksRef.current = 0;
          getChaosSocket().emit('voice:speaking', { isSpeaking: false });
          const meId = useChaosStore.getState().playerId;
          if (meId) {
            setParticipants((prev) =>
              prev.map((p) => (p.playerId === meId ? { ...p, isSpeaking: false } : p))
            );
          }
        }
        return;
      }

      const connectedPeerPc = Array.from(peersRef.current.values()).find(
        (p) => p.iceConnectionState === 'connected' || p.iceConnectionState === 'completed'
      );
      const activePc =
        pcRef.current ?? connectedPeerPc ?? peersRef.current.values().next().value ?? null;
      if (!activePc || typeof activePc.getStats !== 'function') return;

      const localAudioTrack = streamRef.current?.getAudioTracks?.()[0];
      const statsPromise = localAudioTrack
        ? activePc.getStats(localAudioTrack).catch(() => activePc.getStats?.())
        : activePc.getStats();

      void statsPromise
        .then((stats) => {
          const sample = readAudioLevelFromStats(stats);
          let effectiveLevel = sample.level;
          if (sample.totalEnergy !== null && sample.totalDuration !== null) {
            const prev = prevEnergyRef.current;
            if (prev && sample.totalDuration > prev.duration && sample.totalEnergy >= prev.energy) {
              const dt = sample.totalDuration - prev.duration;
              const de = sample.totalEnergy - prev.energy;
              const rms = Math.sqrt(Math.max(0, de / dt));
              if (rms > effectiveLevel) effectiveLevel = rms;
              if (de > 0) sawWebRtcStatsEnergyRef.current = true;
            }
            prevEnergyRef.current = { energy: sample.totalEnergy, duration: sample.totalDuration };
          }
          if (sample.level > 0.001) {
            sawWebRtcStatsEnergyRef.current = true;
          }
          const speakingNow = effectiveLevel > 0.01;
          const meId = useChaosStore.getState().playerId;

          if (speakingNow) {
            silentTicksRef.current = 0;
            if (!lastSpeakingRef.current) {
              lastSpeakingRef.current = true;
              getChaosSocket().emit('voice:speaking', { isSpeaking: true });
              if (meId) {
                setParticipants((prev) =>
                  prev.map((p) =>
                    p.playerId === meId ? { ...p, isSpeaking: true } : p
                  )
                );
              }
            }
          } else {
            silentTicksRef.current += 1;
            if (lastSpeakingRef.current && silentTicksRef.current >= 2) {
              lastSpeakingRef.current = false;
              getChaosSocket().emit('voice:speaking', { isSpeaking: false });
              if (meId) {
                setParticipants((prev) =>
                  prev.map((p) =>
                    p.playerId === meId ? { ...p, isSpeaking: false } : p
                  )
                );
              }
            }
          }
        })
        .catch(() => {
          // ignore stats errors on closed connections
        });
    }, 350);
  }, []);

  const cleanup = useCallback(() => {
    stopSpeakingMonitor();
    if (reconnectVoiceTimerRef.current) {
      clearTimeout(reconnectVoiceTimerRef.current);
      reconnectVoiceTimerRef.current = null;
    }
    for (const timer of retryTimersRef.current.values()) {
      clearTimeout(timer);
    }
    retryTimersRef.current.clear();

    sessionIdRef.current = null;
    localTrackNameRef.current = null;
    modeRef.current = 'none';
    subscribedRef.current.clear();
    midToPlayerIdRef.current.clear();
    knownSfuTracksRef.current.clear();
    setTransport('none');
    setIceState('connecting');

    if (pcRef.current) {
      try {
        pcRef.current.ontrack = null;
        pcRef.current.onicecandidate = null;
        pcRef.current.onconnectionstatechange = null;
        pcRef.current.oniceconnectionstatechange = null;
        pcRef.current.onicegatheringstatechange = null;
        pcRef.current.close();
      } catch {
        // ignore
      }
      pcRef.current = null;
    }

    for (const peerId of Array.from(peersRef.current.keys())) {
      cleanupPeer(peerId);
    }
    pendingIceRef.current.clear();
    remoteStreamsRef.current.clear();

    if (streamRef.current) {
      try {
        for (const t of streamRef.current.getTracks()) t.stop();
        streamRef.current.release?.();
      } catch {
        // ignore
      }
      streamRef.current = null;
    }

    void setAudioModeAsync({
      playsInSilentMode: true,
      allowsRecording: false,
      shouldRouteThroughEarpiece: false,
      interruptionMode: 'mixWithOthers',
    }).catch(() => {});

    prevEnergyRef.current = null;
    sawWebRtcStatsEnergyRef.current = false;
    setVoiceCallAudioActive(false);
    setIsMuted(true);
    setStatus('idle');
  }, [cleanupPeer, stopSpeakingMonitor]);

  const deleteSubscribedForPlayer = useCallback(
    (targetId: string) => {
      const prefix = `${targetId}:`;
      for (const key of Array.from(subscribedRef.current)) {
        if (key.startsWith(prefix)) {
          subscribedRef.current.delete(key);
        }
      }
      for (const [key, timer] of Array.from(retryTimersRef.current.entries())) {
        if (key.startsWith(prefix)) {
          clearTimeout(timer);
          retryTimersRef.current.delete(key);
        }
      }
      const midsToClose: string[] = [];
      for (const [mid, pid] of Array.from(midToPlayerIdRef.current.entries())) {
        if (pid === targetId) {
          midsToClose.push(mid);
          midToPlayerIdRef.current.delete(mid);
          const streamOrTrack = remoteStreamsRef.current.get(`sfu:${mid}`) as
            | { enabled?: boolean; getAudioTracks?: () => NativeAudioTrack[] }
            | undefined;
          if (streamOrTrack) {
            if (typeof streamOrTrack.getAudioTracks === 'function') {
              for (const t of streamOrTrack.getAudioTracks()) t.enabled = false;
            } else if (typeof streamOrTrack.enabled === 'boolean') {
              streamOrTrack.enabled = false;
            }
            remoteStreamsRef.current.delete(`sfu:${mid}`);
          }
        }
      }
      const sid = sessionIdRef.current;
      if (midsToClose.length > 0 && sid && pcRef.current) {
        void postSfu(`/sessions/${sid}/tracks/close`, 'PUT', {
          tracks: midsToClose.map((mid) => ({ mid })),
          force: true,
        }).catch(() => {});
      }
    },
    [postSfu]
  );

  const subscribeTrack = useCallback(
    (webrtc: WebRtcModule, ref: SfuTrackRef, attempt = 0) => {
      const subKey = `${ref.playerId}:${ref.sessionId}:${ref.trackName}`;
      const expectedSid = sessionIdRef.current;
      const expectedPc = pcRef.current;
      if (!expectedSid || !expectedPc || subscribedRef.current.has(subKey)) return;
      subscribedRef.current.add(subKey);

      pullChainRef.current = pullChainRef.current
        .then(async () => {
          if (
            sessionIdRef.current !== expectedSid ||
            pcRef.current !== expectedPc ||
            expectedPc.signalingState === 'closed'
          ) {
            return;
          }

          const pullRes = await postSfu<CfTracksRes>(`/sessions/${expectedSid}/tracks/new`, 'POST', {
            tracks: [
              {
                location: 'remote',
                sessionId: ref.sessionId,
                trackName: ref.trackName,
              },
            ],
          });

          if (
            sessionIdRef.current !== expectedSid ||
            pcRef.current !== expectedPc ||
            expectedPc.signalingState === 'closed'
          ) {
            return;
          }

          const trackErr = pullRes.tracks?.find((t) => Boolean(t.errorCode));
          if (pullRes.errorCode || trackErr) {
            throw new Error(
              trackErr?.errorDescription ||
                trackErr?.errorCode ||
                pullRes.errorDescription ||
                pullRes.errorCode ||
                'SFU track pull failed'
            );
          }

          for (const t of pullRes.tracks ?? []) {
            if (t.mid && !t.errorCode) {
              midToPlayerIdRef.current.set(t.mid, ref.playerId);
            }
          }

          if (pullRes.requiresImmediateRenegotiation && pullRes.sessionDescription) {
            await expectedPc.setRemoteDescription(
              new webrtc.RTCSessionDescription(pullRes.sessionDescription)
            );
            if (sessionIdRef.current !== expectedSid || pcRef.current !== expectedPc) return;
            const rawAnswer = await expectedPc.createAnswer();
            const answer = { type: rawAnswer.type, sdp: tuneOpusSdp(rawAnswer.sdp) };
            if (sessionIdRef.current !== expectedSid || pcRef.current !== expectedPc) return;
            await expectedPc.setLocalDescription(answer);
            if (sessionIdRef.current !== expectedSid || pcRef.current !== expectedPc) return;
            const ansSdp = tuneOpusSdp(expectedPc.localDescription?.sdp || answer.sdp);
            await postSfu(`/sessions/${expectedSid}/renegotiate`, 'PUT', {
              sessionDescription: { type: 'answer', sdp: ansSdp },
            });
          }
        })
        .catch(() => {
          subscribedRef.current.delete(subKey);
          if (
            attempt < RETRY_DELAYS_MS.length &&
            sessionIdRef.current === expectedSid &&
            pcRef.current === expectedPc
          ) {
            const prevTimer = retryTimersRef.current.get(subKey);
            if (prevTimer) clearTimeout(prevTimer);
            const timer = setTimeout(() => {
              retryTimersRef.current.delete(subKey);
              if (sessionIdRef.current === expectedSid && pcRef.current === expectedPc) {
                subscribeTrack(webrtc, ref, attempt + 1);
              }
            }, RETRY_DELAYS_MS[attempt]);
            retryTimersRef.current.set(subKey, timer);
          }
        });
    },
    [postSfu]
  );

  const createP2pPeerConnection = useCallback(
    (webrtc: WebRtcModule, targetPlayerId: string): NativePeerConnection => {
      cleanupPeer(targetPlayerId, false);
      const socket = getChaosSocket();

      const pc = new webrtc.RTCPeerConnection({
        iceServers: cloneIceServers(iceServersRef.current),
      });

      const localStream = streamRef.current;
      if (localStream) {
        for (const track of localStream.getAudioTracks()) {
          pc.addTrack(track, localStream);
        }
      }

      pc.onicecandidate = (event) => {
        if (event.candidate) {
          const cand =
            typeof event.candidate.toJSON === 'function'
              ? event.candidate.toJSON()
              : event.candidate;
          socket.emit('voice:ice-candidate', {
            targetPlayerId,
            candidate: cand as RTCIceCandidateInit,
          });
        }
      };

      pc.ontrack = (ev) => {
        retainRemoteTrack(`p2p:${targetPlayerId}`, ev);
      };

      pc.oniceconnectionstatechange = () => {
        syncAggregateIceState();
        if (pc.iceConnectionState === 'failed') {
          pc.restartIce?.();
        }
      };

      pc.onconnectionstatechange = () => {
        syncAggregateIceState();
        if (pc.connectionState === 'failed') {
          pc.restartIce?.();
        }
      };

      peersRef.current.set(targetPlayerId, pc);
      return pc;
    },
    [cleanupPeer, retainRemoteTrack, syncAggregateIceState]
  );

  const flushPendingIce = useCallback(
    async (webrtc: WebRtcModule, targetPlayerId: string, pc: NativePeerConnection) => {
      const queued = pendingIceRef.current.get(targetPlayerId);
      if (!queued || queued.length === 0) return;
      pendingIceRef.current.delete(targetPlayerId);
      for (const cand of queued) {
        try {
          await pc.addIceCandidate(new webrtc.RTCIceCandidate(cand));
        } catch {
          // ignore stale candidates
        }
      }
    },
    []
  );

  const connectP2p = useCallback(
    async (
      webrtc: WebRtcModule,
      participantList: VoiceParticipant[],
      meId: string | null,
      attemptId: number
    ) => {
      modeRef.current = 'p2p';
      setTransport('p2p');
      setIceState('connecting');
      const socket = getChaosSocket();
      for (const peer of participantList) {
        if (attemptSeqRef.current !== attemptId) return;
        if (!meId || peer.playerId === meId) continue;
        const pc = createP2pPeerConnection(webrtc, peer.playerId);
        const rawOffer = await pc.createOffer();
        const offer = { type: rawOffer.type, sdp: tuneOpusSdp(rawOffer.sdp) };
        await pc.setLocalDescription(offer);
        const localDesc = {
          type: 'offer' as const,
          sdp: tuneOpusSdp(pc.localDescription?.sdp || offer.sdp),
        };
        socket.emit('voice:offer', {
          targetPlayerId: peer.playerId,
          sdp: localDesc,
        });
      }
    },
    [createP2pPeerConnection]
  );

  const handleJoin = useCallback(async () => {
    if (status !== 'idle') return;
    const webrtc = loadWebRtc();
    if (!webrtc) {
      showArcadeAlert({
        title: 'Voice Requires Native Build',
        message:
          'Native WebRTC is not available in this app binary. Install the latest Android APK/AAB build to use live voice chat.',
        tone: 'info',
        icon: 'mic-outline',
      });
      return;
    }

    const perm = await requestMicPermission();
    if (!perm.granted) {
      showArcadeAlert({
        title: 'Microphone Blocked',
        message: perm.permanent
          ? 'Microphone access is disabled in system settings. Open Settings to enable it for live voice chat.'
          : 'Allow microphone access to join live voice chat.',
        tone: 'warning',
        icon: 'mic-off-outline',
        buttons: perm.permanent
          ? [
              { text: 'Cancel', style: 'cancel' },
              { text: 'Open Settings', onPress: () => void Linking.openSettings() },
            ]
          : undefined,
      });
      return;
    }

    triggerHaptic('medium', false);
    const attemptId = ++attemptSeqRef.current;
    setStatus('connecting');
    setIceState('connecting');
    setTransport('none');

    try {
      setVoiceCallAudioActive(true);
      await applyVoiceAudioMode(speakerOnRef.current);
      const stream = await webrtc.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: false,
          googEchoCancellation: true,
          googEchoCancellation2: true,
          googDAEchoCancellation: true,
          googAutoGainControl: false,
          googAutoGainControl2: false,
          googNoiseSuppression: true,
          googNoiseSuppression2: true,
          googHighpassFilter: true,
          googTypingNoiseDetection: true,
          googAudioMirroring: false,
        },
        video: false,
      });
      if (attemptSeqRef.current !== attemptId) {
        try {
          for (const t of stream.getTracks()) t.stop();
          stream.release?.();
        } catch {
          // ignore
        }
        return;
      }
      for (const t of stream.getAudioTracks()) t.enabled = false;
      streamRef.current = stream;

      const socket = getChaosSocket();
      socket.emit('voice:join', async (res) => {
        if (attemptSeqRef.current !== attemptId) return;
        if (!res.ok || !res.data) {
          cleanup();
          showArcadeAlert({
            title: 'Voice Error',
            message: res.error || 'Could not join voice channel.',
            tone: 'danger',
            icon: 'alert-circle-outline',
          });
          return;
        }

        const participantList = res.data.participants;
        iceServersRef.current = res.data.iceServers ?? [];
        setParticipants(participantList);

        const extended = res.data as {
          iceServers: IceServerConfig[];
          sfuEnabled?: boolean;
          sfuTracks?: SfuTrackRef[];
        };
        const meId = useChaosStore.getState().playerId;

        let sfuErrorMsg: string | null = null;
        if (extended.sfuEnabled) {
          try {
            const sess = await postSfu<{ sessionId?: string }>('/sessions/new', 'POST');
            if (attemptSeqRef.current !== attemptId) return;
            if (!sess.sessionId) throw new Error('No SFU session id returned');
            sessionIdRef.current = sess.sessionId;
            setTransport('sfu');

            const pc = new webrtc.RTCPeerConnection({
              iceServers: cloneIceServers(iceServersRef.current),
              bundlePolicy: 'max-bundle',
            });
            pcRef.current = pc;

            pc.ontrack = (ev) => {
              const key = `sfu:${ev.transceiver?.mid ?? ev.track?.id ?? Date.now()}`;
              retainRemoteTrack(key, ev);
            };
            pc.oniceconnectionstatechange = () => {
              syncAggregateIceState();
              if (pc.iceConnectionState === 'failed') {
                pc.restartIce?.();
              }
            };
            pc.onconnectionstatechange = () => {
              syncAggregateIceState();
              if (pc.connectionState === 'failed') {
                pc.restartIce?.();
              }
            };

            const audioTrack = stream.getAudioTracks()[0];
            if (!audioTrack) throw new Error('No audio track found');
            const trackName = `mob-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
            localTrackNameRef.current = trackName;
            const trans = pc.addTransceiver(audioTrack, {
              direction: 'sendonly',
              streamIds: stream.id ? [stream.id] : [],
            });

            const rawOffer = await pc.createOffer();
            const offer = { type: rawOffer.type, sdp: tuneOpusSdp(rawOffer.sdp) };
            await pc.setLocalDescription(offer);
            await waitForIceGathering(pc, 1200);
            const localSdp = tuneOpusSdp(pc.localDescription?.sdp || offer.sdp);
            const mid =
              trans.mid ??
              pc.getTransceivers?.().find((t) => t.sender?.track?.id === audioTrack.id)?.mid ??
              localSdp.match(/a=mid:([^\r\n]+)/)?.[1] ??
              '0';

            const pubRes = await postSfu<CfTracksRes>(
              `/sessions/${sess.sessionId}/tracks/new`,
              'POST',
              {
                sessionDescription: { type: 'offer', sdp: localSdp },
                tracks: [{ location: 'local', mid, trackName }],
              }
            );
            if (attemptSeqRef.current !== attemptId) return;

            const pubErr = pubRes.tracks?.[0];
            if (pubRes.errorCode || pubErr?.errorCode) {
              throw new Error(
                pubErr?.errorDescription ||
                  pubErr?.errorCode ||
                  pubRes.errorDescription ||
                  pubRes.errorCode ||
                  'SFU publish failed'
              );
            }
            if (pubRes.sessionDescription) {
              await pc.setRemoteDescription(
                new webrtc.RTCSessionDescription(pubRes.sessionDescription)
              );
              await waitForIceConnected(pc, 2500);
            }

            modeRef.current = 'sfu';
            socket.emit('voice:sfu:publish', { sessionId: sess.sessionId, trackName });
            const allTracks = new Map<string, SfuTrackRef>(knownSfuTracksRef.current);
            for (const ref of extended.sfuTracks ?? []) {
              allTracks.set(ref.playerId, ref);
              knownSfuTracksRef.current.set(ref.playerId, ref);
            }
            for (const ref of allTracks.values()) {
              if (ref.playerId !== meId) subscribeTrack(webrtc, ref);
            }

            setIsMuted(true);
            setStatus('connected');
            syncAggregateIceState();
            startSpeakingMonitor();
            triggerHaptic('success', false);
            return;
          } catch (err) {
            sfuErrorMsg = err instanceof Error ? err.message : 'SFU handshake failed';
            sessionIdRef.current = null;
            localTrackNameRef.current = null;
            modeRef.current = 'none';
            setTransport('none');
            if (pcRef.current) {
              try {
                pcRef.current.close();
              } catch {
                // ignore
              }
              pcRef.current = null;
            }
          }
        }

        // Automatic P2P WebRTC fallback (when SFU is disabled or handshake failed)
        try {
          const latestParticipants =
            participantsRef.current.length > 0 ? participantsRef.current : participantList;
          await connectP2p(webrtc, latestParticipants, meId, attemptId);
          if (attemptSeqRef.current !== attemptId) return;
          setIsMuted(true);
          setStatus('connected');
          syncAggregateIceState();
          startSpeakingMonitor();
          triggerHaptic('success', false);
        } catch (err) {
          if (attemptSeqRef.current === attemptId) {
            cleanup();
            const msg =
              err instanceof Error
                ? err.message
                : sfuErrorMsg || 'Could not establish voice connection.';
            showArcadeAlert({
              title: 'Voice Connection Failed',
              message: msg.slice(0, 180),
              tone: 'danger',
              icon: 'wifi-outline',
            });
          }
        }
      });
    } catch (err) {
      if (attemptSeqRef.current === attemptId) {
        cleanup();
        showArcadeAlert({
          title: 'Microphone Error',
          message:
            err instanceof Error && err.message
              ? err.message.slice(0, 140)
              : 'Could not start microphone.',
          tone: 'danger',
          icon: 'mic-off-outline',
        });
      }
    }
  }, [
    cleanup,
    connectP2p,
    postSfu,
    retainRemoteTrack,
    startSpeakingMonitor,
    status,
    subscribeTrack,
    syncAggregateIceState,
  ]);

  const handleLeave = useCallback(() => {
    triggerHaptic('light', false);
    attemptSeqRef.current += 1;
    getChaosSocket().emit('voice:leave');
    cleanup();
  }, [cleanup]);

  const handleCancel = useCallback(() => {
    triggerHaptic('light', false);
    attemptSeqRef.current += 1;
    getChaosSocket().emit('voice:leave');
    cleanup();
  }, [cleanup]);

  const handleToggleMute = useCallback(() => {
    if (!streamRef.current) return;
    const nextMuted = !isMutedRef.current;
    if (!nextMuted && isVoiceBannedRef.current) {
      triggerHaptic('error');
      showArcadeAlert({
        title: 'Voice Banned',
        message:
          voiceBanReason ||
          'You were auto-muted for spoiling the answer. Only the Host can unmute you.',
        tone: 'danger',
        icon: 'lock-closed-outline',
      });
      return;
    }
    isMutedRef.current = nextMuted;
    for (const t of streamRef.current.getAudioTracks()) t.enabled = !nextMuted;
    setIsMuted(nextMuted);
    const meId = useChaosStore.getState().playerId;
    if (meId) {
      setParticipants((prev) =>
        prev.map((p) =>
          p.playerId === meId
            ? { ...p, isMuted: nextMuted, isSpeaking: nextMuted ? false : p.isSpeaking }
            : p
        )
      );
    }
    if (nextMuted && lastSpeakingRef.current) {
      lastSpeakingRef.current = false;
      silentTicksRef.current = 0;
      getChaosSocket().emit('voice:speaking', { isSpeaking: false });
    }
    triggerHaptic('light', false);
    getChaosSocket().emit('voice:mute', { isMuted: nextMuted }, (res) => {
      if (res && !res.ok && !nextMuted && streamRef.current) {
        isMutedRef.current = true;
        for (const t of streamRef.current.getAudioTracks()) t.enabled = false;
        setIsMuted(true);
        if (res.error) {
          showArcadeAlert({
            title: 'Voice Banned',
            message: res.error,
            tone: 'danger',
            icon: 'lock-closed-outline',
          });
        }
      }
    });
  }, [voiceBanReason]);

  const handleHostBanSpoiler = useCallback((targetPlayerId: string) => {
    triggerHaptic('medium');
    getChaosSocket().emit(
      'voice:host:ban',
      { targetPlayerId, reason: 'Said the secret answer in voice!' },
      (res) => {
        if (res && !res.ok && res.error) {
          showArcadeAlert({
            title: 'Action Failed',
            message: res.error,
            tone: 'danger',
            icon: 'alert-circle-outline',
          });
        }
      }
    );
  }, []);

  const handleHostUnmute = useCallback((targetPlayerId: string) => {
    triggerHaptic('success');
    getChaosSocket().emit('voice:host:unmute', { targetPlayerId }, (res) => {
      if (res && !res.ok && res.error) {
        showArcadeAlert({
          title: 'Unmute Failed',
          message: res.error,
          tone: 'danger',
          icon: 'alert-circle-outline',
        });
      }
    });
  }, []);

  const dismissSpoilerAlert = useCallback(() => setSpoilerAlert(null), []);

  const handleToggleSpeaker = useCallback(() => {
    const nextSpeaker = !speakerOn;
    setSpeakerOn(nextSpeaker);
    triggerHaptic('light', false);
    applyRemoteGain(nextSpeaker);
    void applyVoiceAudioMode(nextSpeaker);
  }, [applyRemoteGain, speakerOn]);

  useEffect(() => {
    const socket = getChaosSocket();
    let alertTimer: ReturnType<typeof setTimeout> | null = null;

    const syncLocalBan = (p?: VoiceParticipant) => {
      if (!p) return;
      const meId = useChaosStore.getState().playerId;
      if (p.playerId !== meId) return;
      const wasBanned = isVoiceBannedRef.current;
      const nowBanned = Boolean(p.isVoiceBanned);
      if (nowBanned) {
        isVoiceBannedRef.current = true;
        setIsVoiceBanned(true);
        setVoiceBanReason(p.voiceBanReason ?? 'Spoiled the answer in voice!');
        isMutedRef.current = true;
        setIsMuted(true);
        if (streamRef.current) {
          for (const t of streamRef.current.getAudioTracks()) t.enabled = false;
        }
      } else if (wasBanned && !nowBanned) {
        isVoiceBannedRef.current = false;
        setIsVoiceBanned(false);
        setVoiceBanReason(null);
        const nextMuted = Boolean(p.isMuted);
        isMutedRef.current = nextMuted;
        setIsMuted(nextMuted);
        if (streamRef.current) {
          for (const t of streamRef.current.getAudioTracks()) t.enabled = !nextMuted;
        }
        triggerHaptic('success');
      }
    };

    const onParticipants = (list: VoiceParticipant[]) => {
      setParticipants(list);
      const meId = useChaosStore.getState().playerId;
      syncLocalBan(list.find((item) => item.playerId === meId));
    };
    const onJoined = (p: VoiceParticipant) => {
      setParticipants((prev) =>
        prev.some((x) => x.playerId === p.playerId)
          ? prev.map((x) => (x.playerId === p.playerId ? p : x))
          : [...prev, p]
      );
      syncLocalBan(p);
      if (
        modeRef.current === 'p2p' &&
        streamRef.current &&
        playerId &&
        p.playerId !== playerId &&
        !peersRef.current.has(p.playerId)
      ) {
        const webrtc = loadWebRtc();
        if (webrtc) {
          void (async () => {
            try {
              const pc = createP2pPeerConnection(webrtc, p.playerId);
              const rawOffer = await pc.createOffer();
              const offer = { type: rawOffer.type, sdp: tuneOpusSdp(rawOffer.sdp) };
              await pc.setLocalDescription(offer);
              getChaosSocket().emit('voice:offer', {
                targetPlayerId: p.playerId,
                sdp: { type: 'offer', sdp: tuneOpusSdp(pc.localDescription?.sdp || offer.sdp) },
              });
            } catch {
              cleanupPeer(p.playerId);
            }
          })();
        }
      }
    };
    const onUpdated = (p: VoiceParticipant) => {
      setParticipants((prev) =>
        prev.some((x) => x.playerId === p.playerId)
          ? prev.map((x) => (x.playerId === p.playerId ? p : x))
          : [...prev, p]
      );
      syncLocalBan(p);
    };
    const onSpoilerAlert = (alert: VoiceSpoilerAlertPayload) => {
      triggerHaptic('error');
      chaosSound.error();
      setSpoilerAlert(alert);
      if (alertTimer) clearTimeout(alertTimer);
      alertTimer = setTimeout(() => {
        setSpoilerAlert((cur) => (cur?.id === alert.id ? null : cur));
      }, 9000);
      showArcadeAlert({
        title: `🚨 ${alert.nickname} Spoiled the Answer!`,
        message: `${alert.reason}\n\nPunishment: Auto-muted & voice-banned (-${alert.penaltyPoints} pts). Only the Host can unmute them.`,
        tone: 'danger',
        icon: 'warning-outline',
      });
    };
    const onLeft = ({ playerId: leftId }: { playerId: string }) => {
      knownSfuTracksRef.current.delete(leftId);
      deleteSubscribedForPlayer(leftId);
      cleanupPeer(leftId);
      setParticipants((prev) => prev.filter((x) => x.playerId !== leftId));
    };
    const onSfuTrack = (ref: SfuTrackRef) => {
      if (ref.playerId === playerId) return;
      const prev = knownSfuTracksRef.current.get(ref.playerId);
      if (prev && (prev.sessionId !== ref.sessionId || prev.trackName !== ref.trackName)) {
        deleteSubscribedForPlayer(ref.playerId);
      }
      knownSfuTracksRef.current.set(ref.playerId, ref);
      const webrtc = loadWebRtc();
      if (webrtc && sessionIdRef.current) subscribeTrack(webrtc, ref);
    };
    const onSfuRemoved = ({ playerId: leftId }: { playerId: string }) => {
      knownSfuTracksRef.current.delete(leftId);
      deleteSubscribedForPlayer(leftId);
    };

    const onOffer = async ({
      fromPlayerId,
      sdp,
    }: {
      fromPlayerId: string;
      sdp: unknown;
    }) => {
      if (!streamRef.current) return;
      if (!sdp || typeof sdp !== 'object') return;
      // Only skip P2P offer if we already have an active SFU subscription for this player
      const hasSfuForPeer = Array.from(subscribedRef.current).some((k) =>
        k.startsWith(`${fromPlayerId}:`)
      );
      if (modeRef.current === 'sfu' && hasSfuForPeer) return;
      const webrtc = loadWebRtc();
      if (!webrtc) return;
      try {
        const meId = useChaosStore.getState().playerId ?? '';
        const existing = peersRef.current.get(fromPlayerId);
        if (existing && existing.signalingState && existing.signalingState !== 'stable') {
          if (!(meId < fromPlayerId)) return;
        }
        const pc = createP2pPeerConnection(webrtc, fromPlayerId);
        await pc.setRemoteDescription(
          new webrtc.RTCSessionDescription(sdp as { type: string; sdp: string })
        );
        await flushPendingIce(webrtc, fromPlayerId, pc);
        const rawAnswer = await pc.createAnswer();
        const answer = { type: rawAnswer.type, sdp: tuneOpusSdp(rawAnswer.sdp) };
        await pc.setLocalDescription(answer);
        getChaosSocket().emit('voice:answer', {
          targetPlayerId: fromPlayerId,
          sdp: { type: 'answer', sdp: tuneOpusSdp(pc.localDescription?.sdp || answer.sdp) },
        });
      } catch {
        cleanupPeer(fromPlayerId);
      }
    };

    const onAnswer = async ({
      fromPlayerId,
      sdp,
    }: {
      fromPlayerId: string;
      sdp: unknown;
    }) => {
      const pc = peersRef.current.get(fromPlayerId);
      if (!pc || !sdp || typeof sdp !== 'object') return;
      const webrtc = loadWebRtc();
      if (!webrtc) return;
      try {
        await pc.setRemoteDescription(
          new webrtc.RTCSessionDescription(sdp as { type: string; sdp: string })
        );
        await flushPendingIce(webrtc, fromPlayerId, pc);
      } catch {
        // ignore stale answer
      }
    };

    const onIce = async ({
      fromPlayerId,
      candidate,
    }: {
      fromPlayerId: string;
      candidate: unknown;
    }) => {
      if (!candidate) return;
      const webrtc = loadWebRtc();
      if (!webrtc) return;
      const pc = peersRef.current.get(fromPlayerId);
      if (!pc || !pc.remoteDescription) {
        const list = pendingIceRef.current.get(fromPlayerId) ?? [];
        list.push(candidate);
        pendingIceRef.current.set(fromPlayerId, list);
        return;
      }
      try {
        await pc.addIceCandidate(new webrtc.RTCIceCandidate(candidate));
      } catch {
        // ignore invalid/stale candidate
      }
    };

    const onSocketConnect = () => {
      if (statusRef.current !== 'connected' || !streamRef.current) return;
      if (reconnectVoiceTimerRef.current) clearTimeout(reconnectVoiceTimerRef.current);
      // Wait briefly for RoomScreen player:reconnect to re-attach peer.playerId on server
      reconnectVoiceTimerRef.current = setTimeout(() => {
        reconnectVoiceTimerRef.current = null;
        if (statusRef.current !== 'connected' || !streamRef.current) return;
        const sock = getChaosSocket();
        sock.emit('voice:join', (res) => {
          if (!res?.ok || !res.data) return;
          iceServersRef.current = res.data.iceServers ?? [];
          setParticipants(res.data.participants);
          sock.emit('voice:mute', { isMuted: isMutedRef.current });
          const extended = res.data as { sfuEnabled?: boolean; sfuTracks?: SfuTrackRef[] };
          const meId = useChaosStore.getState().playerId;
          const webrtc = loadWebRtc();
          if (modeRef.current === 'sfu' && sessionIdRef.current && localTrackNameRef.current) {
            sock.emit('voice:sfu:publish', {
              sessionId: sessionIdRef.current,
              trackName: localTrackNameRef.current,
            });
            if (webrtc) {
              for (const ref of extended.sfuTracks ?? []) {
                if (ref.playerId !== meId) {
                  knownSfuTracksRef.current.set(ref.playerId, ref);
                  subscribeTrack(webrtc, ref);
                }
              }
            }
          } else if (modeRef.current === 'p2p' && webrtc) {
            void connectP2p(webrtc, res.data.participants, meId, attemptSeqRef.current);
          }
        });
      }, 700);
    };

    socket.on('voice:participants', onParticipants);
    socket.on('voice:participant:joined', onJoined);
    socket.on('voice:participant:updated', onUpdated);
    socket.on('voice:participant:left', onLeft);
    socket.on('voice:sfu:track', onSfuTrack);
    socket.on('voice:sfu:removed', onSfuRemoved);
    socket.on('voice:offer', onOffer);
    socket.on('voice:answer', onAnswer);
    socket.on('voice:ice-candidate', onIce);
    socket.on('voice:spoiler:alert', onSpoilerAlert);
    socket.on('connect', onSocketConnect);

    return () => {
      if (alertTimer) clearTimeout(alertTimer);
      socket.off('voice:participants', onParticipants);
      socket.off('voice:participant:joined', onJoined);
      socket.off('voice:participant:updated', onUpdated);
      socket.off('voice:participant:left', onLeft);
      socket.off('voice:sfu:track', onSfuTrack);
      socket.off('voice:sfu:removed', onSfuRemoved);
      socket.off('voice:offer', onOffer);
      socket.off('voice:answer', onAnswer);
      socket.off('voice:ice-candidate', onIce);
      socket.off('voice:spoiler:alert', onSpoilerAlert);
      socket.off('connect', onSocketConnect);
    };
  }, [
    cleanupPeer,
    connectP2p,
    createP2pPeerConnection,
    deleteSubscribedForPlayer,
    flushPendingIce,
    playerId,
    subscribeTrack,
  ]);

  // Automatic Mobile Voice Spoiler Detection (speech-gated expo-audio -> Cloudflare Workers AI)
  // - Uses Android VOICE_RECOGNITION source (avoids fighting WebRTC's VOICE_COMMUNICATION pipeline)
  // - Only activates on speech (or sparse probe if stats unavailable) so listening stays crystal clear
  // - Cleanly resets AudioRecorder state to prevent AudioRecorderAlreadyPreparedException
  // - Self-disables for the session if the OEM Android HAL blocks concurrent capture or outputs silence
  const isMobileSpoilerPhaseActive =
    (activeGameId === 'doodl' && activeGamePhase === 'DRAWING') ||
    (activeGameId === 'imposter' &&
      imposterRole !== 'imposter' &&
      activeGamePhase !== 'FINAL_GUESS_PHASE' &&
      activeGamePhase !== 'RESULTS_PHASE') ||
    (activeGameId === 'hangman' && activeGamePhase === 'playing');

  useEffect(() => {
    const shouldMonitor =
      status === 'connected' &&
      !isMuted &&
      !isVoiceBanned &&
      Boolean(roomCode) &&
      isMobileSpoilerPhaseActive;

    // Android AudioPolicyManager blocks/silences concurrent MediaRecorder alongside WebRTC VOICE_COMMUNICATION
    // and degrades voice clarity. Mobile speakers are monitored cleanly via peer-assisted Web VAD or host controls.
    if (!shouldMonitor || Platform.OS === 'web' || Platform.OS === 'android') return;

    let cancelled = false;
    let consecutiveFailures = 0;
    let consecutiveHalSilences = 0;
    let fallbackProbeCounter = 0;

    const resetRecorderIfNeeded = async () => {
      const rec = spoilerRecorderRef.current;
      if (!rec) return;
      try {
        const st = rec.getStatus();
        if (rec.isRecording || st?.isRecording || st?.canRecord) {
          await rec.stop();
        }
      } catch {
        // ignore cleanup errors
      }
    };

    const sleepInterruptible = (ms: number, onTick?: () => void) =>
      new Promise<void>((resolve) => {
        const startedAt = Date.now();
        const tick = () => {
          onTick?.();
          if (
            cancelled ||
            isMutedRef.current ||
            isVoiceBannedRef.current ||
            statusRef.current !== 'connected' ||
            Date.now() - startedAt >= ms
          ) {
            resolve();
            return;
          }
          setTimeout(tick, 180);
        };
        setTimeout(tick, Math.min(180, ms));
      });

    const waitForSpeechTrigger = async (): Promise<boolean> => {
      const started = Date.now();
      while (
        !cancelled &&
        !isMutedRef.current &&
        !isVoiceBannedRef.current &&
        statusRef.current === 'connected'
      ) {
        if (lastSpeakingRef.current) return true;
        // If this device's WebRTC getStats() does not expose audioLevel/totalAudioEnergy,
        // wait 2.2s before running a probe clip rather than hammering the mic constantly
        if (!sawWebRtcStatsEnergyRef.current && Date.now() - started >= 2200) {
          return true;
        }
        await sleepInterruptible(220);
      }
      return false;
    };

    const loop = async () => {
      // Settle delay so WebRTC audio pipeline stabilizes completely before any secondary capture
      await sleepInterruptible(900);
      while (
        !cancelled &&
        !isMutedRef.current &&
        !isVoiceBannedRef.current &&
        statusRef.current === 'connected' &&
        consecutiveFailures < 2 &&
        consecutiveHalSilences < 2
      ) {
        const triggered = await waitForSpeechTrigger();
        if (!triggered || cancelled) break;

        const rec = spoilerRecorderRef.current;
        try {
          await resetRecorderIfNeeded();
          if (cancelled || isMutedRef.current || isVoiceBannedRef.current) break;
          await rec.prepareToRecordAsync();
          if (cancelled || isMutedRef.current || isVoiceBannedRef.current) {
            await resetRecorderIfNeeded();
            break;
          }

          let maxMetering = -160;
          let sawMetering = false;
          let webrtcSpoke = lastSpeakingRef.current;
          rec.record();
          await sleepInterruptible(2800, () => {
            if (lastSpeakingRef.current) webrtcSpoke = true;
            try {
              const st = rec.getStatus();
              if (typeof st?.metering === 'number' && Number.isFinite(st.metering)) {
                sawMetering = true;
                if (st.metering > maxMetering) maxMetering = st.metering;
              }
            } catch {
              // ignore metering errors
            }
          });
          await rec.stop();
          const uri = rec.uri;
          consecutiveFailures = 0;

          // If Android OEM HAL silently zeroes out concurrent capture while WebRTC confirms speech,
          // stop touching AudioRecorder so voice clarity is never compromised
          if (sawMetering && maxMetering <= -120 && webrtcSpoke) {
            consecutiveHalSilences += 1;
            await sleepInterruptible(1200);
            continue;
          }
          consecutiveHalSilences = 0;

          fallbackProbeCounter += 1;
          const hasAudibleSignal = sawMetering
            ? maxMetering > -48
            : webrtcSpoke || fallbackProbeCounter % 2 === 1;

          if (hasAudibleSignal && uri && !cancelled && !isVoiceBannedRef.current && roomCode) {
            const token = useChaosStore.getState().sessionToken;
            if (token) {
              try {
                const bytes = await readLocalFileArrayBuffer(uri);
                if (bytes.byteLength >= 400 && bytes.byteLength <= 480_000) {
                  const base = getActiveBackendUrl().replace(/\/+$/, '');
                  await fetch(
                    `${base}/api/voice/spoiler-audio?room=${encodeURIComponent(roomCode)}`,
                    {
                      method: 'POST',
                      headers: {
                        Authorization: `Bearer ${token}`,
                        'Content-Type': 'audio/mp4',
                      },
                      body: bytes,
                    }
                  );
                }
              } catch {
                // Ignore transient upload error
              }
            }
          }
          await sleepInterruptible(400);
        } catch {
          consecutiveFailures += 1;
          await resetRecorderIfNeeded();
          await sleepInterruptible(2500);
        }
      }
    };

    void loop();

    return () => {
      cancelled = true;
      void resetRecorderIfNeeded();
    };
  }, [status, isMuted, isVoiceBanned, roomCode, isMobileSpoilerPhaseActive]);
  useEffect(() => {
    return () => {
      attemptSeqRef.current += 1;
      if (sessionIdRef.current || modeRef.current !== 'none') {
        getChaosSocket().emit('voice:leave');
      }
      cleanup();
    };
  }, [cleanup, roomCode, playerId]);

  return (
    <MobileVoiceContext.Provider
      value={{
        status,
        iceState,
        transport,
        isMuted,
        isVoiceBanned,
        voiceBanReason,
        spoilerAlert,
        speakerOn,
        participants,
        handleJoin,
        handleLeave,
        handleCancel,
        handleToggleMute,
        handleToggleSpeaker,
        handleHostBanSpoiler,
        handleHostUnmute,
        dismissSpoilerAlert,
      }}
    >
      {children}
    </MobileVoiceContext.Provider>
  );
}

function useMobileVoice(): MobileVoiceContextValue {
  const ctx = useContext(MobileVoiceContext);
  if (!ctx) {
    throw new Error('MobileVoiceBar must be rendered inside MobileVoiceProvider');
  }
  return ctx;
}

export function MobileVoiceBar() {
  const playerId = useChaosStore((s) => s.playerId);
  const room = useChaosStore((s) => s.room);
  const isHost = Boolean(room && playerId && room.hostId === playerId);
  const {
    status,
    iceState,
    transport,
    isMuted,
    isVoiceBanned,
    spoilerAlert,
    speakerOn,
    participants,
    handleJoin,
    handleLeave,
    handleCancel,
    handleToggleMute,
    handleToggleSpeaker,
    handleHostBanSpoiler,
    handleHostUnmute,
    dismissSpoilerAlert,
  } = useMobileVoice();

  const [modOpen, setModOpen] = useState(false);
  const humanTargets = (room?.players ?? []).filter(
    (p) => !p.isBot && p.id !== playerId
  );
  const bannedCount = participants.filter((p) => p.isVoiceBanned).length;

  const renderHostQuickMod = () => {
    if (!isHost || humanTargets.length === 0) return null;
    return (
      <View style={styles.hostModWrap}>
        <Pressable
          style={[
            styles.hostModToggle,
            bannedCount > 0 && styles.hostModToggleBanned,
          ]}
          onPress={() => {
            triggerHaptic('light');
            setModOpen((v) => !v);
          }}
        >
          <Ionicons name="ban-outline" size={14} color={colors.error} />
          <Text style={styles.hostModToggleText}>
            {bannedCount > 0
              ? `Spoiler Ban / Unmute (${bannedCount} banned)`
              : 'Host: Spoiler Ban / Unmute Player'}
          </Text>
          <Ionicons
            name={modOpen ? 'chevron-up' : 'chevron-down'}
            size={14}
            color={colors.textSecondary}
          />
        </Pressable>

        {modOpen && (
          <View style={styles.hostModList}>
            {humanTargets.map((p) => {
              const vp = participants.find((v) => v.playerId === p.id);
              const banned = Boolean(vp?.isVoiceBanned);
              return (
                <View key={p.id} style={styles.hostModRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.hostModName} numberOfLines={1}>
                      {p.nickname}
                    </Text>
                    <Text style={styles.hostModSub}>
                      {banned
                        ? 'Voice Banned (Host unmute only)'
                        : vp
                          ? vp.isMuted
                            ? 'In voice · Muted'
                            : 'In voice · Mic On'
                          : 'In room'}
                    </Text>
                  </View>
                  {banned ? (
                    <Pressable
                      style={styles.modUnmuteBtn}
                      onPress={() => handleHostUnmute(p.id)}
                    >
                      <Text style={styles.modUnmuteText}>Unmute</Text>
                    </Pressable>
                  ) : (
                    <Pressable
                      style={styles.modBanBtn}
                      onPress={() => handleHostBanSpoiler(p.id)}
                    >
                      <Text style={styles.modBanText}>Ban &amp; Mute</Text>
                    </Pressable>
                  )}
                </View>
              );
            })}
          </View>
        )}
      </View>
    );
  };

  const renderSpoilerAlertCard = () =>
    spoilerAlert ? (
      <View style={styles.spoilerBanner}>
        <View style={styles.spoilerHeader}>
          <Ionicons name="warning" size={16} color={colors.error} />
          <Text style={styles.spoilerTitle} numberOfLines={2}>
            {spoilerAlert.nickname} said the answer! (-{spoilerAlert.penaltyPoints} pts)
          </Text>
          <Pressable onPress={dismissSpoilerAlert} hitSlop={8}>
            <Ionicons name="close" size={16} color={colors.textSecondary} />
          </Pressable>
        </View>
        <Text style={styles.spoilerSub}>
          Auto-muted &amp; voice-banned. Only the Host can unmute them.
        </Text>
        {isHost && (
          <Pressable
            style={styles.hostUnmuteBannerBtn}
            onPress={() => {
              handleHostUnmute(spoilerAlert.playerId);
              dismissSpoilerAlert();
            }}
          >
            <Ionicons name="mic" size={13} color="#101014" />
            <Text style={styles.hostUnmuteBannerText}>
              Host Unmute {spoilerAlert.nickname}
            </Text>
          </Pressable>
        )}
      </View>
    ) : null;

  if (status === 'idle') {
    const activeCount = participants.length;
    return (
      <View style={{ gap: 8 }}>
        {renderSpoilerAlertCard()}
        <Pressable
          style={({ pressed }) => [styles.idleCard, pressed && styles.cardPressed]}
          onPress={handleJoin}
          accessibilityRole="button"
          accessibilityLabel="Join Voice Chat"
        >
          <View style={styles.idleLeft}>
            <View style={styles.micBadge}>
              <Ionicons name="mic" size={20} color="#101014" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.voiceTitle}>Voice Chat</Text>
              <Text
                style={[
                  styles.voiceSub,
                  activeCount > 0 && { color: colors.lime, fontWeight: '800' },
                ]}
                numberOfLines={1}
              >
                {activeCount > 0
                  ? `● ${activeCount} ${activeCount === 1 ? 'player' : 'players'} in voice — Tap to join`
                  : 'Talk live with your squad'}
              </Text>
            </View>
          </View>

          <View style={styles.joinPill}>
            <Ionicons name="headset-outline" size={16} color="#101014" />
            <Text style={styles.joinPillText}>Join</Text>
          </View>
        </Pressable>
        {renderHostQuickMod()}
      </View>
    );
  }

  if (status === 'connecting') {
    return (
      <View style={styles.connectingCard}>
        <View style={styles.idleLeft}>
          <ActivityIndicator size="small" color={colors.lime} />
          <Text style={styles.connectingText}>Connecting to Voice…</Text>
        </View>
        <Pressable
          style={styles.cancelBtn}
          onPress={handleCancel}
          accessibilityRole="button"
          accessibilityLabel="Cancel voice connection"
        >
          <Text style={styles.cancelText}>Cancel</Text>
        </Pressable>
      </View>
    );
  }

  const anySpeaking = participants.some((p) => p.isSpeaking);
  const deckActive = !isMuted || anySpeaking;
  const transportTag =
    transport === 'sfu' ? 'SFU' : transport === 'p2p' ? 'P2P' : 'VOICE';
  const statusColor =
    iceState === 'failed'
      ? colors.error
      : iceState === 'connecting'
        ? colors.warning
        : isMuted
          ? colors.warning
          : colors.lime;
  const statusText =
    iceState === 'failed'
      ? 'AUDIO FAILED'
      : iceState === 'connecting'
        ? 'AUDIO CONNECTING…'
        : isMuted
          ? `${transportTag} MUTED`
          : `${transportTag} LIVE`;

  return (
    <View style={{ gap: 8 }}>
      {renderSpoilerAlertCard()}
      <View
        style={[
          styles.connectedDeck,
          deckActive && styles.connectedDeckActive,
          isVoiceBanned && styles.connectedDeckBanned,
        ]}
      >
        <View style={styles.deckHeader}>
          <View style={styles.statusRow}>
            <View
              style={[
                styles.statusDot,
                { backgroundColor: isVoiceBanned ? colors.error : statusColor },
              ]}
            />
            <Text
              style={[
                styles.statusLabel,
                { color: isVoiceBanned ? colors.error : statusColor },
              ]}
            >
              {isVoiceBanned ? 'VOICE BANNED (HOST UNMUTE ONLY)' : statusText}
            </Text>
          </View>
          <View style={styles.countBadge}>
            <Ionicons name="people" size={12} color={colors.lime} />
            <Text style={styles.countBadgeText}>{participants.length} in voice</Text>
          </View>
        </View>

        <View style={styles.controlsRow}>
          <Pressable
            style={({ pressed }) => [
              styles.muteBtn,
              isVoiceBanned
                ? styles.muteBtnBanned
                : isMuted
                  ? styles.muteBtnMuted
                  : styles.muteBtnLive,
              pressed && styles.cardPressed,
            ]}
            onPress={handleToggleMute}
            accessibilityRole="button"
            accessibilityLabel={
              isVoiceBanned
                ? 'Voice banned — only host can unmute'
                : isMuted
                  ? 'Unmute microphone'
                  : 'Mute microphone'
            }
          >
            <Ionicons
              name={isVoiceBanned ? 'lock-closed' : isMuted ? 'mic-off' : 'mic'}
              size={20}
              color={isVoiceBanned ? '#101014' : isMuted ? colors.warning : '#101014'}
            />
            <Text
              style={[
                styles.muteBtnText,
                { color: isVoiceBanned ? '#101014' : isMuted ? colors.text : '#101014' },
              ]}
            >
              {isVoiceBanned ? 'Banned (Host Unmute)' : isMuted ? 'Unmute Mic' : 'Mic On • Mute'}
            </Text>
          </Pressable>

          <Pressable
            style={({ pressed }) => [
              styles.speakerBtn,
              speakerOn && styles.speakerBtnActive,
              pressed && styles.cardPressed,
            ]}
            onPress={handleToggleSpeaker}
            accessibilityRole="button"
            accessibilityLabel={speakerOn ? 'Switch to earpiece' : 'Switch to speaker'}
          >
            <Ionicons
              name={speakerOn ? 'volume-high' : 'ear-outline'}
              size={20}
              color={speakerOn ? colors.lime : colors.textSecondary}
            />
          </Pressable>

          <Pressable
            style={({ pressed }) => [styles.leaveBtn, pressed && styles.cardPressed]}
            onPress={handleLeave}
            accessibilityRole="button"
            accessibilityLabel="Leave voice chat"
          >
            <Ionicons name="call" size={19} color="#FFFFFF" />
            <Text style={styles.leaveBtnText}>Leave</Text>
          </Pressable>
        </View>

        {participants.length > 0 && (
          <View style={styles.participantsRow}>
            {participants.map((p) => {
              const banned = Boolean(p.isVoiceBanned);
              const isMe = p.playerId === playerId;
              return (
                <View
                  key={p.playerId}
                  style={[
                    styles.participantChip,
                    p.isSpeaking && styles.participantChipSpeaking,
                    banned && styles.participantChipBanned,
                  ]}
                >
                  <Ionicons
                    name={banned ? 'lock-closed' : p.isMuted ? 'mic-off' : 'mic'}
                    size={12}
                    color={
                      banned
                        ? colors.error
                        : p.isSpeaking
                          ? colors.lime
                          : p.isMuted
                            ? colors.textMuted
                            : colors.text
                    }
                  />
                  <Text
                    style={[
                      styles.participantName,
                      p.isSpeaking && { color: colors.lime },
                      banned && { color: colors.error },
                    ]}
                    numberOfLines={1}
                  >
                    {p.nickname}
                  </Text>
                  {isHost && banned && (
                    <Pressable
                      style={styles.chipUnmuteBtn}
                      onPress={() => handleHostUnmute(p.playerId)}
                      hitSlop={6}
                    >
                      <Text style={styles.chipUnmuteText}>Unmute</Text>
                    </Pressable>
                  )}
                  {isHost && !isMe && !banned && (
                    <Pressable
                      style={styles.chipBanPill}
                      onPress={() => handleHostBanSpoiler(p.playerId)}
                      hitSlop={6}
                    >
                      <Text style={styles.chipBanText}>Ban</Text>
                    </Pressable>
                  )}
                </View>
              );
            })}
          </View>
        )}
      </View>
      {renderHostQuickMod()}
    </View>
  );
}

const styles = StyleSheet.create({
  idleCard: {
    width: '100%',
    minHeight: 54,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 14,
    backgroundColor: 'rgba(197, 243, 106, 0.10)',
    borderWidth: 1.5,
    borderColor: 'rgba(197, 243, 106, 0.50)',
  },
  cardPressed: { opacity: 0.88, transform: [{ scale: 0.99 }] },
  idleLeft: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 11 },
  micBadge: {
    width: 38,
    height: 38,
    borderRadius: 11,
    backgroundColor: colors.lime,
    alignItems: 'center',
    justifyContent: 'center',
  },
  voiceTitle: { color: colors.text, fontSize: 14.5, fontWeight: '900' },
  voiceSub: { color: colors.textSecondary, fontSize: 12, marginTop: 1 },
  joinPill: {
    minHeight: 38,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 15,
    borderRadius: 10,
    backgroundColor: colors.lime,
  },
  joinPillText: { color: '#101014', fontSize: 13.5, fontWeight: '900' },
  connectingCard: {
    width: '100%',
    minHeight: 54,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 14,
    backgroundColor: '#191B24',
    borderWidth: 1.5,
    borderColor: 'rgba(197, 243, 106, 0.45)',
  },
  connectingText: { color: colors.lime, fontSize: 14, fontWeight: '800' },
  cancelBtn: {
    minHeight: 38,
    justifyContent: 'center',
    paddingHorizontal: 14,
    borderRadius: 10,
    backgroundColor: '#2A2936',
    borderWidth: 1,
    borderColor: colors.border,
  },
  cancelText: { color: colors.text, fontSize: 13, fontWeight: '800' },
  connectedDeck: {
    width: '100%',
    borderRadius: 14,
    padding: 12,
    gap: 10,
    backgroundColor: '#191B24',
    borderWidth: 1.5,
    borderColor: 'rgba(197, 243, 106, 0.45)',
  },
  connectedDeckActive: {
    borderColor: colors.lime,
    backgroundColor: 'rgba(197, 243, 106, 0.08)',
  },
  deckHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  statusDot: { width: 8, height: 8, borderRadius: 4 },
  statusLabel: { fontSize: 11.5, fontWeight: '900', letterSpacing: 0.8 },
  countBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: 'rgba(197, 243, 106, 0.14)',
  },
  countBadgeText: { color: colors.lime, fontSize: 11.5, fontWeight: '800' },
  controlsRow: { flexDirection: 'row', gap: 8 },
  muteBtn: {
    flex: 1,
    minHeight: 46,
    borderRadius: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 12,
  },
  muteBtnMuted: {
    backgroundColor: '#2A2936',
    borderWidth: 1.5,
    borderColor: 'rgba(244, 189, 104, 0.65)',
  },
  muteBtnLive: {
    backgroundColor: colors.lime,
    borderWidth: 1.5,
    borderColor: '#E1FF9C',
  },
  muteBtnText: { fontSize: 14, fontWeight: '900' },
  speakerBtn: {
    width: 46,
    minHeight: 46,
    borderRadius: 12,
    backgroundColor: '#2A2936',
    borderWidth: 1.5,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  speakerBtnActive: {
    backgroundColor: 'rgba(197, 243, 106, 0.14)',
    borderColor: 'rgba(197, 243, 106, 0.55)',
  },
  leaveBtn: {
    minHeight: 46,
    borderRadius: 12,
    backgroundColor: colors.error,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 16,
  },
  leaveBtnText: { color: '#FFFFFF', fontSize: 14, fontWeight: '900' },
  participantsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  participantChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    maxWidth: 140,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: '#15151B',
    borderWidth: 1,
    borderColor: colors.border,
  },
  participantChipSpeaking: {
    borderColor: colors.lime,
    backgroundColor: 'rgba(197, 243, 106, 0.14)',
  },
  participantChipBanned: {
    borderColor: colors.error,
    backgroundColor: 'rgba(255, 98, 106, 0.14)',
    maxWidth: 210,
  },
  participantName: { color: colors.textSecondary, fontSize: 11.5, fontWeight: '800' },
  connectedDeckBanned: {
    borderColor: colors.error,
    backgroundColor: 'rgba(255, 98, 106, 0.10)',
  },
  muteBtnBanned: {
    backgroundColor: colors.error,
    borderWidth: 1.5,
    borderColor: '#FF8F95',
  },
  chipUnmuteBtn: {
    marginLeft: 4,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
    backgroundColor: colors.lime,
  },
  chipUnmuteText: { color: '#101014', fontSize: 10, fontWeight: '900' },
  chipBanPill: {
    marginLeft: 4,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
    backgroundColor: 'rgba(255, 98, 106, 0.24)',
    borderWidth: 1,
    borderColor: colors.error,
  },
  chipBanText: { color: colors.error, fontSize: 10, fontWeight: '900' },
  hostModWrap: {
    width: '100%',
    gap: 6,
  },
  hostModToggle: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 11,
    backgroundColor: '#191B24',
    borderWidth: 1,
    borderColor: 'rgba(255, 98, 106, 0.4)',
  },
  hostModToggleBanned: {
    backgroundColor: 'rgba(255, 98, 106, 0.14)',
    borderColor: colors.error,
  },
  hostModToggleText: {
    flex: 1,
    color: colors.text,
    fontSize: 12,
    fontWeight: '800',
  },
  hostModList: {
    gap: 6,
    padding: 8,
    borderRadius: 11,
    backgroundColor: '#15151B',
    borderWidth: 1,
    borderColor: colors.border,
  },
  hostModRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 5,
    paddingHorizontal: 6,
    borderRadius: 8,
    backgroundColor: '#1D1D26',
  },
  hostModName: { color: colors.text, fontSize: 12.5, fontWeight: '800' },
  hostModSub: { color: colors.textMuted, fontSize: 10.5, fontWeight: '700' },
  modBanBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: colors.error,
  },
  modBanText: { color: '#101014', fontSize: 11, fontWeight: '900' },
  modUnmuteBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: colors.lime,
  },
  modUnmuteText: { color: '#101014', fontSize: 11, fontWeight: '900' },
  spoilerBanner: {
    width: '100%',
    borderRadius: 13,
    padding: 11,
    gap: 6,
    backgroundColor: 'rgba(255, 98, 106, 0.16)',
    borderWidth: 1.5,
    borderColor: colors.error,
  },
  spoilerHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  spoilerTitle: {
    flex: 1,
    color: colors.text,
    fontSize: 13,
    fontWeight: '900',
  },
  spoilerSub: {
    color: colors.textSecondary,
    fontSize: 11.5,
    fontWeight: '700',
  },
  hostUnmuteBannerBtn: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: 2,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    backgroundColor: colors.lime,
  },
  hostUnmuteBannerText: { color: '#101014', fontSize: 11.5, fontWeight: '900' },
});
