import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  PermissionsAndroid,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import type { IceServerConfig, VoiceParticipant } from '@chaos/shared';
import { getChaosSocket } from '../../lib/socket';
import { getActiveBackendUrl } from '../../lib/backendResolver';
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
  tracks?: Array<{ mid?: string; errorCode?: string }>;
}

interface WebRtcModule {
  RTCPeerConnection: new (config: unknown) => {
    addTransceiver: (track: unknown, init: unknown) => { mid: string | null };
    createOffer: () => Promise<{ type: string; sdp: string }>;
    createAnswer: () => Promise<{ type: string; sdp: string }>;
    setLocalDescription: (desc: unknown) => Promise<void>;
    setRemoteDescription: (desc: unknown) => Promise<void>;
    close: () => void;
    connectionState?: string;
    ontrack: ((e: unknown) => void) | null;
  };
  RTCSessionDescription: new (init: { type: string; sdp: string }) => unknown;
  mediaDevices: {
    getUserMedia: (constraints: unknown) => Promise<{
      getAudioTracks: () => Array<{ enabled: boolean; stop: () => void }>;
      getTracks: () => Array<{ stop: () => void }>;
    }>;
  };
}

function loadWebRtc(): WebRtcModule | null {
  try {
    // Dynamically loaded so Expo Go / web previews don't crash without the native module
    return require('react-native-webrtc') as WebRtcModule;
  } catch {
    return null;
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

export function MobileVoiceBar() {
  const playerId = useChaosStore((s) => s.playerId);
  const [status, setStatus] = useState<'idle' | 'connecting' | 'connected'>('idle');
  const [isMuted, setIsMuted] = useState(true);
  const [participants, setParticipants] = useState<VoiceParticipant[]>([]);

  const pcRef = useRef<InstanceType<WebRtcModule['RTCPeerConnection']> | null>(null);
  const streamRef = useRef<Awaited<ReturnType<WebRtcModule['mediaDevices']['getUserMedia']>> | null>(
    null
  );
  const sessionIdRef = useRef<string | null>(null);
  const subscribedRef = useRef<Set<string>>(new Set());
  const pullChainRef = useRef<Promise<void>>(Promise.resolve());

  const postSfu = useCallback(async <T,>(path: string, method: 'POST' | 'PUT', body?: unknown): Promise<T> => {
    const base = getActiveBackendUrl().replace(/\/+$/, '');
    const token = useChaosStore.getState().sessionToken;
    const res = await fetch(`${base}/api/sfu${path}`, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (!res.ok) {
      throw new Error(`SFU error ${res.status}`);
    }
    return (await res.json()) as T;
  }, []);

  const cleanup = useCallback(() => {
    sessionIdRef.current = null;
    subscribedRef.current.clear();
    if (streamRef.current) {
      try {
        for (const t of streamRef.current.getTracks()) t.stop();
      } catch {
        // ignore
      }
      streamRef.current = null;
    }
    if (pcRef.current) {
      try {
        pcRef.current.close();
      } catch {
        // ignore
      }
      pcRef.current = null;
    }
    setIsMuted(true);
    setStatus('idle');
  }, []);

  const subscribeTrack = useCallback(
    (webrtc: WebRtcModule, ref: SfuTrackRef) => {
      if (!sessionIdRef.current || subscribedRef.current.has(ref.playerId)) return;
      subscribedRef.current.add(ref.playerId);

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
          if (pullRes.requiresImmediateRenegotiation && pullRes.sessionDescription) {
            await pc.setRemoteDescription(
              new webrtc.RTCSessionDescription(pullRes.sessionDescription)
            );
            const answer = await pc.createAnswer();
            await pc.setLocalDescription(answer);
            await postSfu(`/sessions/${sid}/renegotiate`, 'PUT', {
              sessionDescription: { type: answer.type, sdp: answer.sdp },
            });
          }
        })
        .catch(() => {
          subscribedRef.current.delete(ref.playerId);
        });
    },
    [postSfu]
  );

  const handleJoin = useCallback(async () => {
    if (status !== 'idle') return;
    const webrtc = loadWebRtc();
    if (!webrtc) {
      showArcadeAlert({
        title: 'Voice Chat Ready for Next Build',
        message:
          'Native WebRTC voice chat is configured and will activate in your next Android APK/AAB build.',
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
    setStatus('connecting');

    try {
      const stream = await webrtc.mediaDevices.getUserMedia({ audio: true, video: false });
      for (const t of stream.getAudioTracks()) t.enabled = false;
      streamRef.current = stream;

      const socket = getChaosSocket();
      socket.emit('voice:join', async (res) => {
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
        setParticipants(res.data.participants);
        const extended = res.data as {
          iceServers: IceServerConfig[];
          sfuEnabled?: boolean;
          sfuTracks?: SfuTrackRef[];
        };

        if (!extended.sfuEnabled) {
          cleanup();
          showArcadeAlert({
            title: 'Voice Unavailable',
            message:
              'Cloudflare SFU voice is temporarily paused or reached its free monthly safety cap.',
            tone: 'warning',
            icon: 'cloud-offline-outline',
          });
          return;
        }

        try {
          const sess = await postSfu<{ sessionId?: string }>('/sessions/new', 'POST');
          if (!sess.sessionId) throw new Error('No SFU session id');
          sessionIdRef.current = sess.sessionId;

          const pc = new webrtc.RTCPeerConnection({
            iceServers:
              extended.iceServers.length > 0
                ? extended.iceServers
                : [{ urls: 'stun:stun.l.google.com:19302' }],
            bundlePolicy: 'max-bundle',
          });
          pcRef.current = pc;

          const audioTrack = stream.getAudioTracks()[0];
          if (!audioTrack) throw new Error('No audio track');
          const trackName = `mob-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
          const trans = pc.addTransceiver(audioTrack, { direction: 'sendonly', streams: [stream] });

          const offer = await pc.createOffer();
          await pc.setLocalDescription(offer);

          const pubRes = await postSfu<CfTracksRes>(`/sessions/${sess.sessionId}/tracks/new`, 'POST', {
            sessionDescription: { type: offer.type, sdp: offer.sdp },
            tracks: [{ location: 'local', mid: trans.mid, trackName }],
          });
          if (pubRes.sessionDescription) {
            await pc.setRemoteDescription(
              new webrtc.RTCSessionDescription(pubRes.sessionDescription)
            );
          }

          socket.emit('voice:sfu:publish', { sessionId: sess.sessionId, trackName });
          for (const ref of extended.sfuTracks ?? []) {
            if (ref.playerId !== playerId) subscribeTrack(webrtc, ref);
          }

          setIsMuted(true);
          setStatus('connected');
          triggerHaptic('success');
        } catch {
          cleanup();
          showArcadeAlert({
            title: 'Voice Connection Failed',
            message: 'Could not connect to Cloudflare voice server.',
            tone: 'danger',
            icon: 'wifi-outline',
          });
        }
      });
    } catch {
      cleanup();
      showArcadeAlert({
        title: 'Microphone Error',
        message: 'Could not start microphone.',
        tone: 'danger',
        icon: 'mic-off-outline',
      });
    }
  }, [cleanup, playerId, postSfu, status, subscribeTrack]);

  const handleLeave = useCallback(() => {
    triggerHaptic('light');
    getChaosSocket().emit('voice:leave');
    cleanup();
  }, [cleanup]);

  const handleToggleMute = useCallback(() => {
    if (!streamRef.current) return;
    const nextMuted = !isMuted;
    for (const t of streamRef.current.getAudioTracks()) t.enabled = !nextMuted;
    setIsMuted(nextMuted);
    triggerHaptic('light');
    getChaosSocket().emit('voice:mute', { isMuted: nextMuted });
  }, [isMuted]);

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
    const onLeft = ({ playerId: leftId }: { playerId: string }) => {
      subscribedRef.current.delete(leftId);
      setParticipants((prev) => prev.filter((x) => x.playerId !== leftId));
    };
    const onSfuTrack = (ref: SfuTrackRef) => {
      if (ref.playerId === playerId) return;
      const webrtc = loadWebRtc();
      if (webrtc && sessionIdRef.current) subscribeTrack(webrtc, ref);
    };
    const onSfuRemoved = ({ playerId: leftId }: { playerId: string }) => {
      subscribedRef.current.delete(leftId);
    };

    socket.on('voice:participants', onParticipants);
    socket.on('voice:participant:joined', onJoined);
    socket.on('voice:participant:left', onLeft);
    socket.on('voice:sfu:track', onSfuTrack);
    socket.on('voice:sfu:removed', onSfuRemoved);

    return () => {
      socket.off('voice:participants', onParticipants);
      socket.off('voice:participant:joined', onJoined);
      socket.off('voice:participant:left', onLeft);
      socket.off('voice:sfu:track', onSfuTrack);
      socket.off('voice:sfu:removed', onSfuRemoved);
    };
  }, [playerId, subscribeTrack]);

  useEffect(() => {
    return () => {
      if (sessionIdRef.current) getChaosSocket().emit('voice:leave');
      cleanup();
    };
  }, [cleanup]);

  if (status === 'idle') {
    return (
      <Pressable style={styles.joinBtn} onPress={handleJoin}>
        <Ionicons name="mic-outline" size={14} color={colors.lime} />
        <Text style={styles.joinText}>
          Voice{participants.length > 0 ? ` (${participants.length})` : ''}
        </Text>
      </Pressable>
    );
  }

  if (status === 'connecting') {
    return (
      <View style={styles.connectedWrap}>
        <ActivityIndicator size="small" color={colors.lime} />
        <Text style={styles.joinText}>Joining…</Text>
      </View>
    );
  }

  const anySpeaking = participants.some((p) => p.isSpeaking);

  return (
    <View
      style={[
        styles.connectedWrap,
        anySpeaking && { borderColor: colors.lime, backgroundColor: 'rgba(197,243,106,0.14)' },
      ]}
    >
      <Pressable
        style={[styles.iconBtn, isMuted ? styles.mutedBtn : styles.liveBtn]}
        onPress={handleToggleMute}
      >
        <Ionicons
          name={isMuted ? 'mic-off' : 'mic'}
          size={14}
          color={isMuted ? colors.textSecondary : '#101014'}
        />
      </Pressable>
      <Text style={[styles.countText, anySpeaking && { color: colors.lime }]}>
        {anySpeaking ? '● ' : ''}{participants.length}
      </Text>
      <Pressable style={styles.leaveBtn} onPress={handleLeave}>
        <Ionicons name="call" size={13} color="#FFF" />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  joinBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 9,
    backgroundColor: 'rgba(197,243,106,0.12)',
    borderWidth: 1,
    borderColor: 'rgba(197,243,106,0.35)',
  },
  joinText: { color: colors.lime, fontSize: 11, fontWeight: '800' },
  connectedWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 6,
    paddingVertical: 3,
    borderRadius: 10,
    backgroundColor: '#191922',
    borderWidth: 1,
    borderColor: 'rgba(197,243,106,0.4)',
  },
  iconBtn: {
    width: 24,
    height: 24,
    borderRadius: 99,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mutedBtn: { backgroundColor: '#2A2936' },
  liveBtn: { backgroundColor: colors.lime },
  countText: { color: colors.text, fontSize: 11, fontWeight: '900' },
  leaveBtn: {
    width: 24,
    height: 24,
    borderRadius: 99,
    backgroundColor: colors.error,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
