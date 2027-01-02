import { Buffer } from 'node:buffer';
import { DurableObject } from 'cloudflare:workers';
import {
  GAME_CATALOG,
  reactionSchema,
  type ActiveGameState,
  type ChatMessage,
  type GameId,
  type GameResultSummary,
  type IceServerConfig,
  type PlayerInfo,
  type ReactionPayload,
  type RoomInvitePayload,
  type RoomSettings,
  type RoomState,
  type RoomVisibility,
  type VoiceParticipant,
  type VoiceSpoilerAlertPayload,
} from '@chaos/shared';
import type { GameEngine, GameRuntimeContext } from '../../server/src/games/engine';
import { clearBotTimers, scheduleBotTurn } from '../../server/src/games/botRunner';
import type { InternalRoom } from '../../server/src/rooms/roomManager';
import { isContentSafe } from '../../server/src/utils/moderation';
import { hashPassword, signToken, verifyPassword, verifyToken } from './crypto';
import { createGameEngine } from './gameFactory';
import { getSessionSecret, type Env, type PublicRoomSummary, type WsClientFrame, type WsServerFrame } from './types';

const DEFAULT_SETTINGS: RoomSettings = {
  visibility: 'public',
  maxPlayers: 12,
  hasPassword: false,
  isLocked: false,
  allowGuestJoin: true,
  allowPlayerSubmissions: true,
  requireHostApproval: false,
  allowAnonymousSubmissions: true,
  allowSkip: true,
  maxSkips: 2,
  enableScoring: true,
  enableChat: true,
  intensity: 'medium',
  categories: ['friendship', 'funny'],
  rounds: 5,
  timerSeconds: 30,
  anonymousMessagesPerPlayer: 1,
  anonymousMode: 'classic',
  revealAuthorsInAnonymous: true,
  noConsecutiveKing: false,
};

const BOT_NAMES = ['ChaosBot', 'NovaAI', 'PixelBot', 'GlitchAI', 'TurboBot', 'EchoAI'];
const BOT_AVATARS = ['robot', 'alien', 'ghost', 'ninja', 'dragon', 'cat'];
const EMPTY_ROOM_TTL_MS = 15 * 60_000;
const INACTIVE_ROOM_TTL_MS = 20 * 60_000;
const DIRECTORY_HEARTBEAT_MS = 5 * 60_000;
const ALARM_THROTTLE_MS = 30_000;
const SNAPSHOT_KEY = 'room_snapshot';

interface PersistedRoomSnapshot {
  room: RoomState;
  passwordHash: string | null;
  playerSessions: Array<[string, string]>;
  lastActivityAt: number;
  lastResults?: GameResultSummary | null;
}

interface ConnectedPeer {
  ws: WebSocket;
  playerId: string | null;
  userId: string | null;
}

/**
 * Per-room SQLite-backed Durable Object hosting real-time WebSocket rooms
 * and running the shared game engines from apps/server/src/games/*.
 * All event names & payloads match packages/shared/src/events/index.ts verbatim.
 */
export class RoomDurableObject extends DurableObject<Env> {
  private room: RoomState | null = null;
  private passwordHash: string | null = null;
  private engine: GameEngine | null = null;
  private lastResults: GameResultSummary | null = null;
  private readonly peers = new Map<WebSocket, ConnectedPeer>();
  private readonly playerSessions = new Map<string, string>(); // playerId -> sessionId (never sessionToken!)
  private readonly voiceParticipants = new Map<string, VoiceParticipant>(); // playerId -> VoiceParticipant
  private readonly voiceBans = new Map<string, { reason: string; count: number; bannedAt: number }>();
  private readonly voiceSpoilerCounts = new Map<string, number>();
  private readonly lastSelfAudioAt = new Map<string, number>();
  private readonly lastTranscribedAt = new Map<string, number>();
  private readonly sfuTracks = new Map<string, { sessionId: string; trackName: string }>(); // playerId -> published SFU audio track
  private readonly rateHits = new Map<string, number[]>();
  private lastActivityAt = 0;
  private lastAlarmSetAt = 0;
  private lastDirectorySyncAt = 0;

  private async restoreSnapshot(): Promise<void> {
    try {
      const snap = await this.ctx.storage.get<PersistedRoomSnapshot>(SNAPSHOT_KEY);
      if (!snap || !snap.room) return;
      const now = Date.now();
      const lastAct = snap.lastActivityAt || snap.room.createdAt || now;
      if (now - lastAct >= EMPTY_ROOM_TTL_MS) {
        await this.ctx.storage.delete(SNAPSHOT_KEY);
        await this.ctx.storage.deleteAlarm();
        return;
      }
      const hasResults = Boolean(snap.lastResults);
      const nextStatus: RoomState['status'] =
        snap.room.status === 'playing' || (snap.room.status === 'results' && !hasResults)
          ? 'lobby'
          : snap.room.status;
      const restoredRoom: RoomState = {
        ...snap.room,
        status: nextStatus,
        players: snap.room.players.map((p) => ({
          ...p,
          presence: p.isBot ? 'online' : 'disconnected',
        })),
      };
      this.room = restoredRoom;
      this.lastResults = nextStatus === 'results' ? (snap.lastResults ?? null) : null;
      this.passwordHash = snap.passwordHash ?? null;
      this.lastActivityAt = lastAct;
      this.playerSessions.clear();
      if (Array.isArray(snap.playerSessions)) {
        for (const [pid, sid] of snap.playerSessions) {
          this.playerSessions.set(pid, sid);
        }
      }
      await this.scheduleInactivityAlarm(true);
    } catch {
      // ignore storage errors in restricted environments
    }
  }

  private async persistSnapshot(): Promise<void> {
    try {
      if (!this.room) {
        await this.ctx.storage.delete(SNAPSHOT_KEY);
        return;
      }
      const snap: PersistedRoomSnapshot = {
        room: this.room,
        passwordHash: this.passwordHash,
        playerSessions: Array.from(this.playerSessions.entries()),
        lastActivityAt: this.lastActivityAt || Date.now(),
        lastResults: this.lastResults,
      };
      await this.ctx.storage.put(SNAPSHOT_KEY, snap);
    } catch {
      // ignore storage errors in restricted environments
    }
  }

  private hasConnectedHuman(): boolean {
    return Boolean(
      this.room?.players.some((p) => !p.isBot && p.presence !== 'disconnected')
    );
  }

  private async scheduleInactivityAlarm(force = false): Promise<void> {
    if (!this.room) {
      try {
        await this.ctx.storage.deleteAlarm();
      } catch {
        // ignore
      }
      return;
    }
    const now = Date.now();
    if (!force && now - this.lastAlarmSetAt < ALARM_THROTTLE_MS) {
      return;
    }
    const ttl = this.hasConnectedHuman() ? INACTIVE_ROOM_TTL_MS : EMPTY_ROOM_TTL_MS;
    const deadline = (this.lastActivityAt || now) + ttl;
    try {
      await this.ctx.storage.setAlarm(deadline);
      this.lastAlarmSetAt = now;
    } catch {
      // ignore alarm errors in restricted environments
    }
  }

  private touchActivity(): void {
    const now = Date.now();
    this.lastActivityAt = now;
    void this.scheduleInactivityAlarm(false);
    if (this.room && now - this.lastDirectorySyncAt >= DIRECTORY_HEARTBEAT_MS) {
      void this.syncDirectory();
    }
  }

  private async killRoom(reason: string): Promise<void> {
    const code = this.room?.code;
    if (code) {
      clearBotTimers(code);
    }
    this.engine?.cleanup?.();
    this.engine = null;
    this.lastResults = null;

    const kickFrame = JSON.stringify({ e: 'room:kicked', d: { reason } });
    for (const [sock, info] of Array.from(this.peers.entries())) {
      info.playerId = null;
      try {
        sock.send(kickFrame);
      } catch {
        // ignore
      }
      try {
        sock.close(4002, reason.slice(0, 120));
      } catch {
        // ignore
      }
    }

    this.peers.clear();
    this.playerSessions.clear();
    this.voiceParticipants.clear();
    this.sfuTracks.clear();
    this.passwordHash = null;
    this.room = null;
    this.lastActivityAt = 0;
    this.lastAlarmSetAt = 0;
    this.lastDirectorySyncAt = 0;

    try {
      await this.ctx.storage.delete(SNAPSHOT_KEY);
      await this.ctx.storage.deleteAlarm();
    } catch {
      // ignore
    }

    if (code) {
      try {
        const stub = this.env.SOCIAL.get(this.env.SOCIAL.idFromName('global'));
        await stub.fetch('https://internal/internal/rooms/remove', {
          method: 'POST',
          body: JSON.stringify({ code }),
        });
      } catch {
        // ignore
      }
    }
  }

  async alarm(): Promise<void> {
    if (!this.room) return;
    const idleMs = Date.now() - (this.lastActivityAt || this.room.createdAt);
    const ttl = this.hasConnectedHuman() ? INACTIVE_ROOM_TTL_MS : EMPTY_ROOM_TTL_MS;
    if (idleMs >= ttl) {
      await this.killRoom('Room closed due to inactivity.');
      return;
    }
    await this.scheduleInactivityAlarm(true);
  }

  private rateHitsLastPrunedAt = 0;
  private cachedTurnServers: { expiresAt: number; servers: IceServerConfig[] } | null = null;

  private allowRate(key: string, maxRequests: number, windowMs: number): boolean {
    const now = Date.now();
    const cutoff = now - windowMs;
    if (this.rateHits.size > 200 && now - this.rateHitsLastPrunedAt >= windowMs) {
      this.rateHitsLastPrunedAt = now;
      for (const [k, list] of this.rateHits.entries()) {
        const kept = list.filter((t) => t > cutoff);
        if (kept.length === 0) this.rateHits.delete(k);
        else this.rateHits.set(k, kept);
      }
    }
    const list = (this.rateHits.get(key) ?? []).filter((t) => t > cutoff);
    if (list.length >= maxRequests) {
      this.rateHits.set(key, list);
      return false;
    }
    list.push(now);
    this.rateHits.set(key, list);
    return true;
  }

  private getSecretOrReply(reply: (data: unknown) => void): string | null {
    try {
      return getSessionSecret(this.env);
    } catch {
      reply({ ok: false, error: 'Server auth secret not configured.' });
      return null;
    }
  }

  private async getIceServers(): Promise<IceServerConfig[]> {
    const servers: IceServerConfig[] = [
      {
        urls: [
          'stun:stun.cloudflare.com:3478',
          'stun:stun.l.google.com:19302',
          'stun:stun1.l.google.com:19302',
        ],
      },
    ];

    // 1. Dynamic short-lived Cloudflare Realtime TURN credentials (UDP + TCP + TLS)
    const turnKeyId = this.env.CF_TURN_KEY_ID?.trim();
    const turnApiToken = this.env.CF_TURN_API_TOKEN?.trim();
    if (turnKeyId && turnApiToken) {
      const now = Date.now();
      if (this.cachedTurnServers && this.cachedTurnServers.expiresAt > now) {
        servers.push(...this.cachedTurnServers.servers);
      } else {
        try {
          const res = await fetch(
            `https://rtc.live.cloudflare.com/v1/turn/keys/${encodeURIComponent(turnKeyId)}/credentials/generate-ice-servers`,
            {
              method: 'POST',
              headers: {
                Authorization: `Bearer ${turnApiToken}`,
                'Content-Type': 'application/json',
              },
              body: JSON.stringify({ ttl: 3600 }),
            }
          );
          if (res.ok) {
            const json = (await res.json()) as {
              iceServers?: IceServerConfig | IceServerConfig[];
            };
            const list = Array.isArray(json.iceServers)
              ? json.iceServers
              : json.iceServers
                ? [json.iceServers]
                : [];
            if (list.length > 0) {
              this.cachedTurnServers = {
                expiresAt: now + 10 * 60_000,
                servers: list,
              };
              servers.push(...list);
            }
          }
        } catch {
          // Fall back to static TURN / STUN
        }
      }
    }

    // 2. Static TURN server fallback (if configured)
    if (this.env.TURN_URL) {
      const turnUrls = this.env.TURN_URL.split(',')
        .map((u) => u.trim())
        .filter(Boolean);
      if (turnUrls.length > 0) {
        servers.push({
          urls: turnUrls.length === 1 ? turnUrls[0]! : turnUrls,
          ...(this.env.TURN_USERNAME ? { username: this.env.TURN_USERNAME } : {}),
          ...(this.env.TURN_CREDENTIAL ? { credential: this.env.TURN_CREDENTIAL } : {}),
        });
      }
    }

    return servers;
  }

  private broadcastSystemChat(content: string): void {
    if (!this.room) return;
    const msg: ChatMessage = {
      id: `sys-${crypto.randomUUID().slice(0, 8)}`,
      roomId: this.room.id,
      senderId: null,
      senderName: 'CHAOS',
      senderAvatar: 'crown',
      content,
      type: 'system',
      timestamp: Date.now(),
    };
    this.broadcast('chat:message', msg);
  }

  private applyVoiceSpoilerPenalty(
    targetPlayerId: string,
    reason: string,
    source: 'auto' | 'host'
  ): void {
    const room = this.room;
    if (!room) return;
    const target = room.players.find((p) => p.id === targetPlayerId);
    if (!target || target.isBot) return;

    const nextCount = (this.voiceSpoilerCounts.get(targetPlayerId) ?? 0) + 1;
    this.voiceSpoilerCounts.set(targetPlayerId, nextCount);
    this.voiceBans.set(targetPlayerId, {
      reason,
      count: nextCount,
      bannedAt: Date.now(),
    });

    const penaltyPoints = Math.min(150, 50 * nextCount);
    target.score -= penaltyPoints;

    const vp = this.voiceParticipants.get(targetPlayerId);
    if (vp) {
      vp.isMuted = true;
      vp.isSpeaking = false;
      vp.isVoiceBanned = true;
      vp.voiceBanReason = reason;
      vp.spoilerCount = nextCount;
      this.broadcast('voice:participant:updated', { ...vp });
    }
    this.broadcast('voice:participants', Array.from(this.voiceParticipants.values()));

    const spoilerEngine = this.engine as {
      penalizeVoiceSpoiler?: (ctx: GameRuntimeContext, playerId: string) => void;
    } | null;
    if (spoilerEngine?.penalizeVoiceSpoiler) {
      spoilerEngine.penalizeVoiceSpoiler(this.buildRuntimeContext(), targetPlayerId);
    }

    this.broadcast('room:updated', room);
    const alert: VoiceSpoilerAlertPayload = {
      id: `sp-${crypto.randomUUID().slice(0, 8)}`,
      playerId: target.id,
      nickname: target.nickname,
      avatarId: target.avatarId,
      gameId: room.status === 'playing' ? room.selectedGame : null,
      penaltyPoints,
      spoilerCount: nextCount,
      reason,
      source,
      timestamp: Date.now(),
    };
    this.broadcast('voice:spoiler:alert', alert);
    this.broadcastSystemChat(
      `🚨 SPOILER PENALTY: ${target.nickname} said the answer in voice! Auto-muted & voice-banned (-${penaltyPoints} pts). Only the Host can unmute them.`
    );
    this.ctx.waitUntil(this.persistSnapshot());
  }

  private removeVoiceParticipant(playerId: string): void {
    const hadSfu = this.sfuTracks.delete(playerId);
    if (this.voiceParticipants.delete(playerId)) {
      this.broadcast('voice:participant:left', { playerId });
    }
    if (hadSfu) {
      this.broadcast('voice:sfu:removed', { playerId });
    }
  }

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.ctx.blockConcurrencyWhile(async () => {
      await this.restoreSnapshot();
    });
  }

  private send(ws: WebSocket, frame: WsServerFrame): void {
    try {
      ws.send(JSON.stringify(frame));
    } catch {
      // socket closed
    }
  }

  private broadcast(event: string, data: unknown): void {
    const payload = JSON.stringify({ e: event, d: data });
    for (const ws of this.peers.keys()) {
      try {
        ws.send(payload);
      } catch {
        this.peers.delete(ws);
      }
    }
  }

  private broadcastExcept(excludeWs: WebSocket, event: string, data: unknown): void {
    const payload = JSON.stringify({ e: event, d: data });
    for (const ws of this.peers.keys()) {
      if (ws === excludeWs) continue;
      try {
        ws.send(payload);
      } catch {
        this.peers.delete(ws);
      }
    }
  }

  private sendToPlayer(playerId: string, event: string, data: unknown): void {
    for (const [ws, peer] of this.peers.entries()) {
      if (peer.playerId === playerId) {
        this.send(ws, { e: event, d: data });
      }
    }
  }

  private broadcastRoomUpdated(): void {
    if (this.room) {
      this.broadcast('room:updated', this.room);
      this.ctx.waitUntil(this.persistSnapshot());
    }
  }

  private async syncDirectory(): Promise<void> {
    this.lastDirectorySyncAt = Date.now();
    const stub = this.env.SOCIAL.get(this.env.SOCIAL.idFromName('global'));
    if (!this.room || !this.hasConnectedHuman()) {
      if (this.room?.code) {
        await stub.fetch('https://internal/internal/rooms/remove', {
          method: 'POST',
          body: JSON.stringify({ code: this.room.code }),
        });
      }
      return;
    }
    const summary: PublicRoomSummary = {
      code: this.room.code,
      name: this.room.name,
      selectedGame: this.room.selectedGame,
      playerCount: this.room.players.length,
      maxPlayers: this.room.settings.maxPlayers,
      isPublic: this.room.settings.visibility === 'public' && !this.room.settings.isLocked,
      hasPassword: this.room.settings.hasPassword,
      status: this.room.status,
      intensity: this.room.settings.intensity,
      updatedAt: Date.now(),
    };
    await stub.fetch('https://internal/internal/rooms/upsert', {
      method: 'POST',
      body: JSON.stringify(summary),
    });
  }

  private buildRuntimeContext(): GameRuntimeContext {
    const room = this.room!;
    return {
      roomId: room.id,
      roomCode: room.code,
      settings: room.settings,
      players: room.players,
      awardScore: (playerId, delta) => {
        const pl = room.players.find((p) => p.id === playerId);
        if (pl) {
          pl.score += delta;
          this.broadcastRoomUpdated();
        }
      },
      sendPrivateToPlayer: (playerId, event, payload) => {
        this.sendToPlayer(playerId, event, payload);
      },
      broadcastState: (state: ActiveGameState) => {
        this.touchActivity();
        this.broadcast('game:updated', state);
        scheduleBotTurn(
          { state: room, engine: this.engine } as InternalRoom,
          state,
          () => this.buildRuntimeContext()
        );
      },
      finishGame: (summary: GameResultSummary) => {
        this.touchActivity();
        clearBotTimers(room.code);
        room.status = 'results';
        this.lastResults = summary;
        this.broadcastRoomUpdated();
        this.broadcast('game:results', summary);
        void this.syncDirectory();
      },
    };
  }

  private async handleVoiceSpoilerAudio(req: Request): Promise<Response> {
    const jsonRes = (body: unknown, status = 200) =>
      new Response(JSON.stringify(body), {
        status,
        headers: { 'Content-Type': 'application/json' },
      });

    if (!this.room || this.room.status !== 'playing' || !this.engine) {
      return jsonRes({ ok: true, skipped: true });
    }

    const spoilerEngine = this.engine as {
      checkVoiceSpoiler?: (playerId: string, text: string) => { spoiled: boolean; reason?: string };
    };
    if (typeof spoilerEngine.checkVoiceSpoiler !== 'function') {
      return jsonRes({ ok: true, skipped: true });
    }

    let secret: string;
    try {
      secret = getSessionSecret(this.env);
    } catch {
      return jsonRes({ ok: false, error: 'Server auth unavailable.' }, 503);
    }

    const auth = req.headers.get('Authorization') || '';
    const token = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
    if (!token) {
      return jsonRes({ ok: false, error: 'Missing room token.' }, 401);
    }
    const payload = verifyToken(token, secret);
    if (
      !payload ||
      payload.type !== 'room' ||
      payload.roomCode !== this.room.code ||
      typeof payload.playerId !== 'string' ||
      typeof payload.sessionId !== 'string' ||
      this.playerSessions.get(payload.playerId) !== payload.sessionId
    ) {
      return jsonRes({ ok: false, error: 'Invalid room token.' }, 401);
    }

    const callerId = payload.playerId;
    const reqUrl = new URL(req.url);
    const requestedTarget = (reqUrl.searchParams.get('targetPlayerId') || '').trim();
    const isPeerAssisted = Boolean(requestedTarget && requestedTarget !== callerId);
    const playerId = isPeerAssisted ? requestedTarget : callerId;
    const now = Date.now();

    if (isPeerAssisted) {
      const targetPlayer = this.room.players.find((p) => p.id === playerId && !p.isBot);
      const targetVoice = this.voiceParticipants.get(playerId);
      if (!targetPlayer || !targetVoice || targetVoice.isMuted || targetVoice.isVoiceBanned) {
        return jsonRes({ ok: true, skipped: true, reason: 'target-not-speaking' });
      }
      // If the target device already sends its own audio clips, skip duplicate remote uploads
      const lastSelf = this.lastSelfAudioAt.get(playerId) ?? 0;
      if (now - lastSelf < 8000) {
        return jsonRes({ ok: true, skipped: true, reason: 'target-self-monitored' });
      }
      // Deduplicate across multiple web listeners in the same room
      const lastTx = this.lastTranscribedAt.get(playerId) ?? 0;
      if (now - lastTx < 2200) {
        return jsonRes({ ok: true, skipped: true, reason: 'deduped' });
      }
    } else {
      this.lastSelfAudioAt.set(callerId, now);
    }

    if (this.voiceBans.has(playerId)) {
      return jsonRes({ ok: true, spoiled: false, banned: true });
    }
    if (!this.allowRate(`voice-audio:${playerId}`, 18, 30_000)) {
      return jsonRes({ ok: true, spoiled: false, rateLimited: true });
    }
    this.lastTranscribedAt.set(playerId, now);

    const buf = await req.arrayBuffer();
    if (buf.byteLength < 300 || buf.byteLength > 524_288) {
      return jsonRes({ ok: true, skipped: true });
    }

    if (!this.env.AI) {
      return jsonRes({ ok: false, error: 'Workers AI not configured.' }, 503);
    }

    // Hard daily free-tier safety cap (stops at 8,500 / 10,000 free neurons/day -> guaranteed $0.00)
    try {
      const socialStub = this.env.SOCIAL.get(this.env.SOCIAL.idFromName('global'));
      const qRes = await socialStub.fetch('https://internal/internal/ai/consume', {
        method: 'POST',
      });
      const qData = (await qRes.json().catch(() => ({}))) as { allowed?: boolean };
      if (!qRes.ok || qData.allowed === false) {
        return jsonRes({ ok: true, spoiled: false, skipped: true, reason: 'daily-free-cap' });
      }
    } catch {
      return jsonRes({ ok: true, spoiled: false, skipped: true, reason: 'quota-check-failed' });
    }

    const bytes = new Uint8Array(buf);
    let transcript = '';
    let modelUsed = 'whisper-large-v3-turbo';
    try {
      const base64Audio = Buffer.from(bytes).toString('base64');
      const aiRes = await this.env.AI.run('@cf/openai/whisper-large-v3-turbo', {
        audio: base64Audio,
        vad_filter: true,
      });
      transcript = typeof aiRes?.text === 'string' ? aiRes.text.trim().slice(0, 240) : '';
    } catch {
      modelUsed = 'whisper';
      try {
        const aiRes = await this.env.AI.run('@cf/openai/whisper', {
          audio: Array.from(bytes),
        });
        transcript = typeof aiRes?.text === 'string' ? aiRes.text.trim().slice(0, 240) : '';
      } catch {
        return jsonRes({ ok: false, error: 'Transcription failed.' }, 502);
      }
    }

    if (!transcript || this.voiceBans.has(playerId)) {
      return jsonRes({ ok: true, spoiled: false, transcript, model: modelUsed });
    }

    const check = spoilerEngine.checkVoiceSpoiler(playerId, transcript);
    if (check.spoiled) {
      this.applyVoiceSpoilerPenalty(
        playerId,
        check.reason || 'Said the secret answer out loud in voice!',
        'auto'
      );
      return jsonRes({ ok: true, spoiled: true, transcript, model: modelUsed });
    }

    return jsonRes({ ok: true, spoiled: false, transcript, model: modelUsed });
  }

  async fetch(req: Request): Promise<Response> {
    const url = new URL(req.url);
    if (url.pathname === '/internal/voice/spoiler-audio' && req.method === 'POST') {
      return this.handleVoiceSpoilerAudio(req);
    }

    if (req.headers.get('Upgrade') !== 'websocket') {
      return new Response('Expected WebSocket', { status: 426 });
    }
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    server.accept();
    this.peers.set(server, { ws: server, playerId: null, userId: null });

    server.addEventListener('message', (evt) => {
      void this.handleMessage(server, String(evt.data));
    });

    server.addEventListener('close', () => {
      const peer = this.peers.get(server);
      this.peers.delete(server);
      if (peer?.playerId && this.room) {
        // Ignore stale socket closes if the player already reconnected on a newer WebSocket
        const stillConnectedElsewhere = Array.from(this.peers.values()).some(
          (p) => p.playerId === peer.playerId
        );
        if (stillConnectedElsewhere) {
          return;
        }
        this.removeVoiceParticipant(peer.playerId);
        const pl = this.room.players.find((p) => p.id === peer.playerId);
        if (pl) {
          pl.presence = 'disconnected';
        }
        if (!this.hasConnectedHuman()) {
          this.lastActivityAt = Date.now();
          void this.scheduleInactivityAlarm(true);
          void this.syncDirectory();
        }
        this.broadcastRoomUpdated();
      }
    });

    return new Response(null, { status: 101, webSocket: client });
  }

  private async handleMessage(ws: WebSocket, raw: string): Promise<void> {
    let frame: WsClientFrame;
    try {
      const parsed: unknown = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') return;
      frame = parsed as WsClientFrame;
    } catch {
      return;
    }
    if (typeof frame.e !== 'string') return;

    const reply = (data: unknown) => {
      if (typeof frame.id === 'number') {
        this.send(ws, { ack: frame.id, d: data });
      }
    };
    const peer = this.peers.get(ws);
    if (!peer) return;

    const e = frame.e;
    const d = (frame.d && typeof frame.d === 'object' ? frame.d : {}) as Record<string, unknown>;

    if (e === 'ping') {
      this.send(ws, { e: 'pong', d: { t: Date.now() } });
      reply({ ok: true, t: Date.now() });
      return;
    }

    if (e === 'auth:identify') {
      const token = typeof d.token === 'string' ? d.token.trim() : '';
      if (!token) {
        reply({ ok: false, error: 'Missing token.' });
        return;
      }
      const secret = this.getSecretOrReply(reply);
      if (!secret) return;
      const payload = verifyToken<Record<string, unknown>>(token, secret);
      const isReg =
        Boolean(payload) &&
        payload?.type !== 'guest' &&
        payload?.isGuest !== true &&
        (payload?.type === 'user' || (Boolean(payload?.userId) && payload?.isGuest === false));
      if (isReg && typeof payload?.userId === 'string') {
        peer.userId = payload.userId;
        if (this.room && peer.playerId) {
          const pl = this.room.players.find((p) => p.id === peer.playerId);
          if (pl) {
            pl.userId = payload.userId;
            pl.isGuest = false;
          }
        }
        reply({ ok: true });
      } else {
        reply({ ok: false, error: 'Invalid user token.' });
      }
      return;
    }

    if (e === 'room:create') {
      if (this.room && this.room.players.some((p) => !p.isBot)) {
        reply({ ok: false, error: 'Room already exists.' });
        return;
      }
      const code = String(d.code || '').trim().toUpperCase();
      if (!/^[A-Z0-9]{4,10}$/.test(code)) {
        reply({ ok: false, error: 'Invalid room code.' });
        return;
      }
      const secret = this.getSecretOrReply(reply);
      if (!secret) return;

      const rawPassword = typeof d.password === 'string' ? d.password : '';
      this.passwordHash = rawPassword.length > 0 ? hashPassword(rawPassword) : null;

      const nickname = String(d.nickname || 'Host').replace(/[<>]/g, '').trim().slice(0, 24) || 'Host';
      const avatarId = String(d.avatarId || 'fox');
      const playerId = `p-${crypto.randomUUID().slice(0, 8)}`;
      const sessionId = crypto.randomUUID();
      const sessionToken = signToken(
        { type: 'room', roomCode: code, playerId, sessionId },
        secret,
        60 * 60 * 24
      );
      const host: PlayerInfo = {
        id: playerId,
        sessionId,
        userId: peer.userId,
        nickname,
        avatarId,
        isHost: true,
        isReady: true,
        isGuest: !peer.userId,
        score: 0,
        presence: 'online',
        joinedAt: Date.now(),
      };
      const nestedSettings = (d.settings as Partial<RoomSettings>) ?? {};
      const settings: RoomSettings = {
        ...DEFAULT_SETTINGS,
        ...nestedSettings,
        ...(typeof d.visibility === 'string'
          ? { visibility: d.visibility as RoomVisibility }
          : {}),
        ...(typeof d.maxPlayers === 'number' ? { maxPlayers: d.maxPlayers } : {}),
        ...(typeof d.timerSeconds === 'number' ? { timerSeconds: d.timerSeconds } : {}),
        ...(typeof d.intensity === 'string'
          ? { intensity: d.intensity as RoomSettings['intensity'] }
          : {}),
        ...(typeof d.rounds === 'number' ? { rounds: d.rounds } : {}),
        ...(typeof d.anonymousMode === 'string'
          ? { anonymousMode: d.anonymousMode as 'classic' | 'spotlight' }
          : {}),
        ...(typeof d.anonymousMessagesPerPlayer === 'number'
          ? { anonymousMessagesPerPlayer: d.anonymousMessagesPerPlayer }
          : {}),
        hasPassword: Boolean(this.passwordHash),
      };
      this.room = {
        id: `room-${code}`,
        code,
        name: String(d.roomName || `${nickname}'s Chaos Room`).replace(/[<>]/g, '').slice(0, 40),
        hostId: playerId,
        selectedGame: (d.selectedGame as GameId) || 'kings-game',
        status: 'lobby',
        settings,
        players: [host],
        createdAt: Date.now(),
      };
      this.playerSessions.clear();
      this.playerSessions.set(playerId, sessionId);
      peer.playerId = playerId;
      this.lastActivityAt = Date.now();
      void this.scheduleInactivityAlarm(true);
      void this.syncDirectory();
      reply({ ok: true, data: { room: this.room, playerId, sessionToken } });
      this.broadcastRoomUpdated();
      return;
    }

    if (e === 'room:join') {
      if (!this.room) {
        reply({ ok: false, error: 'Room not found.' });
        return;
      }
      if (this.room.settings.isLocked) {
        reply({ ok: false, error: 'This room is locked by the host.' });
        return;
      }
      if (this.room.players.length >= this.room.settings.maxPlayers) {
        reply({ ok: false, error: 'Room is full.' });
        return;
      }
      if (this.passwordHash) {
        const provided = typeof d.password === 'string' ? d.password : '';
        if (!provided || !verifyPassword(provided, this.passwordHash)) {
          reply({ ok: false, error: 'Incorrect room password.' });
          return;
        }
      }
      const nickname = String(d.nickname || 'Player').replace(/[<>]/g, '').trim().slice(0, 24) || 'Player';
      if (
        this.room.players.some(
          (p) => p.nickname.toLowerCase() === nickname.toLowerCase()
        )
      ) {
        reply({ ok: false, error: 'That nickname is already taken in this room.' });
        return;
      }
      const secret = this.getSecretOrReply(reply);
      if (!secret) return;

      const avatarId = String(d.avatarId || 'fox');
      const playerId = `p-${crypto.randomUUID().slice(0, 8)}`;
      const sessionId = crypto.randomUUID();
      const sessionToken = signToken(
        { type: 'room', roomCode: this.room.code, playerId, sessionId },
        secret,
        60 * 60 * 24
      );
      const player: PlayerInfo = {
        id: playerId,
        sessionId,
        userId: peer.userId,
        nickname,
        avatarId,
        isHost: false,
        isReady: true,
        isGuest: !peer.userId,
        score: 0,
        presence: 'online',
        joinedAt: Date.now(),
      };
      this.room.players.push(player);
      this.playerSessions.set(playerId, sessionId);
      peer.playerId = playerId;
      this.lastActivityAt = Date.now();
      void this.scheduleInactivityAlarm(true);
      void this.syncDirectory();
      reply({ ok: true, data: { room: this.room, playerId, sessionToken } });
      this.broadcast('room:player:joined', player);
      this.broadcastRoomUpdated();
      if (this.engine && this.room.status === 'playing') {
        this.send(ws, { e: 'game:updated', d: this.engine.getPublicState(playerId) });
        const doodl = this.engine as {
          gameId?: string;
          getStrokes?: () => unknown[];
        };
        if (doodl.gameId === 'doodl' && typeof doodl.getStrokes === 'function') {
          this.send(ws, { e: 'doodl:drawing:sync', d: { strokes: doodl.getStrokes() } });
        }
      }
      return;
    }

    if (e === 'player:reconnect' || e === 'room:rejoin') {
      const token = typeof d.sessionToken === 'string' ? d.sessionToken.trim() : '';
      if (!this.room || !token) {
        reply({ ok: false, error: 'Session expired.' });
        return;
      }
      const secret = this.getSecretOrReply(reply);
      if (!secret) return;
      const payload = verifyToken<{
        type?: string;
        roomCode?: string;
        playerId?: string;
        sessionId?: string;
      }>(token, secret);
      if (
        !payload ||
        payload.type !== 'room' ||
        payload.roomCode !== this.room.code ||
        !payload.playerId ||
        !payload.sessionId ||
        this.playerSessions.get(payload.playerId) !== payload.sessionId
      ) {
        reply({ ok: false, error: 'Session expired.' });
        return;
      }
      const playerId = payload.playerId;
      const pl = this.room.players.find((p) => p.id === playerId);
      if (!pl) {
        reply({ ok: false, error: 'Player no longer in room.' });
        return;
      }
      // Replace any stale half-open WebSockets still bound to this player
      for (const [oldWs, oldPeer] of Array.from(this.peers.entries())) {
        if (oldWs !== ws && oldPeer.playerId === playerId) {
          oldPeer.playerId = null;
          this.peers.delete(oldWs);
          try {
            oldWs.close(4000, 'Replaced by newer connection');
          } catch {
            // ignore
          }
        }
      }
      pl.presence = this.room.status === 'playing' ? 'playing' : 'online';
      peer.playerId = playerId;
      if (pl.userId && !peer.userId) {
        peer.userId = pl.userId;
      }
      const gameState =
        this.engine && this.room.status === 'playing'
          ? this.engine.getPublicState(playerId)
          : null;
      const engWithPriv = this.engine as {
        gameId?: string;
        getPrivateState?: (id: string) => unknown;
      } | null;
      const kingsPrivate =
        engWithPriv?.gameId === 'kings-game' && typeof engWithPriv.getPrivateState === 'function'
          ? engWithPriv.getPrivateState(playerId)
          : null;
      const imposterPrivate =
        engWithPriv?.gameId === 'imposter' && typeof engWithPriv.getPrivateState === 'function'
          ? engWithPriv.getPrivateState(playerId)
          : null;
      const doodlPrivate =
        engWithPriv?.gameId === 'doodl' && typeof engWithPriv.getPrivateState === 'function'
          ? engWithPriv.getPrivateState(playerId)
          : null;
      const unoPrivate =
        engWithPriv?.gameId === 'uno' && typeof engWithPriv.getPrivateState === 'function'
          ? engWithPriv.getPrivateState(playerId)
          : null;
      this.lastActivityAt = Date.now();
      reply({
        ok: true,
        data: {
          room: this.room,
          playerId,
          sessionToken: token,
          gameState,
          kingsPrivate,
          imposterPrivate,
          doodlPrivate,
          unoPrivate,
        },
      });
      this.send(ws, {
        e: 'voice:participants',
        d: Array.from(this.voiceParticipants.values()),
      });
      if (this.room.status === 'results' && this.lastResults) {
        this.send(ws, { e: 'game:results', d: this.lastResults });
      }
      this.broadcastRoomUpdated();
      void this.scheduleInactivityAlarm(true);
      void this.syncDirectory();
      if (this.engine && this.room.status === 'playing') {
        this.engine.onPlayerReconnect?.(this.buildRuntimeContext(), playerId);
      }
      return;
    }

    if (!this.room || !peer.playerId) {
      reply({ ok: false, error: 'Not in a room.' });
      return;
    }

    const room = this.room;
    const isHost = room.hostId === peer.playerId;

    if (e !== 'room:leave') {
      this.touchActivity();
    }

    if (e === 'room:leave') {
      const leaving = room.players.find((p) => p.id === peer.playerId);
      const leavingId = peer.playerId;
      this.removeVoiceParticipant(leavingId);
      room.players = room.players.filter((p) => p.id !== leavingId);
      this.playerSessions.delete(leavingId);
      const remainingHumans = room.players.filter((p) => !p.isBot);
      if (remainingHumans.length === 0) {
        if (leaving) {
          this.broadcast('room:player:left', {
            playerId: leaving.id,
            nickname: leaving.nickname,
          });
        }
        peer.playerId = null;
        reply({ ok: true });
        await this.killRoom('Room closed.');
        return;
      } else {
        if (isHost) {
          const nextHost = remainingHumans[0];
          nextHost.isHost = true;
          room.hostId = nextHost.id;
        }
        const eng = this.engine as { onPlayerLeave?: (ctx: GameRuntimeContext, id: string) => void } | null;
        if (eng?.onPlayerLeave) {
          eng.onPlayerLeave(this.buildRuntimeContext(), leavingId);
        }
      }
      if (leaving) {
        this.broadcast('room:player:left', {
          playerId: leaving.id,
          nickname: leaving.nickname,
        });
      }
      peer.playerId = null;
      this.lastActivityAt = Date.now();
      void this.scheduleInactivityAlarm(true);
      this.broadcastRoomUpdated();
      void this.syncDirectory();
      reply({ ok: true });
      return;
    }

    if (e === 'room:ready') {
      const pl = room.players.find((p) => p.id === peer.playerId);
      if (pl) {
        pl.isReady = Boolean(d.isReady);
        this.broadcastRoomUpdated();
      }
      reply({ ok: true });
      return;
    }

    if (e === 'room:profile:update') {
      const pl = room.players.find((p) => p.id === peer.playerId);
      if (pl) {
        if (typeof d.nickname === 'string' && d.nickname.trim()) {
          pl.nickname = d.nickname.trim().slice(0, 24);
        }
        if (typeof d.avatarId === 'string' && d.avatarId.trim()) {
          pl.avatarId = d.avatarId.trim();
        }
        this.broadcastRoomUpdated();
      }
      reply({ ok: true });
      return;
    }

    if (e === 'game:select' || e === 'room:game:select') {
      if (!isHost) {
        reply({ ok: false, error: 'Only the host can select the game.' });
        return;
      }
      const gameId = d.gameId as GameId;
      if (GAME_CATALOG.some((g) => g.id === gameId)) {
        room.selectedGame = gameId;
        this.broadcastRoomUpdated();
        void this.syncDirectory();
        reply({ ok: true });
      } else {
        reply({ ok: false, error: 'Unknown game.' });
      }
      return;
    }

    if (e === 'room:settings:update') {
      if (!isHost) {
        reply({ ok: false, error: 'Only the host can update room settings.' });
        return;
      }
      const patch = d as Partial<RoomSettings>;
      const mergedImposter = patch.imposterSettings
        ? ({
            ...(room.settings.imposterSettings ?? {
              mode: 'classic' as const,
              clueMode: 'text' as const,
              imposterCount: 'auto' as const,
              clueRounds: 2 as const,
              clueDurationSeconds: 30 as const,
              discussionDurationSeconds: 60 as const,
              votingDurationSeconds: 30 as const,
              category: 'all' as const,
              difficulty: 'mixed' as const,
              anonymousVoting: true,
              revealEliminatedRole: true,
              finalImposterGuess: true,
              customWords: [],
            }),
            ...patch.imposterSettings,
          } as RoomSettings['imposterSettings'])
        : room.settings.imposterSettings;
      const mergedDoodl = patch.doodlSettings
        ? ({
            ...(room.settings.doodlSettings ?? {
              language: 'en' as const,
              categories: ['random' as const],
              rounds: 3,
              drawTime: 80,
              hintsCount: 2,
              customWords: [],
              useCustomWordsOnly: false,
              allowCustomPlayerWord: true,
            }),
            ...patch.doodlSettings,
          } as RoomSettings['doodlSettings'])
        : room.settings.doodlSettings;
      const mergedUno = patch.unoSettings
        ? ({
            ...(room.settings.unoSettings ?? {
              stackDrawCards: true,
              drawMode: 'single' as const,
              sevenZeroRule: false,
              turnSeconds: 25,
            }),
            ...patch.unoSettings,
          } as RoomSettings['unoSettings'])
        : room.settings.unoSettings;
      room.settings = {
        ...room.settings,
        ...patch,
        imposterSettings: mergedImposter,
        doodlSettings: mergedDoodl,
        unoSettings: mergedUno,
        memorySettings: patch.memorySettings ?? room.settings.memorySettings,
        chessTimeControlSec: patch.chessTimeControlSec ?? room.settings.chessTimeControlSec,
      };
      this.broadcastRoomUpdated();
      void this.syncDirectory();
      reply({ ok: true });
      return;
    }

    if (e === 'room:host:transfer') {
      if (!isHost) {
        reply({ ok: false, error: 'Only the host can transfer host permissions.' });
        return;
      }
      const targetId = String(d.targetPlayerId || '');
      const target = room.players.find((p) => p.id === targetId && !p.isBot);
      if (!target) {
        reply({ ok: false, error: 'Player not found.' });
        return;
      }
      const oldHost = room.players.find((p) => p.id === room.hostId);
      if (oldHost) oldHost.isHost = false;
      target.isHost = true;
      room.hostId = target.id;
      this.broadcastRoomUpdated();
      reply({ ok: true });
      return;
    }

    if (e === 'room:bot:add') {
      if (!isHost) {
        reply({ ok: false, error: 'Only the host can add bots.' });
        return;
      }
      if (room.players.length >= room.settings.maxPlayers) {
        reply({ ok: false, error: 'Room is full.' });
        return;
      }
      const idx = room.players.filter((p) => p.isBot).length;
      const botId = `bot-${crypto.randomUUID().slice(0, 6)}`;
      const bot: PlayerInfo = {
        id: botId,
        sessionId: botId,
        nickname: BOT_NAMES[idx % BOT_NAMES.length],
        avatarId: BOT_AVATARS[idx % BOT_AVATARS.length],
        isHost: false,
        isReady: true,
        isGuest: true,
        isBot: true,
        score: 0,
        presence: 'online',
        joinedAt: Date.now(),
      };
      room.players.push(bot);
      this.broadcast('room:player:joined', bot);
      this.broadcastRoomUpdated();
      void this.syncDirectory();
      reply({ ok: true, data: { player: bot } });
      return;
    }

    if (e === 'room:bot:remove') {
      if (!isHost) {
        reply({ ok: false, error: 'Only the host can remove bots.' });
        return;
      }
      const botId = String(d.botId || '');
      const target = room.players.find((p) => p.id === botId);
      if (!target || !target.isBot) {
        reply({ ok: false, error: 'Bot not found.' });
        return;
      }
      room.players = room.players.filter((p) => p.id !== botId);
      this.broadcastRoomUpdated();
      void this.syncDirectory();
      reply({ ok: true });
      return;
    }

    if (e === 'room:kick') {
      if (!isHost) {
        reply({ ok: false, error: 'Only the host can remove players.' });
        return;
      }
      const targetId = String(d.targetPlayerId || d.playerId || '');
      if (targetId === peer.playerId) {
        reply({ ok: false, error: 'You cannot kick yourself.' });
        return;
      }
      const target = room.players.find((p) => p.id === targetId);
      if (target) {
        this.removeVoiceParticipant(targetId);
        this.sendToPlayer(targetId, 'room:kicked', { reason: 'Removed by host.' });
        for (const [sock, info] of this.peers.entries()) {
          if (info.playerId === targetId) {
            info.playerId = null;
            try {
              sock.close(4001, 'Removed by host');
            } catch {
              // ignore
            }
          }
        }
        room.players = room.players.filter((p) => p.id !== targetId);
        this.playerSessions.delete(targetId);
        const eng = this.engine as { onPlayerLeave?: (ctx: GameRuntimeContext, id: string) => void } | null;
        if (eng?.onPlayerLeave && room.players.some((p) => !p.isBot)) {
          eng.onPlayerLeave(this.buildRuntimeContext(), targetId);
        }
        this.broadcast('room:player:left', {
          playerId: target.id,
          nickname: target.nickname,
        });
        this.broadcastRoomUpdated();
        void this.syncDirectory();
      }
      reply({ ok: true });
      return;
    }

    if (e === 'game:start') {
      if (!isHost) {
        reply({ ok: false, error: 'Only the host can start the game.' });
        return;
      }
      const gameMeta = GAME_CATALOG.find((g) => g.id === room.selectedGame);
      const minPlayers = gameMeta?.minPlayers ?? 2;
      if (room.players.length < minPlayers) {
        reply({
          ok: false,
          error: `${gameMeta?.name ?? 'This game'} requires at least ${minPlayers} players.`,
        });
        return;
      }
      clearBotTimers(room.code);
      this.engine?.cleanup?.();
      this.engine = createGameEngine(room.selectedGame);
      this.lastResults = null;
      room.status = 'playing';
      for (const pl of room.players) {
        pl.score = 0;
        if (pl.presence !== 'disconnected') pl.presence = 'playing';
      }
      this.broadcastRoomUpdated();
      const state = this.engine.start(this.buildRuntimeContext());
      this.broadcast('game:started', state);
      scheduleBotTurn(
        { state: room, engine: this.engine } as InternalRoom,
        state,
        () => this.buildRuntimeContext()
      );
      void this.syncDirectory();
      reply({ ok: true });
      return;
    }

    if (e === 'game:action' && this.engine) {
      const res = this.engine.handleAction(
        this.buildRuntimeContext(),
        peer.playerId,
        String(d.action || ''),
        d.data
      );
      reply(res);
      return;
    }

    if (e === 'game:submit' && this.engine) {
      const doodl = this.engine as {
        gameId?: string;
        evaluateAndApplyGuess?: (
          ctx: GameRuntimeContext,
          playerId: string,
          guess: string
        ) => { status: string; points?: number };
      };
      if (doodl.gameId === 'doodl' && doodl.evaluateAndApplyGuess) {
        const text = String(d.guess ?? d.text ?? '');
        const trimmed = text.trim();
        if (!trimmed) {
          reply({ ok: false, error: 'Enter a guess first.' });
          return;
        }
        const res = doodl.evaluateAndApplyGuess(this.buildRuntimeContext(), peer.playerId, trimmed);
        const player = room.players.find((p) => p.id === peer.playerId);
        if (res.status === 'exact') {
          this.send(ws, {
            e: 'doodl:guess:feedback',
            d: { status: 'correct', message: `Correct! +${res.points ?? 0} pts` },
          });
          if (player) {
            this.broadcast('chat:message', {
              id: `sys-${crypto.randomUUID().slice(0, 8)}`,
              roomId: room.id,
              senderId: null,
              senderName: 'CHAOS',
              senderAvatar: 'crown',
              content: `🎉 ${player.nickname} guessed the word! (+${res.points ?? 0} pts)`,
              type: 'system',
              timestamp: Date.now(),
            });
          }
          reply({ ok: true });
          return;
        }
        if (res.status === 'close') {
          this.send(ws, {
            e: 'doodl:guess:feedback',
            d: { status: 'close', message: `"${trimmed.replace(/[<>]/g, '').slice(0, 40)}" is very close!` },
          });
          reply({ ok: true });
          return;
        }
        if (res.status === 'drawer-blocked') {
          reply({ ok: false, error: 'You are the drawer this turn.' });
          return;
        }
        if (res.status === 'already-guessed') {
          reply({ ok: false, error: 'You already guessed this word!' });
          return;
        }
        if (res.status === 'spoiler-blocked') {
          const msg = "Don't spoil the secret word in chat!";
          this.send(ws, {
            e: 'doodl:guess:feedback',
            d: { status: 'blocked', message: msg },
          });
          reply({ ok: false, error: msg });
          return;
        }
        if (res.status === 'inactive') {
          reply({ ok: false, error: 'Guessing is not active right now.' });
          return;
        }
        // 'miss': echo safe guess to chat when enabled & rate-limited, and send miss feedback
        const safeText = trimmed.replace(/[<>]/g, '').slice(0, 64);
        if (player && room.settings.enableChat && this.allowRate(`chat:${peer.playerId}`, 6, 4000)) {
          this.broadcast('chat:message', {
            id: `msg-${crypto.randomUUID().slice(0, 8)}`,
            roomId: room.id,
            senderId: player.id,
            senderName: player.nickname,
            senderAvatar: player.avatarId,
            content: safeText,
            type: 'user',
            timestamp: Date.now(),
          });
        }
        this.send(ws, {
          e: 'doodl:guess:feedback',
          d: { status: 'miss', message: `"${safeText.slice(0, 40)}" — not quite!` },
        });
        reply({ ok: true });
        return;
      }
      if (this.engine.handleSubmit) {
        const res = this.engine.handleSubmit(this.buildRuntimeContext(), peer.playerId, frame.d);
        reply(res);
        return;
      }
    }

    if (e === 'game:vote' && this.engine?.handleVote) {
      const res = this.engine.handleVote(this.buildRuntimeContext(), peer.playerId, frame.d);
      reply(res);
      return;
    }

    if (e === 'game:rematch') {
      if (!isHost) {
        reply({ ok: false, error: 'Only the host can start a rematch.' });
        return;
      }
      const meta = GAME_CATALOG.find((g) => g.id === room.selectedGame);
      if (meta && room.players.length < meta.minPlayers) {
        reply({
          ok: false,
          error: `${meta.name} requires at least ${meta.minPlayers} players.`,
        });
        return;
      }
      clearBotTimers(room.code);
      this.engine?.cleanup?.();
      this.engine = createGameEngine(room.selectedGame);
      this.lastResults = null;
      room.status = 'playing';
      for (const pl of room.players) {
        pl.score = 0;
        if (pl.presence !== 'disconnected') pl.presence = 'playing';
      }
      this.broadcastRoomUpdated();
      const state = this.engine.start(this.buildRuntimeContext());
      this.broadcast('game:started', state);
      scheduleBotTurn(
        { state: room, engine: this.engine } as InternalRoom,
        state,
        () => this.buildRuntimeContext()
      );
      reply({ ok: true });
      return;
    }

    if (e === 'game:end' || e === 'game:return-lobby') {
      if (!isHost) {
        reply({ ok: false, error: 'Only the host can end the game.' });
        return;
      }
      clearBotTimers(room.code);
      this.engine?.cleanup?.();
      this.engine = null;
      this.lastResults = null;
      room.status = 'lobby';
      for (const pl of room.players) {
        if (pl.presence !== 'disconnected') pl.presence = 'online';
      }
      this.broadcastRoomUpdated();
      void this.syncDirectory();
      reply({ ok: true });
      return;
    }

    if (e === 'chat:send') {
      if (!room.settings.enableChat) {
        reply({ ok: false, error: 'Chat is disabled by the host.' });
        return;
      }
      if (!this.allowRate(`chat:${peer.playerId}`, 6, 4000)) {
        reply({ ok: false, error: 'You are sending messages too fast.' });
        return;
      }
      const sender = room.players.find((p) => p.id === peer.playerId);
      const content = String(d.content || '').replace(/[<>]/g, '').trim().slice(0, 300);
      if (sender && content) {
        const safety = isContentSafe(content);
        if (!safety.safe) {
          reply({ ok: false, error: safety.reason || 'Message blocked by safety filter.' });
          return;
        }
        const doodl = this.engine as {
          gameId?: string;
          evaluateAndApplyGuess?: (
            ctx: GameRuntimeContext,
            playerId: string,
            guess: string
          ) => { status: string; points?: number };
        } | null;
        if (doodl?.gameId === 'doodl' && doodl.evaluateAndApplyGuess) {
          const guessRes = doodl.evaluateAndApplyGuess(
            this.buildRuntimeContext(),
            peer.playerId,
            content
          );
          if (guessRes.status === 'exact') {
            this.send(ws, {
              e: 'doodl:guess:feedback',
              d: { status: 'correct', message: `Correct! +${guessRes.points ?? 0} pts` },
            });
            this.broadcast('chat:message', {
              id: `sys-${crypto.randomUUID().slice(0, 8)}`,
              roomId: room.id,
              senderId: null,
              senderName: 'CHAOS',
              senderAvatar: 'crown',
              content: `🎉 ${sender.nickname} guessed the word! (+${guessRes.points ?? 0} pts)`,
              type: 'system',
              timestamp: Date.now(),
            });
            reply({ ok: true });
            return;
          }
          if (guessRes.status === 'close') {
            this.send(ws, {
              e: 'doodl:guess:feedback',
              d: { status: 'close', message: `"${content}" is very close!` },
            });
            reply({ ok: true });
            return;
          }
          if (guessRes.status === 'drawer-blocked' || guessRes.status === 'spoiler-blocked') {
            const msg =
              guessRes.status === 'drawer-blocked'
                ? "You can't send the secret word in chat!"
                : "Don't spoil the secret word in chat!";
            this.send(ws, {
              e: 'doodl:guess:feedback',
              d: { status: 'blocked', message: msg },
            });
            reply({ ok: false, error: msg });
            return;
          }
        }
        const msg: ChatMessage = {
          id: `msg-${crypto.randomUUID().slice(0, 8)}`,
          roomId: room.id,
          senderId: sender.id,
          senderName: sender.nickname,
          senderAvatar: sender.avatarId,
          content,
          type: 'user',
          timestamp: Date.now(),
        };
        this.broadcast('chat:message', msg);
      }
      reply({ ok: true });
      return;
    }

    if (e === 'reaction:send') {
      if (!this.allowRate(`rx:${peer.playerId}`, 8, 4000)) {
        reply({ ok: false, error: 'Too many reactions.' });
        return;
      }
      const parsedRx = reactionSchema.safeParse({ emoji: d.emoji });
      const sender = room.players.find((p) => p.id === peer.playerId);
      if (sender && parsedRx.success) {
        const rx: ReactionPayload = {
          id: `rx-${crypto.randomUUID().slice(0, 8)}`,
          playerId: sender.id,
          playerName: sender.nickname,
          emoji: parsedRx.data.emoji,
          timestamp: Date.now(),
        };
        this.broadcast('reaction:received', rx);
      }
      reply({ ok: true });
      return;
    }

    if (e === 'submission:report') {
      if (!this.allowRate(`report:${peer.playerId}`, 4, 60_000)) {
        reply({ ok: false, error: 'Too many reports. Please wait a moment.' });
        return;
      }
      this.broadcast('chat:message', {
        id: `sys-${crypto.randomUUID().slice(0, 8)}`,
        roomId: room.id,
        senderId: null,
        senderName: 'CHAOS',
        senderAvatar: 'crown',
        content: 'A content report was logged for review.',
        type: 'system',
        timestamp: Date.now(),
      });
      reply({ ok: true });
      return;
    }

    if (e === 'room:invite:send') {
      if (!isHost) {
        reply({ ok: false, error: 'Only the host can send direct friend invites.' });
        return;
      }
      if (!peer.userId) {
        reply({ ok: false, error: 'Sign in with a registered account to invite friends.' });
        return;
      }
      if (!this.allowRate(`inv:${peer.playerId}`, 15, 60_000)) {
        reply({ ok: false, error: 'Too many invites sent. Please wait a moment.' });
        return;
      }
      const targetUserId = typeof d.targetUserId === 'string' ? d.targetUserId.trim() : '';
      if (!targetUserId) {
        reply({ ok: false, error: 'Invalid friend target.' });
        return;
      }
      const host = room.players.find((p) => p.id === peer.playerId);
      const gameMeta = GAME_CATALOG.find((g) => g.id === room.selectedGame);
      const invite: RoomInvitePayload = {
        id: `inv-${crypto.randomUUID().slice(0, 8)}`,
        roomCode: room.code,
        roomName: room.name,
        gameId: room.selectedGame,
        gameName: gameMeta?.name ?? room.selectedGame,
        hostName: host?.nickname ?? 'Host',
        hostAvatar: host?.avatarId ?? 'fox',
        createdAt: Date.now(),
      };
      const stub = this.env.SOCIAL.get(this.env.SOCIAL.idFromName('global'));
      const invRes = await stub.fetch('https://internal/internal/invites/add', {
        method: 'POST',
        body: JSON.stringify({ senderUserId: peer.userId, targetUserId, invite }),
      });
      if (!invRes.ok) {
        const errBody = (await invRes.json().catch(() => ({}))) as { error?: string };
        reply({ ok: false, error: errBody.error || 'Could not send invite.' });
        return;
      }
      reply({ ok: true });
      return;
    }

    if (e.startsWith('doodl:drawing:')) {
      const doodl = this.engine as {
        gameId?: string;
        startStroke?: (playerId: string, payload: Record<string, unknown>) => unknown;
        appendPoint?: (playerId: string, strokeId: string, point: unknown) => boolean;
        undoStroke?: (playerId: string) => boolean;
        redoStroke?: (playerId: string) => boolean;
        clearStrokes?: (playerId: string) => boolean;
        getStrokes?: () => unknown[];
        isCurrentDrawer?: (playerId: string) => boolean;
      } | null;

      if (!doodl || doodl.gameId !== 'doodl') {
        reply({ ok: false });
        return;
      }

      if (e === 'doodl:drawing:start' && doodl.startStroke) {
        const stroke = doodl.startStroke(peer.playerId, d);
        if (stroke) {
          for (const [sock, info] of this.peers.entries()) {
            if (info.playerId && info.playerId !== peer.playerId) {
              this.send(sock, { e: 'doodl:drawing:start', d: stroke });
            }
          }
        }
        reply({ ok: !!stroke });
        return;
      }

      if (e === 'doodl:drawing:move' && doodl.appendPoint) {
        const ok = doodl.appendPoint(peer.playerId, String(d.strokeId || ''), d.point);
        if (ok) {
          for (const [sock, info] of this.peers.entries()) {
            if (info.playerId && info.playerId !== peer.playerId) {
              this.send(sock, { e: 'doodl:drawing:move', d: { strokeId: d.strokeId, point: d.point } });
            }
          }
        }
        reply({ ok });
        return;
      }

      if (e === 'doodl:drawing:end') {
        if (doodl.isCurrentDrawer && !doodl.isCurrentDrawer(peer.playerId)) {
          reply({ ok: false });
          return;
        }
        for (const [sock, info] of this.peers.entries()) {
          if (info.playerId && info.playerId !== peer.playerId) {
            this.send(sock, { e: 'doodl:drawing:end', d: { strokeId: d.strokeId } });
          }
        }
        reply({ ok: true });
        return;
      }

      if (e === 'doodl:drawing:undo' && doodl.undoStroke && doodl.getStrokes) {
        if (doodl.undoStroke(peer.playerId)) {
          this.broadcast('doodl:drawing:sync', { strokes: doodl.getStrokes() });
        }
        reply({ ok: true });
        return;
      }

      if (e === 'doodl:drawing:redo' && doodl.redoStroke && doodl.getStrokes) {
        if (doodl.redoStroke(peer.playerId)) {
          this.broadcast('doodl:drawing:sync', { strokes: doodl.getStrokes() });
        }
        reply({ ok: true });
        return;
      }

      if (e === 'doodl:drawing:clear' && doodl.clearStrokes) {
        if (doodl.clearStrokes(peer.playerId)) {
          this.broadcast('doodl:drawing:clear', {});
        }
        reply({ ok: true });
        return;
      }

      reply({ ok: true });
      return;
    }

    // WebRTC Voice Chat Signaling
    if (e === 'voice:join') {
      const me = room.players.find((p) => p.id === peer.playerId);
      if (!me) {
        reply({ ok: false, error: 'Player not found.' });
        return;
      }
      const ban = this.voiceBans.get(me.id);
      const spoilerCount = this.voiceSpoilerCounts.get(me.id) ?? 0;
      const existing = this.voiceParticipants.get(me.id);
      const participant: VoiceParticipant = existing
        ? {
            ...existing,
            nickname: me.nickname,
            avatarId: me.avatarId,
            connectionState: 'connected',
            isMuted: ban ? true : existing.isMuted,
            isSpeaking: ban ? false : existing.isSpeaking,
            isVoiceBanned: Boolean(ban),
            voiceBanReason: ban?.reason ?? null,
            spoilerCount,
          }
        : {
            playerId: me.id,
            nickname: me.nickname,
            avatarId: me.avatarId,
            isMuted: true,
            isSpeaking: false,
            connectionState: 'connected',
            isVoiceBanned: Boolean(ban),
            voiceBanReason: ban?.reason ?? null,
            spoilerCount,
          };
      this.voiceParticipants.set(me.id, participant);
      const list = Array.from(this.voiceParticipants.values());
      let sfuEnabled = Boolean(this.env.CF_CALLS_APP_ID && this.env.CF_CALLS_APP_SECRET);
      if (sfuEnabled) {
        try {
          const socialStub = this.env.SOCIAL.get(this.env.SOCIAL.idFromName('global'));
          const qRes = await socialStub.fetch('https://internal/internal/sfu/quota');
          const qData = (await qRes.json()) as { allowed?: boolean };
          if (!qData.allowed) sfuEnabled = false;
        } catch {
          sfuEnabled = false;
        }
      }
      const sfuTrackList = Array.from(this.sfuTracks.entries()).map(([playerId, info]) => ({
        playerId,
        sessionId: info.sessionId,
        trackName: info.trackName,
      }));
      const iceServers = await this.getIceServers();
      reply({
        ok: true,
        data: {
          participants: list,
          iceServers,
          sfuEnabled,
          sfuTracks: sfuTrackList,
        },
      });
      this.broadcastExcept(ws, 'voice:participant:joined', participant);
      this.broadcast('voice:participants', list);
      return;
    }

    if (e === 'voice:sfu:publish') {
      if (!this.voiceParticipants.has(peer.playerId)) {
        reply({ ok: false, error: 'Not in voice chat.' });
        return;
      }
      const sessionId = typeof d.sessionId === 'string' ? d.sessionId.trim() : '';
      const trackName = typeof d.trackName === 'string' ? d.trackName.trim() : '';
      if (
        sessionId.length >= 8 &&
        sessionId.length <= 128 &&
        trackName.length >= 2 &&
        trackName.length <= 128
      ) {
        this.sfuTracks.set(peer.playerId, { sessionId, trackName });
        for (const [sock, info] of this.peers.entries()) {
          if (info.playerId && info.playerId !== peer.playerId) {
            this.send(sock, {
              e: 'voice:sfu:track',
              d: { playerId: peer.playerId, sessionId, trackName },
            });
          }
        }
      }
      reply({ ok: true });
      return;
    }

    if (e === 'voice:leave') {
      this.removeVoiceParticipant(peer.playerId);
      reply({ ok: true });
      return;
    }

    if (e === 'voice:mute') {
      const nextMuted = Boolean(d.isMuted);
      if (!nextMuted && this.voiceBans.has(peer.playerId)) {
        reply({
          ok: false,
          error: 'You are voice-banned for spoiling the answer. Only the host can unmute you.',
        });
        return;
      }
      const vp = this.voiceParticipants.get(peer.playerId);
      if (vp) {
        vp.isMuted = nextMuted;
        if (vp.isMuted) vp.isSpeaking = false;
        this.broadcast('voice:participant:updated', { ...vp });
      }
      reply({ ok: true });
      return;
    }

    if (e === 'voice:speaking') {
      if (this.voiceBans.has(peer.playerId)) return;
      const vp = this.voiceParticipants.get(peer.playerId);
      if (vp) {
        vp.isSpeaking = vp.isMuted ? false : Boolean(d.isSpeaking);
        this.broadcastExcept(ws, 'voice:participant:updated', { ...vp });
      }
      return;
    }

    if (e === 'voice:spoiler:check') {
      if (!this.allowRate(`voice-spoiler:${peer.playerId}`, 25, 10_000)) {
        reply({ ok: true, data: { spoiled: false } });
        return;
      }
      const transcript = typeof d.transcript === 'string' ? d.transcript.trim().slice(0, 240) : '';
      if (!transcript || this.voiceBans.has(peer.playerId)) {
        reply({ ok: true, data: { spoiled: false } });
        return;
      }
      const spoilerEngine = this.engine as {
        checkVoiceSpoiler?: (playerId: string, text: string) => { spoiled: boolean; reason?: string };
        penalizeVoiceSpoiler?: (ctx: GameRuntimeContext, playerId: string) => void;
      } | null;
      const check = spoilerEngine?.checkVoiceSpoiler?.(peer.playerId, transcript) ?? { spoiled: false };
      if (check.spoiled) {
        this.applyVoiceSpoilerPenalty(
          peer.playerId,
          check.reason || 'Said the secret answer out loud in voice!',
          'auto'
        );
        reply({ ok: true, data: { spoiled: true } });
        return;
      }
      reply({ ok: true, data: { spoiled: false } });
      return;
    }

    if (e === 'voice:host:ban') {
      if (room.hostId !== peer.playerId) {
        reply({ ok: false, error: 'Only the host can voice-ban players.' });
        return;
      }
      const targetId = typeof d.targetPlayerId === 'string' ? d.targetPlayerId : '';
      const target = room.players.find((p) => p.id === targetId && !p.isBot);
      if (!target) {
        reply({ ok: false, error: 'Target player not found.' });
        return;
      }
      const reason =
        typeof d.reason === 'string' && d.reason.trim()
          ? d.reason.trim().slice(0, 120)
          : 'Spoiled the answer in voice chat!';
      this.applyVoiceSpoilerPenalty(target.id, reason, 'host');
      reply({ ok: true });
      return;
    }

    if (e === 'voice:host:unmute') {
      if (room.hostId !== peer.playerId) {
        reply({ ok: false, error: 'Only the host can unmute a voice-banned player.' });
        return;
      }
      const targetId = typeof d.targetPlayerId === 'string' ? d.targetPlayerId : '';
      const target = room.players.find((p) => p.id === targetId);
      if (!target) {
        reply({ ok: false, error: 'Player not found.' });
        return;
      }
      this.voiceBans.delete(target.id);
      const vp = this.voiceParticipants.get(target.id);
      if (vp) {
        vp.isVoiceBanned = false;
        vp.voiceBanReason = null;
        vp.isMuted = false;
        this.broadcast('voice:participant:updated', { ...vp });
      }
      this.broadcast('voice:participants', Array.from(this.voiceParticipants.values()));
      this.broadcastSystemChat(`🎙️ Host unmuted ${target.nickname} and lifted their voice ban.`);
      reply({ ok: true });
      return;
    }

    if (e === 'voice:offer' && typeof d.targetPlayerId === 'string') {
      if (
        !this.voiceParticipants.has(peer.playerId) ||
        !this.voiceParticipants.has(d.targetPlayerId) ||
        !this.allowRate(`voice-sig:${peer.playerId}`, 60, 10_000)
      ) {
        return;
      }
      const serialized = d.sdp ? JSON.stringify(d.sdp) : '';
      if (!serialized || serialized.length > 32_768) return;
      this.sendToPlayer(d.targetPlayerId, 'voice:offer', {
        fromPlayerId: peer.playerId,
        sdp: d.sdp,
      });
      return;
    }

    if (e === 'voice:answer' && typeof d.targetPlayerId === 'string') {
      if (
        !this.voiceParticipants.has(peer.playerId) ||
        !this.voiceParticipants.has(d.targetPlayerId) ||
        !this.allowRate(`voice-sig:${peer.playerId}`, 60, 10_000)
      ) {
        return;
      }
      const serialized = d.sdp ? JSON.stringify(d.sdp) : '';
      if (!serialized || serialized.length > 32_768) return;
      this.sendToPlayer(d.targetPlayerId, 'voice:answer', {
        fromPlayerId: peer.playerId,
        sdp: d.sdp,
      });
      return;
    }

    if (e === 'voice:ice-candidate' && typeof d.targetPlayerId === 'string') {
      if (
        !this.voiceParticipants.has(peer.playerId) ||
        !this.voiceParticipants.has(d.targetPlayerId) ||
        !this.allowRate(`voice-ice:${peer.playerId}`, 150, 10_000)
      ) {
        return;
      }
      const serialized = d.candidate ? JSON.stringify(d.candidate) : '';
      if (!serialized || serialized.length > 4096) return;
      this.sendToPlayer(d.targetPlayerId, 'voice:ice-candidate', {
        fromPlayerId: peer.playerId,
        candidate: d.candidate,
      });
      return;
    }

    reply({ ok: false, error: 'Unsupported event.' });
  }
}
