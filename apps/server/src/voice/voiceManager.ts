import type { IceServerConfig, PlayerInfo, VoiceParticipant } from '@chaos/shared';
import { env } from '../config/env';

export class VoiceManager {
  /** roomCode -> Map<playerId, VoiceParticipant> */
  private channels = new Map<string, Map<string, VoiceParticipant>>();

  getIceServers(): IceServerConfig[] {
    const servers: IceServerConfig[] = [
      { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] },
    ];
    if (env.TURN_URL) {
      const turnUrls = env.TURN_URL.split(',')
        .map((u) => u.trim())
        .filter(Boolean);
      if (turnUrls.length > 0) {
        servers.push({
          urls: turnUrls.length === 1 ? turnUrls[0]! : turnUrls,
          ...(env.TURN_USERNAME ? { username: env.TURN_USERNAME } : {}),
          ...(env.TURN_CREDENTIAL ? { credential: env.TURN_CREDENTIAL } : {}),
        });
      }
    }
    return servers;
  }

  getParticipants(roomCode: string): VoiceParticipant[] {
    const channel = this.channels.get(roomCode.toUpperCase());
    return channel ? Array.from(channel.values()) : [];
  }

  isParticipant(roomCode: string, playerId: string): boolean {
    return Boolean(this.channels.get(roomCode.toUpperCase())?.has(playerId));
  }

  join(roomCode: string, player: PlayerInfo): VoiceParticipant {
    const code = roomCode.toUpperCase();
    let channel = this.channels.get(code);
    if (!channel) {
      channel = new Map();
      this.channels.set(code, channel);
    }
    const existing = channel.get(player.id);
    const participant: VoiceParticipant = existing
      ? {
          ...existing,
          nickname: player.nickname,
          avatarId: player.avatarId,
          connectionState: 'connected',
        }
      : {
          playerId: player.id,
          nickname: player.nickname,
          avatarId: player.avatarId,
          isMuted: true, // Always start muted until user explicitly unmutes or joins unmuted
          isSpeaking: false,
          connectionState: 'connected',
        };
    channel.set(player.id, participant);
    return participant;
  }

  leave(roomCode: string, playerId: string): boolean {
    const code = roomCode.toUpperCase();
    const channel = this.channels.get(code);
    if (!channel) return false;
    const removed = channel.delete(playerId);
    if (channel.size === 0) {
      this.channels.delete(code);
    }
    return removed;
  }

  setMuted(roomCode: string, playerId: string, isMuted: boolean): VoiceParticipant | null {
    const participant = this.channels.get(roomCode.toUpperCase())?.get(playerId);
    if (!participant) return null;
    participant.isMuted = isMuted;
    if (isMuted) participant.isSpeaking = false;
    return { ...participant };
  }

  setSpeaking(roomCode: string, playerId: string, isSpeaking: boolean): VoiceParticipant | null {
    const participant = this.channels.get(roomCode.toUpperCase())?.get(playerId);
    if (!participant) return null;
    participant.isSpeaking = participant.isMuted ? false : isSpeaking;
    return { ...participant };
  }

  setConnectionState(
    roomCode: string,
    playerId: string,
    state: VoiceParticipant['connectionState']
  ): VoiceParticipant | null {
    const participant = this.channels.get(roomCode.toUpperCase())?.get(playerId);
    if (!participant) return null;
    participant.connectionState = state;
    if (state !== 'connected') participant.isSpeaking = false;
    return { ...participant };
  }

  deleteRoom(roomCode: string): void {
    this.channels.delete(roomCode.toUpperCase());
  }
}
