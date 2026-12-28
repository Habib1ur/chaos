import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowRight, EyeOff, Flame, MessageSquare, ShieldAlert, Users, Vote } from 'lucide-react';
import { IMPOSTER_CATEGORIES } from '@chaos/shared';
import { GameArtwork } from '@/components/shared/GameArtwork';

export const metadata: Metadata = {
  title: 'Imposter — Social Deduction Game',
};

export default function ImposterLandingPage() {
  return (
    <div className="max-w-[1100px] mx-auto px-4 sm:px-6 lg:px-10 py-8 sm:py-12 space-y-10">
      {/* Hero Card */}
      <div className="arcade-card overflow-hidden grid lg:grid-cols-12">
        <div className="lg:col-span-5">
          <GameArtwork gameId="imposter" className="h-full min-h-[220px] rounded-none border-b lg:border-b-0 lg:border-r border-arcade-border" />
        </div>
        <div className="lg:col-span-7 p-6 sm:p-8 flex flex-col justify-between gap-6">
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-[11px] font-bold uppercase tracking-wider px-2.5 py-1 rounded bg-arcade-orange/20 text-arcade-orange">
                Social Deduction
              </span>
              <span className="font-mono text-xs text-arcade-text-muted inline-flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5" /> 3–12 players · Best with 5–8
              </span>
            </div>
            <h1 className="page-title font-bold text-arcade-text">IMPOSTER</h1>
            <p className="font-display font-semibold text-base sm:text-lg text-arcade-lime">
              Everyone knows something. Someone knows nothing.
            </p>
            <p className="text-sm text-arcade-text-secondary leading-relaxed">
              Every innocent player gets the exact same secret word—except the Imposter. Drop clever
              1-word clues, spot who&apos;s faking it, vote them out, and survive their final guess!
            </p>
          </div>

          <div className="flex flex-col sm:flex-row gap-3">
            <Link href="/room/create?game=imposter" className="arcade-btn-primary flex-1">
              <Flame className="w-4 h-4" />
              <span>Create Imposter Room</span>
            </Link>
            <Link href="/room/join" className="arcade-btn-secondary flex-1">
              <span>Join With Code</span>
              <ArrowRight className="w-4 h-4 text-arcade-lime" />
            </Link>
          </div>
        </div>
      </div>

      {/* How to Play */}
      <section className="space-y-4">
        <h2 className="font-display font-bold text-2xl text-arcade-text">How to Play</h2>
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[
            {
              icon: EyeOff,
              step: '01 · SECRET ROLES',
              title: 'Peek Your Card',
              desc: 'Innocents see the secret word. Imposters see nothing and must bluff to survive.',
            },
            {
              icon: MessageSquare,
              step: '02 · CLUE ROUNDS',
              title: 'Drop One Clue',
              desc: 'Take turns giving a 1-word or short clue—obvious enough for allies, vague enough to hide from the Imposter.',
            },
            {
              icon: Vote,
              step: '03 · DISCUSS & VOTE',
              title: 'Catch the Liar',
              desc: 'Debate suspicious clues in voice or chat, then cast your secret vote to eliminate the Imposter.',
            },
            {
              icon: ShieldAlert,
              step: '04 · FINAL GUESS',
              title: 'Last-Second Twist',
              desc: 'If the last Imposter is caught, they get one shot to guess the secret word and steal the win!',
            },
          ].map((item) => (
            <div key={item.step} className="arcade-card p-5 space-y-2.5">
              <item.icon className="w-6 h-6 text-arcade-orange" />
              <span className="block font-mono text-[10px] font-bold text-arcade-purple">
                {item.step}
              </span>
              <h3 className="font-display font-bold text-base text-arcade-text">{item.title}</h3>
              <p className="text-xs text-arcade-text-secondary leading-relaxed">{item.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Modes & Word Categories */}
      <section className="grid lg:grid-cols-2 gap-6">
        <div className="arcade-card p-6 space-y-4">
          <h2 className="font-display font-bold text-xl text-arcade-text">Game Modes</h2>
          <div className="space-y-3">
            <div className="p-3.5 rounded-btn bg-arcade-bg-secondary border border-arcade-orange/40">
              <div className="flex items-center justify-between">
                <span className="font-display font-bold text-sm text-arcade-text">
                  Classic Imposter
                </span>
                <span className="font-mono text-[10px] font-bold px-2 py-0.5 rounded bg-arcade-lime/20 text-arcade-lime">
                  LIVE NOW
                </span>
              </div>
              <p className="text-xs text-arcade-text-secondary mt-1">
                Innocents share one secret word; Imposters get nothing and bluff from clues.
              </p>
            </div>
            <div className="p-3.5 rounded-btn bg-arcade-bg-secondary border border-arcade-border opacity-80">
              <div className="flex items-center justify-between">
                <span className="font-display font-bold text-sm text-arcade-text">
                  Undercover &amp; Spy Modes
                </span>
                <span className="font-mono text-[10px] font-bold px-2 py-0.5 rounded bg-arcade-purple/20 text-arcade-purple">
                  ENGINE READY
                </span>
              </div>
              <p className="text-xs text-arcade-text-secondary mt-1">
                Similar-word Undercover bluffing and Secret Location Spy mode supported in the engine architecture.
              </p>
            </div>
          </div>
        </div>

        <div className="arcade-card p-6 space-y-4">
          <h2 className="font-display font-bold text-xl text-arcade-text">
            14 Curated Word Categories + Custom Packs
          </h2>
          <div className="flex flex-wrap gap-2">
            {IMPOSTER_CATEGORIES.map((c) => (
              <span
                key={c.id}
                className="px-2.5 py-1 rounded-btn bg-arcade-bg-secondary border border-arcade-border text-xs font-medium text-arcade-text-secondary"
              >
                {c.emoji} {c.label}
              </span>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
