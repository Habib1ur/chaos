'use client';

import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';

export function LaunchCountdownOverlay({
  active,
  gameName,
  onDone,
}: {
  active: boolean;
  gameName?: string;
  onDone: () => void;
}) {
  const [step, setStep] = useState<'3' | '2' | '1' | 'CHAOS!'>('3');

  useEffect(() => {
    if (!active) return;
    setStep('3');
    const t1 = setTimeout(() => setStep('2'), 380);
    const t2 = setTimeout(() => setStep('1'), 760);
    const t3 = setTimeout(() => setStep('CHAOS!'), 1140);
    const t4 = setTimeout(() => onDone(), 1650);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
      clearTimeout(t3);
      clearTimeout(t4);
    };
  }, [active, onDone]);

  return (
    <AnimatePresence>
      {active && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 bg-arcade-bg/85 backdrop-blur-md flex flex-col items-center justify-center p-4 pointer-events-none select-none"
        >
          {gameName && (
            <span className="font-mono text-xs sm:text-sm font-bold uppercase tracking-[0.25em] text-arcade-purple mb-3 text-center">
              Loading {gameName}
            </span>
          )}
          <motion.div
            key={step}
            initial={{ scale: 0.45, opacity: 0, rotate: -6 }}
            animate={{ scale: 1, opacity: 1, rotate: 0 }}
            exit={{ scale: 1.35, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 380, damping: 20 }}
            className={`font-display font-extrabold tracking-tight text-center ${
              step === 'CHAOS!'
                ? 'text-5xl sm:text-7xl text-arcade-lime drop-shadow-[0_0_28px_rgba(197,243,106,0.5)]'
                : 'text-7xl sm:text-9xl text-arcade-orange drop-shadow-[0_0_28px_rgba(255,101,72,0.5)]'
            }`}
          >
            {step}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
