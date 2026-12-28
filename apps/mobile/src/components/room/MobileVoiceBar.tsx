import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  NativeModules,
  PermissionsAndroid,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { setAudioModeAsync } from 'expo-audio';
import Ionicons from '@expo/vector-icons/Ionicons';
import type { IceServerConfig, VoiceParticipant } from '@chaos/shared';
import { getChaosSocket } from '../../lib/socket';
import { getActiveBackendUrl } from '../../lib/backendResolver';
import { AUTH_TOKEN_KEY } from '../../lib/api';
import { getStoredItem } from '../../lib/storage';
import { useChaosStore } from '../../stores/useChaosStore';
import { colors } from '../../theme/colors';
import { triggerHaptic } from '../../lib/feedback';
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
  getStats?: () => Promise<unknown>;
  close: () => void;
  ontrack: ((e: NativeTrackEvent) => void) | null;
  onicecandidate: ((e: { candidate?: { toJSON?: () => unknown } | null }) => void) | null;
  onconnectionstatechange: (() => void) | null;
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
  isMuted: boolean;
  speakerOn: boolean;
  participants: VoiceParticipant[];
  handleJoin: () => void;
  handleLeave: () => void;
  handleCancel: () => void;
  handleToggleMute: () => void;
  handleToggleSpeaker: () => void;
}

const MobileVoiceContext = createContext<MobileVoiceContextValue | null>(null);
const RETRY_DELAYS_MS = [800, 1800, 3500] as const;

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

async function requestMicPermission(): Promise<boolean> {
  if (Platform.OS !== 'android') return true;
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
    return res === PermissionsAndroid.RESULTS.GRANTED;
  } catch {
    return false;
  }
}

function readAudioLevelFromStats(stats: unknown): number {
  if (!stats) return 0;
  let maxLevel = 0;

  const inspectEntry = (entry: unknown) => {
    if (!entry || typeof entry !== 'object') return;
    const rec = entry as Record<string, unknown>;
    const type = rec.type;
    if (type !== 'media-source' && type !== 'outbound-rtp') return;
    const kind = rec.kind ?? rec.mediaType;
    if (kind !== undefined && kind !== 'audio') return;
    const level = Number(rec.audioLevel ?? 0);
    if (Number.isFinite(level) && level > maxLevel) {
      maxLevel = level;
    }
  };

  if (stats instanceof Map) {
    stats.forEach((v) => inspectEntry(v));
  } else if (typeof stats === 'object') {
    for (const v of Object.values(stats as Record<string, unknown>)) {
      inspectEntry(v);
    }
  }
  return maxLevel;
}

export function MobileVoiceProvider({ children }: { children: React.ReactNode }) {
  const playerId = useChaosStore((s) => s.playerId);
  const [status, setStatus] = useState<'idle' | 'connecting' | 'connected'>('idle');
  const [isMuted, setIsMuted] = useState(true);
  const [speakerOn, setSpeakerOn] = useState(true);
  const [participants, setParticipants] = useState<VoiceParticipant[]>([]);

  const pcRef = useRef<NativePeerConnection | null>(null);
  const peersRef = useRef<Map<string, NativePeerConnection>>(new Map());
  const pendingIceRef = useRef<Map<string, unknown[]>>(new Map());
  const remoteStreamsRef = useRef<Map<string, unknown>>(new Map());
  const iceServersRef = useRef<IceServerConfig[]>([]);
  const streamRef = useRef<NativeMediaStream | null>(null);
  const sessionIdRef = useRef<string | null>(null);
  const modeRef = useRef<'none' | 'sfu' | 'p2p'>('none');
  const subscribedRef = useRef<Set<string>>(new Set());
  const retryTimersRef = useRef<Set<ReturnType<typeof setTimeout>>>(new Set());
  const pullChainRef = useRef<Promise<void>>(Promise.resolve());
  const speakingTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const lastSpeakingRef = useRef(false);
  const silentTicksRef = useRef(0);
  const attemptSeqRef = useRef(0);
  const isMutedRef = useRef(true);
  const speakerOnRef = useRef(true);
  isMutedRef.current = isMuted;
  speakerOnRef.current = speakerOn;

  const postSfu = useCallback(
    async <T,>(path: string, method: 'POST' | 'PUT', body?: unknown): Promise<T> => {
      const base = getActiveBackendUrl().replace(/\/+$/, '');
      const token =
        useChaosStore.getState().sessionToken || (await getStoredItem(AUTH_TOKEN_KEY));
      const res = await fetch(`${base}/api/sfu${path}`, {
        method,
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      if (!res.ok) {
        const snippet = (await res.text().catch(() => '')).slice(0, 140);
        throw new Error(`SFU ${res.status}${snippet ? `: ${snippet}` : ''}`);
      }
      return (await res.json()) as T;
    },
    []
  );

  const retainRemoteTrack = useCallback((key: string, ev: NativeTrackEvent) => {
    if (ev.track) {
      ev.track.enabled = true;
    }
    if (Array.isArray(ev.streams) && ev.streams.length > 0) {
      for (const s of ev.streams) {
        for (const t of s.getAudioTracks?.() ?? []) {
          t.enabled = true;
        }
      }
      remoteStreamsRef.current.set(key, ev.streams[0]);
    } else if (ev.track) {
      remoteStreamsRef.current.set(key, ev.track);
    }
  }, []);

  const cleanupPeer = useCallback((targetId: string) => {
    const pc = peersRef.current.get(targetId);
    if (pc) {
      try {
        pc.ontrack = null;
        pc.onicecandidate = null;
        pc.onconnectionstatechange = null;
        pc.close();
      } catch {
        // ignore
      }
      peersRef.current.delete(targetId);
    }
    pendingIceRef.current.delete(targetId);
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

      const activePc =
        pcRef.current ?? peersRef.current.values().next().value ?? null;
      if (!activePc || typeof activePc.getStats !== 'function') return;

      void activePc
        .getStats()
        .then((stats) => {
          const level = readAudioLevelFromStats(stats);
          const speakingNow = level > 0.015;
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
    for (const timer of retryTimersRef.current) {
      clearTimeout(timer);
    }
    retryTimersRef.current.clear();

    sessionIdRef.current = null;
    modeRef.current = 'none';
    subscribedRef.current.clear();

    if (pcRef.current) {
      try {
        pcRef.current.ontrack = null;
        pcRef.current.onicecandidate = null;
        pcRef.current.onconnectionstatechange = null;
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

    setIsMuted(true);
    setStatus('idle');
  }, [cleanupPeer, stopSpeakingMonitor]);

  const deleteSubscribedForPlayer = useCallback((targetId: string) => {
    const prefix = `${targetId}:`;
    for (const key of Array.from(subscribedRef.current)) {
      if (key.startsWith(prefix)) {
        subscribedRef.current.delete(key);
      }
    }
  }, []);

  const subscribeTrack = useCallback(
    (webrtc: WebRtcModule, ref: SfuTrackRef, attempt = 0) => {
      const subKey = `${ref.playerId}:${ref.sessionId}:${ref.trackName}`;
      if (!sessionIdRef.current || subscribedRef.current.has(subKey)) return;
      subscribedRef.current.add(subKey);

      pullChainRef.current = pullChainRef.current
        .then(async () => {
          const pc = pcRef.current;
          const sid = sessionIdRef.current;
          if (!pc || !sid) return;

          const pullRes = await postSfu<CfTracksRes>(`/sessions/${sid}/tracks/new`, 'POST', {
            tracks: [
              {
                location: 'remote',
                sessionId: ref.sessionId,
                trackName: ref.trackName,
              },
            ],
          });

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

          if (pullRes.requiresImmediateRenegotiation && pullRes.sessionDescription) {
            await pc.setRemoteDescription(
              new webrtc.RTCSessionDescription(pullRes.sessionDescription)
            );
            const answer = await pc.createAnswer();
            await pc.setLocalDescription(answer);
            const ansSdp = pc.localDescription?.sdp || answer.sdp;
            await postSfu(`/sessions/${sid}/renegotiate`, 'PUT', {
              sessionDescription: { type: 'answer', sdp: ansSdp },
            });
          }
        })
        .catch(() => {
          subscribedRef.current.delete(subKey);
          if (attempt < RETRY_DELAYS_MS.length && sessionIdRef.current) {
            const timer = setTimeout(() => {
              retryTimersRef.current.delete(timer);
              if (sessionIdRef.current) {
                subscribeTrack(webrtc, ref, attempt + 1);
              }
            }, RETRY_DELAYS_MS[attempt]);
            retryTimersRef.current.add(timer);
          }
        });
    },
    [postSfu]
  );

  const createP2pPeerConnection = useCallback(
    (webrtc: WebRtcModule, targetPlayerId: string): NativePeerConnection => {
      cleanupPeer(targetPlayerId);
      const socket = getChaosSocket();

      const pc = new webrtc.RTCPeerConnection({
        iceServers:
          iceServersRef.current.length > 0
            ? iceServersRef.current
            : [{ urls: 'stun:stun.l.google.com:19302' }],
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

      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'failed') {
          pc.restartIce?.();
        }
      };

      peersRef.current.set(targetPlayerId, pc);
      return pc;
    },
    [cleanupPeer, retainRemoteTrack]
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
      const socket = getChaosSocket();
      for (const peer of participantList) {
        if (attemptSeqRef.current !== attemptId) return;
        if (!meId || peer.playerId === meId) continue;
        const pc = createP2pPeerConnection(webrtc, peer.playerId);
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        const localDesc = {
          type: 'offer' as const,
          sdp: pc.localDescription?.sdp || offer.sdp,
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

    const granted = await requestMicPermission();
    if (!granted) {
      showArcadeAlert({
        title: 'Microphone Blocked',
        message: 'Allow microphone access to join live voice chat.',
        tone: 'warning',
        icon: 'mic-off-outline',
      });
      return;
    }

    triggerHaptic('medium');
    const attemptId = ++attemptSeqRef.current;
    setStatus('connecting');

    try {
      await applyVoiceAudioMode(speakerOnRef.current);
      const stream = await webrtc.mediaDevices.getUserMedia({ audio: true, video: false });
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
            modeRef.current = 'sfu';

            const pc = new webrtc.RTCPeerConnection({
              iceServers:
                iceServersRef.current.length > 0
                  ? iceServersRef.current
                  : [{ urls: 'stun:stun.l.google.com:19302' }],
              bundlePolicy: 'max-bundle',
            });
            pcRef.current = pc;

            pc.ontrack = (ev) => {
              const key = `sfu:${ev.transceiver?.mid ?? ev.track?.id ?? Date.now()}`;
              retainRemoteTrack(key, ev);
            };
            pc.onconnectionstatechange = () => {
              if (pc.connectionState === 'failed') {
                pc.restartIce?.();
              }
            };

            const audioTrack = stream.getAudioTracks()[0];
            if (!audioTrack) throw new Error('No audio track found');
            const trackName = `mob-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
            const trans = pc.addTransceiver(audioTrack, {
              direction: 'sendonly',
              streamIds: stream.id ? [stream.id] : [],
            });

            const offer = await pc.createOffer();
            await pc.setLocalDescription(offer);
            const localSdp = pc.localDescription?.sdp || offer.sdp;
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
            }

            socket.emit('voice:sfu:publish', { sessionId: sess.sessionId, trackName });
            for (const ref of extended.sfuTracks ?? []) {
              if (ref.playerId !== meId) subscribeTrack(webrtc, ref);
            }

            setIsMuted(true);
            setStatus('connected');
            startSpeakingMonitor();
            triggerHaptic('success');
            return;
          } catch (err) {
            sfuErrorMsg = err instanceof Error ? err.message : 'SFU handshake failed';
            sessionIdRef.current = null;
            modeRef.current = 'none';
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
          await connectP2p(webrtc, participantList, meId, attemptId);
          if (attemptSeqRef.current !== attemptId) return;
          setIsMuted(true);
          setStatus('connected');
          startSpeakingMonitor();
          triggerHaptic('success');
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
  ]);

  const handleLeave = useCallback(() => {
    triggerHaptic('light');
    attemptSeqRef.current += 1;
    getChaosSocket().emit('voice:leave');
    cleanup();
  }, [cleanup]);

  const handleCancel = useCallback(() => {
    triggerHaptic('light');
    attemptSeqRef.current += 1;
    getChaosSocket().emit('voice:leave');
    cleanup();
  }, [cleanup]);

  const handleToggleMute = useCallback(() => {
    if (!streamRef.current) return;
    const nextMuted = !isMuted;
    for (const t of streamRef.current.getAudioTracks()) t.enabled = !nextMuted;
    setIsMuted(nextMuted);
    if (nextMuted && lastSpeakingRef.current) {
      lastSpeakingRef.current = false;
      silentTicksRef.current = 0;
      getChaosSocket().emit('voice:speaking', { isSpeaking: false });
    }
    triggerHaptic('light');
    getChaosSocket().emit('voice:mute', { isMuted: nextMuted });
  }, [isMuted]);

  const handleToggleSpeaker = useCallback(() => {
    const nextSpeaker = !speakerOn;
    setSpeakerOn(nextSpeaker);
    triggerHaptic('light');
    void applyVoiceAudioMode(nextSpeaker);
  }, [speakerOn]);

  useEffect(() => {
    const socket = getChaosSocket();
    const onParticipants = (list: VoiceParticipant[]) => setParticipants(list);
    const onJoined = (p: VoiceParticipant) => {
      setParticipants((prev) =>
        prev.some((x) => x.playerId === p.playerId)
          ? prev.map((x) => (x.playerId === p.playerId ? p : x))
          : [...prev, p]
      );
    };
    const onUpdated = (p: VoiceParticipant) => {
      setParticipants((prev) =>
        prev.some((x) => x.playerId === p.playerId)
          ? prev.map((x) => (x.playerId === p.playerId ? p : x))
          : [...prev, p]
      );
    };
    const onLeft = ({ playerId: leftId }: { playerId: string }) => {
      deleteSubscribedForPlayer(leftId);
      cleanupPeer(leftId);
      setParticipants((prev) => prev.filter((x) => x.playerId !== leftId));
    };
    const onSfuTrack = (ref: SfuTrackRef) => {
      if (ref.playerId === playerId) return;
      const webrtc = loadWebRtc();
      if (webrtc && sessionIdRef.current) subscribeTrack(webrtc, ref);
    };
    const onSfuRemoved = ({ playerId: leftId }: { playerId: string }) => {
      deleteSubscribedForPlayer(leftId);
    };

    const onOffer = async ({
      fromPlayerId,
      sdp,
    }: {
      fromPlayerId: string;
      sdp: unknown;
    }) => {
      if (!streamRef.current || modeRef.current === 'sfu') return;
      if (!sdp || typeof sdp !== 'object') return;
      const webrtc = loadWebRtc();
      if (!webrtc) return;
      try {
        const pc = createP2pPeerConnection(webrtc, fromPlayerId);
        await pc.setRemoteDescription(
          new webrtc.RTCSessionDescription(sdp as { type: string; sdp: string })
        );
        await flushPendingIce(webrtc, fromPlayerId, pc);
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        getChaosSocket().emit('voice:answer', {
          targetPlayerId: fromPlayerId,
          sdp: { type: 'answer', sdp: pc.localDescription?.sdp || answer.sdp },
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

    socket.on('voice:participants', onParticipants);
    socket.on('voice:participant:joined', onJoined);
    socket.on('voice:participant:updated', onUpdated);
    socket.on('voice:participant:left', onLeft);
    socket.on('voice:sfu:track', onSfuTrack);
    socket.on('voice:sfu:removed', onSfuRemoved);
    socket.on('voice:offer', onOffer);
    socket.on('voice:answer', onAnswer);
    socket.on('voice:ice-candidate', onIce);

    return () => {
      socket.off('voice:participants', onParticipants);
      socket.off('voice:participant:joined', onJoined);
      socket.off('voice:participant:updated', onUpdated);
      socket.off('voice:participant:left', onLeft);
      socket.off('voice:sfu:track', onSfuTrack);
      socket.off('voice:sfu:removed', onSfuRemoved);
      socket.off('voice:offer', onOffer);
      socket.off('voice:answer', onAnswer);
      socket.off('voice:ice-candidate', onIce);
    };
  }, [
    cleanupPeer,
    createP2pPeerConnection,
    deleteSubscribedForPlayer,
    flushPendingIce,
    playerId,
    subscribeTrack,
  ]);

  useEffect(() => {
    return () => {
      attemptSeqRef.current += 1;
      if (sessionIdRef.current || modeRef.current !== 'none') {
        getChaosSocket().emit('voice:leave');
      }
      cleanup();
    };
  }, [cleanup]);

  return (
    <MobileVoiceContext.Provider
      value={{
        status,
        isMuted,
        speakerOn,
        participants,
        handleJoin,
        handleLeave,
        handleCancel,
        handleToggleMute,
        handleToggleSpeaker,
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
  const {
    status,
    isMuted,
    speakerOn,
    participants,
    handleJoin,
    handleLeave,
    handleCancel,
    handleToggleMute,
    handleToggleSpeaker,
  } = useMobileVoice();

  if (status === 'idle') {
    const activeCount = participants.length;
    return (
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

  return (
    <View
      style={[
        styles.connectedDeck,
        deckActive && styles.connectedDeckActive,
      ]}
    >
      <View style={styles.deckHeader}>
        <View style={styles.statusRow}>
          <View
            style={[
              styles.statusDot,
              { backgroundColor: isMuted ? colors.warning : colors.lime },
            ]}
          />
          <Text
            style={[
              styles.statusLabel,
              { color: isMuted ? colors.warning : colors.lime },
            ]}
          >
            {isMuted ? 'MIC MUTED' : 'VOICE LIVE'}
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
            isMuted ? styles.muteBtnMuted : styles.muteBtnLive,
            pressed && styles.cardPressed,
          ]}
          onPress={handleToggleMute}
          accessibilityRole="button"
          accessibilityLabel={isMuted ? 'Unmute microphone' : 'Mute microphone'}
        >
          <Ionicons
            name={isMuted ? 'mic-off' : 'mic'}
            size={20}
            color={isMuted ? colors.warning : '#101014'}
          />
          <Text
            style={[
              styles.muteBtnText,
              { color: isMuted ? colors.text : '#101014' },
            ]}
          >
            {isMuted ? 'Unmute Mic' : 'Mic On • Mute'}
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
          {participants.map((p) => (
            <View
              key={p.playerId}
              style={[
                styles.participantChip,
                p.isSpeaking && styles.participantChipSpeaking,
              ]}
            >
              <Ionicons
                name={p.isMuted ? 'mic-off' : 'mic'}
                size={12}
                color={
                  p.isSpeaking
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
                ]}
                numberOfLines={1}
              >
                {p.nickname}
              </Text>
            </View>
          ))}
        </View>
      )}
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
  participantName: { color: colors.textSecondary, fontSize: 11.5, fontWeight: '800' },
});
