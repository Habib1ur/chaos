'use client';

import React, { createContext, useCallback, useContext, useEffect, useRef } from 'react';
import type { IceServerConfig } from '@chaos/shared';
import { getChaosSocket } from '@/lib/socket';
import { useChaosStore } from '@/stores/useChaosStore';
import { useVoiceStore } from '@/stores/useVoiceStore';
import { useToastStore } from '@/components/shared/Toast';
import { CfSfuClient, type SfuTrackRef } from '@/lib/cfSfuClient';

interface VoiceContextValue {
  joinVoice: () => Promise<void>;
  leaveVoice: () => void;
  toggleMute: () => void;
  toggleDeafen: () => void;
  updatePeerVolume: (playerId: string, volume: number) => void;
  applyAudioDevices: () => Promise<void>;
}

const VoiceContext = createContext<VoiceContextValue | null>(null);

export function useVoice() {
  const ctx = useContext(VoiceContext);
  if (!ctx) {
    throw new Error('useVoice must be used inside VoiceProvider');
  }
  return ctx;
}

function tuneVoiceSdp(desc: RTCSessionDescriptionInit): RTCSessionDescriptionInit {
  if (!desc.sdp) return desc;
  // Enable Opus DTX (silence suppression) and 24kbps voice-optimized bitrate
  const sdp = desc.sdp.replace(
    /a=fmtp:111 ([^\r\n]+)/g,
    (_m, params: string) => {
      let next = params;
      if (!next.includes('usedtx=')) next += ';usedtx=1';
      if (!next.includes('maxaveragebitrate=')) next += ';maxaveragebitrate=24000';
      return `a=fmtp:111 ${next}`;
    }
  );
  return { ...desc, sdp };
}

export function VoiceProvider({ children }: { children: React.ReactNode }) {
  const playerId = useChaosStore((s) => s.playerId);
  const toast = useToastStore((s) => s.push);

  const localStreamRef = useRef<MediaStream | null>(null);
  const peersRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const sfuRef = useRef<CfSfuClient | null>(null);
  const knownSfuTracksRef = useRef<Map<string, SfuTrackRef>>(new Map());
  const pendingIceRef = useRef<Map<string, RTCIceCandidateInit[]>>(new Map());
  const remoteAudioRef = useRef<Map<string, HTMLAudioElement>>(new Map());
  const iceServersRef = useRef<IceServerConfig[]>([]);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const speakingTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const autoplayResumeRef = useRef<(() => void) | null>(null);
  const reconnectVoiceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const joinSeqRef = useRef(0);
  const lastSpeakingRef = useRef(false);
  const silentFramesRef = useRef(0);

  const cleanupPeer = useCallback((peerId: string) => {
    const pc = peersRef.current.get(peerId);
    if (pc) {
      pc.onicecandidate = null;
      pc.ontrack = null;
      pc.onconnectionstatechange = null;
      pc.close();
      peersRef.current.delete(peerId);
    }
    pendingIceRef.current.delete(peerId);
    const audio = remoteAudioRef.current.get(peerId);
    if (audio) {
      audio.srcObject = null;
      audio.remove();
      remoteAudioRef.current.delete(peerId);
    }
  }, []);

  const cleanupAllMedia = useCallback(() => {
    if (reconnectVoiceTimerRef.current) {
      clearTimeout(reconnectVoiceTimerRef.current);
      reconnectVoiceTimerRef.current = null;
    }
    if (autoplayResumeRef.current && typeof window !== 'undefined') {
      window.removeEventListener('pointerdown', autoplayResumeRef.current);
      window.removeEventListener('keydown', autoplayResumeRef.current);
      autoplayResumeRef.current = null;
    }
    if (speakingTimerRef.current) {
      clearInterval(speakingTimerRef.current);
      speakingTimerRef.current = null;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => { });
      audioCtxRef.current = null;
    }
    if (localStreamRef.current) {
      for (const track of localStreamRef.current.getTracks()) {
        track.stop();
      }
      localStreamRef.current = null;
    }
    if (sfuRef.current) {
      sfuRef.current.close();
      sfuRef.current = null;
    }
    knownSfuTracksRef.current.clear();
    for (const peerId of Array.from(peersRef.current.keys())) {
      cleanupPeer(peerId);
    }
    for (const audio of remoteAudioRef.current.values()) {
      audio.srcObject = null;
      audio.remove();
    }
    remoteAudioRef.current.clear();
    lastSpeakingRef.current = false;
  }, [cleanupPeer]);

  const attachRemoteStream = useCallback((targetPlayerId: string, stream: MediaStream) => {
    let audio = remoteAudioRef.current.get(targetPlayerId);
    if (!audio) {
      audio = document.createElement('audio');
      audio.autoplay = true;
      audio.setAttribute('playsinline', 'true');
      document.body.appendChild(audio);
      remoteAudioRef.current.set(targetPlayerId, audio);
    }
    audio.srcObject = stream;
    for (const track of stream.getAudioTracks()) {
      track.onunmute = () => {
        audio?.play().catch(() => { });
      };
    }

    const state = useVoiceStore.getState();
    const vol = state.peerVolumes[targetPlayerId] ?? 100;
    audio.muted = state.isDeafened;
    audio.volume = Math.min(1, vol / 100);

    if (
      state.selectedOutputId &&
      'setSinkId' in audio &&
      typeof (audio as HTMLAudioElement & { setSinkId?: (id: string) => Promise<void> })
        .setSinkId === 'function'
    ) {
      (audio as HTMLAudioElement & { setSinkId: (id: string) => Promise<void> })
        .setSinkId(state.selectedOutputId)
        .catch(() => { });
    }

    audio.play().catch(() => {
      if (autoplayResumeRef.current || typeof window === 'undefined') return;
      const resumeAudio = () => {
        for (const el of remoteAudioRef.current.values()) {
          el.play().catch(() => {});
        }
        window.removeEventListener('pointerdown', resumeAudio);
        window.removeEventListener('keydown', resumeAudio);
        if (autoplayResumeRef.current === resumeAudio) {
          autoplayResumeRef.current = null;
        }
      };
      autoplayResumeRef.current = resumeAudio;
      window.addEventListener('pointerdown', resumeAudio, { passive: true });
      window.addEventListener('keydown', resumeAudio, { passive: true });
    });
  }, []);

  const syncP2pIceState = useCallback(() => {
    if (sfuRef.current) return;
    const pcs = Array.from(peersRef.current.values());
    if (pcs.length === 0) {
      useVoiceStore.getState().setIceState('connected');
      return;
    }
    const states = pcs.map((p) => p.iceConnectionState || p.connectionState);
    if (states.some((s) => s === 'connected' || s === 'completed')) {
      useVoiceStore.getState().setIceState('connected');
    } else if (states.every((s) => s === 'failed' || s === 'closed')) {
      useVoiceStore.getState().setIceState('failed');
    } else {
      useVoiceStore.getState().setIceState('connecting');
    }
  }, []);

  const createPeerConnection = useCallback(
    (targetPlayerId: string) => {
      cleanupPeer(targetPlayerId);
      const socket = getChaosSocket();

      const pc = new RTCPeerConnection({
        iceServers:
          iceServersRef.current.length > 0
            ? iceServersRef.current
            : [
                {
                  urls: [
                    'stun:stun.cloudflare.com:3478',
                    'stun:stun.l.google.com:19302',
                  ],
                },
              ],
      });

      if (localStreamRef.current) {
        for (const track of localStreamRef.current.getTracks()) {
          pc.addTrack(track, localStreamRef.current);
        }
      }

      pc.onicecandidate = (event) => {
        if (event.candidate) {
          socket.emit('voice:ice-candidate', {
            targetPlayerId,
            candidate: event.candidate.toJSON(),
          });
        }
      };

      pc.ontrack = (event) => {
        const stream = event.streams[0] ?? (event.track ? new MediaStream([event.track]) : null);
        if (stream) attachRemoteStream(targetPlayerId, stream);
      };

      pc.oniceconnectionstatechange = () => {
        syncP2pIceState();
        if (pc.iceConnectionState === 'failed') {
          try {
            pc.restartIce();
          } catch {
            // ignore
          }
        }
      };

      pc.onconnectionstatechange = () => {
        syncP2pIceState();
        if (pc.connectionState === 'failed') {
          try {
            pc.restartIce();
          } catch {
            // ignore
          }
        }
      };

      peersRef.current.set(targetPlayerId, pc);
      return pc;
    },
    [attachRemoteStream, cleanupPeer, syncP2pIceState]
  );

  const startSpeakingDetection = useCallback((stream: MediaStream) => {
    if (speakingTimerRef.current) clearInterval(speakingTimerRef.current);
    if (audioCtxRef.current) audioCtxRef.current.close().catch(() => { });

    const Ctx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;

    const ctx = new Ctx();
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    audioCtxRef.current = ctx;
    const source = ctx.createMediaStreamSource(stream);
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 256;
    source.connect(analyser);

    const data = new Uint8Array(analyser.frequencyBinCount);
    const socket = getChaosSocket();

    speakingTimerRef.current = setInterval(() => {
      const { isMuted } = useVoiceStore.getState();
      if (isMuted) {
        useVoiceStore.getState().setMicLevel(0);
        if (lastSpeakingRef.current) {
          lastSpeakingRef.current = false;
          socket.emit('voice:speaking', { isSpeaking: false });
        }
        return;
      }

      analyser.getByteFrequencyData(data);
      let sum = 0;
      for (let i = 0; i < data.length; i++) sum += data[i];
      const avg = sum / data.length;
      const level = Math.min(100, Math.round((avg / 64) * 100));
      useVoiceStore.getState().setMicLevel(level);

      const speakingNow = avg > 14;
      if (speakingNow) {
        silentFramesRef.current = 0;
        if (!lastSpeakingRef.current) {
          lastSpeakingRef.current = true;
          socket.emit('voice:speaking', { isSpeaking: true });
          const meId = useChaosStore.getState().playerId;
          if (meId) {
            const me = useVoiceStore
              .getState()
              .participants.find((p) => p.playerId === meId);
            if (me) {
              useVoiceStore.getState().upsertParticipant({ ...me, isSpeaking: true });
            }
          }
        }
      } else {
        silentFramesRef.current += 1;
        // ~300ms hysteresis before marking silent
        if (lastSpeakingRef.current && silentFramesRef.current >= 3) {
          lastSpeakingRef.current = false;
          socket.emit('voice:speaking', { isSpeaking: false });
          const meId = useChaosStore.getState().playerId;
          if (meId) {
            const me = useVoiceStore
              .getState()
              .participants.find((p) => p.playerId === meId);
            if (me) {
              useVoiceStore.getState().upsertParticipant({ ...me, isSpeaking: false });
            }
          }
        }
      }
    }, 100);
  }, []);

  const acquireMicStream = useCallback(async () => {
    if (!navigator.mediaDevices?.getUserMedia) {
      throw Object.assign(new Error('Your browser does not support WebRTC microphone audio.'), {
        name: 'NotSupportedError',
      });
    }
    const { selectedInputId, echoCancellation, noiseSuppression, autoGainControl } =
      useVoiceStore.getState();

    return navigator.mediaDevices.getUserMedia({
      audio: {
        ...(selectedInputId ? { deviceId: { exact: selectedInputId } } : {}),
        echoCancellation,
        noiseSuppression,
        autoGainControl,
      },
      video: false,
    });
  }, []);

  const joinVoice = useCallback(async () => {
    const store = useVoiceStore.getState();
    if (store.status === 'connecting' || store.status === 'connected') return;

    const mySeq = ++joinSeqRef.current;
    store.setStatus('connecting', null);
    store.setTransport('none');
    store.setIceState('connecting');
    try {
      const stream = await acquireMicStream();
      if (joinSeqRef.current !== mySeq) {
        for (const track of stream.getTracks()) track.stop();
        return;
      }
      // Always start muted until user explicitly clicks unmute
      for (const track of stream.getAudioTracks()) {
        track.enabled = false;
      }
      localStreamRef.current = stream;
      store.setMuted(true);
      startSpeakingDetection(stream);

      const socket = getChaosSocket();
      socket.emit('voice:join', async (res) => {
        if (joinSeqRef.current !== mySeq) return;
        if (!res.ok || !res.data) {
          cleanupAllMedia();
          store.setStatus('connection-lost', res.error || 'Could not join voice channel.');
          return;
        }
        iceServersRef.current = res.data.iceServers;
        store.setParticipants(res.data.participants);
        store.setStatus('connected', null);

        const extended = res.data as {
          sfuEnabled?: boolean;
          sfuTracks?: SfuTrackRef[];
        };
        const meId = useChaosStore.getState().playerId;

        if (extended.sfuEnabled) {
          try {
            const authToken =
              useChaosStore.getState().sessionToken ||
              (typeof window !== 'undefined' ? localStorage.getItem('chaos_auth_token') : null);
            const sfu = new CfSfuClient(
              res.data.iceServers,
              attachRemoteStream,
              authToken,
              (nextIce) => {
                if (joinSeqRef.current === mySeq) {
                  useVoiceStore.getState().setIceState(nextIce);
                }
              }
            );
            sfuRef.current = sfu;
            useVoiceStore.getState().setTransport('sfu');
            const pub = await sfu.connectAndPublish(stream);
            if (joinSeqRef.current !== mySeq) {
              sfu.close();
              return;
            }
            socket.emit('voice:sfu:publish', pub);
            const allTracks = new Map<string, SfuTrackRef>(knownSfuTracksRef.current);
            for (const ref of extended.sfuTracks ?? []) {
              allTracks.set(ref.playerId, ref);
              knownSfuTracksRef.current.set(ref.playerId, ref);
            }
            for (const ref of allTracks.values()) {
              if (ref.playerId !== meId) sfu.subscribeTrack(ref);
            }
            const s = sfu.pc.iceConnectionState || sfu.pc.connectionState;
            useVoiceStore
              .getState()
              .setIceState(s === 'connected' || s === 'completed' ? 'connected' : 'connecting');
            toast('Joined Cloudflare SFU voice (mic muted)', 'success');
            return;
          } catch {
            // Fall back cleanly to P2P if SFU handshake fails
            sfuRef.current?.close();
            sfuRef.current = null;
          }
        }

        if (joinSeqRef.current !== mySeq) return;
        useVoiceStore.getState().setTransport('p2p');
        toast('Joined voice chat (mic muted)', 'success');

        for (const peer of res.data.participants) {
          if (peer.playerId === meId) continue;
          const pc = createPeerConnection(peer.playerId);
          const rawOffer = await pc.createOffer();
          const offer = tuneVoiceSdp(rawOffer);
          await pc.setLocalDescription(offer);
          socket.emit('voice:offer', { targetPlayerId: peer.playerId, sdp: offer });
        }
        syncP2pIceState();
      });
    } catch (err) {
      if (joinSeqRef.current !== mySeq) return;
      cleanupAllMedia();
      const name = err instanceof Error ? err.name : '';
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        store.setStatus(
          'permission-denied',
          'Microphone permission blocked. If on Android, close any floating chat bubbles or screen overlays and tap Retry.'
        );
      } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
        store.setStatus('mic-unavailable', 'No microphone detected on this device.');
      } else if (name === 'NotReadableError') {
        store.setStatus('mic-unavailable', 'Microphone is currently in use by another app.');
      } else {
        store.setStatus(
          'mic-unavailable',
          err instanceof Error ? err.message : 'Unable to access microphone.'
        );
      }
    }
  }, [
    acquireMicStream,
    attachRemoteStream,
    cleanupAllMedia,
    createPeerConnection,
    startSpeakingDetection,
    syncP2pIceState,
    toast,
  ]);

  const leaveVoice = useCallback(() => {
    joinSeqRef.current += 1;
    const socket = getChaosSocket();
    socket.emit('voice:leave');
    cleanupAllMedia();
    useVoiceStore.getState().resetVoice();
  }, [cleanupAllMedia]);

  const toggleMute = useCallback(() => {
    const stream = localStreamRef.current;
    if (!stream) return;
    const nextMuted = !useVoiceStore.getState().isMuted;
    for (const track of stream.getAudioTracks()) {
      track.enabled = !nextMuted;
    }
    useVoiceStore.getState().setMuted(nextMuted);
    getChaosSocket().emit('voice:mute', { isMuted: nextMuted });
    for (const audio of remoteAudioRef.current.values()) {
      audio.play().catch(() => { });
    }
  }, []);

  const toggleDeafen = useCallback(() => {
    const next = !useVoiceStore.getState().isDeafened;
    useVoiceStore.getState().setDeafened(next);
    for (const audio of remoteAudioRef.current.values()) {
      audio.muted = next;
    }
  }, []);

  const updatePeerVolume = useCallback((targetId: string, volume: number) => {
    useVoiceStore.getState().setPeerVolume(targetId, volume);
    const audio = remoteAudioRef.current.get(targetId);
    if (audio) {
      audio.volume = Math.min(1, Math.max(0, volume / 100));
    }
  }, []);

  const applyAudioDevices = useCallback(async () => {
    if (useVoiceStore.getState().status !== 'connected') return;
    try {
      const newStream = await acquireMicStream();
      const wasMuted = useVoiceStore.getState().isMuted;
      const [newTrack] = newStream.getAudioTracks();
      if (!newTrack) return;
      newTrack.enabled = !wasMuted;

      if (localStreamRef.current) {
        for (const oldTrack of localStreamRef.current.getTracks()) {
          oldTrack.stop();
        }
      }
      localStreamRef.current = newStream;
      startSpeakingDetection(newStream);

      if (sfuRef.current) {
        await sfuRef.current.replaceLocalTrack(newTrack);
      }
      for (const pc of peersRef.current.values()) {
        const sender = pc.getSenders().find((s) => s.track?.kind === 'audio');
        if (sender) {
          await sender.replaceTrack(newTrack);
        }
      }
      toast('Audio settings updated', 'success');
    } catch {
      toast('Could not switch audio device', 'error');
    }
  }, [acquireMicStream, startSpeakingDetection, toast]);

  useEffect(() => {
    const socket = getChaosSocket();

    const onParticipants = (list: Parameters<ReturnType<typeof useVoiceStore.getState>['setParticipants']>[0]) => {
      useVoiceStore.getState().setParticipants(list);
    };

    const onParticipantJoined = (p: Parameters<ReturnType<typeof useVoiceStore.getState>['upsertParticipant']>[0]) => {
      useVoiceStore.getState().upsertParticipant(p);
    };

    const onParticipantLeft = ({ playerId: leftId }: { playerId: string }) => {
      knownSfuTracksRef.current.delete(leftId);
      sfuRef.current?.removePlayer(leftId);
      cleanupPeer(leftId);
      useVoiceStore.getState().removeParticipant(leftId);
    };

    const onSfuTrack = (ref: SfuTrackRef) => {
      const meId = useChaosStore.getState().playerId;
      if (ref.playerId !== meId) {
        knownSfuTracksRef.current.set(ref.playerId, ref);
        if (sfuRef.current) {
          sfuRef.current.subscribeTrack(ref);
        }
      }
    };

    const onSfuRemoved = ({ playerId: leftId }: { playerId: string }) => {
      knownSfuTracksRef.current.delete(leftId);
      sfuRef.current?.removePlayer(leftId);
      const audio = remoteAudioRef.current.get(leftId);
      if (audio) {
        audio.srcObject = null;
        audio.remove();
        remoteAudioRef.current.delete(leftId);
      }
    };

    const onParticipantUpdated = (p: Parameters<ReturnType<typeof useVoiceStore.getState>['upsertParticipant']>[0]) => {
      useVoiceStore.getState().upsertParticipant(p);
    };

    const flushPendingIce = async (peerId: string, pc: RTCPeerConnection) => {
      const queued = pendingIceRef.current.get(peerId);
      if (!queued || queued.length === 0) return;
      pendingIceRef.current.delete(peerId);
      for (const cand of queued) {
        await pc.addIceCandidate(new RTCIceCandidate(cand)).catch(() => { });
      }
    };

    const onOffer = async ({ fromPlayerId, sdp }: { fromPlayerId: string; sdp: unknown }) => {
      const status = useVoiceStore.getState().status;
      if ((status !== 'connected' && status !== 'connecting') || !localStreamRef.current) return;

      const meId = useChaosStore.getState().playerId ?? '';
      let pc = peersRef.current.get(fromPlayerId);
      if (pc && pc.signalingState !== 'stable') {
        // Polite peer rolls back; impolite peer ignores simultaneous offer
        const isPolite = meId < fromPlayerId;
        if (!isPolite) return;
        await pc.setLocalDescription({ type: 'rollback' }).catch(() => {});
      }
      if (!pc) {
        pc = createPeerConnection(fromPlayerId);
      }

      try {
        await pc.setRemoteDescription(new RTCSessionDescription(sdp as RTCSessionDescriptionInit));
        await flushPendingIce(fromPlayerId, pc);
        const rawAnswer = await pc.createAnswer();
        const answer = tuneVoiceSdp(rawAnswer);
        await pc.setLocalDescription(answer);
        socket.emit('voice:answer', { targetPlayerId: fromPlayerId, sdp: answer });
      } catch {
        cleanupPeer(fromPlayerId);
      }
    };

    const onAnswer = async ({ fromPlayerId, sdp }: { fromPlayerId: string; sdp: unknown }) => {
      const pc = peersRef.current.get(fromPlayerId);
      if (pc && pc.signalingState !== 'stable') {
        try {
          await pc.setRemoteDescription(new RTCSessionDescription(sdp as RTCSessionDescriptionInit));
          await flushPendingIce(fromPlayerId, pc);
        } catch {
          // ignore stale/glare answer
        }
      }
    };

    const onSocketConnect = () => {
      const vState = useVoiceStore.getState();
      if (vState.status !== 'connected' || !localStreamRef.current) return;
      if (reconnectVoiceTimerRef.current) clearTimeout(reconnectVoiceTimerRef.current);
      // Wait briefly for room page player:reconnect to re-attach peer.playerId on server
      reconnectVoiceTimerRef.current = setTimeout(() => {
        reconnectVoiceTimerRef.current = null;
        const cur = useVoiceStore.getState();
        if (cur.status !== 'connected' || !localStreamRef.current) return;
        const sock = getChaosSocket();
        sock.emit('voice:join', (res) => {
          if (!res?.ok || !res.data) return;
          iceServersRef.current = res.data.iceServers;
          useVoiceStore.getState().setParticipants(res.data.participants);
          sock.emit('voice:mute', { isMuted: useVoiceStore.getState().isMuted });
          const extended = res.data as { sfuEnabled?: boolean; sfuTracks?: SfuTrackRef[] };
          const meId = useChaosStore.getState().playerId;
          const activeSfu = sfuRef.current;
          if (activeSfu) {
            const pub = activeSfu.getPublishInfo();
            if (pub) sock.emit('voice:sfu:publish', pub);
            for (const ref of extended.sfuTracks ?? []) {
              if (ref.playerId !== meId) {
                knownSfuTracksRef.current.set(ref.playerId, ref);
                activeSfu.subscribeTrack(ref);
              }
            }
          }
        });
      }, 650);
    };

    const onIceCandidate = async ({
      fromPlayerId,
      candidate,
    }: {
      fromPlayerId: string;
      candidate: unknown;
    }) => {
      if (!candidate) return;
      const candInit = candidate as RTCIceCandidateInit;
      const pc = peersRef.current.get(fromPlayerId);
      if (!pc || !pc.remoteDescription) {
        const queued = pendingIceRef.current.get(fromPlayerId) ?? [];
        queued.push(candInit);
        pendingIceRef.current.set(fromPlayerId, queued);
        return;
      }
      await pc.addIceCandidate(new RTCIceCandidate(candInit)).catch(() => { });
    };

    socket.on('voice:participants', onParticipants);
    socket.on('voice:participant:joined', onParticipantJoined);
    socket.on('voice:participant:left', onParticipantLeft);
    socket.on('voice:participant:updated', onParticipantUpdated);
    socket.on('voice:offer', onOffer);
    socket.on('voice:answer', onAnswer);
    socket.on('voice:ice-candidate', onIceCandidate);
    socket.on('voice:sfu:track', onSfuTrack);
    socket.on('voice:sfu:removed', onSfuRemoved);
    socket.on('connect', onSocketConnect);

    return () => {
      socket.off('voice:participants', onParticipants);
      socket.off('voice:participant:joined', onParticipantJoined);
      socket.off('voice:participant:left', onParticipantLeft);
      socket.off('voice:participant:updated', onParticipantUpdated);
      socket.off('voice:offer', onOffer);
      socket.off('voice:answer', onAnswer);
      socket.off('voice:ice-candidate', onIceCandidate);
      socket.off('voice:sfu:track', onSfuTrack);
      socket.off('voice:sfu:removed', onSfuRemoved);
      socket.off('connect', onSocketConnect);
    };
  }, [cleanupPeer, createPeerConnection]);

  // Clean up all voice tracks if user leaves the room / unmounts
  useEffect(() => {
    return () => {
      joinSeqRef.current += 1;
      if (useVoiceStore.getState().status === 'connected') {
        getChaosSocket().emit('voice:leave');
      }
      cleanupAllMedia();
      useVoiceStore.getState().resetVoice();
    };
  }, [cleanupAllMedia, playerId]);

  return (
    <VoiceContext.Provider
      value={{
        joinVoice,
        leaveVoice,
        toggleMute,
        toggleDeafen,
        updatePeerVolume,
        applyAudioDevices,
      }}
    >
      {children}
    </VoiceContext.Provider>
  );
}
