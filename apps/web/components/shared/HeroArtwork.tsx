'use client';

import { motion, useReducedMotion } from 'framer-motion';
import { Crown, Dices, Drama, Flame, Ghost, Sparkles } from 'lucide-react';

export function HeroArtwork() {
  const prefersReducedMotion = useReducedMotion();

  return (
    <div className="relative w-full max-w-[480px] mx-auto aspect-[4/3] select-none overflow-hidden" aria-hidden="true">
      {/* Subtle dark stage backdrop */}
      <div className="absolute inset-4 rounded-container bg-arcade-bg-secondary border border-arcade-border overflow-hidden">
        <div
          className="absolute -top-16 -right-12 w-56 h-56 rounded-full opacity-20 blur-3xl"
          style={{ backgroundColor: '#9B72FF' }}
        />
        <div
          className="absolute -bottom-16 -left-12 w-56 h-56 rounded-full opacity-20 blur-3xl"
          style={{ backgroundColor: '#FF6548' }}
        />

        {/* Grid dots */}
        <svg className="w-full h-full opacity-[0.07]" xmlns="http://www.w3.org/2000/svg">
          <defs>
            <pattern id="arcadeGrid" width="24" height="24" patternUnits="userSpaceOnUse">
              <circle cx="2" cy="2" r="1.2" fill="#F5F0E8" />
            </pattern>
          </defs>
          <rect width="100%" height="100%" fill="url(#arcadeGrid)" />
        </svg>
      </div>

      {/* Center Playing Card: King's Truth or Dare */}
      <motion.div
        initial={{ y: prefersReducedMotion ? 0 : 12, rotate: -5 }}
        animate={prefersReducedMotion ? { y: 0, rotate: -5 } : { y: [0, -6, 0], rotate: [-5, -3, -5] }}
        transition={prefersReducedMotion ? undefined : { duration: 5, repeat: Infinity, ease: 'easeInOut' }}
        className="absolute left-[10%] sm:left-[14%] top-[16%] w-[48%] sm:w-[46%] p-2.5 sm:p-4 rounded-card bg-arcade-surface-secondary border border-white/15 shadow-chaos"
      >
        <div className="flex items-center justify-between gap-2 mb-3">
          <span className="arcade-pill text-xs font-mono font-bold uppercase tracking-wider px-2 py-1 rounded bg-arcade-purple/20 text-arcade-purple">
            King
          </span>
          <Crown className="w-5 h-5 text-arcade-warning shrink-0" />
        </div>
        <div className="h-2.5 w-3/4 rounded bg-arcade-text/20 mb-2" />
        <div className="h-2.5 w-1/2 rounded bg-arcade-text/10 mb-4" />
        <div className="flex items-center gap-1.5">
          <span className="w-6 h-6 rounded-full bg-arcade-orange/25 text-arcade-orange flex items-center justify-center">
            <Flame className="w-3.5 h-3.5" />
          </span>
          <span className="w-6 h-6 rounded-full bg-arcade-purple/25 text-arcade-purple flex items-center justify-center">
            <Ghost className="w-3.5 h-3.5" />
          </span>
          <span className="w-6 h-6 rounded-full bg-arcade-lime/25 text-arcade-lime flex items-center justify-center">
            <Sparkles className="w-3.5 h-3.5" />
          </span>
        </div>
      </motion.div>

      {/* Right Card: Who Said That? */}
      <motion.div
        initial={{ y: prefersReducedMotion ? 0 : 18, rotate: 6 }}
        animate={prefersReducedMotion ? { y: 0, rotate: 6 } : { y: [4, -4, 4], rotate: [6, 8, 6] }}
        transition={
          prefersReducedMotion ? undefined : { duration: 4.5, repeat: Infinity, ease: 'easeInOut', delay: 0.4 }
        }
        className="absolute right-[8%] sm:right-[10%] top-[28%] w-[50%] sm:w-[48%] p-2.5 sm:p-4 rounded-card bg-arcade-surface border border-arcade-purple/40 shadow-glow-purple"
      >
        <div className="flex items-center justify-between gap-2 mb-2">
          <span className="arcade-pill text-xs font-mono font-bold uppercase tracking-wider text-arcade-lime">
            Anon
          </span>
          <Drama className="w-5 h-5 text-arcade-purple shrink-0" />
        </div>
        <p className="font-display font-bold text-xs sm:text-sm text-arcade-text leading-snug">
          &ldquo;Someone here still texts their ex.&rdquo;
        </p>
        <div className="mt-3 flex items-center justify-between text-xs text-arcade-text-secondary">
          <span className="tabular-nums">3 votes cast</span>
          <span className="font-mono tabular-nums text-arcade-orange font-bold">00:18</span>
        </div>
      </motion.div>

      {/* Floating Room Token Pill */}
      <motion.div
        animate={prefersReducedMotion ? { y: 0 } : { y: [0, -4, 0] }}
        transition={
          prefersReducedMotion ? undefined : { duration: 3.6, repeat: Infinity, ease: 'easeInOut', delay: 0.8 }
        }
        className="absolute left-[18%] bottom-[12%] px-3.5 py-2 rounded-btn bg-arcade-surface border border-white/15 shadow-chaos flex items-center gap-2.5"
      >
        <span className="w-2.5 h-2.5 rounded-full bg-arcade-lime" />
        <span className="font-mono text-xs font-bold tracking-widest text-arcade-text tabular-nums">
          ROOM #X7K9
        </span>
        <span className="arcade-pill text-xs px-2 py-1 rounded bg-arcade-orange text-arcade-bg font-bold">
          LIVE
        </span>
      </motion.div>

      {/* Floating Dice Badge */}
      <motion.div
        animate={prefersReducedMotion ? { rotate: 0 } : { rotate: [0, 10, 0] }}
        transition={prefersReducedMotion ? undefined : { duration: 4, repeat: Infinity, ease: 'easeInOut' }}
        className="absolute right-[18%] top-[10%] w-11 h-11 rounded-btn bg-arcade-orange text-arcade-bg font-bold flex items-center justify-center shadow-glow"
      >
        <Dices className="w-6 h-6" />
      </motion.div>
    </div>
  );
}
