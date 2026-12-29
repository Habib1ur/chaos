import type { GameId, ReactionEmoji } from '../constants/games';
import type {
  ActiveGameState,
  ChatMessage,
  DoodlPoint,
  DoodlPrivateState,
  DoodlStroke,
  DoodlTool,
  GameResultSummary,
  IceServerConfig,
  ImposterPrivateState,
  KingsPrivateState,
  PlayerInfo,
  ReactionPayload,
  RoomInvitePayload,
  RoomSettings,
  RoomState,
  UnoPrivateState,
  VoiceParticipant,
  VoiceSpoilerAlertPayload,
} from '../types';

export interface AckResponse<T = unknown> {
  ok: boolean;
  data?: T;
  error?: string;
}

export interface ClientToServerEvents {
  'room:create': (
    payload: unknown,
    cb: (res: AckResponse<{ room: RoomState; playerId: string; sessionToken: string }>) => void
  ) => void;
  'room:join': (
    payload: unknown,
    cb: (res: AckResponse<{ room: RoomState; playerId: string; sessionToken: string }>) => void
  ) => void;
  'room:leave': (cb?: (res: AckResponse) => void) => void;
  'room:ready': (payload: { isReady: boolean }, cb?: (res: AckResponse) => void) => void;
  'room:profile:update': (
    payload: { nickname?: string; avatarId?: string },
    cb?: (res: AckResponse) => void
  ) => void;
  'room:settings:update': (payload: unknown, cb?: (res: AckResponse) => void) => void;
  'room:host:transfer': (payload: { targetPlayerId: string }, cb?: (res: AckResponse) => void) => void;
  'room:kick': (payload: { targetPlayerId: string }, cb?: (res: AckResponse) => void) => void;
  'room:bot:add': (cb?: (res: AckResponse<{ player: PlayerInfo }>) => void) => void;
  'room:bot:remove': (payload: { botId: string }, cb?: (res: AckResponse) => void) => void;
  'player:reconnect': (
    payload: { roomCode: string; sessionToken: string },
    cb: (
      res: AckResponse<{
        room: RoomState;
        playerId: string;
        gameState: ActiveGameState | null;
        kingsPrivate?: KingsPrivateState | null;
        imposterPrivate?: ImposterPrivateState | null;
        doodlPrivate?: DoodlPrivateState | null;
        unoPrivate?: UnoPrivateState | null;
      }>
    ) => void
  ) => void;
  'game:select': (payload: { gameId: GameId }, cb?: (res: AckResponse) => void) => void;
  'game:start': (cb?: (res: AckResponse) => void) => void;
  'game:end': (cb?: (res: AckResponse) => void) => void;
  'game:return-lobby': (cb?: (res: AckResponse) => void) => void;
  'game:action': (payload: { action: string; data?: unknown }, cb?: (res: AckResponse) => void) => void;
  'game:vote': (payload: unknown, cb?: (res: AckResponse) => void) => void;
  'game:submit': (payload: unknown, cb?: (res: AckResponse) => void) => void;
  'chat:send': (payload: { content: string }, cb?: (res: AckResponse) => void) => void;
  'reaction:send': (payload: { emoji: ReactionEmoji }, cb?: (res: AckResponse) => void) => void;
  'submission:report': (payload: unknown, cb?: (res: AckResponse) => void) => void;
  // Voice Chat Signaling
  'voice:join': (
    cb: (res: AckResponse<{ participants: VoiceParticipant[]; iceServers: IceServerConfig[] }>) => void
  ) => void;
  'voice:leave': (cb?: (res: AckResponse) => void) => void;
  'voice:mute': (payload: { isMuted: boolean }, cb?: (res: AckResponse) => void) => void;
  'voice:speaking': (payload: { isSpeaking: boolean }) => void;
  'voice:offer': (payload: { targetPlayerId: string; sdp: unknown }) => void;
  'voice:answer': (payload: { targetPlayerId: string; sdp: unknown }) => void;
  'voice:ice-candidate': (payload: { targetPlayerId: string; candidate: unknown }) => void;
  'voice:sfu:publish': (payload: { sessionId: string; trackName: string }) => void;
  'voice:spoiler:check': (
    payload: { transcript: string },
    cb?: (res: AckResponse<{ spoiled?: boolean }>) => void
  ) => void;
  'voice:host:ban': (
    payload: { targetPlayerId: string; reason?: string },
    cb?: (res: AckResponse) => void
  ) => void;
  'voice:host:unmute': (
    payload: { targetPlayerId: string },
    cb?: (res: AckResponse) => void
  ) => void;
  // Doodl Live Canvas Events
  'doodl:drawing:start': (payload: {
    id: string;
    tool: DoodlTool;
    color: string;
    size: number;
    point: DoodlPoint;
    filled?: boolean;
    opacity?: number;
    mirror?: boolean;
  }) => void;
  'doodl:drawing:move': (payload: { strokeId: string; point: DoodlPoint }) => void;
  'doodl:drawing:end': (payload: { strokeId: string }) => void;
  'doodl:drawing:undo': () => void;
  'doodl:drawing:redo': () => void;
  'doodl:drawing:clear': () => void;
  // Global Presence & Friend Invites
  'auth:identify': (payload: { token: string }) => void;
  'room:invite:send': (
    payload: { targetUserId: string },
    cb?: (res: AckResponse) => void
  ) => void;
}

export interface ServerToClientEvents {
  'room:updated': (room: RoomState) => void;
  'room:player:joined': (player: PlayerInfo) => void;
  'room:player:left': (payload: { playerId: string; nickname: string }) => void;
  'room:kicked': (payload: { reason: string }) => void;
  'room:error': (payload: { message: string }) => void;
  'game:started': (state: ActiveGameState) => void;
  'game:updated': (state: ActiveGameState) => void;
  'game:kings:private': (state: KingsPrivateState) => void;
  'game:imposter:private': (state: ImposterPrivateState) => void;
  'game:doodl:private': (state: DoodlPrivateState) => void;
  'game:uno:private': (state: UnoPrivateState) => void;
  'doodl:drawing:start': (stroke: DoodlStroke) => void;
  'doodl:drawing:move': (payload: { strokeId: string; point: DoodlPoint }) => void;
  'doodl:drawing:end': (payload: { strokeId: string }) => void;
  'doodl:drawing:sync': (payload: { strokes: DoodlStroke[] }) => void;
  'doodl:drawing:clear': () => void;
  'doodl:guess:feedback': (payload: {
    status: 'correct' | 'close' | 'blocked' | 'miss';
    message: string;
  }) => void;
  'room:invite:received': (invite: RoomInvitePayload) => void;
  'friend:request:received': (from: {
    id: string;
    username: string;
    displayName: string;
    avatarId: string;
  }) => void;
  'friend:request:accepted': (by: {
    id: string;
    username: string;
    displayName: string;
    avatarId: string;
  }) => void;
  'game:results': (summary: GameResultSummary) => void;
  'chat:message': (message: ChatMessage) => void;
  'reaction:received': (reaction: ReactionPayload) => void;
  // Voice Chat Events
  'voice:participants': (participants: VoiceParticipant[]) => void;
  'voice:participant:joined': (participant: VoiceParticipant) => void;
  'voice:participant:left': (payload: { playerId: string }) => void;
  'voice:participant:updated': (participant: VoiceParticipant) => void;
  'voice:offer': (payload: { fromPlayerId: string; sdp: unknown }) => void;
  'voice:answer': (payload: { fromPlayerId: string; sdp: unknown }) => void;
  'voice:ice-candidate': (payload: { fromPlayerId: string; candidate: unknown }) => void;
  'voice:sfu:track': (payload: { playerId: string; sessionId: string; trackName: string }) => void;
  'voice:sfu:removed': (payload: { playerId: string }) => void;
  'voice:spoiler:alert': (alert: VoiceSpoilerAlertPayload) => void;
}
