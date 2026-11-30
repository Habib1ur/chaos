'use client';

import type { LudoColor, LudoPlayerState, PlayerInfo } from '@chaos/shared';
import { AvatarBadge } from '@/components/shared/AvatarBadge';
import { COLOR_THEME } from './ludoGeometry';

const COLOR_ORDER: LudoColor[] = ['red', 'green', 'yellow', 'blue'];

export function LudoPlayerStrip({
  players,
  roomPlayers,
  activePlayerId,
  myPlayerId,
  diceValue,
  isFinished,
}: {
  players: LudoPlayerState[];
  roomPlayers: PlayerInfo[];
  activePlayerId: string;
  myPlayerId: string;
  diceValue: number | null;
  isFinished: boolean;
}) {
  return (
    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 shrink-0">
      {COLOR_ORDER.map((color) => {
        const player = players.find((p) => p.color === color);
        const theme = COLOR_THEME[color];

        if (!player) {
          return (
            <div
              key={color}
              className="rounded-xl border border-dashed border-white/10 bg-white/[0.02] px-3 py-2 flex items-center justify-between text-[11px] text-slate-500 min-h-[52px]"
            >
              <span className="inline-flex items-center gap-1.5">
                <span
                  className="w-2.5 h-2.5 rounded-full opacity-40"
                  style={{ backgroundColor: theme.fill }}
                />
                <span>{theme.name}</span>
              </span>
              <span className="text-[10px] uppercase tracking-wider opacity-60">Open</span>
            </div>
          );
        }

        const roomPlayer = roomPlayers.find((rp) => rp.id === player.playerId);
        const isOnline = roomPlayer?.presence !== 'disconnected';
        const isActive = !isFinished && player.playerId === activePlayerId;
        const isMe = player.playerId === myPlayerId;

        return (
          <div
            key={player.playerId}
            className={`rounded-xl border px-2.5 py-2 flex items-center justify-between gap-2 min-h-[52px] transition-all ${
              isActive
                ? 'border-[#FF6248] bg-[#FF6248]/10 shadow-[0_0_0_1px_rgba(255,98,72,0.35)]'
                : 'border-white/10 bg-[#141824]'
            }`}
          >
            <div className="flex items-center gap-2 min-w-0">
              <div className="relative shrink-0">
                <AvatarBadge avatarId={player.avatarId} size="sm" />
                <span
                  className={`absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full border-2 border-[#141824] ${
                    isOnline ? 'bg-emerald-400' : 'bg-slate-500'
                  }`}
                  title={isOnline ? 'Online' : 'Offline'}
                />
              </div>

              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{ backgroundColor: theme.fill }}
                  />
                  <p className="text-xs font-bold text-white truncate">
                    {player.nickname}
                    {isMe ? ' (You)' : ''}
                  </p>
                </div>
                <div className="flex items-center gap-2 text-[11px] text-slate-400">
                  <span className="font-mono">{player.finishedCount}/4 home</span>
                  {isActive && (
                    <span className="text-[10px] font-bold uppercase tracking-wider text-[#FF6248]">
                      Turn
                    </span>
                  )}
                </div>
              </div>
            </div>

            {isActive && diceValue !== null && (
              <div className="w-7 h-7 rounded-lg bg-white text-slate-900 font-mono text-xs font-extrabold flex items-center justify-center shrink-0 shadow-sm">
                {diceValue}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
