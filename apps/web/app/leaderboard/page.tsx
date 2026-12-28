'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { Award, Crown, Drama, Flame, Lock, MessageSquare, Radio, RefreshCw, Search, Sparkles, Users } from 'lucide-react';
import { GAME_CATALOG } from '@chaos/shared';
import { apiFetch } from '@/lib/api';
import { CardGridSkeleton } from '@/components/shared/ArcadeLoading';

interface PublicRoomSummary {
  code: string;
  name: string;
  selectedGame: string;
  playerCount: number;
  maxPlayers: number;
  status: string;
  hasPassword: boolean;
}

const ACHIEVEMENT_LIST = [
  { Icon: Crown, color: 'text-arcade-warning', name: 'King of Chaos', desc: 'Be crowned the King in King’s Truth or Dare.' },
  { Icon: MessageSquare, color: 'text-arcade-purple', name: 'Truth Machine', desc: 'Complete 10 Truth prompts without skipping.' },
  { Icon: Flame, color: 'text-arcade-orange', name: 'Daredevil', desc: 'Complete 10 Dare challenges.' },
  { Icon: Search, color: 'text-arcade-lime', name: 'Master Detective', desc: 'Guess the author 5 times in Who Said That?' },
  { Icon: Drama, color: 'text-arcade-purple', name: 'Anonymous Legend', desc: 'Fool the entire room with an anonymous statement.' },
  { Icon: Sparkles, color: 'text-arcade-orange', name: 'Party Starter', desc: 'Host your first multiplayer CHAOS room.' },
];

export default function LeaderboardPage() {
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['public-rooms'],
    queryFn: () => apiFetch<{ ok: boolean; rooms: PublicRoomSummary[] }>('/api/rooms/public'),
    refetchInterval: 5000,
  });

  const publicRooms = data?.rooms ?? [];

  return (
    <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-10 py-8 sm:py-12 space-y-10">
      <div>
        <span className="font-mono text-xs font-bold uppercase tracking-wider text-arcade-orange">
          Live Lobbies &amp; Badges
        </span>
        <h1 className="page-title font-bold text-arcade-text mt-1">CHAOS HALL OF FAME.</h1>
        <p className="text-sm sm:text-base text-arcade-text-secondary mt-1">
          Join an open public room or unlock collectible CHAOS achievements with friends.
        </p>
      </div>

      {/* Public Rooms */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-xl font-bold text-arcade-text flex items-center gap-2">
            <Radio className="w-5 h-5 text-arcade-lime" />
            <span>Open Public Rooms</span>
          </h2>
          <Link href="/room/create" className="text-sm font-semibold text-arcade-orange hover:underline">
            + Host a Room
          </Link>
        </div>

        {isLoading ? (
          <div className="space-y-2">
            <p className="sr-only" role="status">
              Scanning for open rooms...
            </p>
            <CardGridSkeleton count={3} />
          </div>
        ) : isError ? (
          <div className="arcade-card p-6 text-center space-y-3 border border-arcade-error/40 bg-arcade-error/10">
            <p className="font-display font-bold text-base text-arcade-error">
              Could not reach the game server.
            </p>
            <button
              type="button"
              onClick={() => void refetch()}
              className="arcade-btn-secondary text-xs inline-flex items-center gap-1.5"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Retry</span>
            </button>
          </div>
        ) : publicRooms.length === 0 ? (
          <div className="arcade-card p-8 text-center space-y-3 bg-arcade-bg-secondary">
            <p className="font-display font-bold text-lg text-arcade-text">
              Looks like everyone&apos;s behaving.
            </p>
            <p className="text-sm text-arcade-text-secondary">
              No public rooms are open right now. Start one and invite the world!
            </p>
            <Link href="/room/create" className="arcade-btn-primary text-sm">
              Create Public Room
            </Link>
          </div>
        ) : (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {publicRooms.map((r) => (
              <div key={r.code} className="arcade-card arcade-card-interactive p-5 flex items-center justify-between gap-4">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h3 className="font-display font-bold text-lg text-arcade-text truncate">
                      {r.name}
                    </h3>
                    {r.hasPassword && <Lock className="w-4 h-4 text-arcade-warning shrink-0" />}
                  </div>
                  <p className="text-xs text-arcade-text-secondary mt-1">
                    Code: <span className="font-mono font-bold text-arcade-orange">{r.code}</span> ·{' '}
                    {GAME_CATALOG.find((g) => g.id === r.selectedGame)?.name ?? r.selectedGame}
                  </p>
                  <p className="font-mono tabular-nums text-xs text-arcade-text-muted mt-1 inline-flex items-center gap-1">
                    <Users className="w-3.5 h-3.5 text-arcade-lime" />
                    {r.playerCount} / {r.maxPlayers} players
                  </p>
                </div>
                <Link href={`/room/join?code=${r.code}`} className="arcade-btn-primary text-xs px-4 py-2 shrink-0">
                  Join
                </Link>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Achievements */}
      <section className="space-y-4">
        <h2 className="font-display text-xl font-bold text-arcade-text flex items-center gap-2">
          <Award className="w-5 h-5 text-arcade-purple" />
          <span>CHAOS Achievements</span>
        </h2>
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {ACHIEVEMENT_LIST.map(({ Icon, color, name, desc }) => (
            <div key={name} className="arcade-card p-5 flex items-start gap-3.5">
              <div className="w-11 h-11 rounded-btn bg-arcade-surface-secondary border border-arcade-border flex items-center justify-center shrink-0">
                <Icon className={`w-5 h-5 ${color}`} aria-hidden="true" />
              </div>
              <div>
                <h3 className="font-display font-bold text-base text-arcade-text">{name}</h3>
                <p className="text-xs text-arcade-text-secondary mt-1">{desc}</p>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
