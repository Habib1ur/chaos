import { getActiveBackendUrl } from './backendResolver';

export interface SfuTrackRef {
  playerId: string;
  sessionId: string;
  trackName: string;
}

interface CfSessionResponse {
  sessionId?: string;
  errorCode?: string;
  errorDescription?: string;
}

interface CfTracksResponse {
  requiresImmediateRenegotiation?: boolean;
  sessionDescription?: {
    type: RTCSdpType;
    sdp: string;
  };
  tracks?: Array<{
    mid?: string;
    trackName?: string;
    sessionId?: string;
    errorCode?: string;
    errorDescription?: string;
  }>;
  errorCode?: string;
  errorDescription?: string;
}

export function tuneOpusSdp(sdp: string): string {
  if (!sdp) return sdp;
  const match = sdp.match(/a=rtpmap:(\d+)\s+opus\/48000/i);
  if (!match) return sdp;
  const pt = match[1];
  const desired: Record<string, string> = {
    minptime: '10',
    useinbandfec: '1',
    usedtx: '0',
    maxaveragebitrate: '48000',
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

const RETRY_DELAYS_MS = [600, 1500, 3000, 5000] as const;

function waitForIceGathering(pc: RTCPeerConnection, timeoutMs = 1200): Promise<void> {
  if (pc.iceGatheringState === 'complete') return Promise.resolve();
  return new Promise((resolve) => {
    let done = false;
    let softTimer: ReturnType<typeof setTimeout> | null = null;
    const finish = () => {
      if (done) return;
      done = true;
      clearTimeout(hardTimer);
      if (softTimer) clearTimeout(softTimer);
      pc.removeEventListener('icegatheringstatechange', onState);
      pc.removeEventListener('icecandidate', onCand);
      resolve();
    };
    const onState = () => {
      if (pc.iceGatheringState === 'complete') finish();
    };
    const onCand = (ev: RTCPeerConnectionIceEvent) => {
      if (!ev.candidate) {
        finish();
      } else if (!softTimer) {
        softTimer = setTimeout(finish, 250);
      }
    };
    const hardTimer = setTimeout(finish, timeoutMs);
    pc.addEventListener('icegatheringstatechange', onState);
    pc.addEventListener('icecandidate', onCand);
  });
}

function waitForIceConnected(pc: RTCPeerConnection, timeoutMs = 2500): Promise<void> {
  if (pc.iceConnectionState === 'connected' || pc.iceConnectionState === 'completed') {
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      pc.removeEventListener('iceconnectionstatechange', onState);
      resolve();
    };
    const onState = () => {
      if (pc.iceConnectionState === 'connected' || pc.iceConnectionState === 'completed') {
        finish();
      }
    };
    const timer = setTimeout(finish, timeoutMs);
    pc.addEventListener('iceconnectionstatechange', onState);
  });
}

/**
 * Lightweight client for Cloudflare Realtime Serverless SFU via our CF Worker proxy.
 * Each player opens ONE RTCPeerConnection to Cloudflare's global edge server:
 * - Publishes 1 local Opus audio track (no N-way phone upload lag!)
 * - Subscribes to remote participants' audio tracks from the edge
 */
export class CfSfuClient {
  readonly pc: RTCPeerConnection;
  private sessionId: string | null = null;
  private localTrackName = '';
  private localTransceiver: RTCRtpTransceiver | null = null;
  private apiBase = '';
  private readonly midToPlayerId = new Map<string, string>();
  private readonly subscribedTracks = new Set<string>();
  private readonly retryTimers = new Map<string, ReturnType<typeof setTimeout>>();
  private readonly onRemoteTrack: (playerId: string, stream: MediaStream) => void;
  private readonly onIceStateChange?: (state: 'connecting' | 'connected' | 'failed') => void;
  private readonly authToken: string | null;
  private chain: Promise<void> = Promise.resolve();

  constructor(
    iceServers: RTCIceServer[],
    onRemoteTrack: (playerId: string, stream: MediaStream) => void,
    authToken?: string | null,
    onIceStateChange?: (state: 'connecting' | 'connected' | 'failed') => void
  ) {
    this.onRemoteTrack = onRemoteTrack;
    this.onIceStateChange = onIceStateChange;
    this.authToken = authToken ?? null;
    this.pc = new RTCPeerConnection({
      iceServers:
        iceServers.length > 0
          ? iceServers
          : [
              {
                urls: [
                  'stun:stun.cloudflare.com:3478',
                  'stun:stun.l.google.com:19302',
                ],
              },
            ],
      bundlePolicy: 'max-bundle',
    });

    const reportIce = () => {
      const s = this.pc.iceConnectionState || this.pc.connectionState;
      if (s === 'connected' || s === 'completed') {
        this.onIceStateChange?.('connected');
      } else if (s === 'failed' || s === 'disconnected') {
        this.onIceStateChange?.('failed');
        if (s === 'failed') {
          try {
            this.pc.restartIce();
          } catch {
            // ignore
          }
        }
      } else {
        this.onIceStateChange?.('connecting');
      }
    };
    this.pc.oniceconnectionstatechange = reportIce;
    this.pc.onconnectionstatechange = reportIce;

    this.pc.ontrack = (event) => {
      const mid = event.transceiver?.mid;
      const peerId = mid ? this.midToPlayerId.get(mid) : undefined;
      if (!peerId) return;
      const stream =
        event.streams[0] ?? (event.track ? new MediaStream([event.track]) : null);
      if (stream) {
        this.onRemoteTrack(peerId, stream);
      }
    };
  }

  getPublishInfo(): { sessionId: string; trackName: string } | null {
    if (!this.sessionId || !this.localTrackName) return null;
    return { sessionId: this.sessionId, trackName: this.localTrackName };
  }

  private async postJson<T>(path: string, method: 'POST' | 'PUT', body?: unknown): Promise<T> {
    const token =
      this.authToken ||
      (typeof window !== 'undefined' ? localStorage.getItem('chaos_auth_token') : null);
    const res = await fetch(`${this.apiBase}/api/sfu${path}`, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      throw new Error(`SFU request failed (${res.status}): ${txt}`);
    }
    return (await res.json()) as T;
  }

  async connectAndPublish(stream: MediaStream): Promise<{ sessionId: string; trackName: string }> {
    this.apiBase = getActiveBackendUrl().replace(/\/+$/, '');
    const sessionRes = await this.postJson<CfSessionResponse>('/sessions/new', 'POST');
    if (!sessionRes.sessionId) {
      throw new Error(sessionRes.errorDescription || 'Could not create SFU session.');
    }
    this.sessionId = sessionRes.sessionId;

    const audioTrack = stream.getAudioTracks()[0];
    if (!audioTrack) throw new Error('No audio track found.');

    this.localTrackName = `mic-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const transceiver = this.pc.addTransceiver(audioTrack, {
      direction: 'sendonly',
      streams: [stream],
    });
    this.localTransceiver = transceiver;

    const rawOffer = await this.pc.createOffer();
    const offer = rawOffer.sdp ? { ...rawOffer, sdp: tuneOpusSdp(rawOffer.sdp) } : rawOffer;
    await this.pc.setLocalDescription(offer);
    await waitForIceGathering(this.pc, 1200);
    const localSdp = tuneOpusSdp(this.pc.localDescription?.sdp || offer.sdp || '');

    const pubRes = await this.postJson<CfTracksResponse>(
      `/sessions/${this.sessionId}/tracks/new`,
      'POST',
      {
        sessionDescription: {
          type: 'offer',
          sdp: localSdp,
        },
        tracks: [
          {
            location: 'local',
            mid: transceiver.mid,
            trackName: this.localTrackName,
          },
        ],
      }
    );

    const pubErr = pubRes.tracks?.[0];
    if (pubRes.errorCode || pubErr?.errorCode) {
      throw new Error(
        pubErr?.errorDescription ||
          pubErr?.errorCode ||
          pubRes.errorDescription ||
          pubRes.errorCode ||
          'SFU publish failed.'
      );
    }

    if (pubRes.sessionDescription) {
      await this.pc.setRemoteDescription(new RTCSessionDescription(pubRes.sessionDescription));
      await waitForIceConnected(this.pc, 2500);
    }

    return { sessionId: this.sessionId, trackName: this.localTrackName };
  }

  subscribeTrack(ref: SfuTrackRef, attempt = 0): void {
    const subKey = `${ref.playerId}:${ref.sessionId}:${ref.trackName}`;
    if (!this.sessionId || this.subscribedTracks.has(subKey)) return;
    this.subscribedTracks.add(subKey);

    this.chain = this.chain
      .then(async () => {
        if (!this.sessionId || this.pc.connectionState === 'closed') return;
        const pullRes = await this.postJson<CfTracksResponse>(
          `/sessions/${this.sessionId}/tracks/new`,
          'POST',
          {
            tracks: [
              {
                location: 'remote',
                sessionId: ref.sessionId,
                trackName: ref.trackName,
              },
            ],
          }
        );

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
            this.midToPlayerId.set(t.mid, ref.playerId);
          }
        }

        if (pullRes.requiresImmediateRenegotiation && pullRes.sessionDescription) {
          await this.pc.setRemoteDescription(
            new RTCSessionDescription(pullRes.sessionDescription)
          );
          const answer = await this.pc.createAnswer();
          await this.pc.setLocalDescription(answer);
          await this.postJson(`/sessions/${this.sessionId}/renegotiate`, 'PUT', {
            sessionDescription: {
              type: 'answer',
              sdp: this.pc.localDescription?.sdp || answer.sdp,
            },
          });
        }
      })
      .catch(() => {
        this.subscribedTracks.delete(subKey);
        if (attempt < RETRY_DELAYS_MS.length && this.sessionId && this.pc.connectionState !== 'closed') {
          const prevTimer = this.retryTimers.get(subKey);
          if (prevTimer) clearTimeout(prevTimer);
          const timer = setTimeout(() => {
            this.retryTimers.delete(subKey);
            if (this.sessionId && this.pc.connectionState !== 'closed') {
              this.subscribeTrack(ref, attempt + 1);
            }
          }, RETRY_DELAYS_MS[attempt]);
          this.retryTimers.set(subKey, timer);
        }
      });
  }

  removePlayer(playerId: string): void {
    const prefix = `${playerId}:`;
    for (const key of Array.from(this.subscribedTracks)) {
      if (key.startsWith(prefix)) this.subscribedTracks.delete(key);
    }
    for (const [key, timer] of Array.from(this.retryTimers.entries())) {
      if (key.startsWith(prefix)) {
        clearTimeout(timer);
        this.retryTimers.delete(key);
      }
    }
    const midsToClose: string[] = [];
    for (const [mid, pid] of Array.from(this.midToPlayerId.entries())) {
      if (pid === playerId) {
        midsToClose.push(mid);
        this.midToPlayerId.delete(mid);
      }
    }
    if (midsToClose.length > 0 && this.sessionId && this.pc.connectionState !== 'closed') {
      const sid = this.sessionId;
      void this.postJson(`/sessions/${sid}/tracks/close`, 'PUT', {
        tracks: midsToClose.map((mid) => ({ mid })),
        force: true,
      }).catch(() => {});
    }
  }

  async replaceLocalTrack(track: MediaStreamTrack): Promise<void> {
    if (this.localTransceiver?.sender) {
      await this.localTransceiver.sender.replaceTrack(track);
      return;
    }
    const sender = this.pc.getSenders().find((s) => s.track?.kind === 'audio');
    if (sender) await sender.replaceTrack(track);
  }

  close(): void {
    this.sessionId = null;
    for (const timer of this.retryTimers.values()) {
      clearTimeout(timer);
    }
    this.retryTimers.clear();
    this.subscribedTracks.clear();
    this.midToPlayerId.clear();
    try {
      this.pc.close();
    } catch {
      // ignore
    }
  }
}
