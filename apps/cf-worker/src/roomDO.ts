import { DurableObject } from 'cloudflare:workers';
import {
  GAME_CATALOG,
  type ActiveGameState,
  type ChatMessage,
  type GameId,
  type GameResultSummary,
  type IceServerConfig,
  type PlayerInfo,
  type ReactionEmoji,
  type ReactionPayload,
  type RoomInvitePayload,
  type RoomSettings,
  type RoomState,
  type RoomVisibility,
  type VoiceParticipant,
} from '@chaos/shared';
import type { GameEngine, GameRuntimeContext } from '../../server/src/games/engine';
import { clearBotTimers, scheduleBotTurn } from '../../server/src/games/botRunner';
import type { InternalRoom } from '../../server/src/rooms/roomManager';
import { createGameEngine } from './gameFactory';
import type { Env, PublicRoomSummary, WsClientFrame, WsServerFrame } from './types';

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
const BOT_AVATARS = ['robot', 'alien', 'ghost', 'cyber', 'dragon', 'cat'];

interface ConnectedPeer {
  ws: WebSocket;
  playerId: string | null;
}

/**
 * Per-room SQLite-backed Durable Object hosting real-time WebSocket rooms
 * and running the EXACT same 9 game engines from apps/server/src/games/*.
 * All event names & payloads match packages/shared/src/events/index.ts verbatim.
 */
export class RoomDurableObject extends DurableObject<Env> {
  private room: RoomState | null = null;
  private engine: GameEngine | null = null;
  private readonly peers = new Map<WebSocket, ConnectedPeer>();
  private readonly playerSessions = new Map<string, string>(); // playerId -> sessionToken
  private readonly voiceParticipants = new Map<string, VoiceParticipant>(); // playerId -> VoiceParticipant
  private readonly sfuTracks = new Map<string, { sessionId: string; trackName: string }>(); // playerId -> published SFU audio track

  private getIceServers(): IceServerConfig[] {
    return [
      { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] },
    ];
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
    }
  }

  private async syncDirectory(): Promise<void> {
    const stub = this.env.SOCIAL.get(this.env.SOCIAL.idFromName('global'));
    if (!this.room || this.room.players.filter((p) => !p.isBot).length === 0) {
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
      isPublic: this.room.settings.visibility === 'public',
      hasPassword: this.room.settings.hasPassword,
      status: this.room.status,
      intensity: this.room.settings.intensity,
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
        this.broadcast('game:updated', state);
        scheduleBotTurn(
          { state: room, engine: this.engine } as InternalRoom,
          state,
          () => this.buildRuntimeContext()
        );
      },
      finishGame: (summary: GameResultSummary) => {
        clearBotTimers(room.code);
        room.status = 'results';
        this.broadcastRoomUpdated();
        this.broadcast('game:results', summary);
        void this.syncDirectory();
      },
    };
  }

  async fetch(req: Request): Promise<Response> {
    if (req.headers.get('Upgrade') !== 'websocket') {
      return new Response('Expected WebSocket', { status: 426 });
    }
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    server.accept();
    this.peers.set(server, { ws: server, playerId: null });

    server.addEventListener('message', (evt) => {
      void this.handleMessage(server, String(evt.data));
    });

    server.addEventListener('close', () => {
      const peer = this.peers.get(server);
      this.peers.delete(server);
      if (peer?.playerId && this.room) {
        this.removeVoiceParticipant(peer.playerId);
        const pl = this.room.players.find((p) => p.id === peer.playerId);
        if (pl) {
          pl.presence = 'disconnected';
          this.broadcastRoomUpdated();
        }
      }
    });

    return new Response(null, { status: 101, webSocket: client });
  }

  private async handleMessage(ws: WebSocket, raw: string): Promise<void> {
    let frame: WsClientFrame;
    try {
      frame = JSON.parse(raw) as WsClientFrame;
    } catch {
      return;
    }
    const reply = (data: unknown) => {
      if (typeof frame.id === 'number') {
        this.send(ws, { ack: frame.id, d: data });
      }
    };
    const peer = this.peers.get(ws);
    if (!peer) return;

    const e = frame.e;
    const d = (frame.d ?? {}) as Record<string, unknown>;

    if (e === 'room:create') {
      const code = String(d.code || '').toUpperCase();
      const nickname = String(d.nickname || 'Host').trim().slice(0, 24) || 'Host';
      const avatarId = String(d.avatarId || 'fox');
      const playerId = `p-${crypto.randomUUID().slice(0, 8)}`;
      const sessionToken = crypto.randomUUID();
      const host: PlayerInfo = {
        id: playerId,
        sessionId: sessionToken,
        nickname,
        avatarId,
        isHost: true,
        isReady: true,
        isGuest: true,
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
        hasPassword: Boolean(d.password),
      };
      this.room = {
        id: `room-${code}`,
        code,
        name: String(d.roomName || `${nickname}'s Chaos Room`).slice(0, 40),
        hostId: playerId,
        selectedGame: (d.selectedGame as GameId) || 'kings-game',
        status: 'lobby',
        settings,
        players: [host],
        createdAt: Date.now(),
      };
      this.playerSessions.set(playerId, sessionToken);
      peer.playerId = playerId;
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
      const nickname = String(d.nickname || 'Player').trim().slice(0, 24) || 'Player';
      const avatarId = String(d.avatarId || 'fox');
      const playerId = `p-${crypto.randomUUID().slice(0, 8)}`;
      const sessionToken = crypto.randomUUID();
      const player: PlayerInfo = {
        id: playerId,
        sessionId: sessionToken,
        nickname,
        avatarId,
        isHost: false,
        isReady: true,
        isGuest: true,
        score: 0,
        presence: 'online',
        joinedAt: Date.now(),
      };
      this.room.players.push(player);
      this.playerSessions.set(playerId, sessionToken);
      peer.playerId = playerId;
      void this.syncDirectory();
      reply({ ok: true, data: { room: this.room, playerId, sessionToken } });
      this.broadcast('room:player:joined', player);
      this.broadcastRoomUpdated();
      if (this.engine && this.room.status === 'playing') {
        this.send(ws, { e: 'game:updated', d: this.engine.getPublicState(playerId) });
      }
      return;
    }

    if (e === 'player:reconnect' || e === 'room:rejoin') {
      const token = String(d.sessionToken || '');
      const found = [...this.playerSessions.entries()].find(([, tok]) => tok === token);
      if (!this.room || !found) {
        reply({ ok: false, error: 'Session expired.' });
        return;
      }
      const playerId = found[0];
      const pl = this.room.players.find((p) => p.id === playerId);
      if (!pl) {
        reply({ ok: false, error: 'Player no longer in room.' });
        return;
      }
      pl.presence = 'online';
      peer.playerId = playerId;
      const gameState =
        this.engine && this.room.status === 'playing'
          ? this.engine.getPublicState(playerId)
          : null;
      reply({
        ok: true,
        data: {
          room: this.room,
          playerId,
          sessionToken: token,
          gameState,
        },
      });
      this.broadcastRoomUpdated();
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

    if (e === 'room:leave') {
      const leaving = room.players.find((p) => p.id === peer.playerId);
      this.removeVoiceParticipant(peer.playerId);
      room.players = room.players.filter((p) => p.id !== peer.playerId);
      this.playerSessions.delete(peer.playerId);
      if (isHost && room.players.length > 0) {
        const nextHost = room.players.find((p) => !p.isBot) ?? room.players[0];
        nextHost.isHost = true;
        room.hostId = nextHost.id;
      }
      if (leaving) {
        this.broadcast('room:player:left', {
          playerId: leaving.id,
          nickname: leaving.nickname,
        });
      }
      peer.playerId = null;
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

    if ((e === 'game:select' || e === 'room:game:select') && isHost) {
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

    if (e === 'room:settings:update' && isHost) {
      room.settings = { ...room.settings, ...(d as Partial<RoomSettings>) };
      this.broadcastRoomUpdated();
      void this.syncDirectory();
      reply({ ok: true });
      return;
    }

    if (e === 'room:host:transfer' && isHost) {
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

    if (e === 'room:bot:add' && isHost) {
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

    if (e === 'room:bot:remove' && isHost) {
      const botId = String(d.botId || '');
      room.players = room.players.filter((p) => p.id !== botId);
      this.broadcastRoomUpdated();
      void this.syncDirectory();
      reply({ ok: true });
      return;
    }

    if (e === 'room:kick' && isHost) {
      const targetId = String(d.targetPlayerId || d.playerId || '');
      const target = room.players.find((p) => p.id === targetId);
      if (target) {
        this.sendToPlayer(targetId, 'room:kicked', { reason: 'Removed by host.' });
        room.players = room.players.filter((p) => p.id !== targetId);
        this.playerSessions.delete(targetId);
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

    if (e === 'game:start' && isHost) {
      clearBotTimers(room.code);
      this.engine?.cleanup?.();
      this.engine = createGameEngine(room.selectedGame);
      room.status = 'playing';
      for (const pl of room.players) {
        pl.score = 0;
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

    if (e === 'game:submit' && this.engine?.handleSubmit) {
      const res = this.engine.handleSubmit(this.buildRuntimeContext(), peer.playerId, frame.d);
      reply(res);
      return;
    }

    if (e === 'game:vote' && this.engine?.handleVote) {
      const res = this.engine.handleVote(this.buildRuntimeContext(), peer.playerId, frame.d);
      reply(res);
      return;
    }

    if (e === 'game:rematch' && isHost) {
      clearBotTimers(room.code);
      this.engine?.cleanup?.();
      this.engine = createGameEngine(room.selectedGame);
      room.status = 'playing';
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

    if ((e === 'game:end' || e === 'game:return-lobby') && isHost) {
      clearBotTimers(room.code);
      this.engine?.cleanup?.();
      this.engine = null;
      room.status = 'lobby';
      this.broadcastRoomUpdated();
      void this.syncDirectory();
      reply({ ok: true });
      return;
    }

    if (e === 'chat:send') {
      const sender = room.players.find((p) => p.id === peer.playerId);
      const content = String(d.content || '').trim().slice(0, 300);
      if (sender && content) {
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
      const sender = room.players.find((p) => p.id === peer.playerId);
      if (sender && d.emoji) {
        const rx: ReactionPayload = {
          id: `rx-${crypto.randomUUID().slice(0, 8)}`,
          playerId: sender.id,
          playerName: sender.nickname,
          emoji: d.emoji as ReactionEmoji,
          timestamp: Date.now(),
        };
        this.broadcast('reaction:received', rx);
      }
      reply({ ok: true });
      return;
    }

    if (e === 'room:invite:send' && isHost) {
      const targetUserId = String(d.targetUserId || '');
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
      await stub.fetch('https://internal/internal/invites/add', {
        method: 'POST',
        body: JSON.stringify({ targetUserId, invite }),
      });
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
      const participant: VoiceParticipant = this.voiceParticipants.get(me.id) ?? {
        playerId: me.id,
        nickname: me.nickname,
        avatarId: me.avatarId,
        isMuted: true,
        isSpeaking: false,
        connectionState: 'connected',
      };
      participant.connectionState = 'connected';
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
      reply({
        ok: true,
        data: {
          participants: list,
          iceServers: this.getIceServers(),
          sfuEnabled,
          sfuTracks: sfuTrackList,
        },
      });
      this.broadcast('voice:participant:joined', participant);
      this.broadcast('voice:participants', list);
      return;
    }

    if (e === 'voice:sfu:publish') {
      const sessionId = typeof d.sessionId === 'string' ? d.sessionId : '';
      const trackName = typeof d.trackName === 'string' ? d.trackName : '';
      if (sessionId && trackName) {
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
      const vp = this.voiceParticipants.get(peer.playerId);
      if (vp) {
        vp.isMuted = Boolean(d.isMuted);
        if (vp.isMuted) vp.isSpeaking = false;
        this.broadcast('voice:participant:updated', { ...vp });
      }
      reply({ ok: true });
      return;
    }

    if (e === 'voice:speaking') {
      const vp = this.voiceParticipants.get(peer.playerId);
      if (vp) {
        vp.isSpeaking = vp.isMuted ? false : Boolean(d.isSpeaking);
        this.broadcast('voice:participant:updated', { ...vp });
      }
      return;
    }

    if (e === 'voice:offer' && typeof d.targetPlayerId === 'string') {
      this.sendToPlayer(d.targetPlayerId, 'voice:offer', {
        fromPlayerId: peer.playerId,
        sdp: d.sdp,
      });
      return;
    }

    if (e === 'voice:answer' && typeof d.targetPlayerId === 'string') {
      this.sendToPlayer(d.targetPlayerId, 'voice:answer', {
        fromPlayerId: peer.playerId,
        sdp: d.sdp,
      });
      return;
    }

    if (e === 'voice:ice-candidate' && typeof d.targetPlayerId === 'string') {
      this.sendToPlayer(d.targetPlayerId, 'voice:ice-candidate', {
        fromPlayerId: peer.playerId,
        candidate: d.candidate,
      });
      return;
    }

    reply({ ok: true });
  }
}
