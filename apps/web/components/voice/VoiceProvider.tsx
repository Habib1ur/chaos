'use client';

import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type { IceServerConfig, VoiceParticipant, VoiceSpoilerAlertPayload } from '@chaos/shared';
import { getChaosSocket } from '@/lib/socket';
import { chaosSound } from '@/lib/sound';
import { useChaosStore } from '@/stores/useChaosStore';
import { useVoiceStore } from '@/stores/useVoiceStore';
import { useToastStore } from '@/components/shared/Toast';
import { CfSfuClient, tuneOpusSdp, type SfuTrackRef } from '@/lib/cfSfuClient';
import { getActiveBackendUrl } from '@/lib/backendResolver';

interface VoiceContextValue {
  joinVoice: () => Promise<void>;
  leaveVoice: () => void;
  toggleMute: () => void;
  toggleDeafen: () => void;
  updatePeerVolume: (playerId: string, volume: number) => void;
  applyAudioDevices: () => Promise<void>;
  hostBanSpoiler: (targetPlayerId: string, reason?: string) => void;
  hostUnmutePlayer: (targetPlayerId: string) => void;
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
  return { ...desc, sdp: tuneOpusSdp(desc.sdp) };
}

function downsampleTo16kInt16(input: Float32Array, inputSampleRate: number): Int16Array {
  if (inputSampleRate <= 16000) {
    const out = new Int16Array(input.length);
    for (let i = 0; i < input.length; i++) {
      const s = Math.max(-1, Math.min(1, input[i] ?? 0));
      out[i] = s < 0 ? Math.round(s * 0x8000) : Math.round(s * 0x7fff);
    }
    return out;
  }
  const ratio = inputSampleRate / 16000;
  const outLen = Math.max(1, Math.floor(input.length / ratio));
  const out = new Int16Array(outLen);
  let offsetResult = 0;
  let offsetBuffer = 0;
  while (offsetResult < outLen) {
    const nextOffsetBuffer = Math.min(input.length, Math.round((offsetResult + 1) * ratio));
    let accum = 0;
    let count = 0;
    for (let i = offsetBuffer; i < nextOffsetBuffer; i++) {
      accum += input[i] ?? 0;
      count++;
    }
    const sample = count > 0 ? Math.max(-1, Math.min(1, accum / count)) : 0;
    out[offsetResult] = sample < 0 ? Math.round(sample * 0x8000) : Math.round(sample * 0x7fff);
    offsetResult++;
    offsetBuffer = nextOffsetBuffer;
  }
  return out;
}

function encodeWav16kMono(chunks: Int16Array[]): Blob {
  let totalSamples = 0;
  for (const c of chunks) totalSamples += c.length;
  const dataBytes = totalSamples * 2;
  const buffer = new ArrayBuffer(44 + dataBytes);
  const view = new DataView(buffer);
  const writeStr = (off: number, str: string) => {
    for (let i = 0; i < str.length; i++) view.setUint8(off + i, str.charCodeAt(i));
  };
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataBytes, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, 16000, true); // sample rate
  view.setUint32(28, 32000, true); // byte rate (16000 * 1 * 2)
  view.setUint16(32, 2, true); // block align
  view.setUint16(34, 16, true); // bits per sample
  writeStr(36, 'data');
  view.setUint32(40, dataBytes, true);
  let byteOffset = 44;
  for (const c of chunks) {
    for (let i = 0; i < c.length; i++) {
      view.setInt16(byteOffset, c[i] ?? 0, true);
      byteOffset += 2;
    }
  }
  return new Blob([buffer], { type: 'audio/wav' });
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
  const remoteStreamsRef = useRef<Map<string, MediaStream>>(new Map());
  const [remoteStreamsRev, setRemoteStreamsRev] = useState(0);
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
    if (remoteStreamsRef.current.delete(peerId)) {
      setRemoteStreamsRev((v) => v + 1);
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
    if (remoteStreamsRef.current.size > 0) {
      remoteStreamsRef.current.clear();
      setRemoteStreamsRev((v) => v + 1);
    }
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
    remoteStreamsRef.current.set(targetPlayerId, stream);
    setRemoteStreamsRev((v) => v + 1);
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

    const timeData = new Uint8Array(analyser.fftSize);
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
      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }

      analyser.getByteTimeDomainData(timeData);
      let sumSq = 0;
      for (let i = 0; i < timeData.length; i++) {
        const norm = ((timeData[i] ?? 128) - 128) / 128;
        sumSq += norm * norm;
      }
      const rms = Math.sqrt(sumSq / timeData.length);
      const level = Math.min(100, Math.round(rms * 420));
      useVoiceStore.getState().setMicLevel(level);

      const speakingNow = rms > 0.015;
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
        channelCount: { ideal: 1 },
        sampleRate: { ideal: 48000 },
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
    const vState = useVoiceStore.getState();
    const nextMuted = !vState.isMuted;
    if (!nextMuted && vState.isVoiceBanned) {
      toast('You are voice-banned for spoiling the answer. Only the host can unmute you.', 'error');
      return;
    }
    for (const track of stream.getAudioTracks()) {
      track.enabled = !nextMuted;
    }
    if (!nextMuted && audioCtxRef.current?.state === 'suspended') {
      audioCtxRef.current.resume().catch(() => {});
    }
    useVoiceStore.getState().setMuted(nextMuted);
    getChaosSocket().emit('voice:mute', { isMuted: nextMuted }, (res) => {
      if (res && !res.ok && !nextMuted) {
        for (const track of stream.getAudioTracks()) {
          track.enabled = false;
        }
        useVoiceStore.getState().setMuted(true);
        if (res.error) toast(res.error, 'error');
      }
    });
    for (const audio of remoteAudioRef.current.values()) {
      audio.play().catch(() => { });
    }
  }, [toast]);

  const hostBanSpoiler = useCallback(
    (targetPlayerId: string, reason?: string) => {
      getChaosSocket().emit('voice:host:ban', { targetPlayerId, reason }, (res) => {
        if (res && !res.ok && res.error) {
          toast(res.error, 'error');
        }
      });
    },
    [toast]
  );

  const hostUnmutePlayer = useCallback(
    (targetPlayerId: string) => {
      getChaosSocket().emit('voice:host:unmute', { targetPlayerId }, (res) => {
        if (res?.ok) {
          toast('Player unmuted and voice ban lifted.', 'success');
        } else if (res?.error) {
          toast(res.error, 'error');
        }
      });
    },
    [toast]
  );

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
    let alertTimer: ReturnType<typeof setTimeout> | null = null;

    const syncLocalBanFromParticipant = (p?: VoiceParticipant) => {
      if (!p) return;
      const meId = useChaosStore.getState().playerId;
      if (p.playerId !== meId) return;
      const wasBanned = useVoiceStore.getState().isVoiceBanned;
      const nowBanned = Boolean(p.isVoiceBanned);
      if (nowBanned) {
        if (localStreamRef.current) {
          for (const track of localStreamRef.current.getAudioTracks()) {
            track.enabled = false;
          }
        }
        useVoiceStore.getState().setVoiceBan(true, p.voiceBanReason ?? 'Spoiled the answer in voice!');
      } else if (wasBanned && !nowBanned) {
        useVoiceStore.getState().setVoiceBan(false, null);
        if (localStreamRef.current) {
          for (const track of localStreamRef.current.getAudioTracks()) {
            track.enabled = !p.isMuted;
          }
        }
        useVoiceStore.getState().setMuted(Boolean(p.isMuted));
        toast('Host lifted your voice ban! You can speak again.', 'success');
      }
    };

    const onParticipants = (list: VoiceParticipant[]) => {
      useVoiceStore.getState().setParticipants(list);
      const meId = useChaosStore.getState().playerId;
      const me = list.find((item) => item.playerId === meId);
      syncLocalBanFromParticipant(me);
    };

    const onParticipantJoined = (p: VoiceParticipant) => {
      useVoiceStore.getState().upsertParticipant(p);
      syncLocalBanFromParticipant(p);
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
        const prev = knownSfuTracksRef.current.get(ref.playerId);
        if (prev && (prev.sessionId !== ref.sessionId || prev.trackName !== ref.trackName)) {
          sfuRef.current?.removePlayer(ref.playerId);
        }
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
      if (remoteStreamsRef.current.delete(leftId)) {
        setRemoteStreamsRev((v) => v + 1);
      }
    };

    const onParticipantUpdated = (p: VoiceParticipant) => {
      useVoiceStore.getState().upsertParticipant(p);
      syncLocalBanFromParticipant(p);
    };

    const onSpoilerAlert = (alert: VoiceSpoilerAlertPayload) => {
      chaosSound.error();
      useVoiceStore.getState().setSpoilerAlert(alert);
      toast(
        `🚨 ${alert.nickname} said the answer in voice! Auto-muted (-${alert.penaltyPoints} pts).`,
        'error'
      );
      if (alertTimer) clearTimeout(alertTimer);
      alertTimer = setTimeout(() => {
        if (useVoiceStore.getState().spoilerAlert?.id === alert.id) {
          useVoiceStore.getState().setSpoilerAlert(null);
        }
      }, 9000);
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
    socket.on('voice:spoiler:alert', onSpoilerAlert);
    socket.on('connect', onSocketConnect);

    return () => {
      if (alertTimer) clearTimeout(alertTimer);
      socket.off('voice:participants', onParticipants);
      socket.off('voice:participant:joined', onParticipantJoined);
      socket.off('voice:participant:left', onParticipantLeft);
      socket.off('voice:participant:updated', onParticipantUpdated);
      socket.off('voice:offer', onOffer);
      socket.off('voice:answer', onAnswer);
      socket.off('voice:ice-candidate', onIceCandidate);
      socket.off('voice:sfu:track', onSfuTrack);
      socket.off('voice:sfu:removed', onSfuRemoved);
      socket.off('voice:spoiler:alert', onSpoilerAlert);
      socket.off('connect', onSocketConnect);
    };
  }, [cleanupPeer, createPeerConnection, toast]);

  // Automatic Live Speech-to-Text Spoiler Detection
  // Uses direct AudioContext 16kHz mono PCM WAV capture with Voice Activity Detection (VAD):
  // - Zero MediaRecorder codec/header bugs (valid 16kHz PCM WAV works on ALL browsers + Whisper)
  // - Zero Web SpeechRecognition mic hijacking (prevents Bluetooth/Android 8kHz narrowband audio!)
  // - 500ms pre-roll + silence-based utterance flushing so words are never sliced in half
  const voiceStatus = useVoiceStore((s) => s.status);
  const voiceMuted = useVoiceStore((s) => s.isMuted);
  const voiceBanned = useVoiceStore((s) => s.isVoiceBanned);
  const activeRoomCode = useChaosStore((s) => s.room?.code ?? null);
  const activeGameId = useChaosStore((s) =>
    s.room?.status === 'playing' ? s.room.selectedGame : null
  );
  const activeGamePhase = useChaosStore((s) => {
    const gs = s.gameState as { phase?: string } | null;
    return gs?.phase ?? null;
  });
  const imposterRole = useChaosStore((s) => s.imposterPrivate?.role ?? null);

  const isSpoilerPhaseActive =
    (activeGameId === 'doodl' && activeGamePhase === 'DRAWING') ||
    (activeGameId === 'imposter' &&
      imposterRole !== 'imposter' &&
      activeGamePhase !== 'FINAL_GUESS_PHASE' &&
      activeGamePhase !== 'RESULTS_PHASE') ||
    (activeGameId === 'hangman' && activeGamePhase === 'playing');

  useEffect(() => {
    const shouldMonitor =
      voiceStatus === 'connected' &&
      !voiceMuted &&
      !voiceBanned &&
      Boolean(activeRoomCode) &&
      isSpoilerPhaseActive;

    if (!shouldMonitor || typeof window === 'undefined' || !localStreamRef.current) {
      return;
    }

    const Ctx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;

    const ctx = audioCtxRef.current ?? new Ctx();
    const ownsCtx = !audioCtxRef.current;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }

    let source: MediaStreamAudioSourceNode;
    let processor: ScriptProcessorNode;
    let silentGain: GainNode;
    try {
      source = ctx.createMediaStreamSource(localStreamRef.current);
      processor = ctx.createScriptProcessor(4096, 1, 1);
      silentGain = ctx.createGain();
      silentGain.gain.value = 0;
      source.connect(processor);
      processor.connect(silentGain);
      silentGain.connect(ctx.destination);
    } catch {
      if (ownsCtx) ctx.close().catch(() => {});
      return;
    }

    let stopped = false;
    let inFlight = false;
    const preRollChunks: Int16Array[] = [];
    let preRollSamples = 0;
    const PRE_ROLL_MAX_SAMPLES = 8000; // 500ms @ 16kHz
    const MIN_SPEECH_SAMPLES = 5600; // 350ms @ 16kHz
    const MAX_CHUNK_SAMPLES = 56000; // 3.5s @ 16kHz
    const SILENCE_FLUSH_MS = 550;
    const SPEECH_RMS_THRESHOLD = 0.014;

    let capturing = false;
    let captureChunks: Int16Array[] = [];
    let captureSamples = 0;
    let lastVoiceAt = 0;

    const uploadWav = async (wavBlob: Blob) => {
      if (stopped || !activeRoomCode || useVoiceStore.getState().isVoiceBanned) return;
      const token = useChaosStore.getState().sessionToken;
      if (!token) return;
      if (wavBlob.size < 600 || wavBlob.size > 480_000) return;
      if (inFlight) return;
      inFlight = true;
      try {
        const base = getActiveBackendUrl().replace(/\/+$/, '');
        await fetch(
          `${base}/api/voice/spoiler-audio?room=${encodeURIComponent(activeRoomCode)}`,
          {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${token}`,
              'Content-Type': 'audio/wav',
            },
            body: wavBlob,
          }
        );
      } catch {
        // Ignore transient network errors; next utterance will upload automatically
      } finally {
        inFlight = false;
      }
    };

    const flushCapture = (keepOverlap: boolean) => {
      if (captureSamples >= MIN_SPEECH_SAMPLES) {
        const toSend = captureChunks;
        const wav = encodeWav16kMono(toSend);
        void uploadWav(wav);
      }
      if (keepOverlap && captureChunks.length > 0) {
        // Retain last ~400ms so a word spanning the 3.5s boundary is still caught
        const overlap: Int16Array[] = [];
        let overlapSamples = 0;
        for (let i = captureChunks.length - 1; i >= 0 && overlapSamples < 6400; i--) {
          const c = captureChunks[i]!;
          overlap.unshift(c);
          overlapSamples += c.length;
        }
        captureChunks = overlap;
        captureSamples = overlapSamples;
      } else {
        capturing = false;
        captureChunks = [];
        captureSamples = 0;
      }
    };

    processor.onaudioprocess = (ev) => {
      if (stopped || useVoiceStore.getState().isMuted || useVoiceStore.getState().isVoiceBanned) {
        capturing = false;
        captureChunks = [];
        captureSamples = 0;
        return;
      }
      const input = ev.inputBuffer.getChannelData(0);
      let sumSq = 0;
      for (let i = 0; i < input.length; i++) {
        const v = input[i] ?? 0;
        sumSq += v * v;
      }
      const rms = Math.sqrt(sumSq / input.length);
      const pcm16k = downsampleTo16kInt16(input, ctx.sampleRate);
      const now = Date.now();
      const hasVoice = rms >= SPEECH_RMS_THRESHOLD || lastSpeakingRef.current;

      if (hasVoice) {
        lastVoiceAt = now;
        if (!capturing) {
          capturing = true;
          captureChunks = [...preRollChunks];
          captureSamples = preRollSamples;
        }
      }

      if (capturing) {
        captureChunks.push(pcm16k);
        captureSamples += pcm16k.length;
        if (captureSamples >= MAX_CHUNK_SAMPLES) {
          flushCapture(true);
        } else if (!hasVoice && now - lastVoiceAt >= SILENCE_FLUSH_MS) {
          flushCapture(false);
        }
      }

      preRollChunks.push(pcm16k);
      preRollSamples += pcm16k.length;
      while (preRollSamples > PRE_ROLL_MAX_SAMPLES && preRollChunks.length > 1) {
        const dropped = preRollChunks.shift();
        if (dropped) preRollSamples -= dropped.length;
      }
    };

    return () => {
      stopped = true;
      processor.onaudioprocess = null;
      try {
        source.disconnect();
        processor.disconnect();
        silentGain.disconnect();
      } catch {
        // ignore
      }
      if (ownsCtx) {
        ctx.close().catch(() => {});
      }
    };
  }, [voiceStatus, voiceMuted, voiceBanned, activeRoomCode, isSpoilerPhaseActive]);
  // Peer-assisted remote stream spoiler monitoring (catches mobile players whose Android OS blocks
  // concurrent local MediaRecorder alongside WebRTC; server deduplicates across listeners and skips self-monitored peers)
  const isRemoteSpoilerGameActive =
    (activeGameId === 'doodl' && activeGamePhase === 'DRAWING') ||
    (activeGameId === 'imposter' &&
      activeGamePhase !== 'FINAL_GUESS_PHASE' &&
      activeGamePhase !== 'RESULTS_PHASE') ||
    (activeGameId === 'hangman' && activeGamePhase === 'playing');

  useEffect(() => {
    if (
      voiceStatus !== 'connected' ||
      !activeRoomCode ||
      !isRemoteSpoilerGameActive ||
      typeof window === 'undefined'
    ) {
      return;
    }

    const entries = Array.from(remoteStreamsRef.current.entries());
    if (entries.length === 0) return;

    const Ctx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;

    const ctx = audioCtxRef.current ?? new Ctx();
    const ownsCtx = !audioCtxRef.current;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }

    let stopped = false;
    const cleanups: Array<() => void> = [];

    for (const [remotePlayerId, stream] of entries) {
      let source: MediaStreamAudioSourceNode;
      let processor: ScriptProcessorNode;
      let silentGain: GainNode;
      try {
        source = ctx.createMediaStreamSource(stream);
        processor = ctx.createScriptProcessor(4096, 1, 1);
        silentGain = ctx.createGain();
        silentGain.gain.value = 0;
        source.connect(processor);
        processor.connect(silentGain);
        silentGain.connect(ctx.destination);
      } catch {
        continue;
      }

      let inFlight = false;
      const preRollChunks: Int16Array[] = [];
      let preRollSamples = 0;
      const PRE_ROLL_MAX_SAMPLES = 8000;
      const MIN_SPEECH_SAMPLES = 5600;
      const MAX_CHUNK_SAMPLES = 56000;
      const SILENCE_FLUSH_MS = 550;
      const REMOTE_RMS_THRESHOLD = 0.016;

      let capturing = false;
      let captureChunks: Int16Array[] = [];
      let captureSamples = 0;
      let lastVoiceAt = 0;

      const uploadRemoteWav = async (wavBlob: Blob) => {
        if (stopped || !activeRoomCode) return;
        const vp = useVoiceStore
          .getState()
          .participants.find((p) => p.playerId === remotePlayerId);
        if (!vp || vp.isMuted || vp.isVoiceBanned) return;
        const token = useChaosStore.getState().sessionToken;
        if (!token || wavBlob.size < 600 || wavBlob.size > 480_000) return;
        if (inFlight) return;
        inFlight = true;
        try {
          const base = getActiveBackendUrl().replace(/\/+$/, '');
          await fetch(
            `${base}/api/voice/spoiler-audio?room=${encodeURIComponent(activeRoomCode)}&targetPlayerId=${encodeURIComponent(remotePlayerId)}`,
            {
              method: 'POST',
              headers: {
                Authorization: `Bearer ${token}`,
                'Content-Type': 'audio/wav',
              },
              body: wavBlob,
            }
          );
        } catch {
          // ignore transient upload errors
        } finally {
          inFlight = false;
        }
      };

      const flushRemote = (keepOverlap: boolean) => {
        if (captureSamples >= MIN_SPEECH_SAMPLES) {
          const wav = encodeWav16kMono(captureChunks);
          void uploadRemoteWav(wav);
        }
        if (keepOverlap && captureChunks.length > 0) {
          const overlap: Int16Array[] = [];
          let overlapSamples = 0;
          for (let i = captureChunks.length - 1; i >= 0 && overlapSamples < 6400; i--) {
            const c = captureChunks[i]!;
            overlap.unshift(c);
            overlapSamples += c.length;
          }
          captureChunks = overlap;
          captureSamples = overlapSamples;
        } else {
          capturing = false;
          captureChunks = [];
          captureSamples = 0;
        }
      };

      processor.onaudioprocess = (ev) => {
        if (stopped) return;
        const vp = useVoiceStore
          .getState()
          .participants.find((p) => p.playerId === remotePlayerId);
        if (!vp || vp.isMuted || vp.isVoiceBanned) {
          capturing = false;
          captureChunks = [];
          captureSamples = 0;
          return;
        }
        const input = ev.inputBuffer.getChannelData(0);
        let sumSq = 0;
        for (let i = 0; i < input.length; i++) {
          const v = input[i] ?? 0;
          sumSq += v * v;
        }
        const rms = Math.sqrt(sumSq / input.length);
        const pcm16k = downsampleTo16kInt16(input, ctx.sampleRate);
        const now = Date.now();
        const hasVoice = rms >= REMOTE_RMS_THRESHOLD;

        if (hasVoice) {
          lastVoiceAt = now;
          if (!capturing) {
            capturing = true;
            captureChunks = [...preRollChunks];
            captureSamples = preRollSamples;
          }
        }

        if (capturing) {
          captureChunks.push(pcm16k);
          captureSamples += pcm16k.length;
          if (captureSamples >= MAX_CHUNK_SAMPLES) {
            flushRemote(true);
          } else if (!hasVoice && now - lastVoiceAt >= SILENCE_FLUSH_MS) {
            flushRemote(false);
          }
        }

        preRollChunks.push(pcm16k);
        preRollSamples += pcm16k.length;
        while (preRollSamples > PRE_ROLL_MAX_SAMPLES && preRollChunks.length > 1) {
          const dropped = preRollChunks.shift();
          if (dropped) preRollSamples -= dropped.length;
        }
      };

      cleanups.push(() => {
        processor.onaudioprocess = null;
        try {
          source.disconnect();
          processor.disconnect();
          silentGain.disconnect();
        } catch {
          // ignore
        }
      });
    }

    return () => {
      stopped = true;
      for (const fn of cleanups) fn();
      if (ownsCtx) {
        ctx.close().catch(() => {});
      }
    };
  }, [voiceStatus, activeRoomCode, isRemoteSpoilerGameActive, remoteStreamsRev]);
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
        hostBanSpoiler,
        hostUnmutePlayer,
      }}
    >
      {children}
    </VoiceContext.Provider>
  );
}
