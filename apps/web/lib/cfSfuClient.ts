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
  private apiBase = '';
  private readonly midToPlayerId = new Map<string, string>();
  private readonly subscribedPlayers = new Set<string>();
  private readonly onRemoteTrack: (playerId: string, stream: MediaStream) => void;
  private readonly authToken: string | null;
  private chain: Promise<void> = Promise.resolve();

  constructor(
    iceServers: RTCIceServer[],
    onRemoteTrack: (playerId: string, stream: MediaStream) => void,
    authToken?: string | null
  ) {
    this.onRemoteTrack = onRemoteTrack;
    this.authToken = authToken ?? null;
    this.pc = new RTCPeerConnection({
      iceServers:
        iceServers.length > 0 ? iceServers : [{ urls: 'stun:stun.l.google.com:19302' }],
      bundlePolicy: 'max-bundle',
    });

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

  private async postJson<T>(path: string, method: 'POST' | 'PUT', body?: unknown): Promise<T> {
    const res = await fetch(`${this.apiBase}/api/sfu${path}`, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(this.authToken ? { Authorization: `Bearer ${this.authToken}` } : {}),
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

    const offer = await this.pc.createOffer();
    await this.pc.setLocalDescription(offer);

    const pubRes = await this.postJson<CfTracksResponse>(
      `/sessions/${this.sessionId}/tracks/new`,
      'POST',
      {
        sessionDescription: {
          type: offer.type,
          sdp: offer.sdp,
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

    if (pubRes.sessionDescription) {
      await this.pc.setRemoteDescription(new RTCSessionDescription(pubRes.sessionDescription));
    }

    return { sessionId: this.sessionId, trackName: this.localTrackName };
  }

  subscribeTrack(ref: SfuTrackRef): void {
    if (!this.sessionId || this.subscribedPlayers.has(ref.playerId)) return;
    this.subscribedPlayers.add(ref.playerId);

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
              type: answer.type,
              sdp: answer.sdp,
            },
          });
        }
      })
      .catch(() => {
        this.subscribedPlayers.delete(ref.playerId);
      });
  }

  removePlayer(playerId: string): void {
    this.subscribedPlayers.delete(playerId);
  }

  async replaceLocalTrack(track: MediaStreamTrack): Promise<void> {
    const sender = this.pc.getSenders().find((s) => s.track?.kind === 'audio');
    if (sender) await sender.replaceTrack(track);
  }

  close(): void {
    this.sessionId = null;
    this.subscribedPlayers.clear();
    this.midToPlayerId.clear();
    try {
      this.pc.close();
    } catch {
      // ignore
    }
  }
}
