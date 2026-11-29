import Link from 'next/link';
import { ArrowRight, Users, Zap } from 'lucide-react';
import { GAME_CATALOG } from '@chaos/shared';
import { HeroArtwork } from '@/components/shared/HeroArtwork';
import { QuickRoomAccess } from '@/components/shared/QuickRoomAccess';
import { GameArtwork } from '@/components/shared/GameArtwork';
import { FaqAccordion } from '@/components/shared/FaqAccordion';

export default function HomePage() {
  const featured = GAME_CATALOG.filter((g) => g.featured);
  const heroFeatured = featured[0]; // King's Truth or Dare / Classic Truth or Dare
  const secondaryFeatured = featured.slice(1, 4);

  return (
    <div className="min-h-screen">
      {/* 5.1 Hero Section */}
      <section className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-10 pt-8 pb-10 sm:pt-14 sm:pb-14">
        <div className="grid lg:grid-cols-12 gap-10 items-center">
          <div className="lg:col-span-6 space-y-6 text-center lg:text-left">
            <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-btn bg-arcade-surface border border-arcade-border text-xs font-mono font-bold uppercase tracking-wider text-arcade-orange">
              <Zap className="w-3.5 h-3.5" />
              <span>The Internet&apos;s Messiest Game Night</span>
            </div>

            <h1 className="hero-title font-bold text-arcade-text">
              FRIENDS. SECRETS.{' '}
              <span className="text-arcade-orange block sm:inline">ZERO CHILL.</span>
            </h1>

            <p className="text-base sm:text-lg text-arcade-text-secondary max-w-xl mx-auto lg:mx-0 leading-relaxed">
              Create a room, invite your friends, and discover what happens when everyone starts
              playing.
            </p>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center lg:justify-start gap-3 pt-1">
              <Link href="/room/create" className="arcade-btn-primary text-base px-6 py-3.5">
                <span>CREATE A ROOM</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
              <Link href="/room/join" className="arcade-btn-secondary text-base px-6 py-3.5">
                <span>JOIN WITH CODE</span>
              </Link>
            </div>

            <p className="font-mono text-[11px] sm:text-xs tracking-wider uppercase text-arcade-text-muted pt-1">
              No download · No account required · Multiplayer fun
            </p>
          </div>

          <div className="lg:col-span-6">
            <HeroArtwork />
          </div>
        </div>
      </section>

      {/* 5.2 Quick Room Access */}
      <QuickRoomAccess />

      {/* 5.3 Featured Games: PICK YOUR POISON */}
      <section className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-10 py-12 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <h2 className="page-title font-bold text-arcade-text">PICK YOUR POISON.</h2>
            <p className="text-sm sm:text-base text-arcade-text-secondary mt-1">
              Different games. Different victims. Endless chaos.
            </p>
          </div>
          <Link
            href="/games"
            className="text-sm font-semibold text-arcade-orange hover:text-arcade-orange-hover inline-flex items-center gap-1.5 shrink-0"
          >
            <span>Explore all {GAME_CATALOG.length} games</span>
            <ArrowRight className="w-4 h-4" />
          </Link>
        </div>

        <div className="grid lg:grid-cols-12 gap-5">
          {/* Larger Featured Spotlight Card */}
          {heroFeatured && (
            <Link
              href={`/room/create?game=${heroFeatured.id}`}
              className="lg:col-span-6 arcade-card arcade-card-interactive flex flex-col justify-between overflow-hidden group"
            >
              <div>
                <GameArtwork gameId={heroFeatured.id} />
                <div className="p-6 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[11px] font-bold uppercase tracking-wider px-2.5 py-1 rounded bg-arcade-orange/15 text-arcade-orange">
                      {heroFeatured.badge ?? 'Featured'}
                    </span>
                    <span className="font-mono text-xs text-arcade-text-muted inline-flex items-center gap-1.5">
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
                <span className="text-sm font-bold text-arcade-lime inline-flex items-center gap-1">
                  Play Now <ArrowRight className="w-4 h-4" />
                </span>
              </div>
            </Link>
          )}

          {/* Secondary Featured Grid */}
          <div className="lg:col-span-6 grid sm:grid-cols-2 lg:grid-cols-1 gap-4">
            {secondaryFeatured.map((game) => (
              <Link
                key={game.id}
                href={`/room/create?game=${game.id}`}
                className="arcade-card arcade-card-interactive p-5 flex items-center justify-between gap-4 group"
              >
                <div className="space-y-1.5 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-arcade-purple/15 text-arcade-purple">
                      {game.badge ?? 'Party'}
                    </span>
                    <span className="font-mono text-xs text-arcade-text-muted">
                      {game.minPlayers}–{game.maxPlayers}p · {game.estimatedMinutes}
                    </span>
                  </div>
                  <h3 className="font-display font-bold text-lg text-arcade-text group-hover:text-arcade-orange transition-colors">
                    {game.name}
                  </h3>
                  <p className="text-sm text-arcade-text-secondary line-clamp-2">{game.tagline}</p>
                </div>
                <span className="arcade-btn-secondary px-3.5 py-2 text-xs shrink-0">
                  Play
                </span>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* 5.4 How It Works */}
      <section className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-10 py-10">
        <div className="arcade-card p-6 sm:p-10 bg-arcade-bg-secondary">
          <div className="grid md:grid-cols-3 gap-6">
            <div className="space-y-2">
              <span className="font-mono text-xs font-bold text-arcade-orange">01</span>
              <h3 className="font-display font-bold text-lg text-arcade-text">CREATE A ROOM.</h3>
              <p className="text-sm text-arcade-text-secondary">
                Pick a nickname and avatar. Set visibility, timer, and game intensity in seconds.
              </p>
            </div>
            <div className="space-y-2">
              <span className="font-mono text-xs font-bold text-arcade-purple">02</span>
              <h3 className="font-display font-bold text-lg text-arcade-text">
                INVITE YOUR FRIENDS.
              </h3>
              <p className="text-sm text-arcade-text-secondary">
                Share your 6-character code, invite link, or scannable QR code. Zero sign-up required.
              </p>
            </div>
            <div className="space-y-2">
              <span className="font-mono text-xs font-bold text-arcade-lime">03</span>
              <h3 className="font-display font-bold text-lg text-arcade-text">
                LET THE CHAOS BEGIN.
              </h3>
              <p className="text-sm text-arcade-text-secondary">
                Crown a Secret King, vote on anonymous confessions, and switch games anytime.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* FAQ */}
      <section className="max-w-3xl mx-auto px-4 sm:px-6 py-10 space-y-6">
        <div className="text-center">
          <h2 className="font-display font-bold text-2xl sm:text-3xl text-arcade-text">
            Quick Answers
          </h2>
        </div>
        <FaqAccordion />
      </section>

      <footer className="mt-10 border-t border-arcade-border py-8 px-4 sm:px-6 text-center text-sm text-arcade-text-secondary">
        <p className="font-display font-bold text-arcade-text">
          CHAOS — Friends. Secrets. Zero Chill.
        </p>
        <p className="mt-1 text-xs text-arcade-text-muted">
          Built for real-time multiplayer party nights.
        </p>
      </footer>
    </div>
  );
}
