import Link from 'next/link';
import { ArrowRight, Crown, Drama, EyeOff, Flame, Gamepad2, Users } from 'lucide-react';
import { GAME_CATALOG } from '@chaos/shared';
import { HeroArtwork } from '@/components/shared/HeroArtwork';
import { QuickRoomAccess } from '@/components/shared/QuickRoomAccess';
import { GameArtwork } from '@/components/shared/GameArtwork';

export default function HomePage() {
  const featured = GAME_CATALOG.filter((g) => g.featured);
  const heroFeatured =
    featured.find((g) => g.id === 'kings-game') ?? featured[1] ?? featured[0];
  const otherFeatured = featured.filter((g) => g.id !== heroFeatured?.id).slice(0, 3);
  const featuredIds = new Set(
    [heroFeatured?.id, ...otherFeatured.map((g) => g.id)].filter(Boolean)
  );
  const cabinetGames = GAME_CATALOG.filter((g) => !featuredIds.has(g.id)).slice(0, 10);

  return (
    <div className="min-h-dvh overflow-x-clip">
      {/* Hero Game Stage */}
      <section className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-10 pt-8 pb-8 sm:pt-12 sm:pb-12">
        <div className="grid lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-6 min-w-0 space-y-5 text-center lg:text-left">
            <h1 className="hero-title font-bold text-arcade-text">
              FRIENDS. SECRETS.{' '}
              <span className="text-arcade-orange block sm:inline -rotate-1">ZERO CHILL.</span>
            </h1>

            <p className="text-base sm:text-lg text-arcade-text-secondary max-w-xl mx-auto lg:mx-0">
              Create a private room, drop the invite code in group chat, and play{' '}
              {GAME_CATALOG.length} real-time party games—no downloads, no sign-ups, pure chaos.
            </p>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center lg:justify-start gap-3 pt-1">
              <Link href="/room/create" className="arcade-btn-primary text-base px-7 py-3.5">
                <Flame className="w-5 h-5" />
                <span>START PARTY ROOM</span>
              </Link>
              <Link href="/games" className="arcade-btn-secondary text-base px-6 py-3.5">
                <span>BROWSE ALL GAMES</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
            </div>
          </div>

          <div className="lg:col-span-6 min-w-0">
            <HeroArtwork />
          </div>
        </div>
      </section>

      {/* Arcade Ticket Booth */}
      <QuickRoomAccess />

      {/* Featured Arcade Cartridges */}
      <section className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-10 py-10 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <span className="font-mono text-xs font-bold uppercase tracking-widest text-arcade-orange">
              Featured Lineup
            </span>
            <h2 className="page-title font-bold text-arcade-text mt-1">PICK YOUR POISON.</h2>
          </div>
          <Link
            href="/games"
            className="text-sm font-bold text-arcade-lime hover:underline inline-flex items-center gap-1.5 shrink-0"
          >
            <span>All {GAME_CATALOG.length} Arcade Modes</span>
            <ArrowRight className="w-4 h-4" />
          </Link>
        </div>

        <div className="grid lg:grid-cols-12 gap-5">
          {heroFeatured && (
            <Link
              href={`/room/create?game=${heroFeatured.id}`}
              className="lg:col-span-6 arcade-card arcade-card-interactive flex flex-col justify-between overflow-hidden group border-arcade-purple/40"
            >
              <div>
                <GameArtwork gameId={heroFeatured.id} />
                <div className="p-6 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="arcade-pill font-mono text-xs font-bold uppercase tracking-wider px-2.5 py-1 rounded bg-arcade-purple/20 text-arcade-purple inline-flex items-center gap-1.5">
                      <Crown className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      Signature Mode
                    </span>
                    <span className="font-mono text-xs tabular-nums text-arcade-text-muted inline-flex items-center gap-1.5">
                      <Users className="w-3.5 h-3.5" />
                      {heroFeatured.minPlayers}–{heroFeatured.maxPlayers} players
                    </span>
                  </div>
                  <h3 className="font-display font-bold text-2xl text-arcade-text group-hover:text-arcade-orange transition-colors">
                    {heroFeatured.name}
                  </h3>
                  <p className="text-sm text-arcade-text-secondary leading-relaxed">
                    {heroFeatured.description}
                  </p>
                </div>
              </div>
              <div className="px-6 pb-6 pt-3 border-t border-arcade-divider flex items-center justify-between">
                <span className="font-mono text-xs text-arcade-text-muted">
                  {heroFeatured.estimatedMinutes}
                </span>
                <span className="arcade-btn-primary text-xs px-4 py-2 min-h-[36px]">
                  Play Now →
                </span>
              </div>
            </Link>
          )}

          <div className="lg:col-span-6 grid sm:grid-cols-2 lg:grid-cols-1 gap-4">
            {otherFeatured.map((game, idx) => (
              <Link
                key={game.id}
                href={`/room/create?game=${game.id}`}
                className="arcade-card arcade-card-interactive p-5 flex items-center justify-between gap-4 group"
              >
                <div className="flex items-center gap-4 min-w-0">
                  <div
                    className={`w-14 h-14 rounded-btn flex items-center justify-center shrink-0 border border-white/15 ${
                      idx === 0
                        ? 'bg-arcade-orange/15 text-arcade-orange'
                        : idx === 1
                          ? 'bg-arcade-purple/15 text-arcade-purple'
                          : 'bg-arcade-lime/15 text-arcade-lime'
                    }`}
                  >
                    {game.id === 'truth-dare' ? (
                      <Flame className="w-6 h-6" aria-hidden="true" />
                    ) : game.id === 'who-said-that' ? (
                      <Drama className="w-6 h-6" aria-hidden="true" />
                    ) : game.id === 'imposter' ? (
                      <EyeOff className="w-6 h-6" aria-hidden="true" />
                    ) : game.id === 'kings-game' ? (
                      <Crown className="w-6 h-6" aria-hidden="true" />
                    ) : (
                      <Gamepad2 className="w-6 h-6" aria-hidden="true" />
                    )}
                  </div>
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="arcade-pill font-mono text-xs font-bold uppercase tracking-wider text-arcade-lime">
                        {game.badge ?? 'Party'}
                      </span>
                      <span className="font-mono text-xs tabular-nums text-arcade-text-muted">
                        · {game.minPlayers}–{game.maxPlayers}p
                      </span>
                    </div>
                    <h3 className="font-display font-bold text-lg text-arcade-text group-hover:text-arcade-orange transition-colors truncate">
                      {game.name}
                    </h3>
                    <p className="text-xs sm:text-sm text-arcade-text-secondary line-clamp-1">
                      {game.tagline}
                    </p>
                  </div>
                </div>
                <span className="arcade-btn-secondary px-3.5 py-2 text-xs shrink-0">
                  Play
                </span>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* All Playable Arcade Cartridges */}
      <section className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-10 py-6 space-y-5">
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-display font-bold text-xl sm:text-2xl text-arcade-text">
            Arcade Cabinets ({GAME_CATALOG.length})
          </h2>
          <div className="flex items-center gap-4 shrink-0">
            <Link
              href="/decks"
              className="text-xs sm:text-sm font-bold text-arcade-purple hover:underline"
            >
              Custom Decks
            </Link>
            <Link
              href="/games"
              className="text-xs sm:text-sm font-bold text-arcade-lime hover:underline"
            >
              View All {GAME_CATALOG.length} →
            </Link>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3 sm:gap-4">
          {cabinetGames.map((game) => (
            <Link
              key={game.id}
              href={`/room/create?game=${game.id}`}
              className="arcade-card arcade-card-interactive [container-type:inline-size] overflow-hidden flex flex-col justify-between group"
            >
              <div className="relative aspect-[16/10] w-full overflow-hidden shrink-0">
                <GameArtwork gameId={game.id} compact />
              </div>
              <div className="p-3 flex-1 flex flex-col justify-between gap-1.5 min-h-0">
                <h3 className="font-display font-bold text-sm text-arcade-text group-hover:text-arcade-orange transition-colors truncate leading-tight">
                  {game.name}
                </h3>
                <div className="flex items-center justify-between gap-1.5">
                  <p className="text-xs text-arcade-text-secondary truncate">
                    {game.tagline}
                  </p>
                  <span className="font-mono text-xs tabular-nums text-arcade-text-muted shrink-0">
                    {game.minPlayers}–{game.maxPlayers}p
                  </span>
                </div>
              </div>
            </Link>
          ))}
        </div>
      </section>

      <footer className="mt-6 border-t border-arcade-border py-6 px-4 sm:px-6 text-center text-xs sm:text-sm text-arcade-text-secondary">
        <div className="flex flex-wrap items-center justify-center gap-4">
          <span className="font-display font-bold text-arcade-text">
            CHAOS — Friends. Secrets. Zero Chill.
          </span>
          <Link href="/how-to-play" className="hover:text-arcade-orange transition-colors">
            How to Play &amp; FAQ
          </Link>
          <Link href="/decks" className="hover:text-arcade-orange transition-colors">
            Custom Decks
          </Link>
          <Link href="/leaderboard" className="hover:text-arcade-orange transition-colors">
            Public Rooms
          </Link>
          <Link href="/privacy" className="hover:text-arcade-orange transition-colors">
            Privacy Policy
          </Link>
        </div>
      </footer>
    </div>
  );
}
