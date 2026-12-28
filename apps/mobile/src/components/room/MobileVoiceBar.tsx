import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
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

interface MobileVoiceContextValue {
  status: 'idle' | 'connecting' | 'connected';
  isMuted: boolean;
  participants: VoiceParticipant[];
  handleJoin: () => void;
  handleLeave: () => void;
  handleCancel: () => void;
  handleToggleMute: () => void;
}

const MobileVoiceContext = createContext<MobileVoiceContextValue | null>(null);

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

export function MobileVoiceProvider({ children }: { children: React.ReactNode }) {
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
  const attemptSeqRef = useRef(0);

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
    const attemptId = ++attemptSeqRef.current;
    setStatus('connecting');

    try {
      const stream = await webrtc.mediaDevices.getUserMedia({ audio: true, video: false });
      if (attemptSeqRef.current !== attemptId) {
        try {
          for (const t of stream.getTracks()) t.stop();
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
          if (attemptSeqRef.current !== attemptId) return;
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
          if (attemptSeqRef.current !== attemptId) return;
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
          if (attemptSeqRef.current === attemptId) {
            cleanup();
            showArcadeAlert({
              title: 'Voice Connection Failed',
              message: 'Could not connect to Cloudflare voice server.',
              tone: 'danger',
              icon: 'wifi-outline',
            });
          }
        }
      });
    } catch {
      if (attemptSeqRef.current === attemptId) {
        cleanup();
        showArcadeAlert({
          title: 'Microphone Error',
          message: 'Could not start microphone.',
          tone: 'danger',
          icon: 'mic-off-outline',
        });
      }
    }
  }, [cleanup, playerId, postSfu, status, subscribeTrack]);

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
    const onUpdated = (p: VoiceParticipant) => {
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
    socket.on('voice:participant:updated', onUpdated);
    socket.on('voice:participant:left', onLeft);
    socket.on('voice:sfu:track', onSfuTrack);
    socket.on('voice:sfu:removed', onSfuRemoved);

    return () => {
      socket.off('voice:participants', onParticipants);
      socket.off('voice:participant:joined', onJoined);
      socket.off('voice:participant:updated', onUpdated);
      socket.off('voice:participant:left', onLeft);
      socket.off('voice:sfu:track', onSfuTrack);
      socket.off('voice:sfu:removed', onSfuRemoved);
    };
  }, [playerId, subscribeTrack]);

  useEffect(() => {
    return () => {
      attemptSeqRef.current += 1;
      if (sessionIdRef.current) getChaosSocket().emit('voice:leave');
      cleanup();
    };
  }, [cleanup]);

  return (
    <MobileVoiceContext.Provider
      value={{
        status,
        isMuted,
        participants,
        handleJoin,
        handleLeave,
        handleCancel,
        handleToggleMute,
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
    participants,
    handleJoin,
    handleLeave,
    handleCancel,
    handleToggleMute,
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
  controlsRow: { flexDirection: 'row', gap: 10 },
  muteBtn: {
    flex: 1,
    minHeight: 46,
    borderRadius: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 14,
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
  muteBtnText: { fontSize: 14.5, fontWeight: '900' },
  leaveBtn: {
    minHeight: 46,
    borderRadius: 12,
    backgroundColor: colors.error,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 18,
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
