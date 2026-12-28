import type { Metadata } from 'next';
import Link from 'next/link';
import { Crown, Dices, EyeOff, Flame, Palette, Shield } from 'lucide-react';
import { FaqAccordion } from '@/components/shared/FaqAccordion';

export const metadata: Metadata = {
  title: 'How to Play & FAQ',
};

export default function HowToPlayPage() {
  const guides = [
    {
      icon: Flame,
      accent: 'text-arcade-orange',
      title: 'Classic Truth or Dare',
      steps: [
        'The server randomly selects one player each round.',
        'That player chooses Truth or Dare.',
        'Players can submit custom prompts privately into the room pool.',
        'Complete the challenge for points, or use a Skip/Pass anytime.',
      ],
    },
    {
      icon: Crown,
      accent: 'text-arcade-purple',
      title: "King's Truth or Dare",
      steps: [
        'Every player seals a secret Coup Dare and receives a shuffled mystery number.',
        'The server crowns one random King who writes decrees without knowing player names.',
        'Tasks appear first before players and joint partners are unmasked with avatars.',
        'At the end of the round, a Coup Dare strikes the King!',
      ],
    },
    {
      icon: EyeOff,
      accent: 'text-arcade-lime',
      title: 'Who Said That? (Anonymous)',
      steps: [
        'Everyone (or everyone except the Spotlight player) submits anonymous statements.',
        'The server shuffles all submissions so order never leaks authorship.',
        'Everyone—including writers—votes with live voting balls and speed multipliers.',
        'Earn detective points for fast correct guesses, or bonus points if you fool everyone!',
      ],
    },
    {
      icon: Dices,
      accent: 'text-emerald-400',
      title: 'Ludo (2–4 Players)',
      steps: [
        'Roll a 6 to deploy a token from your home yard onto your colored start square.',
        'Earn a bonus roll for rolling a 6, capturing a rival token, or reaching Home (3 sixes in a row forfeits the turn).',
        'Start squares and ★ star squares are safe zones where no captures can happen.',
        'First player to guide all 4 tokens around the board and into the center Home wins!',
      ],
    },
    {
      icon: Palette,
      accent: 'text-sky-400',
      title: 'Doodl (Draw & Guess)',
      steps: [
        'Each turn, one player picks from 3 secret words (or writes their own if enabled) and sketches it on the shared canvas.',
        'Guessers can type guesses in the Guess Box below the canvas OR directly in Room Chat — close guesses give a private hint!',
        'Faster guesses earn more points (100 / 80 / 60 / 40), and the artist earns +25 points per correct guess.',
        'Download any funny drawing as PNG at the end of the round before the next artist starts!',
      ],
    },
  ];

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-8 sm:py-12 space-y-8">
      <div>
        <span className="font-mono text-xs font-bold uppercase tracking-wider text-arcade-orange">
          Game Manual
        </span>
        <h1 className="page-title font-bold text-arcade-text mt-1">How to Play CHAOS</h1>
        <p className="text-arcade-text-secondary mt-2">
          Every game runs on a shared real-time room. Switch games anytime from the lobby or results screen.
        </p>
      </div>

      <div className="space-y-4">
        {guides.map((g) => (
          <div key={g.title} className="arcade-card p-6">
            <div className="flex items-center gap-3 mb-3">
              <g.icon className={`w-6 h-6 ${g.accent}`} />
              <h2 className="font-display text-xl font-bold text-arcade-text">{g.title}</h2>
            </div>
            <ul className="space-y-2 text-sm sm:text-base text-arcade-text-secondary list-disc pl-5">
              {g.steps.map((s) => (
                <li key={s}>{s}</li>
              ))}
            </ul>
          </div>
        ))}
      </div>

      <div className="arcade-card p-6 border-l-4 border-l-arcade-lime flex items-start gap-4">
        <Shield className="w-6 h-6 text-arcade-lime shrink-0 mt-0.5" />
        <div>
          <h2 className="font-display font-bold text-lg text-arcade-text">Safety &amp; Consent</h2>
          <p className="text-sm text-arcade-text-secondary mt-1">
            You can always skip, pass, or report inappropriate submissions. Anonymous mode hides
            authors from other players in the room while keeping moderation safety checks active.
          </p>
        </div>
      </div>

      <section className="space-y-4">
        <h2 className="font-display text-xl font-bold text-arcade-text">
          Frequently Asked Questions
        </h2>
        <FaqAccordion />
      </section>

      <div className="flex gap-3">
        <Link href="/room/create" className="arcade-btn-primary">
          Create a Room
        </Link>
        <Link href="/games" className="arcade-btn-secondary">
          Browse All Games
        </Link>
      </div>
    </div>
  );
}
