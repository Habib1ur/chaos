'use client';

import { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { GAME_CATALOG } from '@chaos/shared';

const FAQS = [
  {
    q: 'Do my friends need to create an account to play?',
    a: 'No. Anyone can join a CHAOS room in seconds as a guest with just a nickname and avatar. Accounts are completely optional.',
  },
  {
    q: 'Are anonymous submissions in "Who Said That?" hidden from players?',
    a: 'Yes. Author identities are never sent to other players during submission or guessing, and submissions are shuffled on the server.',
  },
  {
    q: 'Can we switch games without leaving our room?',
    a: `Yes. From the lobby or results screen, the host can switch to any of the ${GAME_CATALOG.length} CHAOS games and keep the same group together.`,
  },
  {
    q: 'Is CHAOS safe for different friend groups?',
    a: 'Yes. Hosts pick Chill, Medium, or Spicy intensity, players can always Skip or Pass, and anyone can report inappropriate content.',
  },
];

export function FaqAccordion() {
  const [openIdx, setOpenIdx] = useState<number | null>(0);

  return (
    <div className="space-y-3">
      {FAQS.map((item, idx) => {
        const isOpen = openIdx === idx;
        return (
          <div key={item.q} className="arcade-card overflow-hidden">
            <button
              type="button"
              onClick={() => setOpenIdx(isOpen ? null : idx)}
              className="w-full p-5 flex items-center justify-between gap-4 text-left font-display font-bold text-arcade-text hover:bg-arcade-surface-hover/50 transition-colors"
              aria-expanded={isOpen}
            >
              <span>{item.q}</span>
              <ChevronDown
                className={`w-5 h-5 text-arcade-text-muted shrink-0 transition-transform ${
                  isOpen ? 'rotate-180 text-arcade-orange' : ''
                }`}
              />
            </button>
            {isOpen && (
              <div className="px-5 pb-5 text-sm text-arcade-text-secondary border-t border-arcade-divider pt-3">
                {item.a}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
