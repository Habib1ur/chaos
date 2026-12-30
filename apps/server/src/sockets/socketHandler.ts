import crypto from 'node:crypto';
import type { Server, Socket } from 'socket.io';
import {
  chatMessageSchema,
  createRoomSchema,
  GAME_CATALOG,
  GAME_IDS,
  joinRoomSchema,
  reactionSchema,
  reportSchema,
  updateRoomSettingsSchema,
  type ChatMessage,
  type ClientToServerEvents,
  type DoodlSettings,
  type GameId,
  type ImposterSettings,
  type RoomInvitePayload,
  type ServerToClientEvents,
  type UnoSettings,
  type VoiceSpoilerAlertPayload,
} from '@chaos/shared';
import { createEngineForGame, type InternalRoom, type RoomManager } from '../rooms/roomManager';
import { KingsGameEngine } from '../games/kings-game/kingsGameEngine';
import { ImposterEngine } from '../games/imposter/imposterEngine';
import { DoodlEngine } from '../games/doodl/doodlEngine';
import { HangmanEngine } from '../games/hangman/hangmanEngine';
import { UnoEngine } from '../games/uno/unoEngine';
import { isContentSafe, sanitizeText, SlidingWindowLimiter } from '../utils/moderation';
import { VoiceManager } from '../voice/voiceManager';
import { clearBotTimers, scheduleBotTurn } from '../games/botRunner';
import { verifyToken } from '../utils/crypto';
import { env } from '../config/env';
import {
  findUserById,
  isRegisteredUserToken,
  type VerifiedAuthPayload,
} from '../auth/authRouter';
import {
  getUserIdBySocket,
  getUserSocketIds,
  registerUserSocket,
  unregisterUserSocket,
} from '../auth/friendsRouter';
import {
  addRoomInvite,
  clearRoomInviteByCode,
  getActiveRoomInvites,
  setInviteRoomChecker,
} from '../auth/invitesStore';
import {
  friendsMap,
  loadUserByEmailOrIdFromDb,
  usersByEmail,
} from '../auth/socialStore';
import { sendPushToUser } from '../auth/pushStore';

type TypedIO = Server<ClientToServerEvents, ServerToClientEvents>;
type TypedSocket = Socket<ClientToServerEvents, ServerToClientEvents>;

function safeCb(cb: unknown, value: unknown): void {
  if (typeof cb === 'function') {
    (cb as (res: unknown) => void)(value);
  }
}

export function registerSocketHandlers(io: TypedIO, roomManager: RoomManager) {
  setInviteRoomChecker((code) => Boolean(roomManager.getByCode(code)));
  const voiceManager = new VoiceManager();
  roomManager.setOnRoomKilled(({ code, reason }) => {
    voiceManager.deleteRoom(code);
    io.to(code).emit('room:kicked', { reason });
    io.in(code).socketsLeave(code);
  });
  const roomCreateLimiter = new SlidingWindowLimiter(10, 60_000);
  const roomJoinLimiter = new SlidingWindowLimiter(20, 60_000);
  const inviteLimiter = new SlidingWindowLimiter(15, 60_000);
  const reportLimiter = new SlidingWindowLimiter(5, 60_000);
  const authIdentifyLimiter = new SlidingWindowLimiter(15, 60_000);
  const voiceSignalLimiter = new SlidingWindowLimiter(80, 10_000);
  const voiceSpoilerCheckLimiter = new SlidingWindowLimiter(25, 10_000);
  const allowSocketRate = (limiter: SlidingWindowLimiter, key: string): boolean =>
    env.NODE_ENV === 'test' || limiter.allow(key);
  const emitters = {
    sendPrivateToPlayer: (socketId: string, event: string, payload: unknown) => {
      io.to(socketId).emit(event as keyof ServerToClientEvents, payload as never);
    },
    broadcastToRoom: (code: string, event: string, payload: unknown) => {
      io.to(code).emit(event as keyof ServerToClientEvents, payload as never);
    },
  };

  const emitSystemChat = (internal: InternalRoom, content: string) => {
    const msg: ChatMessage = {
      id: `sys-${crypto.randomUUID().slice(0, 8)}`,
      roomId: internal.state.id,
      senderId: null,
      senderName: 'CHAOS',
      senderAvatar: 'crown',
      content,
      type: 'system',
      timestamp: Date.now(),
    };
    internal.chatHistory.push(msg);
    if (internal.chatHistory.length > 100) internal.chatHistory.shift();
    io.to(internal.state.code).emit('chat:message', msg);
  };

  io.on('connection', (socket: TypedSocket) => {
    const clientIp =
      (socket.handshake.headers['x-forwarded-for'] as string | undefined)?.split(',')[0]?.trim() ||
      socket.handshake.address ||
      socket.id;

    const leaveCurrentRoomIfAny = () => {
      const prev = roomManager.getBySocket(socket.id);
      if (!prev) return;
      const prevCode = prev.internal.state.code;
      const leavingPlayer = prev.internal.state.players.find((p) => p.id === prev.playerId);
      socket.leave(prevCode);
      const removed = roomManager.removePlayer(prevCode, prev.playerId);
      if (voiceManager.leave(prevCode, prev.playerId)) {
        io.to(prevCode).emit('voice:participant:left', { playerId: prev.playerId });
        io.to(prevCode).emit('voice:participants', voiceManager.getParticipants(prevCode));
      }
      if (removed?.deletedRoom) {
        voiceManager.deleteRoom(prevCode);
      } else if (removed && !removed.deletedRoom) {
        roomManager.touchRoom(prevCode);
        if (removed.internal.engine instanceof DoodlEngine) {
          const gameCtx = roomManager.buildGameContext(removed.internal, emitters);
          removed.internal.engine.onPlayerLeave(gameCtx, prev.playerId);
        } else if (removed.internal.engine instanceof UnoEngine) {
          const gameCtx = roomManager.buildGameContext(removed.internal, emitters);
          removed.internal.engine.onPlayerLeave(gameCtx, prev.playerId);
        }
        io.to(prevCode).emit('room:player:left', {
          playerId: prev.playerId,
          nickname: leavingPlayer?.nickname ?? 'Player',
        });
        io.to(prevCode).emit('room:updated', removed.internal.state);
      }
    };

    socket.on('room:create', (payload, cb) => {
      if (!allowSocketRate(roomCreateLimiter, clientIp)) {
        safeCb(cb, { ok: false, error: 'Too many rooms created. Please wait a moment.' });
        return;
      }
      const parsed = createRoomSchema.safeParse(payload);
      if (!parsed.success) {
        safeCb(cb, { ok: false, error: parsed.error.issues[0]?.message ?? 'Invalid room settings.' });
        return;
      }

      leaveCurrentRoomIfAny();

      const joiningUserId = getUserIdBySocket(socket.id) ?? null;
      const result = roomManager.createRoom({
        ...parsed.data,
        socketId: socket.id,
        userId: joiningUserId,
      });

      socket.join(result.room.code);
      if (joiningUserId) {
        clearRoomInviteByCode(joiningUserId, result.room.code);
      }
      safeCb(cb, { ok: true, data: result });
    });

    socket.on('room:join', async (payload, cb) => {
      if (!allowSocketRate(roomJoinLimiter, clientIp)) {
        safeCb(cb, { ok: false, error: 'Too many join attempts. Please wait a moment.' });
        return;
      }
      const parsed = joinRoomSchema.safeParse(payload);
      if (!parsed.success) {
        safeCb(cb, { ok: false, error: parsed.error.issues[0]?.message ?? 'Invalid join request.' });
        return;
      }

      leaveCurrentRoomIfAny();

      await roomManager.hydrateRoomFromDb(parsed.data.code);

      const joiningUserId = getUserIdBySocket(socket.id) ?? null;
      const result = roomManager.joinRoom({
        ...parsed.data,
        socketId: socket.id,
        userId: joiningUserId,
      });

      if (!result.ok) {
        safeCb(cb, { ok: false, error: result.error });
        return;
      }

      socket.join(result.room.code);
      if (joiningUserId) {
        clearRoomInviteByCode(joiningUserId, result.room.code);
      }
      const joinedPlayer = result.room.players.find((p) => p.id === result.playerId);
      if (joinedPlayer) {
        socket.to(result.room.code).emit('room:player:joined', joinedPlayer);
      }
      io.to(result.room.code).emit('room:updated', result.room);
      socket.emit('voice:participants', voiceManager.getParticipants(result.room.code));
      const internal = roomManager.getByCode(result.room.code);
      if (internal && joinedPlayer) {
        emitSystemChat(internal, `${joinedPlayer.nickname} joined the room.`);
      }
      safeCb(cb, {
        ok: true,
        data: {
          room: result.room,
          playerId: result.playerId,
          sessionToken: result.sessionToken,
        },
      });
    });

    socket.on('player:reconnect', async (payload, cb) => {
      if (!payload || typeof payload !== 'object' || !payload.roomCode || !payload.sessionToken) {
        safeCb(cb, { ok: false, error: 'Missing reconnection credentials.' });
        return;
      }
      await roomManager.hydrateRoomFromDb(payload.roomCode);
      const res = roomManager.reconnectPlayer(payload.roomCode, payload.sessionToken, socket.id);
      if (!res.ok) {
        safeCb(cb, { ok: false, error: res.error });
        return;
      }
      socket.join(res.room.state.code);
      io.to(res.room.state.code).emit('room:updated', res.room.state);

      if (voiceManager.isParticipant(res.room.state.code, res.playerId)) {
        const updatedVoice = voiceManager.setConnectionState(
          res.room.state.code,
          res.playerId,
          'connected'
        );
        if (updatedVoice) {
          io.to(res.room.state.code).emit('voice:participant:updated', updatedVoice);
        }
      }
      socket.emit('voice:participants', voiceManager.getParticipants(res.room.state.code));

      let kingsPrivate = null;
      if (res.room.engine instanceof KingsGameEngine) {
        kingsPrivate = res.room.engine.getPrivateState(res.playerId);
      }
      let imposterPrivate = null;
      if (res.room.engine instanceof ImposterEngine) {
        imposterPrivate = res.room.engine.getPrivateState(res.playerId);
      }
      let doodlPrivate = null;
      if (res.room.engine instanceof DoodlEngine) {
        doodlPrivate = res.room.engine.getPrivateState(res.playerId);
      }
      let unoPrivate = null;
      if (res.room.engine instanceof UnoEngine) {
        unoPrivate = res.room.engine.getPrivateState(res.playerId);
      }

      safeCb(cb, {
        ok: true,
        data: {
          room: res.room.state,
          playerId: res.playerId,
          gameState: res.gameState,
          kingsPrivate,
          imposterPrivate,
          doodlPrivate,
          unoPrivate,
        },
      });

      if (res.room.engine && res.room.state.status === 'playing') {
        const gameCtx = roomManager.buildGameContext(res.room, emitters);
        res.room.engine.onPlayerReconnect?.(gameCtx, res.playerId);
      }
      if (res.room.state.status === 'results' && res.room.lastResults) {
        socket.emit('game:results', res.room.lastResults);
      }
    });

    socket.on('room:ready', (payload, cb) => {
      const ctx = roomManager.getBySocket(socket.id);
      if (!ctx) {
        safeCb(cb, { ok: false, error: 'Not in a room.' });
        return;
      }
      roomManager.touchRoom(ctx.internal.state.code);
      const player = ctx.internal.state.players.find((p) => p.id === ctx.playerId);
      if (!player) return;
      player.isReady = Boolean(payload?.isReady);
      io.to(ctx.internal.state.code).emit('room:updated', ctx.internal.state);
      safeCb(cb, { ok: true });
    });

    socket.on('room:profile:update', (payload, cb) => {
      const ctx = roomManager.getBySocket(socket.id);
      if (!ctx) {
        safeCb(cb, { ok: false, error: 'Not in a room.' });
        return;
      }
      roomManager.touchRoom(ctx.internal.state.code);
      if (!payload || typeof payload !== 'object') {
        safeCb(cb, { ok: false, error: 'Invalid profile payload.' });
        return;
      }
      const player = ctx.internal.state.players.find((p) => p.id === ctx.playerId);
      if (!player) return;
      if (typeof payload.nickname === 'string' && payload.nickname.trim().length >= 2) {
        player.nickname = sanitizeText(payload.nickname).slice(0, 24);
      }
      if (typeof payload.avatarId === 'string' && payload.avatarId) {
        const avatarTaken = ctx.internal.state.players.some(
          (p) => p.id !== player.id && p.avatarId === payload.avatarId
        );
        if (avatarTaken) {
          safeCb(cb, { ok: false, error: 'That avatar is already taken by another player in this room.' });
          return;
        }
        player.avatarId = payload.avatarId;
      }
      io.to(ctx.internal.state.code).emit('room:updated', ctx.internal.state);
      safeCb(cb, { ok: true });
    });

    socket.on('room:settings:update', (payload, cb) => {
      const ctx = roomManager.getBySocket(socket.id);
      if (!ctx) {
        safeCb(cb, { ok: false, error: 'Not in a room.' });
        return;
      }
      if (ctx.internal.state.hostId !== ctx.playerId) {
        safeCb(cb, { ok: false, error: 'Only the host can update room settings.' });
        return;
      }
      const parsed = updateRoomSettingsSchema.safeParse(payload);
      if (!parsed.success) {
        safeCb(cb, { ok: false, error: 'Invalid room settings.' });
        return;
      }
      const mergedImposter = parsed.data.imposterSettings
        ? {
          ...(ctx.internal.state.settings.imposterSettings ?? {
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
          ...parsed.data.imposterSettings,
        } as ImposterSettings
        : ctx.internal.state.settings.imposterSettings;

      const mergedDoodl = parsed.data.doodlSettings
        ? {
          ...(ctx.internal.state.settings.doodlSettings ?? {
            language: 'en' as const,
            categories: ['random' as const],
            rounds: 3,
            drawTime: 80,
            hintsCount: 2,
            customWords: [],
            useCustomWordsOnly: false,
            allowCustomPlayerWord: true,
          }),
          ...parsed.data.doodlSettings,
        } as DoodlSettings
        : ctx.internal.state.settings.doodlSettings;

      const mergedUno = parsed.data.unoSettings
        ? {
          ...(ctx.internal.state.settings.unoSettings ?? {
            stackDrawCards: true,
            drawMode: 'single' as const,
            sevenZeroRule: false,
            turnSeconds: 25,
          }),
          ...parsed.data.unoSettings,
        } as UnoSettings
        : ctx.internal.state.settings.unoSettings;

      const mergedMemory = parsed.data.memorySettings
        ? {
          gridSize:
            parsed.data.memorySettings.gridSize ??
            ctx.internal.state.settings.memorySettings?.gridSize ??
            ('4x4' as const),
          themeId:
            parsed.data.memorySettings.themeId ??
            ctx.internal.state.settings.memorySettings?.themeId,
        }
        : ctx.internal.state.settings.memorySettings;

      ctx.internal.state.settings = {
        ...ctx.internal.state.settings,
        ...parsed.data,
        imposterSettings: mergedImposter,
        doodlSettings: mergedDoodl,
        unoSettings: mergedUno,
        memorySettings: mergedMemory,
        chessTimeControlSec:
          parsed.data.chessTimeControlSec ?? ctx.internal.state.settings.chessTimeControlSec,
      };
      roomManager.touchRoom(ctx.internal.state.code);
      io.to(ctx.internal.state.code).emit('room:updated', ctx.internal.state);
      safeCb(cb, { ok: true });
    });

    socket.on('room:host:transfer', (payload, cb) => {
      const ctx = roomManager.getBySocket(socket.id);
      if (!ctx) return;
      if (!payload || typeof payload !== 'object' || typeof payload.targetPlayerId !== 'string') {
        safeCb(cb, { ok: false, error: 'Invalid player target.' });
        return;
      }
      if (ctx.internal.state.hostId !== ctx.playerId) {
        safeCb(cb, { ok: false, error: 'Only the host can transfer host permissions.' });
        return;
      }
      const target = ctx.internal.state.players.find((p) => p.id === payload.targetPlayerId);
      if (!target) {
        safeCb(cb, { ok: false, error: 'Target player not found.' });
        return;
      }
      for (const p of ctx.internal.state.players) {
        p.isHost = p.id === target.id;
      }
      ctx.internal.state.hostId = target.id;
      roomManager.touchRoom(ctx.internal.state.code);
      io.to(ctx.internal.state.code).emit('room:updated', ctx.internal.state);
      emitSystemChat(ctx.internal, `${target.nickname} is now the room host.`);
      safeCb(cb, { ok: true });
    });

    socket.on('room:kick', (payload, cb) => {
      const ctx = roomManager.getBySocket(socket.id);
      if (!ctx) return;
      if (!payload || typeof payload !== 'object' || typeof payload.targetPlayerId !== 'string') {
        safeCb(cb, { ok: false, error: 'Invalid player target.' });
        return;
      }
      if (ctx.internal.state.hostId !== ctx.playerId) {
        safeCb(cb, { ok: false, error: 'Only the host can remove players.' });
        return;
      }
      if (payload.targetPlayerId === ctx.playerId) {
        safeCb(cb, { ok: false, error: 'You cannot kick yourself.' });
        return;
      }
      const targetSocketId = ctx.internal.playerSockets.get(payload.targetPlayerId);
      const targetPlayer = ctx.internal.state.players.find((p) => p.id === payload.targetPlayerId);
      const removed = roomManager.removePlayer(ctx.internal.state.code, payload.targetPlayerId);
      if (voiceManager.leave(ctx.internal.state.code, payload.targetPlayerId)) {
        io.to(ctx.internal.state.code).emit('voice:participant:left', {
          playerId: payload.targetPlayerId,
        });
        io.to(ctx.internal.state.code).emit(
          'voice:participants',
          voiceManager.getParticipants(ctx.internal.state.code)
        );
      }
      if (targetSocketId) {
        io.to(targetSocketId).emit('room:kicked', { reason: 'Removed by the room host.' });
        io.sockets.sockets.get(targetSocketId)?.leave(ctx.internal.state.code);
      }
      if (removed?.deletedRoom) {
        voiceManager.deleteRoom(ctx.internal.state.code);
      } else if (removed && !removed.deletedRoom) {
        roomManager.touchRoom(ctx.internal.state.code);
        if (removed.internal.engine instanceof DoodlEngine) {
          const gameCtx = roomManager.buildGameContext(removed.internal, emitters);
          removed.internal.engine.onPlayerLeave(gameCtx, payload.targetPlayerId);
        } else if (removed.internal.engine instanceof UnoEngine) {
          const gameCtx = roomManager.buildGameContext(removed.internal, emitters);
          removed.internal.engine.onPlayerLeave(gameCtx, payload.targetPlayerId);
        }
        io.to(ctx.internal.state.code).emit('room:updated', removed.internal.state);
        if (targetPlayer) {
          emitSystemChat(removed.internal, `${targetPlayer.nickname} was removed from the room.`);
        }
      }
      safeCb(cb, { ok: true });
    });

    socket.on('room:bot:add', (cb) => {
      const ctx = roomManager.getBySocket(socket.id);
      if (!ctx) {
        safeCb(cb, { ok: false, error: 'Not in a room.' });
        return;
      }
      const res = roomManager.addBot(ctx.internal.state.code, ctx.playerId);
      if (!res.ok) {
        safeCb(cb, { ok: false, error: res.error });
        return;
      }
      io.to(ctx.internal.state.code).emit('room:updated', res.internal.state);
      emitSystemChat(res.internal, `${res.player.nickname} (Bot) joined the room.`);
      safeCb(cb, { ok: true, data: { player: res.player } });
    });

    socket.on('room:bot:remove', (payload, cb) => {
      const ctx = roomManager.getBySocket(socket.id);
      if (!ctx) {
        safeCb(cb, { ok: false, error: 'Not in a room.' });
        return;
      }
      if (!payload || typeof payload !== 'object' || typeof payload.botId !== 'string') {
        safeCb(cb, { ok: false, error: 'Invalid bot ID.' });
        return;
      }
      const res = roomManager.removeBot(ctx.internal.state.code, ctx.playerId, payload.botId);
      if (!res.ok) {
        safeCb(cb, { ok: false, error: res.error });
        return;
      }
      io.to(ctx.internal.state.code).emit('room:updated', res.internal.state);
      emitSystemChat(res.internal, `${res.removedName} (Bot) was removed.`);
      safeCb(cb, { ok: true });
    });

    socket.on('room:leave', (cb) => {
      const ctx = roomManager.getBySocket(socket.id);
      if (!ctx) {
        safeCb(cb, { ok: true });
        return;
      }
      const leavingPlayer = ctx.internal.state.players.find((p) => p.id === ctx.playerId);
      socket.leave(ctx.internal.state.code);
      const removed = roomManager.removePlayer(ctx.internal.state.code, ctx.playerId);
      if (voiceManager.leave(ctx.internal.state.code, ctx.playerId)) {
        io.to(ctx.internal.state.code).emit('voice:participant:left', {
          playerId: ctx.playerId,
        });
        io.to(ctx.internal.state.code).emit(
          'voice:participants',
          voiceManager.getParticipants(ctx.internal.state.code)
        );
      }
      if (removed?.deletedRoom) {
        voiceManager.deleteRoom(ctx.internal.state.code);
      } else if (removed && !removed.deletedRoom) {
        roomManager.touchRoom(ctx.internal.state.code);
        if (removed.internal.engine instanceof DoodlEngine) {
          const gameCtx = roomManager.buildGameContext(removed.internal, emitters);
          removed.internal.engine.onPlayerLeave(gameCtx, ctx.playerId);
        } else if (removed.internal.engine instanceof UnoEngine) {
          const gameCtx = roomManager.buildGameContext(removed.internal, emitters);
          removed.internal.engine.onPlayerLeave(gameCtx, ctx.playerId);
        }
        io.to(ctx.internal.state.code).emit('room:player:left', {
          playerId: ctx.playerId,
          nickname: leavingPlayer?.nickname ?? 'Player',
        });
        io.to(ctx.internal.state.code).emit('room:updated', removed.internal.state);
        if (leavingPlayer) {
          emitSystemChat(removed.internal, `${leavingPlayer.nickname} left the room.`);
        }
      }
      safeCb(cb, { ok: true });
    });

    socket.on('game:select', (payload, cb) => {
      const ctx = roomManager.getBySocket(socket.id);
      if (!ctx) {
        safeCb(cb, { ok: false, error: 'Not in a room.' });
        return;
      }
      if (!payload || typeof payload !== 'object' || typeof payload.gameId !== 'string') {
        safeCb(cb, { ok: false, error: 'Invalid game ID.' });
        return;
      }
      if (ctx.internal.state.hostId !== ctx.playerId) {
        safeCb(cb, { ok: false, error: 'Only the host can select the game.' });
        return;
      }
      if (!GAME_IDS.includes(payload.gameId)) {
        safeCb(cb, { ok: false, error: 'Unsupported game ID.' });
        return;
      }
      ctx.internal.state.selectedGame = payload.gameId as GameId;
      roomManager.touchRoom(ctx.internal.state.code);
      io.to(ctx.internal.state.code).emit('room:updated', ctx.internal.state);
      safeCb(cb, { ok: true });
    });

    socket.on('game:start', (cb) => {
      const ctx = roomManager.getBySocket(socket.id);
      if (!ctx) {
        safeCb(cb, { ok: false, error: 'Not in a room.' });
        return;
      }
      if (ctx.internal.state.hostId !== ctx.playerId) {
        safeCb(cb, { ok: false, error: 'Only the host can start the game.' });
        return;
      }
      const gameMeta = GAME_CATALOG.find((g) => g.id === ctx.internal.state.selectedGame);
      const minPlayers = gameMeta?.minPlayers ?? 2;
      const maxPlayers = gameMeta?.maxPlayers ?? 16;
      if (ctx.internal.state.players.length < minPlayers) {
        safeCb(cb, {
          ok: false,
          error: `${gameMeta?.name ?? 'This game'} requires at least ${minPlayers} players.`,
        });
        return;
      }
      if (ctx.internal.state.players.length > maxPlayers) {
        safeCb(cb, {
          ok: false,
          error: `${gameMeta?.name ?? 'This game'} supports at most ${maxPlayers} players.`,
        });
        return;
      }

      if (ctx.internal.state.selectedGame === 'imposter') {
        const unready = ctx.internal.state.players.filter((p) => !p.isHost && !p.isReady);
        if (unready.length > 0) {
          safeCb(cb, {
            ok: false,
            error: `Waiting for ${unready.map((p) => p.nickname).join(', ')} to ready up.`,
          });
          return;
        }
      }

      const engine = createEngineForGame(
        ctx.internal.state.selectedGame,
        ctx.internal.imposterUsedWords
      );
      ctx.internal.engine?.cleanup?.();
      ctx.internal.engine = engine;
      ctx.internal.state.status = 'playing';
      for (const p of ctx.internal.state.players) {
        p.presence = 'playing';
        p.score = 0;
      }

      const gameCtx = roomManager.buildGameContext(ctx.internal, emitters);
      const initialState = engine.start(gameCtx);
      roomManager.touchRoom(ctx.internal.state.code);

      io.to(ctx.internal.state.code).emit('room:updated', ctx.internal.state);
      io.to(ctx.internal.state.code).emit('game:started', initialState);
      emitSystemChat(ctx.internal, `Started ${gameMeta?.name ?? ctx.internal.state.selectedGame}!`);
      scheduleBotTurn(ctx.internal, initialState, () =>
        roomManager.buildGameContext(ctx.internal, emitters)
      );
      safeCb(cb, { ok: true });
    });

    socket.on('game:end', (cb) => {
      const ctx = roomManager.getBySocket(socket.id);
      if (!ctx) return;
      if (ctx.internal.state.hostId !== ctx.playerId) {
        safeCb(cb, { ok: false, error: 'Only the host can end the game.' });
        return;
      }
      clearBotTimers(ctx.internal.state.code);
      ctx.internal.state.status = 'lobby';
      ctx.internal.engine?.cleanup?.();
      ctx.internal.engine = null;
      for (const p of ctx.internal.state.players) {
        p.presence = 'online';
      }
      roomManager.touchRoom(ctx.internal.state.code);
      io.to(ctx.internal.state.code).emit('room:updated', ctx.internal.state);
      safeCb(cb, { ok: true });
    });

    socket.on('game:return-lobby', (cb) => {
      const ctx = roomManager.getBySocket(socket.id);
      if (!ctx) return;
      if (ctx.internal.state.hostId !== ctx.playerId) {
        safeCb(cb, { ok: false, error: 'Only the host can return the room to lobby.' });
        return;
      }
      clearBotTimers(ctx.internal.state.code);
      ctx.internal.state.status = 'lobby';
      ctx.internal.engine?.cleanup?.();
      ctx.internal.engine = null;
      for (const p of ctx.internal.state.players) {
        p.presence = 'online';
      }
      roomManager.touchRoom(ctx.internal.state.code);
      io.to(ctx.internal.state.code).emit('room:updated', ctx.internal.state);
      safeCb(cb, { ok: true });
    });

    socket.on('game:action', (payload, cb) => {
      const ctx = roomManager.getBySocket(socket.id);
      if (!ctx || !ctx.internal.engine) {
        safeCb(cb, { ok: false, error: 'No active game.' });
        return;
      }
      if (!payload || typeof payload !== 'object' || typeof payload.action !== 'string') {
        safeCb(cb, { ok: false, error: 'Invalid game action.' });
        return;
      }
      roomManager.touchRoom(ctx.internal.state.code);
      const gameCtx = roomManager.buildGameContext(ctx.internal, emitters);
      const res = ctx.internal.engine.handleAction(gameCtx, ctx.playerId, payload.action, payload.data);
      safeCb(cb, res);
    });

    socket.on('game:submit', (payload, cb) => {
      const ctx = roomManager.getBySocket(socket.id);
      if (!ctx || !ctx.internal.engine?.handleSubmit) {
        safeCb(cb, { ok: false, error: 'Submissions are not active.' });
        return;
      }
      roomManager.touchRoom(ctx.internal.state.code);
      const gameCtx = roomManager.buildGameContext(ctx.internal, emitters);
      if (ctx.internal.engine instanceof DoodlEngine) {
        const text = String((payload as { guess?: unknown; text?: unknown })?.guess ?? (payload as { text?: unknown })?.text ?? '');
        const trimmed = text.trim();
        if (!trimmed) {
          safeCb(cb, { ok: false, error: 'Enter a guess first.' });
          return;
        }
        const guessRes = ctx.internal.engine.evaluateAndApplyGuess(gameCtx, ctx.playerId, trimmed);
        const player = ctx.internal.state.players.find((p) => p.id === ctx.playerId);
        if (guessRes.status === 'exact') {
          socket.emit('doodl:guess:feedback', {
            status: 'correct',
            message: `Correct! +${guessRes.points ?? 0} pts`,
          });
          if (player) {
            emitSystemChat(ctx.internal, `🎉 ${player.nickname} guessed the word! (+${guessRes.points ?? 0} pts)`);
          }
          safeCb(cb, { ok: true });
          return;
        }
        if (guessRes.status === 'close') {
          socket.emit('doodl:guess:feedback', {
            status: 'close',
            message: `"${sanitizeText(trimmed).slice(0, 40)}" is very close!`,
          });
          safeCb(cb, { ok: true });
          return;
        }
        if (guessRes.status === 'drawer-blocked') {
          safeCb(cb, { ok: false, error: 'You are the drawer this turn.' });
          return;
        }
        if (guessRes.status === 'already-guessed') {
          safeCb(cb, { ok: false, error: 'You already guessed this word!' });
          return;
        }
        if (guessRes.status === 'spoiler-blocked') {
          const msg = "Don't spoil the secret word in chat!";
          socket.emit('doodl:guess:feedback', {
            status: 'blocked',
            message: msg,
          });
          safeCb(cb, { ok: false, error: msg });
          return;
        }
        if (guessRes.status === 'inactive') {
          safeCb(cb, { ok: false, error: 'Guessing is not active right now.' });
          return;
        }
        // 'miss': echo safe guesses into room chat and send direct feedback
        const safeText = sanitizeText(trimmed).slice(0, 64);
        if (
          player &&
          ctx.internal.state.settings.enableChat &&
          isContentSafe(trimmed).safe &&
          roomManager.chatLimiter.allow(ctx.playerId)
        ) {
          const msg: ChatMessage = {
            id: `msg-${crypto.randomUUID().slice(0, 8)}`,
            roomId: ctx.internal.state.id,
            senderId: player.id,
            senderName: player.nickname,
            senderAvatar: player.avatarId,
            content: safeText,
            type: 'user',
            timestamp: Date.now(),
          };
          ctx.internal.chatHistory.push(msg);
          if (ctx.internal.chatHistory.length > 100) ctx.internal.chatHistory.shift();
          io.to(ctx.internal.state.code).emit('chat:message', msg);
        }
        socket.emit('doodl:guess:feedback', {
          status: 'miss',
          message: `"${safeText.slice(0, 40)}" — not quite!`,
        });
        safeCb(cb, { ok: true });
        return;
      }
      const res = ctx.internal.engine.handleSubmit(gameCtx, ctx.playerId, payload);
      safeCb(cb, res);
    });

    socket.on('game:vote', (payload, cb) => {
      const ctx = roomManager.getBySocket(socket.id);
      if (!ctx || !ctx.internal.engine?.handleVote) {
        safeCb(cb, { ok: false, error: 'Voting is not active.' });
        return;
      }
      roomManager.touchRoom(ctx.internal.state.code);
      const gameCtx = roomManager.buildGameContext(ctx.internal, emitters);
      const res = ctx.internal.engine.handleVote(gameCtx, ctx.playerId, payload);
      safeCb(cb, res);
    });

    socket.on('chat:send', (payload, cb) => {
      const ctx = roomManager.getBySocket(socket.id);
      if (!ctx) {
        safeCb(cb, { ok: false, error: 'Not in a room.' });
        return;
      }
      if (!ctx.internal.state.settings.enableChat) {
        safeCb(cb, { ok: false, error: 'Chat is disabled in this room.' });
        return;
      }
      if (!roomManager.chatLimiter.allow(ctx.playerId)) {
        safeCb(cb, { ok: false, error: 'You are sending messages too fast.' });
        return;
      }
      const parsed = chatMessageSchema.safeParse(payload);
      if (!parsed.success) {
        safeCb(cb, { ok: false, error: 'Message cannot be empty.' });
        return;
      }
      const safety = isContentSafe(parsed.data.content);
      if (!safety.safe) {
        safeCb(cb, { ok: false, error: safety.reason });
        return;
      }
      const player = ctx.internal.state.players.find((p) => p.id === ctx.playerId);
      if (!player) return;
      roomManager.touchRoom(ctx.internal.state.code);

      // Dual-guessing: check Room Chat messages as Doodl guesses during DRAWING
      if (ctx.internal.engine instanceof DoodlEngine) {
        const gameCtx = roomManager.buildGameContext(ctx.internal, emitters);
        const guessRes = ctx.internal.engine.evaluateAndApplyGuess(
          gameCtx,
          ctx.playerId,
          parsed.data.content
        );
        if (guessRes.status === 'exact') {
          socket.emit('doodl:guess:feedback', {
            status: 'correct',
            message: `Correct! +${guessRes.points ?? 0} pts`,
          });
          emitSystemChat(ctx.internal, `🎉 ${player.nickname} guessed the word! (+${guessRes.points ?? 0} pts)`);
          safeCb(cb, { ok: true });
          return;
        }
        if (guessRes.status === 'close') {
          socket.emit('doodl:guess:feedback', {
            status: 'close',
            message: `"${parsed.data.content.trim()}" is very close!`,
          });
          safeCb(cb, { ok: true });
          return;
        }
        if (guessRes.status === 'drawer-blocked' || guessRes.status === 'spoiler-blocked') {
          const msg =
            guessRes.status === 'drawer-blocked'
              ? "You can't send the secret word in chat!"
              : "Don't spoil the secret word in chat!";
          socket.emit('doodl:guess:feedback', {
            status: 'blocked',
            message: msg,
          });
          safeCb(cb, { ok: false, error: msg });
          return;
        }
      }

      const msg: ChatMessage = {
        id: `msg-${crypto.randomUUID().slice(0, 8)}`,
        roomId: ctx.internal.state.id,
        senderId: player.id,
        senderName: player.nickname,
        senderAvatar: player.avatarId,
        content: sanitizeText(parsed.data.content),
        type: 'user',
        timestamp: Date.now(),
      };
      ctx.internal.chatHistory.push(msg);
      if (ctx.internal.chatHistory.length > 100) ctx.internal.chatHistory.shift();
      io.to(ctx.internal.state.code).emit('chat:message', msg);
      safeCb(cb, { ok: true });
    });

    socket.on('reaction:send', (payload, cb) => {
      const ctx = roomManager.getBySocket(socket.id);
      if (!ctx) return;
      if (!roomManager.reactionLimiter.allow(ctx.playerId)) {
        safeCb(cb, { ok: false, error: 'Too many reactions.' });
        return;
      }
      const parsed = reactionSchema.safeParse(payload);
      if (!parsed.success) {
        safeCb(cb, { ok: false, error: 'Invalid reaction.' });
        return;
      }
      const player = ctx.internal.state.players.find((p) => p.id === ctx.playerId);
      if (!player) return;
      roomManager.touchRoom(ctx.internal.state.code);

      io.to(ctx.internal.state.code).emit('reaction:received', {
        id: `rx-${crypto.randomUUID().slice(0, 8)}`,
        playerId: player.id,
        playerName: player.nickname,
        emoji: parsed.data.emoji,
        timestamp: Date.now(),
      });
      safeCb(cb, { ok: true });
    });

    // Doodl Live Canvas Streaming
    socket.on('doodl:drawing:start', (payload) => {
      const ctx = roomManager.getBySocket(socket.id);
      if (!ctx || !(ctx.internal.engine instanceof DoodlEngine)) return;
      roomManager.touchRoom(ctx.internal.state.code);
      const stroke = ctx.internal.engine.startStroke(ctx.playerId, payload);
      if (stroke) {
        socket.to(ctx.internal.state.code).emit('doodl:drawing:start', stroke);
      }
    });

    socket.on('doodl:drawing:move', (payload) => {
      const ctx = roomManager.getBySocket(socket.id);
      if (!ctx || !(ctx.internal.engine instanceof DoodlEngine)) return;
      if (!payload || typeof payload !== 'object' || typeof payload.strokeId !== 'string') return;
      if (ctx.internal.engine.appendPoint(ctx.playerId, payload.strokeId, payload.point)) {
        roomManager.touchRoom(ctx.internal.state.code);
        socket.to(ctx.internal.state.code).emit('doodl:drawing:move', payload);
      }
    });

    socket.on('doodl:drawing:end', (payload) => {
      const ctx = roomManager.getBySocket(socket.id);
      if (!ctx || !(ctx.internal.engine instanceof DoodlEngine)) return;
      if (!payload || typeof payload !== 'object') return;
      if (!ctx.internal.engine.isCurrentDrawer(ctx.playerId)) return;
      roomManager.touchRoom(ctx.internal.state.code);
      socket.to(ctx.internal.state.code).emit('doodl:drawing:end', payload);
    });

    socket.on('doodl:drawing:undo', () => {
      const ctx = roomManager.getBySocket(socket.id);
      if (!ctx || !(ctx.internal.engine instanceof DoodlEngine)) return;
      if (ctx.internal.engine.undoStroke(ctx.playerId)) {
        roomManager.touchRoom(ctx.internal.state.code);
        io.to(ctx.internal.state.code).emit('doodl:drawing:sync', {
          strokes: ctx.internal.engine.getStrokes(),
        });
      }
    });

    socket.on('doodl:drawing:redo', () => {
      const ctx = roomManager.getBySocket(socket.id);
      if (!ctx || !(ctx.internal.engine instanceof DoodlEngine)) return;
      if (ctx.internal.engine.redoStroke(ctx.playerId)) {
        roomManager.touchRoom(ctx.internal.state.code);
        io.to(ctx.internal.state.code).emit('doodl:drawing:sync', {
          strokes: ctx.internal.engine.getStrokes(),
        });
      }
    });

    socket.on('doodl:drawing:clear', () => {
      const ctx = roomManager.getBySocket(socket.id);
      if (!ctx || !(ctx.internal.engine instanceof DoodlEngine)) return;
      if (ctx.internal.engine.clearStrokes(ctx.playerId)) {
        roomManager.touchRoom(ctx.internal.state.code);
        io.to(ctx.internal.state.code).emit('doodl:drawing:clear');
      }
    });

    socket.on('submission:report', (payload, cb) => {
      const ctx = roomManager.getBySocket(socket.id);
      if (!ctx) return;
      if (!allowSocketRate(reportLimiter, ctx.playerId)) {
        safeCb(cb, { ok: false, error: 'Too many reports. Please wait a moment.' });
        return;
      }
      const parsed = reportSchema.safeParse(payload);
      if (!parsed.success) {
        safeCb(cb, { ok: false, error: 'Invalid report.' });
        return;
      }
      emitSystemChat(
        ctx.internal,
        `A safety report was submitted and flagged for host/platform moderation.`
      );
      safeCb(cb, { ok: true });
    });

    // Global Presence & Friend Room Invitations
    socket.on('auth:identify', async (payload) => {
      if (!allowSocketRate(authIdentifyLimiter, clientIp)) return;
      if (!payload || typeof payload !== 'object' || typeof payload.token !== 'string') return;
      const parsed = verifyToken<VerifiedAuthPayload>(payload.token);
      if (!isRegisteredUserToken(parsed) || !parsed?.userId) return;

      const email = typeof parsed.email === 'string' ? parsed.email.toLowerCase() : undefined;
      let record =
        (email ? usersByEmail.get(email) : undefined) ?? findUserById(parsed.userId);
      if (!record) {
        record = await loadUserByEmailOrIdFromDb(email, parsed.userId);
      }
      if (!record) return;

      registerUserSocket(record.id, socket.id);

      // Re-deliver any active room invites so they persist across browser refreshes
      const activeInvites = getActiveRoomInvites(record.id);
      for (const inv of activeInvites) {
        socket.emit('room:invite:received', inv);
      }
    });

    socket.on('room:invite:send', (payload, cb) => {
      const ctx = roomManager.getBySocket(socket.id);
      if (!ctx) {
        safeCb(cb, { ok: false, error: 'You must be in a room to invite friends.' });
        return;
      }
      if (ctx.internal.state.hostId !== ctx.playerId) {
        safeCb(cb, { ok: false, error: 'Only the host can send direct friend invites.' });
        return;
      }
      if (!payload || typeof payload !== 'object' || typeof payload.targetUserId !== 'string' || !payload.targetUserId) {
        safeCb(cb, { ok: false, error: 'Invalid invite target.' });
        return;
      }
      const senderUserId = getUserIdBySocket(socket.id);
      if (!senderUserId || !friendsMap.get(senderUserId)?.has(payload.targetUserId)) {
        safeCb(cb, { ok: false, error: 'You can only invite accepted friends.' });
        return;
      }
      if (!allowSocketRate(inviteLimiter, senderUserId)) {
        safeCb(cb, { ok: false, error: 'Too many invites sent. Please wait a moment.' });
        return;
      }
      const host = ctx.internal.state.players.find((p) => p.id === ctx.playerId);
      roomManager.touchRoom(ctx.internal.state.code);
      const gameMeta = GAME_CATALOG.find((g) => g.id === ctx.internal.state.selectedGame);
      const invite: RoomInvitePayload = {
        id: `inv-${crypto.randomUUID().slice(0, 8)}`,
        roomCode: ctx.internal.state.code,
        roomName: ctx.internal.state.name,
        gameId: ctx.internal.state.selectedGame,
        gameName: gameMeta?.name ?? ctx.internal.state.selectedGame,
        hostName: host?.nickname ?? 'Host',
        hostAvatar: host?.avatarId ?? 'fox',
        createdAt: Date.now(),
      };
      addRoomInvite(payload.targetUserId, invite);
      const targetSockets = getUserSocketIds(payload.targetUserId);
      for (const sid of targetSockets) {
        io.to(sid).emit('room:invite:received', invite);
      }
      sendPushToUser(payload.targetUserId, {
        title: `${invite.hostName} invited you to ${invite.roomName}`,
        body: `Join ${invite.gameName} · Room ${invite.roomCode}`,
        url: `/room/join?code=${invite.roomCode}`,
        tag: `room-invite-${invite.roomCode}`,
      });
      safeCb(cb, { ok: true });
    });

    // =========================================================================
    // Real-Time Voice Signaling & Participant Management
    // =========================================================================

    socket.on('voice:join', async (cb) => {
      const ctx = roomManager.getBySocket(socket.id);
      if (!ctx) {
        safeCb(cb, { ok: false, error: 'Not in a room.' });
        return;
      }
      const player = ctx.internal.state.players.find((p) => p.id === ctx.playerId);
      if (!player) {
        safeCb(cb, { ok: false, error: 'Player not found.' });
        return;
      }

      const participant = voiceManager.join(ctx.internal.state.code, player);
      roomManager.touchRoom(ctx.internal.state.code);
      const participants = voiceManager.getParticipants(ctx.internal.state.code);
      const iceServers = await voiceManager.getIceServersAsync();

      socket.to(ctx.internal.state.code).emit('voice:participant:joined', participant);
      io.to(ctx.internal.state.code).emit('voice:participants', participants);

      safeCb(cb, {
        ok: true,
        data: {
          participants,
          iceServers,
        },
      });
    });

    socket.on('voice:leave', (cb) => {
      const ctx = roomManager.getBySocket(socket.id);
      if (!ctx) {
        safeCb(cb, { ok: true });
        return;
      }
      if (voiceManager.leave(ctx.internal.state.code, ctx.playerId)) {
        io.to(ctx.internal.state.code).emit('voice:participant:left', {
          playerId: ctx.playerId,
        });
        io.to(ctx.internal.state.code).emit(
          'voice:participants',
          voiceManager.getParticipants(ctx.internal.state.code)
        );
      }
      safeCb(cb, { ok: true });
    });

    socket.on('voice:mute', (payload, cb) => {
      const ctx = roomManager.getBySocket(socket.id);
      if (!ctx) {
        safeCb(cb, { ok: false, error: 'Not in a room.' });
        return;
      }
      const nextMuted = Boolean(payload?.isMuted);
      if (!nextMuted && voiceManager.isVoiceBanned(ctx.internal.state.code, ctx.playerId)) {
        safeCb(cb, {
          ok: false,
          error: 'You are voice-banned for spoiling the answer. Only the host can unmute you.',
        });
        return;
      }
      const updated = voiceManager.setMuted(ctx.internal.state.code, ctx.playerId, nextMuted);
      if (!updated) {
        safeCb(cb, { ok: false, error: 'Not in voice chat.' });
        return;
      }
      roomManager.touchRoom(ctx.internal.state.code);
      io.to(ctx.internal.state.code).emit('voice:participant:updated', updated);
      safeCb(cb, { ok: true });
    });

    const applyVoiceSpoilerPenalty = (
      internal: InternalRoom,
      targetPlayerId: string,
      reason: string,
      source: 'auto' | 'host'
    ) => {
      const code = internal.state.code;
      const target = internal.state.players.find((p) => p.id === targetPlayerId);
      if (!target || target.isBot) return null;

      const { participant, spoilerCount } = voiceManager.banPlayer(code, targetPlayerId, reason);
      const penaltyPoints = Math.min(150, 50 * spoilerCount);
      target.score -= penaltyPoints;
      roomManager.touchRoom(code);

      // Apply game-engine turn penalty (skip Imposter clue turn / forfeit Doodl drawing turn)
      if (internal.engine instanceof ImposterEngine) {
        const gameCtx = roomManager.buildGameContext(internal, emitters);
        internal.engine.penalizeVoiceSpoiler(gameCtx, targetPlayerId);
      } else if (internal.engine instanceof DoodlEngine) {
        const gameCtx = roomManager.buildGameContext(internal, emitters);
        internal.engine.penalizeVoiceSpoiler(gameCtx, targetPlayerId);
      }

      if (participant) {
        io.to(code).emit('voice:participant:updated', participant);
      }
      io.to(code).emit('voice:participants', voiceManager.getParticipants(code));
      io.to(code).emit('room:updated', internal.state);

      const alert: VoiceSpoilerAlertPayload = {
        id: `sp-${crypto.randomUUID().slice(0, 8)}`,
        playerId: target.id,
        nickname: target.nickname,
        avatarId: target.avatarId,
        gameId: internal.state.status === 'playing' ? internal.state.selectedGame : null,
        penaltyPoints,
        spoilerCount,
        reason,
        source,
        timestamp: Date.now(),
      };
      io.to(code).emit('voice:spoiler:alert', alert);
      emitSystemChat(
        internal,
        `🚨 SPOILER PENALTY: ${target.nickname} said the answer in voice! Auto-muted & voice-banned (-${penaltyPoints} pts). Only the Host can unmute them.`
      );
      return alert;
    };

    socket.on('voice:spoiler:check', (payload, cb) => {
      const ctx = roomManager.getBySocket(socket.id);
      if (!ctx) {
        safeCb(cb, { ok: false, error: 'Not in a room.' });
        return;
      }
      if (!allowSocketRate(voiceSpoilerCheckLimiter, ctx.playerId)) {
        safeCb(cb, { ok: true, data: { spoiled: false } });
        return;
      }
      const transcript =
        payload && typeof payload === 'object' && typeof payload.transcript === 'string'
          ? payload.transcript.trim().slice(0, 240)
          : '';
      if (!transcript || voiceManager.isVoiceBanned(ctx.internal.state.code, ctx.playerId)) {
        safeCb(cb, { ok: true, data: { spoiled: false } });
        return;
      }

      let check: { spoiled: boolean; reason?: string } = { spoiled: false };
      if (ctx.internal.engine instanceof ImposterEngine) {
        check = ctx.internal.engine.checkVoiceSpoiler(ctx.playerId, transcript);
      } else if (ctx.internal.engine instanceof DoodlEngine) {
        check = ctx.internal.engine.checkVoiceSpoiler(ctx.playerId, transcript);
      } else if (ctx.internal.engine instanceof HangmanEngine) {
        check = ctx.internal.engine.checkVoiceSpoiler(ctx.playerId, transcript);
      }

      if (check.spoiled) {
        applyVoiceSpoilerPenalty(
          ctx.internal,
          ctx.playerId,
          check.reason || 'Said the secret answer out loud in voice!',
          'auto'
        );
        safeCb(cb, { ok: true, data: { spoiled: true } });
        return;
      }
      safeCb(cb, { ok: true, data: { spoiled: false } });
    });

    socket.on('voice:host:ban', (payload, cb) => {
      const ctx = roomManager.getBySocket(socket.id);
      if (!ctx) {
        safeCb(cb, { ok: false, error: 'Not in a room.' });
        return;
      }
      if (ctx.internal.state.hostId !== ctx.playerId) {
        safeCb(cb, { ok: false, error: 'Only the host can voice-ban players.' });
        return;
      }
      if (!payload || typeof payload !== 'object' || typeof payload.targetPlayerId !== 'string') {
        safeCb(cb, { ok: false, error: 'Invalid player target.' });
        return;
      }
      const target = ctx.internal.state.players.find((p) => p.id === payload.targetPlayerId);
      if (!target || target.isBot) {
        safeCb(cb, { ok: false, error: 'Target player not found.' });
        return;
      }
      const reason =
        typeof payload.reason === 'string' && payload.reason.trim()
          ? sanitizeText(payload.reason.trim()).slice(0, 120)
          : 'Spoiled the answer in voice chat!';
      applyVoiceSpoilerPenalty(ctx.internal, target.id, reason, 'host');
      safeCb(cb, { ok: true });
    });

    socket.on('voice:host:unmute', (payload, cb) => {
      const ctx = roomManager.getBySocket(socket.id);
      if (!ctx) {
        safeCb(cb, { ok: false, error: 'Not in a room.' });
        return;
      }
      if (ctx.internal.state.hostId !== ctx.playerId) {
        safeCb(cb, { ok: false, error: 'Only the host can unmute a voice-banned player.' });
        return;
      }
      if (!payload || typeof payload !== 'object' || typeof payload.targetPlayerId !== 'string') {
        safeCb(cb, { ok: false, error: 'Invalid player target.' });
        return;
      }
      const target = ctx.internal.state.players.find((p) => p.id === payload.targetPlayerId);
      if (!target) {
        safeCb(cb, { ok: false, error: 'Player not found.' });
        return;
      }
      const updated = voiceManager.unbanPlayer(ctx.internal.state.code, target.id);
      roomManager.touchRoom(ctx.internal.state.code);
      if (updated) {
        io.to(ctx.internal.state.code).emit('voice:participant:updated', updated);
      }
      io.to(ctx.internal.state.code).emit(
        'voice:participants',
        voiceManager.getParticipants(ctx.internal.state.code)
      );
      emitSystemChat(
        ctx.internal,
        `🎙️ Host unmuted ${target.nickname} and lifted their voice ban.`
      );
      safeCb(cb, { ok: true });
    });

    socket.on('voice:speaking', (payload) => {
      const ctx = roomManager.getBySocket(socket.id);
      if (!ctx) return;
      const updated = voiceManager.setSpeaking(
        ctx.internal.state.code,
        ctx.playerId,
        Boolean(payload?.isSpeaking)
      );
      if (updated) {
        roomManager.touchRoom(ctx.internal.state.code);
        socket.to(ctx.internal.state.code).emit('voice:participant:updated', updated);
      }
    });

    socket.on('voice:offer', (payload) => {
      const ctx = roomManager.getBySocket(socket.id);
      if (!ctx || !payload?.targetPlayerId || !payload?.sdp) return;
      if (!allowSocketRate(voiceSignalLimiter, ctx.playerId)) return;
      const serialized = JSON.stringify(payload.sdp);
      if (!serialized || serialized.length > 32_768) return;
      const code = ctx.internal.state.code;
      if (
        !voiceManager.isParticipant(code, ctx.playerId) ||
        !voiceManager.isParticipant(code, payload.targetPlayerId)
      ) {
        return;
      }
      const targetSocketId = ctx.internal.playerSockets.get(payload.targetPlayerId);
      if (targetSocketId) {
        io.to(targetSocketId).emit('voice:offer', {
          fromPlayerId: ctx.playerId,
          sdp: payload.sdp,
        });
      }
    });

    socket.on('voice:answer', (payload) => {
      const ctx = roomManager.getBySocket(socket.id);
      if (!ctx || !payload?.targetPlayerId || !payload?.sdp) return;
      if (!allowSocketRate(voiceSignalLimiter, ctx.playerId)) return;
      const serialized = JSON.stringify(payload.sdp);
      if (!serialized || serialized.length > 32_768) return;
      const code = ctx.internal.state.code;
      if (
        !voiceManager.isParticipant(code, ctx.playerId) ||
        !voiceManager.isParticipant(code, payload.targetPlayerId)
      ) {
        return;
      }
      const targetSocketId = ctx.internal.playerSockets.get(payload.targetPlayerId);
      if (targetSocketId) {
        io.to(targetSocketId).emit('voice:answer', {
          fromPlayerId: ctx.playerId,
          sdp: payload.sdp,
        });
      }
    });

    socket.on('voice:ice-candidate', (payload) => {
      const ctx = roomManager.getBySocket(socket.id);
      if (!ctx || !payload?.targetPlayerId || !payload?.candidate) return;
      if (!allowSocketRate(voiceSignalLimiter, ctx.playerId)) return;
      const serialized = JSON.stringify(payload.candidate);
      if (!serialized || serialized.length > 4_096) return;
      const code = ctx.internal.state.code;
      if (
        !voiceManager.isParticipant(code, ctx.playerId) ||
        !voiceManager.isParticipant(code, payload.targetPlayerId)
      ) {
        return;
      }
      const targetSocketId = ctx.internal.playerSockets.get(payload.targetPlayerId);
      if (targetSocketId) {
        io.to(targetSocketId).emit('voice:ice-candidate', {
          fromPlayerId: ctx.playerId,
          candidate: payload.candidate,
        });
      }
    });

    socket.on('disconnect', () => {
      unregisterUserSocket(socket.id);
      const disconnected = roomManager.markDisconnected(socket.id);
      if (disconnected) {
        const code = disconnected.internal.state.code;
        if (voiceManager.leave(code, disconnected.playerId)) {
          io.to(code).emit('voice:participant:left', { playerId: disconnected.playerId });
          io.to(code).emit('voice:participants', voiceManager.getParticipants(code));
        }
        io.to(code).emit('room:updated', disconnected.internal.state);
      }
    });
  });
}
